import type { PrinterConfiguration } from '../../shared/schemas';
import type { DiscoveredPrinter } from '../../shared/types';

// The only adapter contract the print queue and HTTP layer know about. The
// serial (Bluetooth / USB COM) and OS-print-queue (USB) implementations, a
// future LAN one, and the test mock are all interchangeable behind this — the ESC/POS receipt builder
// only ever calls write(buffer) and never knows which transport is in use.
export interface PrinterAdapter {
  discover(): Promise<DiscoveredPrinter[]>;
  connect(config: PrinterConfiguration): Promise<void>;
  disconnect(): Promise<void>;
  isConnected(): boolean;
  write(data: Buffer): Promise<void>;
}
