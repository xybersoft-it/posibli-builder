// GENERATED COPY — do not edit. Source: posibli-integration/shared/receipt-render/types.ts
// Update with: node scripts/sync-receipt-render.mjs <posibli-kiosk path> (in posibli-integration)
// Receipt templates — canonical source. posibli-kiosk keeps generated copies
// (scripts/sync-receipt-render.mjs); edit only here.

export type Align = 'left' | 'center' | 'right';

interface BlockBase {
  /** Client-generated id, unique within a template (≤ 64 chars). */
  id: string;
  /** Off = not printed. Required blocks are always printed regardless. */
  enabled: boolean;
}

export interface StoreInfoBlock extends BlockBase {
  type: 'store_info';
  align: Align;
  showName: boolean;
  showAddress: boolean;
  showPhone: boolean;
  showEmail: boolean;
  showTin: boolean;
}
export interface TextBlock extends BlockBase {
  type: 'text';
  content: string;
  align: Align;
  size: 'normal' | 'large';
  bold: boolean;
}
export interface SeparatorBlock extends BlockBase { type: 'separator'; style: 'dashed' | 'double' | 'blank' }
export interface OrderInfoBlock extends BlockBase {
  type: 'order_info';
  showReceiptNumber: boolean;
  showDate: boolean;
  showCashier: boolean;
  showTerminal: boolean;
  showCustomer: boolean;
}
export interface QrBlock extends BlockBase { type: 'qr'; content: string; caption: string }
export interface ItemsBlock extends BlockBase { type: 'items'; showUnitPrice: boolean }
export interface TotalsBlock extends BlockBase { type: 'totals' }
export interface PaymentsBlock extends BlockBase { type: 'payments' }
export interface ScPwdBlock extends BlockBase { type: 'sc_pwd' }

export type ReceiptBlock =
  | StoreInfoBlock | TextBlock | SeparatorBlock | OrderInfoBlock
  | QrBlock | ItemsBlock | TotalsBlock | PaymentsBlock | ScPwdBlock;

export type BlockType = ReceiptBlock['type'];

export interface ReceiptTemplate { blocks: ReceiptBlock[] }

export interface ReceiptStore { name: string; address?: string; phone?: string; email?: string; tin?: string }

/** The sale being printed — same shape as the kiosk print job's `receipt` (monetary values in pesos). */
export interface ReceiptData {
  receiptNumber: string;
  date: string;
  cashier?: string;
  terminal?: string;
  customerName?: string;
  store: ReceiptStore;
  items: Array<{ name: string; quantity: number; unitPrice: number; total: number; unit?: string }>;
  subtotal: number;
  discounts?: number;
  discountLines?: Array<{ label: string; amount: number }>;
  savings?: number;
  tax?: number;
  serviceCharge?: number;
  serviceChargeLabel?: string;
  vatExemptSales?: number;
  scPwd?: { holders: Array<{ kind: string; name: string; idNumber: string; tin?: string }> };
  total: number;
  payment: { method: string; amountTendered?: number; change?: number };
  payments?: Array<{ method: string; amount: number; amountTendered?: number; change?: number; reference?: string; sender?: string }>;
  qrCode?: string;
}

/** What a printer (or preview) does. `text` is already laid out: padded for
 *  alignment and no longer than the line width (half width when `large`). */
export type PrintOp =
  | { kind: 'text'; text: string; bold?: boolean; large?: boolean }
  | { kind: 'qr'; value: string }
  | { kind: 'feed'; lines: number };
