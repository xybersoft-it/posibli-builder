# Releasing Posibli Desktop

How to ship a new version of the Windows app, and what then happens on customers' PCs.

Installed copies update themselves from this repository's
[GitHub releases](https://github.com/xybersoft-it/posibli-builder/releases). A release is one installer
(`Posibli-Setup-<version>.exe`) that contains both programs, Posibli Back Office and Posibli Cashier.

## Before your first release

- **GitHub CLI signed in:** `gh auth status` must succeed. The release script uploads through `gh`.
- **Repository public:** installed copies download releases without a token. The release script refuses
  to publish to a private repository.
- **Code signing (recommended):** set the `POSIBLI_ESIGNER_*` variables (see [SIGNING.md](SIGNING.md)).
  Unsigned builds work, but Windows shows "Unknown publisher" on every install and update.
- **Release from `main`:** build from merged code in both posibli-builder and posibli-integration, so the
  release tag points at code everyone has.

## Releasing a version

Run every command from `posibli-builder/`. A release takes about 20 minutes, most of it the upload.

### 1. Bump the version

Edit `version` in `../posibli-integration/package.json`, for example `"1.5.2"` → `"1.5.3"`, and commit
it in posibli-integration.

- Installed copies only take a **higher** version.
- A version can only be released once.

### 2. Build

```
npm run desktop:build:app
npm run desktop:dist
```

`desktop:build:app` rebuilds the server and the admin and kiosk UI. It also runs the **database migration
check**, which fails when `prisma/schema.prisma` changed in a way installed databases wouldn't get. In
that case:

```
npm run desktop:migration:new -- short-name
```

This writes the missing migration to `data/schema-migrations/NNN-short-name.ts` and registers it in
`data/migrations.ts`. Review the SQL before shipping. A new required (`NOT NULL`) column, or a tightened
constraint, fails on existing rows unless the SQL fills them in. Then run `desktop:build:app` again.

`desktop:dist` produces three files in `electron/release/`: `Posibli-Setup-<version>.exe`, its `.blockmap`
and `latest.yml`. To sign the build, set the signing variables before this step.

### 3. Commit and push posibli-builder

The release tag points at the commit you built from, so that commit must be on GitHub. The release script
refuses otherwise.

### 4. Publish

```
npm run desktop:release -- --notes "Fixes receipt printing; adds supplier reports"
```

| Flag | Effect |
|---|---|
| `--notes "..."` | Release notes shown on the release page. |
| `--allow-unsigned` | Required to publish an unsigned build. |
| `--draft` | Uploads and checks everything without publishing. Check the release page, then run the same command without `--draft` to publish. |

What the script does:

1. Checks that `latest.yml` describes this installer, that the repository is public, that the release isn't
   already published, and that the build is signed (or `--allow-unsigned` is given).
2. Creates a **draft** release `v<version>`. Drafts are invisible to installed copies.
3. Uploads the installer, the `.blockmap` and `latest.yml`.
4. Checks that GitHub's copies match the local files (size and sha256).
5. Publishes. From this moment installed copies can see the update.

On a slow or unreliable connection each GitHub step is retried, waiting 5 s, 15 s, 45 s, then 2¼ min. If it
still gives up, nothing has been published: **run the same command again**. It resumes the draft and
uploads only the files that are missing or incomplete.

### 5. Check

- On the [releases page](https://github.com/xybersoft-it/posibli-builder/releases), the new release shows
  three files and no "Draft" label.
- On a test PC, the Back Office tray menu's **Check for updates...** finds the new version.

### Don'ts

- **Don't edit or delete a published release.** Customers may already have downloaded it. To fix a bad
  release, release a higher version.
- **Don't edit `data/shipped/000-baseline.sql`** or a migration that has shipped. Installed databases never
  run them again. Fix forward with a new migration.
- **Don't publish a draft by hand on GitHub** unless all three files are on it. Running
  `npm run desktop:release` again is safer, because it checks the files first.

## What happens on a customer's PC

### First install (manual, once)

The customer downloads `Posibli-Setup-<version>.exe` from the releases page and runs it. After that they
never download an installer again.

### 1. Checking

Each check reads `latest.yml` from the latest GitHub release and compares its version with the installed one.

- **Back Office:** checks 30 seconds after it starts, then every 4 hours while it runs.
- **Cashier:** checks a minute after it starts, then every 6 hours. It asks the Back Office on the same PC
  to do the check, starting it in the background if it isn't running, so PCs that only run the Cashier
  update too.
- **No internet:** the check fails quietly and the next one retries.

### 2. Downloading

When a newer version exists, it downloads in the background while the shop keeps working. Only the
changed parts are fetched, so it's usually much smaller than the full installer. The tray menu shows the
progress.

### 3. Asking

When the download is ready, a dialog says *"Posibli 1.5.3 is ready to install."*

- **Restart and update** installs now.
- **Later** installs the next time someone quits Posibli from the tray. If the dialog came from a
  Cashier-only check, "Later" installs nothing, and the next check asks again.

Posibli never restarts without asking, because the Back Office serves tablets and other PCs. The tray menu
also has **Check for updates...** and, once an update is ready, **Restart to update to 1.5.3**.

### 4. Installing (about a minute)

1. Windows shows **one admin (UAC) prompt**, because Posibli is installed for the whole PC.
2. Posibli closes, including a Cashier window if one is open.
3. The new version installs silently, with no setup wizard.
4. The Back Office starts again, and the Cashier reopens if it was open. Tablets and other PCs reconnect
   by themselves.

### 5. First start of the new version

1. A **backup** of the database is taken automatically (`pre-update`, in `%APPDATA%\Posibli\data\backups`).
2. Any **new database migrations** are applied. If one fails it's rolled back, the data is left as it was,
   and Posibli reports the error.
3. Sales, settings, printer setup and the Cashier's saved Back Office address all stay.

### What can trip up a shop

- **Admin rights:** the admin prompt needs an administrator. A cashier signed in as a standard Windows user
  has to enter an admin password, or choose "Later" and let the owner install it.
- **Unsigned builds:** until code signing is set up, the admin prompt says "Unknown publisher" in yellow. The
  update still works, but it looks less trustworthy.
- **No rollback:** there is no "go back to the previous version". Restoring the `pre-update` backup (tray
  menu, **Restore from backup...**) recovers the data, but the fix for a bad release is a newer release.
- **Not tested on Windows yet:** the update flow is covered by unit tests, but the full cycle needs a test
  on a real Windows PC. Install version N, release N+1, then check each step above, including the admin
  prompt, the silent install and the Cashier reopening.

## More detail

- [README.md](README.md): building, layout and the database migration workflow.
- [electron/README.md](electron/README.md), section "Updates": how the updater is wired into the app.
- [SIGNING.md](SIGNING.md): code-signing certificate setup.
