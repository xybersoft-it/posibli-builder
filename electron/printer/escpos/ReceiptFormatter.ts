import { EscPosBuilder } from './EscPosBuilder';
import type { ReceiptPrintJob } from '../shared/schemas';
import { RECEIPT_BRAND, renderReceipt, validateReceiptTemplate, type PrintOp, type ReceiptData } from '../receipt-render';

export interface ReceiptFormatterOptions {
  charactersPerLine: number;
  supportsCut: boolean;
  cutPaper: boolean;
}

/** Print operations when the job carries a valid Settings → Receipts layout; null → the legacy layout below. */
function templateOps(job: ReceiptPrintJob, options: ReceiptFormatterOptions): PrintOp[] | null {
  if (!job.receipt.template) return null;
  const res = validateReceiptTemplate(job.receipt.template);
  if (!res.ok) return null;
  return renderReceipt(res.value, job.receipt as unknown as ReceiptData, { charsPerLine: options.charactersPerLine });
}

function formatMoney(value: number): string {
  const sign = value < 0 ? '-' : '';
  return sign + Math.abs(value).toFixed(2);
}

/** Word-wraps to `width`, hard-breaking any single word longer than `width`
 *  (e.g. a SKU with no spaces) so a line can never overflow 58 mm paper. */
function wrapText(value: string, width: number): string[] {
  const words = value.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
      continue;
    }
    if ((current + ' ' + word).length <= width) {
      current += ' ' + word;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.flatMap((line) => (line.length <= width ? [line] : hardBreak(line, width)));
}

function hardBreak(value: string, width: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < value.length; i += width) out.push(value.slice(i, i + width));
  return out;
}

/** Right-aligns `right` at the line end; truncates `left` (never `right`, so
 *  a money value can never be pushed off the paper) if the two don't fit. */
function columns(left: string, right: string, width: number): string {
  if (right.length >= width) return right.slice(0, width);
  const maxLeft = width - right.length - 1;
  const leftFit = left.length > maxLeft ? left.slice(0, Math.max(0, maxLeft - 1)) + '…' : left;
  const padding = Math.max(1, width - leftFit.length - right.length);
  return leftFit + ' '.repeat(padding) + right;
}

function centered(value: string, width: number): string {
  if (value.length >= width) return value.slice(0, width);
  const padding = width - value.length;
  return ' '.repeat(Math.floor(padding / 2)) + value;
}

function separator(width: number): string {
  return '-'.repeat(width);
}

/** Builds the receipt as an ordered list of logical lines — shared by both
 *  the ESC/POS byte builder and any plain-text preview/debug rendering, so
 *  the two can never drift apart. */
