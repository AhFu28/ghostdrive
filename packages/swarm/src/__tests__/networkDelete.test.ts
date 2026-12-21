import { describe, expect, it } from 'vitest';
import { MemoryBlockstore } from '@ghostdrive/protocol';
import { NetworkBlockstore } from '../networkBlockstore.js';
import { blockIds, simSwarm } from './simSwarm.js';

const BLOCK = 262_144;
const slow = { rttMs: 200, bytesPerSec: 50_000_000, dialMs: 10 };

describe('delete while fetching', () => {
  it('reader resolves but block is not cached or announced again', async () => {
    const sim = simSwarm([slow], BLOCK);
    const local = new MemoryBlockstore();
    const net = new NetworkBlockstore(sim.node, local, sim.exchange, { provide: true, timeoutMs: 15_000 });
    const cid = blockIds(1)[0]!;
    const reading = net.get(cid);
    await new Promise((r) => setTimeout(r, 50));
    await net.delete(cid);
    expect(await reading).toBeDefined();
    expect(await local.has(cid)).toBe(false);
    expect(sim.node.announced).not.toContain(cid);
  });
});
