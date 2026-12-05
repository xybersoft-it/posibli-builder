// GENERATED COPY — do not edit. Source: posibli-integration/shared/receipt-render/builtin.ts
// Update with: node scripts/sync-receipt-render.mjs <posibli-kiosk path> (in posibli-integration)
import type { BlockType, ReceiptBlock, ReceiptTemplate } from './types';

/** Printed bold and centred as the very first line of every receipt. Not a
 *  section: tenants can't edit, move or remove it. */
export const RECEIPT_BRAND = 'POSIBLI';

/** Reproduces the receipt every kiosk printed before templates existed. */
export const BUILT_IN_RECEIPT_TEMPLATE: ReceiptTemplate = {
  blocks: [
    { id: 'builtin-store', type: 'store_info', enabled: true, align: 'center', showName: true, showAddress: true, showPhone: true, showEmail: false, showTin: false },
    { id: 'builtin-sep-1', type: 'separator', enabled: true, style: 'dashed' },
    { id: 'builtin-order', type: 'order_info', enabled: true, showReceiptNumber: true, showDate: true, showCashier: true, showTerminal: true, showCustomer: false },
    { id: 'builtin-gap-1', type: 'separator', enabled: true, style: 'blank' },
    { id: 'builtin-items', type: 'items', enabled: true, showUnitPrice: true },
    { id: 'builtin-totals', type: 'totals', enabled: true },
    { id: 'builtin-payments', type: 'payments', enabled: true },
    { id: 'builtin-scpwd', type: 'sc_pwd', enabled: true },
    { id: 'builtin-gap-2', type: 'separator', enabled: true, style: 'blank' },
    { id: 'builtin-thanks', type: 'text', enabled: true, content: 'Thank you for your purchase!', align: 'center', size: 'normal', bold: false },
  ],
};

/** A new block with friendly starter content (never blank where it matters). */
export function newBlock(type: BlockType, id: string): ReceiptBlock {
  switch (type) {
    case 'store_info': return { id, type, enabled: true, align: 'center', showName: true, showAddress: true, showPhone: true, showEmail: false, showTin: false };
    case 'text': return { id, type, enabled: true, content: 'Thank you! Please come again.', align: 'center', size: 'normal', bold: false };
    case 'separator': return { id, type, enabled: true, style: 'dashed' };
    case 'order_info': return { id, type, enabled: true, showReceiptNumber: true, showDate: true, showCashier: true, showTerminal: true, showCustomer: false };
    case 'qr': return { id, type, enabled: true, content: '', caption: 'Scan to follow us!' };
    case 'items': return { id, type, enabled: true, showUnitPrice: true };
    case 'totals': return { id, type, enabled: true };
    case 'payments': return { id, type, enabled: true };
    case 'sc_pwd': return { id, type, enabled: true };
  }
}
