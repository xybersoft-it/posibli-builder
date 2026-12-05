// GENERATED COPY — do not edit. Source: posibli-integration/shared/receipt-render/render.ts
// Update with: node scripts/sync-receipt-render.mjs <posibli-kiosk path> (in posibli-integration)
import type {
  ItemsBlock, OrderInfoBlock, PrintOp, QrBlock, ReceiptData, ReceiptTemplate, StoreInfoBlock, TextBlock,
} from './types';
import { BUILT_IN_RECEIPT_TEMPLATE, RECEIPT_BRAND } from './builtin';
import { substituteFields } from './fields';
import { aligned, centered, columns, formatDate, formatMoney, separator, toPrintable, trimQty, wrapText } from './layout';
import { isRequiredBlockType } from './validate';

export interface RenderOptions { charsPerLine: number }

type Emit = (text: string, bold?: boolean, large?: boolean) => void;

function storeInfo(b: StoreInfoBlock, d: ReceiptData, w: number, emit: Emit): void {
  const put = (value: string | undefined, bold = false) => {
    if (!value || !value.trim()) return;
    for (const l of wrapText(toPrintable(value), w)) emit(aligned(l, b.align, w), bold);
  };
  // A store literally named after the brand would print POSIBLI twice under the fixed line.
  if (b.showName && d.store.name.trim().toUpperCase() !== RECEIPT_BRAND) put(d.store.name.toUpperCase(), true);
  if (b.showAddress) put(d.store.address);
  if (b.showPhone) put(d.store.phone);
  if (b.showEmail) put(d.store.email);
  if (b.showTin && d.store.tin) put(`TIN: ${d.store.tin}`);
}

function orderInfo(b: OrderInfoBlock, d: ReceiptData, w: number, emit: Emit): void {
  if (b.showReceiptNumber) emit(`Receipt: ${d.receiptNumber}`);
  if (b.showDate) emit(formatDate(d.date));
  if (b.showTerminal && d.terminal) emit(`Terminal: ${d.terminal}`);
  if (b.showCashier && d.cashier) emit(`Cashier: ${d.cashier}`);
  if (b.showCustomer && d.customerName) wrapText(toPrintable(`Customer: ${d.customerName}`), w).forEach((l) => emit(l));
}

function items(b: ItemsBlock, d: ReceiptData, w: number, emit: Emit): void {
  for (const item of d.items) {
    for (const nameLine of wrapText(item.name, w)) emit(nameLine);
    const qty = trimQty(item.quantity);
    const left = !b.showUnitPrice
      ? (item.unit ? `${qty} ${item.unit}` : qty)
      : item.unit
        ? `${qty} ${item.unit} x ${formatMoney(item.unitPrice)}/${item.unit}`
        : `${qty} x ${formatMoney(item.unitPrice)}`;
    emit(columns(left, formatMoney(item.total), w));
    emit('');
  }
}

function totals(d: ReceiptData, w: number, emit: Emit): void {
  emit(separator(w));
  emit(columns('SUBTOTAL', formatMoney(d.subtotal), w));
  if (d.discounts) emit(columns('DISCOUNT', '-' + formatMoney(Math.abs(d.discounts)), w));
  for (const dl of d.discountLines ?? []) {
    const amount = '-' + formatMoney(Math.abs(dl.amount));
    const label = wrapText(`  ${dl.label}`, Math.max(8, w - amount.length - 1));
    label.forEach((text, i) => emit(i === label.length - 1 ? columns(text, amount, w) : text));
  }
  if (d.tax) emit(columns('TAX', formatMoney(d.tax), w));
  if (d.vatExemptSales) emit(columns('VAT-EXEMPT SALES', formatMoney(d.vatExemptSales), w));
  if (d.serviceCharge) emit(columns(d.serviceChargeLabel || 'SERVICE CHARGE', formatMoney(d.serviceCharge), w));
  emit(columns('TOTAL', formatMoney(d.total), w), true);
  emit('');
}

