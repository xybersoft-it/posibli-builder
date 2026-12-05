// One-off: regenerates assets/icon.png (256x256, used for the window, tray and installer).
//   node electron/scripts/make-icon.mjs
import sharp from 'sharp';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../assets/icon.png');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
  <rect width="256" height="256" rx="52" fill="#14213d"/>
  <path d="M84 56h66c34 0 56 20 56 50s-22 50-56 50h-30v44H84z M120 88v36h28c14 0 22-7 22-18s-8-18-22-18z" fill="#fca311" fill-rule="evenodd"/>
</svg>`;
await sharp(Buffer.from(svg)).png().toFile(out);
console.log('wrote', out);
