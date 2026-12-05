// GENERATED COPY — do not edit. Source: posibli-integration/shared/receipt-render/validate.ts
// Update with: node scripts/sync-receipt-render.mjs <posibli-kiosk path> (in posibli-integration)
import type { Align, BlockType, ReceiptBlock, ReceiptTemplate } from './types';
import { BLOCK_LABELS } from './labels';

export const RECEIPT_LIMITS = {
  maxBlocks: 40,
  maxTextLength: 500,
  maxQrLength: 300,
  maxCaptionLength: 80,
} as const;

export const REQUIRED_BLOCK_TYPES: readonly BlockType[] = ['items', 'totals', 'payments', 'sc_pwd'];

export function isRequiredBlockType(type: BlockType): boolean {
  return REQUIRED_BLOCK_TYPES.includes(type);
}

export interface TemplateIssue { blockId?: string; field?: string; message: string }
export type ValidationResult = { ok: true; value: ReceiptTemplate } | { ok: false; errors: TemplateIssue[] };

const ALIGNS: readonly Align[] = ['left', 'center', 'right'];
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const bool = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const align = (v: unknown): Align => (ALIGNS.includes(v as Align) ? (v as Align) : 'center');

function normalizeBlock(b: unknown, errors: TemplateIssue[]): ReceiptBlock | null {
  if (!isObj(b) || typeof b.id !== 'string' || !b.id || b.id.length > 64) {
    errors.push({ message: 'A section of the receipt could not be read. Please remove it and add it again.' });
    return null;
  }
  const id = b.id;
  const enabled = bool(b.enabled, true);
  switch (b.type) {
    case 'store_info':
      return {
        id, enabled, type: 'store_info', align: align(b.align),
        showName: bool(b.showName, true), showAddress: bool(b.showAddress, true), showPhone: bool(b.showPhone, true),
        showEmail: bool(b.showEmail, false), showTin: bool(b.showTin, false),
      };
    case 'text': {
      const content = str(b.content);
      if (content.length > RECEIPT_LIMITS.maxTextLength) {
        errors.push({ blockId: id, field: 'content', message: `This message is too long — ${RECEIPT_LIMITS.maxTextLength} characters max.` });
      }
      return { id, enabled, type: 'text', content, align: align(b.align), size: b.size === 'large' ? 'large' : 'normal', bold: bool(b.bold, false) };
    }
    case 'separator':
      return { id, enabled, type: 'separator', style: b.style === 'double' ? 'double' : b.style === 'blank' ? 'blank' : 'dashed' };
    case 'order_info':
      return {
        id, enabled, type: 'order_info',
        showReceiptNumber: bool(b.showReceiptNumber, true), showDate: bool(b.showDate, true),
        showCashier: bool(b.showCashier, true), showTerminal: bool(b.showTerminal, true), showCustomer: bool(b.showCustomer, false),
      };
    case 'qr': {
      const content = str(b.content);
      const caption = str(b.caption);
      if (content.length > RECEIPT_LIMITS.maxQrLength) {
        errors.push({ blockId: id, field: 'content', message: `The QR code link is too long — ${RECEIPT_LIMITS.maxQrLength} characters max.` });
      }
      if (caption.length > RECEIPT_LIMITS.maxCaptionLength) {
        errors.push({ blockId: id, field: 'caption', message: `The text under the QR code is too long — ${RECEIPT_LIMITS.maxCaptionLength} characters max.` });
      }
      return { id, enabled, type: 'qr', content, caption };
    }
    case 'items':
      return { id, enabled, type: 'items', showUnitPrice: bool(b.showUnitPrice, true) };
    case 'totals':
      return { id, enabled, type: 'totals' };
    case 'payments':
      return { id, enabled, type: 'payments' };
    case 'sc_pwd':
      return { id, enabled, type: 'sc_pwd' };
    case 'logo':
      // Logos were removed; a section saved before that is dropped quietly so the receipt still works.
      return null;
    default:
      errors.push({ blockId: id, message: 'This kind of section is not supported. Please remove it.' });
      return null;
  }
}

/** Validates and normalizes untrusted input (unknown properties, and any old logo data, are dropped). */
export function validateReceiptTemplate(input: unknown): ValidationResult {
  if (!isObj(input) || !Array.isArray(input.blocks)) {
    return { ok: false, errors: [{ message: 'The receipt layout is missing.' }] };
  }
  const errors: TemplateIssue[] = [];
  if (input.blocks.length > RECEIPT_LIMITS.maxBlocks) {
    errors.push({ message: `A receipt can have at most ${RECEIPT_LIMITS.maxBlocks} sections.` });
  }
  const blocks: ReceiptBlock[] = [];
  const seen = new Set<string>();
  for (const raw of input.blocks.slice(0, RECEIPT_LIMITS.maxBlocks)) {
    const block = normalizeBlock(raw, errors);
    if (!block) continue;
    if (seen.has(block.id)) {
      errors.push({ blockId: block.id, message: 'Two sections are the same. Please remove one.' });
      continue;
    }
    seen.add(block.id);
    blocks.push(block);
  }
  for (const type of REQUIRED_BLOCK_TYPES) {
    const count = blocks.filter((b) => b.type === type).length;
    if (count === 0) errors.push({ message: `The receipt must include "${BLOCK_LABELS[type]}".` });
    if (count > 1) errors.push({ message: `"${BLOCK_LABELS[type]}" can only appear once.` });
  }
  for (const b of blocks) {
    if (isRequiredBlockType(b.type) && !b.enabled) {
      errors.push({ blockId: b.id, message: `"${BLOCK_LABELS[b.type]}" is always printed and can't be turned off.` });
    }
  }
  return errors.length ? { ok: false, errors } : { ok: true, value: { blocks } };
}
