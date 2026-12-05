import fs from 'node:fs';
import path from 'node:path';
import { SHELL_SETTINGS_FILE } from './paths';

/**
 * Settings that belong to the Electron shell (not the server's secrets file,
 * which lives in the data dir and is owned by sub-project B). Stored in the
 * userData folder, outside the data dir, so restoring a backup never rewinds them.
 */
export interface ShellSettings {
  /** The port the server last ran on. Other devices bookmark it, so it is kept stable. */
  port?: number;
  /** ISO time of the last nightly backup (drives the catch-up on start). */
  lastNightlyBackupAt?: string;
  /** App version of the previous run; a change triggers the before-update backup. */
  lastRunVersion?: string;
  /** Ports for which the firewall rule is in place or the user has already answered. */
  firewall?: { port: number; state: 'allowed' | 'declined' | 'failed' };
  /** Cashier app only: the back office address this PC connected to last time. */
  hostUrl?: string;
}

export class SettingsFile {
  private data: ShellSettings;
  private readonly file: string;

  constructor(private readonly dir: string, fileName = SHELL_SETTINGS_FILE) {
    this.file = path.join(dir, fileName);
    this.data = this.read();
  }

  private read(): ShellSettings {
    try {
      const parsed = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      return parsed && typeof parsed === 'object' ? (parsed as ShellSettings) : {};
    } catch {
      return {}; // missing or corrupt: start clean rather than refuse to launch
    }
  }

  get(): ShellSettings {
    return this.data;
  }

  update(patch: Partial<ShellSettings>): ShellSettings {
    this.data = { ...this.data, ...patch };
    fs.mkdirSync(this.dir, { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf8');
    fs.renameSync(tmp, this.file);
    return this.data;
  }
}
