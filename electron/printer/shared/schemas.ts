import { z } from 'zod';

// All monetary values are integer cents, matching the kiosk's `Order` model
// (posibli-kiosk/client/src/api.ts) — never floats, never major-unit currency.

export const receiptItemSchema = z.object({
  name: z.string().min(1).max(200),
  quantity: z.number().finite().positive(),
  unitPrice: z.number().finite(),
  total: z.number().finite(),
  // Weighed item (e.g. meat sold per kg) — quantity is the weight in this
  // unit, printed as "1.235 kg x 480.00/kg". Absent for whole-unit items.
  unit: z.string().min(1).max(12).optional(),
});

export const receiptPayloadSchema = z.object({
  receiptNumber: z.string().min(1).max(80),
  date: z.string().min(1),
  cashier: z.string().max(120).optional(),
  // The kiosk terminal's Receipt Label (e.g. "Register 1").
  terminal: z.string().max(100).optional(),
  store: z.object({
    name: z.string().min(1).max(120),
    address: z.string().max(200).optional(),
    phone: z.string().max(60).optional(),
    email: z.string().max(120).optional(),
    tin: z.string().max(40).optional(),
  }),
  items: z.array(receiptItemSchema).min(1).max(200),
  subtotal: z.number().finite(),
  discounts: z.number().finite().optional(),
  // Vouchers & Promotions (posibli-integration docs/PROMOTIONS.md) — one line
  // per applied offer, plus total savings. Optional/additive.
  discountLines: z.array(z.object({ label: z.string().min(1).max(120), amount: z.number().finite() })).max(20).optional(),
  savings: z.number().finite().optional(),
  tax: z.number().finite().optional(),
  // A dine-in sale's service charge and its label (e.g. "SERVICE CHARGE 10%"). Optional/additive.
  serviceCharge: z.number().finite().optional(),
  serviceChargeLabel: z.string().min(1).max(40).optional(),
  // Senior Citizen / PWD sale (posibli-integration shared/sc-pwd.ts): the VAT-exempt share and the holders, printed with
  // a signature line. Optional/additive — the discount itself arrives as a discountLines entry.
  vatExemptSales: z.number().finite().optional(),
  scPwd: z.object({
    holders: z.array(z.object({
      kind: z.string().min(1).max(30), name: z.string().min(1).max(120), idNumber: z.string().min(1).max(60), tin: z.string().max(30).optional(),
    })).min(1).max(20),
  }).optional(),
  total: z.number().finite(),
  payment: z.object({
    method: z.string().min(1).max(40),
    amountTendered: z.number().finite().optional(),
    change: z.number().finite().optional(),
  }),
  // One line per tender, with a GCash/Maya reference number (posibli-kiosk
  // hardwareBridge.ts). Optional/additive — absent, `payment` above prints.
  payments: z.array(z.object({
    method: z.string().min(1).max(40),
    amount: z.number().finite(),
    amountTendered: z.number().finite().optional(),
    change: z.number().finite().optional(),
    reference: z.string().max(60).optional(),
    sender: z.string().max(60).optional(),
  })).max(10).optional(),
  footer: z.string().max(400).optional(),
  qrCode: z.string().max(2000).optional(),
  // Settings → Receipts layout (posibli-integration docs/RECEIPT_TEMPLATES.md).
  // Checked again by validateReceiptTemplate at print time; invalid → today's receipt.
  template: z.object({
    blocks: z.array(z.record(z.unknown())).max(40),
  }).optional(),
  // The customer picked at checkout, for the "Receipt details" section.
  customerName: z.string().max(120).optional(),
});

export const receiptPrintJobSchema = z.object({
  jobId: z.string().min(1).max(200).regex(/^[a-zA-Z0-9:_-]+$/, 'jobId may only contain letters, numbers, ":", "_", "-"'),
  type: z.literal('SALE_RECEIPT'),
  printerId: z.string().max(200).optional(),
  receipt: receiptPayloadSchema,
  options: z
    .object({
      copies: z.number().int().min(1).max(5).optional(),
      cutPaper: z.boolean().optional(),
      // Kick the cash drawer before printing (a cash sale). Ignored unless the
      // configured printer has `cashDrawer` on — the receipt still prints.
      openDrawer: z.boolean().optional(),
    })
    .optional(),
});

