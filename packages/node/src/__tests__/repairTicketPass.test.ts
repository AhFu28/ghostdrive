import { describe, expect, it } from 'vitest';
import { deliverTicket, refreshTicket } from '../repair.js';

const P = '0x2222222222222222222222222222222222222222';
const ESCROW = '0x4444444444444444444444444444444444444444';
const tick = () => new Promise((resolve) => setTimeout(resolve, 20));

describe('repair ticket pass guard', () => {
  it('an overlapping deliver or refresh on the same record returns false without touching it', async () => {
    const shard = { index: 0, dealId: '7', provider: P, endpoint: 'ep' };
    const ticket = { body: { shards: [shard], issuedAt: 1 }, signature: 'sig' };
    const r = { exited: false, body: ticket.body, ticket, sentTo: [] as string[] };
    let sends = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const send = async () => { sends += 1; await gate; return { accepted: true }; };

    const first = deliverTicket(r as never, {} as never, send);
    await tick();
    expect(sends).toBe(1);

    // The next daemon tick overlaps the gated pass. On main this second
    // deliver sends again, and the refresh replaces the ticket mid-deliver
    // so the first pass's closing sentTo write resurrects the old sent list
    // over the new body.
    expect(await deliverTicket(r as never, {} as never, send)).toBe(false);
    expect(sends).toBe(1);
    const publicClient = {
      readContract: async () => [P, P, 0n, '0x' + '11'.repeat(32), 1n, 0n],
    };
    const set = { deals: [{ index: 0, dealId: 8n, provider: { address: P }, endpoint: 'ep' }] };
    expect(await refreshTicket(r as never, publicClient as never, ESCROW as never, set as never)).toBe(false);
    expect(r.ticket).toBe(ticket);
    expect(r.sentTo).toEqual([]);

    release();
    expect(await first).toBe(true);
    expect(r.sentTo).toEqual([P]);

    // The guard is released once the pass ends: a later pass runs normally.
    r.sentTo = [];
    expect(await deliverTicket(r as never, {} as never, send)).toBe(true);
    expect(sends).toBe(2);
    expect(r.sentTo).toEqual([P]);
  });
});
