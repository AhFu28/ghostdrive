// SPDX-License-Identifier: Apache-2.0
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { KeyRing, repairBudgetId, repairRootsHash, signRepairTicket, type RepairTicketBody } from '@ghostdrive/protocol';
import { acceptTicket, loadTickets, writeTickets } from '../repair.js';

const MNEMONIC = 'legal winner thank year wave sausage worth useful legal winner thank yellow';
const DELEGATE = '0xde1e6a7ede1e6a7ede1e6a7ede1e6a7ede1e6a7e';
const OWNER = '0x00000000000000000000000000000000000000e3';
const VAULT_A = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const VAULT_B = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';

async function body(vault: string, issuedAt: number, expiresAt: number): Promise<RepairTicketBody> {
  const shards = [0, 1, 2].map((index) => ({
    index,
    root: '0x' + String(index + 1).repeat(64),
    segmentCount: 4,
    dealId: String(index + 1),
  }));
  return {
    v: 1,
    chainId: 31337,
    escrow: '0x00000000000000000000000000000000000000e1',
    registry: '0x00000000000000000000000000000000000000e2',
    vault,
    budgetId: await repairBudgetId(OWNER, 'set-1'),
    owner: OWNER,
    setId: 'set-1',
    name: 'photos',
    layout: { k: 2, m: 1, blockSize: 1024 } as never,
    shards,
    terms: { epochs: 10, epochBlocks: 100, pricePerGiBEpoch: '100', stakePerGiB: '1000' } as never,
    rootsHash: await repairRootsHash(shards),
    delegates: [DELEGATE],
    expiresAt,
    graceMs: 60_000,
    issuedAt,
  } as RepairTicketBody;
}

describe('acceptTicket with a different vault', () => {
  it('an expired stored ticket does not block a newer ticket from another vault', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'gd-repair-'));
    const ring = await KeyRing.fromMnemonic(MNEMONIC);
    const now = Math.floor(Date.now() / 1000);
    const old = await signRepairTicket(ring, await body(VAULT_A, now - 7200, now - 3600));
    await writeTickets(dir, [{ ticket: old, current: {} }]);
    const fresh = await signRepairTicket(ring, await body(VAULT_B, now, now + 3600));
    const result = await acceptTicket(dir, fresh, DELEGATE);
    expect(result.accepted).toBe(true);
    const held = await loadTickets(dir);
    expect(held).toHaveLength(1);
    expect(held[0].ticket.body.vault).toBe(VAULT_B);
  });

  it('a live stored ticket still blocks a ticket from another vault', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'gd-repair-'));
    const ring = await KeyRing.fromMnemonic(MNEMONIC);
    const now = Math.floor(Date.now() / 1000);
    const old = await signRepairTicket(ring, await body(VAULT_A, now - 60, now + 3600));
    await writeTickets(dir, [{ ticket: old, current: {} }]);
    const fresh = await signRepairTicket(ring, await body(VAULT_B, now, now + 3600));
    const result = await acceptTicket(dir, fresh, DELEGATE);
    expect(result.accepted).toBe(false);
    const held = await loadTickets(dir);
    expect(held[0].ticket.body.vault).toBe(VAULT_A);
  });
});
