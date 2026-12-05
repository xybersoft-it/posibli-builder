import fs from 'node:fs';
import path from 'node:path';

/** Creates the folder if needed and proves it can be written to. Never throws. */
export function ensureWritableDir(dir: string): { ok: true } | { ok: false; reason: string } {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const probe = path.join(dir, `.write-test-${process.pid}`);
    fs.writeFileSync(probe, 'ok');
    fs.rmSync(probe, { force: true });
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: (err as Error).message };
  }
}
