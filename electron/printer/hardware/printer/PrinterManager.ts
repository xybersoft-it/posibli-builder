import os from 'node:os';
import { EventEmitter } from 'node:events';
import type { PrinterAdapter } from './PrinterAdapter';
import { TransportPrinterAdapter } from './TransportPrinterAdapter';
import { MockPrinterAdapter } from './MockPrinterAdapter';
import { macOsConnectedDeviceNames } from './PrinterDiscovery';
import type { ConfigStore } from '../../config/ConfigStore';
import type { PrinterConfiguration } from '../../shared/schemas';
import type { DiscoveredPrinter } from '../../shared/types';
import { logger } from '../../logging/logger';
import { drawerKick } from '../../escpos/commands';
import { BridgeError } from '../../errors';

const RECONNECT_DELAYS_MS = [2000, 5000, 15000]; // capped backoff, then stop — see scheduleReconnect

// Bluetooth only: grace period after a fresh reconnect before the first write. Confirmed
// necessary against real hardware: the RFCOMM link reports "open" as soon as
// macOS finishes its side of the handshake, but this class of cheap printer's
// own firmware still needs a moment afterward to wake its print engine and
// start listening on its UART — bytes written immediately after "connected"
// can be dropped before the printer's parser task has even started.
const POST_CONNECT_SETTLE_MS = 800;

function makeAdapter(): PrinterAdapter {
  if (process.env.POSIBLI_PRINTER_MOCK === '1') return new MockPrinterAdapter();
  return new TransportPrinterAdapter();
}

// Owns the single active printer connection and the persisted
// PrinterConfiguration. Everything above this (HTTP routes, print queue)
// talks to the printer only through here — never through PrinterAdapter
// directly — so connection state and reconnect policy live in one place.
export class PrinterManager extends EventEmitter {
  private adapter: PrinterAdapter;
  private reconnectAttempt = 0;
  private reconnectTimer: NodeJS.Timeout | null = null;

  // `adapter` is injectable so tests can pass a MockPrinterAdapter directly
  // instead of going through PRINTER_ADAPTER env-var selection.
  constructor(private readonly config: ConfigStore, adapter: PrinterAdapter = makeAdapter()) {
    super();
    this.adapter = adapter;
    if (this.adapter instanceof EventEmitter) {
      this.adapter.on('disconnect', () => this.handleUnexpectedDisconnect());
    }
  }

  async initialize(): Promise<void> {
    const printer = this.config.getPrinter();
    if (printer?.enabled && printer.autoConnect) {
      try {
        await this.connect(printer);
      } catch (err) {
        logger.warn('PRINTER_DISCONNECTED', { printer: printer.name, error: (err as Error).message });
        // Right after login the printer (or Windows' Print Spooler) often isn't
        // ready yet. Retry in the background so the first sale doesn't have
        // to reconnect.
        this.scheduleReconnect();
      }
    }
  }

  getConfiguration(): PrinterConfiguration | null {
    return this.config.getPrinter();
  }

  /** Fast, local-only check (`port.isOpen`) — used by /health, which must
   *  never block on external process calls. Can read "connected" even after
   *  macOS has silently dropped the underlying Bluetooth link, since Node's
   *  serialport binding doesn't reliably surface that as a close/error (the
   *  same root cause behind the reconnect-per-write logic in write()). */
  isConnected(): boolean {
    return this.adapter.isConnected();
  }

  /** Cross-references the OS's own live Bluetooth connection state on macOS
   *  (~100ms via `system_profiler`) instead of trusting the local port flag
   *  — for the Settings UI's status display, where a stale "Connected"
   *  after the cashier disconnects the printer at the OS level would be
   *  actively misleading. Falls back to isConnected() elsewhere/on failure. */
  async isConnectedAccurate(): Promise<boolean> {
    const printer = this.config.getPrinter();
    if (!printer || printer.type !== 'bluetooth' || os.platform() !== 'darwin') return this.isConnected();

    const connectedNames = await macOsConnectedDeviceNames();
    if (connectedNames === null) return this.isConnected(); // lookup failed — fall back rather than report false negatively
    return connectedNames.has(printer.name);
  }

  async discover(): Promise<DiscoveredPrinter[]> {
    return this.adapter.discover();
  }

