import type { PrinterConfiguration } from '../shared/schemas';

// Ported from posibli-kiosk/hardware/printer-bridge/src/config/defaults.ts.
// The HTTP-era settings (port, approved origins, pairing token) are gone: the
// bridge now lives inside the Electron main process and speaks IPC only.

// The SDXP-210 is a 58 mm portable printer and commonly ships without an
// auto-cutter, so `supportsCut` defaults to false — printing must never fail
// just because a cut command isn't supported (see EscPosBuilder.cut()).
export const DEFAULT_CHARACTERS_PER_LINE = 32;
export const DEFAULT_SUPPORTS_CUT = false;

export const DEFAULT_MAX_RETRY_ATTEMPTS = 3;
export const RETRY_DELAY_MS = 1500;

export interface BridgeSettings {
  printer: PrinterConfiguration | null;
  maxRetryAttempts: number;
}

export function defaultSettings(): BridgeSettings {
  return {
    printer: null,
    maxRetryAttempts: DEFAULT_MAX_RETRY_ATTEMPTS,
  };
}
