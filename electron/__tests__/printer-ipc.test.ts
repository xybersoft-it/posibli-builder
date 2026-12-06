import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { classifySerialPort, isUsbQueue } from '../printer/hardware/printer/PrinterDiscovery';
import { MockPrinterAdapter } from '../printer/hardware/printer/MockPrinterAdapter';
import { createPrinterService, type PrinterService } from '../printer/service';
import { windowsPrintWorkerArgs } from '../printer/hardware/printer/spooler';
import { ReceiptFormatter } from '../printer/escpos/ReceiptFormatter';
import { drawerKick } from '../printer/escpos/commands';
import { BridgeError } from '../printer/errors';
import { ALL_CHANNELS, CHANNELS } from '../ipc-channels';
import { buildHandlers, invoke, isTrustedUrl, registerIpc, type AppActions } from '../ipc';

const HOST_URL = 'file:///C:/app/electron/assets/host-info.html';

const job = (jobId: string) => ({
  jobId,
  type: 'SALE_RECEIPT' as const,
  options: { openDrawer: true },
  receipt: {
    receiptNumber: 'R-1',
    date: new Date(2026, 11, 4).toISOString(),
    store: { name: 'Campus Corner' },
    items: [{ name: 'Coffee', quantity: 2, unitPrice: 50, total: 100 }],
    subtotal: 100,
    total: 100,
    payment: { method: 'CASH' },
  },
});

const connectBody = { name: 'POS-58', type: 'usb', connection: 'spooler', address: 'POS-58', cashDrawer: true };

async function waitFor(check: () => boolean, ms = 3000): Promise<void> {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > ms) throw new Error('waitFor timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
}

let dir: string;
let adapter: MockPrinterAdapter;
let svc: PrinterService;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'posibli-printer-'));
  adapter = new MockPrinterAdapter();
  svc = createPrinterService({ dir, adapter });
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('printer discovery logic', () => {
  it('classifies Windows COM ports by their PnP id', () => {
    expect(classifySerialPort({ path: 'COM5', pnpId: 'BTHENUM\\DEV_1' }, 'win32')).toBe('bluetooth');
    expect(classifySerialPort({ path: 'COM3', pnpId: 'USB\\VID_1A86' }, 'win32')).toBe('usb');
    expect(classifySerialPort({ path: 'COM9', vendorId: '1a86' }, 'win32')).toBe('usb');
    expect(classifySerialPort({ path: 'COM1' }, 'win32')).toBe('bluetooth');
  });

  it('only offers USB-attached print queues, not PDF or network printers', () => {
    expect(isUsbQueue({ name: 'POS-58', port: 'USB001' })).toBe(true);
    expect(isUsbQueue({ name: 'Epson', port: 'TMUSB001' })).toBe(true);
    expect(isUsbQueue({ name: 'Microsoft Print to PDF', port: 'PORTPROMPT:' })).toBe(false);
    expect(isUsbQueue({ name: 'Office', port: 'IP_192.168.1.5' })).toBe(false);
  });

  it('runs the Windows raw-print worker without a profile or policy surprises', () => {
    expect(windowsPrintWorkerArgs().join(' ')).toMatch(/-NoProfile/);
  });
});

describe('receipt bytes', () => {
  it('formats a sale receipt and the drawer kick is the ESC p command', () => {
    const bytes = ReceiptFormatter.buildEscPos(job('j') as never, { charactersPerLine: 32, supportsCut: false, cutPaper: false });
    expect(bytes.length).toBeGreaterThan(20);
    expect(bytes.toString('latin1')).toContain('CAMPUS CORNER');
    expect([...drawerKick(2)].slice(0, 2)).toEqual([0x1b, 0x70]);
  });
});

