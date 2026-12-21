import { describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  stream: null as unknown,
  reply: null as unknown,
}));

vi.mock('../streams.js', () => ({
  openStream: async () => mocks.stream,
}));

vi.mock('@libp2p/utils', () => ({
  lpStream: () => ({
    write: async () => undefined,
    read: async () => ({
      subarray: () => new TextEncoder().encode(JSON.stringify(mocks.reply)),
    }),
  }),
}));

import { RendezvousClient } from '../rendezvous.js';

const peerId = '12D3KooWRBGumkWJ6AkHZKQ2RpNob6uakHfR9r5eP4PTBuwadUgN';
const hang = () => new Promise<never>(() => undefined);

function setup(close: () => Promise<unknown>, merge: () => Promise<unknown>) {
  mocks.stream = { close };
  mocks.reply = {
    v: 1,
    peers: [{ id: peerId, addrs: [`/ip4/203.0.113.7/tcp/4001/ws/p2p/${peerId}`], blob: 'x' }],
  };
  const node = { peerStore: { merge } };
  return new RendezvousClient(node as never);
}

describe('RendezvousClient.ask timeout', () => {
  it('returns the reply when stream.close hangs', async () => {
    const client = setup(hang, async () => undefined);
    const peers = await client.ask(peerId, 'key', undefined, 50);
    expect(peers).toHaveLength(1);
    expect(peers[0]?.id).toBe(peerId);
  });

  it('returns the reply when peerStore.merge hangs', async () => {
    const client = setup(async () => undefined, hang);
    const peers = await client.ask(peerId, 'key', undefined, 50);
    expect(peers).toHaveLength(1);
    expect(peers[0]?.id).toBe(peerId);
  });
});
