import { EventEmitter } from 'node:events';
import { SerialPort } from 'serialport';
import type { PrinterAdapter } from './PrinterAdapter';
import type { PrinterConfiguration } from '../../shared/schemas';
import type { DiscoveredPrinter } from '../../shared/types';
import { discoverSerialPrinters } from './PrinterDiscovery';
import { logger } from '../../logging/logger';

const WRITE_TIMEOUT_MS = 8000;
const CONNECT_TIMEOUT_MS = 6000;

function bridgeError(message: string, code: string): Error {
  return Object.assign(new Error(message), { code });
}

// macOS exposes two device nodes per serial port: `/dev/tty.<name>` (the
// "dial-in" node — open() succeeds immediately with no regard for whether
// the underlying connection is actually live) and `/dev/cu.<name>` (the
// "call-up" node — open() genuinely waits on/requires the connection, e.g.
// Bluetooth carrier-detect). Confirmed against real hardware: this bridge
// was connecting via the tty. node, so open()/write()/drain() all reported
// success unconditionally, whether or not Bluetooth had actually finished
// connecting to the printer — explaining print jobs that logged
// PRINT_SUCCESS but never reached the printer. Always use the cu. variant
// for an actual connection attempt so "connected" is trustworthy.
function toCallUpPath(path: string): string {
  return path.replace(/\/tty\./, '/cu.');
}

// Bluetooth Classic thermal printers (the SDXP-210 included) pair as an SPP
// (Serial Port Profile) device, which both Windows and macOS expose to
// userland as a normal serial/COM port once paired at the OS level — so a
// single serialport-based implementation covers both platforms without
// separate WindowsBluetoothPrinterAdapter / MacBluetoothPrinterAdapter
// classes. `config.address` is that port path, e.g. `/dev/tty.SDXP-210-SPP`
// on macOS or `COM5` on Windows (see PrinterDiscovery).
//
//
// USB thermal printers with a built-in USB-serial chip (CH340, Prolific,
// FTDI, CDC-ACM) show up the same way — a COM port on Windows,
// /dev/cu.usbserial-* on macOS, /dev/ttyUSB* on Linux — so this one adapter
// serves both `bluetooth` and `usb` printers whose `connection` is `serial`.
// USB-serial adapters ignore the baud rate or default to 9600, as these
// printers do.
//
// Printers with a different transport (a USB printer installed as an OS
// print queue) use SpoolerPrinterAdapter instead; TransportPrinterAdapter
// picks between them, so PrinterManager and the HTTP API never depend on
// this file directly.
export class SerialPrinterAdapter extends EventEmitter implements PrinterAdapter {
  private port: SerialPort | null = null;
  private type: PrinterConfiguration['type'] = 'bluetooth';

  async discover(): Promise<DiscoveredPrinter[]> {
    return discoverSerialPrinters();
  }

  async connect(config: PrinterConfiguration): Promise<void> {
    await this.disconnect();
    this.type = config.type;

    const resolvedPath = toCallUpPath(config.address);
    logger.info('CONNECTING', { printer: config.name, address: config.address, resolvedPath });

    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.port?.removeAllListeners();
        this.port = null;
        reject(bridgeError('Timed out connecting to printer', 'PRINT_TIMEOUT'));
      }, CONNECT_TIMEOUT_MS);

      const port = new SerialPort({ path: resolvedPath, baudRate: 9600, autoOpen: false }, (err) => {
        if (err) {
          clearTimeout(timer);
          reject(this.classifyOpenError(err));
        }
      });

      port.open((err) => {
        clearTimeout(timer);
        if (err) {
          reject(this.classifyOpenError(err));
          return;
        }
        this.port = port;
        this.attachLifecycleHandlers(port);
        resolve();
      });
    });
  }

  private classifyOpenError(err: Error): Error {
    const msg = err.message.toLowerCase();
    if (msg.includes('no such file') || msg.includes('cannot find') || msg.includes('does not exist')) {
      return bridgeError(`Printer port not found: ${err.message}`, 'PRINTER_NOT_FOUND');
    }
    if (msg.includes('permission') || msg.includes('access is denied')) {
      return this.type === 'bluetooth'
        ? bridgeError(`Bluetooth permission denied: ${err.message}`, 'BLUETOOTH_PERMISSION_DENIED')
        // On Windows "Access is denied" on a USB COM port usually means
        // another program (a vendor utility, a second bridge) has it open.
        : bridgeError(`Printer port is in use or access was denied: ${err.message}`, 'PRINTER_PERMISSION_DENIED');
    }
    return bridgeError(`Failed to connect to printer: ${err.message}`, 'PRINTER_NOT_CONNECTED');
  }

  private attachLifecycleHandlers(port: SerialPort): void {
    port.on('close', () => {
      if (this.port === port) this.port = null;
      this.emit('disconnect');
    });
    port.on('error', () => {
      if (this.port === port) this.port = null;
      this.emit('disconnect');
    });
  }

  async disconnect(): Promise<void> {
    const port = this.port;
    this.port = null;
    if (!port || !port.isOpen) return;
    await new Promise<void>((resolve) => {
      port.removeAllListeners();
      port.close(() => resolve());
    });
  }

  isConnected(): boolean {
    return !!this.port?.isOpen;
  }

  async write(data: Buffer): Promise<void> {
    const port = this.port;
    if (!port || !port.isOpen) throw bridgeError('Printer not connected', 'PRINTER_NOT_CONNECTED');

    // NOTE: chunked writes with an inter-chunk delay were tried here as a
    // workaround for suspected receive-buffer overflow on longer payloads,
    // but that made a previously-working short payload (the test receipt)
    // also fail to print — so whatever's going on, splitting the write
    // isn't it. Reverted to a single write() + drain() pending more
    // diagnosis (see pos-hardware-bridge/README.md "Troubleshooting").
    //
    // port.write()'s callback firing only means Node handed the bytes to the
    // OS driver's send buffer; port.drain()'s callback firing only means
    // that buffer was flushed out of the OS. Neither ever confirms the
    // printer itself received or parsed anything — logging both separately
    // (rather than one combined "write succeeded") is what let us rule out
    // "the write() call itself is slow/stuck" as an explanation.
    const startedAt = Date.now();
    logger.info('PORT_WRITE_STARTED', { bytes: data.length });
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(bridgeError('Timed out writing to printer', 'PRINT_TIMEOUT')), WRITE_TIMEOUT_MS);
      port.write(data, (err) => {
        if (err) {
          clearTimeout(timer);
          reject(bridgeError(`Failed to write to printer: ${err.message}`, 'PRINT_WRITE_FAILED'));
          return;
        }
        logger.info('PORT_WRITE_ACCEPTED', { bytes: data.length, durationMs: Date.now() - startedAt });
        port.drain((drainErr) => {
          clearTimeout(timer);
          if (drainErr) {
            reject(bridgeError(`Failed to flush printer output: ${drainErr.message}`, 'PRINT_WRITE_FAILED'));
            return;
          }
          logger.info('PORT_DRAINED', { bytes: data.length, durationMs: Date.now() - startedAt });
          resolve();
        });
      });
    });
  }
}
