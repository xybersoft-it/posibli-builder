import { app, BrowserWindow, Menu, Tray, dialog, ipcMain, nativeImage, session, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  createBackup,
  exportEverything,
  listBackups,
  restoreBackup,
  startNightlyScheduler,
  type BackupKind,
} from './backup';
import { ensureFirewallRule, type FirewallResult } from './firewall';
import { buildHandlers, isTrustedUrl, registerIpc, type AppActions, type UpdatesStatus } from './ipc';
import { getHostInfo } from './network';
import { PortUnavailableError, candidatePorts, PREFERRED_PORT, PORT_RANGE_SIZE } from './ports';
import { ServerController } from './server-controller';
import { loadCreateDesktopServer } from './server-contract';
import { SettingsFile } from './settings';
import { ensureWritableDir } from './fs-util';
import { autoUpdater } from 'electron-updater';
import { createUpdates, type Updates, type UpdatesMode } from './updates';

// Compiled to <app>/electron/main.js; the server bundle and client assets sit one level up.
const APP_ROOT = path.resolve(__dirname, '..');
const SERVER_BUNDLE = process.env.POSIBLI_SERVER_BUNDLE || path.join(APP_ROOT, 'server.cjs');
const PUBLIC_DIR = process.env.POSIBLI_PUBLIC_DIR || path.join(APP_ROOT, 'public');
const ASSETS_DIR = path.join(__dirname, 'assets');
const HOST_INFO_URL = pathToFileURL(path.join(ASSETS_DIR, 'host-info.html')).href;

app.setName('Posibli');
// Smoke tests and support staff can point the app at a scratch folder instead of the real one.
if (process.env.POSIBLI_USER_DATA_DIR) app.setPath('userData', process.env.POSIBLI_USER_DATA_DIR);

let mainWindow: BrowserWindow | null = null;
let hostWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let controller: ServerController | null = null;
// The receipt printer belongs to the cashier program (Posibli Cashier), not to the back office.
const printer = null;
let scheduler: { stop(): void } | null = null;
let settings: SettingsFile;
let dataDir = '';
let quitting = false;
let started = false; // the full app (server, window, tray) is up
let updates: Updates | null = null;
// Started by Posibli Cashier only to look for an update: no server, window or tray (see updates.ts).
const CHECK_UPDATES_FLAG = '--check-updates';
const checkOnly = process.argv.includes(CHECK_UPDATES_FLAG);

const log = (msg: string) => console.log(`${new Date().toISOString()} [shell] ${msg}`);

const localUrl = () => `http://127.0.0.1:${controller?.port ?? 0}`;

function fatal(title: string, detail: string): never {
  dialog.showErrorBox(title, detail);
  app.exit(1);
  throw new Error(detail); // unreachable in practice; satisfies `never`
}

// ── Windows ──────────────────────────────────────────────────────────────────

function webPreferences(): Electron.WebPreferences {
  return {
    preload: path.join(__dirname, 'preload.js'),
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    webSecurity: true,
    spellcheck: false,
  };
}

function isLocalOrigin(url: string): boolean {
  try {
    const u = new URL(url);
    return u.origin === new URL(localUrl()).origin;
  } catch {
    return false;
  }
}

function openExternalSafely(url: string): void {
  if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
}

function lockDownNavigation(win: BrowserWindow, allowed: (url: string) => boolean): void {
  win.webContents.setWindowOpenHandler(({ url }) => {
    openExternalSafely(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (!allowed(url)) {
      event.preventDefault();
      openExternalSafely(url);
    }
  });
}

function createMainWindow(): void {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 600,
    show: false,
    title: 'Posibli Back Office',
    autoHideMenuBar: true,
    icon: path.join(ASSETS_DIR, 'icon.png'),
    backgroundColor: '#ffffff',
    webPreferences: webPreferences(),
  });
  mainWindow = win;
  lockDownNavigation(win, isLocalOrigin);
  win.once('ready-to-show', () => {
    if (process.env.POSIBLI_NO_WINDOW !== '1') win.show();
  });
  // The host PC keeps serving other devices, so closing the window only hides it; Quit is in the tray.
  win.on('close', (event) => {
    if (!quitting) {
      event.preventDefault();
      win.hide();
    }
  });
  win.on('closed', () => {
    mainWindow = null;
  });
  void win.loadURL(localUrl());
}

