import os from 'node:os';
import { spawn } from 'node:child_process';

// Raw ESC/POS printing through the OS print queue — for USB receipt printers
// installed with a driver (Windows "POS-58 Printer" on USB001, a CUPS queue
// on macOS/Linux) rather than exposed as a COM port. The bytes are sent with
// the RAW datatype, so the driver passes them through to the printer
// untouched instead of rendering a page.
//
// No native module: Windows goes through winspool.drv via PowerShell, CUPS
// through `lp`. Both ship with the OS.

export interface SpoolerQueue {
  name: string;
  /** Windows port name (USB001, TMUSB001, LPT1:, …) or CUPS device URI (usb://…). */
  port: string;
}

export interface RunResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

export type Runner = (command: string, args: string[], input?: Buffer | string, env?: NodeJS.ProcessEnv) => Promise<RunResult>;

const RUN_TIMEOUT_MS = 20_000;

/** Runs a process, feeding `input` to stdin. Rejects only if it can't start or times out. */
export const runProcess: Runner = (command, args, input, env) =>
  new Promise((resolve, reject) => {
    const child = spawn(command, args, { env: env ? { ...process.env, ...env } : process.env, windowsHide: true });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill();
      reject(Object.assign(new Error(`${command} timed out`), { code: 'PRINT_TIMEOUT' }));
    }, RUN_TIMEOUT_MS);
    child.stdout.on('data', (d) => { stdout += String(d); });
    child.stderr.on('data', (d) => { stderr += String(d); });
    child.on('error', (err) => { clearTimeout(timer); reject(err); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, stdout, stderr }); });
    child.stdin.on('error', () => { /* process exited before reading stdin — reported via close */ });
    child.stdin.end(input ?? '');
  });

function powershell(script: string): string[] {
  // -EncodedCommand takes UTF-16LE base64, which sidesteps every quoting
  // issue; data and printer names never go into the script text itself.
  return ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')];
}

const WINDOWS_LIST_SCRIPT = `
$ErrorActionPreference = 'Stop'
@(Get-Printer | Select-Object Name, PortName) | ConvertTo-Json -Compress
`;

