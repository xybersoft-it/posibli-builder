// Per-install settings: secrets are generated on first run and stored in the app-data folder
// (readable by the owning user only). No default credentials exist anywhere in the desktop build.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export interface DesktopSettings {
  jwtSecret: string;
  internalServiceSecret: string;
  paymentsEncryptionKey: string;
  createdAt: string;
}
export const SETTINGS_FILE = "settings.json";

export function loadOrCreateSettings(dataDir: string): DesktopSettings {
  fs.mkdirSync(dataDir, { recursive: true });
  const file = path.join(dataDir, SETTINGS_FILE);
  if (fs.existsSync(file)) {
    const s = JSON.parse(fs.readFileSync(file, "utf8"));
    if (s.jwtSecret && s.internalServiceSecret && s.paymentsEncryptionKey) return s;
  }
  const s: DesktopSettings = {
    jwtSecret: crypto.randomBytes(48).toString("base64url"),
    internalServiceSecret: crypto.randomBytes(32).toString("base64url"),
    paymentsEncryptionKey: crypto.randomBytes(32).toString("hex"),
    createdAt: new Date().toISOString(),
  };
  fs.writeFileSync(file, JSON.stringify(s, null, 2), { mode: 0o600 });
  return s;
}
