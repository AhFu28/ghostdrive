import { describe, it, expect, vi } from 'vitest';
import { ProviderService } from '../provider.js';

const ME = '0x1111111111111111111111111111111111111111';
const OTHER = '0x2222222222222222222222222222222222222222';
const TOKEN = '0x3333333333333333333333333333333333333333';

function harness(statuses: Map<bigint, number>, providers = new Map<bigint, string>()) {
  const state = { failWithdraw: false, dealReads: 0 };
  const writeContract = vi.fn(async () => {
    if (state.failWithdraw) throw new Error('withdraw reverted');
    return '0xhash';
  });
  const tuple = (status: number, provider: string) => [OTHER, provider, TOKEN, `0x${'00'.repeat(32)}`, 1n, 1n, 1n, 0n, 0n, 0n, 0n, 0n, 0, status, 0];
  const svc = new ProviderService({
    escrow: OTHER,
    publicClient: {
      readContract: async ({ functionName, args }: { functionName: string; args: [bigint] }) => {
        if (functionName === 'owed') return 5n;
        state.dealReads++;
        return tuple(statuses.get(args[0]) ?? 0, providers.get(args[0]) ?? ME);
      },
      waitForTransactionReceipt: async () => ({ status: 'success' }),
    },
    walletClient: { account: { address: ME }, writeContract },
    local: {},
    network: {},
    deals: [...statuses.keys()].map((dealId) => ({ dealId, cap: 'cap' })),
  } as never);
  const tick = () => (svc as unknown as { tick(): Promise<void> }).tick();
  return { svc, state, writeContract, tick };
}

describe('ProviderService terminal deals', () => {
  it('collects owed and forgets a closed deal instead of re-reading it every tick', async () => {
    const { svc, state, writeContract, tick } = harness(new Map([[1n, 3]]));
    await tick();
    expect(writeContract).toHaveBeenCalledTimes(1);
    expect(writeContract.mock.calls[0][0]).toMatchObject({ functionName: 'withdraw', args: [TOKEN] });
    expect(svc.dealIds).toEqual([]);
    const reads = state.dealReads;
    await tick();
    expect(state.dealReads).toBe(reads);
  });

  it('keeps a terminal deal when withdraw fails, then prunes it on retry', async () => {
    const { svc, state, tick } = harness(new Map([[1n, 2]]));
    state.failWithdraw = true;
    await tick();
    expect(svc.dealIds).toEqual([1n]);
    state.failWithdraw = false;
    await tick();
    expect(svc.dealIds).toEqual([]);
  });

  it('keeps open and active deals', async () => {
    const { svc, writeContract, tick } = harness(new Map([[1n, 0], [2n, 1]]), new Map([[2n, OTHER]]));
    await tick();
    expect(svc.dealIds).toEqual([1n, 2n]);
    expect(writeContract).not.toHaveBeenCalled();
  });
});
