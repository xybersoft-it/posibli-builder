// electron-builder configuration. ONE installer (Posibli-Setup-<version>.exe) installs TWO programs that share
// one executable, and so one copy of Electron/Chromium (electron/entry.js picks the program):
//   Posibli Back Office  "Posibli Back Office.exe"            server + admin + the cashier web app; tray
//   Posibli Cashier      "Posibli Back Office.exe" --cashier  till window + receipt printer; connects to a back office
// Each has its own shortcuts (the Cashier's come from installer.nsh), data folder and taskbar group.
//
//   desktop:pack  -> unpacked (for smoke tests)
//   desktop:dist  -> the NSIS installer
//
// App directory (prepared by other steps): dist-desktop/ (server.cjs, public/, entry.js, electron/, cashier/,
// package.json, node_modules). Override with POSIBLI_APP_DIR (used by the smoke test against a fake server).
//
// Code signing (external dependency: the company certificate). One of:
//   SSL.com eSigner cloud certificate (preferred; signs from macOS through jsign, see sign-esigner.cjs and
//   ../SIGNING.md): POSIBLI_ESIGNER_USERNAME, _PASSWORD, _TOTP_SECRET, _CREDENTIAL_ID (+ _SANDBOX=1 to test)
//   a certificate file:
//     POSIBLI_SIGN_CERT_FILE      path to the .pfx / .p12 file
//     POSIBLI_SIGN_CERT_PASSWORD  its password
//     (or electron-builder's own CSC_LINK / CSC_KEY_PASSWORD)
// With none of them the installer is built UNSIGNED, and Windows SmartScreen will warn on every install.
const path = require('node:path');
const fs = require('node:fs');

const root = path.resolve(__dirname, '..');
const appDir = path.resolve(root, process.env.POSIBLI_APP_DIR || 'dist-desktop');

const ESIGNER_VARS = ['POSIBLI_ESIGNER_USERNAME', 'POSIBLI_ESIGNER_PASSWORD', 'POSIBLI_ESIGNER_TOTP_SECRET', 'POSIBLI_ESIGNER_CREDENTIAL_ID'];
const esignerSet = ESIGNER_VARS.filter((v) => process.env[v]);
if (esignerSet.length && esignerSet.length < ESIGNER_VARS.length) {
  console.error(`[desktop:sign] SSL.com eSigner is half configured: set ${ESIGNER_VARS.filter((v) => !process.env[v]).join(', ')}. Refusing to build.`);
  process.exit(1);
}
const useEsigner = esignerSet.length === ESIGNER_VARS.length;
// signingHashAlgorithms: SHA-256 only, so each file is signed once (every signing counts against the eSigner plan).
const signtoolOptions = useEsigner ? { sign: path.join(__dirname, 'sign-esigner.cjs'), signingHashAlgorithms: ['sha256'] } : undefined;

const certFile = process.env.POSIBLI_SIGN_CERT_FILE;
if (useEsigner) {
  console.log(`[desktop:sign] signing with SSL.com eSigner${process.env.POSIBLI_ESIGNER_SANDBOX === '1' ? ' (SANDBOX: test certificate, not trusted by Windows)' : ''}`);
} else if (certFile) {
  if (fs.existsSync(certFile)) {
    process.env.CSC_LINK = certFile;
    if (process.env.POSIBLI_SIGN_CERT_PASSWORD) process.env.CSC_KEY_PASSWORD = process.env.POSIBLI_SIGN_CERT_PASSWORD;
    console.log(`[desktop:sign] signing with certificate ${certFile}`);
  } else {
    console.error(`[desktop:sign] POSIBLI_SIGN_CERT_FILE points to a missing file: ${certFile}. Refusing to build.`);
    process.exit(1);
  }
} else if (process.env.CSC_LINK) {
  console.log('[desktop:sign] signing with the certificate from CSC_LINK');
} else {
  console.log('[desktop:sign] SKIPPED: no signing configured (set POSIBLI_ESIGNER_* or POSIBLI_SIGN_CERT_FILE). The installer will be UNSIGNED.');
}

module.exports = {
  // The installer keeps the appId of the earlier all-in-one build, so installing it upgrades that install.
  appId: 'com.xybersoft.posibli.desktop',
  // The installed suite is "Posibli" (install folder, Add/Remove Programs); the programs inside are named below.
  productName: 'Posibli',
  // Kept from the two-executable layout: installed shortcuts and the updater relaunch this name.
  executableName: 'Posibli Back Office',
  copyright: 'Xybersoft',
  directories: {
    app: appDir,
    output: path.join(__dirname, 'release'),
    buildResources: path.join(__dirname, 'assets'),
  },
  files: ['**/*', '!**/*.map', '!**/*.md', '!**/test/**', '!**/tests/**'],
  asar: true,
  // Native add-ons cannot be loaded from inside an asar archive, and neither can the DLLs sharp's add-on
  // loads from its own folder (libvips), so the @img packages are unpacked whole.
  asarUnpack: ['**/*.node', '**/node_modules/sharp/**/*', '**/node_modules/@img/**/*'],
  // better-sqlite3 and serialport ship Node-API prebuilds (ABI-stable across Node and Electron), so there is
  // nothing to compile; a rebuild would only demand a C++ toolchain on the build machine.
  npmRebuild: false,
  nodeGypRebuild: false,
  buildDependenciesFromSource: false,
  compression: 'normal',
  // Chromium's own UI strings (context menus, built-in dialogs) in English only: the app's UI is its own, and
  // the ~55 other locale packs were about 45 MB unpacked. A missing locale falls back to en-US.
  electronLanguages: ['en-US'],
  // Update feed (electron/updates.ts). Building never uploads (dist.mjs passes --publish never);
  // `npm run desktop:release` does.
  publish: [require('./publish.cjs')],
  win: {
    target: [{ target: 'nsis', arch: ['x64'] }],
    icon: path.join(__dirname, 'assets', 'icon.png'),
    ...(signtoolOptions ? { signtoolOptions } : {}),
  },
  nsis: {
    oneClick: false,
    // Installs for the whole PC (the back office server must outlive any one Windows user).
    perMachine: true,
    // Ships elevate.exe and marks latest.yml isAdminRightsRequired, so an automatic update of this per-machine
    // install runs elevated (one UAC prompt) instead of failing to write to Program Files.
    packElevateHelper: true,
    include: path.join(__dirname, 'installer.nsh'),
    allowToChangeInstallationDirectory: true,
    allowElevation: true,
    createStartMenuShortcut: true,
    createDesktopShortcut: true,
    shortcutName: 'Posibli Back Office', // the Cashier's shortcuts: installer.nsh
    runAfterFinish: true,
    deleteAppDataOnUninstall: false,
    artifactName: 'Posibli-Setup-${version}.${ext}',
  },
};
