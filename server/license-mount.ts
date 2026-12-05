// Wires the license runtime (license) into the desktop server: SQLite-backed store, second
// clock high-water file, owner setup via the existing owner storage, the read-only/blocked gate,
// the first-run page and the redirect to it.
import type { Express, Request, Response, NextFunction, RequestHandler } from "express";
import path from "node:path";
import {
  createLicenseRuntime, createDesktopLicenseRouter, createJsonFileStore, licenseGate, type LicenseRuntime,
} from "../license";
import { createSqliteLicenseStore } from "../data/license-store";
import setupHtml from "./ui/setup.html";

export async function mountLicense(app: Express, opts: { dataDir: string; dbFile: string }): Promise<LicenseRuntime> {
  const store = createSqliteLicenseStore(opts.dbFile);
  const runtime = createLicenseRuntime({
    store,
    highWaterFile: createJsonFileStore(path.join(opts.dataDir, "clock.json")),
    onError: (e) => console.error("[license] non-fatal:", (e as Error)?.message ?? e),
    onFirstKey: async ({ tenantId, name }) => {
      // The local tenant: same id as the key's `tid`, so a key for another store is refused later.
      const { provisionTenantForOwner } = await import("../../posibli-integration/server/services/tenant-provisioning");
      await provisionTenantForOwner(tenantId, name);
    },
  });
  await runtime.start();

  let ownerKnown = false;
  const hasOwner = async () => {
    if (ownerKnown) return true;
    const { OwnerModel } = await import("../../posibli-integration/server/models/owner");
    ownerKnown = (await OwnerModel.countDocuments({ role: "owner" })) > 0;
    return ownerKnown;
  };

  const { authMiddleware, requireRole } = await import("../../posibli-integration/server/middleware/auth");
  const requireOwner: RequestHandler = (req, res, next) =>
    authMiddleware(req, res, (err?: any) => (err ? next(err) : requireRole("owner")(req, res, next)));

  // Gate first so read-only / blocked states apply to every route registered after it.
  app.use(licenseGate(runtime));
  app.use(createDesktopLicenseRouter(runtime, {
    hasOwner,
    requireOwner,
    createOwner: async ({ username, password, tenantId }) => {
      const { ownerStorage } = await import("../../posibli-integration/server/database/mongodb/storage");
      const { hashPassword } = await import("../../posibli-integration/server/models/owner");
      const name = runtime.status().tenant?.name ?? "Store";
      await ownerStorage.create({
        id: tenantId, username: username.toLowerCase(), password_hash: await hashPassword(password),
        display_name: name, role: "owner", store_id: null, business_unit_id: null, owner_id: null,
        active: true, loyverse_api_key: null, created_by: "desktop-setup", is_sandbox: false,
      } as any);
      ownerKnown = true;
    },
  }));

  app.get("/setup", (_req, res) => { res.type("html").send(setupHtml); });

  // Browser navigations go to the setup page until a key is entered and the owner exists.
  app.use(async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (req.method !== "GET" || req.path.startsWith("/api/") || req.path === "/setup") return next();
      if (!String(req.headers.accept ?? "").includes("text/html")) return next();
      const s = runtime.status();
      if (!s.licensed || s.blocked || (!s.readOnly && !(await hasOwner()))) return res.redirect("/setup");
      next();
    } catch (e) { next(e); }
  });

  return runtime;
}
