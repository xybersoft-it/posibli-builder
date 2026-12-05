// GENERATED COPY — do not edit. Source: posibli-integration/shared/receipt-render/fields.ts
// Update with: node scripts/sync-receipt-render.mjs <posibli-kiosk path> (in posibli-integration)
import type { ReceiptData } from './types';
import { KNOWN_FIELD_KEYS } from './labels';
import { formatDate, formatMoney } from './layout';

const FIELD_RE = /\{([a-z]+(?:\.[a-z]+)?)\}/g;

function fieldValue(key: string, data: ReceiptData): string | undefined {
  switch (key) {
    case 'store.name': return data.store.name;
    case 'store.address': return data.store.address;
    case 'store.phone': return data.store.phone;
    case 'store.email': return data.store.email;
    case 'store.tin': return data.store.tin;
    case 'receipt.number': return data.receiptNumber;
    case 'receipt.date': return formatDate(data.date);
    case 'cashier': return data.cashier;
    case 'terminal': return data.terminal;
    case 'customer.name': return data.customerName;
    case 'total': return formatMoney(data.total);
    default: return undefined;
  }
}

/** Replaces known `{fields}`; unknown ones stay literally. `hadFields` = at least one known field was present. */
export function substituteFields(input: string, data: ReceiptData): { text: string; hadFields: boolean } {
  let hadFields = false;
  const text = input.replace(FIELD_RE, (whole: string, key: string) => {
    if (!KNOWN_FIELD_KEYS.has(key)) return whole;
    hadFields = true;
    return fieldValue(key, data) ?? '';
  });
  return { text, hadFields };
}

/** `{things}` that look like fields but aren't known — the editor highlights them. */
export function findUnknownFields(input: string): string[] {
  const out: string[] = [];
  const re = /\{([^{}\s]{1,40})\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(input)) !== null) {
    if (!KNOWN_FIELD_KEYS.has(m[1]) && !out.includes(m[0])) out.push(m[0]);
  }
  return out;
}
