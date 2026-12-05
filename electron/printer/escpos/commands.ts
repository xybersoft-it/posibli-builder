// Raw ESC/POS byte sequences. Kept separate from EscPosBuilder so the byte
// layout for each command is easy to check against a datasheet in one place.
// Reference: Epson ESC/POS Command Reference (the de-facto standard the
// SDXP-210 and most 58 mm thermal printers implement).

export const ESC = 0x1b;
export const GS = 0x1d;
export const LF = 0x0a;

export const INIT = Buffer.from([ESC, 0x40]);

export const ALIGN = {
  left: Buffer.from([ESC, 0x61, 0]),
  center: Buffer.from([ESC, 0x61, 1]),
  right: Buffer.from([ESC, 0x61, 2]),
};

export function bold(on: boolean): Buffer {
  return Buffer.from([ESC, 0x45, on ? 1 : 0]);
}

// GS ! n — bit 0-3 = width multiplier - 1, bit 4-7 = height multiplier - 1.
// 0x11 = double width + double height, 0x00 = normal.
export function doubleSize(on: boolean): Buffer {
  return Buffer.from([GS, 0x21, on ? 0x11 : 0x00]);
}

export const FEED_LINE = Buffer.from([LF]);

export function feed(lines: number): Buffer {
  return Buffer.from([ESC, 0x64, Math.max(0, Math.min(255, lines))]);
}

// GS V 66 0 — partial cut with feed. Only emitted when the configured
// printer reports supportsCut (see PrinterConfiguration.supportsCut) — the
// SDXP-210 is a portable printer without an auto-cutter.
export const CUT_PARTIAL = Buffer.from([GS, 0x56, 0x42, 0x00]);

// ESC p m t1 t2 — "generate pulse": kicks open a cash drawer plugged into the
// printer's RJ11/RJ12 drawer port (the way Loyverse and most POS apps open
// the drawer — there's no separate drawer connection). m picks the
// connector pin: 0 = pin 2 (almost every drawer), 1 = pin 5 (a second
// drawer, or drawers wired to pin 5). Pulse on 50 ms (t1 = 25 × 2 ms),
// off 500 ms (t2 = 250 × 2 ms) — the Epson-recommended timing for a
// solenoid drawer. A printer without a drawer port just ignores it.
export type DrawerPin = 2 | 5;
export function drawerKick(pin: DrawerPin = 2): Buffer {
  return Buffer.from([ESC, 0x70, pin === 5 ? 1 : 0, 25, 250]);
}

// GS ( k — native QR code print (Epson 2D symbol commands).
export function qrCode(data: string, moduleSize = 4): Buffer {
  const dataBuf = Buffer.from(data, 'utf8');
  const storeLen = dataBuf.length + 3;
  const pL = storeLen & 0xff;
  const pH = (storeLen >> 8) & 0xff;

  const selectModel = Buffer.from([GS, 0x28, 0x6b, 0x04, 0x00, 0x31, 0x41, 0x32, 0x00]);
  const setSize = Buffer.from([GS, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x43, moduleSize]);
  const setErrorCorrection = Buffer.from([GS, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x45, 0x31]);
  const storeData = Buffer.concat([Buffer.from([GS, 0x28, 0x6b, pL, pH, 0x31, 0x50, 0x30]), dataBuf]);
  const printSymbol = Buffer.from([GS, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x51, 0x30]);

  return Buffer.concat([selectModel, setSize, setErrorCorrection, storeData, printSymbol]);
}

// ESC/POS printers read text through a single-byte codepage (commonly
// CP437), never UTF-8 — sending a UTF-8 multi-byte sequence (e.g. the 3
// bytes for "—") lands as garbage/undefined codepage bytes that can corrupt
// or silently kill the rest of the job on some firmware, even though the
// serial write itself reports success (see SerialPrinterAdapter.write —
// it only confirms the bytes reached the OS driver, not that the printer
// parsed them). Rather than assume a specific codepage table this bridge
// hasn't been able to verify against the SDXP-210's datasheet, normalize
// common "smart" punctuation to its ASCII equivalent and replace anything
// else outside printable ASCII with '?' — every codepage agrees on 0x20-0x7E.
const PUNCTUATION_FALLBACK: Record<string, string> = {
  '—': '-', '–': '-', // em dash, en dash
  '‘': "'", '’': "'", '‚': "'",
  '“': '"', '”': '"', '„': '"',
  '…': '...',
  // Receipt templates: owners type pesos and Filipino names (same map as
  // receipt-render's toPrintable, so the editor preview matches the paper).
  '₱': 'P', 'ñ': 'n', 'Ñ': 'N',
  'á': 'a', 'é': 'e', 'í': 'i', 'ó': 'o', 'ú': 'u', 'Á': 'A', 'É': 'E', 'Í': 'I', 'Ó': 'O', 'Ú': 'U',
  ' ': ' ', // non-breaking space
};

export function sanitizeForCodepage(value: string): string {
  let out = '';
  for (const ch of value) {
    const mapped = PUNCTUATION_FALLBACK[ch];
    if (mapped != null) {
      out += mapped;
      continue;
    }
    const code = ch.codePointAt(0)!;
    out += code >= 0x20 && code <= 0x7e ? ch : '?';
  }
  return out;
}

export function text(value: string): Buffer {
  return Buffer.from(sanitizeForCodepage(value), 'latin1');
}

