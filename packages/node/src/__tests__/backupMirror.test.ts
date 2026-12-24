import { describe, expect, it } from 'vitest';
import { fetchMissingBlocks } from '../backup.js';

describe('fetchMissingBlocks', () => {
  it('fetches with bounded concurrency instead of one block at a time', async () => {
    const cids = Array.from({ length: 100 }, (_, i) => 'cid-' + i);
    let inFlight = 0;
    let peak = 0;
    const found = await fetchMissingBlocks(cids, async (cid) => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 5));
      inFlight -= 1;
      if (cid === 'cid-50') throw new Error('holder unreachable');
      if (cid === 'cid-51') return undefined;
      return new Uint8Array([1]);
    });
    // Sequential fetching (the old mirror loop) peaks at 1; the pool must overlap
    // fetches without ever exceeding its bound of 32.
    expect(peak).toBeGreaterThan(1);
    expect(peak).toBeLessThanOrEqual(32);
    // A throw or an undefined result marks only that CID missing.
    expect(found.size).toBe(98);
    expect(found.has('cid-50')).toBe(false);
    expect(found.has('cid-51')).toBe(false);
    expect(found.has('cid-99')).toBe(true);
  });

  it('resolves empty for no missing blocks', async () => {
    const found = await fetchMissingBlocks([], async () => new Uint8Array([1]));
    expect(found.size).toBe(0);
  });
});