// winspool's OpenPrinter / StartDocPrinter("RAW") / WritePrinter — the
// standard way to send raw bytes to a Windows printer queue. The receipt
// arrives base64-encoded on stdin; the queue name in an env var.
const RAW_PRINTER_TYPE = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class PosRawPrinter {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public class DOCINFO { public string pDocName; public string pOutputFile; public string pDataType; }
  [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern bool OpenPrinter(string name, out IntPtr handle, IntPtr defaults);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool ClosePrinter(IntPtr handle);
  [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern int StartDocPrinter(IntPtr handle, int level, [In] DOCINFO info);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool EndDocPrinter(IntPtr handle);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool StartPagePrinter(IntPtr handle);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool EndPagePrinter(IntPtr handle);
  [DllImport("winspool.drv", SetLastError = true)]
  static extern bool WritePrinter(IntPtr handle, byte[] data, int count, out int written);
  public static void Send(string printer, byte[] data) {
    IntPtr h;
    if (!OpenPrinter(printer, out h, IntPtr.Zero)) throw new Exception("POSERR_OPEN " + Marshal.GetLastWin32Error());
    try {
      var info = new DOCINFO { pDocName = "POS receipt", pDataType = "RAW" };
      if (StartDocPrinter(h, 1, info) == 0) throw new Exception("POSERR_START " + Marshal.GetLastWin32Error());
      try {
        StartPagePrinter(h);
        int written;
        if (!WritePrinter(h, data, data.Length, out written) || written != data.Length)
          throw new Exception("POSERR_WRITE " + Marshal.GetLastWin32Error());
        EndPagePrinter(h);
      } finally { EndDocPrinter(h); }
    } finally { ClosePrinter(h); }
  }
  // Opens and closes the queue without printing: is it installed, and is the spooler up?
  public static void Check(string printer) {
    IntPtr h;
    if (!OpenPrinter(printer, out h, IntPtr.Zero)) throw new Exception("POSERR_OPEN " + Marshal.GetLastWin32Error());
    ClosePrinter(h);
  }
}
"@
`;

// One-shot: a new PowerShell per job. Add-Type runs the C# compiler every time,
// which is ~0.5–1.3 s of the job. Kept as the fallback for RawPrintWorker.
const WINDOWS_PRINT_SCRIPT = `
$ErrorActionPreference = 'Stop'
${RAW_PRINTER_TYPE}
$data = [Convert]::FromBase64String([Console]::In.ReadToEnd().Trim())
[PosRawPrinter]::Send($env:POS_PRINTER_NAME, $data)
`;

// Long-lived: compiles PosRawPrinter once, says READY, then prints one job per
// stdin line (base64) and answers each with one line, OK or ERR <detail>. A
// line of just "?" checks the queue instead of printing (see Check above). It
// exits when stdin closes, so it never outlives the bridge, even after a crash.
const WINDOWS_PRINT_WORKER_SCRIPT = `
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
${RAW_PRINTER_TYPE}
[Console]::Out.WriteLine('READY'); [Console]::Out.Flush()
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($line -eq $null) { break }
  if ($line.Length -eq 0) { continue }
  try {
    if ($line -eq '?') { [PosRawPrinter]::Check($env:POS_PRINTER_NAME) }
    else { [PosRawPrinter]::Send($env:POS_PRINTER_NAME, [Convert]::FromBase64String($line)) }
    [Console]::Out.WriteLine('OK')
  } catch {
    [Console]::Out.WriteLine('ERR ' + ($_.Exception.Message -replace '[\\r\\n]+', ' '))
  }
  [Console]::Out.Flush()
}
`;

/** powershell.exe arguments that start the print worker (see RawPrintWorker). */
export function windowsPrintWorkerArgs(): string[] {
  return powershell(WINDOWS_PRINT_WORKER_SCRIPT);
}

export function spoolerError(message: string, code: string): Error {
  return Object.assign(new Error(message), { code });
}

/** Maps a failed Windows raw print (the POSERR_* text from PosRawPrinter) to a bridge error. */
export function windowsPrintError(queue: string, detail: string): Error {
  // 1801 = ERROR_INVALID_PRINTER_NAME: the queue was removed or renamed.
  if (/POSERR_OPEN 1801/.test(detail)) return spoolerError(`Printer "${queue}" is not installed on this computer`, 'PRINTER_NOT_FOUND');
  if (/POSERR_OPEN 5\b/.test(detail)) return spoolerError(`Access to printer "${queue}" was denied`, 'PRINTER_PERMISSION_DENIED');
  // 1722 = RPC_S_SERVER_UNAVAILABLE: the Print Spooler service isn't running (yet, right after login).
  if (/POSERR_OPEN 1722\b/.test(detail)) return spoolerError('The Windows Print Spooler service is not running', 'PRINTER_NOT_CONNECTED');
  return spoolerError(`Printing to "${queue}" failed: ${detail}`, 'PRINT_WRITE_FAILED');
}

/** Parses `Get-Printer | ConvertTo-Json` (a single object when there's one printer). */
export function parseWindowsPrinters(json: string): SpoolerQueue[] {
  const trimmed = json.trim();
  if (!trimmed) return [];
  const parsed = JSON.parse(trimmed) as unknown;
  const list = (Array.isArray(parsed) ? parsed : [parsed]) as Array<{ Name?: unknown; PortName?: unknown }>;
  return list
    .filter((p) => typeof p?.Name === 'string')
    .map((p) => ({ name: p.Name as string, port: typeof p.PortName === 'string' ? p.PortName : '' }));
}

/** Parses `lpstat -v`: "device for POS58: usb://Printer/POS58?serial=123". */
export function parseLpstatDevices(output: string): SpoolerQueue[] {
  const out: SpoolerQueue[] = [];
  for (const line of output.split(/\r?\n/)) {
    const m = line.match(/^device for (.+?):\s*(\S+)\s*$/);
    if (m) out.push({ name: m[1], port: m[2] });
  }
  return out;
}

export async function listSpoolerQueues(run: Runner = runProcess, platform = os.platform()): Promise<SpoolerQueue[]> {
  if (platform === 'win32') {
    const r = await run('powershell.exe', powershell(WINDOWS_LIST_SCRIPT));
    if (r.code !== 0) throw new Error(`Listing Windows printers failed: ${r.stderr.trim() || `exit ${r.code}`}`);
    return parseWindowsPrinters(r.stdout);
  }
  const r = await run('lpstat', ['-v']);
  // lpstat exits non-zero with "No destinations added." when CUPS has no queues.
  if (r.code !== 0) return [];
  return parseLpstatDevices(r.stdout);
}

/** Sends raw bytes to a print queue. Throws with a bridge error code on failure. */
export async function sendRawToQueue(queue: string, data: Buffer, run: Runner = runProcess, platform = os.platform()): Promise<void> {
  if (platform === 'win32') {
    const r = await run('powershell.exe', powershell(WINDOWS_PRINT_SCRIPT), data.toString('base64'), { POS_PRINTER_NAME: queue });
    if (r.code === 0) return;
    throw windowsPrintError(queue, r.stderr.trim() || `exit ${r.code}`);
  }
  const r = await run('lp', ['-d', queue, '-o', 'raw'], data);
  if (r.code === 0) return;
  const detail = r.stderr.trim() || `exit ${r.code}`;
  if (/does not exist|unknown destination|not found/i.test(detail)) {
    throw spoolerError(`Printer "${queue}" is not installed on this computer`, 'PRINTER_NOT_FOUND');
  }
  throw spoolerError(`Printing to "${queue}" failed: ${detail}`, 'PRINT_WRITE_FAILED');
}
