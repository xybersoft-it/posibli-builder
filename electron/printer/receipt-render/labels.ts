// GENERATED COPY — do not edit. Source: posibli-integration/shared/receipt-render/labels.ts
// Update with: node scripts/sync-receipt-render.mjs <posibli-kiosk path> (in posibli-integration)
import type { BlockType } from './types';

/** Names shown to store owners — never show the raw `type`. */
export const BLOCK_LABELS: Record<BlockType, string> = {
  store_info: 'Shop name & address',
  text: 'Message',
  separator: 'Divider line',
  order_info: 'Receipt details',
  qr: 'QR code',
  items: 'Item list',
  totals: 'Totals',
  payments: 'Payment',
  sc_pwd: 'Senior / PWD details',
};

export const BLOCK_DESCRIPTIONS: Record<BlockType, string> = {
  store_info: "Your shop's name, address, phone, email and TIN — filled in for each store automatically.",
  text: 'Any message: a greeting, a promo, your return policy or your Facebook page.',
  separator: 'A dashed, double or empty line to space things out.',
  order_info: 'Receipt number, date and time, cashier, register and customer.',
  qr: 'A code customers can scan with their phone — your website, page or a feedback form.',
  items: 'Everything the customer bought, with quantities and prices.',
  totals: 'Subtotal, discounts, tax, service charge and the total.',
  payments: 'How the customer paid, and their change.',
  sc_pwd: 'Printed only on Senior Citizen / PWD sales: their name, ID, TIN and a signature line.',
};

/** Fields an owner can insert into a Message or QR code. */
export const RECEIPT_FIELDS: ReadonlyArray<{ key: string; label: string }> = [
  { key: 'store.name', label: 'Shop name' },
  { key: 'store.address', label: 'Shop address' },
  { key: 'store.phone', label: 'Shop phone number' },
  { key: 'store.email', label: 'Shop email' },
  { key: 'store.tin', label: 'Business TIN' },
  { key: 'receipt.number', label: 'Receipt number' },
  { key: 'receipt.date', label: 'Date and time' },
  { key: 'cashier', label: 'Cashier name' },
  { key: 'terminal', label: 'Register name' },
  { key: 'customer.name', label: 'Customer name' },
  { key: 'total', label: 'Total amount' },
];

export const KNOWN_FIELD_KEYS: ReadonlySet<string> = new Set(RECEIPT_FIELDS.map((f) => f.key));
