import type { PrinterAdapter } from './PrinterAdapter';
import type { PrinterConfiguration } from '../../shared/schemas';
import type { DiscoveredPrinter } from '../../shared/types';

// Used by `PRINTER_ADAPTER=mock` (see dev.ts) and by every test — lets the
// kiosk frontend and the bridge's own test suite run with no physical
// SDXP-210 or Bluetooth stack present. Captures every write for assertions.
export class MockPrinterAdapter implements PrinterAdapter {
  writes: Buffer[] = [];
  private connected = false;
  failNextWrite = false;

  async discover(): Promise<DiscoveredPrinter[]> {
    return [
      { id: 'mock-sdxp210', name: 'SDXP-210 (mock)', address: 'MOCK:00:00:00', type: 'bluetooth', connection: 'serial', paired: true },
      { id: 'spooler:POS-58 (mock)', name: 'POS-58 (mock)', address: 'POS-58 (mock)', type: 'usb', connection: 'spooler', paired: true },
    ];
  }

  async connect(_config: PrinterConfiguration): Promise<void> {
    this.connected = true;
  }

  async disconnect(): Promise<void> {
    this.connected = false;
  }

  isConnected(): boolean {
    return this.connected;
  }

  async write(data: Buffer): Promise<void> {
    if (!this.connected) throw Object.assign(new Error('Printer not connected'), { code: 'PRINTER_NOT_CONNECTED' });
    if (this.failNextWrite) {
      this.failNextWrite = false;
      throw Object.assign(new Error('Simulated write failure'), { code: 'PRINT_WRITE_FAILED' });
    }
    this.writes.push(data);
  }
}
