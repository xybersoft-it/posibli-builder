export type { ReceiptPrintJob, ReceiptPayload, ReceiptItem, PrinterConfiguration, SettingsUpdate, PrinterType, PrinterConnection } from './schemas';
import type { PrinterType, PrinterConnection } from './schemas';

export interface DiscoveredPrinter {
  id: string;
  name: string;
  address: string;
  type: PrinterType;
  connection: PrinterConnection;
  /** Bluetooth: paired at the OS level. USB: always true (it's plugged in / installed). */
  paired: boolean;
  /** Bluetooth only: whether the OS currently reports a live link (macOS only —
   *  undefined elsewhere, or if the live-status lookup itself fails). A
   *  paired-but-not-connected device still has a serial port node and can
   *  still be "discovered" here, but writing to it won't reach the printer
   *  — surfacing this avoids the UI implying a listed printer is ready to
   *  print when it isn't actually connected. */
  connected?: boolean;
}

export type PrintJobStatus = 'QUEUED' | 'PRINTING' | 'PRINTED' | 'FAILED' | 'CANCELLED';

export interface PrintJobRecord {
  jobId: string;
  status: PrintJobStatus;
  attemptCount: number;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  error?: string;
  errorCode?: BridgeErrorCode;
}

export type BridgeErrorCode =
  | 'BRIDGE_UNAVAILABLE'
  | 'PRINTER_NOT_CONFIGURED'
  | 'PRINTER_NOT_FOUND'
  | 'PRINTER_NOT_CONNECTED'
  | 'BLUETOOTH_DISABLED'
  | 'BLUETOOTH_PERMISSION_DENIED'
  | 'PRINTER_PERMISSION_DENIED'
  | 'CASH_DRAWER_NOT_ENABLED'
  | 'PRINT_TIMEOUT'
  | 'PRINT_WRITE_FAILED'
  | 'INVALID_PRINT_JOB'
  | 'INVALID_REQUEST'
  | 'DUPLICATE_JOB'
  | 'JOB_NOT_FOUND'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN_ORIGIN'
  | 'INTERNAL_ERROR';

export interface BridgeErrorResponse {
  success: false;
  code: BridgeErrorCode;
  message: string;
}

export interface HealthResponse {
  status: 'ok';
  service: 'pos-hardware-bridge';
  version: string;
  platform: NodeJS.Platform;
  printer: {
    configured: boolean;
    connected: boolean;
    name: string | null;
    /** A cash drawer is set up on this printer — the kiosk shows "Open cash drawer". */
    cashDrawer: boolean;
  };
}
