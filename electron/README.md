# Desktop shell and installer (sub-project C)

One installer, two programs: **Posibli Back Office** (server + admin, tray; `electron/`) and **Posibli Cashier**
(till window + receipt printer, connects to a back office; `cashier/`). Both run from one executable so Electron
ships once: `entry.js` starts the Cashier when given `--cashier`. The Cashier sets its own userData
(`%APPDATA%\Posibli Cashier`), browser profile, single-instance lock and taskbar id (`com.xybersoft.posibli.cashier`);
`installer.nsh` gives it its own shortcuts (`"Posibli Back Office.exe" --cashier`) and removes them on uninstall.
Only the `en-US` Chromium locale is shipped (`electronLanguages`).

Electron main process, folded-in printer bridge, backups, and the NSIS installer for the Posibli desktop
build. Design: `posibli-integration/docs/superpowers/specs/2026-12-04-desktop-build-design.md` (sections 2, 4.C, 5, 7, 8).
End-user guide: `posibli-integration/docs/kb/79-desktop-app-install-other-devices-and-backups.txt`.

## Layout

| Path | What |
|---|---|
| `main.ts` | Main process: single-instance lock, data dir, starts the server, window, tray, firewall prompt, backups, shutdown. |
| `preload.ts` | Sandboxed preload. Exposes `window.posibli` (printer, backup, host) and nothing else. |
| `ipc-channels.ts`, `ipc.ts` | The whole IPC surface, handlers, sender check (only `http://127.0.0.1:<port>` and the bundled host page). |
| `server-contract.ts`, `server-controller.ts` | The `createDesktopServer` contract (declared, not imported) and start/stop/restart with port fallback. |
| `ports.ts`, `settings.ts`, `paths.ts`, `fs-util.ts` | Port candidates and probing, shell settings file, `DB_FILE = 'posibli.db'`, writable-dir check. |
| `network.ts`, `firewall.ts` | LAN URLs and QR code; idempotent `netsh advfirewall` rule via one UAC prompt. |
| `backup.ts` | `VACUUM INTO` snapshots, rotation (14), restore, export everything, nightly scheduler. |
| `printer/` | Port of `posibli-kiosk/hardware/printer-bridge` (ESC/POS, receipt render, serial and Windows spooler adapters, queue). No HTTP server, no pairing token. `printer/service.ts` is the facade. |
| `assets/` | `icon.png`, the host-address page (`host-info.*`). |
| `build-shell.mjs`, `stage.mjs`, `electron-builder.cjs` | Build pipeline (below). |
| `test-support/` | `fake-server.ts` (same signature as the real server) and `make-fake-app.mjs`. |

`printer/` is a copy of the standalone bridge's code with the HTTP, auth and origin layers removed. If
the bridge's hardware code changes upstream, diff against `posibli-kiosk/hardware/printer-bridge/src`.

## Build

