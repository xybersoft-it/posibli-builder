// Posibli Cashier: a window onto the cashier app served by the Posibli Back Office, plus the receipt printer and
// cash drawer on THIS PC. It holds no data and runs no server. The back office may be on this PC or another one.
import { app, BrowserWindow, Menu, dialog, ipcMain, session, shell } from 'electron';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildHandlers, registerIpc, type AppActions } from '../electron/ipc';
import { CASHIER_CHANNELS } from './channels';
import { findBackOffice, httpProbe, kioskUrl, localCandidates, normalizeAddress } from './discover';
import { createPrinterService, type PrinterService } from '../electron/printer/service';
import { SettingsFile } from '../electron/settings';

// Compiled to <app>/cashier/main.js
const ASSETS_DIR = path.join(__dirname, 'assets');
const CONNECT_FILE = path.join(ASSETS_DIR, 'connect.html');
const CONNECT_URL = pathToFileURL(CONNECT_FILE).href;

// This runs inside the Back Office's executable (started with --cashier, see electron/entry.js), whose
// productName already decided userData (%APPDATA%\Posibli). Point it, and the browser profile, at the
// Cashier's own folder before anything uses them: the two must not share a Chromium profile, and the
// single-instance lock below is per userData, so the Cashier and the Back Office each get their own.
app.setName('Posibli Cashier');
app.setAppUserModelId('com.xybersoft.posibli.cashier'); // its own taskbar group; installer.nsh tags the shortcut
{
  const own = process.env.POSIBLI_USER_DATA_DIR || path.join(app.getPath('appData'), 'Posibli Cashier');
  app.setPath('userData', own);
  app.setPath('sessionData', own);
}

let win: BrowserWindow | null = null;
let settings: SettingsFile;
let printer: PrinterService | null = null;
let base: string | null = null; // the back office this window is showing, once connected
const log = (m: string) => console.log(`${new Date().toISOString()} [cashier] ${m}`);

const sameOrigin = (url: string | undefined, origin: string | null): boolean => {
  if (!url || !origin) return false;
  try {
    return new URL(url).origin === new URL(origin).origin;
  } catch {
    return false;
  }
};
const isConnectPage = (url: string | undefined) =>
  !!url && (url === CONNECT_URL || url.startsWith(`${CONNECT_URL}?`) || url.startsWith(`${CONNECT_URL}#`));

function showConnectPage(message?: string): void {
  base = null;
  void win?.loadFile(CONNECT_FILE, message ? { query: { msg: message } } : undefined);
}

async function openBackOffice(candidate: string): Promise<void> {
  base = candidate;
  settings.update({ hostUrl: candidate });
  await win?.loadURL(kioskUrl(candidate));
}

async function autoConnect(): Promise<void> {
  const found = await findBackOffice(localCandidates(settings.get().hostUrl), httpProbe);
  if (found) await openBackOffice(found);
  else showConnectPage();
}

function createWindow(): void {
  win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 800,
    minHeight: 560,
    show: false,
    title: 'Posibli Cashier',
    autoHideMenuBar: true,
    icon: path.join(ASSETS_DIR, 'icon.png'),
    backgroundColor: '#101315',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
    },
  });
  win.once('ready-to-show', () => {
    if (process.env.POSIBLI_NO_WINDOW !== '1') win?.show();
  });
  win.on('closed', () => {
    win = null;
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (isConnectPage(url) || sameOrigin(url, base)) return;
    event.preventDefault();
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
  });
  // The back office went away (switched off, network lost): offer to find it again instead of a blank error page.
  win.webContents.on('did-fail-load', (_e, code, _desc, url, isMainFrame) => {
    if (!isMainFrame || code === -3 /* aborted */ || isConnectPage(url)) return;
    log(`could not load ${url} (${code})`);
    showConnectPage(`The back office at ${base ?? url} did not answer. Check that Posibli Back Office is running, then connect again.`);
  });
}

