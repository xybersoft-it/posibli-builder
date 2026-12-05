// Finding the back office (the Posibli server) from a cashier PC. Pure helpers plus an injectable probe, so the
// logic is testable without a network.
import { PORT_RANGE_SIZE, PREFERRED_PORT } from '../electron/ports';

export type Probe = (base: string) => Promise<boolean>;

/**
 * Turns what a person typed ("192.168.1.10", "192.168.1.10:5081", "http://shop-pc:5080/") into a base address
 * with no path. A bare host gets the default port. Returns null when it cannot be an address.
 */
export function normalizeAddress(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `http://${raw}`;
  try {
    const u = new URL(withScheme);
    if (!u.hostname || /[\s]/.test(u.hostname)) return null;
    if (u.protocol !== 'http:') return null; // the back office serves plain http on the shop network
    return `http://${u.hostname}:${u.port || PREFERRED_PORT}`; // u.hostname keeps the [brackets] of an IPv6 address
  } catch {
    return null;
  }
}

/** Addresses to try on this PC: the one used last time, then every port the back office may fall back to. */
export function localCandidates(saved?: string): string[] {
  const list: string[] = [];
  const push = (b?: string | null) => {
    if (b && !list.includes(b)) list.push(b);
  };
  push(saved ? normalizeAddress(saved) : null);
  for (let i = 0; i < PORT_RANGE_SIZE; i += 1) push(`http://127.0.0.1:${PREFERRED_PORT + i}`);
  return list;
}

/** First candidate that answers as a Posibli back office, or null. */
export async function findBackOffice(candidates: string[], probe: Probe): Promise<string | null> {
  for (const base of candidates) {
    if (await probe(base)) return base;
  }
  return null;
}

/** True when `base` answers /api/health as the Posibli desktop server (healthy or not yet licensed). */
export const httpProbe: Probe = async (base) => {
  try {
    const res = await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(1500) });
    const body = (await res.json().catch(() => null)) as { service?: string } | null;
    return body?.service === 'desktop';
  } catch {
    return false;
  }
};

export const kioskUrl = (base: string): string => `${base}/kiosk/`;
