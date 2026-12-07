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

// One store named after the business, if the tenant has no location at all (archived ones count). Cloud stores
// come from the Loyverse sync, which the desktop doesn't have; without one the Cashier refuses payment ("No stores
// are set up for sales yet"). With a single store the Cashier picks it without asking. Never fatal: the owner can
// still add one under Locations.
async function ensureDefaultStore(tenantId: string, name: string): Promise<void> {
  try {
    const to = await import("../../posibli-integration/server/inventory/transfer-orders");
    if ((await to.listStoresForTenant(tenantId)).length > 0) return;
    await to.createStoreForTenant(tenantId, name.trim() || "Main Store", null);
    console.log(`[desktop] created the default store "${name}"`);
  } catch (e) {
    console.error("[desktop] could not create the default store:", (e as Error)?.message ?? e);
  }
}

export async function mountLicense(app: Express, opts: { dataDir: string; dbFile: string }): Promise<LicenseRuntime> {
  const store = createSqliteLicenseStore(opts.dbFile);
  const runtime = createLicenseRuntime({
    store,
    highWaterFile: createJsonFileStore(path.join(opts.dataDir, "clock.json")),
    onError: (e) => console.error("[license] non-fatal:", (e as Error)?.message ?? e),
    // The plan in effect (the key's, or Basic after a trial) becomes the local tenant's plan, which is what the
    // back office and the API check. Called at start, after a key is entered, and when a trial ends while running.
    onEntitlementsChange: async ({ tenantId, plan, featureOverrides, businessUnitLimit }) => {
      const { resolveTenantForOwnerId } = await import("../../posibli-integration/server/services/tenant-provisioning");
      const { updateTenantEntitlements } = await import("../../posibli-integration/server/services/tenant-plan");
      const { getPrismaClient } = await import("../../posibli-integration/server/database/postgres/client");
      const id = await resolveTenantForOwnerId(tenantId, runtime.status().tenant?.name ?? "Store");
      await updateTenantEntitlements(id, { plan, featureOverrides });
      await getPrismaClient().tenant.update({ where: { id }, data: { businessUnitLimit } });
      console.log(`[license] plan in effect: ${plan}`);
    },
    onFirstKey: async ({ tenantId, name }) => {
      // The local tenant: same id as the key's `tid`, so a key for another store is refused later.
      const { provisionTenantForOwner } = await import("../../posibli-integration/server/services/tenant-provisioning");
      await provisionTenantForOwner(tenantId, name);
      await ensureDefaultStore(tenantId, name);
    },
  });
  await runtime.start();
  // Installs set up before the default store existed (1.6.0) get theirs at the next start.
  const tenant = runtime.status().tenant;
  if (tenant) await ensureDefaultStore(tenant.id, tenant.name);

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
    recovery: {
      getCodeHash: () => store.getRecoveryHash(),
      putCodeHash: (hash) => store.putRecoveryHash(hash),
      resetOwnerPassword: async (password, req) => {
        const { ownerStorage, auditStorage } = await import("../../posibli-integration/server/database/mongodb/storage");
        const { OwnerModel, hashPassword } = await import("../../posibli-integration/server/models/owner");
        const found = await OwnerModel.findOne({ role: "owner" }).select("id").lean() as { id?: string } | null;
        const owner = found?.id ? await ownerStorage.findById(found.id) : null;
        if (!owner) throw new Error("no owner account");
        await ownerStorage.update(owner.id, { password_hash: await hashPassword(password) });
        void auditStorage.record({
          actor_id: owner.id, actor_username: owner.username, actor_display_name: owner.display_name, actor_role: owner.role,
          owner_id: owner.id, action: "password_reset", target_type: "account", target_id: owner.id,
          amount_cents: null, payment_method: null, store_id: owner.store_id ?? null,
          detail: "Reset with the recovery code", ip: req.ip ?? null,
        } as any);
        return owner.username;
      },
      verifyOwnerPassword: async (req, password) => {
        const { ownerStorage } = await import("../../posibli-integration/server/database/mongodb/storage");
        const { verifyPassword } = await import("../../posibli-integration/server/models/owner");
        const owner = req.owner?.userId ? await ownerStorage.findById(req.owner.userId) : null;
        return Boolean(owner && owner.role === "owner" && await verifyPassword(password, owner.password_hash));
      },
    },
  }));

  app.get("/setup", (_req, res) => { res.type("html").send(setupHtml); });
  // Same page: it opens on the "forgot password" step when loaded at /recover.
  app.get("/recover", (_req, res) => { res.type("html").send(setupHtml); });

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
