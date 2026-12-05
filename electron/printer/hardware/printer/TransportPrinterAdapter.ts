import { EventEmitter } from 'node:events';
import type { PrinterAdapter } from './PrinterAdapter';
import { SerialPrinterAdapter } from './SerialPrinterAdapter';
import { SpoolerPrinterAdapter } from './SpoolerPrinterAdapter';
import { connectionOf, type PrinterConfiguration } from '../../shared/schemas';
import type { DiscoveredPrinter } from '../../shared/types';
import { logger } from '../../logging/logger';

// The bridge's real adapter: discovers Bluetooth and USB printers together and
// routes each printer to the transport it needs —
//   connection 'serial'  → SerialPrinterAdapter (Bluetooth SPP, USB virtual COM)
//   connection 'spooler' → SpoolerPrinterAdapter (USB printer on an OS queue)
// Emits 'disconnect' when the serial port drops, like SerialPrinterAdapter.
export class TransportPrinterAdapter extends EventEmitter implements PrinterAdapter {
  private active: PrinterAdapter | null = null;

  constructor(
    private readonly serial: PrinterAdapter = new SerialPrinterAdapter(),
    private readonly spooler: PrinterAdapter = new SpoolerPrinterAdapter(),
  ) {
    super();
    if (serial instanceof EventEmitter) {
      serial.on('disconnect', () => { if (this.active === serial) this.emit('disconnect'); });
    }
  }

  /** Both kinds at once. One failing (e.g. no CUPS on this Mac) never hides the other. */
  async discover(): Promise<DiscoveredPrinter[]> {
    const results = await Promise.allSettled([this.serial.discover(), this.spooler.discover()]);
    const found: DiscoveredPrinter[] = [];
    results.forEach((r, i) => {
      if (r.status === 'fulfilled') found.push(...r.value);
      else logger.warn('DISCOVERY_FAILED', { transport: i === 0 ? 'serial' : 'spooler', error: (r.reason as Error)?.message });
    });
    // Bluetooth first, then USB, matching how the settings window groups them.
    return found.sort((a, b) => (a.type === b.type ? 0 : a.type === 'bluetooth' ? -1 : 1));
  }

  async connect(config: PrinterConfiguration): Promise<void> {
    const next = connectionOf(config) === 'spooler' ? this.spooler : this.serial;
    if (this.active && this.active !== next) await this.active.disconnect();
    this.active = next;
    await next.connect(config);
  }

  async disconnect(): Promise<void> {
    await this.active?.disconnect();
  }

  isConnected(): boolean {
    return this.active?.isConnected() ?? false;
  }

  async write(data: Buffer): Promise<void> {
    if (!this.active) throw Object.assign(new Error('Printer not connected'), { code: 'PRINTER_NOT_CONNECTED' });
    await this.active.write(data);
  }
}
