import { mkdir, readFile, rename, writeFile, rm } from "node:fs/promises";
import path from "node:path";
import type { DeviceRecord, FileStore, LicenseStore } from "./types";

/** In-memory store for tests and for running the module without a database. */
export function createMemoryLicenseStore(): LicenseStore {
  let token: string | null = null;
  let tenantId: string | null = null;
  let highWater: number | null = null;
  const devices = new Map<string, DeviceRecord>();
  return {
    getToken: () => token,
    putToken: (t) => { token = t; },
    getTenantId: () => tenantId,
    putTenantId: (id) => { tenantId = id; },
    getHighWater: () => highWater,
    putHighWater: (v) => { highWater = v; },
    listDevices: () => Array.from(devices.values()).map((d) => ({ ...d })),
    getDevice: (id) => { const d = devices.get(id); return d ? { ...d } : null; },
    putDevice: (d) => { devices.set(d.id, { ...d }); },
    removeDevice: (id) => devices.delete(id),
  };
}

export function createMemoryFileStore(initial: string | null = null): FileStore {
  let contents = initial;
  return { read: () => contents, write: (c) => { contents = c; } };
}

/**
 * A small file on disk (the second high-water location). Writes go through a temp file and a
 * rename so a power cut cannot leave half a file; a missing file reads as null.
 */
export function createJsonFileStore(filePath: string): FileStore {
  return {
    async read() {
      try {
        return await readFile(filePath, "utf8");
      } catch (err: any) {
        if (err?.code === "ENOENT") return null;
        throw err;
      }
    },
    async write(contents) {
      await mkdir(path.dirname(filePath), { recursive: true });
      const tmp = `${filePath}.${process.pid}.tmp`;
      try {
        await writeFile(tmp, contents, "utf8");
        await rename(tmp, filePath);
      } catch (err) {
        await rm(tmp, { force: true }).catch(() => {});
        throw err;
      }
    },
  };
}
