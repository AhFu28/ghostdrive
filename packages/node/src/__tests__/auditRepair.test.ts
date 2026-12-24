import { describe, expect, it } from 'vitest';
import { repairFailedBlocks } from '../api.js';

const tick = () => new Promise((resolve) => setTimeout(resolve, 20));

describe('audit repair concurrency', () => {
  it('fetches eight at a time and partitions repaired/unrepaired in order', async () => {
    const failed = Array.from({ length: 16 }, (_, i) => 'cid-' + i);
    let started = 0;
    let inFlight = 0;
    let peak = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const reader = {
      get: async (cid: string) => {
        started += 1;
        inFlight += 1;
        peak = Math.max(peak, inFlight);
        await gate;
        inFlight -= 1;
        const i = Number(cid.slice(4));
        if (i === 3) throw new Error('dead block');
        return i % 2 === 0 ? new Uint8Array([i]) : undefined;
      },
    };
    const pending = repairFailedBlocks(reader, failed);
    await tick();
    // On main the repair loop is sequential: exactly one fetch has started
    // while the gate is held, each dead block paying its full deadline.
    expect(started).toBe(8);
    expect(peak).toBe(8);
    release();
    const { repaired, unrepaired } = await pending;
    expect(started).toBe(16);
    expect(peak).toBe(8);
    expect(repaired).toEqual(failed.filter((_, i) => i % 2 === 0));
    expect(unrepaired).toEqual(failed.filter((_, i) => i % 2 === 1));
  });

  it('an empty failed list fetches nothing', async () => {
    let calls = 0;
    const reader = { get: async () => { calls += 1; return undefined; } };
    expect(await repairFailedBlocks(reader, [])).toEqual({ repaired: [], unrepaired: [] });
    expect(calls).toBe(0);
  });
});
