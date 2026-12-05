import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { SerialPort } from 'serialport';
import type { DiscoveredPrinter } from '../../shared/types';
import type { PrinterType } from '../../shared/schemas';
import { listSpoolerQueues, type SpoolerQueue } from './spooler';

const execFileAsync = promisify(execFile);

// ── Serial ports (Bluetooth SPP + USB virtual COM) ───────────────────────────
//
// There's no cross-platform, dependency-light way to run a real Bluetooth
// Classic device scan from Node without a native BLE/RFCOMM binding.
// Instead, this lists the serial/COM ports the OS already exposes for
// PAIRED Bluetooth SPP devices (see SerialPrinterAdapter for why that's
// the right transport for this class of printer) — so discovery here means
// "pair the printer in the OS Bluetooth settings first, then Discover
// Printers finds its paired SPP port," not "scan the airwaves."
//
// The same port list also carries USB printers that present a virtual COM
// port (CH340 / Prolific / FTDI / CDC-ACM) — those report USB vendor/PnP
// metadata, which is how they're told apart from Bluetooth below.
//
// A paired device still has its serial port node (and so still shows up
// here) even when the OS has no live Bluetooth link to it right now —
// confirmed against real hardware that writing to that port then silently
// goes nowhere. On macOS we cross-reference `system_profiler` for the
// live connected/not-connected state so the UI can say so honestly instead
// of implying every listed printer is actually ready to print.

/** The subset of `SerialPort.list()` output discovery looks at. */
export interface SerialPortInfo {
  path: string;
  manufacturer?: string;
  pnpId?: string;
  vendorId?: string;
}

export async function discoverSerialPrinters(): Promise<DiscoveredPrinter[]> {
  const platform = os.platform();
  const ports = await SerialPort.list();
  const classified = ports
    .map((p) => ({ port: p, type: classifySerialPort(p, platform) }))
    .filter((x): x is { port: typeof x.port; type: PrinterType } => x.type !== null);

  const needsLiveState = platform === 'darwin' && classified.some((x) => x.type === 'bluetooth');
  const connectedNames = needsLiveState ? await macOsConnectedDeviceNames() : null;

  return classified.map(({ port, type }) => {
    const name = friendlyName(port.path, port.manufacturer);
    return {
      id: port.path,
      name,
      address: port.path,
      type,
      connection: 'serial' as const,
      paired: true,
      ...(type === 'bluetooth' && connectedNames ? { connected: connectedNames.has(name) } : {}),
    };
  });
}

// Ports the OS always exposes regardless of what's paired — never a specific
// device, so never worth offering as a printer candidate. Confirmed via
// `SerialPort.list()`, which returns *no* manufacturer/vendor metadata for
// any of these on macOS — a paired device's own SPP port is indistinguishable
// from a generic one except by name, so this has to be a denylist, not an
// allowlist (an early "contains 'bluetooth'" allowlist here missed a real
// paired printer named e.g. `PT210_4C88` — no "bluetooth" in the name at all —
// while matching the generic `Bluetooth-Incoming-Port` that isn't wired to
// any device and silently swallows writes).
const DARWIN_IGNORED_PORT_NAMES = ['bluetooth-incoming-port', 'debug-console', 'wlan-debug'];

// macOS device-node names used by common USB-serial drivers.
const DARWIN_USB_PORT_NAME = /usbserial|usbmodem|wchusbserial|slab_usbtouart/i;

/**
 * Which kind of printer a serial port could be, or null to hide it.
 * USB ports carry a vendor id / USB PnP id; Bluetooth SPP ports don't.
 */
export function classifySerialPort(p: SerialPortInfo, platform: NodeJS.Platform): PrinterType | null {
  const pnp = p.pnpId ?? '';
  if (platform === 'darwin') {
    if (!/\/(tty|cu)\./i.test(p.path)) return null;
    const name = p.path.replace(/^.*\/(tty|cu)\./i, '').toLowerCase();
    if (DARWIN_IGNORED_PORT_NAMES.includes(name)) return null;
    return p.vendorId || DARWIN_USB_PORT_NAME.test(name) ? 'usb' : 'bluetooth';
  }
  if (platform === 'win32') {
    if (/^BTHENUM\\/i.test(pnp)) return 'bluetooth';
    if (p.vendorId || /^(USB|FTDIBUS|USBSER)/i.test(pnp)) return 'usb';
    // Windows has no reliable path convention for Bluetooth — surface every
    // other COM port too and let the cashier pick by friendly name, rather
    // than silently hiding a printer a stricter filter would miss.
    return 'bluetooth';
  }
  // Linux & others.
  if (/\/tty(USB|ACM)\d+$/.test(p.path) || p.vendorId) return 'usb';
  const haystack = `${p.path} ${p.manufacturer ?? ''}`.toLowerCase();
  return haystack.includes('bluetooth') || haystack.includes('rfcomm') ? 'bluetooth' : null;
}

function friendlyName(path: string, manufacturer: string | undefined): string {
  if (manufacturer) return `${manufacturer} (${path})`;
  const match = path.match(/(?:tty|cu)\.([^/]+)/);
  return match ? match[1].replace(/-SPP$/i, '').replace(/-/g, ' ') : path;
}

interface BluetoothDataType {
  SPBluetoothDataType?: Array<{
    device_connected?: Array<Record<string, unknown>>;
  }>;
}

/** Returns the set of Bluetooth device names macOS currently reports as
 *  connected, or null if the lookup fails — callers treat null as "unknown"
 *  rather than "nothing is connected." Exported so PrinterManager can use it
 *  for an accurate (non-`port.isOpen`-based) connection check — see its
 *  `isConnectedAccurate()`. */
export async function macOsConnectedDeviceNames(): Promise<Set<string> | null> {
  try {
    const { stdout } = await execFileAsync('system_profiler', ['SPBluetoothDataType', '-json'], { timeout: 5000 });
    const parsed = JSON.parse(stdout) as BluetoothDataType;
    const connected = parsed.SPBluetoothDataType?.[0]?.device_connected ?? [];
    return new Set(connected.flatMap((entry) => Object.keys(entry)));
  } catch (err) {
    // Non-critical enrichment — a failed lookup just means the UI falls
    // back to not showing live connection state, not a discovery failure.
    console.warn('[PrinterDiscovery] system_profiler lookup failed:', (err as Error).message);
    return null;
  }
}

// ── OS print queues (USB printers installed with a driver) ───────────────────

/** USB printers installed as an OS print queue (Windows spooler / CUPS). */
export async function discoverSpoolerPrinters(): Promise<DiscoveredPrinter[]> {
  const queues = await listSpoolerQueues();
  return queues.filter(isUsbQueue).map((q) => ({
    id: `spooler:${q.name}`,
    name: q.name,
    address: q.name,
    type: 'usb' as const,
    connection: 'spooler' as const,
    paired: true,
  }));
}

/** Only USB-attached queues — skips "Microsoft Print to PDF", network and fax printers. */
export function isUsbQueue(q: SpoolerQueue): boolean {
  // Windows ports: USB001…, or vendor USB port monitors such as Epson's "TMUSB001".
  // CUPS device URIs: usb://Vendor/Model?serial=…
  return /usb/i.test(q.port);
}
