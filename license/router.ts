import express, { Router, type ErrorRequestHandler, type Request, type RequestHandler, type Response } from "express";
import type { KeyErrorCode, LicenseRuntime, MaybePromise } from "./types";
import { checkRecoveryCode, createRecoveryCode, hashRecoveryCode } from "./recovery";

/**
 * Owner password recovery. Setup hands out a one-time recovery code; only its hash is kept. Using it sets a new
 * password and replaces the code with a new one.
 */
export interface DesktopOwnerRecoveryDeps {
  getCodeHash(): MaybePromise<string | null>;
  putCodeHash(hash: string): MaybePromise<void>;
  /** Sets the owner's password (hash it inside) and returns the owner's username. */
  resetOwnerPassword(password: string, req: Request): MaybePromise<string>;
  /** True when `password` is the signed-in owner's current password (the route runs after `requireOwner`). */
  verifyOwnerPassword(req: Request, password: string): MaybePromise<boolean>;
}

export interface DesktopLicenseRouterDeps {
  /** Creates the owner account for the tenant. Hash the password inside; it is never stored or logged here. */
  createOwner(input: { username: string; password: string; tenantId: string }): MaybePromise<void>;
  /** True once an owner exists for this install; makes setup one-shot across restarts. */
  hasOwner(): MaybePromise<boolean>;
  /** Auth middleware for the owner-only device calls (list and remove). */
  requireOwner: RequestHandler;
  /** Optional: without it setup issues no recovery code and the recovery routes answer 404. */
  recovery?: DesktopOwnerRecoveryDeps;
}

/** Wrong recovery codes allowed per client address in each window, so codes can't be tried in bulk. */
const RECOVERY_MAX_FAILURES = 10;
const RECOVERY_WINDOW_MS = 15 * 60_000;

const KEY_STATUS: Record<KeyErrorCode, number> = {
  MALFORMED: 400, UNSUPPORTED_VERSION: 400, UNKNOWN_KEY: 400, BAD_SIGNATURE: 400, INVALID_PAYLOAD: 400,
  KEY_EXPIRED: 400, KEY_NOT_YET_VALID: 400, WRONG_TENANT: 409, OLDER_KEY: 409, TENANT_SETUP_FAILED: 500,
};

const USERNAME = /^[A-Za-z0-9._@+-]{3,64}$/;
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 128;

const bodyOf = (req: Request): Record<string, unknown> =>
  req.body && typeof req.body === "object" ? (req.body as Record<string, unknown>) : {};

/**
 * Express router for the JSON contract in license/README.md:
 *   GET/POST /api/desktop/license, GET/POST /api/desktop/setup, GET/POST/DELETE /api/desktop/devices.
 * No global state: everything lives in the runtime and the injected deps.
 */
