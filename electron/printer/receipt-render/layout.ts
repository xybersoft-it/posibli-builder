// GENERATED COPY — do not edit. Source: posibli-integration/shared/receipt-render/layout.ts
// Update with: node scripts/sync-receipt-render.mjs <posibli-kiosk path> (in posibli-integration)
import type { Align } from './types';

export function formatMoney(value: number): string {
  const sign = value < 0 ? '-' : '';
  return sign + Math.abs(value).toFixed(2);
}

export function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-PH', {
    month: '2-digit', day: '2-digit', year: 'numeric',
    hour: 'numeric', minute: '2-digit', hour12: true,
  });
}

const PRINTABLE_FALLBACK: Record<string, string> = {
  '—': '-', '–': '-', '‘': "'", '’': "'", '‚': "'", '“': '"', '”': '"', '„': '"', '…': '...', ' ': ' ',
  '₱': 'P', 'ñ': 'n', 'Ñ': 'N',
  'á': 'a', 'é': 'e', 'í': 'i', 'ó': 'o', 'ú': 'u', 'Á': 'A', 'É': 'E', 'Í': 'I', 'Ó': 'O', 'Ú': 'U',
};

/** What a thermal printer can actually print: plain ASCII with friendly substitutes. Same map as the ESC/POS builders. */
export function toPrintable(value: string): string {
  let out = '';
  for (const ch of Array.from(value)) {
    const mapped = PRINTABLE_FALLBACK[ch];
    if (mapped != null) { out += mapped; continue; }
    const code = ch.codePointAt(0)!;
    out += code >= 0x20 && code <= 0x7e ? ch : '?';
  }
  return out;
}

export function hardBreak(value: string, width: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < value.length; i += width) out.push(value.slice(i, i + width));
  return out;
}

/** Word-wraps to `width`, hard-breaking any single word longer than `width`. */
export function wrapText(value: string, width: number): string[] {
  const words = value.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) { current = word; continue; }
    if ((current + ' ' + word).length <= width) current += ' ' + word;
    else { lines.push(current); current = word; }
  }
  if (current) lines.push(current);
  const out: string[] = [];
  for (const line of lines) out.push(...(line.length <= width ? [line] : hardBreak(line, width)));
  return out;
}

/** Right-aligns `right`; truncates `left` (never `right`) if both don't fit. */
export function columns(left: string, right: string, width: number): string {
  if (right.length >= width) return right.slice(0, width);
  const maxLeft = width - right.length - 1;
  const leftFit = left.length > maxLeft ? left.slice(0, Math.max(0, maxLeft - 1)) + '…' : left;
  const padding = Math.max(1, width - leftFit.length - right.length);
  return leftFit + ' '.repeat(padding) + right;
}

export function centered(value: string, width: number): string {
  if (value.length >= width) return value.slice(0, width);
  const padding = width - value.length;
  return ' '.repeat(Math.floor(padding / 2)) + value;
}

export function aligned(value: string, align: Align, width: number): string {
  if (align === 'center') return centered(value, width);
  if (align === 'right') return value.length >= width ? value.slice(0, width) : ' '.repeat(width - value.length) + value;
  return value;
}

export function separator(width: number, char = '-'): string {
  return char.repeat(width);
}

/** Up to 3 decimals, no trailing zeros: 1.235, 0.5, 2. */
export function trimQty(qty: number): string {
  return String(Math.round(qty * 1000) / 1000);
}
