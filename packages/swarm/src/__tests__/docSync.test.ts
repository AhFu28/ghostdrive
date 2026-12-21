import { describe, expect, it } from 'vitest';
import { peerIdFromString } from '@libp2p/peer-id';
import { base64urlEncode, KeyRing, randomBytes } from '@ghostdrive/protocol';
import { DocSync } from '../docSync.js';
import { peerIdOfSeed } from '../peer.js';

describe('DocSync presence', () => {
  it('a stale entry does not hide the same device fresh announcement', async () => {
    const keys = await KeyRing.fromSignature(randomBytes(65));
    const device = await peerIdOfSeed(new Uint8Array(32).fill(7));
    const merged: string[][] = [];
    const node = {
      peerId: peerIdFromString(await peerIdOfSeed(new Uint8Array(32).fill(1))),
      handle: async () => undefined,
      unhandle: async () => undefined,
      getMultiaddrs: () => [],
      getPeers: () => [],
      contentRouting: {
        provide: async () => undefined,
        findProviders: async function* () {},
      },
    };
    const sync = new DocSync(node as never, {
      keys,
      localHeads: async () => [],
      onRemote: async (docs) => { merged.push(docs.flatMap((d) => [...d.heads])); },
      presenceEveryMs: 0,
      discoverEveryMs: 3_600_000,
    });
    const blob = async (head: string) => base64urlEncode(await keys.sealSync({ v: 1 as const, docs: [{ docId: 'd', heads: [head], changes: [] }], peer: device, pad: 1 as const }));
    const stale = { id: device, blob: await blob('h1'), addrs: [] as string[] };
    const fresh = { id: device, blob: await blob('h2'), addrs: [] as string[] };
    const [a, b, c] = await Promise.all([2, 3, 4].map(async (n) => peerIdFromString(await peerIdOfSeed(new Uint8Array(32).fill(n)))));
    const byServer = new Map([[a!.toString(), [stale]], [b!.toString(), [fresh]], [c!.toString(), [fresh]]]);
    const rv = sync.rendezvous as unknown as {
      candidates: () => unknown[];
      ask: (server: { toString(): string }, key: string, register: unknown) => Promise<unknown[]>;
    };
    rv.candidates = () => [a, b, c];
    rv.ask = async (server, _key, register) => (register ? byServer.get(server.toString()) ?? [] : []);
    let exchanges = 0;
    (sync as unknown as { exchange: () => Promise<boolean> }).exchange = async () => { exchanges += 1; return true; };
    await sync.start();
    try {
      await sync.presence();
    } finally {
      await sync.stop();
    }
    // Node A still holds the stale h1 entry; B and C hold the fresh h2 one.
    // Both are merged (the fresh one exactly once), and the peer is dialled once.
    expect(merged).toEqual([['h1'], ['h2']]);
    expect(exchanges).toBe(1);
  });
});
