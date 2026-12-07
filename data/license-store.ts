// SQLite persistence for the desktop license runtime (token, tenant id, clock high-water mark, devices).
// The runtime verifies the token and keeps plan/features/limits in memory; nothing here is trusted for
// entitlements, so editing these rows cannot extend a license.
import Database from "better-sqlite3";
import type { DesktopMigration } from "./open-database";
import type { DeviceRecord, LicenseStore } from "../license/types";

export const LICENSE_MIGRATION: DesktopMigration = {
  id: "001-license-state",
  sql: `
    CREATE TABLE IF NOT EXISTS _desktop_kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS _desktop_devices (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, registered_at INTEGER NOT NULL, last_seen_at INTEGER NOT NULL);
  `,
};

export function createSqliteLicenseStore(file: string): LicenseStore & {
  getRecoveryHash(): string | null; putRecoveryHash(hash: string): void; close(): void;
} {
  const db = new Database(file);
  db.pragma("journal_mode = WAL"); db.pragma("synchronous = FULL"); db.pragma("busy_timeout = 10000");
  const getKv = db.prepare("SELECT value FROM _desktop_kv WHERE key = ?");
  const putKv = db.prepare("INSERT INTO _desktop_kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value");
  const get = (k: string): string | null => (getKv.get(k) as any)?.value ?? null;
  const toDevice = (r: any): DeviceRecord => ({ id: r.id, name: r.name, registeredAt: r.registered_at, lastSeenAt: r.last_seen_at });
  return {
    getToken: () => get("license.token"),
    putToken: (t) => { putKv.run("license.token", t); },
    getTenantId: () => get("license.tenant_id"),
    putTenantId: (id) => { putKv.run("license.tenant_id", id); },
    getHighWater: () => { const v = get("license.high_water"); return v === null ? null : Number(v); },
    putHighWater: (v) => { putKv.run("license.high_water", String(v)); },
    listDevices: () => db.prepare("SELECT * FROM _desktop_devices ORDER BY registered_at").all().map(toDevice),
    getDevice: (id) => { const r = db.prepare("SELECT * FROM _desktop_devices WHERE id = ?").get(id); return r ? toDevice(r) : null; },
    putDevice: (d) => {
      db.prepare("INSERT INTO _desktop_devices (id, name, registered_at, last_seen_at) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, last_seen_at = excluded.last_seen_at")
        .run(d.id, d.name, d.registeredAt, d.lastSeenAt);
    },
    removeDevice: (id) => db.prepare("DELETE FROM _desktop_devices WHERE id = ?").run(id).changes > 0,
    /** SHA-256 of the owner's recovery code (license/recovery.ts); the code itself is never stored. */
    getRecoveryHash: () => get("owner.recovery_hash"),
    putRecoveryHash: (hash: string) => { putKv.run("owner.recovery_hash", hash); },
    close: () => db.close(),
  };
}
