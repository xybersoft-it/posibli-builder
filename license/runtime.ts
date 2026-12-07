import {
  LICENSE_PUBLIC_KEYS, evaluateLicense, verifyLicense,
  type LicensePayload, type VerifyFailure,
} from "../../posibli-integration/shared/license";
import { resolveFeatures } from "../../posibli-integration/server/auth/plans";
import type {
  DeviceRecord, DeviceRegistry, EffectiveEntitlements, EnterKeyResult, FileStore, InvalidReason, KeyErrorCode,
  LicenseRuntime, LicenseRuntimeOptions, LicenseStatus, RegisterDeviceResult,
} from "./types";

const DAY = 86_400;
/** Write the high-water mark at most this often (seconds of clock advance) while running. */
const PERSIST_STEP = 60;
const DEVICE_ID_PATTERN = /^[A-Za-z0-9._:@-]{1,128}$/;
const MAX_DEVICE_NAME = 64;
const MAX_KEY_INPUT = 20_000;
const TOKEN_PATTERN = /POSIBLI\d+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/;

/** Pulls the key out of pasted text or the contents of a .lic file (padding, comments, wrapped lines). */
export function extractLicenseToken(input: unknown): string | null {
  if (typeof input !== "string" || input.length === 0 || input.length > MAX_KEY_INPUT) return null;
  const match = input.match(TOKEN_PATTERN) ?? input.replace(/\s+/g, "").match(TOKEN_PATTERN);
  return match ? match[0] : null;
}

