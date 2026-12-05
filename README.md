# Posibli desktop builder

Builds the Windows desktop installer, `Posibli-Setup-<version>.exe`, which installs two programs:
**Posibli Back Office** (offline server + admin, tray) and **Posibli Cashier** (till window + receipt printer).
Both run from one executable (`Posibli Back Office.exe`, the Cashier with `--cashier`), so the installer
carries Electron/Chromium once (about 137 MB).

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
npm run desktop:dist        # shell + cashier + stage, then the installer
npm run desktop:pack        # same, unpacked (no installer), for testing
npm run desktop:smoke       # end-to-end test of dist-desktop/server.cjs (needs LICENSE_SIGNING_PRIVATE_KEY in posibli-integration/.env)
npm test                    # unit tests (license, data, electron, cashier)
```

Re-run `desktop:build:app` whenever posibli-integration's server, client or schema changes; `desktop:dist`
alone packages whatever is already in `dist-desktop/`.

## Schema changes (updating installed databases)

Installing a new version keeps the customer's `posibli.db`. Every install starts from the frozen
`data/shipped/000-baseline.sql` and is brought up to date by the append-only list in `data/migrations.ts`;
`data/generated/baseline.sql` is only the target. `desktop:build:app` runs `desktop:check:migrations`, which
fails when baseline + migrations would not produce the current `prisma/schema.prisma` and prints the SQL that would.

```
npm run desktop:check:migrations          # after desktop:generate; also part of desktop:build:app
npm run desktop:migration:new -- <name>   # writes data/schema-migrations/NNN-<name>.ts and registers it
```

Review the generated file before shipping: Prisma rebuilds a table to change a column, and a new
`NOT NULL` column or tightened constraint fails on existing rows unless the SQL fills them in (the
upgrade then stops with an error and the database is left as it was). Never edit `shipped/000-baseline.sql`
or a migration that has shipped; fix forward with a new migration. Migrations run with foreign keys off (so a
table rebuild cannot cascade-delete child rows) and each one is rolled back if `PRAGMA foreign_key_check`
finds broken references.

## Code signing

Unsigned builds work but make Windows SmartScreen warn "Unknown publisher". To sign with an SSL.com
eSigner cloud certificate (from this Mac, no Windows or USB token needed), follow [SIGNING.md](SIGNING.md):
buying the certificate, the `POSIBLI_ESIGNER_*` settings, building, checking the signature and
troubleshooting.

## Releasing (automatic updates)

Installed copies update themselves from this repository's GitHub releases (`electron/publish.cjs`; details in
`electron/README.md`, "Updates"). The repository must stay public, because installed copies download
without a token.

1. Bump `version` in `../posibli-integration/package.json`. Installed copies only take a higher version.
2. `npm run desktop:build:app && npm run desktop:dist`.
3. Commit and push this repo (the release tag points at the pushed commit).
4. `npm run desktop:release -- --notes "What changed"`. This uploads the installer, its `.blockmap` and
   `latest.yml` as release `v<version>`. Add `--draft` to check the release before installed copies see it,
   and `--allow-unsigned` for an unsigned build.

The script refuses when `latest.yml` doesn't match the installer, when the release is already published (never
replace a published release: bump the version), when the repo is private, or when the build is unsigned
without `--allow-unsigned`.

On a slow or unreliable connection, each GitHub step (create the draft, upload each file, publish) is retried
with backoff (5 s, 15 s, 45 s, 2¼ min). The release stays a draft, invisible to installed copies, until GitHub's
copies of all three files match the local ones (size and sha256). If it still fails, run the same command
again: it resumes the draft and only uploads files that are missing or incomplete.

## Output

| What | Path |
|---|---|
| Installer | `electron/release/Posibli-Setup-<version>.exe` |
| Back Office, unpacked | `electron/release/win-unpacked/Posibli Back Office.exe` |
| Cashier | same executable, started with `--cashier` |
| Staging (input to electron-builder) | `dist-desktop/` |

The installer version is posibli-integration's `package.json` version.

## Layout

| Folder | What |
|---|---|
| `server/` | Desktop server entry: composes posibli-integration's route modules with the license gate. |
| `data/` | SQLite data layer: Mongoose and Prisma shims, schema generator (`data/generated/`, git-ignored), frozen baseline (`data/shipped/`) and migrations (`data/migrations.ts`, `data/schema-migrations/`). |
| `license/` | License key, first-run setup and device seats. See `license/README.md`. |
| `build/` | Server bundler (with the cloud-only cut list), client build, smoke test. |
| `electron/` | Back Office shell, printer bridge, backups, packaging. See `electron/README.md`. |
| `cashier/` | Cashier shell (built into `dist-desktop/cashier/`, started by `electron/entry.js` on `--cashier`). |

Imports into posibli-integration are relative (`../../posibli-integration/server/...`). When a route module
there is added, renamed or removed, update `server/compose-modules.ts` here.
