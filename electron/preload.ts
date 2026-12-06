// Runs in the sandboxed preload context. Exposes the app's whole IPC surface as
// window.posibli and nothing else: no ipcRenderer, no Node. Bundled to one file.
import { contextBridge, ipcRenderer } from 'electron';
import { CHANNELS } from './ipc-channels';

type Reply = { ok: true; data: unknown } | { ok: false; code: string; message: string };

async function call<T = unknown>(channel: string, payload?: unknown): Promise<T> {
  const reply = (await ipcRenderer.invoke(channel, payload)) as Reply;
  // contextBridge copies only name/message/stack of an Error, which would drop `code`; a plain object keeps it.
  if (!reply.ok) throw Object.freeze({ name: 'DesktopError', code: reply.code, message: reply.message });
  return reply.data as T;
}

const api = Object.freeze({
  isDesktop: true as const,
  // No printer here: the receipt printer belongs to Posibli Cashier (cashier/preload.ts), so a page
  // running in the back office window never mistakes itself for a till with a printer.
  backup: Object.freeze({
    list: () => call(CHANNELS.backupList),
    now: () => call(CHANNELS.backupNow),
    restore: (name: string) => call(CHANNELS.backupRestore, name),
    exportAll: () => call(CHANNELS.backupExport),
  }),
  host: Object.freeze({
    info: () => call(CHANNELS.hostInfo),
    openFirewall: () => call(CHANNELS.hostOpenFirewall),
  }),
  // Settings › Desktop app updates (posibli-integration client). Each returns
  // { status, currentVersion, version?, percent?, message?, reason? }.
  updates: Object.freeze({
    state: () => call(CHANNELS.updatesState),
    check: () => call(CHANNELS.updatesCheck),
    install: () => call(CHANNELS.updatesInstall),
  }),
});

contextBridge.exposeInMainWorld('posibli', api);
