import { execFile } from 'node:child_process';

/**
 * First-run Windows Firewall helper. Other devices on the shop network can only
 * reach the host PC if an inbound rule allows the server port. Creating a rule
 * needs administrator rights, so it goes through one UAC prompt (per-user
 * elevation: the app itself keeps running unelevated). Everything here is
 * idempotent and non-fatal: a declined or failed prompt only means other
 * devices cannot connect yet; the cashier window on this PC keeps working.
 */

/** Private and domain networks only: Windows treats unknown Wi-Fi as Public, and a till should not listen there. */
export const FIREWALL_PROFILES = 'private,domain';

export type FirewallResult = 'exists' | 'added' | 'declined' | 'failed' | 'skipped';

export interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}
export type Runner = (command: string, args: string[]) => Promise<RunResult>;

export const defaultRunner: Runner = (command, args) =>
  new Promise((resolve) => {
    execFile(command, args, { windowsHide: true, timeout: 120_000 }, (err, stdout, stderr) => {
      const code = err ? (typeof (err as NodeJS.ErrnoException).code === 'number' ? ((err as NodeJS.ErrnoException).code as unknown as number) : 1) : 0;
      resolve({ code, stdout: String(stdout), stderr: String(stderr) });
    });
  });

/** No spaces, so no quoting is needed when the arguments cross PowerShell. */
export const ruleName = (port: number): string => `Posibli-LAN-${port}`;

export const showRuleArgs = (port: number): string[] => ['advfirewall', 'firewall', 'show', 'rule', `name=${ruleName(port)}`];

export const addRuleArgs = (port: number): string[] => [
  'advfirewall', 'firewall', 'add', 'rule',
  `name=${ruleName(port)}`, 'dir=in', 'action=allow', 'protocol=TCP', `localport=${port}`, `profile=${FIREWALL_PROFILES}`,
];

/** The PowerShell script that runs `netsh ... add rule` elevated (one UAC prompt) and returns its exit code. */
export function elevatedAddScript(port: number): string {
  const list = addRuleArgs(port).map((a) => `'${a}'`).join(',');
  return `try { $p = Start-Process -FilePath netsh -ArgumentList ${list} -Verb RunAs -Wait -PassThru -WindowStyle Hidden; exit $p.ExitCode } catch { exit 1223 }`;
}

export async function firewallRuleExists(port: number, run: Runner = defaultRunner): Promise<boolean> {
  const r = await run('netsh', showRuleArgs(port));
  return r.code === 0 && r.stdout.includes(ruleName(port));
}

/**
 * Makes sure the inbound rule for `port` exists. Safe to call on every start:
 * returns 'exists' without prompting when the rule is already there.
 * Never throws.
 */
export async function ensureFirewallRule(
  port: number,
  opts: { platform?: NodeJS.Platform; run?: Runner } = {},
): Promise<FirewallResult> {
  const platform = opts.platform ?? process.platform;
  const run = opts.run ?? defaultRunner;
  if (platform !== 'win32') return 'skipped';
  try {
    if (await firewallRuleExists(port, run)) return 'exists';
    const r = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', elevatedAddScript(port)]);
    // 1223 = ERROR_CANCELLED: the user closed the UAC prompt.
    if (r.code === 1223) return 'declined';
    if (r.code !== 0) return 'failed';
    return (await firewallRuleExists(port, run)) ? 'added' : 'failed';
  } catch {
    return 'failed';
  }
}
