import { describe, it, expect } from 'vitest';
import { RewardLedger, batchWeights, verifyBatch, PPM } from '../ledger.js';

describe('RewardLedger eligible', () => {
  it('a commitment in both pools is eligible once, service weight wins, batch verifies', async () => {
    const ledger = new RewardLedger();
    const c = 'commitment-both-pools';
    const pools = ledger as unknown as {
      used: Map<string, { job: string }>;
      services: Map<string, { weight: number; pool: string }>;
    };
    pools.used.set(c, { job: 'job-1' });
    pools.services.set(c, { weight: 10, pool: 'storage' });
    ledger.setScore(c, { qualityPpm: PPM, utilityPpm: PPM });
    expect(ledger.eligible()).toEqual([c]);
    const batch = ledger.computeBatch(1, 1000n, 0, 1000);
    expect(batch.allocations).toHaveLength(1);
    expect(batch.allocations[0]).toMatchObject({ commitment: c, weight: 10, amount: 1000n });
    await expect(verifyBatch(batch, batchWeights(batch))).resolves.toBeUndefined();
  });
});
