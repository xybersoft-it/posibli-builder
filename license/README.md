# builder/license

License, first-run and device-seat logic for the desktop build (sub-project D of
`docs/superpowers/specs/2026-12-04-desktop-build-design.md`; implements section 13 of
`2026-12-04-desktop-licensing-design.md`). Storage is injected, so the module depends on neither
SQLite nor Prisma. Verification uses `shared/license` and its production public keys unless a test
injects its own.

## Mounting it (server sub-project)

```ts
import {
  createLicenseRuntime, createJsonFileStore, licenseGate, createDesktopLicenseRouter,
} from "./license";            // license/index.ts

const runtime = createLicenseRuntime({
  store,                                                     // LicenseStore, backed by SQLite
  highWaterFile: createJsonFileStore(path.join(appData, "clock.json")),
  onFirstKey: ({ tenantId, name, plan }) => createLocalTenant(tenantId, name, plan),
});
await runtime.start();                                       // verify the stored key, repair clock marks

app.use(licenseGate(runtime));                               // BEFORE the API routes
app.use(createDesktopLicenseRouter(runtime, {
  createOwner,                                               // hash the password here
  hasOwner,                                                  // true once the owner exists
  requireOwner,                                              // existing auth + owner permission middleware
}));
```

`runtime.status()` is synchronous and reads memory only. Plan, features, business-unit limit and
seats come from the verified token held in memory, never from SQLite rows. The token is never
logged and never returned by any endpoint.

Times are epoch seconds. `now` (or its alias `clock`) can be injected; `publicKeys` too (tests).

### LicenseStore

`getToken/putToken`, `getTenantId/putTenantId`, `getHighWater/putHighWater`, `listDevices`,
`getDevice`, `putDevice` (upsert), `removeDevice` (returns boolean). Sync or async. `FileStore` is
`{ read(): string | null, write(text) }`; `createJsonFileStore(path)` writes atomically (temp file
and rename) and reads a missing file as `null`. `createMemoryLicenseStore()` and
`createMemoryFileStore()` are for tests.

### Clock

The high-water mark is written to the store and to the `highWaterFile`; at startup the larger of the
two and the system clock wins, and the smaller or missing copy is rewritten. While running it
advances and is persisted at most once per minute of clock advance. Moving the clock back never
extends a license. Deleting both copies cannot be detected (documented honest limit).

### States

