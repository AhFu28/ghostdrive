// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { readListings } from '../market.js';

const REGISTRY = '0x9999999999999999999999999999999999999999' as const;

function entry(id: number) {
  return {
    address: `0x${String(id + 1).repeat(40)}` as `0x${string}`,
    info: {
      endpoint: `/dns4/p${id}.example/tcp/4001/p2p/12D3KooWProvider${id}`,
      stake: 1000n,
      pricePerGiBEpoch: 10n,
      capacityGiB: 100,
      region: '0x5553' as const,
      registeredAt: 1n,
      exitAt: 0n,
    },
  };
}

describe('readListings', () => {
  it('pages one chain snapshot so an exit between pages cannot skip a provider', async () => {
    const snapshot = [0, 1, 2, 3].map(entry);
    // After provider 0 exits, swap-and-pop moves provider 3 into slot 0:
    // paging this live list at offset 2 would return only provider 2.
    const afterExit = [snapshot[3], snapshot[1], snapshot[2]];
    const calls: Array<{ offset: bigint; blockNumber?: bigint }> = [];
    let blockReads = 0;
    const client = {
      getBlockNumber: async () => {
        blockReads += 1;
        return 100n;
      },
      readContract: async (req: { args: [bigint, bigint]; blockNumber?: bigint }) => {
        calls.push({ offset: req.args[0], blockNumber: req.blockNumber });
        const list = req.blockNumber === 100n ? snapshot : afterExit;
        const page = list.slice(Number(req.args[0]), Number(req.args[0]) + Number(req.args[1]));
        return [page.map((p) => p.address), page.map((p) => p.info)];
      },
    };
    const listings = await readListings(client as never, REGISTRY, 2n);
    expect(listings.map((l) => l.address)).toEqual(snapshot.map((s) => s.address));
    expect(blockReads).toBe(1);
    expect(calls.length).toBeGreaterThan(1);
    expect(calls.every((c) => c.blockNumber === 100n)).toBe(true);
  });
});
