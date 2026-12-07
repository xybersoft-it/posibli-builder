import type { LicenseState, VerifyFailure } from "../../posibli-integration/shared/license";

export type MaybePromise<T> = T | Promise<T>;

/** All times are Unix epoch SECONDS, the same unit as the license `iat` / `exp`. */
export interface DeviceRecord {
  id: string;
  name: string;
  registeredAt: number;
  lastSeenAt: number;
}

/**
 * Persistence the license runtime needs. Implemented by the desktop data layer (SQLite); the
 * module itself never touches SQLite or Prisma. Tests use `createMemoryLicenseStore()`.
 * Methods may be sync or async.
 */
export interface LicenseStore {
  /** The stored product key text, or null when none was entered yet. */
  getToken(): MaybePromise<string | null>;
  putToken(token: string): MaybePromise<void>;
  /** The id of the local tenant (the key's `tid`), remembered so a damaged key cannot be swapped for another store's. */
  getTenantId(): MaybePromise<string | null>;
  putTenantId(tenantId: string): MaybePromise<void>;
  /** Clock high-water mark, first location (the SQLite file). */
  getHighWater(): MaybePromise<number | null>;
  putHighWater(value: number): MaybePromise<void>;
  listDevices(): MaybePromise<DeviceRecord[]>;
  getDevice(id: string): MaybePromise<DeviceRecord | null>;
  /** Insert or update by id. */
  putDevice(device: DeviceRecord): MaybePromise<void>;
  /** Returns true when a device was removed. */
  removeDevice(id: string): MaybePromise<boolean>;
}

/** A tiny text file, used for the second high-water location outside the database. */
export interface FileStore {
  /** Null when the file does not exist. */
  read(): MaybePromise<string | null>;
  write(contents: string): MaybePromise<void>;
}

export type LicenseStatusState = LicenseState | "invalid";
export type InvalidReason = VerifyFailure | "missing";

/** Snapshot of the license, computed from the verified token held in memory. Never contains the token. */
export interface LicenseStatus {
  state: LicenseStatusState;
  /** Only for `invalid`: why. */
  reason?: InvalidReason;
  /** Plain-language text suitable for a banner or an error screen. */
  message: string;
  /** True when a key was verified (any state except `invalid`). */
  licensed: boolean;
  /** True for a trial key (website signup): `daysLeft` counts down the trial; at its end the state becomes `trial_ended`. */
  trial: boolean;
  /** `expired`: reads work, writes are refused. `trial_ended` is never read-only: it runs on the Basic plan. */
  readOnly: boolean;
  /** `invalid` / `not_yet_valid`: the app refuses to run apart from key entry. */
  blocked: boolean;
  tenant: { id: string; name: string } | null;
  /** The key's public id (PSBL-XXXX-XXXX), safe to show to support. */
  licenseId: string | null;
  /** The plan in effect: the key's plan, or "basic" once a trial has ended. */
  plan: "basic" | "premium" | "enterprise" | null;
  /** The plan written in the key (differs from `plan` only after a trial has ended). */
  keyPlan: "basic" | "premium" | "enterprise" | null;
  /** Sorted list of enabled feature keys (plan + overrides). Empty when blocked. */
  features: string[];
  /** Null means unlimited. */
  businessUnitLimit: number | null;
  seats: number;
  /** Epoch seconds, null when unlicensed. */
  issuedAt: number | null;
  expiresAt: number | null;
  graceEndsAt: number | null;
  daysLeft: number | null;
  graceDaysLeft: number;
}

export type KeyErrorCode =
  | "MALFORMED" | "UNSUPPORTED_VERSION" | "UNKNOWN_KEY" | "BAD_SIGNATURE" | "INVALID_PAYLOAD"
  | "WRONG_TENANT" | "OLDER_KEY" | "KEY_EXPIRED" | "KEY_NOT_YET_VALID" | "TENANT_SETUP_FAILED";

export type EnterKeyResult =
  | { ok: true; firstRun: boolean; replaced: boolean; status: LicenseStatus }
  | { ok: false; code: KeyErrorCode; message: string };

export type DeviceErrorCode = "SEAT_LIMIT" | "INVALID_DEVICE" | "LICENSE_REQUIRED";

export type RegisterDeviceResult =
  | { ok: true; created: boolean; device: DeviceRecord }
  | { ok: false; code: DeviceErrorCode; message: string };

/** What the app must apply to the local tenant: plan, feature overrides and business-unit limit in effect. */
export interface EffectiveEntitlements {
  tenantId: string;
  plan: "basic" | "premium" | "enterprise";
  featureOverrides: { enabled: string[]; disabled: string[] };
  /** Null means unlimited. */
  businessUnitLimit: number | null;
}

export interface FirstKeyInfo {
  /** Becomes the local tenant's id. */
  tenantId: string;
  /** Pre-fills the tenant's name. */
  name: string;
  plan: "basic" | "premium" | "enterprise";
}

export interface DeviceRegistry {
  register(deviceId: string, name: string): Promise<RegisterDeviceResult>;
  list(): Promise<DeviceRecord[]>;
  remove(deviceId: string): Promise<boolean>;
}

export interface LicenseRuntimeOptions {
  store: LicenseStore;
  /** Second high-water location (e.g. a JSON file in the app-data folder). Strongly recommended. */
  highWaterFile?: FileStore;
  /** Current time in epoch seconds. Default: the system clock. */
  now?: () => number;
  /** Alias of `now`. */
  clock?: () => number;
  /** Public keys by `kid`. Default: the production keys from shared/license. Tests inject their own. */
  publicKeys?: Readonly<Record<string, string>>;
  /** Called once on the first accepted key, to create the local tenant. If it throws the key is not stored. */
  onFirstKey?: (info: FirstKeyInfo) => MaybePromise<void>;
  /**
   * Called with the entitlements in effect whenever they change: at start, after a key is accepted, and when a
   * trial ends while running (noticed on the next status check). Apply them to the local tenant. A throw is
   * reported to `onError` and retried at the next status check.
   */
  onEntitlementsChange?: (entitlements: EffectiveEntitlements) => MaybePromise<void>;
  /** Called with non-fatal persistence errors (never with a key). */
  onError?: (error: unknown) => void;
}

export interface LicenseRuntime {
  /** Load the stored key, verify it and load/repair the clock marks. Call before serving requests. */
  start(): Promise<LicenseStatus>;
  /** Current status, re-evaluated against the clock. Synchronous: reads memory only. */
  status(): LicenseStatus;
  /** Accept a pasted key or the text of a .lic file. */
  enterKey(text: string): Promise<EnterKeyResult>;
  hasFeature(key: string): boolean;
  /** Effective "now" in epoch seconds: the later of the clock and the high-water mark. */
  currentTime(): number;
  /** Waits for pending high-water writes. */
  flush(): Promise<void>;
  devices: DeviceRegistry;
}
