import { describe, expect, it } from 'vitest';
import { ProviderService } from '../provider.js';

const OWNER = '0x1111111111111111111111111111111111111111';
const PROVIDER = '0x2222222222222222222222222222222222222222';
const TOKEN = '0x3333333333333333333333333333333333333333';
const ESCROW = '0x4444444444444444444444444444444444444444';
const ROOT = '0x' + 'ab'.repeat(32);

// Three plain shard blocks (k=1, m=0, one data block per stripe), served from a
// three-CID replica. The counting stores return nothing: any repair attempt is
// visible in the counts, and a due epoch's repair fails inside tick's catch.
function fixture(proven: boolean, timestamp: bigint) {
  const counts = { local: 0, network: 0 };
  const store = (key: 'local' | 'network') => ({
    get: async () => {
      counts[key]++;
      return undefined;
    },
    put: async () => {},
    has: async () => false,
    delete: async () => {},
    keys: async () => [],
  });
  const layout = {
    v: 1,
    k: 1,
    m: 0,
    stripes: ['plain-a', 'plain-b', 'plain-c'].map((cid) => ({ data: [cid], sizes: [3], parity: [] })),
  };
  const service = new ProviderService({
    publicClient: {
      readContract: async ({ functionName }: { functionName: string }) => {
        if (functionName === 'deals')
          return [OWNER, PROVIDER, TOKEN, ROOT, 3n, 10n, 1000n, 0n, 100n, 0n, 0n, 0n, 0n, 1, 1];
        if (functionName === 'windowOf') return [true, 1000n, 11000n];
        if (functionName === 'proven') return proven;
        throw new Error('unexpected read ' + functionName);
      },
      getBlock: async () => ({ timestamp }),
      getBlockNumber: async () => timestamp,
    },
    walletClient: { account: { address: PROVIDER } },
    escrow: ESCROW,
    local: store('local'),
    network: store('network'),
    deals: async () => [{ dealId: 7n, layout, index: 0, replica: { v: 1, cids: ['rep-a', 'rep-b', 'rep-c'] } }],
  } as never);
  return { service, counts };
}

describe('provider proven skip', () => {
  it('does not touch the blockstore when the current epoch is already proven', async () => {
    // origin 1000, epochBlocks 1000, now 3500: epoch 2's window is open.
    const { service, counts } = fixture(true, 3500n);
    await service.tick();
    expect(counts).toEqual({ local: 0, network: 0 });
    // proofCosts is still recorded on the Active pass, so the gas runway stays current.
    expect(service.commitments()).toEqual([{ dealId: 7n, epochSeconds: 1000, challenges: 1 }]);
  });

  it('still runs repair when the current epoch is not proven', async () => {
    const { service, counts } = fixture(false, 3500n);
    await service.tick();
    expect(counts.local).toBeGreaterThan(0);
    expect(counts.network).toBeGreaterThan(0);
  });

  it('does not touch the blockstore before the window opens', async () => {
    const { service, counts } = fixture(false, 900n);
    await service.tick();
    expect(counts).toEqual({ local: 0, network: 0 });
    expect(service.commitments()).toHaveLength(1);
  });
});