function buildLines(job: ReceiptPrintJob, width: number): Array<{ text: string; bold?: boolean }> {
  const { receipt } = job;
  const lines: Array<{ text: string; bold?: boolean }> = [];

  // Fixed brand line, first on every receipt (shared receipt-render RECEIPT_BRAND).
  lines.push({ text: centered(RECEIPT_BRAND, width), bold: true });
  if (receipt.store.name.trim().toUpperCase() !== RECEIPT_BRAND) {
    lines.push({ text: centered(receipt.store.name.toUpperCase(), width), bold: true });
  }
  if (receipt.store.address) lines.push({ text: centered(receipt.store.address, width) });
  if (receipt.store.phone) lines.push({ text: centered(receipt.store.phone, width) });
  lines.push({ text: separator(width) });
  lines.push({ text: `Receipt: ${receipt.receiptNumber}` });
  lines.push({ text: formatDate(receipt.date) });
  if (receipt.terminal) lines.push({ text: `Terminal: ${receipt.terminal}` });
  if (receipt.cashier) lines.push({ text: `Cashier: ${receipt.cashier}` });
  lines.push({ text: '' });

  for (const item of receipt.items) {
    const nameLines = wrapText(item.name, width);
    for (const nameLine of nameLines) lines.push({ text: nameLine });
    const qtyPrice = item.unit
      ? `${trimQty(item.quantity)} ${item.unit} x ${formatMoney(item.unitPrice)}/${item.unit}`
      : `${trimQty(item.quantity)} x ${formatMoney(item.unitPrice)}`;
    lines.push({ text: columns(qtyPrice, formatMoney(item.total), width) });
    lines.push({ text: '' });
  }

  lines.push({ text: separator(width) });
  lines.push({ text: columns('SUBTOTAL', formatMoney(receipt.subtotal), width) });
  if (receipt.discounts) lines.push({ text: columns('DISCOUNT', '-' + formatMoney(Math.abs(receipt.discounts)), width) });
  for (const d of receipt.discountLines ?? []) {
    // Vouchers & Promotions — each offer under the DISCOUNT total.
    const amount = '-' + formatMoney(Math.abs(d.amount));
    const label = wrapText(`  ${d.label}`, Math.max(8, width - amount.length - 1));
    label.forEach((text, i) => lines.push({ text: i === label.length - 1 ? columns(text, amount, width) : text }));
  }
  if (receipt.tax) lines.push({ text: columns('TAX', formatMoney(receipt.tax), width) });
  // Senior Citizen / PWD sale: the share sold VAT-exempt. Optional/additive.
  if (receipt.vatExemptSales) lines.push({ text: columns('VAT-EXEMPT SALES', formatMoney(receipt.vatExemptSales), width) });
  // A dine-in sale's service charge (untaxed), e.g. "SERVICE CHARGE 10%". Optional/additive.
  if (receipt.serviceCharge) {
    lines.push({ text: columns(receipt.serviceChargeLabel || 'SERVICE CHARGE', formatMoney(receipt.serviceCharge), width) });
  }
  lines.push({ text: columns('TOTAL', formatMoney(receipt.total), width), bold: true });
  lines.push({ text: '' });

  if (receipt.payments?.length) {
    // One line per tender; an e-wallet line carries its reference number.
    for (const p of receipt.payments) {
      lines.push({ text: columns(p.method.toUpperCase(), formatMoney(p.amountTendered ?? p.amount), width) });
      if (p.amountTendered != null) lines.push({ text: columns('CHANGE', formatMoney(p.change ?? 0), width) });
      if (p.reference) wrapText(`  Ref ${p.reference}`, width).forEach((text) => lines.push({ text }));
      if (p.sender) wrapText(`  ${p.sender}`, width).forEach((text) => lines.push({ text }));
    }
  } else {
    lines.push({ text: columns(receipt.payment.method.toUpperCase(), formatMoney(receipt.payment.amountTendered ?? receipt.total), width) });
    if (receipt.payment.amountTendered != null) {
      lines.push({ text: columns('CHANGE', formatMoney(receipt.payment.change ?? 0), width) });
    }
  }
  lines.push({ text: separator(width) });
  if (receipt.savings) {
    lines.push({ text: centered(`YOU SAVED ${formatMoney(Math.abs(receipt.savings))}`, width), bold: true });
  }
  // Senior Citizen / PWD: who the discount was for, and a line for their signature (BIR requirement).
  if (receipt.scPwd?.holders?.length) {
    lines.push({ text: 'SENIOR CITIZEN / PWD DISCOUNT', bold: true });
    for (const h of receipt.scPwd.holders) {
      wrapText(`${h.kind}: ${h.name}`, width).forEach((text) => lines.push({ text }));
      lines.push({ text: `ID No: ${h.idNumber}` });
      if (h.tin) lines.push({ text: `TIN: ${h.tin}` });
      lines.push({ text: '' });
      lines.push({ text: 'Signature: ' + '_'.repeat(Math.max(4, width - 11)) });
      lines.push({ text: '' });
    }
    lines.push({ text: separator(width) });
  }

  if (receipt.footer) {
    lines.push({ text: '' });
    lines.push({ text: centered(receipt.footer, width) });
  }

  return lines;
}

// Up to 3 decimals (a weighed item's grams), no trailing zeros: 1.235, 0.5, 2.
function trimQty(qty: number): string {
  return String(Math.round(qty * 1000) / 1000);
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-PH', {
    month: '2-digit', day: '2-digit', year: 'numeric',
    hour: 'numeric', minute: '2-digit', hour12: true,
  });
}

export class ReceiptFormatter {
  /** Plain-text rendering — used by tests and by the settings-window print
   *  preview. Must stay byte-for-byte in sync with buildEscPos()'s text. */
  static renderPlainText(job: ReceiptPrintJob, options: ReceiptFormatterOptions): string {
    const ops = templateOps(job, options);
    if (!ops) return buildLines(job, options.charactersPerLine).map((l) => l.text).join('\n');
    return ops
      .filter((o): o is Extract<PrintOp, { kind: 'text' }> => o.kind === 'text')
      .map((o) => o.text)
      .join('\n');
  }

  static buildEscPos(job: ReceiptPrintJob, options: ReceiptFormatterOptions): Buffer {
    const builder = new EscPosBuilder({ supportsCut: options.supportsCut });
    builder.initialize().alignLeft();
    const ops = templateOps(job, options);

    if (ops) {
      // The template path already includes the payload's legacy qrCode (renderReceipt appends it).
      for (const op of ops) {
        if (op.kind === 'text') {
          if (op.bold) builder.bold(true);
          if (op.large) builder.doubleSize(true);
          builder.line(op.text);
          if (op.large) builder.doubleSize(false);
          if (op.bold) builder.bold(false);
        } else if (op.kind === 'qr') {
          builder.alignCenter().qrCode(op.value).alignLeft();
        } else {
          builder.feed(op.lines);
        }
      }
    } else {
      for (const line of buildLines(job, options.charactersPerLine)) {
        if (line.bold) builder.bold(true);
        builder.line(line.text);
        if (line.bold) builder.bold(false);
      }
      if (job.receipt.qrCode) {
        builder.feed(1).alignCenter().qrCode(job.receipt.qrCode).feed(1).alignLeft();
      }
    }

    builder.feed(3);
    if (options.cutPaper) builder.cut();
    return builder.build();
  }
}
