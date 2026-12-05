import { describe, expect, it } from 'vitest';
import { findBackOffice, kioskUrl, localCandidates, normalizeAddress } from '../discover';

describe('normalizeAddress', () => {
  it('adds the default port to a bare host', () => {
    expect(normalizeAddress('192.168.1.10')).toBe('http://192.168.1.10:5080');
    expect(normalizeAddress('  shop-pc ')).toBe('http://shop-pc:5080');
  });
  it('keeps an explicit port and drops any path', () => {
    expect(normalizeAddress('192.168.1.10:5083')).toBe('http://192.168.1.10:5083');
    expect(normalizeAddress('http://192.168.1.10:5081/kiosk/')).toBe('http://192.168.1.10:5081');
  });
  it('refuses empty, https and nonsense', () => {
    expect(normalizeAddress('')).toBeNull();
    expect(normalizeAddress('   ')).toBeNull();
    expect(normalizeAddress('https://example.com')).toBeNull();
    expect(normalizeAddress('http://')).toBeNull();
  });
});

describe('localCandidates', () => {
  it('tries the saved address first, then this PC on every fallback port, without repeats', () => {
    const list = localCandidates('http://192.168.1.10:5080');
    expect(list[0]).toBe('http://192.168.1.10:5080');
    expect(list[1]).toBe('http://127.0.0.1:5080');
    expect(list).toHaveLength(11);
    expect(new Set(list).size).toBe(list.length);
  });
  it('does not repeat a saved loopback address', () => {
    expect(localCandidates('127.0.0.1:5082').filter((b) => b === 'http://127.0.0.1:5082')).toHaveLength(1);
  });
});

describe('findBackOffice', () => {
  it('returns the first candidate that answers', async () => {
    const asked: string[] = [];
    const found = await findBackOffice(['a', 'b', 'c'], async (b) => (asked.push(b), b === 'b'));
    expect(found).toBe('b');
    expect(asked).toEqual(['a', 'b']);
  });
  it('returns null when nothing answers', async () => {
    expect(await findBackOffice(['a'], async () => false)).toBeNull();
  });
  it('builds the cashier page address', () => {
    expect(kioskUrl('http://x:5080')).toBe('http://x:5080/kiosk/');
  });
});
