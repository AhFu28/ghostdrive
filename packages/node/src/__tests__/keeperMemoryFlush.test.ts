import { describe, expect, it } from 'vitest';
import { ShardKeeper, type KeeperMemory } from '../replacement.js';

const OWNER = '0x1111111111111111111111111111111111111111';
const PROVIDER = '0x2222222222222222222222222222222222222222';
const TOKEN = '0x4444444444444444444444444444444444444444';
const ESCROW = '0x6666666666666666666666666666666666666666';
const REGISTRY = '0x7777777777777777777777777777777777777777';

function keeper(saveMemory: (m: KeeperMemory) => Promise<void>): ShardKeeper {
  return new ShardKeeper({
    publicClient: {
      // deals(): [owner, provider, token, root, segments, epochs, price, stake, start, end, settled, ?, ?, status]
      readContract: async () => [OWNER, PROVIDER, TOKEN, '0x' + 'cd'.repeat(32), 1n, 10n, 100n, 0n, 1n, 1n, 0n, 0n, 1, 4], // status 4 = Cancelled
    },
    walletClient: { account: { address: OWNER }, chain: undefined },
    escrow: ESCROW,
    registry: REGISTRY,
    node: {},
    sets: [],
    memory: {
      refusedUntil: {},
      walletsSpent: {},
      pendingCancels: [{ dealId: '7', setId: 'set-1', index: 0, provider: PROVIDER }],
    },
    saveMemory,
  } as never);
}

describe('keeper memory flush', () => {
  it('a tick does not settle a pending cancel until its memory save lands', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const saved: KeeperMemory[] = [];
    const k = keeper(async (m) => { saved.push(m); await gate; });
    let settled = false;
    const ticking = k.tick().then(() => { settled = true; });
    await new Promise((r) => setTimeout(r, 50));
    expect(settled).toBe(false); // the deletion is not durable yet, so the pass must not move on
    release();
    await ticking;
    expect(settled).toBe(true);
    expect(saved.at(-1)?.pendingCancels ?? []).toEqual([]);
    expect(k.memory().pendingCancels ?? []).toEqual([]);
  });

  it('a rejecting memory save is swallowed and the tick still completes', async () => {
    const k = keeper(async () => { throw new Error('owner lock timeout'); });
    await k.tick();
    expect(k.memory().pendingCancels ?? []).toEqual([]);
  });
});
