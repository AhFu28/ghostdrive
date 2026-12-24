import { describe, expect, it } from 'vitest';
import type { Libp2p, PeerId } from '@libp2p/interface';
import type { KeyRing } from '@ghostdrive/protocol';
import { DocSync } from './docSync.js';

function peer(id: string): PeerId {
  return { toString: () => id, equals: (other: PeerId) => other.toString() === id } as PeerId;
}

interface Provider { id: PeerId; multiaddrs: never[] }

async function* yields(ids: string[]): AsyncGenerator<Provider> {
  for (const id of ids) yield { id: peer(id), multiaddrs: [] };
}

async function tick(): Promise<void> {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve, 0));
}

// Fake node + ring; the first findProviders call is today's key, the second yesterday's
// (discoverRing launches them in that order). `exchange` is stubbed: this tests discovery
// scheduling, not the exchange itself.
function harness(
  lookup: (call: number) => AsyncIterable<Provider>,
  exchange: (id: string) => Promise<boolean>,
): { sync: DocSync; lookups: number; exchanged: string[] } {
  const state = { lookups: 0, exchanged: [] as string[] };
  const node = {
    peerId: peer('self'),
    contentRouting: {
      provide: async () => undefined,
      findProviders: () => lookup(state.lookups++),
    },
    peerStore: { merge: async () => undefined },
  } as unknown as Libp2p;
  const keys = {
    keyId: 'ring-1',
    rendezvous: async (day: number) => new Uint8Array(32).fill(day % 251),
  } as unknown as KeyRing;
  const sync = new DocSync(node, {
    keys,
    localHeads: async () => [],
    onRemote: async () => undefined,
    presenceEveryMs: 0,
  });
  (sync as unknown as { running: boolean }).running = true;
  sync.exchange = async (p: PeerId) => {
    state.exchanged.push(p.toString());
    return exchange(p.toString());
  };
  return { sync, get lookups() { return state.lookups; }, exchanged: state.exchanged };
}

describe('DocSync discovery concurrency', () => {
  it('starts yesterday\'s lookup while today\'s is still gated', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    async function* gatedToday(): AsyncGenerator<Provider> {
      await gate;
      yield { id: peer('a'), multiaddrs: [] };
    }
    const h = harness((call) => (call === 0 ? gatedToday() : yields(['b'])), async () => true);
    const discovering = h.sync.discover();
    await tick();
    expect(h.lookups).toBe(2);
    release();
    await expect(discovering).resolves.toBe(2);
    expect([...h.exchanged].sort()).toEqual(['a', 'b']);
  });

  it('exchanges with found peers four at a time, and a peer under both keys only once', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let active = 0;
    let peak = 0;
    const h = harness(
      (call) => (call === 0 ? yields(['p1', 'p2', 'p3', 'p4', 'p5', 'p6']) : yields(['p1'])),
      async () => {
        active += 1;
        peak = Math.max(peak, active);
        await gate;
        active -= 1;
        return true;
      },
    );
    const discovering = h.sync.discover();
    await tick();
    expect(h.exchanged).toHaveLength(4);
    expect(peak).toBe(4);
    release();
    await expect(discovering).resolves.toBe(6);
    expect(h.exchanged).toHaveLength(6);
    expect(h.exchanged.filter((id) => id === 'p1')).toHaveLength(1);
    expect(peak).toBe(4);
  });

  it('one day\'s lookup failing does not lose the other day\'s peers', async () => {
    async function* failing(): AsyncGenerator<Provider> {
      throw new Error('DHT lookup timed out');
    }
    const h = harness((call) => (call === 0 ? failing() : yields(['b', 'c'])), async () => true);
    await expect(h.sync.discover()).resolves.toBe(2);
    expect([...h.exchanged].sort()).toEqual(['b', 'c']);
  });
});
