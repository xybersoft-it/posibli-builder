// Sandboxed preload for the cashier app. Exposes window.posibli.printer (the same shape the kiosk expects from
// the all-in-one build) and window.cashier (the connect page's own calls). No ipcRenderer, no Node.
import { contextBridge, ipcRenderer } from 'electron';
import { CHANNELS } from '../electron/ipc-channels';
import { CASHIER_CHANNELS } from './channels';

type Reply = { ok: true; data: unknown } | { ok: false; code: string; message: string };

async function call<T = unknown>(channel: string, payload?: unknown): Promise<T> {
  const reply = (await ipcRenderer.invoke(channel, payload)) as Reply;
  if (!reply.ok) throw Object.freeze({ name: 'DesktopError', code: reply.code, message: reply.message });
  return reply.data as T;
}

contextBridge.exposeInMainWorld(
  'posibli',
  Object.freeze({
    isDesktop: true as const,
    printer: Object.freeze({
      status: () => call(CHANNELS.printerStatus),
      discover: () => call(CHANNELS.printerDiscover),
      connect: (config: unknown) => call(CHANNELS.printerConnect, config),
      disconnect: () => call(CHANNELS.printerDisconnect),
      remove: () => call(CHANNELS.printerRemove),
      testPrint: () => call(CHANNELS.printerTestPrint),
      openDrawer: () => call(CHANNELS.printerOpenDrawer),
      print: (job: unknown) => call(CHANNELS.printerPrint, job),
      jobStatus: (jobId: string) => call(CHANNELS.printerJobStatus, jobId),
      retry: (jobId: string) => call(CHANNELS.printerRetry, jobId),
      recentJobs: () => call(CHANNELS.printerRecentJobs),
    }),
  }),
);

// The connect screen is a local file; the kiosk page (http) never gets these calls.
if (location.protocol === 'file:') {
  contextBridge.exposeInMainWorld(
    'cashier',
    Object.freeze({
      state: () => call<{ saved: string | null }>(CASHIER_CHANNELS.state),
      search: () => call<{ found: string | null }>(CASHIER_CHANNELS.search),
      connect: (address: string) => call<{ ok: boolean; message?: string }>(CASHIER_CHANNELS.connect, address),
    }),
  );
}
