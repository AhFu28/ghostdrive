import { describe, expect, it } from 'vitest';
import { DealIntake } from '../offers.js';

const ESCROW = '0x00000000000000000000000000000000000000e5';
function intake() {
  let chainReads = 0;
  const publicClient = { readContract: async () => { chainReads += 1; throw new Error('should not reach the chain'); } };
  const i = new DealIntake({
    node: {} as never, service: { dealIds: [] } as never, publicClient: publicClient as never,
    walletClient: { account: { address: '0x00000000000000000000000000000000000000aa' } } as never, escrow: ESCROW,
    acceptedTokens: [ESCROW],
  });
  return { i, reads: () => chainReads };
}

describe('DealIntake: cheap refusals before any chain read', () => {
  it('rejects malformed JSON, wrong shapes and offers naming both or neither of shard and cap', async () => {
    const { i, reads } = intake();
    for (const raw of ['not json', '{}', JSON.stringify({ v: 2, escrow: ESCROW, dealId: '1', cap: 'x' }),
      JSON.stringify({ v: 1, escrow: ESCROW, dealId: '1' }),
      JSON.stringify({ v: 1, escrow: ESCROW, dealId: '-1', cap: 'x' }),
      JSON.stringify({ v: 1, escrow: ESCROW, dealId: '1', cap: 'x', shard: { layout: { v: 1, k: 1, m: 0, stripes: [{ data: ['a'], sizes: [1], parity: [] }] }, index: 0 } })]) {
      expect(await i.consider(raw)).toEqual({ accepted: false, reason: 'malformed offer' });
    }
    expect(reads()).toBe(0);
    expect(i.stats).toEqual({ offers: 6, accepted: 0, rejected: 6 });
  });

  it('rejects an offer for another escrow without touching the chain', async () => {
    const { i, reads } = intake();
    const r = await i.consider(JSON.stringify({ v: 1, escrow: '0x00000000000000000000000000000000000000ff', dealId: '1', cap: 'drive3:x' }));
    expect(r.reason).toMatch(/does not serve that escrow/);
    expect(reads()).toBe(0);
  });
});

describe('DealIntake: price is checked before any block is downloaded', () => {
  it('refuses a shard offer too cheap for its on-chain size without calling prepare', async () => {
    const provider = '0x00000000000000000000000000000000000000aa';
    let prepared = 0;
    const deal = [ESCROW, provider, ESCROW, `0x${'11'.repeat(32)}`, 10n, 4n, 10n, 0n, 1n, 0n, 0n, 0n, 0, 0, 8] as const;
    const i = new DealIntake({
      node: {} as never,
      service: { dealIds: [], local: { has: async () => false }, prepare: async () => { prepared += 1; throw new Error('must not fetch'); } } as never,
      publicClient: { readContract: async ({ functionName }: { functionName: string }) => (functionName === 'BLOCK_SECONDS' ? 0n : deal) } as never,
      walletClient: { account: { address: provider } } as never, escrow: ESCROW, minPricePerGiBEpoch: 50n, acceptedTokens: [ESCROW],
    });
    const layout = { v: 1, k: 1, m: 0, stripes: [{ data: ['bafkreigh2akiscaildcqabsyg3dfr6chu3fgpregiymsck7e7aqa4s52zy'], sizes: [10], parity: [] }] };
    const r = await i.consider(JSON.stringify({ v: 1, escrow: ESCROW, dealId: '7', shard: { layout, index: 0 } }));
    expect(r).toEqual({ accepted: false, reason: 'price 1 below 50 per epoch' });
    expect(prepared).toBe(0);
  });

  it('a unique-replica offer names the deal\'s own copy; one that does not match its shard is refused', async () => {
    const provider = '0x00000000000000000000000000000000000000aa';
    const deal = [ESCROW, provider, ESCROW, `0x${'11'.repeat(32)}`, 10n, 4n, 10n, 0n, 1n, 0n, 0n, 0n, 0, 0, 8] as const;
    const i = new DealIntake({
      node: {} as never,
      service: { dealIds: [], local: { has: async () => false }, prepare: async () => { throw new Error('must not fetch'); } } as never,
      publicClient: { readContract: async ({ functionName }: { functionName: string }) => (functionName === 'BLOCK_SECONDS' ? 0n : deal) } as never,
      walletClient: { account: { address: provider } } as never, escrow: ESCROW, minPricePerGiBEpoch: 50n, acceptedTokens: [ESCROW],
    });
    const layout = { v: 1, k: 1, m: 0, stripes: [{ data: ['bafkreigh2akiscaildcqabsyg3dfr6chu3fgpregiymsck7e7aqa4s52zy'], sizes: [10], parity: [] }] };
    const copy = 'bafkreif7nyx7zyn2ccjtc3rr6inv23kqtq3dysczomdqtmiyiq7l4kl3wy';
    // the right length: read as the deal's copy (refused here on price, before any download)
    const ok = await i.consider(JSON.stringify({ v: 1, escrow: ESCROW, dealId: '7', shard: { layout, index: 0, replica: { v: 1, cids: [copy] } } }));
    expect(ok).toEqual({ accepted: false, reason: 'price 1 below 50 per epoch' });
    const bad = await i.consider(JSON.stringify({ v: 1, escrow: ESCROW, dealId: '7', shard: { layout, index: 0, replica: { v: 1, cids: [copy, copy] } } }));
    expect(bad).toEqual({ accepted: false, reason: 'invalid shard layout' });
  });
});

