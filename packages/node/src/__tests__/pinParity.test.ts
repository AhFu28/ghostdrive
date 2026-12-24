import { describe, expect, it, vi } from 'vitest';
import { putParityBlocks } from '../pins.js';

describe('putParityBlocks', () => {
  it('starts eight puts at a time, never more, and stores every CID once', async () => {
    const blocks = Array.from({ length: 32 }, (_, i) => [`cid-${i}`, new Uint8Array([i])] as const);
    const starts: string[] = [];
    const resolvers = new Map<string, () => void>();
    let active = 0;
    let peak = 0;
    const store = {
      put: (cid: string): Promise<void> => {
        starts.push(cid);
        active += 1;
        peak = Math.max(peak, active);
        return new Promise((resolve) => {
          resolvers.set(cid, () => {
            active -= 1;
            resolve();
          });
        });
      },
    };
    const pending = putParityBlocks(store, blocks);
    await vi.waitFor(() => expect(starts).toHaveLength(8));
    expect(peak).toBe(8);
    // Release one at a time; each release should admit exactly one more put.
    for (let done = 0; done < 32; done += 1) {
      const cid = starts[done] as string;
      resolvers.get(cid)?.();
      if (done + 8 < 32) await vi.waitFor(() => expect(starts).toHaveLength(done + 9));
    }
    await pending;
    expect(peak).toBeLessThanOrEqual(8);
    expect([...starts].sort()).toEqual(blocks.map(([cid]) => cid).sort());
    expect(new Set(starts).size).toBe(32);
  });

  it('rejects when a put fails, so createPin writes no set for incomplete parity', async () => {
    const blocks = Array.from({ length: 16 }, (_, i) => [`cid-${i}`, new Uint8Array([i])] as const);
    const store = {
      put: async (cid: string): Promise<void> => {
        if (cid === 'cid-3') throw new Error('disk full');
      },
    };
    await expect(putParityBlocks(store, blocks)).rejects.toThrow('disk full');
  });
});
