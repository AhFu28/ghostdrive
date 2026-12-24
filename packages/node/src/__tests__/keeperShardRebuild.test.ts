import { describe, expect, it } from 'vitest';
import { rebuildShardBlocks } from '../replacement.js';

const tick = () => new Promise((resolve) => setTimeout(resolve, 10));
const cids = Array.from({ length: 24 }, (_, i) => `cid${i}`);

describe('rebuildShardBlocks', () => {
  it('fetches eight at a time and returns blocks in CID order despite reverse completion', async () => {
    let started = 0;
    let active = 0;
    let peak = 0;
    const pending = new Map<string, () => void>();
    const announced: string[] = [];
    const get = (cid: string) => {
      started += 1;
      active += 1;
      peak = Math.max(peak, active);
      return new Promise<Uint8Array>((resolve) => {
        pending.set(cid, () => {
          active -= 1;
          resolve(new Uint8Array([Number(cid.slice(3))]));
        });
      });
    };
    const rebuilding = rebuildShardBlocks(cids, get, async (cid) => { announced.push(cid); });
    await tick();
    expect(started).toBe(8); // the sequential loop started exactly one
    expect(peak).toBe(8);
    while (pending.size > 0) {
      const batch = [...pending.entries()].reverse();
      pending.clear();
      for (const [, release] of batch) release();
      await tick();
    }
    const result = await rebuilding;
    if (!('blocks' in result)) throw new Error('expected blocks');
    expect(result.blocks.map((b) => b[0])).toEqual(Array.from({ length: 24 }, (_, i) => i));
    expect(peak).toBe(8);
    expect(announced).toHaveLength(24);
  });

  it('a missing block stops new fetches and is reported by CID', async () => {
    let started = 0;
    const pending: Array<() => void> = [];
    const get = (cid: string) => {
      started += 1;
      if (cid === 'cid2') return Promise.resolve(undefined);
      return new Promise<Uint8Array>((resolve) => pending.push(() => resolve(new Uint8Array([1]))));
    };
    const rebuilding = rebuildShardBlocks(cids, get);
    await tick();
    expect(started).toBe(8);
    for (const release of pending) release();
    await expect(rebuilding).resolves.toEqual({ missing: 'cid2' });
    expect(started).toBe(8); // nothing new started after the missing block
  });

  it('an error stops new fetches and propagates', async () => {
    let started = 0;
    const pending: Array<() => void> = [];
    const get = (cid: string) => {
      started += 1;
      if (cid === 'cid1') return Promise.reject(new Error('store down'));
      return new Promise<Uint8Array>((resolve) => pending.push(() => resolve(new Uint8Array([1]))));
    };
    const rebuilding = rebuildShardBlocks(cids, get);
    await tick();
    expect(started).toBe(8);
    for (const release of pending) release();
    await expect(rebuilding).rejects.toThrow('store down');
    expect(started).toBe(8);
  });
});
