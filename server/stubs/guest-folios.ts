// Desktop stand-in for posibli-integration's server/guest-folios/guest-folios.ts (bundled in its place by
// build/build-server.mjs). Guest folios are opened by a booking system, which the offline desktop app never has,
// so no folio can exist: a folio tender is refused with a message the cashier can read, and the refund and
// invoice hooks find nothing to do. Only the exports that kept modules import are provided.
import { ArError } from "../../../posibli-integration/server/accounts-receivable/ar-errors";

const UNAVAILABLE = "Guest folios are not available in the desktop app.";

export const GUEST_FOLIO_CLASSIFICATION = "GUEST_FOLIO" as const;

export const FolioErrorCodes = {
  FOLIO_NOT_FOUND: "FOLIO_NOT_FOUND",
  FOLIO_NOT_OPEN: "FOLIO_NOT_OPEN",
  FOLIO_CHARGE_BILLED: "FOLIO_CHARGE_BILLED",
  FOLIO_UNAVAILABLE: "FOLIO_UNAVAILABLE",
} as const;

/** Same normalisation as the real module, so error messages quote the code the way the cashier typed it. */
export function normalizeFolioCode(code: string): string {
  return String(code ?? "").toUpperCase().replace(/[\s-]/g, "");
}

// Checkout and order creation call this before any stock moves; an ArError becomes a clean 4xx for the till.
export async function requireChargeableFolio(_tenantId: string, _code: string): Promise<never> {
  throw new ArError(UNAVAILABLE, 409, FolioErrorCodes.FOLIO_UNAVAILABLE);
}

export async function recordFolioCharge(_input: unknown): Promise<never> {
  throw new ArError(UNAVAILABLE, 409, FolioErrorCodes.FOLIO_UNAVAILABLE);
}

// Refunds: no sale is ever charged to a folio here.
export async function assertFolioChargeRefundable(_tenantId: string, _saleId: string): Promise<null> {
  return null;
}

export async function reduceFolioChargeForRefund(_tenantId: string, _saleId: string, _refundBookedCents: number): Promise<null> {
  return null;
}

// Invoices: billing a folio is refused; voiding an invoice has no folio charges to release.
export async function attachFolioChargesToInvoice(_tx: unknown, _tenantId: string, _folioId: string, _markBilledAs: string | null): Promise<never> {
  throw new ArError(UNAVAILABLE, 409, FolioErrorCodes.FOLIO_UNAVAILABLE);
}

export async function releaseFolioChargesForInvoice(_tx: unknown, _tenantId: string, _invoiceId: string): Promise<void> {}
