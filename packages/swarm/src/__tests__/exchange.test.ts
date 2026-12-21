import { describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ lp: null as unknown }));

vi.mock('@libp2p/utils', () => ({
  lpStream: () => mocks.lp,
}));

import { BlockExchange } from '../exchange.js';

const cid = 'bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku';
const stream = { close: async () => undefined, abort: () => undefined };

function setup(write: () => Promise<void>, reads: string[]) {
  const served: number[] = [];
  mocks.lp = {
    read: async () => {
      const next = reads.shift();
      if (next === undefined) throw new Error('eof');
      return { subarray: () => new TextEncoder().encode(next) };
    },
    write,
  };
  const exchange = new BlockExchange({} as never, { get: async () => new Uint8Array([1, 2, 3]) } as never, {
    onServed: (_peer: string, _cid: string, bytes: number) => served.push(bytes),
  });
  return { exchange, served };
}

describe('BlockExchange served accounting', () => {
  it('does not count a block whose reply write fails in serveOne', async () => {
    const { exchange, served } = setup(async () => { throw new Error('write failed'); }, [cid]);
    await (exchange as never as { serveOne: (s: unknown, p: string) => Promise<void> }).serveOne(stream, 'peer');
    expect(exchange.stats.served).toBe(0);
    expect(exchange.stats.servedBytes).toBe(0);
    expect(served).toEqual([]);
  });

  it('counts only written replies in serveMany despite read-ahead', async () => {
    let writes = 0;
    const { exchange, served } = setup(async () => {
      writes += 1;
      if (writes > 1) throw new Error('write failed');
    }, [`${cid}
${cid}
${cid}`]);
    await (exchange as never as { serveMany: (s: unknown, p: string) => Promise<void> }).serveMany(stream, 'peer');
    expect(exchange.stats.served).toBe(1);
    expect(exchange.stats.servedBytes).toBe(3);
    expect(served).toEqual([3]);
  });
});