export function createDesktopLicenseRouter(runtime: LicenseRuntime, deps: DesktopLicenseRouterDeps): Router {
  const router = Router();
  let creatingOwner = false;
  let recovering = false;
  const recoveryFailures = new Map<string, { count: number; since: number }>();
  const now = () => Date.now();

  /** Makes a new recovery code, stores its hash and returns the code (shown once, never stored). */
  async function issueRecoveryCode(): Promise<string> {
    const code = createRecoveryCode();
    await deps.recovery!.putCodeHash(hashRecoveryCode(code));
    return code;
  }

  router.use("/api/desktop", (_req, res, next) => { res.setHeader("Cache-Control", "no-store"); next(); });
  router.use("/api/desktop", express.json({ limit: "32kb" }), express.text({ type: "text/plain", limit: "32kb" }));

  async function licenseView() {
    const devices = await runtime.devices.list();
    return { ...runtime.status(), devices: { used: devices.length, seats: runtime.status().seats } };
  }

  // ----- license -------------------------------------------------------------------------------

  router.get("/api/desktop/license", async (_req, res, next) => {
    try { res.json(await licenseView()); } catch (err) { next(err); }
  });

  router.post("/api/desktop/license", async (req, res, next) => {
    try {
      const text = typeof req.body === "string" ? req.body : bodyOf(req).key;
      const result = await runtime.enterKey(text as string);
      if (result.ok) return void res.json(result);
      res.status(KEY_STATUS[result.code]).json(result);
    } catch (err) { next(err); }
  });

  // ----- first-run owner setup ----------------------------------------------------------------

  router.get("/api/desktop/setup", async (_req, res, next) => {
    try {
      const status = runtime.status();
      const ownerExists = Boolean(await deps.hasOwner());
      res.json({
        state: status.state,
        needsKey: !status.licensed,
        needsSetup: status.licensed && !status.blocked && !status.readOnly && !ownerExists,
        ownerExists,
        tenant: status.tenant,
      });
    } catch (err) { next(err); }
  });

  router.post("/api/desktop/setup", async (req: Request, res: Response, next) => {
    try {
      const status = runtime.status();
      if (!status.licensed || status.blocked) {
        return void res.status(403).json({ ok: false, code: "LICENSE_REQUIRED", message: status.message });
      }
      if (status.readOnly) {
        return void res.status(403).json({ ok: false, code: "LICENSE_EXPIRED", message: "The license has expired. Enter a renewed product key before setting up the owner." });
      }
      if (creatingOwner) {
        return void res.status(409).json({ ok: false, code: "SETUP_IN_PROGRESS", message: "Setup is already in progress." });
      }
      creatingOwner = true;
      try {
        if (await deps.hasOwner()) {
          return void res.status(409).json({ ok: false, code: "SETUP_DONE", message: "This store already has an owner. Sign in instead." });
        }
        const body = bodyOf(req);
        const username = typeof body.username === "string" ? body.username.trim() : "";
        const password = body.password;
        if (!USERNAME.test(username)) {
          return void res.status(400).json({ ok: false, code: "INVALID_INPUT", message: "Choose a username of 3 to 64 letters, numbers, dots, dashes or underscores, with no spaces." });
        }
        if (typeof password !== "string" || password.length < MIN_PASSWORD || password.length > MAX_PASSWORD) {
          return void res.status(400).json({ ok: false, code: "INVALID_INPUT", message: `Choose a password of ${MIN_PASSWORD} to ${MAX_PASSWORD} characters.` });
        }
        let recoveryCode: string | undefined;
        try {
          // The code's hash is stored first: a stray hash without an owner is harmless, an owner without one is not.
          if (deps.recovery) recoveryCode = await issueRecoveryCode();
          await deps.createOwner({ username, password, tenantId: status.tenant!.id });
        } catch {
          return void res.status(500).json({ ok: false, code: "SETUP_FAILED", message: "The owner account could not be created. Try again." });
        }
        res.status(201).json({ ok: true, tenant: status.tenant, ...(recoveryCode ? { recoveryCode } : {}) });
      } finally {
        creatingOwner = false;
      }
    } catch (err) { next(err); }
  });

  // ----- owner password recovery ------------------------------------------------------------------

  router.get("/api/desktop/recover", async (_req, res, next) => {
    try {
      if (!deps.recovery) return void res.status(404).json({ ok: false, code: "NOT_AVAILABLE" });
      const available = Boolean(await deps.hasOwner()) && Boolean(await deps.recovery.getCodeHash());
      res.json({ available });
    } catch (err) { next(err); }
  });

  router.post("/api/desktop/recover", async (req: Request, res: Response, next) => {
    try {
      if (!deps.recovery) return void res.status(404).json({ ok: false, code: "NOT_AVAILABLE" });
      const ip = req.ip ?? req.socket?.remoteAddress ?? "?";
      const seen = recoveryFailures.get(ip);
      if (seen && now() - seen.since > RECOVERY_WINDOW_MS) recoveryFailures.delete(ip);
      if ((recoveryFailures.get(ip)?.count ?? 0) >= RECOVERY_MAX_FAILURES) {
        return void res.status(429).json({ ok: false, code: "TOO_MANY_ATTEMPTS", message: "Too many wrong codes. Wait 15 minutes and try again." });
      }
      const body = bodyOf(req);
      const password = body.password;
      if (typeof body.code !== "string" || !body.code.trim()) {
        return void res.status(400).json({ ok: false, code: "INVALID_INPUT", message: "Enter the recovery code." });
      }
      if (typeof password !== "string" || password.length < MIN_PASSWORD || password.length > MAX_PASSWORD) {
        return void res.status(400).json({ ok: false, code: "INVALID_INPUT", message: `Choose a password of ${MIN_PASSWORD} to ${MAX_PASSWORD} characters.` });
      }
      if (recovering) return void res.status(409).json({ ok: false, code: "RECOVERY_IN_PROGRESS", message: "A reset is already in progress. Try again." });
      recovering = true;
      try {
        const stored = await deps.recovery.getCodeHash();
        if (!stored || !(await deps.hasOwner())) {
          return void res.status(404).json({ ok: false, code: "NO_RECOVERY_CODE", message: "This store has no recovery code." });
        }
        if (!checkRecoveryCode(body.code, stored)) {
          const f = recoveryFailures.get(ip);
          recoveryFailures.set(ip, f ? { ...f, count: f.count + 1 } : { count: 1, since: now() });
          return void res.status(401).json({ ok: false, code: "WRONG_CODE", message: "That recovery code is not right. Check it and try again." });
        }
        recoveryFailures.delete(ip);
        // Password first: if it fails, the old code still works. Then the used code is replaced (the lock above
        // keeps two requests from using it at once).
        const username = await deps.recovery.resetOwnerPassword(password, req);
        const recoveryCode = await issueRecoveryCode();
        res.json({ ok: true, username, recoveryCode });
      } finally {
        recovering = false;
      }
    } catch (err) { next(err); }
  });

  router.post("/api/desktop/recovery-code", deps.requireOwner, async (req: Request, res: Response, next) => {
    try {
      if (!deps.recovery) return void res.status(404).json({ ok: false, code: "NOT_AVAILABLE" });
      const password = bodyOf(req).password;
      if (typeof password !== "string" || !(await deps.recovery.verifyOwnerPassword(req, password))) {
        return void res.status(401).json({ ok: false, code: "WRONG_PASSWORD", message: "Your password is not right." });
      }
      res.json({ ok: true, recoveryCode: await issueRecoveryCode() });
    } catch (err) { next(err); }
  });

  // ----- devices --------------------------------------------------------------------------------

  router.get("/api/desktop/devices", deps.requireOwner, async (_req, res, next) => {
    try {
      const devices = await runtime.devices.list();
      res.json({ seats: runtime.status().seats, used: devices.length, devices });
    } catch (err) { next(err); }
  });

  router.post("/api/desktop/devices", async (req, res, next) => {
    try {
      const body = bodyOf(req);
      const result = await runtime.devices.register(body.deviceId as string, body.name as string);
      if (!result.ok) {
        const code = result.code === "INVALID_DEVICE" ? 400 : result.code === "SEAT_LIMIT" ? 409 : 403;
        return void res.status(code).json(result);
      }
      const used = (await runtime.devices.list()).length;
      res.status(result.created ? 201 : 200).json({ ...result, seats: runtime.status().seats, used });
    } catch (err) { next(err); }
  });

  router.delete("/api/desktop/devices/:id", deps.requireOwner, async (req, res, next) => {
    try {
      const removed = await runtime.devices.remove(req.params.id as string);
      if (!removed) return void res.status(404).json({ ok: false, code: "NOT_FOUND", message: "That device is not registered." });
      const used = (await runtime.devices.list()).length;
      res.json({ ok: true, seats: runtime.status().seats, used });
    } catch (err) { next(err); }
  });

  // Body-parser failures become JSON instead of an HTML error page.
  const bodyErrors: ErrorRequestHandler = (err, _req, res, next) => {
    if (err?.type === "entity.too.large") return void res.status(413).json({ ok: false, code: "TOO_LARGE", message: "That request is too large." });
    if (err?.type === "entity.parse.failed") return void res.status(400).json({ ok: false, code: "MALFORMED", message: "The request could not be read." });
    next(err);
  };
  router.use("/api/desktop", bodyErrors);

  return router;
}
