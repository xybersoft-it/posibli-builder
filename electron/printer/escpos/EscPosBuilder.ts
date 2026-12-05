import * as cmd from './commands';

export interface EscPosBuilderOptions {
  /** Whether the target printer supports the cut command. Defaults false —
   *  the SDXP-210 (portable, 58 mm) commonly ships without an auto-cutter. */
  supportsCut?: boolean;
}

// Fluent ESC/POS byte-stream builder. Knows nothing about how the bytes
// reach the printer (see PrinterAdapter) — callers get a single Buffer via
// build() and hand it to `printer.write(buffer)`.
export class EscPosBuilder {
  private chunks: Buffer[] = [];
  private readonly supportsCut: boolean;

  constructor(options: EscPosBuilderOptions = {}) {
    this.supportsCut = options.supportsCut ?? false;
  }

  initialize(): this {
    this.chunks.push(cmd.INIT);
    return this;
  }

  alignLeft(): this {
    this.chunks.push(cmd.ALIGN.left);
    return this;
  }

  alignCenter(): this {
    this.chunks.push(cmd.ALIGN.center);
    return this;
  }

  alignRight(): this {
    this.chunks.push(cmd.ALIGN.right);
    return this;
  }

  bold(on: boolean): this {
    this.chunks.push(cmd.bold(on));
    return this;
  }

  doubleSize(on: boolean): this {
    this.chunks.push(cmd.doubleSize(on));
    return this;
  }

  text(value: string): this {
    this.chunks.push(cmd.text(value));
    return this;
  }

  line(value = ''): this {
    this.chunks.push(cmd.text(value), cmd.FEED_LINE);
    return this;
  }

  feed(lines = 1): this {
    this.chunks.push(cmd.feed(lines));
    return this;
  }

  qrCode(value: string): this {
    if (!value) return this;
    this.chunks.push(cmd.qrCode(value));
    return this;
  }


  /** Pulses the cash drawer connected to the printer's drawer port. */
  openDrawer(pin: cmd.DrawerPin = 2): this {
    this.chunks.push(cmd.drawerKick(pin));
    return this;
  }

  // Never fails a job over an unsupported cutter — if the configured printer
  // doesn't support cutting, this is a deliberate, silent no-op (see design
  // doc "never fail an entire print job just because the cutter command is
  // unsupported").
  cut(): this {
    if (this.supportsCut) this.chunks.push(cmd.CUT_PARTIAL);
    return this;
  }

  build(): Buffer {
    return Buffer.concat(this.chunks);
  }
}
