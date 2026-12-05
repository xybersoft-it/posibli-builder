import type { PrintJobStore } from './PrintJobStore';
import type { PrinterManager } from '../hardware/printer/PrinterManager';
import type { ConfigStore } from '../config/ConfigStore';
import type { ReceiptPrintJob } from '../shared/schemas';
import type { PrintJobRecord } from '../shared/types';
import { ReceiptFormatter } from '../escpos/ReceiptFormatter';
import { drawerKick } from '../escpos/commands';
import { BridgeError } from '../errors';
import { logger } from '../logging/logger';
import { RETRY_DELAY_MS } from '../config/defaults';

export interface EnqueueResult {
  record: PrintJobRecord;
  duplicate: boolean;
}

// Serial print queue: at most one job is ever being written to the printer
// at a time (a shared physical printer can't interleave two jobs' bytes),
// jobs are processed in submission order, and a `jobId` that has already
// printed successfully is never printed again (Phase 10 — duplicate
// protection). POST /print returns as soon as a job is queued; it never
// blocks on the actual print (Phase 8).
export class PrintQueue {
  private pendingIds: string[] = [];
  private draining = false;

  constructor(
    private readonly store: PrintJobStore,
    private readonly printerManager: PrinterManager,
    private readonly config: ConfigStore,
  ) {}

  enqueue(job: ReceiptPrintJob): EnqueueResult {
    const existing = this.store.get(job.jobId);

    if (existing?.record.status === 'PRINTED') {
      return { record: existing.record, duplicate: true };
    }
    if (existing && (existing.record.status === 'QUEUED' || existing.record.status === 'PRINTING')) {
      // Already in flight — submitting the same jobId again while it's still
      // being processed is treated as idempotent, not a new job.
      return { record: existing.record, duplicate: false };
    }

    // New job, or a retry of a previously FAILED/CANCELLED job re-submitted
    // under the same jobId — either way it hasn't successfully printed yet.
    const record: PrintJobRecord = {
      jobId: job.jobId,
      status: 'QUEUED',
      attemptCount: existing?.record.attemptCount ?? 0,
      createdAt: existing?.record.createdAt ?? new Date().toISOString(),
    };
    this.store.upsert({ record, job });
    logger.info('PRINT_JOB_QUEUED', { jobId: job.jobId });

    this.pendingIds.push(job.jobId);
    void this.drain();

    return { record, duplicate: false };
  }

  /** Manually retries a job that ended FAILED. Used by POST /print/:jobId/retry. */
  retry(jobId: string): PrintJobRecord {
    const entry = this.store.get(jobId);
    if (!entry) throw new BridgeError('JOB_NOT_FOUND', `No print job found for "${jobId}"`);
    if (entry.record.status !== 'FAILED') {
      throw new BridgeError('INVALID_PRINT_JOB', `Job "${jobId}" is ${entry.record.status}, not FAILED — nothing to retry`);
    }
    const record: PrintJobRecord = { ...entry.record, status: 'QUEUED', error: undefined, errorCode: undefined };
    this.store.upsert({ record, job: entry.job });
    this.pendingIds.push(jobId);
    void this.drain();
    return record;
  }

  getStatus(jobId: string): PrintJobRecord | undefined {
    return this.store.get(jobId)?.record;
  }

  recent(limit?: number): PrintJobRecord[] {
    return this.store.recent(limit);
  }

  private async drain(): Promise<void> {
    if (this.draining) return;
    this.draining = true;
    try {
      while (this.pendingIds.length > 0) {
        const jobId = this.pendingIds.shift()!;
        await this.processOnce(jobId);
      }
    } finally {
      this.draining = false;
    }
  }

  private async processOnce(jobId: string): Promise<void> {
    const entry = this.store.get(jobId);
    if (!entry || entry.record.status !== 'QUEUED') return; // cancelled/superseded between enqueue and drain

    const maxAttempts = this.config.getAll().maxRetryAttempts;
    const printerConfig = this.printerManager.getConfiguration();

    const startedAt = new Date().toISOString();
    this.store.upsert({ job: entry.job, record: { ...entry.record, status: 'PRINTING', startedAt } });
    logger.info('PRINT_STARTED', { jobId, printer: printerConfig?.name });

    try {
      if (!printerConfig) throw new BridgeError('PRINTER_NOT_CONFIGURED', 'No receipt printer is configured');
      // No isConnected() gate here — PrinterManager.write() reconnects fresh
      // before every write regardless (see its comment), so a stale-but-
      // locally-"open" connection must never block a job that a reconnect
      // would actually let through; a real failure to connect still throws
      // from write() below and is handled the same as any other print error.

      const bytes = ReceiptFormatter.buildEscPos(entry.job, {
        charactersPerLine: printerConfig.charactersPerLine,
        supportsCut: printerConfig.supportsCut,
        cutPaper: entry.job.options?.cutPaper ?? false,
      });

      // The drawer opens with the first copy only, and only on a printer that
      // has one — otherwise the receipt prints as normal.
      const kick = entry.job.options?.openDrawer && printerConfig.cashDrawer ? drawerKick(printerConfig.drawerPin ?? 2) : null;
      const copies = entry.job.options?.copies ?? 1;
      for (let i = 0; i < copies; i += 1) {
        await this.printerManager.write(i === 0 && kick ? Buffer.concat([kick, bytes]) : bytes);
      }

      const record: PrintJobRecord = {
        ...entry.record,
        status: 'PRINTED',
        attemptCount: entry.record.attemptCount + 1,
        startedAt,
        completedAt: new Date().toISOString(),
        error: undefined,
        errorCode: undefined,
      };
      this.store.upsert({ record, job: entry.job });
      logger.info('PRINT_SUCCESS', { jobId, printer: printerConfig.name });
    } catch (err) {
      const bridgeErr = BridgeError.fromUnknown(err);
      const attemptCount = entry.record.attemptCount + 1;
      const willRetry = attemptCount < maxAttempts;

      const record: PrintJobRecord = {
        ...entry.record,
        status: willRetry ? 'QUEUED' : 'FAILED',
        attemptCount,
        startedAt,
        error: bridgeErr.message,
        errorCode: bridgeErr.code,
        completedAt: willRetry ? undefined : new Date().toISOString(),
      };
      this.store.upsert({ record, job: entry.job });
      logger.error('PRINT_FAILED', { jobId, error: bridgeErr.message, printer: printerConfig?.name });

      if (willRetry) {
        // Bounded retry (Phase 11) — never an infinite loop, capped by
        // maxRetryAttempts (default 3, see config/defaults.ts).
        await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
        this.pendingIds.push(jobId);
      }
    }
  }
}
