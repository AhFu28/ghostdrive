import { describe, expect, it, vi } from 'vitest';

const frames = vi.hoisted(() => ({ sent: [] as Uint8Array[] }));

vi.mock('../streams.js', () => ({
  openStream: async () => ({ close: async () => undefined }),
}));

vi.mock('@libp2p/utils', () => ({
  lpStream: () => ({
    write: async (bytes: Uint8Array) => void frames.sent.push(bytes),
    read: async () => ({
      subarray: () =>
        new TextEncoder().encode(
          JSON.stringify({ peers: [{ id: 'peer1', blob: 'aGk', addrs: [] }] }),
        ),
    }),
  }),
}));

import { MAX_BLOB_BYTES, RendezvousClient } from '../rendezvous.js';

const client = () =>
  new RendezvousClient({
    peerId: { toString: () => 'me' },
    peerStore: { merge: async () => undefined },
  } as never);
const server = { toString: () => 'relay' } as never;
const sentRequest = () => JSON.parse(new TextDecoder().decode(frames.sent.at(-1)));

describe('RendezvousClient.ask', () => {
  it('asks without registering when the blob is over the cap, and the lookup still answers', async () => {
    const peers = await client().ask(server, 'key', {
      blob: new Uint8Array(MAX_BLOB_BYTES + 1),
      addrs: ['/ip4/127.0.0.1/tcp/4100'],
    });
    expect(peers).toEqual([{ id: 'peer1', blob: 'aGk', addrs: [] }]);
    expect(sentRequest()).toEqual({ v: 1, key: 'key', want: true });
  });

  it('drops over-long addresses and keeps the rest of the registration', async () => {
    await client().ask(server, 'key', {
      blob: new Uint8Array([1, 2, 3]),
      addrs: ['/ip4/127.0.0.1/tcp/4100', `/${'a'.repeat(600)}`],
    });
    expect(sentRequest().register.addrs).toEqual(['/ip4/127.0.0.1/tcp/4100']);
  });
});
