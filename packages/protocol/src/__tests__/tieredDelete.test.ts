import { describe, expect, it } from 'vitest';
import { MemoryBlockstore, TieredBlockstore } from '../blockstore.js';

describe('TieredBlockstore.delete', () => {
  it('rejects when a cold tier delete fails, after deleting the hot tier', async () => {
    const hot = new MemoryBlockstore(); const data = new TextEncoder().encode('gone?'); const cid = await hot.put(data);
    const cold = new MemoryBlockstore(); await cold.put(data);
    const realDelete = cold.delete.bind(cold); let attempted = false;
    cold.delete = async () => { attempted = true; throw new Error('cold delete failed'); };
    const tiered = new TieredBlockstore([hot, cold]);
    await expect(tiered.delete(cid)).rejects.toBeInstanceOf(AggregateError);
    expect(attempted).toBe(true);
    expect(await hot.has(cid)).toBe(false);
    expect(await cold.has(cid)).toBe(true);
    cold.delete = realDelete;
    await expect(tiered.delete(cid)).resolves.toBeUndefined();
    expect(await tiered.has(cid)).toBe(false);
  });
});
