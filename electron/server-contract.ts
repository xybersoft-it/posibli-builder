import fs from 'node:fs';
import { createRequire } from 'node:module';

/**
 * The contract with the desktop server bundle (sub-project B). Declared here,
 * not imported, because the shell must not pull the server's code graph into
 * the main-process bundle: the server is a separate file, dist-desktop/server.cjs,
 * loaded at runtime. Keep in step with server/bundle-entry.ts.
 */
export interface DesktopRuntime {
  dataDir: string;
  port: number;
  dbFile?: string;
  license?: unknown;
  devices?: unknown;
}

export interface DesktopServerHandle {
  runtime: DesktopRuntime;
  close(): Promise<void>;
}

export interface CreateDesktopServerOptions {
  dataDir: string;
  port: number;
  /** Built client (index.html + assets). The shell passes <app>/public when it exists. */
  publicDir?: string;
}

export type CreateDesktopServer = (opts: CreateDesktopServerOptions) => Promise<DesktopServerHandle>;

/** Loads `createDesktopServer` from a CommonJS server bundle. Throws a readable error when missing or malformed. */
export function loadCreateDesktopServer(bundleFile: string): CreateDesktopServer {
  if (!fs.existsSync(bundleFile)) {
    throw new Error(`The server bundle is missing: ${bundleFile}`);
  }
  const mod = createRequire(bundleFile)(bundleFile) as {
    createDesktopServer?: CreateDesktopServer;
    default?: { createDesktopServer?: CreateDesktopServer };
  };
  const fn = mod.createDesktopServer ?? mod.default?.createDesktopServer;
  if (typeof fn !== 'function') {
    throw new Error(`${bundleFile} does not export createDesktopServer`);
  }
  return fn;
}