export type ReceiptPrintJob = z.infer<typeof receiptPrintJobSchema>;
export type ReceiptPayload = z.infer<typeof receiptPayloadSchema>;
export type ReceiptItem = z.infer<typeof receiptItemSchema>;

// How the bridge reaches the printer:
// - bluetooth + serial — a paired Bluetooth SPP printer, exposed by the OS as
//   a serial/COM port (the original SDXP-210 setup).
// - usb + serial — a USB printer that shows up as a virtual COM port
//   (CH340 / Prolific / CDC-ACM adapters built into many thermal printers).
// - usb + spooler — a USB printer installed with an OS driver (e.g. "POS-58"
//   in Windows Printers, or a CUPS queue on macOS); raw ESC/POS bytes go
//   through the OS print queue. `address` is then the queue name.
export const printerTypeSchema = z.enum(['bluetooth', 'usb']);
export const printerConnectionSchema = z.enum(['serial', 'spooler']);
export type PrinterType = z.infer<typeof printerTypeSchema>;
export type PrinterConnection = z.infer<typeof printerConnectionSchema>;

export const drawerPinSchema = z.union([z.literal(2), z.literal(5)]);

export const printerConfigurationSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(120),
  type: printerTypeSchema,
  // Absent on configs saved before USB support — those are all serial.
  connection: printerConnectionSchema.optional(),
  address: z.string().min(1),
  paperWidthMm: z.literal(58),
  charactersPerLine: z.number().int().min(24).max(64),
  enabled: z.boolean(),
  autoConnect: z.boolean(),
  supportsCut: z.boolean(),
  // A cash drawer is plugged into this printer's RJ11 drawer port. Absent on
  // configs saved before drawer support — treated as off.
  cashDrawer: z.boolean().optional(),
  /** Which drawer-port pin fires the drawer (2 for nearly every drawer). */
  drawerPin: drawerPinSchema.optional(),
});

export type PrinterConfiguration = z.infer<typeof printerConfigurationSchema>;

/** The connection a saved printer uses — configs from before USB support have none and are serial. */
export function connectionOf(printer: Pick<PrinterConfiguration, 'connection'>): PrinterConnection {
  return printer.connection ?? 'serial';
}

export const connectPrinterRequestSchema = z
  .object({
    id: z.string().min(1).optional(),
    name: z.string().min(1).max(120),
    // Defaults keep older kiosk/settings clients (which only knew Bluetooth) working.
    type: printerTypeSchema.default('bluetooth'),
    connection: printerConnectionSchema.default('serial'),
    address: z.string().min(1),
    paperWidthMm: z.literal(58).default(58),
    charactersPerLine: z.number().int().min(24).max(64).default(32),
    autoConnect: z.boolean().default(true),
    supportsCut: z.boolean().default(false),
    cashDrawer: z.boolean().default(false),
    drawerPin: drawerPinSchema.default(2),
  })
  .refine((p) => !(p.type === 'bluetooth' && p.connection === 'spooler'), {
    message: 'Bluetooth printers connect over their serial port, not the OS print queue',
    path: ['connection'],
  });

export type ConnectPrinterRequest = z.infer<typeof connectPrinterRequestSchema>;

/** The configuration saved for a connect request. */
export function printerConfigFromRequest(input: ConnectPrinterRequest, id: string): PrinterConfiguration {
  return {
    id,
    name: input.name,
    type: input.type,
    connection: input.connection,
    address: input.address,
    paperWidthMm: 58,
    charactersPerLine: input.charactersPerLine,
    enabled: true,
    autoConnect: input.autoConnect,
    supportsCut: input.supportsCut,
    cashDrawer: input.cashDrawer,
    drawerPin: input.drawerPin,
  };
}

export const settingsUpdateSchema = z.object({
  printer: printerConfigurationSchema.partial().extend({ id: z.string() }).optional(),
  startOnLogin: z.boolean().optional(),
  maxRetryAttempts: z.number().int().min(1).max(10).optional(),
});

export type SettingsUpdate = z.infer<typeof settingsUpdateSchema>;
