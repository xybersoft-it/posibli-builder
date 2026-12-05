import fs from 'node:fs';
import path from 'node:path';

let logDir: string | null = null;

/** Where log files go (the Electron userData/logs folder). Until set, logging is console-only. */
export function configureLogger(dir: string): void {
  logDir = dir;
}

export type LogSeverity = 'info' | 'warn' | 'error';

export type LogEventName =
  | 'BRIDGE_STARTED'
  | 'BRIDGE_FAILED'
  | 'PRINT_JOB_QUEUED'
  | 'PRINTER_CONNECTED'
  | 'PRINTER_DISCONNECTED'
  | 'PRINT_STARTED'
  | 'PRINT_SUCCESS'
  | 'PRINT_FAILED'
  | 'RECONNECT_ATTEMPT'
  | 'DUPLICATE_JOB_BLOCKED'
  | 'AUTH_REJECTED'
  | 'ORIGIN_REJECTED'
  | 'REQUEST_ERROR'
  | 'TEST_PRINT_REQUESTED'
  | 'CONNECTING'
  | 'CONNECT_FAILED'
  | 'SETTLING'
  | 'PORT_WRITE_STARTED'
  | 'PORT_WRITE_ACCEPTED'
  | 'PORT_DRAINED'
  | 'SPOOLER_WRITE_STARTED'
  | 'SPOOLER_WRITE_ACCEPTED'
  | 'PRINT_WORKER_STARTING'
  | 'PRINT_WORKER_READY'
  | 'PRINT_WORKER_EXITED'
  | 'PRINT_WORKER_FALLBACK'
  | 'DISCOVERY_FAILED'
  | 'DRAWER_OPEN_REQUESTED'
  | 'DRAWER_OPENED'
  | 'DRAWER_OPEN_FAILED';

export interface LogFields {
  jobId?: string;
  printer?: string;
  error?: string;
  [key: string]: unknown;
}

// Minimal, dependency-free rotating logger: one file per calendar day, named
// printer-YYYY-MM-DD.log, newline-delimited JSON. No external logging library
// needed for a bridge this small, and it keeps the install footprint (and any
// native-module surface) down.
//
// Never log payloads that could carry payment/card data or full customer
// PII (see Phase 19 of the design doc) — only structured event fields.
class Logger {
  private currentDate = '';
  private stream: fs.WriteStream | null = null;

  private ensureStream(): fs.WriteStream {
    const date = new Date().toISOString().slice(0, 10);
    if (!logDir) throw new Error('logger not configured');
    if (date !== this.currentDate || !this.stream) {
      this.stream?.end();
      fs.mkdirSync(logDir, { recursive: true });
      this.currentDate = date;
      const stream = fs.createWriteStream(path.join(logDir, `printer-${date}.log`), { flags: 'a' });
      // A stream error (log folder deleted, disk full) arrives asynchronously,
      // outside write()'s try/catch — unhandled it would crash the bridge.
      // Drop the stream so the next line reopens the file.
      stream.on('error', () => {
        if (this.stream === stream) this.stream = null;
      });
      this.stream = stream;
    }
    return this.stream;
  }

  private write(severity: LogSeverity, event: LogEventName, fields: LogFields = {}): void {
    const line = JSON.stringify({ timestamp: new Date().toISOString(), severity, event, ...fields });
    try {
      this.ensureStream().write(line + '\n');
    } catch {
      // Logging must never crash the bridge.
    }
    if (severity === 'error') console.error(line);
    else if (process.env.NODE_ENV !== 'test') console.log(line);
  }

  info(event: LogEventName, fields?: LogFields): void {
    this.write('info', event, fields);
  }

  warn(event: LogEventName, fields?: LogFields): void {
    this.write('warn', event, fields);
  }

  error(event: LogEventName, fields?: LogFields): void {
    this.write('error', event, fields);
  }
}

export const logger = new Logger();
