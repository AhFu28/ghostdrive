import { describe, expect, it } from 'vitest';
import type { Libp2p, PeerId } from '@libp2p/interface';
import { MemoryBlockstore, cidOf } from '@ghostdrive/protocol';
import { NetworkBlockstore } from './networkBlockstore.js';

const block = new TextEncoder().encode('dht race block');

function peer(id: string): PeerId {
  return { toString: () => id, equals: (other: PeerId) => other.toString() === id } as PeerId;
}

interface Provider { id: PeerId; multiaddrs: never[] }
const prov = (id: string): Provider => ({ id: peer(id), multiaddrs: [] });

function store(
  findProviders: (signal: AbortSignal) => AsyncIterable<Provider>,
  fetchManyFrom: (peer: PeerId, cids: string[], budget: number, opts?: { signal?: AbortSignal }) => Promise<Map<string, Uint8Array>>,
  timeoutMs: number,
): NetworkBlockstore {
  const node = {
    peerId: peer('self'),
    getPeers: () => [],
    getConnections: () => [],
    contentRouting: {
      provide: async () => undefined,
      findProviders: (_key: unknown, opts: { signal: AbortSignal }) => findProviders(opts.signal),
    },
    peerStore: { merge: async () => undefined },
  } as unknown as Libp2p;
  const exchange = { fetchManyFrom, takeTransportFailure: () => false };
  return new NetworkBlockstore(node, new MemoryBlockstore(), exchange as never, { timeoutMs });
}

describe('NetworkBlockstore DHT fallback', () => {
  it('a hanging provider does not burn the deadline: a healthy provider in the same wave wins and the loser is aborted', async () => {
    const cid = await cidOf(block);
    const calls: string[] = [];
    let deadSignal: AbortSignal | undefined;
    async function* providers(): AsyncGenerator<Provider> {
      yield prov('dead');
      yield prov('healthy');
    }
    const net = store(
      () => providers(),
      async (p, cids, _budget, opts) => {
        calls.push(p.toString());
        if (p.toString() === 'dead') {
          deadSignal = opts?.signal;
          return new Promise<Map<string, Uint8Array>>((_resolve, reject) => {
            opts?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
          });
        }
        return new Map([[cids[0]!, block]]);
      },
      5_000,
    );
    const started = Date.now();
    await expect(net.get(cid)).resolves.toEqual(block);
    expect(Date.now() - started).toBeLessThan(1_000);
    expect([...calls].sort()).toEqual(['dead', 'healthy']);
    expect(deadSignal?.aborted).toBe(true);
  });

  it('a provider stream that yields a healthy provider then hangs does not discard it', async () => {
    const cid = await cidOf(block);
    const net = store(
      (signal) => (async function* (): AsyncGenerator<Provider> {
        yield prov('healthy');
        await new Promise<never>((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(new Error('aborted')));
        });
      })(),
      async (_p, cids) => new Map([[cids[0]!, block]]),
      2_000,
    );
    const started = Date.now();
    // Collection is capped at half the remaining deadline, so the healthy provider is asked
    // with time to spare. On main the stream held the whole deadline and its abort discarded
    // the collected provider, settling undefined.
    await expect(net.get(cid)).resolves.toEqual(block);
    expect(Date.now() - started).toBeLessThan(1_900);
  });
});
