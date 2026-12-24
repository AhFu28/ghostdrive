import { describe, expect, it } from 'vitest';
import { cidOf } from '../cid.js';
import { ReplicaBlockstore, whitenBlock } from '../replicas.js';

const plain = new TextEncoder().encode('the plain block bytes, long enough to whiten');

async function source(keyByte: number, position: number) {
  const key = new Uint8Array(32).fill(keyByte);
  const whitened = whitenBlock(plain, key, position);
  return { source: { cid: await cidOf(whitened), key, position }, whitened };
}

function inner(answers: Map<string, Uint8Array | Promise<Uint8Array | undefined>>) {
  const calls: string[] = [];
  const store = {
    get: async (cid: string) => { calls.push(cid); return answers.get(cid); },
    put: async () => {}, has: async () => false, delete: async () => {}, keys: async () => [],
  };
  return { store: store as never, calls };
}

describe('ReplicaBlockstore copy race', () => {
  it('a gated first copy does not block a healthy second copy', async () => {
    const plainCid = await cidOf(plain);
    const first = await source(1, 0);
    const second = await source(2, 0);
    let release!: () => void;
    const gate = new Promise<undefined>((resolve) => { release = () => resolve(undefined); });
    const { store } = inner(new Map<string, Uint8Array | Promise<Uint8Array | undefined>>([
      [first.source.cid, gate],
      [second.source.cid, second.whitened],
    ]));
    const replicas = new ReplicaBlockstore(store);
    replicas.add(plainCid, first.source);
    replicas.add(plainCid, second.source);
    // On main the copies are tried in turn, so this get cannot resolve
    // until the gated first copy's deadline expires.
    expect(await replicas.get(plainCid)).toEqual(plain);
    release();
  });

  it('all copies missing or corrupt resolves undefined', async () => {
    const plainCid = await cidOf(plain);
    const first = await source(1, 0);
    const second = await source(2, 0);
    const garbage = new TextEncoder().encode('not the whitened copy');
    const { store } = inner(new Map([[second.source.cid, garbage]]));
    const replicas = new ReplicaBlockstore(store);
    replicas.add(plainCid, first.source);
    replicas.add(plainCid, second.source);
    expect(await replicas.get(plainCid)).toBeUndefined();
    expect(await replicas.get(await cidOf(garbage))).toBeUndefined();
  });

  it('duplicate registration of one copy fetches it once', async () => {
    const plainCid = await cidOf(plain);
    const only = await source(3, 1);
    const { store, calls } = inner(new Map([[only.source.cid, only.whitened]]));
    const replicas = new ReplicaBlockstore(store);
    replicas.add(plainCid, only.source);
    replicas.add(plainCid, only.source);
    replicas.add(plainCid, only.source);
    expect(await replicas.get(plainCid)).toEqual(plain);
    expect(calls.filter((c) => c === only.source.cid)).toHaveLength(1);
  });
});