function showMainWindow(): void {
  if (!mainWindow) return createMainWindow();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function showHostWindow(): void {
  if (hostWindow) {
    hostWindow.show();
    hostWindow.focus();
    return;
  }
  const win = new BrowserWindow({
    width: 480,
    height: 720,
    title: 'Posibli: connect other devices',
    autoHideMenuBar: true,
    resizable: true,
    icon: path.join(ASSETS_DIR, 'icon.png'),
    webPreferences: webPreferences(),
  });
  hostWindow = win;
  lockDownNavigation(win, (url) => url.startsWith(HOST_INFO_URL));
  win.on('closed', () => {
    hostWindow = null;
  });
  void win.loadURL(HOST_INFO_URL);
}

// ── Actions shared by the tray and the IPC surface ───────────────────────────

async function runBackup(kind: BackupKind) {
  const info = createBackup(dataDir, kind);
  if (kind === 'nightly') settings.update({ lastNightlyBackupAt: new Date().toISOString() });
  log(`backup (${kind}) written: ${info.name}`);
  return info;
}

async function chooseAndRestore(name: string): Promise<{ restored: boolean }> {
  const parent = mainWindow ?? undefined;
  const opts: Electron.MessageBoxOptions = {
    type: 'warning',
    buttons: ['Restore', 'Cancel'],
    defaultId: 1,
    cancelId: 1,
    title: 'Restore a backup',
    message: 'Restore this backup?',
    detail: `${name}\n\nEverything entered since this backup was taken will be replaced. A copy of the current data is kept first so this can be undone. The app will restart its server.`,
  };
  const { response } = parent ? await dialog.showMessageBox(parent, opts) : await dialog.showMessageBox(opts);
  if (response !== 0) return { restored: false };
  const ctl = controller!;
  await restoreBackup(dataDir, name, {
    stopServer: () => ctl.stop(),
    startServer: async () => {
      await ctl.restart();
    },
  });
  mainWindow?.loadURL(localUrl());
  return { restored: true };
}

async function pickRestoreFromDialog(): Promise<void> {
  const result = await dialog.showOpenDialog({
    title: 'Choose a backup to restore',
    defaultPath: path.join(dataDir, 'backups'),
    filters: [{ name: 'Posibli backups', extensions: ['db'] }],
    properties: ['openFile'],
  });
  const chosen = result.filePaths[0];
  if (result.canceled || !chosen) return;
  // Only files inside the backups folder can be restored (the name is validated again in restoreBackup).
  if (path.dirname(chosen) !== path.join(dataDir, 'backups')) {
    dialog.showErrorBox('Restore a backup', 'Choose a file from the backups folder that Posibli opened.');
    return;
  }
  try {
    await chooseAndRestore(path.basename(chosen));
  } catch (err) {
    dialog.showErrorBox('Restore failed', (err as Error).message);
  }
}

async function exportFlow() {
  const result = await dialog.showOpenDialog({
    title: 'Choose where to save the export',
    properties: ['openDirectory', 'createDirectory'],
  });
  const dir = result.filePaths[0];
  if (result.canceled || !dir) return null;
  const out = exportEverything(dataDir, dir);
  shell.showItemInFolder(out.databaseFile);
  return out;
}

let firewallAsking: Promise<FirewallResult> | null = null;
async function askFirewall(force: boolean): Promise<FirewallResult> {
  if (firewallAsking) return firewallAsking;
  const port = controller?.port;
  if (!port) return 'skipped';
  firewallAsking = (async () => {
    if (!force && (process.env.POSIBLI_SKIP_FIREWALL === '1' || settings.get().firewall?.port === port)) return 'skipped' as const;
    if (process.platform === 'win32' && !force) {
      const { response } = await dialog.showMessageBox({
        type: 'question',
        buttons: ['Allow', 'Not now'],
        defaultId: 0,
        cancelId: 1,
        title: 'Connect other devices',
        message: 'Let tablets and phones in your shop reach this PC?',
        detail: `Windows will ask for permission once. Posibli opens network port ${port} for your private network only. The cashier window on this PC works either way.`,
      });
      if (response !== 0) {
        settings.update({ firewall: { port, state: 'declined' } });
        return 'declined' as const;
      }
    }
    const result = await ensureFirewallRule(port);
    log(`firewall rule for port ${port}: ${result}`);
    if (result === 'exists' || result === 'added') settings.update({ firewall: { port, state: 'allowed' } });
    else if (result === 'declined' || result === 'failed') settings.update({ firewall: { port, state: result } });
    return result;
  })().finally(() => {
    firewallAsking = null;
  });
  return firewallAsking;
}

const actions: AppActions = {
  hostInfo: () => getHostInfo(controller?.port ?? 0),
  openFirewall: () => askFirewall(true),
  listBackups: () => listBackups(dataDir),
  backupNow: () => runBackup('manual'),
  restore: chooseAndRestore,
  exportAll: exportFlow,
  updatesState: updatesStatus,
  checkForUpdates: async () => {
    await updates?.check({ manual: true });
    return updatesStatus();
  },
  installUpdate: async () => {
    if (updates?.state().status !== 'ready') {
      throw Object.assign(new Error('No update has been downloaded yet. Check for updates first.'), { code: 'UPDATE_NOT_READY' });
    }
    await updates.promptInstall();
    return updatesStatus();
  },
};

function updatesStatus(): UpdatesStatus {
  const state = updates?.state() ?? { status: 'disabled' as const, reason: 'not started' };
  return { ...state, currentVersion: app.getVersion() };
}

// ── Tray ─────────────────────────────────────────────────────────────────────

function updatesMenuItem(): Electron.MenuItemConstructorOptions {
  const s = updates?.state() ?? { status: 'disabled' as const, reason: '' };
  switch (s.status) {
    case 'ready':
      return { label: `Restart to update to ${s.version}`, click: () => void updates?.promptInstall() };
    case 'downloading':
      return { label: `Downloading update ${s.version} (${s.percent}%)`, enabled: false };
    case 'checking':
      return { label: 'Checking for updates...', enabled: false };
    case 'disabled':
      return { label: `Version ${app.getVersion()}`, enabled: false };
    default:
      return { label: 'Check for updates...', click: () => void updates?.check({ manual: true }) };
  }
}

function createTray(): void {
  const image = nativeImage.createFromPath(path.join(ASSETS_DIR, 'icon.png')).resize({ width: 16, height: 16 });
  tray = new Tray(image);
  tray.setToolTip('Posibli Back Office');
  refreshTrayMenu();
  tray.on('click', showMainWindow);
  tray.on('double-click', showMainWindow);
}

function refreshTrayMenu(): void {
  if (!tray) return;
  const menu = Menu.buildFromTemplate([
    { label: 'Show Posibli Back Office', click: showMainWindow },
    { label: 'Connect other devices...', click: showHostWindow },
    { type: 'separator' },
    {
      label: 'Back up now',
      click: () => {
        runBackup('manual').then(
          (info) => dialog.showMessageBox({ type: 'info', title: 'Back up now', message: 'Backup complete.', detail: info.name }),
          (err) => dialog.showErrorBox('Backup failed', (err as Error).message),
        );
      },
    },
    { label: 'Restore from backup...', click: () => void pickRestoreFromDialog() },
    {
      label: 'Export everything...',
      click: () => {
        exportFlow().then(
          (out) => out && dialog.showMessageBox({ type: 'info', title: 'Export everything', message: 'Export complete.', detail: out.dir }),
          (err) => dialog.showErrorBox('Export failed', (err as Error).message),
        );
      },
    },
    { type: 'separator' },
    updatesMenuItem(),
    { label: 'Quit', click: () => app.quit() },
  ]);
  tray.setContextMenu(menu);
}

// ── Updates ──────────────────────────────────────────────────────────────────

function setupUpdates(mode: UpdatesMode): Updates {
  const u = createUpdates({
    updater: autoUpdater,
    mode,
    currentVersion: app.getVersion(),
    log,
    ask: async (opts) => (await dialog.showMessageBox({ ...opts, defaultId: 0, cancelId: opts.buttons.length - 1, noLink: true })).response,
    onFinished: () => {
      if (!started) app.quit();
    },
    onChange: () => refreshTrayMenu(),
  });
  // Only an installed build has app-update.yml; Windows only (the feed holds the Windows installer).
  if (!app.isPackaged) u.disable('not packaged');
  else if (process.platform !== 'win32') u.disable('not Windows');
  else if (process.env.POSIBLI_NO_UPDATES === '1') u.disable('POSIBLI_NO_UPDATES=1');
  return u;
}

async function startCheckOnly(): Promise<void> {
  updates = setupUpdates('check-only');
  if (updates.state().status === 'disabled') return void app.quit();
  // Never linger in the background: a stuck download gives up after an hour.
  setTimeout(() => {
    if (!started) app.quit();
  }, 60 * 60 * 1000).unref();
  await updates.check();
}

// ── Startup / shutdown ───────────────────────────────────────────────────────

async function start(): Promise<void> {
  const userData = app.getPath('userData');
  settings = new SettingsFile(userData);
  dataDir = path.join(userData, 'data');
  // The server bundle loads a .env from the working directory if one exists (cloud convention). An installed
  // app must never pick up a stray .env from wherever it was launched from.
  try {
    fs.mkdirSync(userData, { recursive: true });
    process.chdir(userData);
  } catch {
    // keep the launch directory; the server is configured explicitly anyway
  }

  const writable = ensureWritableDir(dataDir);
  if (!writable.ok) {
    fatal('Posibli cannot save your data', `The data folder cannot be written to:\n${dataDir}\n\n${writable.reason}\n\nCheck that the disk is not full or read-only, then start Posibli again.`);
  }

  // A new version may change the database on first start, so keep a copy of the old one first.
  const version = app.getVersion();
  if (settings.get().lastRunVersion && settings.get().lastRunVersion !== version) {
    try {
      await runBackup('pre-update');
    } catch (err) {
      log(`pre-update backup skipped: ${(err as Error).message}`);
    }
  }

  let create;
  try {
    create = loadCreateDesktopServer(SERVER_BUNDLE);
  } catch (err) {
    return fatal('Posibli cannot start', `${(err as Error).message}\n\nReinstall Posibli to repair it.`);
  }

  controller = new ServerController({
    dataDir,
    publicDir: fs.existsSync(PUBLIC_DIR) ? PUBLIC_DIR : undefined,
    create,
    candidates: candidatePorts({
      persisted: Number(process.env.POSIBLI_PORT) || settings.get().port,
      preferred: PREFERRED_PORT,
      count: PORT_RANGE_SIZE,
    }),
  });
  try {
    const port = await controller.start();
    settings.update({ port, lastRunVersion: version });
    log(`server listening on ${port}, data in ${dataDir}`);
  } catch (err) {
    if (err instanceof PortUnavailableError) {
      return fatal(
        'Posibli cannot start: network port in use',
        `Another program is using the ports Posibli needs (${err.tried[0]} to ${err.tried[err.tried.length - 1]}).\n\nClose the other program, or restart the PC, then start Posibli again.`,
      );
    }
    return fatal('Posibli cannot start', `The server did not start:\n${(err as Error).message}`);
  }

  registerIpc(
    ipcMain,
    buildHandlers(printer, actions),
    (url) => isTrustedUrl(url, controller?.port ?? null, HOST_INFO_URL),
  );

  session.defaultSession.setPermissionRequestHandler((wc, _permission, callback) => callback(isLocalOrigin(wc.getURL())));
  Menu.setApplicationMenu(null);
  createMainWindow();
  createTray();

  scheduler = startNightlyScheduler({
    getLastRunAt: () => settings.get().lastNightlyBackupAt,
    run: async () => {
      try {
        await runBackup('nightly');
      } catch (err) {
        log(`nightly backup failed: ${(err as Error).message}`);
      }
    },
  });

  // Ask about the firewall after the window is up, so the first thing a new owner sees is the app.
  void askFirewall(false).catch((err) => log(`firewall step failed: ${(err as Error).message}`));

  // A check-only copy that became the full app keeps its updater (one set of listeners on autoUpdater).
  if (updates) updates.setMode('full');
  else updates = setupUpdates('full');
  refreshTrayMenu();
  updates.start();
}

async function shutdown(): Promise<void> {
  scheduler?.stop();
  updates?.stop();
  tray?.destroy();
  try {
    // A hung close must not keep the app alive forever.
    await Promise.race([controller?.stop(), new Promise((resolve) => setTimeout(resolve, 8000))]);
  } catch (err) {
    log(`server close failed: ${(err as Error).message}`);
  }
  // An update the user postponed ("Later") installs now, after the database is closed.
  updates?.installOnQuitIfReady();
}

function startFull(): Promise<void> {
  started = true;
  return start();
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    if (argv.includes(CHECK_UPDATES_FLAG)) {
      // The Cashier asks for an update check; this running copy does it (and shows any prompt).
      void updates?.check();
      return;
    }
    if (!started) {
      // Someone opened Posibli Back Office while a check-only copy was running: become the full app.
      void startFull().catch((err) => fatal('Posibli cannot start', String((err as Error)?.message ?? err)));
      return;
    }
    if (controller?.running) showMainWindow();
  });
  app.on('window-all-closed', () => {
    // Stay alive in the tray: the server keeps serving other devices.
  });
  app.on('before-quit', (event) => {
    if (quitting) return;
    quitting = true;
    event.preventDefault();
    void shutdown().finally(() => app.exit(0));
  });
  app
    .whenReady()
    .then(() => (checkOnly ? startCheckOnly() : startFull()))
    .catch((err) => fatal('Posibli cannot start', String((err as Error)?.message ?? err)));
}
