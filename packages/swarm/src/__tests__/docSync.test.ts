import { describe, expect, it } from 'vitest';
import { peerIdFromString } from '@libp2p/peer-id';
import { KeyRing, randomBytes } from '@ghostdrive/protocol';
import { DocSync } from '../docSync.js';
import { peerIdOfSeed } from '../peer.js';

describe('DocSync stop', () => {
  it('a round in flight does not register, provide, or dial after stop', async () => {
    const keys = await KeyRing.fromSignature(randomBytes(65));
    let release!: (cid: string) => void;
    const gate = new Promise<string>((resolve) => { release = resolve; });
    const real = keys.rendezvous.bind(keys);
    let gated = true;
    (keys as { rendezvous: unknown }).rendezvous = async (day: string) => {
      const cid = await real(day);
      if (gated) await gate;
      return cid;
    };
    let provides = 0;
    let finds = 0;
    let dials = 0;
    const node = {
      peerId: peerIdFromString(await peerIdOfSeed(new Uint8Array(32).fill(1))),
      handle: async () => undefined,
      unhandle: async () => undefined,
      getMultiaddrs: () => [],
      getPeers: () => [],
      dialProtocol: async () => { dials += 1; throw new Error('must not dial'); },
      contentRouting: {
        provide: async () => { provides += 1; },
        findProviders: async function* () { finds += 1; },
      },
    };
    const sync = new DocSync(node as never, {
      keys,
      localHeads: async () => [],
      onRemote: async () => undefined,
      presenceEveryMs: 60_000,
      discoverEveryMs: 3_600_000,
    });
    let asks = 0;
    const rv = sync.rendezvous as unknown as { candidates: () => unknown[]; ask: () => Promise<unknown[]> };
    rv.candidates = () => [node.peerId];
    rv.ask = async () => { asks += 1; return []; };
    await sync.start();
    // Both rounds are now parked inside rendezvousCid on the gate.
    await new Promise((r) => setTimeout(r, 10));
    await sync.stop();
    gated = false;
    release('x');
    await new Promise((r) => setTimeout(r, 50));
    expect(asks).toBe(0);
    expect(provides).toBe(0);
    expect(finds).toBe(0);
    expect(dials).toBe(0);
  });
});
