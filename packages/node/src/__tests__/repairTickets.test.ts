import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Identity, signRepairTicket, type RepairTicketBody } from '@ghostdrive/protocol';
import { describe, expect, it } from 'vitest';
import { acceptTicket, readTickets, RepairWatcher } from '../repair.js';

const addr = (n: number) => '0x' + n.toString(16).padStart(40, '0');

async function fixture() {
  const dir = await mkdtemp(join(tmpdir(), 'ghostdrive-tickets-'));
  const owner = await Identity.generate();
  const delegate = addr(9);
  const body: RepairTicketBody = {
    v: 1, chainId: 31337, escrow: addr(1), registry: addr(2), vault: addr(3),
    budgetId: 'ab'.repeat(32), owner: addr(4), setId: 'set-1', name: 'file.bin',
    layout: { k: 2, m: 1, segmentSize: 262144 },
    shards: [{ index: 0, root: 'cd'.repeat(32), segmentCount: 3, dealId: '7', provider: addr(5), endpoint: '/dns4/p.example/tcp/4001' }],
    terms: { epochs: 4, epochBlocks: 100, pricePerGiBEpoch: '1000', challenges: 2, token: addr(6) },
    rootsHash: 'ef'.repeat(32), delegates: [delegate],
    expiresAt: Date.now() + 3_600_000, graceMs: 60_000, issuedAt: Date.now(),
  };
  const ticket = await signRepairTicket(owner, body);
  return { dir, file: join(dir, 'repair-tickets.json'), delegate, ticket };
}

describe('repair-tickets.json damage', () => {
  it('a missing file is still no tickets, and a valid ticket round-trips', async () => {
    const { dir, delegate, ticket } = await fixture();
    expect(await readTickets(dir)).toEqual([]);
    expect(await acceptTicket(dir, ticket, delegate)).toEqual({ accepted: true });
    const held = await readTickets(dir);
    expect(held).toHaveLength(1);
    expect(held[0]!.ticket.body.setId).toBe('set-1');
  });

  it('a truncated file is refused and left byte-identical, not overwritten with only the new ticket', async () => {
    const { dir, file, delegate, ticket } = await fixture();
    const damaged = '[{"ticket":{"body":{"setId":"old"';
    await writeFile(file, damaged);
    // On main readTickets swallows the parse failure as [], so this accept
    // succeeds and rewrites the file holding only the new ticket.
    await expect(acceptTicket(dir, ticket, delegate)).rejects.toThrow(/repair-tickets\.json.*damaged/);
    expect(await readFile(file, 'utf8')).toBe(damaged);
    await expect(readTickets(dir)).rejects.toThrow(/damaged/);
  });

  it('non-array JSON is refused instead of exploding later', async () => {
    const { dir, file } = await fixture();
    await writeFile(file, '{"setId":"old"}');
    await expect(readTickets(dir)).rejects.toThrow(/not a list of tickets/);
    expect(await readFile(file, 'utf8')).toBe('{"setId":"old"}');
  });

  it('the watcher logs the damage, resolves, and leaves the file untouched', async () => {
    const { dir, file } = await fixture();
    const damaged = '[{"ticket":';
    await writeFile(file, damaged);
    const logs: string[] = [];
    const watcher = new RepairWatcher({ repoPath: dir, walletClient: { account: { address: addr(9) } }, log: (m: string) => logs.push(m) } as never);
    await (watcher as unknown as { refresh(): Promise<void> }).refresh();
    expect(logs.some((m) => m.includes('damaged'))).toBe(true);
    expect(await readFile(file, 'utf8')).toBe(damaged);
  });
});
