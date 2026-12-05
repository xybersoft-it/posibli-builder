import { isPortFree, startOnFirstFreePort } from './ports';
import type { CreateDesktopServer, DesktopServerHandle } from './server-contract';

export interface ServerControllerOptions {
  dataDir: string;
  publicDir?: string;
  create: CreateDesktopServer;
  /** Ports to try, in order. */
  candidates: number[];
  isFree?: (port: number) => Promise<boolean>;
}

/**
 * Owns the one running server: starts it on the first workable port, stops it,
 * and restarts it on the same port (used by Restore). Kept free of Electron so
 * it can be unit-tested.
 */
export class ServerController {
  private handle: DesktopServerHandle | null = null;
  private currentPort: number | null = null;
  private candidates: number[];

  constructor(private readonly opts: ServerControllerOptions) {
    this.candidates = [...opts.candidates];
  }

  get port(): number | null {
    return this.currentPort;
  }

  get running(): boolean {
    return this.handle !== null;
  }

  get runtime(): DesktopServerHandle['runtime'] | null {
    return this.handle?.runtime ?? null;
  }

  /** Starts on the first free candidate port. Throws PortUnavailableError or the server's own startup error. */
  async start(): Promise<number> {
    const { port, value } = await startOnFirstFreePort(
      this.candidates,
      (p) => this.opts.create({ dataDir: this.opts.dataDir, port: p, publicDir: this.opts.publicDir }),
      this.opts.isFree ?? isPortFree,
    );
    this.handle = value;
    this.currentPort = port;
    return port;
  }

  async stop(): Promise<void> {
    const h = this.handle;
    this.handle = null;
    if (h) await h.close();
  }

  /** Stop, then start again, preferring the port it had (other devices have it bookmarked). */
  async restart(): Promise<number> {
    const previous = this.currentPort;
    await this.stop();
    if (previous !== null) this.candidates = [previous, ...this.candidates.filter((p) => p !== previous)];
    return this.start();
  }
}
