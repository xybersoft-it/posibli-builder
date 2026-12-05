import type { PrinterAdapter } from './PrinterAdapter';
import type { PrinterConfiguration } from '../../shared/schemas';
import type { DiscoveredPrinter } from '../../shared/types';
import { discoverSpoolerPrinters } from './PrinterDiscovery';
import { listSpoolerQueues, sendRawToQueue, runProcess, type Runner } from './spooler';
import { RawPrintWorker } from './RawPrintWorker';
import { logger } from '../../logging/logger';

/** Makes the long-lived Windows print worker for a queue (injectable for tests). */
export type PrintWorkerFactory = (queue: string, fallback: (data: Buffer) => Promise<void>) => RawPrintWorker;

const defaultWorkerFactory: PrintWorkerFactory = (queue, fallback) => new RawPrintWorker(queue, { fallback });

// A USB receipt printer installed with an OS driver — sends raw ESC/POS to its
// print queue (see spooler.ts). There's no live link to hold open: connect()
// checks the queue exists, and each write() is one print job.
//
// On Windows, writes go through a RawPrintWorker (one PowerShell kept running
// with the print code already compiled) instead of a new PowerShell per job.
// connect() starts it and uses it to check the queue, so it's ready before the
// first sale after the bridge starts; if it can't run, connect() lists the
// queues with Get-Printer and jobs fall back to the one-shot path.
export class SpoolerPrinterAdapter implements PrinterAdapter {
  private queue: string | null = null;
  private worker: RawPrintWorker | null = null;

  constructor(
    private readonly run: Runner = runProcess,
    private readonly platform: NodeJS.Platform = process.platform,
    private readonly createWorker: PrintWorkerFactory = defaultWorkerFactory,
  ) {}

  async discover(): Promise<DiscoveredPrinter[]> {
    return discoverSpoolerPrinters();
  }

  async connect(config: PrinterConfiguration): Promise<void> {
    logger.info('CONNECTING', { printer: config.name, queue: config.address });
    const queue = config.address;

    if (this.platform === 'win32') {
      if (this.worker?.queue !== queue) {
        this.stopWorker();
        this.worker = this.createWorker(queue, (data) => sendRawToQueue(queue, data, this.run, this.platform));
      }
      // Ask the worker to open the queue: this starts and compiles it (so the
      // first sale doesn't), and checks the queue in milliseconds once it runs,
      // with no Get-Printer listing (1–3 s). Only when the worker can't run
      // does the listing below decide.
      try {
        if (await this.worker.check()) {
          this.queue = queue;
          return;
        }
      } catch (err) {
        // Not installed, or the Print Spooler isn't up yet: not connected.
        this.queue = null;
        throw err;
      }
    }

    const queues = await listSpoolerQueues(this.run, this.platform);
    if (!queues.some((q) => q.name === queue)) {
      this.queue = null;
      this.stopWorker();
      throw Object.assign(new Error(`Printer "${queue}" is not installed on this computer`), { code: 'PRINTER_NOT_FOUND' });
    }
    this.queue = queue;
  }

  async disconnect(): Promise<void> {
    this.queue = null;
    this.stopWorker();
  }

  isConnected(): boolean {
    return this.queue !== null;
  }

  async write(data: Buffer): Promise<void> {
    if (!this.queue) throw Object.assign(new Error('Printer not connected'), { code: 'PRINTER_NOT_CONNECTED' });
    // The worker logs its own SPOOLER_WRITE_* events (with via: 'worker').
    if (this.worker) return this.worker.send(data);

    const startedAt = Date.now();
    logger.info('SPOOLER_WRITE_STARTED', { queue: this.queue, bytes: data.length });
    await sendRawToQueue(this.queue, data, this.run, this.platform);
    logger.info('SPOOLER_WRITE_ACCEPTED', { queue: this.queue, bytes: data.length, durationMs: Date.now() - startedAt });
  }

  private stopWorker(): void {
    this.worker?.stop();
    this.worker = null;
  }
}
