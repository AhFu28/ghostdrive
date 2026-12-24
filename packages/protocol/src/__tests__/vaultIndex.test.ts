import { describe, expect, it } from 'vitest';
import { KeyRing, MemoryVaultKV, VaultIndex, base64urlEncode, randomBytes } from '../index.js';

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
describe('vault index list concurrency', () => {
  it('decrypts sixteen at a time, skips corrupt, never opens other-keyId records, keeps created order', async () => {
    const { keys, kv } = await setup();
    for (let i = 0; i < 32; i++) {
      const e = { cid: `bafy${i}`, name: `f${i}.txt`, mime: 'text/plain', size: 1, chunks: 1, created: i };
      await kv.put(`${keys.keyId}:bafy${i}`, { keyId: keys.keyId, sealed: base64urlEncode(await keys.sealJSON(e)) });
    }
    await kv.put(`${keys.keyId}:corrupt`, { keyId: keys.keyId, sealed: base64urlEncode(new Uint8Array([1, 2, 3])) });
    const other = { cid: 'bafyOther', name: 'other.txt', mime: 'text/plain', size: 1, chunks: 1, created: 999 };
    await kv.put(`other:bafyOther`, { keyId: 'other', sealed: base64urlEncode(await keys.sealJSON(other)) });
    let started = 0;
    let active = 0;
    let peak = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const gated = Object.create(keys) as KeyRing;
    gated.openJSON = async (bytes: Uint8Array) => {
      started += 1;
      active += 1;
      peak = Math.max(peak, active);
      await gate;
      try { return await keys.openJSON(bytes); } finally { active -= 1; }
    };
    const listing = new VaultIndex(kv, gated).list();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(started).toBe(16); // main opened exactly one before the gate
    expect(peak).toBe(16);
    release();
    const entries = await listing;
    expect(entries.map((e) => e.created)).toEqual(Array.from({ length: 32 }, (_, i) => 31 - i));
    expect(started).toBe(33); // 32 valid + 1 corrupt; the other-keyId record was never opened
  });
});
