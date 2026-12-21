import { afterEach, describe, expect, it, vi } from 'vitest';
import { BLOCK_PROTOCOL_V11, BlockExchange } from '../exchange.js';

describe('BlockExchange legacy peers', () => {
  afterEach(() => vi.restoreAllMocks());

  it('probes the want-list protocol again an hour after a refusal, not before', async () => {
    let now = 1_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    let wantListAttempts = 0;
    const connection = {
      status: 'open',
      limits: null,
      newStream: async (protocol: string) => {
        if (protocol === BLOCK_PROTOCOL_V11) {
          wantListAttempts += 1;
          const err = new Error('protocol not supported');
          err.name = 'UnsupportedProtocolError';
          throw err;
        }
        return {
          source: (async function* () {
            yield Uint8Array.of(1, 1); // length-prefixed NotFound status
          })(),
          sink: async (source: AsyncIterable<unknown>) => {
            for await (const _chunk of source) {
              // Drain the request.
            }
          },
          close: async () => undefined,
          abort: () => undefined,
        };
      },
    };
    const node = { getConnections: () => [connection] };
    const local = { get: async () => undefined };
    const exchange = new BlockExchange(node as never, local as never);
    const peer = { toString: () => 'peer-1' } as never;

    await exchange.fetchManyFrom(peer, ['cid-1']);
    expect(wantListAttempts).toBe(1);

    now += 59 * 60 * 1000;
    await exchange.fetchManyFrom(peer, ['cid-1']);
    expect(wantListAttempts).toBe(1);

    now += 60 * 1000;
    await exchange.fetchManyFrom(peer, ['cid-1']);
    expect(wantListAttempts).toBe(2);
  });
});