function payments(d: ReceiptData, w: number, emit: Emit): void {
  if (d.payments?.length) {
    for (const p of d.payments) {
      emit(columns(p.method.toUpperCase(), formatMoney(p.amountTendered ?? p.amount), w));
      if (p.amountTendered != null) emit(columns('CHANGE', formatMoney(p.change ?? 0), w));
      if (p.reference) wrapText(`  Ref ${p.reference}`, w).forEach((t) => emit(t));
      if (p.sender) wrapText(`  ${p.sender}`, w).forEach((t) => emit(t));
    }
  } else {
    emit(columns(d.payment.method.toUpperCase(), formatMoney(d.payment.amountTendered ?? d.total), w));
    if (d.payment.amountTendered != null) emit(columns('CHANGE', formatMoney(d.payment.change ?? 0), w));
  }
  emit(separator(w));
  if (d.savings) emit(centered(`YOU SAVED ${formatMoney(Math.abs(d.savings))}`, w), true);
}

function scPwd(d: ReceiptData, w: number, emit: Emit): void {
  if (!d.scPwd?.holders?.length) return;
  emit('SENIOR CITIZEN / PWD DISCOUNT', true);
  for (const h of d.scPwd.holders) {
    wrapText(`${h.kind}: ${h.name}`, w).forEach((t) => emit(t));
    emit(`ID No: ${h.idNumber}`);
    if (h.tin) emit(`TIN: ${h.tin}`);
    emit('');
    emit('Signature: ' + '_'.repeat(Math.max(4, w - 11)));
    emit('');
  }
  emit(separator(w));
}

function text(b: TextBlock, d: ReceiptData, w: number, emit: Emit): void {
  const large = b.size === 'large';
  const lw = large ? Math.max(1, Math.floor(w / 2)) : w;
  for (const para of b.content.split('\n')) {
    const { text: filled, hadFields } = substituteFields(para, d);
    const printable = toPrintable(filled);
    if (!printable.trim()) {
      if (!hadFields) emit('');
      continue;
    }
    for (const l of wrapText(printable, lw)) emit(aligned(l, b.align, lw), b.bold, large);
  }
}

function qr(b: QrBlock, d: ReceiptData, w: number, ops: PrintOp[], emit: Emit): void {
  const value = substituteFields(b.content, d).text.trim();
  if (!value) return;
  ops.push({ kind: 'qr', value });
  const caption = toPrintable(substituteFields(b.caption, d).text);
  if (!caption.trim()) return;
  ops.push({ kind: 'feed', lines: 1 });
  for (const l of wrapText(caption, w)) emit(centered(l, w));
}

/** Template (or the built-in layout when null) + sale → what to print, in order.
 *  Always starts with the fixed POSIBLI line, which no template can change. */
export function renderReceipt(template: ReceiptTemplate | null, data: ReceiptData, opts: RenderOptions): PrintOp[] {
  const tpl = template ?? BUILT_IN_RECEIPT_TEMPLATE;
  const w = opts.charsPerLine;
  const ops: PrintOp[] = [];
  const emit: Emit = (t, bold, large) => {
    const op: PrintOp = { kind: 'text', text: t };
    if (bold) op.bold = true;
    if (large) op.large = true;
    ops.push(op);
  };

  emit(centered(RECEIPT_BRAND, w), true);

  for (const block of tpl.blocks) {
    if (!block.enabled && !isRequiredBlockType(block.type)) continue;
    switch (block.type) {
      case 'store_info': storeInfo(block, data, w, emit); break;
      case 'order_info': orderInfo(block, data, w, emit); break;
      case 'text': text(block, data, w, emit); break;
      case 'separator':
        emit(block.style === 'blank' ? '' : separator(w, block.style === 'double' ? '=' : '-'));
        break;
      case 'qr': qr(block, data, w, ops, emit); break;
      case 'items': items(block, data, w, emit); break;
      case 'totals': totals(data, w, emit); break;
      case 'payments': payments(data, w, emit); break;
      case 'sc_pwd': scPwd(data, w, emit); break;
    }
  }

  if (data.qrCode) ops.push({ kind: 'feed', lines: 1 }, { kind: 'qr', value: data.qrCode }, { kind: 'feed', lines: 1 });
  return ops;
}
