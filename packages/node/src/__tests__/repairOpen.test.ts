import { describe, expect, it } from 'vitest';
import { openRepair } from '../repair.js';

const OWNER = '0x1111111111111111111111111111111111111111';
const PROVIDER = '0x2222222222222222222222222222222222222222';
const OTHER = '0x3333333333333333333333333333333333333333';
const TOKEN = '0x4444444444444444444444444444444444444444';
const VAULT = '0x5555555555555555555555555555555555555555';
const ESCROW = '0x6666666666666666666666666666666666666666';
const REGISTRY = '0x7777777777777777777777777777777777777777';
const ZERO = '0x0000000000000000000000000000000000000000';
const BUDGET_ID = '0x' + 'ab'.repeat(32);
const ROOT = 'cd'.repeat(32);
const EXPIRES = Math.floor(Date.now() / 1000) + 86_400;

function harness() {
  let sends = 0;
  const state: { existing: readonly unknown[] | null } = { existing: null };
  const set = {
    name: 'file',
    layout: { data: 1, parity: 0 },
    deals: [{ index: 0, dealId: 1n, provider: { address: PROVIDER, endpoint: 'https://provider.example' } }],
    terms: { epochs: 10n, epochBlocks: 100n, pricePerGiBEpoch: 1000n, token: TOKEN, stake: '0', challenges: 0 },
  };
  const publicClient = {
    readContract: async ({ functionName, args }: { functionName: string; args?: readonly unknown[] }) => {
      if (functionName === 'deals') return [0n, 0n, 0n, '0x' + ROOT, 1024n];
      if (functionName === 'budgetId') return BUDGET_ID;
      if (functionName === 'budgets') return state.existing ?? [ZERO, TOKEN, '0x' + '00'.repeat(32), 0n, 0n, 0n, 0n, false, false];
      if (functionName === 'isDelegate') return String(args?.[1]).toLowerCase() === PROVIDER;
      throw new Error('unexpected read ' + functionName);
    },
  };
  const walletClient = {
    account: { address: OWNER },
    chain: undefined,
    writeContract: async () => { sends++; return '0x' + 'ef'.repeat(32); },
  };
  const open = () => openRepair({
    publicClient: publicClient as never,
    walletClient: walletClient as never,
    chainId: 1,
    vault: VAULT as never,
    escrow: ESCROW as never,
    registry: REGISTRY as never,
    setId: 'set-1',
    name: 'file',
    set: set as never,
    amount: 5000n,
    expiresAt: EXPIRES,
    extraDelegates: [OTHER],
    send: async (fn) => fn(),
  });
  return { state, open, sends: () => sends, reset: () => { sends = 0; } };
}

describe('openRepair with a budget already on chain', () => {
  it('with no existing budget it approves and opens exactly as before', async () => {
    const h = harness();
    const r = await h.open();
    expect(h.sends()).toBe(2);
    expect(r.amount).toBe('5000');
    expect(r.expiresAt).toBe(EXPIRES);
  });

  it('adopts the budget it already funded, with no transactions', async () => {
    const h = harness();
    const first = await h.open(); // learn this repair's rootsHash, as the crashed run computed it
    h.state.existing = [OWNER, TOKEN, '0x' + first.body.rootsHash.replace(/^0x/, ''), BigInt(EXPIRES + 3600), 10n, 1000n, 777n, false, false];
    h.reset();
    const r = await h.open();
    expect(h.sends()).toBe(0);
    expect(r.amount).toBe('777'); // the chain balance, not the amount asked for again
    expect(r.expiresAt).toBe(EXPIRES + 3600);
    expect(r.budgetId).toBe(BUDGET_ID);
    expect(r.delegates).toEqual([PROVIDER]); // OTHER is not a delegate of the existing budget
  });

  it('refuses a mismatched existing budget before any transaction', async () => {
    const h = harness();
    h.state.existing = [OWNER, TOKEN, '0x' + '00'.repeat(32), BigInt(EXPIRES + 3600), 10n, 1000n, 777n, false, false];
    await expect(h.open()).rejects.toThrow(/already exists/);
    expect(h.sends()).toBe(0);
  });
});