  async connect(printerConfig: PrinterConfiguration): Promise<void> {
    // Adapter itself logs 'CONNECTING' with the exact resolved device path
    // (see SerialPrinterAdapter.connect()) — this layer only adds the
    // pass/fail outcome and total duration.
    const startedAt = Date.now();
    try {
      await this.adapter.connect(printerConfig);
    } catch (err) {
      logger.error('CONNECT_FAILED', {
        printer: printerConfig.name,
        address: printerConfig.address,
        error: (err as Error).message,
        durationMs: Date.now() - startedAt,
      });
      throw err;
    }
    this.config.setPrinter(printerConfig);
    this.reconnectAttempt = 0;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    logger.info('PRINTER_CONNECTED', { printer: printerConfig.name, durationMs: Date.now() - startedAt });
    this.emit('status-changed');
  }

  async disconnect(): Promise<void> {
    await this.adapter.disconnect();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    logger.info('PRINTER_DISCONNECTED');
    this.emit('status-changed');
  }

  /** Disconnects and clears the saved printer configuration entirely — the
   *  bridge goes back to "no printer configured" (design doc: "manage
   *  printer configuration" is an explicit bridge responsibility). Distinct
   *  from disconnect(), which just drops the live connection but keeps the
   *  saved config so autoConnect can reattach to the same printer later. */
  async removePrinter(): Promise<void> {
    const printer = this.config.getPrinter();
    await this.adapter.disconnect();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.reconnectAttempt = 0;
    this.config.setPrinter(null);
    logger.info('PRINTER_DISCONNECTED', { printer: printer?.name, reason: 'removed' });
    this.emit('status-changed');
  }

  async write(data: Buffer): Promise<void> {
    // Reconnect fresh immediately before every write, rather than trusting a
    // long-lived connection. Confirmed against real hardware: some Bluetooth
    // SPP thermal printers (this one included) silently drop the underlying
    // link after a single transaction without ever surfacing a close/error
    // event — macOS's serial-over-Bluetooth port stays locally "open" and
    // keeps accepting/draining writes with no error, but the bytes never
    // reach the printer. A short reconnect handshake before each print is
    // the reliable fix; `handleUnexpectedDisconnect`'s reconnect-on-close
    // above is kept as a best-effort fallback for adapters/printers that do
    // report disconnects properly, but this is what actually makes printing
    // work for the flaky ones.
    //
    // USB printers don't have that problem — a USB-serial port reports
    // unplugging as a close, and a print queue has no link at all — so
    // they only (re)connect when not already connected, with no settle wait.
    const printer = this.config.getPrinter();
    if (printer?.type === 'bluetooth') {
      await this.connect(printer);
      logger.info('SETTLING', { printer: printer.name, settleMs: POST_CONNECT_SETTLE_MS });
      await new Promise((resolve) => setTimeout(resolve, POST_CONNECT_SETTLE_MS));
    } else if (printer && !this.adapter.isConnected()) {
      await this.connect(printer);
    }
    await this.adapter.write(data);
  }

  /**
   * Opens the cash drawer plugged into the printer's drawer port — the
   * "Open cash drawer" button (no sale). Cash sales open it with the receipt
   * instead (print job `options.openDrawer`, see PrintQueue).
   */
  async openCashDrawer(): Promise<void> {
    const printer = this.config.getPrinter();
    if (!printer) throw new BridgeError('PRINTER_NOT_CONFIGURED', 'No receipt printer is configured');
    if (!printer.cashDrawer) {
      throw new BridgeError('CASH_DRAWER_NOT_ENABLED', `No cash drawer is set up on "${printer.name}"`);
    }
    logger.info('DRAWER_OPEN_REQUESTED', { printer: printer.name, pin: printer.drawerPin ?? 2 });
    try {
      await this.write(drawerKick(printer.drawerPin ?? 2));
    } catch (err) {
      logger.error('DRAWER_OPEN_FAILED', { printer: printer.name, error: (err as Error).message });
      throw err;
    }
    logger.info('DRAWER_OPENED', { printer: printer.name });
  }

  private handleUnexpectedDisconnect(): void {
    logger.warn('PRINTER_DISCONNECTED');
    this.emit('status-changed');
    this.scheduleReconnect();
  }

  private scheduleReconnect(): void {
    const printer = this.config.getPrinter();
    if (!printer?.autoConnect || this.reconnectAttempt >= RECONNECT_DELAYS_MS.length) return;

    const delay = RECONNECT_DELAYS_MS[this.reconnectAttempt];
    this.reconnectAttempt += 1;
    this.reconnectTimer = setTimeout(() => {
      logger.info('RECONNECT_ATTEMPT', { printer: printer.name, attempt: this.reconnectAttempt });
      this.connect(printer).catch((err) => {
        logger.warn('PRINTER_DISCONNECTED', { printer: printer.name, error: (err as Error).message });
        this.scheduleReconnect();
      });
    }, delay);
  }
}
