import { describe, expect, it } from 'vitest';
import net from 'node:net';
import { PORT_RANGE_SIZE, PREFERRED_PORT, PortUnavailableError, candidatePorts, isPortFree, pickPort, startOnFirstFreePort } from '../ports';
import { ServerController } from '../server-controller';
import { getHostInfo, listLanAddresses } from '../network';
import { FIREWALL_PROFILES, addRuleArgs, elevatedAddScript, ensureFirewallRule, ruleName, type Runner } from '../firewall';
import { SettingsFile } from '../settings';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

describe('port fallback', () => {
  it('tries the persisted port first, then the preferred range, without duplicates', () => {
    expect(candidatePorts({ persisted: 5083 })).toEqual([5083, 5080, 5081, 5082, 5084, 5085, 5086, 5087, 5088, 5089]);
    expect(candidatePorts({ persisted: PREFERRED_PORT })).toHaveLength(PORT_RANGE_SIZE);
    expect(candidatePorts({})[0]).toBe(PREFERRED_PORT);
  });

  it('ignores a persisted port that is not usable', () => {
    expect(candidatePorts({ persisted: 80 })[0]).toBe(PREFERRED_PORT);
    expect(candidatePorts({ persisted: 99999 })[0]).toBe(PREFERRED_PORT);
    expect(candidatePorts({ persisted: Number.NaN })[0]).toBe(PREFERRED_PORT);
  });

  it('pickPort returns the first free candidate and throws a clear error when none is', async () => {
    expect(await pickPort([1, 2, 3], async (p) => p === 2)).toBe(2);
    const err = await pickPort([5, 6], async () => false).catch((e) => e);
    expect(err).toBeInstanceOf(PortUnavailableError);
    expect(err.tried).toEqual([5, 6]);
  });

  it('isPortFree sees a real listener', async () => {
    const blocker = net.createServer();
    await new Promise<void>((r) => blocker.listen(0, '0.0.0.0', () => r()));
    const port = (blocker.address() as net.AddressInfo).port;
    try {
      expect(await isPortFree(port)).toBe(false);
    } finally {
      await new Promise((r) => blocker.close(r));
    }
    expect(await isPortFree(port)).toBe(true);
  });

  it('startOnFirstFreePort skips taken ports and ports lost to a race, but not real failures', async () => {
    const started: number[] = [];
    const r = await startOnFirstFreePort(
      [10, 11, 12],
      async (p) => {
        started.push(p);
        if (p === 11) throw Object.assign(new Error('in use'), { code: 'EADDRINUSE' });
        return `server@${p}`;
      },
      async (p) => p !== 10,
    );
    expect(r).toEqual({ port: 12, value: 'server@12' });
    expect(started).toEqual([11, 12]);

    await expect(
      startOnFirstFreePort([1, 2], async () => { throw new Error('database is corrupt'); }, async () => true),
    ).rejects.toThrow('database is corrupt');
    await expect(startOnFirstFreePort([1], async () => { throw Object.assign(new Error('x'), { code: 'EADDRINUSE' }); }, async () => true)).rejects.toBeInstanceOf(PortUnavailableError);
  });
});

describe('ServerController', () => {
  const make = (taken: Set<number>) => {
    const log: string[] = [];
    const ctl = new ServerController({
      dataDir: 'd',
      candidates: [5080, 5081, 5082],
      isFree: async (p) => !taken.has(p),
      create: async ({ port }) => {
        log.push(`start ${port}`);
        return { runtime: { dataDir: 'd', port }, close: async () => void log.push(`close ${port}`) };
      },
    });
    return { ctl, log };
  };

  it('falls back to the next port when the preferred one is taken', async () => {
    const { ctl } = make(new Set([5080]));
    expect(await ctl.start()).toBe(5081);
    expect(ctl.port).toBe(5081);
    expect(ctl.running).toBe(true);
  });

  it('restart closes then starts again on the same port', async () => {
    const { ctl, log } = make(new Set());
    await ctl.start();
    await ctl.restart();
    expect(log).toEqual(['start 5080', 'close 5080', 'start 5080']);
  });

  it('stop is idempotent', async () => {
    const { ctl, log } = make(new Set());
    await ctl.start();
    await ctl.stop();
    await ctl.stop();
    expect(log.filter((l) => l.startsWith('close'))).toHaveLength(1);
    expect(ctl.running).toBe(false);
  });
});

