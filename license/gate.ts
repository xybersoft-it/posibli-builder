import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { LicenseRuntime } from "./types";

export type PathRule = string | RegExp;

export interface LicenseGateOptions {
  /** Only paths under this prefix are gated; static screens pass through. Default "/api". Use "" to gate everything. */
  apiPrefix?: string;
  /** Allowed for every method in every state (default: ["/api/health"]). */
  alwaysAllow?: PathRule[];
  /**
   * Writes that stay allowed in read-only (`expired`) mode, in addition to the built-in ones:
   * login/refresh/logout, device registration/removal and key entry. Strings match the whole
   * path; add a RegExp for POST-based exports.
   */
  writeExceptions?: PathRule[];
  /** Paths still reachable (any method) when the app is blocked (`invalid` / `not_yet_valid`). */
  blockedAllow?: PathRule[];
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export const DEFAULT_ALWAYS_ALLOW: PathRule[] = ["/api/health"];
/** Login only: no new data is created by these. */
export const LOGIN_PATHS: PathRule[] = ["/api/auth/login", "/api/auth/login/mfa", "/api/auth/refresh", "/api/auth/logout"];
export const KEY_ENTRY_PATHS: PathRule[] = ["/api/desktop/license"];
export const DEVICE_PATHS: PathRule[] = ["/api/desktop/devices", /^\/api\/desktop\/devices\/[^/]+$/];
/** Owner password recovery: like login, the owner must still be able to get in to export data or renew. */
export const RECOVERY_PATHS: PathRule[] = ["/api/desktop/recover", "/api/desktop/recovery-code"];
/** What stays reachable when the app refuses to run: key entry, status and the setup state. */
export const DEFAULT_BLOCKED_ALLOW: PathRule[] = ["/api/desktop/license", "/api/desktop/setup"];

/** Lower-cased, slashes collapsed, trailing slash removed, query dropped: how Express would route it. */
export function normalizePath(req: Pick<Request, "baseUrl" | "path">): string {
  let p = `${req.baseUrl ?? ""}${req.path ?? ""}`.toLowerCase().replace(/\/{2,}/g, "/");
  if (p.length > 1 && p.endsWith("/")) p = p.slice(0, -1);
  return p || "/";
}

const matches = (rules: PathRule[], p: string) =>
  rules.some((r) => (typeof r === "string" ? r.toLowerCase() === p : r.test(p)));

/**
 * Enforces the license state on the API. Mount it before the routes it protects.
 *  - valid / expiring / grace: no effect.
 *  - expired: every write is refused with 403 LICENSE_READ_ONLY, except login, device handling
 *    and key entry (and `writeExceptions`).
 *  - invalid / not_yet_valid: everything under the API prefix is refused except key entry,
 *    status and health.
 * The state is read from memory on every request, so renewing a key or the clock passing expiry
 * takes effect immediately.
 */
export function licenseGate(runtime: LicenseRuntime, options: LicenseGateOptions = {}): RequestHandler {
  const prefix = (options.apiPrefix ?? "/api").toLowerCase();
  const alwaysAllow = [...DEFAULT_ALWAYS_ALLOW, ...(options.alwaysAllow ?? [])];
  const writeAllowed = [...LOGIN_PATHS, ...KEY_ENTRY_PATHS, ...DEVICE_PATHS, ...RECOVERY_PATHS, ...(options.writeExceptions ?? [])];
  const blockedAllowed = [...DEFAULT_BLOCKED_ALLOW, ...(options.blockedAllow ?? [])];

  return (req: Request, res: Response, next: NextFunction) => {
    const p = normalizePath(req);
    if (prefix && p !== prefix && !p.startsWith(`${prefix}/`)) return next();
    if (matches(alwaysAllow, p)) return next();

    const status = runtime.status();
    if (status.blocked) {
      if (matches(blockedAllowed, p)) return next();
      const code = status.state === "not_yet_valid" ? "LICENSE_NOT_YET_VALID"
        : status.reason === "missing" ? "LICENSE_REQUIRED" : "LICENSE_INVALID";
      return void res.status(403).json({ code, message: status.message, state: status.state, reason: status.reason ?? null });
    }

    if (status.readOnly && !SAFE_METHODS.has(req.method.toUpperCase()) && !matches(writeAllowed, p)) {
      return void res.status(403).json({
        code: "LICENSE_READ_ONLY",
        message: "Your license has expired, so the app is read-only. You can view reports and export your data. Enter a renewed product key to make changes again.",
        state: status.state,
      });
    }
    next();
  };
}