// "December 7, 2026". UTC, like the key's own expiry, so the day shown never shifts with the PC's time zone.
const DAY_FORMAT = new Intl.DateTimeFormat("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
const day = (epochSeconds: number) => DAY_FORMAT.format(new Date(epochSeconds * 1000));
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const planName = (plan: string) => plan.charAt(0).toUpperCase() + plan.slice(1);
const NO_OVERRIDES = { enabled: [] as string[], disabled: [] as string[] };
/** After a trial: the Basic plan, no feature overrides. */
const BASIC_FEATURES = Array.from(resolveFeatures("basic", NO_OVERRIDES)).sort();

const INVALID_MESSAGES: Record<InvalidReason, string> = {
  missing: "No product key has been entered yet. Paste your product key (or load the .lic file) to start.",
  malformed: "The product key is damaged or incomplete. Paste the whole key again, exactly as it was sent to you.",
  unsupported_version: "This product key was made for a different version of the app. Ask for a key that matches this version.",
  unknown_key: "This product key was signed with a key this app does not recognise. Check you are using the key issued for this app.",
  bad_signature: "This product key is not genuine or has been changed. Paste the original key exactly as it was sent to you.",
  invalid_payload: "This product key is not valid. Ask for a new key.",
};

const KEY_ERROR_CODES: Record<VerifyFailure, KeyErrorCode> = {
  malformed: "MALFORMED",
  unsupported_version: "UNSUPPORTED_VERSION",
  unknown_key: "UNKNOWN_KEY",
  bad_signature: "BAD_SIGNATURE",
  invalid_payload: "INVALID_PAYLOAD",
};

function createLock() {
  let tail: Promise<unknown> = Promise.resolve();
  return <T>(fn: () => Promise<T>): Promise<T> => {
    const run = tail.then(fn);
    tail = run.then(() => undefined, () => undefined);
    return run;
  };
}

function parseHighWater(text: string | null): number | null {
  if (!text) return null;
  try {
    const value = (JSON.parse(text) as { highWater?: unknown })?.highWater;
    return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
  } catch {
    return null;
  }
}

const validMark = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0;

/** The banner / screen text for a verified key in a given state. */
function statusMessage(lic: LicensePayload, ev: ReturnType<typeof evaluateLicense>): string {
  const plan = planName(lic.plan);
  if (lic.trial) {
    if (ev.state === "valid" || ev.state === "expiring") {
      return `Your ${plan} trial ends in ${plural(ev.daysLeft, "day")} (${day(lic.exp)}). After that the app keeps working on the Basic plan. Enter a product key to keep ${plan} features.`;
    }
    if (ev.state === "trial_ended") {
      return `Your ${plan} trial ended on ${day(lic.exp)}. The app now runs on the Basic plan, with no expiry. Enter a product key to upgrade.`;
    }
  }
  switch (ev.state) {
    case "valid":
      return `Your license is active until ${day(lic.exp)}.`;
    case "expiring":
      return `Your license expires in ${plural(ev.daysLeft, "day")} (${day(lic.exp)}). Enter a renewed product key before then.`;
    case "grace":
      return `Your license expired on ${day(lic.exp)}. Everything still works for ${plural(ev.graceDaysLeft, "more day")}. Enter a renewed product key now.`;
    case "expired":
      return `Your license expired on ${day(lic.exp)}. The app is read-only: you can sign in, view reports and export your data, but cannot make sales or changes. Enter a renewed product key to continue.`;
    default:
      return "This product key is not valid yet. The computer's clock looks wrong or was set before the key was issued. Correct the date and time, then restart the app.";
  }
}

type Verified = { license: LicensePayload } | { reason: InvalidReason };

export function createLicenseRuntime(options: LicenseRuntimeOptions): LicenseRuntime {
  const { store, highWaterFile, onFirstKey, onError, onEntitlementsChange } = options;
  const publicKeys = options.publicKeys ?? LICENSE_PUBLIC_KEYS;
  const clock = options.now ?? options.clock ?? (() => Math.floor(Date.now() / 1000));

  let verified: Verified = { reason: "missing" };
  let features: string[] = [];
  /** JSON of the entitlements last applied through onEntitlementsChange; null = apply on the next status check. */
  let appliedEntitlements: string | null = null;
  let applyChain: Promise<void> = Promise.resolve();
  let highWater = 0;
  let persistedHighWater = -1;
  let persistChain: Promise<void> = Promise.resolve();
  const withKeyLock = createLock();
  const withDeviceLock = createLock();

  // ----- clock ------------------------------------------------------------------------------

  function currentTime(): number {
    const now = clock();
    if (Number.isFinite(now) && now > highWater) highWater = now;
    if (highWater - persistedHighWater >= PERSIST_STEP) persist();
    return highWater;
  }

  function persist() {
    const value = highWater;
    persistedHighWater = value;
    persistChain = persistChain.then(async () => {
      try { await store.putHighWater(value); } catch (err) { onError?.(err); }
      if (highWaterFile) {
        try { await highWaterFile.write(JSON.stringify({ v: 1, highWater: value })); } catch (err) { onError?.(err); }
      }
    });
  }

  async function loadHighWater(file: FileStore | undefined): Promise<number> {
    let fromStore: number | null = null;
    let fromFile: number | null = null;
    try { const v = await store.getHighWater(); fromStore = validMark(v) ? v : null; } catch (err) { onError?.(err); }
    if (file) {
      try { fromFile = parseHighWater(await file.read()); } catch (err) { onError?.(err); }
    }
    return Math.max(fromStore ?? 0, fromFile ?? 0);
  }

  // ----- verification -------------------------------------------------------------------------

  function adopt(next: Verified) {
    verified = next;
    features = "license" in next
      ? Array.from(resolveFeatures(next.license.plan, next.license.fo)).sort()
      : [];
  }

  /** Hands changed entitlements to the app, one at a time; a failure is retried at the next status check. */
  function applyEntitlements(next: EffectiveEntitlements) {
    const key = JSON.stringify(next);
    if (!onEntitlementsChange || key === appliedEntitlements) return;
    appliedEntitlements = key;
    applyChain = applyChain.then(async () => {
      try {
        await onEntitlementsChange(next);
      } catch (err) {
        if (appliedEntitlements === key) appliedEntitlements = null;
        onError?.(err);
      }
    });
  }

  function status(): LicenseStatus {
    const now = currentTime();
    if (!("license" in verified)) {
      const reason = verified.reason;
      return {
        state: "invalid", reason, message: INVALID_MESSAGES[reason], licensed: false, trial: false, readOnly: false, blocked: true,
        tenant: null, licenseId: null, plan: null, keyPlan: null, features: [], businessUnitLimit: null, seats: 0,
        issuedAt: null, expiresAt: null, graceEndsAt: null, daysLeft: null, graceDaysLeft: 0,
      };
    }
    const lic = verified.license;
    const ev = evaluateLicense(lic, now);
    const trial = lic.trial === true;
    const trialEnded = ev.state === "trial_ended";
    const plan = trialEnded ? "basic" : lic.plan;
    const graceEndsAt = trial ? null : lic.exp + lic.grace * DAY;
    const blocked = ev.state === "not_yet_valid";
    if (!blocked) {
      applyEntitlements({
        tenantId: lic.tid, plan, featureOverrides: trialEnded ? NO_OVERRIDES : lic.fo, businessUnitLimit: lic.bul,
      });
    }
    const message = statusMessage(lic, ev);
    return {
      state: ev.state, message, licensed: true, trial, readOnly: ev.state === "expired", blocked,
      tenant: { id: lic.tid, name: lic.name }, licenseId: lic.lid, plan, keyPlan: lic.plan,
      features: blocked ? [] : trialEnded ? [...BASIC_FEATURES] : [...features], businessUnitLimit: lic.bul, seats: lic.seats,
      issuedAt: lic.iat, expiresAt: lic.exp, graceEndsAt,
      daysLeft: trialEnded ? null : ev.daysLeft, graceDaysLeft: ev.graceDaysLeft,
    };
  }

  async function start(): Promise<LicenseStatus> {
    highWater = Math.max(await loadHighWater(highWaterFile), clock());
    persistedHighWater = -1; // write both locations now: repairs a deleted or lower copy
    persist();
    const stored = await store.getToken();
    if (stored == null || stored.trim() === "") adopt({ reason: "missing" });
    else {
      const result = verifyLicense(stored, publicKeys);
      adopt(result.ok ? { license: result.license } : { reason: result.reason });
    }
    await persistChain;
    const current = status();
    await applyChain; // the plan in effect is applied before the first request is served
    return current;
  }

  // ----- key entry ----------------------------------------------------------------------------

  async function enterKeyLocked(input: string): Promise<EnterKeyResult> {
    const token = extractLicenseToken(input);
    if (!token) {
      return { ok: false, code: "MALFORMED", message: "That does not look like a Posibli product key. Paste the whole key, or load the .lic file you were sent." };
    }
    const result = verifyLicense(token, publicKeys);
    if (!result.ok) {
      return { ok: false, code: KEY_ERROR_CODES[result.reason], message: INVALID_MESSAGES[result.reason] };
    }
    const license = result.license;

    const ev = evaluateLicense(license, currentTime());
    if (ev.state === "expired") {
      return { ok: false, code: "KEY_EXPIRED", message: `This product key expired on ${day(license.exp)}. Ask for a renewed key.` };
    }
    if (ev.state === "not_yet_valid") {
      return { ok: false, code: "KEY_NOT_YET_VALID", message: "This product key is not valid yet. Check the date and time on this computer, or ask for a key that is already active." };
    }

    const current = "license" in verified ? verified.license : null;
    const storedTenantId = await store.getTenantId();
    const expectedTenantId = current?.tid ?? storedTenantId;
    if (expectedTenantId && expectedTenantId !== license.tid) {
      return {
        ok: false, code: "WRONG_TENANT",
        message: "This product key belongs to a different store than the one set up on this computer. Use the key issued for this store.",
      };
    }
    if (current && license.iat < current.iat) {
      return { ok: false, code: "OLDER_KEY", message: "This product key is older than the one already in use. Use the most recent key you were sent." };
    }

    const storedToken = await store.getToken();
    const firstRun = !current && !storedTenantId;
    if (firstRun) {
      try {
        await onFirstKey?.({ tenantId: license.tid, name: license.name, plan: license.plan });
      } catch (err) {
        onError?.(err);
        return { ok: false, code: "TENANT_SETUP_FAILED", message: "The key is valid but the store could not be set up on this computer. Try again, and contact support if it keeps happening." };
      }
    }
    if (storedTenantId !== license.tid) await store.putTenantId(license.tid);
    await store.putToken(token);
    adopt({ license });
    persistedHighWater = -1;
    persist();
    const next = status();
    await applyChain; // e.g. a paid key after a trial: its plan is in effect when this answers
    return {
      ok: true, firstRun, replaced: storedToken != null && storedToken.trim() !== token, status: next,
    };
  }

  // ----- devices ------------------------------------------------------------------------------

  const byRegistration = (a: DeviceRecord, b: DeviceRecord) =>
    a.registeredAt - b.registeredAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

  const devices: DeviceRegistry = {
    register(deviceId, name): Promise<RegisterDeviceResult> {
      return withDeviceLock(async () => {
        const cleanName = typeof name === "string" ? name.trim() : "";
        if (typeof deviceId !== "string" || !DEVICE_ID_PATTERN.test(deviceId)) {
          return { ok: false, code: "INVALID_DEVICE", message: "The device id is missing or not valid." };
        }
        // eslint-disable-next-line no-control-regex
        if (cleanName.length === 0 || cleanName.length > MAX_DEVICE_NAME || /[\u0000-\u001f]/.test(cleanName)) {
          return { ok: false, code: "INVALID_DEVICE", message: `Give the device a name of 1 to ${MAX_DEVICE_NAME} characters.` };
        }
        const s = status();
        if (!s.licensed || s.blocked) {
          return { ok: false, code: "LICENSE_REQUIRED", message: "A valid product key is needed before devices can connect." };
        }
        const now = currentTime();
        const existing = await store.getDevice(deviceId);
        if (existing) {
          const updated = { ...existing, name: cleanName, lastSeenAt: now };
          await store.putDevice(updated);
          return { ok: true, created: false, device: updated };
        }
        const used = (await store.listDevices()).length;
        if (used >= s.seats) {
          return {
            ok: false, code: "SEAT_LIMIT",
            message: `All ${plural(s.seats, "device seat")} in your license are in use. Ask the store owner to remove a device that is no longer used, or renew with more seats.`,
          };
        }
        const device: DeviceRecord = { id: deviceId, name: cleanName, registeredAt: now, lastSeenAt: now };
        await store.putDevice(device);
        return { ok: true, created: true, device };
      });
    },
    async list() {
      return (await store.listDevices()).slice().sort(byRegistration);
    },
    remove(deviceId) {
      return withDeviceLock(async () => Boolean(await store.removeDevice(deviceId)));
    },
  };

  return {
    start,
    status,
    enterKey: (text) => withKeyLock(() => enterKeyLocked(text)),
    hasFeature: (key) => status().features.includes(key),
    currentTime,
    flush: async () => { await persistChain; await applyChain; },
    devices,
  };
}
