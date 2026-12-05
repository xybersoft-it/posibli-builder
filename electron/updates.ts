// Automatic updates from the GitHub releases of posibli-builder (feed: electron/publish.cjs, baked into
// resources/app-update.yml by electron-builder). Only the Back Office runs the updater: it owns the installer's
// app-update.yml and elevate.exe, and one installer updates both programs. The Cashier asks the Back Office on
// its own PC to check by starting the shared executable with --check-updates (see cashier/main.ts).
//
// Two modes:
//   full        the running Back Office: checks on start and every few hours, downloads in the background,
//               asks before restarting (it serves other devices); "Later" installs when it is next quit.
//   check-only  a Back Office started only to check (from the Cashier): no server, no tray; asks, installs or
//               exits. "Later" never installs on exit, which would close the Cashier unasked.
// The installer closes Posibli Cashier first and reopens it afterwards (installer.nsh).

export type UpdatesMode = 'full' | 'check-only';
export type UpdatesState =
  | { status: 'disabled'; reason: string }
  | { status: 'idle' }
  | { status: 'checking' }
  | { status: 'downloading'; version: string; percent: number }
  | { status: 'ready'; version: string }
  | { status: 'error'; message: string };

/** The slice of electron-updater's AppUpdater this module uses (a fake in tests). */
export interface UpdaterLike {
  autoDownload: boolean;
  autoInstallOnAppQuit: boolean;
  logger: unknown;
  on(event: 'checking-for-update', fn: () => void): unknown;
  on(event: 'update-available' | 'update-not-available' | 'update-downloaded', fn: (info: { version: string }) => void): unknown;
  on(event: 'download-progress', fn: (p: { percent: number }) => void): unknown;
  on(event: 'error', fn: (err: Error) => void): unknown;
  checkForUpdates(): Promise<unknown>;
  quitAndInstall(isSilent?: boolean, isForceRunAfter?: boolean): void;
}

export interface UpdatesDeps {
  updater: UpdaterLike;
  mode: UpdatesMode;
  currentVersion: string;
  log: (msg: string) => void;
  /** Shows a message box; resolves to the index of the button pressed. */
  ask: (opts: { type: 'info' | 'question' | 'error'; title: string; message: string; detail?: string; buttons: string[] }) => Promise<number>;
  /** check-only mode: called when there is nothing left to do (no update, error, or "Later"). */
  onFinished?: () => void;
  /** Called on every state change (the tray menu redraws). */
  onChange?: (state: UpdatesState) => void;
}

export const CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;