const notHere = (): never => {
  throw new Error('Not available in Posibli Cashier.');
};
const noActions: AppActions = {
  hostInfo: async () => notHere(),
  openFirewall: async () => notHere(),
  listBackups: () => notHere(),
  backupNow: async () => notHere(),
  restore: async () => notHere(),
  exportAll: async () => notHere(),
};

function registerConnectIpc(): void {
  const guard = async <T>(event: { senderFrame?: { url?: string } | null }, fn: () => Promise<T>) => {
    if (!isConnectPage(event.senderFrame?.url)) return { ok: false as const, code: 'FORBIDDEN', message: 'Not allowed.' };
    try {
      return { ok: true as const, data: await fn() };
    } catch (err) {
      return { ok: false as const, code: 'ERROR', message: (err as Error).message };
    }
  };
  ipcMain.handle(CASHIER_CHANNELS.state, (e) => guard(e, async () => ({ saved: settings.get().hostUrl ?? null })));
  ipcMain.handle(CASHIER_CHANNELS.search, (e) =>
    guard(e, async () => {
      const found = await findBackOffice(localCandidates(settings.get().hostUrl), httpProbe);
      if (found) await openBackOffice(found);
      return { found };
    }),
  );
  ipcMain.handle(CASHIER_CHANNELS.connect, (e, address) =>
    guard(e, async () => {
      const candidate = typeof address === 'string' ? normalizeAddress(address) : null;
      if (!candidate) return { ok: false, message: 'That does not look like an address. Example: 192.168.1.10' };
      if (!(await httpProbe(candidate))) {
        return { ok: false, message: `Nothing answered at ${candidate}. Check the address and that Posibli Back Office is running.` };
      }
      await openBackOffice(candidate);
      return { ok: true };
    }),
  );
}

// Updates are the Back Office's job (it owns app-update.yml and elevate.exe). This program runs from the same
// executable, so starting it without --cashier and with --check-updates checks, asks and installs without
// starting a server; if the Back Office is already running it does the check itself. Either way this window
// is closed by the installer and reopened afterwards (installer.nsh).
const UPDATE_CHECK_EVERY_MS = 6 * 60 * 60 * 1000;
function askBackOfficeToCheckForUpdates(): void {
  if (!app.isPackaged || process.platform !== 'win32' || process.env.POSIBLI_NO_UPDATES === '1') return;
  const exe = process.execPath;
  if (!fs.existsSync(exe)) return log(`executable not found (${exe}); updates are not checked`);
  try {
    const child = spawn(exe, ['--check-updates'], { detached: true, stdio: 'ignore', windowsHide: true });
    child.on('error', (err) => log(`update check could not start: ${err.message}`));
    child.unref();
  } catch (err) {
    log(`update check could not start: ${(err as Error).message}`);
  }
}

async function start(): Promise<void> {
  const userData = app.getPath('userData');
  settings = new SettingsFile(userData);
  try {
    printer = createPrinterService({ dir: path.join(userData, 'printer') });
    await printer.initialize();
  } catch (err) {
    log(`printer support unavailable: ${(err as Error).message}`); // the till must still open without a printer
  }
  registerIpc(ipcMain, buildHandlers(printer, noActions), (url) => sameOrigin(url, base));
  registerConnectIpc();
  session.defaultSession.setPermissionRequestHandler((wc, _p, cb) => cb(sameOrigin(wc.getURL(), base) || isConnectPage(wc.getURL())));
  Menu.setApplicationMenu(null);
  createWindow();
  await autoConnect();
  // After the till is up, so a slow or offline check never delays the first sale.
  setTimeout(askBackOfficeToCheckForUpdates, 60_000).unref();
  setInterval(askBackOfficeToCheckForUpdates, UPDATE_CHECK_EVERY_MS).unref();
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', () => {
    void printer?.disconnect().catch(() => undefined);
  });
  app.whenReady().then(start).catch((err) => {
    dialog.showErrorBox('Posibli Cashier cannot start', String((err as Error)?.message ?? err));
    app.exit(1);
  });
}
