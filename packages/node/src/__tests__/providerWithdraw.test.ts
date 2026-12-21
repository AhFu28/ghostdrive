import { describe, expect, it } from 'vitest';
import { ProviderService } from '../provider.js';

describe('ProviderService pending withdraw', () => {
  it('retries on later ticks with no active deal until nothing is owed', async () => {
    const token = ('0x' + 'aa'.repeat(20)) as `0x${string}`;
    let owed = 10n;
    let attempts = 0;
    const svc = new ProviderService({
      publicClient: {
        readContract: async () => owed,
        waitForTransactionReceipt: async () => ({ status: 'success' }),
      },
      walletClient: {
        account: { address: ('0x' + '11'.repeat(20)) as `0x${string}` },
        chain: undefined,
        writeContract: async () => {
          attempts += 1;
          if (attempts === 1) throw new Error('rpc down');
          owed = 0n;
          return ('0x' + '22'.repeat(32)) as `0x${string}`;
        },
      },
      escrow: ('0x' + '33'.repeat(20)) as `0x${string}`,
      local: {},
      network: {},
      deals: [],
    } as never);
    (svc as unknown as { pendingWithdraw: Set<`0x${string}`> }).pendingWithdraw.add(token);
    await svc.tick();
    expect(attempts).toBe(1);
    expect(owed).toBe(10n);
    await svc.tick();
    expect(attempts).toBe(2);
    expect(owed).toBe(0n);
    await svc.tick();
    expect(attempts).toBe(2);
  });
});
