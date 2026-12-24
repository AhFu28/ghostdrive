import { describe, expect, it } from 'vitest';
import { MarketReadCache } from '../replacement.js';

// Covers the cache helper the keeper's listings/reputation reads go through;
// it does not drive a full placement pass.
describe('MarketReadCache', () => {
  it('shares one read across concurrent and sequential callers within the TTL', async () => {
    let now = 1_000;
    const cache = new MarketReadCache<string[]>(60_000, () => now);
    let reads = 0;
    const load = async (): Promise<string[]> => {
      reads += 1;
      await new Promise((resolve) => setTimeout(resolve, 5));
      return ['listing-' + reads];
    };
    const [a, b, c] = await Promise.all([cache.get(load), cache.get(load), cache.get(load)]);
    expect(reads).toBe(1);
    expect(a).toEqual(['listing-1']);
    expect(b).toBe(a);
    expect(c).toBe(a);
    now += 59_999;
    expect(await cache.get(load)).toBe(a);
    expect(reads).toBe(1);
  });

  it('reads again once the TTL has passed', async () => {
    let now = 1_000;
    const cache = new MarketReadCache<number>(60_000, () => now);
    let reads = 0;
    const load = async (): Promise<number> => ++reads;
    expect(await cache.get(load)).toBe(1);
    now += 60_000;
    expect(await cache.get(load)).toBe(2);
    expect(reads).toBe(2);
  });

  it('does not cache a failed read', async () => {
    const cache = new MarketReadCache<string>(60_000, () => 1_000);
    let reads = 0;
    const load = async (): Promise<string> => {
      reads += 1;
      if (reads === 1) throw new Error('rpc down');
      return 'ok';
    };
    await expect(cache.get(load)).rejects.toThrow('rpc down');
    expect(await cache.get(load)).toBe('ok');
    expect(reads).toBe(2);
    // The successful read is cached from then on.
    expect(await cache.get(load)).toBe('ok');
    expect(reads).toBe(2);
  });
});