describe('DealIntake: token and size bounds', () => {
  const provider = '0x00000000000000000000000000000000000000aa';
  const TRAP = '0x00000000000000000000000000000000000000bb';
  const make = (deal: readonly unknown[], blockSeconds = 0n) => new DealIntake({
    node: {} as never,
    service: { dealIds: [], local: { has: async () => false }, prepare: async () => { throw new Error('must not fetch'); } } as never,
    publicClient: { readContract: async ({ functionName }: { functionName: string }) => (functionName === 'BLOCK_SECONDS' ? blockSeconds : deal) } as never,
    walletClient: { account: { address: provider } } as never, escrow: ESCROW, acceptedTokens: [ESCROW],
  });
  const offer = JSON.stringify({ v: 1, escrow: ESCROW, dealId: '7', cap: 'drive3:x' });
  const base = (token: string, epochs: bigint, epochBlocks: bigint, challenges: number) =>
    [ESCROW, provider, token, `0x${'11'.repeat(32)}`, 10n, epochs, epochBlocks, 0n, 10n ** 24n, 0n, 0n, 0n, 0, 0, challenges] as const;

  it('refuses a deal in a token the node does not accept, before downloading anything', async () => {
    expect((await make(base(TRAP, 4n, 10n, 8)).consider(offer)).reason).toMatch(/is not accepted here/);
  });
  it('refuses absurd lengths, epoch sizes and challenge counts', async () => {
    expect((await make(base(ESCROW, 1_000_000n, 10n, 8)).consider(offer)).reason).toMatch(/deal length/);
    expect((await make(base(ESCROW, 4n, 1000n, 8)).consider(offer)).reason).toMatch(/epoch length 1000 blocks/);
    expect((await make(base(ESCROW, 4n, 10n, 1)).consider(offer)).reason).toMatch(/challenges/);
  });

  it('with drand on, epochs are seconds: 10 s is too short to fetch a round, 300 s is fine', async () => {
    expect((await make(base(ESCROW, 4n, 10n, 8), 2n).consider(offer)).reason).toMatch(/epoch length 10 seconds/);
    expect((await make(base(ESCROW, 4n, 300n, 8), 2n).consider(offer)).reason).not.toMatch(/epoch length/);
  });
});


describe('DealIntake: deal status re-checked before the stake approve', () => {
  const provider = '0x00000000000000000000000000000000000000aa';
  const cid = 'bafkreigh2akiscaildcqabsyg3dfr6chu3fgpregiymsck7e7aqa4s52zy';
  const layout = { v: 1, k: 1, m: 0, stripes: [{ data: [cid], sizes: [10], parity: [] }] };
  const offer = JSON.stringify({ v: 1, escrow: ESCROW, dealId: '7', shard: { layout, index: 0 } });

  // prepare() is where the slow download happens: duringPrepare flips the chain state mid-download,
  // the way an owner cancelling (or an RPC dying) would while the blocks are on their way.
  const harness = (duringPrepare: (state: { status: number; readFails: boolean }) => void) => {
    const state = { status: 0, readFails: false };
    const writes: string[] = [];
    const deleted: string[] = [];
    const deal = () =>
      [ESCROW, provider, ESCROW, `0x${'11'.repeat(32)}`, 10n, 4n, 10n, 0n, 10n ** 24n, 5n, 0n, 0n, 0, state.status, 8] as const;
    const intake = new DealIntake({
      node: {} as never,
      service: {
        dealIds: [],
        local: {
          has: async () => false,
          delete: async (c: string) => {
            deleted.push(c);
          },
        },
        prepare: async () => {
          duringPrepare(state);
          return { root: '11'.repeat(32), segmentCount: 10, bytes: 10 };
        },
        addDeal: async () => {},
      } as never,
      publicClient: {
        readContract: async ({ functionName }: { functionName: string }) => {
          if (functionName === 'BLOCK_SECONDS') return 0n;
          if (state.readFails) throw new Error('rpc down');
          return deal();
        },
        getTransactionCount: async () => 0,
        waitForTransactionReceipt: async () => ({ status: 'success' }),
      } as never,
      walletClient: {
        account: { address: provider },
        writeContract: async ({ functionName }: { functionName: string }) => {
          writes.push(functionName);
          return `0x${'22'.repeat(32)}`;
        },
      } as never,
      escrow: ESCROW,
      minPricePerGiBEpoch: 50n,
      acceptedTokens: [ESCROW],
    });
    return { intake, writes, deleted };
  };

  it('a deal cancelled while its blocks download is refused hard, with no approve or accept sent', async () => {
    const { intake, writes, deleted } = harness((state) => {
      state.status = 2; // no longer Open by the time the download finishes
    });
    expect(await intake.consider(offer)).toEqual({ accepted: false, reason: 'deal is not open' });
    expect(writes).toEqual([]);
    expect(deleted).toEqual([cid]);
  });

  it('a failed re-read refuses temporarily for a retry, still with nothing sent', async () => {
    const { intake, writes, deleted } = harness((state) => {
      state.readFails = true;
    });
    expect(await intake.consider(offer)).toMatchObject({
      accepted: false,
      reason: 'could not re-read the deal before accepting',
      code: 'accept',
    });
    expect(writes).toEqual([]);
    expect(deleted).toEqual([cid]);
  });

  it('a deal still Open after the download is approved and accepted as before', async () => {
    const { intake, writes, deleted } = harness(() => {});
    expect(await intake.consider(offer)).toMatchObject({ accepted: true });
    expect(writes).toEqual(['approve', 'acceptDeal']);
    expect(deleted).toEqual([]);
  });
});
