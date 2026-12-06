// Desktop server (sub-project B): ONE Express app composing every kept local module, on the SQLite
// data layer, serving the built client from the same origin. Cut (cloud-only) modules are stubbed
// out at bundle time by build/build-server.mjs, not here.
import express, { type Express, type Request, type Response, type NextFunction } from "express";
import { createServer, type Server } from "node:http";
import fs from "node:fs";
import path from "node:path";
import { openDatabase, type DesktopMigration } from "../data/open-database";
import { loadOrCreateSettings } from "./settings";

export interface DesktopRuntime {
  dataDir: string;
  port: number;
  dbFile: string;
  license?: unknown;
  devices?: unknown;
}
export interface DesktopServerOptions {
  dataDir: string;
  port: number;
  /** Directory holding the built client (index.html + assets). Omit to serve the API only. */
  publicDir?: string;
  baselineSql: string;
  postBaselineSql: string;
  migrations?: DesktopMigration[];
  /** Mounted before any application route (license gate, first-run endpoints). */
  mountBefore?: (app: Express, runtime: DesktopRuntime) => void | Promise<void>;
  host?: string;
}

const log = (m: string) => console.log(`${new Date().toLocaleTimeString()} [desktop] ${m}`);

export async function createDesktopServer(opts: DesktopServerOptions): Promise<{ runtime: DesktopRuntime; close(): Promise<void> }> {
  const settings = loadOrCreateSettings(opts.dataDir);
  const db = openDatabase({ dataDir: opts.dataDir, baselineSql: opts.baselineSql, postBaselineSql: opts.postBaselineSql, migrations: opts.migrations });

  // Configuration the cloud reads from .env. Set before any application module is imported: several
  // of them read these at import time.
  Object.assign(process.env, {
    NODE_ENV: "production",
    JWT_SECRET: settings.jwtSecret,
    INTERNAL_SERVICE_SECRET: settings.internalServiceSecret,
    PAYMENTS_ENCRYPTION_KEY: settings.paymentsEncryptionKey,
    DATABASE_URL: "mongodb://desktop.invalid/posibli",
    POSTGRES_ENABLED: "true",
    POSTGRES_REQUIRED: "false",
    POSTGRES_DATABASE_URL: "postgresql://desktop.invalid/posibli",
    INVENTORY_STORAGE_MODE: "mongo_only",
    ACL_STORAGE_MODE: "mongo_only",
    REPORTING_STORAGE_MODE: "mongo_only",
    SANDBOX_ENABLED: "false",
    LOYVERSE_API_KEY: "",
    LOYALTY_SERVICE_URL: `http://127.0.0.1:${opts.port}`,
    PORT: String(opts.port),
    UPLOADS_DIR: path.join(opts.dataDir, "uploads"),
    GUEST_FOLIOS_ENABLED: "false", // cut from the desktop: no 1110 account or POS_SALE_FOLIO rule in the chart
    // Not possible offline, so their Settings tabs, pages and permissions are hidden: online payments and marketplaces
    // are cut from the bundle (build/build-server.mjs), and no Loyverse sync runs here.
    UNAVAILABLE_FEATURES: "online_payments,marketplaces,pos_connector",
    // Nothing delivers webhooks here (no outbox worker), and no outside system can reach this PC to use an invoice client.
    UNAVAILABLE_MODULES: "ar_webhooks,integration_clients",
  });

  const runtime: DesktopRuntime = { dataDir: opts.dataDir, port: opts.port, dbFile: db.file };

  const { loadAppConfig } = await import("../../posibli-integration/server/config/env");
  const { initializeDatabases, shutdownDatabases, getDatabaseHealth } = await import("../../posibli-integration/server/database/index");
  const { createRequestLogger } = await import("../../posibli-integration/server/core/request-logger");
  const cors = (await import("cors")).default;

  const app = express();
  const httpServer: Server = createServer(app);
  app.set("trust proxy", "loopback");
  app.use(cors({ origin: true, credentials: true })); // same origin in practice; LAN browsers load the client from here
  app.use(express.json({ limit: "50mb", verify: (req: any, _res, buf) => { req.rawBody = buf; } }));
  app.use(express.urlencoded({ limit: "50mb", extended: false }));
  app.use(createRequestLogger("desktop", (m: string) => log(m)));

  await initializeDatabases();
  // Built-in roles (Owner, Manager, Cashier, ...: owner_id null). The cloud seeds them on every boot through
  // runMigrations() in server/index.ts, which this entry doesn't run. Idempotent, and it refreshes their
  // permissions, so an update that changes a built-in role reaches installed copies at their next start.
  const { seedSystemRoles } = await import("../../posibli-integration/server/core/migrate");
  await seedSystemRoles();
  // The Business Category list (Account page picker). Only a super admin can add entries and the desktop has none,
  // so seed the starter set here; idempotent upsert by name.
  try {
    const { seedBusinessCategories } = await import("../../posibli-integration/server/organization/business-categories");
    await seedBusinessCategories();
  } catch (e) {
    console.error("[desktop] could not seed business categories:", (e as Error)?.message ?? e);
  }

  app.get("/api/health", async (_req, res) => {
    const services = await getDatabaseHealth(loadAppConfig());
    const ok = services.mongodb.status === "healthy" && ["healthy", "disabled"].includes(services.postgresql.status);
    res.status(ok ? 200 : 503).json({ service: "desktop", status: ok ? "healthy" : "unhealthy", dbFile: path.basename(db.file), services });
  });

  runtime.license = await (await import("./license-mount")).mountLicense(app, { dataDir: opts.dataDir, dbFile: db.file });
  if (opts.mountBefore) await opts.mountBefore(app, runtime);

  // Every kept module's own registerRoutes, in one app (replaces the per-service entry-*.ts files).
  const { registerRoutes: registerCore } = await import("../../posibli-integration/server/storefront/routes");
  await registerCore(httpServer, app);
  const modules = await Promise.all([
    import("../../posibli-integration/server/loyalty/routes-loyalty").then((m) => m.registerLoyaltyRoutes),
    import("./compose-modules").then((m) => m.registerKeptModules),
  ]);
  modules[0](app);
  modules[1](app);

  // Settings › Scheduled Jobs: an in-process tick instead of the cloud's Redis queues, for the jobs that work offline.
  const { DESKTOP_JOBS, startDesktopScheduledJobs } = await import("./scheduled-jobs");
  process.env.SCHEDULED_JOBS_AVAILABLE = DESKTOP_JOBS.map((j) => j.jobKey).join(",");
  const stopScheduledJobs = startDesktopScheduledJobs(log);

  if (opts.publicDir && fs.existsSync(path.join(opts.publicDir, "index.html"))) {
    app.use(express.static(opts.publicDir));
    // The cashier (kiosk) app is built with base "/kiosk/" and lives beside the admin client.
    const kioskIndex = path.join(opts.publicDir, "kiosk", "index.html");
    app.use("/{*path}", (req: Request, res: Response, next: NextFunction) => {
      if (req.path.startsWith("/api/")) return next();
      if ((req.path === "/kiosk" || req.path.startsWith("/kiosk/")) && fs.existsSync(kioskIndex)) return res.sendFile(kioskIndex);
      res.sendFile(path.join(opts.publicDir!, "index.html"));
    });
  }

  app.use((err: any, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(err);
    console.error("[desktop] Internal Server Error:", err);
    res.status(err.status || err.statusCode || 500).json({ message: err.message || "Internal Server Error" });
  });

  await new Promise<void>((resolve, reject) => {
    httpServer.once("error", reject);
    httpServer.listen({ port: opts.port, host: opts.host ?? "0.0.0.0" }, () => resolve());
  });
  log(`serving on port ${opts.port}, data in ${opts.dataDir}`);

  return {
    runtime,
    async close() {
      stopScheduledJobs();
      await new Promise<void>((r) => httpServer.close(() => r()));
      await shutdownDatabases();
      db.close();
    },
  };
}