Prerequisites: `npm install` in `../posibli-integration` (this folder's `node_modules` links to it), and the
app directory `dist-desktop/` containing `server.cjs` and `public/` (`npm run desktop:build:app`). Run the
commands below from `builder/`; see `../README.md`.

```
npm run desktop:build:shell   # bundle main + preload  -> dist-desktop/electron/{main.js,preload.js,assets/}
npm run desktop:pack          # shell + stage + electron-builder --dir  -> electron/release/win-unpacked/
npm run desktop:dist          # shell + cashier + stage, then ONE installer holding both programs -> electron/release/Posibli-Setup-<version>.exe
```

`stage.mjs` writes `dist-desktop/package.json` and copies only the runtime `node_modules` into
`dist-desktop/node_modules`: the packages the shell leaves external (`better-sqlite3`, `serialport`) plus
every package `server.cjs` still `require`s (found by scanning the bundle, currently `sharp`), with their
dependencies. The root `package.json` is deliberately not the app's package.json, so the installer does not
carry the cloud stack. Other platforms' prebuilt binaries are pruned.

### App directory contract (`dist-desktop/`)

```
server.cjs          exports createDesktopServer({ dataDir, port, publicDir? }) -> { runtime, close() }
public/             built client; passed to the server as publicDir
electron/main.js    desktop:build:shell
electron/preload.js desktop:build:shell
electron/assets/    desktop:build:shell
package.json        stage.mjs
node_modules/       stage.mjs
```

### Native modules

`better-sqlite3` 13 and `serialport` 13 ship Node-API prebuilt binaries, which load in Electron without
recompiling, so `npmRebuild` is off and no C++ toolchain is needed. `.node` files and the DLLs next to them
are unpacked from the asar. `stage.mjs` fails the build if the `win32-x64` better-sqlite3 binary is missing.
If a future native dependency is not Node-API, add `@electron/rebuild` for it.

`sharp` ships one npm package per platform (`@img/sharp-<os>-<cpu>`), and npm installs only the build
machine's (on a Mac, `darwin-arm64`). `stage.mjs` leaves out every package whose `os`/`cpu` excludes
`win32`/`x64`, downloads the missing `@img/sharp-win32-x64` at the version sharp pins (cached in
`builder/.cache/win32-packages/`), and fails if sharp would ship without it. `sharp` and `@img/*` are
unpacked from the asar whole, because the add-on loads libvips DLLs from its own folder.

### Signing (external dependency: the company certificate)

SSL.com eSigner cloud certificate (preferred; signed through jsign by `sign-esigner.cjs`; setup in `../SIGNING.md`):

| Variable | Meaning |
|---|---|
| `POSIBLI_ESIGNER_USERNAME`, `POSIBLI_ESIGNER_PASSWORD` | SSL.com account login. |
| `POSIBLI_ESIGNER_TOTP_SECRET` | eSigner one-time-code secret (base64), from the certificate's eSigner QR code setup. |
| `POSIBLI_ESIGNER_CREDENTIAL_ID` | The certificate's eSigner credential ID. All four or none. |
| `POSIBLI_ESIGNER_SANDBOX` | `1` to use SSL.com's sandbox (test certificates, not trusted by Windows). |
| `JSIGN_JAR` | Optional: jsign jar to run with `java` instead of `jsign` on PATH. |

Certificate file:

| Variable | Meaning |
|---|---|
| `POSIBLI_SIGN_CERT_FILE` | Path to the `.pfx` / `.p12` code-signing certificate. |
| `POSIBLI_SIGN_CERT_PASSWORD` | Its password. |
| `CSC_LINK`, `CSC_KEY_PASSWORD` | electron-builder's own variables; also honoured. |

With none set, the build logs `[desktop:sign] SKIPPED ...` and produces an unsigned installer (Windows
SmartScreen warns on every install). A `POSIBLI_SIGN_CERT_FILE` that points to a missing file fails the build.

### Other environment variables

| Variable | Used by | Meaning |
|---|---|---|
| `POSIBLI_APP_DIR` | electron-builder.cjs, stage.mjs | App directory instead of `dist-desktop/`. |
| `POSIBLI_EXTRA_RUNTIME_PACKAGES` | stage.mjs | Comma list of extra packages to ship. |
| `POSIBLI_USER_DATA_DIR` | main process | Use another userData folder (smoke tests, support). |
| `POSIBLI_PORT` | main process | Preferred port, tried before 5080-5089. |
| `POSIBLI_NO_WINDOW` | main process | Do not show the window (headless smoke tests). |
| `POSIBLI_SKIP_FIREWALL` | main process | Skip the first-run firewall question. |
| `POSIBLI_SERVER_BUNDLE`, `POSIBLI_PUBLIC_DIR` | main process | Alternative server bundle / client directory. |
| `POSIBLI_PRINTER_MOCK=1` | main process | Use the mock printer adapter. |
| `POSIBLI_NO_UPDATES=1` | main process, Cashier | Never check for updates. |

## Updates

`updates.ts` uses electron-updater against the GitHub releases named in `publish.cjs` (electron-builder bakes
the feed into `resources/app-update.yml`; the repository must be public). Only the Back Office runs it: it owns
`app-update.yml` and `elevate.exe`, and its installer updates both programs.

- Back Office: checks 30 s after start and every 4 hours, downloads in the background, then asks "Restart and
  update" or "Later" (it serves other devices, so it never restarts unasked). "Later" installs when it is next
  quit. The tray shows the state and has "Check for updates..." / "Restart to update to X".
- Cashier: a minute after start and every 6 hours it starts its own executable with `--check-updates` (no `--cashier`). A
  running Back Office does the check itself (`second-instance`); otherwise that copy runs without a server,
  asks, installs or exits. So cashier-only PCs update too, without the Back Office open.
- The update installs silently with one UAC prompt (per-machine install). electron-builder closes everything
  running from the install folder; `installer.nsh` first asks a running Cashier to close, remembers it, and
  reopens it afterwards as the signed-in user. It also removes the `Cashier\` folder of the earlier two-executable layout.
- The first start of the new version takes the `pre-update` backup, then applies new database migrations.
- A failed background check (no internet) is only logged; a manual one shows the error.

## Runtime behaviour

- Data lives in `<userData>/data` (`%APPDATA%\Posibli\data`), with `posibli.db` and `backups/`. Shell settings
  (`shell-settings.json`), printer config and logs live in `<userData>`, outside the data dir, so a restore
  never rewinds them. Uninstalling does not delete any of it.
- Port: the last-used port, then 5080-5089, each probed and then bound; a bind that loses a race
  (`EADDRINUSE`) moves on to the next. When none is free a dialog explains it.
- The working directory is changed to userData before the server loads, so a stray `.env` in the launch
  directory is never read.
- Closing the window hides it; Quit is in the tray. The tray menu: Show Posibli, Connect other devices,
  Back up now, Restore from backup, Export everything, Quit.
- Backups: nightly at 02:00 local plus a catch-up on start when the last one is over 24 hours old;
  a `pre-update` copy when the app version changed since the last run; `manual` on demand. Newest 14 of
  those are kept; `pre-restore` safety copies are rotated separately (3). `VACUUM INTO` is synchronous, so
  the main process (which hosts the server) pauses for the duration of the copy.
- Restore refuses anything that is not a `posibli-<kind>-<timestamp>.db` file in `backups/`, checks the
  backup with `PRAGMA quick_check`, stops the server, keeps a pre-restore copy, swaps the file, drops the WAL,
  restarts; if the restart fails the previous file is put back.
- Export everything and Back up now work on the files directly, so they work when the license is read-only.
- Firewall: rule `Posibli-LAN-<port>`, inbound TCP, private and domain profiles only, created through one UAC
  prompt (`Start-Process netsh -Verb RunAs`). Asked once per port; the answer is remembered. Idempotent and
  never fatal.

## Tests

`npx vitest run electron` (run from PowerShell on this machine). Covers backup rotation and restore,
port fallback, LAN addresses and QR, the firewall helper, the printer service with a mock adapter and the IPC
surface including the sender check. Real printers, UAC and the installer UI need hand testing.

Smoke test of the packed app against a fake server (no real server bundle needed):

```
node electron/test-support/make-fake-app.mjs            # builds test-support/.fake-app (never dist-desktop/)
POSIBLI_APP_DIR=electron/test-support/.fake-app npx electron-builder --dir --win --config electron/electron-builder.cjs
```

(The second command writes to the same `release/win-unpacked/` as `desktop:pack`. The fake app itself was built and
its server answered, but only the real bundle was packed and launched during development.)

## External dependencies and open items

- The company code-signing certificate (see Signing).
- A clean-Windows-VM install test: install, enter a key, set the owner, make a sale, restart, confirm the sale
  survived; reach the host from a LAN device (spec section 8).
- Real printer hardware (Bluetooth SPP, USB COM, USB spooler) has not been exercised from the packaged app.
- Automatic updates (`updates.ts`) are unit-tested but the install itself (UAC prompt, silent NSIS run, the
  Cashier being closed and reopened) needs a Windows test: install version N, release N+1, wait or use the tray's
  "Check for updates...".
