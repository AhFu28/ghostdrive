import { describe, expect, it, vi } from 'vitest';

const fake = vi.hoisted(() => {
  const streams: any[] = [];
  const lps = new Map<any, any>();
  let dials = 0;
  return {
    streams,
    lps,
    get dials() { return dials; },
    reset() { streams.length = 0; lps.clear(); dials = 0; },
    async openStream() {
      const stream = streams[dials++];
      if (!stream) throw new Error('unexpected dial');
      return stream;
    },
  };
});

vi.mock('../streams.js', () => ({ openStream: fake.openStream }));
vi.mock('@libp2p/utils', () => ({ lpStream: (stream: any) => fake.lps.get(stream) }));

import { DocSync } from '../docSync.js';

function makeStream(id: number, read: () => Promise<any>) {
  const stream: any = {
    id,
    status: 'open',
    writeStatus: 'writable',
    readStatus: 'readable',
    close: vi.fn(async () => { stream.status = 'closed'; }),
    abort: vi.fn(() => { stream.status = 'closed'; }),
  };
  fake.streams.push(stream);
  fake.lps.set(stream, { write: async () => {}, read });
  return stream;
}
const answer = async () => ({ subarray: () => new Uint8Array([1]) });
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('dropLink identity', () => {
  it('a pipelined frame failing late does not close the replacement link', async () => {
    fake.reset();
    let failFirst!: (err: Error) => void;
    const gate = new Promise<any>((_, reject) => { failFirst = reject; });
    const first = makeStream(1, () => gate);
    const second = makeStream(2, answer);
    const peer: any = { toString: () => 'peer1' };
    const node: any = { peerId: { toString: () => 'self' }, getPeers: () => [] };
    const keys: any = {
      sealSync: () => new Uint8Array([2]),
      openSync: () => ({ v: 1, docs: [], peer: 'peer1' }),
    };
    const sync = new DocSync(node, keys, { localHeads: () => [], onRemote: () => {} });
    const one = sync.exchange(peer);
    await tick();
    expect(fake.dials).toBe(1);
    first.status = 'closed';
    await expect(sync.exchange(peer)).resolves.toBe(true);
    expect(fake.dials).toBe(2);
    failFirst(new Error('late failure'));
    await expect(one).resolves.toBe(true);
    expect(second.close).not.toHaveBeenCalled();
    await expect(sync.exchange(peer)).resolves.toBe(true);
    expect(fake.dials).toBe(2);
    expect(second.close).not.toHaveBeenCalled();
    sync.stop();
  });
});
