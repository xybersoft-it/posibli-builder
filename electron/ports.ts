import net from 'node:net';

export const PREFERRED_PORT = 5080;
/** How many consecutive ports (starting at the preferred one) are tried. */
export const PORT_RANGE_SIZE = 10;

export class PortUnavailableError extends Error {
  constructor(readonly tried: number[]) {
    super(`No free port found (tried ${tried.join(', ')})`);
    this.name = 'PortUnavailableError';
  }
}

/**
 * Order in which ports are tried: the port used last time first (other devices
 * have it bookmarked), then the preferred port and the range after it.
 */
export function candidatePorts(opts: { persisted?: number; preferred?: number; count?: number } = {}): number[] {
  const preferred = opts.preferred ?? PREFERRED_PORT;
  const count = opts.count ?? PORT_RANGE_SIZE;
  const list: number[] = [];
  const push = (p: number | undefined) => {
    if (p && Number.isInteger(p) && p >= 1024 && p <= 65535 && !list.includes(p)) list.push(p);
  };
  push(opts.persisted);
  for (let i = 0; i < count; i += 1) push(preferred + i);
  return list;
}

/** True if nothing is listening on the port on any interface. */
export function isPortFree(port: number, host = '0.0.0.0'): Promise<boolean> {
  return new Promise((resolve) => {
    const probe = net.createServer();
    probe.unref();
    probe.once('error', () => resolve(false));
    probe.listen({ port, host, exclusive: true }, () => probe.close(() => resolve(true)));
  });
}

/** First candidate the probe says is free; throws PortUnavailableError if none. */
export async function pickPort(
  candidates: number[],
  isFree: (port: number) => Promise<boolean> = isPortFree,
): Promise<number> {
  for (const port of candidates) {
    if (await isFree(port)) return port;
  }
  throw new PortUnavailableError(candidates);
}

const isAddrInUse = (err: unknown): boolean => (err as { code?: string })?.code === 'EADDRINUSE';

/**
 * Starts something on the first workable candidate port. A port is skipped when
 * the probe says it is taken, or when starting on it fails with EADDRINUSE (it
 * can be grabbed between the probe and the real listen). Any other error is a
 * real failure and is rethrown immediately.
 */
export async function startOnFirstFreePort<T>(
  candidates: number[],
  start: (port: number) => Promise<T>,
  isFree: (port: number) => Promise<boolean> = isPortFree,
): Promise<{ port: number; value: T }> {
  const tried: number[] = [];
  for (const port of candidates) {
    tried.push(port);
    if (!(await isFree(port))) continue;
    try {
      return { port, value: await start(port) };
    } catch (err) {
      if (!isAddrInUse(err)) throw err;
    }
  }
  throw new PortUnavailableError(tried);
}
