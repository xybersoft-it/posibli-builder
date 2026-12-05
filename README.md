# Posibli desktop builder

Builds the Windows desktop installer, `Posibli-Setup-<version>.exe`, which installs two programs:
**Posibli Back Office** (offline server + admin, tray) and **Posibli Cashier** (till window + receipt printer).

This folder used to be `posibli-integration/desktop/`. It is not standalone: it bundles
posibli-integration's server, client and Prisma schema into the desktop app. It expects these sibling
folders:

```
posibli/
  builder/               this repo
  posibli-integration/   required: server/, shared/, client/, prisma/schema.prisma, package.json (version), node_modules
  posibli-kiosk/         optional: the cashier web app served at /kiosk/ (skipped with a warning if missing)
```

`node_modules` is a committed symlink to `../posibli-integration/node_modules`, so every package
(electron, electron-builder, esbuild, vitest, serialport, better-sqlite3, ...) is declared and installed
in posibli-integration. Add any new desktop dependency there and run `npm install` there.

## Build

From this folder:

```
npm run desktop:build:app   # SQLite data layer + dist-desktop/server.cjs + dist-desktop/public (admin + kiosk)
npm run desktop:dist        # packs the Cashier, then the installer
npm run desktop:pack        # same, unpacked (no installer), for testing
npm run desktop:smoke       # end-to-end test of dist-desktop/server.cjs (needs LICENSE_SIGNING_PRIVATE_KEY in posibli-integration/.env)
npm test                    # unit tests (license, data, electron, cashier)
```

Re-run `desktop:build:app` whenever posibli-integration's server, client or schema changes; `desktop:dist`
alone packages whatever is already in `dist-desktop/`.

## Code signing (Azure Trusted Signing)

Without signing, the installer builds but Windows SmartScreen warns "Unknown publisher". Signing runs on
this Mac through `electron/sign-azure.cjs` and [jsign](https://ebourg.github.io/jsign/) (`brew install jsign`):

```
export POSIBLI_AZURE_SIGN_ENDPOINT=https://eus.codesigning.azure.net   # your account's region endpoint
export POSIBLI_AZURE_SIGN_ACCOUNT=<trusted signing account name>
export POSIBLI_AZURE_SIGN_PROFILE=<certificate profile name>
# credentials: an app registration with the "Trusted Signing Certificate Profile Signer" role ...
export AZURE_TENANT_ID=... AZURE_CLIENT_ID=... AZURE_CLIENT_SECRET=...
# ... or, instead, a signed-in Azure CLI: brew install azure-cli && az login
npm run desktop:dist
```

Every .exe is signed (both programs, the installer, its uninstaller). If signing fails, the build fails.
A `.pfx` certificate also works instead: `POSIBLI_SIGN_CERT_FILE` + `POSIBLI_SIGN_CERT_PASSWORD`.

## Output

| What | Path |
|---|---|
| Installer | `electron/release/Posibli-Setup-<version>.exe` |
| Back Office, unpacked | `electron/release/win-unpacked/Posibli Back Office.exe` |
| Cashier, unpacked | `electron/release/cashier/win-unpacked/Posibli Cashier.exe` |
| Staging (inputs to electron-builder) | `dist-desktop/`, `dist-cashier/` |

The installer version is posibli-integration's `package.json` version.

## Layout

| Folder | What |
|---|---|
| `server/` | Desktop server entry: composes posibli-integration's route modules with the license gate. |
| `data/` | SQLite data layer: Mongoose and Prisma shims, schema generator (`data/generated/`, git-ignored). |
| `license/` | License key, first-run setup and device seats. See `license/README.md`. |
| `build/` | Server bundler (with the cloud-only cut list), client build, smoke test. |
| `electron/` | Back Office shell, printer bridge, backups, packaging. See `electron/README.md`. |
| `cashier/` | Cashier shell. |

Imports into posibli-integration are relative (`../../posibli-integration/server/...`). When a route module
there is added, renamed or removed, update `server/compose-modules.ts` here.