export function createUpdates(deps: UpdatesDeps) {
  const { updater, log } = deps;
  let mode = deps.mode;
  let state: UpdatesState = { status: 'idle' };
  let manual = false; // the current check was asked for by the user: report "up to date" and errors
  let asked: string | null = null; // the version the user was already asked about
  let installOnQuit = false;
  let timer: ReturnType<typeof setInterval> | null = null;

  const set = (next: UpdatesState) => {
    state = next;
    deps.onChange?.(state);
  };
  const finish = () => {
    if (mode === 'check-only') deps.onFinished?.();
  };

  updater.autoDownload = true;
  // Installing on quit is done explicitly (installOnQuitIfReady), only after the user chose "Later".
  updater.autoInstallOnAppQuit = false;
  updater.logger = { info: (m: unknown) => log(`updater: ${m}`), warn: (m: unknown) => log(`updater warn: ${m}`), error: (m: unknown) => log(`updater error: ${m}`), debug: () => undefined };

  updater.on('checking-for-update', () => set({ status: 'checking' }));
  updater.on('update-available', (info) => {
    log(`update ${info.version} available (running ${deps.currentVersion}), downloading`);
    set({ status: 'downloading', version: info.version, percent: 0 });
  });
  updater.on('download-progress', (p) => {
    if (state.status === 'downloading') set({ ...state, percent: Math.round(p.percent) });
  });
  updater.on('update-not-available', () => {
    set({ status: 'idle' });
    if (manual) {
      manual = false;
      void deps.ask({ type: 'info', title: 'Posibli updates', message: 'Posibli is up to date.', detail: `Version ${deps.currentVersion}`, buttons: ['OK'] }).finally(finish);
    } else finish();
  });
  updater.on('update-downloaded', (info) => {
    log(`update ${info.version} downloaded`);
    set({ status: 'ready', version: info.version });
    manual = false;
    if (asked !== info.version) void promptInstall();
  });
  updater.on('error', (err) => {
    log(`update failed: ${err?.message ?? err}`);
    // A failed background check (offline shop, GitHub unreachable) is not worth a dialog; the next one retries.
    const wasReady = state.status === 'ready';
    if (!wasReady) set({ status: 'error', message: err?.message ?? String(err) });
    if (manual) {
      manual = false;
      void deps.ask({ type: 'error', title: 'Posibli updates', message: 'Could not check for updates.', detail: `${err?.message ?? err}\n\nCheck the internet connection and try again.`, buttons: ['OK'] }).finally(finish);
    } else finish();
  });

  async function check(opts: { manual?: boolean } = {}): Promise<void> {
    if (state.status === 'disabled') return;
    if (state.status === 'ready') {
      if (opts.manual) await promptInstall();
      return;
    }
    if (state.status === 'checking' || state.status === 'downloading') {
      if (opts.manual) manual = true; // report when this check ends
      return;
    }
    manual = !!opts.manual;
    try {
      await updater.checkForUpdates();
    } catch {
      // reported through the 'error' event
    }
  }

  async function promptInstall(): Promise<void> {
    if (state.status !== 'ready') return;
    const version = state.version;
    asked = version;
    const detail =
      mode === 'full'
        ? 'Posibli closes for about a minute while it updates, then opens again. Tablets and other PCs connected to this one reconnect by themselves. Your data stays as it is, and a backup is taken first.'
        : 'Posibli closes for about a minute while it updates, then opens again. Your data stays as it is.';
    const choice = await deps.ask({
      type: 'question',
      title: 'Posibli update',
      message: `Posibli ${version} is ready to install.`,
      detail: `${detail}\n\nYou are using version ${deps.currentVersion}.`,
      buttons: ['Restart and update', 'Later'],
    });
    if (choice === 0) {
      log(`installing ${version}`);
      installOnQuit = false; // the quit this triggers must not start a second installer

      // Silent install, then start the Back Office again only if it was running as the full app.
      updater.quitAndInstall(true, mode === 'full');
      return;
    }
    if (mode === 'full') {
      installOnQuit = true;
      log(`update ${version} postponed; it installs when Posibli is quit`);
    } else finish();
  }

  return {
    state: () => state,
    mode: () => mode,
    /** A check-only copy that became the full app (the user opened the Back Office meanwhile). */
    setMode(next: UpdatesMode): void {
      mode = next;
    },
    check,
    promptInstall,
    /** Starts the periodic background checks (full mode). */
    start(firstCheckDelayMs = 30_000): void {
      if (state.status === 'disabled' || timer) return;
      setTimeout(() => void check(), firstCheckDelayMs);
      timer = setInterval(() => void check(), CHECK_INTERVAL_MS);
      (timer as { unref?: () => void }).unref?.();
    },
    stop(): void {
      if (timer) clearInterval(timer);
      timer = null;
    },
    /** Called while quitting: installs a postponed update without starting Posibli again. */
    installOnQuitIfReady(): boolean {
      if (!installOnQuit || state.status !== 'ready') return false;
      log(`installing postponed update ${state.version} on quit`);
      updater.quitAndInstall(true, false);
      return true;
    },
    disable(reason: string): void {
      set({ status: 'disabled', reason });
    },
  };
}

export type Updates = ReturnType<typeof createUpdates>;
