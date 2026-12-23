import { describe, expect, it } from 'vitest';
import { KeyRing, MemoryVaultKV, VaultIndex, base64urlEncode, cidOf, formatCap, randomBytes } from '../index.js';

async function setup() {
  const keys = await KeyRing.fromSignature(randomBytes(65));
  const kv = new MemoryVaultKV();
  return { keys, kv, index: new VaultIndex(kv, keys) };
}

describe('vault index records are bound to their storage key', () => {
  it('a ciphertext swapped between two keys is refused', async () => {
    const { keys, kv, index } = await setup();
    const entries = ['bafyA', 'bafyB'].map((cid, i) => ({ cid, name: `${cid}.txt`, mime: 'text/plain', size: i + 1, chunks: 1, created: i }));
    // write v2 records directly (bypassing parseCap), the way add() seals them
    for (const e of entries) {
      const key = `${keys.keyId}:${e.cid}`;
      const sealed = await keys.sealBytes(new TextEncoder().encode(JSON.stringify(e)), `vault-index/v2/${key}`);
      await kv.put(key, { keyId: keys.keyId, sealed: base64urlEncode(sealed), v: 2, cid: e.cid });
    }
    const a = await kv.get(`${keys.keyId}:bafyA`);
    const b = await kv.get(`${keys.keyId}:bafyB`);
    await kv.put(`${keys.keyId}:bafyA`, { ...b!, cid: 'bafyA' });
    await kv.put(`${keys.keyId}:bafyB`, { ...a!, cid: 'bafyB' });
    await expect(index.get('bafyA')).rejects.toThrow();
    expect(await index.list()).toEqual([]);
  });

  it('a legacy v1 record whose contents name another file is refused, a matching one upgrades to v2', async () => {
    const { keys, kv, index } = await setup();
    const e = { cid: 'bafyB', name: 'b.txt', mime: 'text/plain', size: 2, chunks: 1, created: 2 };
    const sealed = base64urlEncode(await keys.sealJSON(e));
    await kv.put(`${keys.keyId}:bafyA`, { keyId: keys.keyId, sealed });
    await expect(index.get('bafyA')).rejects.toThrow(/does not belong/);
    await kv.put(`${keys.keyId}:bafyB`, { keyId: keys.keyId, sealed });
    // the matching legacy record reads; the upgrade goes through add(), which also validates the cap
    expect((await index.get('bafyB'))?.name).toBe('b.txt');
  });
});

describe('vault index operations on one entry take effect in call order', () => {
  async function capped() {
    const cid = await cidOf(new Uint8Array([1, 2, 3]));
    const e = { cid, name: 'a.txt', mime: 'text/plain', size: 3, chunks: 1, created: 1, capString: formatCap({ cid, key: randomBytes(32) }) };
    return { cid, e };
  }

  // A KV whose first put is held until released, so a remove can be issued while an earlier write is still in flight.
  function gated(kv: MemoryVaultKV) {
    let release!: () => void;
    let held!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const putHeld = new Promise<void>((r) => { held = r; });
    let armed = true;
    const wrap = {
      get: (k: string) => kv.get(k),
      put: async (k: string, v: unknown) => { if (armed) { armed = false; held(); await gate; } await kv.put(k, v as never); },
      delete: (k: string) => kv.delete(k),
      values: (p: string) => kv.values(p),
      countPrefix: async (p: string) => (await kv.values(p)).length,
    };
    return { wrap, putHeld, release: () => release() };
  }

  it('a remove issued while an add is still writing is not undone when the write lands', async () => {
    const { keys, kv } = await setup();
    const { cid, e } = await capped();
    const g = gated(kv);
    const index = new VaultIndex(g.wrap as never, keys);
    const adding = index.add(e);
    await g.putHeld;
    const removing = index.remove(cid);
    g.release();
    await adding;
    await removing;
    expect(await index.get(cid)).toBeUndefined();
    expect(await index.count()).toBe(0);
  });

  it('a remove issued while a v1 upgrade write is in flight is not undone by the upgrade', async () => {
    const { keys, kv } = await setup();
    const { cid, e } = await capped();
    const sealed = base64urlEncode(await keys.sealJSON(e));
    await kv.put(keys.keyId + ':' + cid, { keyId: keys.keyId, sealed });
    const g = gated(kv);
    const index = new VaultIndex(g.wrap as never, keys);
    const getting = index.get(cid);
    await g.putHeld;
    const removing = index.remove(cid);
    g.release();
    expect((await getting)?.name).toBe('a.txt');
    await removing;
    expect(await index.get(cid)).toBeUndefined();
    expect(await index.count()).toBe(0);
  });

  it('sequential use is unchanged and the queue recovers after a rejected operation', async () => {
    const { index } = await setup();
    const { cid, e } = await capped();
    await expect(index.add({ ...e, capString: 'nope' })).rejects.toThrow();
    await index.add(e);
    expect((await index.get(cid))?.name).toBe('a.txt');
    await index.remove(cid);
    expect(await index.get(cid)).toBeUndefined();
    expect(await index.count()).toBe(0);
  });
});
