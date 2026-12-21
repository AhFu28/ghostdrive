import { describe, expect, it } from 'vitest';
import { StorageLedger } from '../storageQuota.js';

describe('StorageLedger needBytes on a refused tier move', () => {
  it('reports the moved bytes for a refused cold-to-hot move', () => {
    const ledger = new StorageLedger({ freeBytes: 100 });
    ledger.grant('owner', 10_000, 'ref-cold', { tier: 'cold' });
    expect(ledger.admit('owner', [{ cid: 'cid-move', size: 4600 }], 'cold').ok).toBe(true);
    const refused = ledger.admit('owner', [{ cid: 'cid-move', size: 4600 }], 'hot');
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.needBytes).toBe(4600);
  });

  it('adds moved bytes to new bytes in needBytes', () => {
    const ledger = new StorageLedger({ freeBytes: 100 });
    ledger.grant('owner', 10_000, 'ref-cold', { tier: 'cold' });
    expect(ledger.admit('owner', [{ cid: 'cid-move', size: 4500 }], 'cold').ok).toBe(true);
    const refused = ledger.admit(
      'owner',
      [
        { cid: 'cid-move', size: 4500 },
        { cid: 'cid-new', size: 100 },
      ],
      'hot',
    );
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.needBytes).toBe(4600);
  });
});
