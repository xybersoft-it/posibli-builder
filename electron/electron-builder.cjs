// electron-builder configuration. ONE installer (Posibli-Setup-<version>.exe) installs TWO programs:
//   Posibli Back Office  server + admin + the cashier web app; runs in the tray (the installer's own app)
//   Posibli Cashier      till window + receipt printer; connects to a back office (a second app, packed into
//                        the installer as <install folder>\Cashier and given its own shortcuts by installer.nsh)
// Each has its own executable, icon, shortcuts, data folder and process name.
//
//   desktop:pack  -> both programs unpacked (for smoke tests)
//   desktop:dist  -> the single NSIS installer
//
// Build order (see the npm scripts): the Cashier is packed first (POSIBLI_PRODUCT=cashier, --dir, into
// release/cashier/win-unpacked); the installer build then copies that folder in.
// App directories (prepared by other steps): back office dist-desktop/ (server.cjs, public/, electron/,
// package.json, node_modules); cashier dist-cashier/ (cashier/, package.json, node_modules).
// Override with POSIBLI_APP_DIR (used by the smoke test against a fake server).
//
// Code signing (external dependency: the company certificate). One of:
//   Azure Trusted Signing (preferred; see sign-azure.cjs for jsign and credentials):
//     POSIBLI_AZURE_SIGN_ENDPOINT  the account's endpoint, e.g. https://eus.codesigning.azure.net
//     POSIBLI_AZURE_SIGN_ACCOUNT   the Trusted Signing account name
//     POSIBLI_AZURE_SIGN_PROFILE   the certificate profile name
//   a certificate file:
//     POSIBLI_SIGN_CERT_FILE      path to the .pfx / .p12 file
//     POSIBLI_SIGN_CERT_PASSWORD  its password
//     (or electron-builder's own CSC_LINK / CSC_KEY_PASSWORD)
// With none of them the installer is built UNSIGNED, and Windows SmartScreen will warn on every install.
const path = require('node:path');
const fs = require('node:fs');

const root = path.resolve(__dirname, '..');
const product = process.env.POSIBLI_PRODUCT === 'cashier' ? 'cashier' : 'suite';
const isCashier = product === 'cashier';
const appDir = path.resolve(root, process.env.POSIBLI_APP_DIR || (isCashier ? 'dist-cashier' : 'dist-desktop'));

const AZURE_VARS = ['POSIBLI_AZURE_SIGN_ENDPOINT', 'POSIBLI_AZURE_SIGN_ACCOUNT', 'POSIBLI_AZURE_SIGN_PROFILE'];
const azureSet = AZURE_VARS.filter((v) => process.env[v]);
if (azureSet.length && azureSet.length < AZURE_VARS.length) {
  console.error(`[desktop:sign] Azure Trusted Signing is half configured: set ${AZURE_VARS.filter((v) => !process.env[v]).join(', ')}. Refusing to build.`);
  process.exit(1);
}
const useAzure = azureSet.length === AZURE_VARS.length;
// signingHashAlgorithms: SHA-256 only (Trusted Signing does not do SHA-1), so each file is signed once.
const signtoolOptions = useAzure ? { sign: path.join(__dirname, 'sign-azure.cjs'), signingHashAlgorithms: ['sha256'] } : undefined;

const certFile = process.env.POSIBLI_SIGN_CERT_FILE;
if (useAzure) {
  console.log(`[desktop:sign] signing with Azure Trusted Signing (${process.env.POSIBLI_AZURE_SIGN_ACCOUNT}/${process.env.POSIBLI_AZURE_SIGN_PROFILE})`);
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
  console.log('[desktop:sign] SKIPPED: no signing configured (set POSIBLI_AZURE_SIGN_* or POSIBLI_SIGN_CERT_FILE). The installer will be UNSIGNED.');
}

module.exports = {
  // The installer keeps the appId of the earlier all-in-one build, so installing it upgrades that install.
  appId: isCashier ? 'com.xybersoft.posibli.cashier' : 'com.xybersoft.posibli.desktop',
  // The installed suite is "Posibli" (install folder, Add/Remove Programs); the programs inside are named below.
  productName: isCashier ? 'Posibli Cashier' : 'Posibli',
  ...(isCashier ? {} : { executableName: 'Posibli Back Office' }),
  copyright: 'Xybersoft',
  directories: {
    app: appDir,
    output: isCashier ? path.join(__dirname, 'release', 'cashier') : path.join(__dirname, 'release'),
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
  // The second program: the packed Cashier app, copied beside the back office as <install folder>\Cashier.
  ...(isCashier ? {} : { extraFiles: [{ from: path.join(__dirname, 'release', 'cashier', 'win-unpacked'), to: 'Cashier' }] }),
  win: {
    target: [{ target: 'nsis', arch: ['x64'] }],
    icon: path.join(__dirname, 'assets', 'icon.png'),
    ...(signtoolOptions ? { signtoolOptions } : {}),
  },
  nsis: {
    oneClick: false,
    // Installs for the whole PC (the back office server must outlive any one Windows user).
    perMachine: true,
    include: path.join(__dirname, 'installer.nsh'),
    allowToChangeInstallationDirectory: true,
    allowElevation: true,
    createStartMenuShortcut: true,
    createDesktopShortcut: true,
    shortcutName: isCashier ? 'Posibli Cashier' : 'Posibli Back Office', // the Cashier's shortcuts: installer.nsh
    runAfterFinish: true,
    deleteAppDataOnUninstall: false,
    artifactName: 'Posibli-Setup-${version}.${ext}',
  },
};
