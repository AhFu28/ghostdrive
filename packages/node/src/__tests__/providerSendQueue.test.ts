import { describe, expect, it } from 'vitest';
import { serialized } from '../accountQueue.js';
import { ProviderService } from '../provider.js';
import { restakeTo } from '../providerStake.js';

const ME = '0x2222222222222222222222222222222222222222';
const TOKEN = '0x3333333333333333333333333333333333333333';
const ESCROW = '0x4444444444444444444444444444444444444444';
const REGISTRY = '0x5555555555555555555555555555555555555555';
const HASH = '0x' + 'ab'.repeat(32);

const tick = () => new Promise((resolve) => setTimeout(resolve, 20));

// Hold the per-account nonce queue the way another subsystem's in-flight send
// would, then prove this send does not start until the queue is released.
// On main both sends below write immediately, racing the held send for a nonce.
async function heldQueue(): Promise<() => Promise<void>> {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const held = serialized(ME, () => gate);
  await tick();
  return async () => { release(); await held; };
}

describe('provider send queue', () => {
  it('withdraw waits behind another send on the same account', async () => {
    let writes = 0;
    const service = new ProviderService({
      publicClient: {
        readContract: async () => 5n,
        waitForTransactionReceipt: async () => ({ status: 'success' }),
      },
      walletClient: {
        account: { address: ME },
        chain: undefined,
        writeContract: async () => { writes += 1; return HASH; },
      },
      escrow: ESCROW,
      registry: REGISTRY,
      local: {},
      network: {},
      deals: [],
    } as never);
    const release = await heldQueue();
    const pending = service.withdraw(TOKEN as never);
    await tick();
    expect(writes).toBe(0);
    await release();
    expect(await pending).toBe(5n);
    expect(writes).toBe(1);
  });

  it('restake waits behind another send on the same account', async () => {
    let writes = 0;
    const opts = {
      publicClient: {
        readContract: async ({ functionName }: { functionName: string }) => {
          if (functionName === 'MIN_STAKE') return 100n;
          if (functionName === 'SLASH_BPS') return 0n;
          if (functionName === 'providerOf') return { stake: 0n, registeredAt: 1n, exitAt: 0n };
          if (functionName === 'TOKEN') return TOKEN;
          if (functionName === 'balanceOf') return 10_000n;
          if (functionName === 'allowance') return 10_000n;
          throw new Error('unexpected read ' + functionName);
        },
        waitForTransactionReceipt: async () => ({ status: 'success' }),
      },
      walletClient: {
        account: { address: ME },
        chain: undefined,
        writeContract: async () => { writes += 1; return HASH; },
      },
      registry: REGISTRY,
    };
    const release = await heldQueue();
    const pending = restakeTo(opts as never, ['unlisted']);
    await tick();
    expect(writes).toBe(0);
    await release();
    expect((await pending).sent).toBe(125n);
    expect(writes).toBe(1);
  });
});
