import { describe, expect, it } from 'vitest';
import { cidOf } from '../cid.js';
import { MemoryBlockstore, VerifyingBlockstore, TieredBlockstore } from '../blockstore.js';
import { OpfsBlockstore, migrateBlocks, DeferredBlockstore } from '../opfsBlockstore.js';
import { MemDir } from './opfsShim.js';

const block = async (n: number) => { const b = new Uint8Array(300).fill(n); return { b, cid: await cidOf(b) }; };

describe('OpfsBlockstore', () => {
  it('puts, gets, lists and deletes blocks in sharded directories', async () => {
    const root = new MemDir();
    const store = await OpfsBlockstore.open(root);
    const { b, cid } = await block(1);
    expect(await store.has(cid)).toBe(false);
    expect(await store.get(cid)).toBeUndefined();
    await store.put(cid, b);
    expect(await store.has(cid)).toBe(true);
    expect(await store.get(cid)).toEqual(b);
    const keys: string[] = [];
    for await (const k of store.keys()) keys.push(k);
    expect(keys).toEqual([cid]);
    await store.delete(cid);
    expect(await store.has(cid)).toBe(false);
    await store.delete(cid); // deleting twice is fine
  });

  it('rejects names that are not CIDs', async () => {
    const store = await OpfsBlockstore.open(new MemDir());
    await expect(store.put('../etc/passwd', new Uint8Array(1))).rejects.toThrow();
  });

  it('is caught by VerifyingBlockstore when a file is tampered with', async () => {
    const root = new MemDir();
    const store = await OpfsBlockstore.open(root);
    const { b, cid } = await block(2);
    await store.put(cid, b);
    await store.delete(cid);
    await store.put(cid, new Uint8Array(300).fill(9)); // raw store accepts anything
    await expect(new VerifyingBlockstore(store).get(cid)).rejects.toThrow(/do not match/);
  });
});

describe('migrateBlocks', () => {
  it('copies verified blocks, skips corrupt ones and deletes nothing from the source', async () => {
    const from = new MemoryBlockstore();
    const a = await block(3); const c = await block(4); const bad = await block(5);
    await from.put(a.cid, a.b); await from.put(c.cid, c.b);
    await from.put(bad.cid, new Uint8Array(300).fill(6)); // stored bytes do not match the CID
    const to = await OpfsBlockstore.open(new MemDir());
    await to.put(c.cid, c.b);
    const report = await migrateBlocks(from, to);
    expect(report).toEqual({ copied: 1, present: 1, corrupt: [bad.cid], failed: [] });
    expect(await to.get(a.cid)).toEqual(a.b);
    expect(await to.has(bad.cid)).toBe(false);
    expect(from.size).toBe(3);
  });

  it('works behind a deferred backend and a tier with the old store as fallback', async () => {
    const old = new MemoryBlockstore();
    const a = await block(7);
    await old.put(a.cid, a.b);
    const opfs = OpfsBlockstore.open(new MemDir());
    const store = new DeferredBlockstore(opfs.then((o) => new TieredBlockstore([o, old])));
    expect(await store.get(a.cid)).toEqual(a.b); // served from the fallback, copied up on read
    expect(await (await opfs).has(a.cid)).toBe(true);
  });

  it('reports a per-block failure and still migrates the blocks behind it', async () => {
    const from = new MemoryBlockstore();
    const first = await block(11); const middle = await block(12); const third = await block(13);
    await from.put(first.cid, first.b);
    await from.put(middle.cid, middle.b);
    await from.put(third.cid, third.b);
    const dest = new MemoryBlockstore();
    const quota = {
      get: (cid: string) => dest.get(cid),
      put: async (cid: string, bytes: Uint8Array) => {
        if (cid === middle.cid) throw new Error('QuotaExceededError');
        await dest.put(cid, bytes);
      },
      has: (cid: string) => dest.has(cid),
      delete: (cid: string) => dest.delete(cid),
      keys: () => dest.keys(),
    };
    const report = await migrateBlocks(from, quota);
    expect(report).toEqual({ copied: 2, present: 0, corrupt: [], failed: [middle.cid] });
    expect(await dest.get(third.cid)).toEqual(third.b);
    // A retry against a healthy destination copies exactly the failed block.
    const retry = await migrateBlocks(from, dest);
    expect(retry).toEqual({ copied: 1, present: 2, corrupt: [], failed: [] });
    expect(await dest.get(middle.cid)).toEqual(middle.b);
  });
});