describe('printer service (folded-in bridge, no HTTP, no token)', () => {
  it('connects a printer, persists it, and reports status', async () => {
    const saved = await svc.connect(connectBody);
    expect(saved.address).toBe('POS-58');
    const status = await svc.status();
    expect(status.connected).toBe(true);
    expect(status.printer?.name).toBe('POS-58');
    // A new service over the same folder remembers the printer.
    const again = createPrinterService({ dir, adapter: new MockPrinterAdapter() });
    expect((await again.status()).printer?.name).toBe('POS-58');
  });

  it('validates connect and print payloads', async () => {
    await expect(svc.connect({ name: '' })).rejects.toThrow();
    await svc.connect(connectBody);
    expect(() => svc.print({ jobId: 'bad id!' })).toThrow(/INVALID|jobId|receipt/i);
  });

  it('prints a queued job once, opening the drawer with the first copy, and blocks duplicates', async () => {
    await svc.connect(connectBody);
    expect(svc.print(job('sale-1')).duplicate).toBe(false);
    await waitFor(() => adapter.writes.length === 1);
    expect(adapter.writes[0].subarray(0, 2)).toEqual(Buffer.from([0x1b, 0x70])); // drawer kick first
    await waitFor(() => svc.jobStatus('sale-1')?.status === 'PRINTED');
    expect(svc.print(job('sale-1')).duplicate).toBe(true);
    expect(adapter.writes).toHaveLength(1);
  });

  it('retries a failed write within the attempt limit', async () => {
    await svc.connect(connectBody);
    adapter.failNextWrite = true;
    svc.print(job('sale-2'));
    await waitFor(() => svc.jobStatus('sale-2')?.status === 'PRINTED', 6000);
    expect(svc.jobStatus('sale-2')?.attemptCount).toBe(2);
  });

  it('refuses to print or open the drawer without a configured printer, with machine-readable codes', async () => {
    await expect(svc.testPrint()).rejects.toMatchObject({ code: 'PRINTER_NOT_CONFIGURED' });
    await expect(svc.openDrawer()).rejects.toMatchObject({ code: 'PRINTER_NOT_CONFIGURED' });
    await svc.connect({ ...connectBody, cashDrawer: false });
    await expect(svc.openDrawer()).rejects.toMatchObject({ code: 'CASH_DRAWER_NOT_ENABLED' });
  });

  it('test print and open drawer write to the adapter', async () => {
    await svc.connect(connectBody);
    await svc.testPrint();
    await svc.openDrawer();
    expect(adapter.writes).toHaveLength(2);
  });

  it('removing the printer clears the saved configuration', async () => {
    await svc.connect(connectBody);
    await svc.remove();
    expect((await svc.status()).printer).toBeNull();
  });

  it('BridgeError keeps loose adapter codes', () => {
    expect(BridgeError.fromUnknown(Object.assign(new Error('x'), { code: 'PRINT_TIMEOUT' })).code).toBe('PRINT_TIMEOUT');
    expect(BridgeError.fromUnknown(new Error('x')).code).toBe('PRINT_WRITE_FAILED');
  });
});

