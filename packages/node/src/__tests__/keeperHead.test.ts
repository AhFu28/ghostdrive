import { afterEach, describe, expect, it, vi } from 'vitest';
import { ShardKeeper } from '../replacement.js';

const ME = '0x1111111111111111111111111111111111111111';
const PROVIDER = '0x2222222222222222222222222222222222222222';
const ESCROW = '0x3333333333333333333333333333333333333333';
const REGISTRY = '0x4444444444444444444444444444444444444444';
const TOKEN = '0x5555555555555555555555555555555555555555';

function fixture() {
  const counts = { getBlock: 0, getBlockNumber: 0 };
  let byTime = false;
  let failHead = false;
  const shards = [0, 1].map((index) => ({
    index, dealId: BigInt(7 + index), root: 'aa', segmentCount: 1,
    provider: { address: PROVIDER, endpoint: '/dns4/p.example/tcp/4001' },
  }));
  const set = {
    id: 'set-1', name: 'file.bin', layout: { k: 2, m: 1, segmentSize: 262144 },
    terms: { epochs: 10, epochBlocks: 4, pricePerGiBEpoch: 1000n, challenges: 2, token: TOKEN },
    deals: shards,
  };
  const keeper = new ShardKeeper({
    publicClient: {
      getBlock: async () => {
        counts.getBlock += 1;
        if (failHead) throw new Error('rpc down');
        return { number: 500n, timestamp: 2000n };
      },
      getBlockNumber: async () => { counts.getBlockNumber += 1; return 500n; },
      readContract: async ({ functionName }: { functionName: string }) => {
        if (functionName === 'deals') return [ME, PROVIDER, ESCROW, 'aa', 0n, 10n, 4n, 300n, 0n, 0n, 1n, 0n, 0n, 1];
        if (functionName === 'windowOf') return byTime ? [true, 0n, 3000n] : [false, 0n, 1000n];
        throw new Error('unexpected read ' + functionName);
      },
      waitForTransactionReceipt: async () => ({ status: 'success' }),
    },
    walletClient: { account: { address: ME }, chain: undefined, writeContract: async () => '0x' + 'ab'.repeat(32) },
    escrow: ESCROW, registry: REGISTRY, local: {}, network: {},
    sets: () => [set], canSpend: false, log: () => {}, onEvent: () => {},
    memory: () => ({ pendingCancels: [], extraDeals: [], refusedUntil: {} }),
    saveMemory: async () => {},
  } as never);
  const keep = (index: number) =>
    (keeper as unknown as { keep(s: unknown, sh: unknown): Promise<void> }).keep(set, shards[index]);
  return { counts, keep, setByTime: (v: boolean) => { byTime = v; }, setFailHead: (v: boolean) => { failHead = v; } };
}

afterEach(() => vi.restoreAllMocks());

describe('keeper shared chain head', () => {
  it('two active shards in one pass read the head once, by block and by time', async () => {
    let now = 1_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const { counts, keep, setByTime } = fixture();
    await keep(0);
    await keep(1);
    // On main each shard fetches the head itself: getBlockNumber would be 2
    // for the block-based window, and getBlock 2 more for the time-based one.
    expect(counts).toEqual({ getBlock: 1, getBlockNumber: 0 });
    setByTime(true);
    await keep(0);
    expect(counts).toEqual({ getBlock: 1, getBlockNumber: 0 });
    now += 16_000;
    await keep(0);
    expect(counts.getBlock).toBe(2);
  });

  it('a failed head read is not cached', async () => {
    const { counts, keep, setFailHead } = fixture();
    setFailHead(true);
    await expect(keep(0)).rejects.toThrow('rpc down');
    setFailHead(false);
    await keep(0);
    expect(counts.getBlock).toBe(2);
    await keep(1);
    expect(counts.getBlock).toBe(2);
  });
});