`valid`, `expiring` (14 days or fewer left), `grace`, `expired`, `not_yet_valid`, `invalid`
(any `verifyLicense` failure, or no key: `reason` is the failure or `missing`), and `trial_ended` (a trial key
past its expiry: runs on the Basic plan with no overrides, no expiry and no read-only; `plan` is `basic`,
`keyPlan` the key's plan, `daysLeft` null).

### Plan in effect

`onEntitlementsChange({ tenantId, plan, featureOverrides, businessUnitLimit })` is called at start (awaited
before `start()` resolves), after a key is accepted (awaited before `enterKey` answers) and whenever the
entitlements change while running, e.g. a trial ending, noticed on the next `status()`. Unchanged entitlements
are not re-sent; a throw goes to `onError` and is retried at the next `status()`. The desktop writes them to the
local tenant, which is what the back office and the API read.

| State | Gate behaviour |
|---|---|
| valid, expiring, grace, trial_ended | nothing blocked |
| expired | non-GET/HEAD/OPTIONS under `/api` get `403 LICENSE_READ_ONLY`, except login (`/api/auth/login`, `/login/mfa`, `/refresh`, `/logout`), `/api/desktop/license`, `/api/desktop/devices` (and `/:id`) |
| not_yet_valid, invalid | everything under `/api` gets `403` (`LICENSE_NOT_YET_VALID`, `LICENSE_INVALID`, or `LICENSE_REQUIRED` when no key) except `/api/desktop/license`, `/api/desktop/setup`, `/api/health` |

Paths are compared lower-cased with repeated slashes collapsed and the trailing slash and query
removed. Non-`/api` paths (static screens) are never gated. Options: `apiPrefix`, `alwaysAllow`,
`writeExceptions` (add POST-based export or backup routes here so they keep working when
read-only), `blockedAllow`.

## JSON contract

Error bodies are `{ ok: false, code, message }`; `message` is plain language for the screen.

### `GET /api/desktop/license`
Status, never the key:
`{ state, reason?, message, licensed, trial, readOnly, blocked, tenant: {id,name}|null, licenseId, plan,
keyPlan, features: string[], businessUnitLimit: number|null, seats, issuedAt, expiresAt, graceEndsAt,
daysLeft, graceDaysLeft, devices: { used, seats } }`
(times are epoch seconds; `graceEndsAt` is null for trial keys). The UI shows the banner from `state` and
`daysLeft`/`graceDaysLeft`. The Back Office's `DesktopTrialBanner` (posibli-integration client) reads `trial`,
`keyPlan`, `daysLeft` and `expiresAt` to show the days left of a trial on every page.

### `POST /api/desktop/license`
Body `{ "key": "<pasted key or .lic file text>" }` or `Content-Type: text/plain` with the text.
200 `{ ok: true, firstRun, replaced, status }`. Errors: 400 `MALFORMED`, `UNSUPPORTED_VERSION`,
`UNKNOWN_KEY`, `BAD_SIGNATURE`, `INVALID_PAYLOAD`, `KEY_EXPIRED`, `KEY_NOT_YET_VALID`; 409
`WRONG_TENANT` (key for a different `tid`), `OLDER_KEY` (older than the stored one); 500
`TENANT_SETUP_FAILED` (`onFirstKey` threw; the key is not stored); 413 `TOO_LARGE`.
Unauthenticated by design (it must work before any login exists, and while blocked): only a
genuine, newer key for the same store is ever accepted. Re-entering the same key is fine.

### `GET /api/desktop/setup`
`{ state, needsKey, needsSetup, ownerExists, tenant }`. `needsKey`: no verified key. `needsSetup`:
licensed, running normally and no owner yet.

### `POST /api/desktop/setup`
Body `{ username, password }` (username 3 to 64 of `A-Z a-z 0-9 . _ @ + -`, password 8 to 128).
201 `{ ok: true, tenant, recoveryCode? }` after calling `createOwner({ username, password, tenantId })`
(`recoveryCode` only when the `recovery` deps are given; shown once, only its hash is stored). Errors:
400 `INVALID_INPUT`; 403 `LICENSE_REQUIRED` / `LICENSE_EXPIRED`; 409 `SETUP_DONE` (owner exists,
checked through `hasOwner`) / `SETUP_IN_PROGRESS`; 500 `SETUP_FAILED` (retry allowed). The password
is never echoed or logged here.

### Owner password recovery (`recovery` deps, optional; without them these answer 404 `NOT_AVAILABLE`)
The code: 25 Crockford base32 characters in five dash-separated groups (125 bits), from
`license/recovery.ts`. Stored as the SHA-256 of the normalized code (upper case, no spaces or dashes,
O→0, I/L→1), compared in constant time. Both POSTs below are allowed in read-only mode, like login.
- `GET /api/desktop/recover`: `{ available }`: an owner exists and a code is stored. The client also
  uses a 200 here to tell the desktop server from the cloud (shows "Forgot password?").
- `POST /api/desktop/recover` `{ code, password }` (open): sets the owner password through
  `resetOwnerPassword`, then replaces the code. 200 `{ ok, username, recoveryCode }` (the new code).
  Errors: 400 `INVALID_INPUT`; 401 `WRONG_CODE`; 404 `NO_RECOVERY_CODE`; 409 `RECOVERY_IN_PROGRESS`;
  429 `TOO_MANY_ATTEMPTS` (10 wrong codes per client address per 15 minutes, in memory).
- `POST /api/desktop/recovery-code` `{ password }` (owner only, via `requireOwner`, then
  `verifyOwnerPassword`): 200 `{ ok, recoveryCode }`, replacing the old one; 401 `WRONG_PASSWORD`.
The page for it is `/recover` (the setup page, opened on its "forgot password" step).

### `/api/desktop/devices`
- `GET` (owner only, via `requireOwner`): `{ seats, used, devices: [{ id, name, registeredAt, lastSeenAt }] }`.
- `POST { deviceId, name }` (open, so a device can register before sign-in): 201 created or 200
  already known (updates name and last seen), body `{ ok, created, device, seats, used }`. Errors:
  400 `INVALID_DEVICE`, 409 `SEAT_LIMIT` (message names the seat count), 403 `LICENSE_REQUIRED`.
- `DELETE /:id` (owner only): 200 `{ ok, seats, used }` or 404 `NOT_FOUND`. Frees a seat.

Device ids: 1 to 128 of `A-Z a-z 0-9 . _ : @ -`. After a renewal with fewer seats existing devices
stay registered, but new ones are refused until enough are removed.

## Tests

`npx vitest run license` (PowerShell). Tests sign tokens with a throwaway Ed25519 key and
inject its public key through `publicKeys`; production keys are not touched.

## Honest limits

A copied key works on another computer and a determined person can modify the app. This stops casual
sharing only. Setup and key entry are open on the LAN until an owner exists (first-run), as with any
local first-run wizard.