describe('IPC surface', () => {
  const actions: AppActions = {
    hostInfo: async () => ({ port: 1, localUrl: '', addresses: [], primaryUrl: null, qrDataUrl: null }),
    openFirewall: async () => 'exists',
    listBackups: () => [],
    backupNow: async () => ({ name: 'n', path: 'p', kind: 'manual', createdAt: '', sizeBytes: 1 }),
    restore: async () => ({ restored: true }),
    exportAll: async () => null,
    updatesState: () => ({ status: 'idle', currentVersion: '1.6.1' }),
    checkForUpdates: async () => ({ status: 'downloading', version: '1.6.2', percent: 0, currentVersion: '1.6.1' }),
    installUpdate: async () => {
      throw Object.assign(new Error('No update has been downloaded yet. Check for updates first.'), { code: 'UPDATE_NOT_READY' });
    },
  };

  it('exposes the updater to the dashboard: state, check, and install (refused until downloaded)', async () => {
    const handlers = buildHandlers(svc, actions);
    expect(await invoke(handlers[CHANNELS.updatesState], undefined)).toEqual({ ok: true, data: { status: 'idle', currentVersion: '1.6.1' } });
    expect(await invoke(handlers[CHANNELS.updatesCheck], undefined)).toMatchObject({ ok: true, data: { status: 'downloading', version: '1.6.2' } });
    expect(await invoke(handlers[CHANNELS.updatesInstall], undefined)).toEqual({
      ok: false, code: 'UPDATE_NOT_READY', message: 'No update has been downloaded yet. Check for updates first.',
    });
  });

  it('has exactly one handler per channel', () => {
    const handlers = buildHandlers(svc, actions);
    expect(Object.keys(handlers).sort()).toEqual([...ALL_CHANNELS].sort());
  });

  it('wraps failures with code and message and does not leak stack traces', async () => {
    const handlers = buildHandlers(svc, actions);
    const reply = await invoke(handlers[CHANNELS.printerTestPrint], undefined);
    expect(reply).toEqual({ ok: false, code: 'PRINTER_NOT_CONFIGURED', message: 'No receipt printer is configured' });
    expect(await invoke(handlers[CHANNELS.hostOpenFirewall], undefined)).toEqual({ ok: true, data: 'exists' });
  });

  it('reports printing as unavailable (not a crash) when printer support failed to load', async () => {
    const handlers = buildHandlers(null, actions);
    expect(await invoke(handlers[CHANNELS.printerStatus], undefined)).toMatchObject({ ok: false, code: 'PRINTER_UNAVAILABLE' });
    expect(await invoke(handlers[CHANNELS.backupList], undefined)).toEqual({ ok: true, data: [] });
  });

  it('rejects a restore request without a name', async () => {
    const handlers = buildHandlers(svc, actions);
    expect(await invoke(handlers[CHANNELS.backupRestore], { evil: true })).toMatchObject({ ok: false });
  });

  it('trusts only the local server origin and the bundled host page', () => {
    expect(isTrustedUrl('http://127.0.0.1:5080/kiosk/', 5080, HOST_URL)).toBe(true);
    expect(isTrustedUrl('http://127.0.0.1:5081/', 5080, HOST_URL)).toBe(false);
    expect(isTrustedUrl('http://192.168.1.20:5080/', 5080, HOST_URL)).toBe(false);
    expect(isTrustedUrl('https://evil.example/', 5080, HOST_URL)).toBe(false);
    expect(isTrustedUrl('http://127.0.0.1.evil.example:5080/', 5080, HOST_URL)).toBe(false);
    expect(isTrustedUrl(HOST_URL, null, HOST_URL)).toBe(true);
    expect(isTrustedUrl('file:///C:/other.html', 5080, HOST_URL)).toBe(false);
    expect(isTrustedUrl(undefined, 5080, HOST_URL)).toBe(false);
  });

  it('registerIpc refuses untrusted senders before running any handler', async () => {
    const registered = new Map<string, (e: { senderFrame?: { url?: string } | null }, p: unknown) => unknown>();
    let ran = false;
    const handlers = buildHandlers(svc, { ...actions, listBackups: () => { ran = true; return []; } });
    registerIpc({ handle: (c, l) => void registered.set(c, l) }, handlers, (url) => url === 'http://127.0.0.1:1/');
    expect([...registered.keys()].sort()).toEqual([...ALL_CHANNELS].sort());
    const bad = await registered.get(CHANNELS.backupList)!({ senderFrame: { url: 'http://evil.example/' } }, undefined);
    expect(bad).toMatchObject({ ok: false, code: 'FORBIDDEN' });
    expect(ran).toBe(false);
    const good = await registered.get(CHANNELS.backupList)!({ senderFrame: { url: 'http://127.0.0.1:1/' } }, undefined);
    expect(good).toEqual({ ok: true, data: [] });
    expect(ran).toBe(true);
  });
});
