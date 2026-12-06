import { CHANNELS, ALL_CHANNELS, type ChannelName } from './ipc-channels';
import type { PrinterService } from './printer/service';
import type { BackupInfo, ExportResult } from './backup';
import type { HostInfo } from './network';
import type { FirewallResult } from './firewall';
import type { UpdatesState } from './updates';

/** What the app (main.ts) provides to the renderer beyond printing. */
export interface AppActions {
  hostInfo(): Promise<HostInfo>;
  openFirewall(): Promise<FirewallResult>;
  listBackups(): BackupInfo[];
  backupNow(): Promise<BackupInfo>;
  /** Asks for confirmation in a native dialog (the page cannot confirm on its own behalf), then restores. */
  restore(name: string): Promise<{ restored: boolean }>;
  /** Lets the user pick a folder in a native dialog, then exports. Null when cancelled. */
  exportAll(): Promise<ExportResult | null>;
  /** The updater's state plus the running version (the dashboard's "Desktop app updates" card). */
  updatesState(): UpdatesStatus;
  /** Same as the tray's "Check for updates...": native dialogs report "up to date", errors, or offer the install. */
  checkForUpdates(): Promise<UpdatesStatus>;
  /** Same as the tray's "Restart to update to X": asks in a native dialog first. */
  installUpdate(): Promise<UpdatesStatus>;
}

export type UpdatesStatus = UpdatesState & { currentVersion: string };

export type IpcReply<T = unknown> = { ok: true; data: T } | { ok: false; code: string; message: string };
export type Handler = (payload: unknown) => unknown | Promise<unknown>;

const unavailable = (): never => {
  throw Object.assign(new Error('Printing is not available on this PC.'), { code: 'PRINTER_UNAVAILABLE' });
};

/** One handler per channel. `printer` is null when printer support failed to load (the rest of the app still runs). */
export function buildHandlers(printer: PrinterService | null, actions: AppActions): Record<ChannelName, Handler> {
  const p = (): PrinterService => printer ?? unavailable();
  return {
    [CHANNELS.printerStatus]: () => p().status(),
    [CHANNELS.printerDiscover]: () => p().discover(),
    [CHANNELS.printerConnect]: (payload) => p().connect(payload),
    [CHANNELS.printerDisconnect]: () => p().disconnect(),
    [CHANNELS.printerRemove]: () => p().remove(),
    [CHANNELS.printerTestPrint]: () => p().testPrint(),
    [CHANNELS.printerOpenDrawer]: () => p().openDrawer(),
    [CHANNELS.printerPrint]: (payload) => p().print(payload),
    [CHANNELS.printerJobStatus]: (jobId) => p().jobStatus(String(jobId)),
    [CHANNELS.printerRetry]: (jobId) => p().retry(String(jobId)),
    [CHANNELS.printerRecentJobs]: () => p().recentJobs(),
    [CHANNELS.backupList]: () => actions.listBackups(),
    [CHANNELS.backupNow]: () => actions.backupNow(),
    [CHANNELS.backupRestore]: (name) => {
      if (typeof name !== 'string') throw new Error('A backup name is required.');
      return actions.restore(name);
    },
    [CHANNELS.backupExport]: () => actions.exportAll(),
    [CHANNELS.hostInfo]: () => actions.hostInfo(),
    [CHANNELS.hostOpenFirewall]: () => actions.openFirewall(),
    [CHANNELS.updatesState]: () => actions.updatesState(),
    [CHANNELS.updatesCheck]: () => actions.checkForUpdates(),
    [CHANNELS.updatesInstall]: () => actions.installUpdate(),
  };
}

/** Wraps a handler so failures cross the IPC boundary with their code and message intact. */
export async function invoke(handler: Handler, payload: unknown): Promise<IpcReply> {
  try {
    return { ok: true, data: await handler(payload) };
  } catch (err) {
    const e = err as { code?: unknown; message?: unknown };
    return {
      ok: false,
      code: typeof e?.code === 'string' ? e.code : 'ERROR',
      message: typeof e?.message === 'string' ? e.message : String(err),
    };
  }
}

/**
 * Only the app's own pages may use the IPC surface: the local server origin and
 * the bundled host-info page. Anything else (a stray navigation, an embedded
 * frame) is refused.
 */
export function isTrustedUrl(url: string | undefined, port: number | null, hostInfoFileUrl: string): boolean {
  if (!url) return false;
  if (url === hostInfoFileUrl || url.startsWith(`${hostInfoFileUrl}#`) || url.startsWith(`${hostInfoFileUrl}?`)) return true;
  if (port === null) return false;
  try {
    const u = new URL(url);
    return u.protocol === 'http:' && u.hostname === '127.0.0.1' && u.port === String(port);
  } catch {
    return false;
  }
}

export interface IpcMainLike {
  handle(channel: string, listener: (event: { senderFrame?: { url?: string } | null }, payload: unknown) => unknown): void;
}

export function registerIpc(ipcMain: IpcMainLike, handlers: Record<ChannelName, Handler>, isTrusted: (url: string | undefined) => boolean): void {
  for (const channel of ALL_CHANNELS) {
    ipcMain.handle(channel, async (event, payload) => {
      if (!isTrusted(event.senderFrame?.url)) {
        return { ok: false, code: 'FORBIDDEN', message: 'This page may not use the desktop features.' } satisfies IpcReply;
      }
      return invoke(handlers[channel as ChannelName], payload);
    });
  }
}
