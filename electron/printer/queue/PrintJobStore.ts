import fs from 'node:fs';
import path from 'node:path';
import type { PrintJobRecord } from '../shared/types';
import type { ReceiptPrintJob } from '../shared/schemas';

export interface PrintJobEntry {
  record: PrintJobRecord;
  job: ReceiptPrintJob;
}

const MAX_STORED_JOBS = 500; // bounds print-jobs.json growth; oldest entries fall off

// Persists print job records + the receipt payload that produced them (so a
// manual retry — see PrintQueue.retry — doesn't need the browser to resend
// the job) to a single JSON file. This is also what makes duplicate
// protection (Phase 10) durable across a bridge restart: a `jobId` that
// already printed stays known even after the process is killed and
// relaunched.
export class PrintJobStore {
  private entries = new Map<string, PrintJobEntry>();

  private readonly file: string;

  constructor(private readonly dir: string) {
    fs.mkdirSync(dir, { recursive: true });
    this.file = path.join(dir, 'print-jobs.json');
    this.load();
  }

  private load(): void {
    if (!fs.existsSync(this.file)) return;
    try {
      const raw = fs.readFileSync(this.file, 'utf8');
      const parsed = JSON.parse(raw) as PrintJobEntry[];
      for (const entry of parsed) this.entries.set(entry.record.jobId, entry);
    } catch {
      // Corrupt jobs file — start with an empty queue rather than crashing.
      // Losing print history is recoverable; losing the ability to print isn't.
    }
  }

  private persist(): void {
    const all = [...this.entries.values()].sort((a, b) => b.record.createdAt.localeCompare(a.record.createdAt));
    const trimmed = all.slice(0, MAX_STORED_JOBS);
    this.entries = new Map(trimmed.map((e) => [e.record.jobId, e]));

    const tmp = path.join(this.dir, `.print-jobs.json.${process.pid}.tmp`);
    fs.writeFileSync(tmp, JSON.stringify(trimmed, null, 2), 'utf8');
    fs.renameSync(tmp, this.file);
  }

  get(jobId: string): PrintJobEntry | undefined {
    return this.entries.get(jobId);
  }

  upsert(entry: PrintJobEntry): void {
    this.entries.set(entry.record.jobId, entry);
    this.persist();
  }

  recent(limit = 50): PrintJobRecord[] {
    return [...this.entries.values()]
      .map((e) => e.record)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit);
  }
}
