import { spawn } from 'node:child_process';
import readline from 'node:readline';
import type { Readable, Writable } from 'node:stream';
import { spoolerError, windowsPrintError, windowsPrintWorkerArgs } from './spooler';
import { logger } from '../../logging/logger';

// Keeps one PowerShell running per Windows print queue, with the PosRawPrinter
// C# type compiled once, so a print job (or a 5-byte cash drawer kick) is a
// single line over stdin, not a new process plus a C# compile. The one-shot
// path costs ~0.5–1.3 s per job; this costs roughly the WritePrinter call.
//
// Lifecycle:
//   - started by SpoolerPrinterAdapter.connect() (bridge start, or the first
//     print after a disconnect), so the compile happens before a sale needs it
//   - a crashed, killed or hung worker is replaced on the next job
//   - if it can't start at all, jobs go through `fallback` (the one-shot path),
//     so printing never depends on the worker
//   - it exits by itself when the bridge exits, because its stdin closes
//
// One job at a time: send() calls queue behind each other, so the print queue
// and the "Open cash drawer" button can't interleave on the worker's stdin.

export interface WorkerProcess {
  stdin: Writable | null;
  stdout: Readable | null;
  stderr: Readable | null;
  kill(): boolean;
  on(event: 'exit', listener: (code: number | null) => void): unknown;
  on(event: 'error', listener: (err: Error) => void): unknown;
}

export type WorkerSpawner = (command: string, args: string[], env: NodeJS.ProcessEnv) => WorkerProcess;

const spawnWorker: WorkerSpawner = (command, args, env) =>
  spawn(command, args, { env: { ...process.env, ...env }, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });

export interface RawPrintWorkerOptions {
  spawn?: WorkerSpawner;
  /** Sends one job without the worker. Used when the worker can't start. */
  fallback?: (data: Buffer) => Promise<void>;
  now?: () => number;
  /** Cold boot plus the C# compile can be slow, so this is generous. */
  startTimeoutMs?: number;
  /** Spooled jobs return in milliseconds; this only catches a hung worker. */
  jobTimeoutMs?: number;
}

/** After this many failed starts in a row, use the fallback for a while. */
export const MAX_START_FAILURES = 3;
export const FALLBACK_COOLDOWN_MS = 10 * 60_000;

interface PendingJob {
  resolve: () => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

export class RawPrintWorker {
  private child: WorkerProcess | null = null;
  private starting: Promise<WorkerProcess> | null = null;
  private pending: PendingJob | null = null;
  private lock: Promise<unknown> = Promise.resolve();
  private startFailures = 0;
  private fallbackUntil = 0;
  /** Bumped by stop(), so a worker that finishes starting afterwards is discarded. */
  private generation = 0;

  private readonly spawn: WorkerSpawner;
  private readonly fallback?: (data: Buffer) => Promise<void>;
  private readonly now: () => number;
  private readonly startTimeoutMs: number;
  private readonly jobTimeoutMs: number;

  constructor(readonly queue: string, options: RawPrintWorkerOptions = {}) {
    this.spawn = options.spawn ?? spawnWorker;
    this.fallback = options.fallback;
    this.now = options.now ?? Date.now;
    this.startTimeoutMs = options.startTimeoutMs ?? 20_000;
    this.jobTimeoutMs = options.jobTimeoutMs ?? 10_000;
  }

  /** Starts the worker ahead of the first job. Safe to call repeatedly. */
  async warm(): Promise<void> {
    await this.ensureStarted();
  }

  isRunning(): boolean {
    return this.child !== null;
  }

  send(data: Buffer): Promise<void> {
    return this.inTurn(() => this.sendNow(data));
  }

  /**
   * Opens and closes the queue without printing, in milliseconds once the
   * worker runs, unlike listing every printer with Get-Printer (1–3 s).
   * Resolves true when the queue is usable; throws the mapped error
   * (PRINTER_NOT_FOUND, spooler not running, ...) when it isn't; resolves false
   * when the worker can't run, so the caller checks some other way.
   */
  check(): Promise<boolean> {
    return this.inTurn(async () => {
      if (this.now() < this.fallbackUntil) return false;
      let child: WorkerProcess;
      try {
        child = await this.ensureStarted();
      } catch {
        return false;
      }
      await this.request(child, '?', `Timed out checking printer "${this.queue}"`);
      return true;
    });
  }

  /** Runs one request after the ones already queued, never two at once. */
  private inTurn<T>(task: () => Promise<T>): Promise<T> {
    const result = this.lock.then(task);
    this.lock = result.catch(() => undefined);
    return result;
  }

  /** Closes the worker's stdin (it exits on its own) and fails any job in flight. */
  stop(): void {
    const child = this.child;
    this.child = null;
    this.starting = null;
    this.generation += 1;
    this.failPending(spoolerError('Printer disconnected', 'PRINTER_NOT_CONNECTED'));
    if (!child) return;
    child.stdin?.end();
    // If it doesn't exit within 2 s (e.g. stuck inside WritePrinter), kill it.
    setTimeout(() => child.kill(), 2000).unref();
  }

