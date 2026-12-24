import { describe, expect, it } from 'vitest';
import { deliverTicket } from '../repair.js';

const addr = (n: number) => '0x' + String(n).padStart(40, '0');
const tick = () => new Promise((resolve) => setTimeout(resolve, 20));

function record(shards: { provider: string; endpoint: string }[], sentTo: string[] = []) {
  const body = { shards };
  return {
    exited: false,
    delegates: [...new Set(shards.map((s) => s.provider))],
    body,
    ticket: { body, signature: 'sig' },
    sentTo,
  };
}

describe('repair ticket delivery concurrency', () => {
  it('starts four delegates at once, never more, and delivers to all six', async () => {
    const shards = Array.from({ length: 6 }, (_, i) => ({ provider: addr(i + 1), endpoint: 'ep' + i }));
    const r = record(shards);
    let started = 0;
    let inFlight = 0;
    let peak = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const send = async () => {
      started += 1;
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await gate;
      inFlight -= 1;
      return { accepted: true };
    };
    const pending = deliverTicket(r as never, {} as never, send);
    await tick();
    // On main the sends are sequential: exactly one has started while gated,
    // so one offline delegate delays every later one by its full timeout.
    expect(started).toBe(4);
    expect(peak).toBe(4);
    release();
    expect(await pending).toBe(true);
    expect(started).toBe(6);
    expect(peak).toBe(4);
    expect(new Set(r.sentTo)).toEqual(new Set(shards.map((s) => s.provider)));
  });

  it('attempts a failing multi-shard provider once, isolates it, and skips already-sent', async () => {
    const a = addr(1);
    const b = addr(2);
    const c = addr(3);
    const r = record([
      { provider: a, endpoint: 'epA' },
      { provider: a, endpoint: 'epA' },
      { provider: a, endpoint: 'epA' },
      { provider: b, endpoint: 'epB' },
      { provider: c, endpoint: 'epC' },
    ], [c]);
    const attempts: string[] = [];
    const send = async (endpoint: string) => {
      attempts.push(endpoint);
      if (endpoint === 'epA') throw new Error('offline');
      return { accepted: true };
    };
    expect(await deliverTicket(r as never, {} as never, send)).toBe(true);
    // On main epA is attempted three times, once per shard it holds.
    expect(attempts.filter((e) => e === 'epA')).toHaveLength(1);
    expect(attempts.filter((e) => e === 'epB')).toHaveLength(1);
    expect(attempts).not.toContain('epC');
    expect(new Set(r.sentTo)).toEqual(new Set([b, c]));
  });
});
