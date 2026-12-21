import { describe, expect, it } from 'vitest';
import { RendezvousServer } from '../rendezvous.js';

describe('RendezvousServer eviction order', () => {
  it('a refused refresh keeps its place, so a new registration evicts the idle entry', () => {
    // Entry cost is 256 + key + peer + blob; the budget fits two small
    // entries but not a doubled one, and not a third without an eviction.
    const server = new RendezvousServer({} as never, 1_000_000, { budgetBytes: 800 });
    const blob = (n: number) => 'x'.repeat(n);
    expect(server.register('k', 'idle', blob(100), [], 0)).toBe(true);
    expect(server.register('k', 'fresh', blob(100), [], 50_000)).toBe(true);
    // Refreshing idle with a bigger blob is refused: fresh is too young to
    // evict. The restored idle entry keeps its old timestamp and place.
    expect(server.register('k', 'idle', blob(200), [], 100_000)).toBe(false);
    // A new registration now evicts idle (idle since t=0), not fresh.
    expect(server.register('k', 'new', blob(100), [], 105_000)).toBe(true);
    const ids = server.lookup('k', 'nobody', 105_000).map((e) => e.id).sort();
    expect(ids).toEqual(['fresh', 'new']);
  });
});