  private async sendNow(data: Buffer): Promise<void> {
    if (this.fallback && this.now() < this.fallbackUntil) return this.fallback(data);

    let child: WorkerProcess;
    try {
      child = await this.ensureStarted();
    } catch (err) {
      // The worker never got this job, so sending it the slow way can't double-print.
      if (!this.fallback) throw err;
      logger.warn('PRINT_WORKER_FALLBACK', { queue: this.queue, error: (err as Error).message });
      return this.fallback(data);
    }

    const startedAt = this.now();
    logger.info('SPOOLER_WRITE_STARTED', { queue: this.queue, bytes: data.length, via: 'worker' });
    await this.request(child, data.toString('base64'), `Timed out printing to "${this.queue}"`);
    logger.info('SPOOLER_WRITE_ACCEPTED', { queue: this.queue, bytes: data.length, durationMs: this.now() - startedAt, via: 'worker' });
  }

  /** Writes one protocol line and waits for its OK / ERR answer. */
  private request(child: WorkerProcess, line: string, timeoutMessage: string): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.failPending(spoolerError(timeoutMessage, 'PRINT_TIMEOUT'));
        if (this.child === child) this.child = null; // the next request starts a fresh worker
        child.kill();
      }, this.jobTimeoutMs);
      this.pending = { resolve, reject, timer };
      child.stdin?.write(line + '\n');
    });
  }

  private ensureStarted(): Promise<WorkerProcess> {
    if (this.child) return Promise.resolve(this.child);
    if (!this.starting) {
      const gen = this.generation;
      this.starting = this.start(gen).then(
        (child) => {
          this.starting = null;
          this.startFailures = 0;
          return child;
        },
        (err: Error) => {
          if (gen !== this.generation) throw err; // stopped while starting, not a real failure
          this.starting = null;
          this.startFailures += 1;
          if (this.startFailures >= MAX_START_FAILURES) {
            this.startFailures = 0;
            this.fallbackUntil = this.now() + FALLBACK_COOLDOWN_MS;
            logger.warn('PRINT_WORKER_FALLBACK', { queue: this.queue, error: err.message, cooldownMs: FALLBACK_COOLDOWN_MS });
          }
          throw err;
        },
      );
    }
    return this.starting;
  }

  private start(gen: number): Promise<WorkerProcess> {
    const startedAt = this.now();
    logger.info('PRINT_WORKER_STARTING', { queue: this.queue });

    return new Promise<WorkerProcess>((resolve, reject) => {
      let child: WorkerProcess;
      try {
        // The queue name goes in the environment, never into the command line.
        child = this.spawn('powershell.exe', windowsPrintWorkerArgs(), { POS_PRINTER_NAME: this.queue });
      } catch (err) {
        reject(err as Error);
        return;
      }

      let ready = false;
      let exited = false;
      let stderrTail = '';
      child.stderr?.on('data', (d) => { stderrTail = (stderrTail + String(d)).slice(-500); });

      const startTimer = setTimeout(() => {
        reject(new Error(`Print worker did not start within ${this.startTimeoutMs} ms`));
        child.kill();
      }, this.startTimeoutMs);

      const onGone = (reason: string) => {
        if (exited) return;
        exited = true;
        clearTimeout(startTimer);
        const detail = stderrTail.trim() || reason;
        if (!ready) {
          reject(new Error(`Print worker failed to start: ${detail}`));
          return;
        }
        // Exiting after stop() or a timeout kill is expected; only an exit
        // while this is still the live worker is worth a warning.
        if (this.child === child) {
          logger.warn('PRINT_WORKER_EXITED', { queue: this.queue, error: detail });
          this.child = null;
          this.failPending(spoolerError(`Printing to "${this.queue}" failed: the print worker stopped (${detail})`, 'PRINT_WRITE_FAILED'));
        }
      };
      child.on('exit', (code) => onGone(`exit ${code}`));
      child.on('error', (err) => onGone(err.message));
      // Writing to a worker that just died raises EPIPE here; 'exit' reports it.
      child.stdin?.on('error', () => undefined);

      if (!child.stdout) {
        reject(new Error('Print worker has no stdout'));
        child.kill();
        return;
      }
      readline.createInterface({ input: child.stdout }).on('line', (raw) => {
        const line = raw.trim();
        if (!ready) {
          if (line !== 'READY') return;
          ready = true;
          clearTimeout(startTimer);
          if (gen !== this.generation) {
            child.stdin?.end();
            reject(new Error('Print worker was stopped while starting'));
            return;
          }
          this.child = child;
          logger.info('PRINT_WORKER_READY', { queue: this.queue, durationMs: this.now() - startedAt });
          resolve(child);
          return;
        }
        if (line === 'OK') this.settlePending();
        else if (line.startsWith('ERR')) this.failPending(windowsPrintError(this.queue, line.slice(3).trim()));
      });
    });
  }

  private settlePending(): void {
    const job = this.pending;
    if (!job) return;
    this.pending = null;
    clearTimeout(job.timer);
    job.resolve();
  }

  private failPending(err: Error): void {
    const job = this.pending;
    if (!job) return;
    this.pending = null;
    clearTimeout(job.timer);
    job.reject(err);
  }
}
