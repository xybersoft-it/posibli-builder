import crypto from 'node:crypto';
import path from 'node:path';
import { ConfigStore } from './config/ConfigStore';
import { PrinterManager } from './hardware/printer/PrinterManager';
import type { PrinterAdapter } from './hardware/printer/PrinterAdapter';
import { PrintJobStore } from './queue/PrintJobStore';
import { PrintQueue } from './queue/PrintQueue';
import { buildTestReceipt } from './escpos/testReceipt';
import { configureLogger, logger } from './logging/logger';
import {
  connectPrinterRequestSchema,
  printerConfigFromRequest,
  receiptPrintJobSchema,
  type PrinterConfiguration,
} from './shared/schemas';
import type { DiscoveredPrinter, PrintJobRecord } from './shared/types';
import { BridgeError } from './errors';

export interface PrinterStatus {
  printer: PrinterConfiguration | null;
  connected: boolean;
  maxRetryAttempts: number;
}

export interface PrinterService {
  initialize(): Promise<void>;
  status(): Promise<PrinterStatus>;
  discover(): Promise<DiscoveredPrinter[]>;
  connect(payload: unknown): Promise<PrinterConfiguration>;
  disconnect(): Promise<void>;
  remove(): Promise<void>;
  testPrint(): Promise<void>;
  openDrawer(): Promise<void>;
  print(payload: unknown): { jobId: string; status: PrintJobRecord['status']; duplicate: boolean };
  jobStatus(jobId: string): PrintJobRecord | null;
  retry(jobId: string): { jobId: string; status: PrintJobRecord['status'] };
  recentJobs(): PrintJobRecord[];
}

export interface PrinterServiceOptions {
  /** Folder for printer.json, print-jobs.json and logs (Electron userData). */
  dir: string;
  /** Injectable for tests; production uses the Bluetooth/USB transport adapter. */
  adapter?: PrinterAdapter;
}

/**
 * The folded-in printer bridge: everything the standalone bridge's HTTP routes
 * did, as plain method calls. No pairing token, no origin checks — callers are
 * the IPC handlers in ./ipc.ts, which only answer the app's own window.
 */
export function createPrinterService({ dir, adapter }: PrinterServiceOptions): PrinterService {
  configureLogger(path.join(dir, 'logs'));
  const config = new ConfigStore(dir);
  const manager = new PrinterManager(config, adapter);
  const queue = new PrintQueue(new PrintJobStore(dir), manager, config);

  return {
    async initialize() {
      await manager.initialize();
      logger.info('BRIDGE_STARTED');
    },
    async status() {
      return {
        printer: manager.getConfiguration(),
        connected: await manager.isConnectedAccurate(),
        maxRetryAttempts: config.getAll().maxRetryAttempts,
      };
    },
    discover: () => manager.discover(),
    async connect(payload) {
      const parsed = connectPrinterRequestSchema.parse(payload);
      const printerConfig = printerConfigFromRequest(parsed, parsed.id || crypto.randomUUID());
      await manager.connect(printerConfig);
      return printerConfig;
    },
    disconnect: () => manager.disconnect(),
    remove: () => manager.removePrinter(),
    async testPrint() {
      const printer = manager.getConfiguration();
      if (!printer) throw new BridgeError('PRINTER_NOT_CONFIGURED', 'No receipt printer is configured');
      logger.info('PRINT_STARTED', { jobId: 'test-print', printer: printer.name });
      try {
        await manager.write(buildTestReceipt(printer));
      } catch (err) {
        logger.error('PRINT_FAILED', { jobId: 'test-print', printer: printer.name, error: (err as Error).message });
        throw err;
      }
      logger.info('PRINT_SUCCESS', { jobId: 'test-print', printer: printer.name });
    },
    openDrawer: () => manager.openCashDrawer(),
    print(payload) {
      const parsed = receiptPrintJobSchema.safeParse(payload);
      if (!parsed.success) {
        throw new BridgeError('INVALID_PRINT_JOB', parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
      }
      const { record, duplicate } = queue.enqueue(parsed.data);
      return { jobId: record.jobId, status: record.status, duplicate };
    },
    jobStatus: (jobId) => queue.getStatus(String(jobId)) ?? null,
    retry(jobId) {
      const record = queue.retry(String(jobId));
      return { jobId: record.jobId, status: record.status };
    },
    recentJobs: () => queue.recent(20),
  };
}
