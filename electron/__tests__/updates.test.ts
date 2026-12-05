import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { createUpdates, type UpdatesMode } from '../updates';

class FakeUpdater extends EventEmitter {
  autoDownload = false;
  autoInstallOnAppQuit = true;
  logger: unknown = null;
  checkForUpdates = vi.fn(async () => {
    this.emit('checking-for-update');
    return null;
  });
  quitAndInstall = vi.fn();
}

function setup(mode: UpdatesMode = 'full', answers: number[] = []) {
  const updater = new FakeUpdater();
  const asked: Array<{ message: string; buttons: string[] }> = [];
  const onFinished = vi.fn();
  const updates = createUpdates({
    updater: updater as never,
    mode,
    currentVersion: '1.5.2',
    log: () => undefined,
    ask: async (o) => {
      asked.push(o);
      return answers.shift() ?? 0;
    },
    onFinished,
  });
  return { updater, updates, asked, onFinished };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('updates', () => {
  it('downloads automatically and never installs on quit unless the user postponed', () => {
    const { updater, updates } = setup();
    expect(updater.autoDownload).toBe(true);
    expect(updater.autoInstallOnAppQuit).toBe(false);
    expect(updates.installOnQuitIfReady()).toBe(false);
  });

  it('asks once a download finishes; "Restart and update" installs silently and reopens the full app', async () => {
    const { updater, updates, asked } = setup('full', [0]);
    await updates.check();
    updater.emit('update-available', { version: '1.6.0' });
    updater.emit('update-downloaded', { version: '1.6.0' });
    await tick();
    expect(asked).toHaveLength(1);
    expect(asked[0].message).toContain('1.6.0');
    expect(updater.quitAndInstall).toHaveBeenCalledWith(true, true);
    // The quit that follows must not start a second installer.
    expect(updates.installOnQuitIfReady()).toBe(false);
  });

  it('"Later" in the full app installs on quit, without reopening', async () => {
    const { updater, updates } = setup('full', [1]);
    updater.emit('update-downloaded', { version: '1.6.0' });
    await tick();
    expect(updater.quitAndInstall).not.toHaveBeenCalled();
    expect(updates.installOnQuitIfReady()).toBe(true);
    expect(updater.quitAndInstall).toHaveBeenCalledWith(true, false);
  });

  it('check-only: installs without reopening the back office; "Later" just exits', async () => {
    const a = setup('check-only', [0]);
    a.updater.emit('update-downloaded', { version: '1.6.0' });
    await tick();
    expect(a.updater.quitAndInstall).toHaveBeenCalledWith(true, false);

    const b = setup('check-only', [1]);
    b.updater.emit('update-downloaded', { version: '1.6.0' });
    await tick();
    expect(b.updater.quitAndInstall).not.toHaveBeenCalled();
    expect(b.onFinished).toHaveBeenCalled();
    expect(b.updates.installOnQuitIfReady()).toBe(false);
  });

  it('check-only exits when there is no update or the check fails, silently', async () => {
    const { updater, asked, onFinished } = setup('check-only');
    updater.emit('update-not-available', { version: '1.5.2' });
    updater.emit('error', new Error('offline'));
    await tick();
    expect(onFinished).toHaveBeenCalledTimes(2);
    expect(asked).toHaveLength(0);
  });

  it('reports "up to date" and errors only for a manual check', async () => {
    const { updater, updates, asked } = setup('full');
    await updates.check();
    updater.emit('update-not-available', { version: '1.5.2' });
    await updates.check({ manual: true });
    updater.emit('update-not-available', { version: '1.5.2' });
    await updates.check({ manual: true });
    updater.emit('error', new Error('getaddrinfo ENOTFOUND github.com'));
    await tick();
    expect(asked.map((a) => a.message)).toEqual(['Posibli is up to date.', 'Could not check for updates.']);
  });

  it('does not check again while a download is in progress or ready, and asks again from the tray', async () => {
    const { updater, updates, asked } = setup('full', [1, 1]);
    await updates.check();
    updater.emit('update-available', { version: '1.6.0' });
    await updates.check();
    expect(updater.checkForUpdates).toHaveBeenCalledTimes(1);
    updater.emit('update-downloaded', { version: '1.6.0' });
    await tick();
    await updates.check(); // background: no second prompt
    expect(asked).toHaveLength(1);
    await updates.check({ manual: true }); // tray "Restart to update"
    expect(asked).toHaveLength(2);
    expect(updater.checkForUpdates).toHaveBeenCalledTimes(1);
  });

  it('a check-only copy that became the full app reopens after installing', async () => {
    const { updater, updates } = setup('check-only', [0]);
    updates.setMode('full');
    updater.emit('update-downloaded', { version: '1.6.0' });
    await tick();
    expect(updater.quitAndInstall).toHaveBeenCalledWith(true, true);
  });

  it('disabled updates never check', async () => {
    const { updater, updates } = setup();
    updates.disable('not packaged');
    await updates.check({ manual: true });
    updates.start(0);
    await tick();
    expect(updater.checkForUpdates).not.toHaveBeenCalled();
  });
});
