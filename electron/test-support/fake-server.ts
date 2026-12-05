// A stand-in for server/index.ts with the same signature, for developing and smoke-testing the
// shell without the real server bundle. It opens a WAL SQLite file (so the native module is exercised),
// serves publicDir if given, and answers /api/health.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { DB_FILE } from '../paths';
import type { CreateDesktopServerOptions, DesktopServerHandle } from '../server-contract';

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };

export async function createDesktopServer({ dataDir, port, publicDir }: CreateDesktopServerOptions): Promise<DesktopServerHandle> {
  fs.mkdirSync(dataDir, { recursive: true });
  const db = new Database(path.join(dataDir, DB_FILE));
  db.pragma('journal_mode = WAL');
  db.exec('CREATE TABLE IF NOT EXISTS boot (id INTEGER PRIMARY KEY, at TEXT NOT NULL)');
  db.prepare('INSERT INTO boot (at) VALUES (?)').run(new Date().toISOString());

  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    if (url.pathname === '/api/health') {
      const boots = (db.prepare('SELECT COUNT(*) AS n FROM boot').get() as { n: number }).n;
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ service: 'fake-desktop-server', status: 'healthy', port, boots, sqlite: (db.prepare('select sqlite_version() as v').get() as { v: string }).v }));
      return;
    }
    if (publicDir) {
      const rel = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
      const file = path.join(publicDir, path.normalize(rel));
      if (file.startsWith(publicDir) && fs.existsSync(file) && fs.statSync(file).isFile()) {
        res.setHeader('content-type', TYPES[path.extname(file)] ?? 'application/octet-stream');
        fs.createReadStream(file).pipe(res);
        return;
      }
    }
    res.statusCode = 404;
    res.end('not found');
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '0.0.0.0', () => resolve());
  });

  return {
    runtime: { dataDir, port, dbFile: path.join(dataDir, DB_FILE), license: null, devices: null },
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections?.();
        server.close(() => {
          db.close();
          resolve();
        });
      }),
  };
}
