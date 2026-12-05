import fs from 'node:fs';
import path from 'node:path';
import { defaultSettings, type BridgeSettings } from './defaults';
import type { PrinterConfiguration } from '../shared/schemas';

// Small JSON-file-backed printer settings store. Writes are atomic (temp
// file, then rename) so a crash mid-write never leaves the file truncated.
// Unlike the standalone bridge it takes its directory as a constructor
// argument (the Electron userData folder) instead of resolving one itself.
export class ConfigStore {
  private settings: BridgeSettings;
  private readonly file: string;

  constructor(private readonly dir: string, fileName = 'printer.json') {
    fs.mkdirSync(dir, { recursive: true });
    this.file = path.join(dir, fileName);
    this.settings = this.load();
  }

  private load(): BridgeSettings {
    const base = defaultSettings();
    try {
      const parsed = JSON.parse(fs.readFileSync(this.file, 'utf8')) as Partial<BridgeSettings>;
      return { ...base, ...parsed };
    } catch {
      // Missing or corrupt file: start from defaults rather than failing startup.
      return base;
    }
  }

  private persist(): void {
    const tmp = path.join(this.dir, `.printer.json.${process.pid}.tmp`);
    fs.writeFileSync(tmp, JSON.stringify(this.settings, null, 2), 'utf8');
    fs.renameSync(tmp, this.file);
  }

  getAll(): BridgeSettings {
    return this.settings;
  }

  getPrinter(): PrinterConfiguration | null {
    return this.settings.printer;
  }

  setPrinter(printer: PrinterConfiguration | null): void {
    this.settings = { ...this.settings, printer };
    this.persist();
  }

  update(patch: Partial<Pick<BridgeSettings, 'maxRetryAttempts'>>): void {
    this.settings = { ...this.settings, ...patch };
    this.persist();
  }
}
