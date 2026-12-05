// Entry of dist-desktop/server.cjs. Exposes the contract the Electron shell consumes
//   createDesktopServer({ dataDir, port, publicDir? }) -> { runtime, close() }
// and also starts itself when run directly (`node dist-desktop/server.cjs`, used by smoke tests):
//   DESKTOP_DATA_DIR=... PORT=5900 node dist-desktop/server.cjs
import path from "node:path";
// The frozen baseline, not data/generated/: an installed database never re-runs 000-baseline, so fresh
// and upgraded installs must start from the same SQL and reach the current schema through migrations.
import baselineSql from "../data/shipped/000-baseline.sql";
const postBaselineSql = ""; // included in the frozen file
import { createDesktopServer as create, type DesktopRuntime, type DesktopServerOptions } from "./index";
import { DESKTOP_MIGRATIONS } from "../data/migrations";

export type { DesktopRuntime };
export function createDesktopServer(opts: Pick<DesktopServerOptions, "dataDir" | "port" | "publicDir" | "mountBefore" | "host">) {
  return create({ ...opts, baselineSql, postBaselineSql, migrations: DESKTOP_MIGRATIONS });
}

if (require.main === module) {
  const dataDir = process.env.DESKTOP_DATA_DIR ?? path.resolve(process.cwd(), "desktop-data");
  const port = Number(process.env.PORT ?? 5900);
  const publicDir = process.env.DESKTOP_PUBLIC_DIR ?? path.resolve(__dirname, "public");
  createDesktopServer({ dataDir, port, publicDir }).then(({ close }) => {
    const stop = () => void close().then(() => process.exit(0));
    process.on("SIGINT", stop); process.on("SIGTERM", stop);
  }).catch((e) => { console.error("[desktop] fatal:", e); process.exit(1); });
}
