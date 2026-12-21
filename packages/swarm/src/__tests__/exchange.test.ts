import { describe, expect, it } from 'vitest';
import { BlockExchange, BlockStatus } from '../exchange.js';

const peer = { toString: () => 'peer-1' } as never;

/** An exchange whose only peer answers every request with `status`. */
function exchangeAnswering(status: number): BlockExchange {
  const stream = {
    source: (async function* () {
      yield new Uint8Array([status]);
    })(),
    sink: async () => {},
    close: () => {},
  };
  const libp2p = { dialProtocol: async () => stream };
  return new BlockExchange(libp2p as never, {} as never);
}

describe('block status handling', () => {
  it('an unknown status is a transport failure, not a miss', async () => {
    const exchange = exchangeAnswering(99);
    await expect(exchange.fetch(peer, 'cid-1')).resolves.toBeUndefined();
    expect(exchange.takeTransportFailure(peer)).toBe(true);
  });

  it.each([BlockStatus.NotFound, BlockStatus.RateLimited])('status %i stays a miss', async (status) => {
    const exchange = exchangeAnswering(status);
    await expect(exchange.fetch(peer, 'cid-1')).resolves.toBeUndefined();
    expect(exchange.takeTransportFailure(peer)).toBe(false);
  });
});
