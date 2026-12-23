import { describe, expect, it, vi } from 'vitest';

  const openStream = vi.fn();
  vi.mock('../streams.js', () => ({ openStream: (...args: unknown[]) => openStream(...args) }));
  vi.mock('@libp2p/utils', () => ({ lpStream: (stream: unknown) => stream }));
  vi.mock('@ghostdrive/protocol', () => ({
    base32Decode: () => new Uint8Array(),
    base32Encode: () => '',
    identityCid: async () => 'bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku',
    publicKeyOf: () => new Uint8Array(),
    verifyEnvelope: async () => true,
    verifyIdentityRecord: async () => true,
    verifySignature: async () => true,
  }));

  import { Messenger } from '../messaging.js';

  const TARGET = 'target-ghost';
  const record = (ghostId: string, at: number) => ({ ghostId, boxKey: 'box', at, sig: 'sig' });
  const frame = (rec: unknown) => ({ subarray: () => new TextEncoder().encode(JSON.stringify(rec)) });

  // A provider whose identity answer is held behind a gate the test opens by hand.
  function gatedProvider() {
    let answer!: (rec: unknown) => void;
    const gate = new Promise<unknown>((resolve) => { answer = resolve; });
    const stream = {
      write: vi.fn(async () => {}),
      read: vi.fn(async () => frame(await gate)),
      close: vi.fn(async () => {}),
      abort: vi.fn(),
    };
    return { stream, answer: (rec: unknown) => answer(rec) };
  }

  describe('Messenger.lookup', () => {
    it('asks every provider at once, takes answers in provider order, cancels the rest', async () => {
      const peers = ['peer-a', 'peer-b', 'peer-c'].map((name) => ({ name, ...gatedProvider() }));
      const signals = new Map<string, AbortSignal>();
      openStream.mockImplementation(async (_node: unknown, peer: string, _protocol: string, { signal }: { signal: AbortSignal }) => {
        signals.set(peer, signal);
        return peers.find((p) => p.name === peer)!.stream;
      });
      const node = {
        peerId: { equals: () => false },
        contentRouting: {
          findProviders: async function* () {
            for (const p of peers) yield { id: { equals: () => false, toString: () => p.name }, multiaddrs: [] };
          },
        },
        peerStore: { merge: vi.fn(async () => {}) },
      };
      const messenger = new Messenger(node as never, async () => {});
      const found = messenger.lookup(TARGET);
      // All three providers are asked before any of them answers: a dead or
      // impostor peer first in line must not hold the lookup for its timeout.
      await vi.waitFor(() => expect(openStream).toHaveBeenCalledTimes(3));
      // peer-c answers first and peer-b second, both with the target; peer-a
      // answers last with somebody else. Provider order, not arrival order or
      // freshness, decides the winner, so peer-b's older record is the result.
      peers[2]!.answer(record(TARGET, 3));
      peers[1]!.answer(record(TARGET, 2));
      peers[0]!.answer(record('someone-else', 1));
      await expect(found).resolves.toMatchObject({ ghostId: TARGET, at: 2 });
      // Once the winner is known the remaining asks are cancelled.
      expect(signals.get('peer-c')!.aborted).toBe(true);
    });
  });
