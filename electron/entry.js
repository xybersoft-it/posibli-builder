// The app's main entry (package.json "main"), copied to <app>/entry.js by build-shell.mjs.
// One Electron runtime runs both programs, so the installer carries Chromium once:
//   Posibli Back Office.exe             -> Posibli Back Office (electron/main.js)
//   Posibli Back Office.exe --cashier   -> Posibli Cashier     (cashier/main.js; its own userData, lock, taskbar group)
// Plain CommonJS, not bundled: each program is its own bundle with its own __dirname.
'use strict';
if (process.argv.includes('--cashier')) require('./cashier/main.js');
else require('./electron/main.js');
