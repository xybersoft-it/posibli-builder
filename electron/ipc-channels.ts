// The complete IPC surface between the renderer (kiosk/admin pages served by the
// desktop server) and the Electron main process. The preload exposes exactly
// these and nothing else; main registers exactly these (see ipc.ts).

export const CHANNELS = {
  printerStatus: 'printer:status',
  printerDiscover: 'printer:discover',
  printerConnect: 'printer:connect',
  printerDisconnect: 'printer:disconnect',
  printerRemove: 'printer:remove',
  printerTestPrint: 'printer:test-print',
  printerOpenDrawer: 'printer:open-drawer',
  printerPrint: 'printer:print',
  printerJobStatus: 'printer:job-status',
  printerRetry: 'printer:retry',
  printerRecentJobs: 'printer:recent-jobs',
  backupList: 'backup:list',
  backupNow: 'backup:now',
  backupRestore: 'backup:restore',
  backupExport: 'backup:export',
  hostInfo: 'host:info',
  hostOpenFirewall: 'host:open-firewall',
  updatesState: 'updates:state',
  updatesCheck: 'updates:check',
  updatesInstall: 'updates:install',
} as const;

export type ChannelName = (typeof CHANNELS)[keyof typeof CHANNELS];
export const ALL_CHANNELS: readonly string[] = Object.values(CHANNELS);
