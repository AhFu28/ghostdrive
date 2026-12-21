import { describe, expect, it } from 'vitest';
import { Identity } from '../identity.js';
import { RewardLedger } from '../ledger.js';
import { receiptHash, type EvidenceReceipt, type ReceiptBody, type ReceiptEvent } from '../receiptChain.js';
import { signObject } from '../signed.js';

describe('RewardLedger consent violations', () => {
  it('records one evidence entry when the same signed chain is ingested twice', async () => {
    const operator = await Identity.fromSeed(new Uint8Array(32).fill(7));
    const commitment = 'commitment-1';
    const events: ReceiptEvent[] = ['admitted', 'job_started', 'applied'];
    const chain: EvidenceReceipt[] = [];
    let prev: string | null = null;
    for (const [seq, event_type] of events.entries()) {
      const body: ReceiptBody = {
        schema: 'receipt_v1',
        seq,
        prev,
        contribution_commitment: commitment,
        consent_policy_hash: 'policy-1',
        processing_mode: 'controlled',
        model_manifest_hash: 'model-1',
        job_id: 'job-1',
        dataset_root: 'dataset-1',
        event_type,
        sample_count_commitment: 'samples-1',
        checkpoint_before: 'checkpoint-before',
        checkpoint_after: 'checkpoint-after',
        timestamp_start: 2_000,
        timestamp_end: 2_001,
        nonce: `nonce-${seq}`,
      };
      const receipt = await signObject(operator, 'receipt_v1', body);
      chain.push(receipt);
      prev = await receiptHash(receipt);
    }

    const ledger = new RewardLedger({ revokedAt: new Map([[commitment, 1_000]]) });
    await ledger.ingest(chain, operator.ghostId);
    await ledger.ingest(chain, operator.ghostId);

    expect(ledger.consentViolations).toEqual([
      {
        commitment,
        operator: operator.ghostId,
        job: 'job-1',
        startedAt: 2_000,
        revokedAt: 1_000,
      },
    ]);
  });
});
