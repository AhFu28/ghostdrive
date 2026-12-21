import { describe, expect, it, vi } from 'vitest';

vi.mock('../market.js', () => ({
  readListings: async () => [
    {
      address: '0x00000000000000000000000000000000000000c3',
      operator: 'op-c',
      endpoint: '/ip4/127.0.0.1/tcp/4103',
      pricePerGiBEpoch: 1n,
      capacityGiB: 10,
    },
  ],
  readReputation: async () => new Map(),
  reliability: () => 1,
  selectProviders: (pool: unknown[]) => pool.slice(0, 1),
}));

vi.mock('../offers.js', () => ({
  OfferNoReplyError: class OfferNoReplyError extends Error {},
  TEMPORARY_REFUSAL_MS: 60_000,
  sendDealPreflight: async () => ({ ok: true }),
  sendDealOffer: async () => ({ accepted: true }),
}));

import { ShardKeeper, type KeeperMemory, type ShardSet } from '../replacement.js';

const OWNER = '0x00000000000000000000000000000000000000aa';
const TOKEN = '0x00000000000000000000000000000000000000bb';
const CID = 'bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku';

const listing = (address: string, operator: string) =>
  ({
    address,
    operator,
    endpoint: '/ip4/127.0.0.1/tcp/4100',
    pricePerGiBEpoch: 1n,
    capacityGiB: 10,
  }) as never;

describe('cohort move', () => {
  it('keeps the old deal as an extra deal until it ends', async () => {
    const providers = [
      '0x00000000000000000000000000000000000000a1',
      '0x00000000000000000000000000000000000000a2',
    ];
    const set: ShardSet = {
      id: 'set1',
      layout: { v: 1, k: 2, m: 1, stripes: [{ data: [CID, CID], sizes: [4, 4], parity: [CID] }] } as never,
      deals: [
        { dealId: 11n, index: 0, provider: listing(providers[0]!, 'op-a'), wallet: 3 },
        { dealId: 12n, index: 1, provider: listing(providers[1]!, 'op-a'), wallet: 4 },
        {
          dealId: 13n,
          index: 2,
          provider: listing('0x00000000000000000000000000000000000000b1', 'op-b'),
        },
      ],
      terms: {
        epochs: 10n,
        epochBlocks: 30n,
        pricePerGiBEpoch: 1n,
        stake: 1n,
        challenges: 1,
        token: TOKEN as never,
      },
    };
    const blocks = new Map<string, Uint8Array>([[CID, new Uint8Array([1, 2, 3, 4])]]);
    const saved: KeeperMemory[] = [];
    const keeper = new ShardKeeper({
      publicClient: {
        readContract: async ({ functionName }: { functionName: string }) =>
          functionName === 'windowOf'
            ? [true, 0n, 9_999_999_999n]
            : [OWNER, providers[0], TOKEN, `0x${'00'.repeat(32)}`, 1n, 10n, 30n, 0n, 1n, 1n, 0n, 0n, 0, 1],
        getBlock: async () => ({ timestamp: 0n }),
        getBlockNumber: async () => 100n,
      } as never,
      walletClient: { account: { address: OWNER } } as never,
      escrow: '0x00000000000000000000000000000000000000e1' as never,
      registry: '0x00000000000000000000000000000000000000e2' as never,
      node: {} as never,
      network: {
        get: async (cid: string) => blocks.get(cid),
        has: async (cid: string) => blocks.has(cid),
        put: async (cid: string, block: Uint8Array) => void blocks.set(cid, block),
        delete: async (cid: string) => void blocks.delete(cid),
      } as never,
      sets: [set],
      rebalance: true,
      verifyEndpoints: false,
      payer: { open: async () => 99n, cancel: async () => undefined },
      saveMemory: async (memory) => void saved.push(memory),
    });

    await keeper.tick();

    const moved = set.deals.find((d) => d.dealId === 99n);
    expect(keeper.stats.moved).toBe(1);
    expect(moved).toBeDefined();
    const index = moved!.index;
    const expected = [
      {
        dealId: String(11 + index),
        setId: 'set1',
        index,
        provider: providers[index],
        wallet: 3 + index,
      },
    ];
    expect(keeper.memory().extraDeals).toEqual(expected);
    expect(saved.at(-1)?.extraDeals).toEqual(expected);
  });
});