describe('settings file', () => {
  it('persists the chosen port and survives a corrupt file', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'posibli-settings-'));
    try {
      new SettingsFile(dir).update({ port: 5083 });
      expect(new SettingsFile(dir).get().port).toBe(5083);
      fs.writeFileSync(path.join(dir, 'shell-settings.json'), '{not json');
      expect(new SettingsFile(dir).get()).toEqual({});
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('LAN addresses', () => {
  const v4 = (address: string, internal = false) => ({ address, family: 'IPv4' as const, internal, netmask: '', mac: '', cidr: null });
  const v6 = { address: 'fe80::1', family: 'IPv6' as const, internal: false, netmask: '', mac: '', cidr: null, scopeid: 0 };

  it('lists only external IPv4 addresses as http URLs with the port', () => {
    const list = listLanAddresses(5080, {
      Loopback: [v4('127.0.0.1', true)],
      'Wi-Fi': [v4('192.168.1.20'), v6],
      Autoconfig: [v4('169.254.10.2')],
    });
    expect(list.map((a) => a.url)).toEqual(['http://192.168.1.20:5080']);
    expect(list[0].interfaceName).toBe('Wi-Fi');
  });

  it('puts real adapters and private ranges before virtual ones', () => {
    const list = listLanAddresses(5080, {
      'vEthernet (WSL)': [v4('172.20.0.1')],
      'VirtualBox Host-Only': [v4('192.168.56.1')],
      Ethernet: [v4('10.0.0.5')],
      Public: [v4('203.0.113.9')],
    });
    expect(list[0].address).toBe('10.0.0.5');
    expect(list[1].address).toBe('203.0.113.9');
    expect(list.slice(2).every((a) => a.likelyVirtual)).toBe(true);
  });

  it('returns no addresses and no QR when offline', async () => {
    const info = await getHostInfo(5080, { Loopback: [v4('127.0.0.1', true)] });
    expect(info.addresses).toEqual([]);
    expect(info.primaryUrl).toBeNull();
    expect(info.qrDataUrl).toBeNull();
    expect(info.localUrl).toBe('http://127.0.0.1:5080');
  });

  it('encodes the primary address in a PNG QR code', async () => {
    const info = await getHostInfo(5080, { 'Wi-Fi': [v4('192.168.1.20')] });
    expect(info.primaryUrl).toBe('http://192.168.1.20:5080');
    expect(info.qrDataUrl).toMatch(/^data:image\/png;base64,/);
  });
});

describe('firewall helper', () => {
  const ok = (stdout = ''): ReturnType<Runner> => Promise.resolve({ code: 0, stdout, stderr: '' });
  const code = (c: number): ReturnType<Runner> => Promise.resolve({ code: c, stdout: '', stderr: '' });

  it('builds a spaceless rule on the private and domain profiles for the port', () => {
    expect(ruleName(5081)).toBe('Posibli-LAN-5081');
    const args = addRuleArgs(5081);
    expect(args).toContain('localport=5081');
    expect(args).toContain(`profile=${FIREWALL_PROFILES}`);
    expect(args.every((a) => !a.includes(' '))).toBe(true);
    expect(elevatedAddScript(5081)).toContain('-Verb RunAs');
  });

  it('is idempotent: an existing rule is not re-added and no prompt is shown', async () => {
    const calls: string[] = [];
    const run: Runner = (cmd) => {
      calls.push(cmd);
      return ok(`Rule Name: ${ruleName(5080)}`);
    };
    expect(await ensureFirewallRule(5080, { platform: 'win32', run })).toBe('exists');
    expect(calls).toEqual(['netsh']);
  });

  it('adds the rule through one elevated call and confirms it', async () => {
    let added = false;
    const run: Runner = (cmd) => {
      if (cmd === 'netsh') return added ? ok(`Rule Name: ${ruleName(5080)}`) : code(1);
      added = true;
      return code(0);
    };
    expect(await ensureFirewallRule(5080, { platform: 'win32', run })).toBe('added');
  });

  it('reports declined when the UAC prompt is cancelled, and failed otherwise, never throwing', async () => {
    const declined: Runner = (cmd) => (cmd === 'netsh' ? code(1) : code(1223));
    expect(await ensureFirewallRule(5080, { platform: 'win32', run: declined })).toBe('declined');
    const failed: Runner = (cmd) => (cmd === 'netsh' ? code(1) : code(5));
    expect(await ensureFirewallRule(5080, { platform: 'win32', run: failed })).toBe('failed');
    const noEffect: Runner = (cmd) => (cmd === 'netsh' ? code(1) : code(0));
    expect(await ensureFirewallRule(5080, { platform: 'win32', run: noEffect })).toBe('failed');
    const boom: Runner = () => Promise.reject(new Error('spawn failed'));
    expect(await ensureFirewallRule(5080, { platform: 'win32', run: boom })).toBe('failed');
  });

  it('does nothing off Windows', async () => {
    const run: Runner = () => { throw new Error('should not run'); };
    expect(await ensureFirewallRule(5080, { platform: 'linux', run })).toBe('skipped');
  });
});
