import { describe, expect, it, vi } from 'vitest';
import { openRepair } from '../repair.js';

const addr = (n: number) => `0x${n.toString(16).padStart(40, '0')}` as `0x${string}`;
const extra = addr(999);

function options(providers: number, send: ReturnType<typeof vi.fn>) {
  const deals = Array.from({ length: providers }, (_, i) => ({
    index: i,
    dealId: BigInt(i + 1),
    provider: { address: addr(i + 1), endpoint: 'x' },
  }));
  return {
    publicClient: {
      readContract: async ({ functionName }: { functionName: string }) =>
        functionName === 'deals' ? [addr(1), addr(2), addr(3), `0x${'11'.repeat(32)}`, 1n] : `0x${'22'.repeat(32)}`,
    },
    walletClient: { account: { address: addr(777) }, chain: undefined, writeContract: async () => `0x${'33'.repeat(32)}` },
    send,
    escrow: addr(600),
    repairEscrow: addr(601),
    fileId: `0x${'44'.repeat(32)}`,
    cid: 'cid',
    set: {
      layout: {},
      terms: { epochs: 1n, epochBlocks: 1n, pricePerGiBEpoch: 1n, stake: 0n, challenges: 1, token: addr(500) },
      deals,
    },
    budget: 10n,
    extraDelegates: [extra],
  } as never;
}

describe('openRepair named delegate cap', () => {
  it('refuses before sending when 16 providers would drop the named delegate', async () => {
    const send = vi.fn(async (fn: () => Promise<unknown>) => fn());
    await expect(openRepair(options(16, send))).rejects.toThrow(/16-delegate cap/);
    expect(send).not.toHaveBeenCalled();
  });

  it('keeps the named delegate with 15 providers', async () => {
    const send = vi.fn(async (fn: () => Promise<unknown>) => fn());
    const result = await openRepair(options(15, send));
    expect(result.delegates).toHaveLength(16);
    expect(result.delegates).toContain(extra);
    expect(send).toHaveBeenCalledTimes(2);
  });
});
