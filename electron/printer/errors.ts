import type { BridgeErrorCode } from './shared/types';

const STATUS_BY_CODE: Record<BridgeErrorCode, number> = {
  BRIDGE_UNAVAILABLE: 503,
  PRINTER_NOT_CONFIGURED: 409,
  PRINTER_NOT_FOUND: 404,
  PRINTER_NOT_CONNECTED: 409,
  BLUETOOTH_DISABLED: 409,
  BLUETOOTH_PERMISSION_DENIED: 403,
  PRINTER_PERMISSION_DENIED: 403,
  CASH_DRAWER_NOT_ENABLED: 409,
  PRINT_TIMEOUT: 504,
  PRINT_WRITE_FAILED: 502,
  INVALID_PRINT_JOB: 400,
  INVALID_REQUEST: 400,
  DUPLICATE_JOB: 200, // handled inline as a success response, not thrown — see PrintQueue.enqueue
  JOB_NOT_FOUND: 404,
  UNAUTHORIZED: 401,
  FORBIDDEN_ORIGIN: 403,
  INTERNAL_ERROR: 500,
};

// Machine-readable error thrown anywhere in the bridge and turned into
// `{ success: false, code, message }` by server/middleware/errors.ts — see
// design doc Phase 22 "Error Codes". The browser POS is expected to map
// `code` to a friendly message rather than parsing `message` text.
export class BridgeError extends Error {
  readonly code: BridgeErrorCode;
  readonly status: number;

  constructor(code: BridgeErrorCode, message: string) {
    super(message);
    this.name = 'BridgeError';
    this.code = code;
    this.status = STATUS_BY_CODE[code];
  }

  /** Wraps an adapter-thrown error (which carries a loose `.code` string, if
   *  any) into a typed BridgeError, defaulting to PRINT_WRITE_FAILED. */
  static fromUnknown(err: unknown): BridgeError {
    if (err instanceof BridgeError) return err;
    const code = (err as { code?: string })?.code;
    const message = err instanceof Error ? err.message : String(err);
    if (code && code in STATUS_BY_CODE) return new BridgeError(code as BridgeErrorCode, message);
    return new BridgeError('PRINT_WRITE_FAILED', message);
  }
}
