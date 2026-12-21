import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { releaseOnDisconnect } from '../relayReservations.js';

const peer = (id: string) => ({ toString: () => id });

function fakeLibp2p() {
  const gone = peer('gone');
  const back = peer('back');
  const here = peer('here');
  const cleared: string[] = [];
  const entry = (id: string) => ({ signal: { clear: () => cleared.push(id) } });
  const table = new Map([[gone, entry('gone')], [back, entry('back')], [here, entry('here')]]);
  const connected = new Set<object>([here]);
  const libp2p = new EventTarget() as EventTarget & Record<string, unknown>;
  libp2p.services = { relay: { reservations: table } };
  libp2p.getConnections = (p: object) => (connected.has(p) ? [{}] : []);
  return { libp2p, table, connected, cleared, gone, back, here };
}

describe('releaseOnDisconnect', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('releases a reservation left behind before the watcher started, after the grace', () => {
    const { libp2p, table, connected, cleared, gone, back, here } = fakeLibp2p();
    const stop = releaseOnDisconnect(libp2p as never, 60_000);
    // 'back' reconnects inside the grace; 'here' was connected all along.
    connected.add(back);
    libp2p.dispatchEvent(new CustomEvent('peer:connect', { detail: back }));
    vi.advanceTimersByTime(59_999);
    expect(table.has(gone)).toBe(true);
    vi.advanceTimersByTime(1);
    expect(table.has(gone)).toBe(false);
    expect(cleared).toEqual(['gone']);
    expect(table.has(back)).toBe(true);
    expect(table.has(here)).toBe(true);
    stop();
  });
});
