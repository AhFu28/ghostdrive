import { describe, expect, it, vi } from 'vitest';
import { upgradeDirect } from './streams.js';

const peer = { toString: () => '12D3peer' } as never;
function node(conns: { limits: unknown }[], addrs: string[]) {
  const dial = vi.fn(async () => undefined);
  return {
    dial,
    getConnections: () => conns.map((c) => ({ ...c, status: 'open' })),
    peerStore: { get: async () => ({ addresses: addrs.map((a) => ({ multiaddr: { toString: () => a } })) }) },
  } as never as Parameters<typeof upgradeDirect>[0] & { dial: typeof dial };
}

describe('reaching a relayed peer directly after first contact', () => {
  it('tries its WebRTC address once per few minutes, and not when a direct connection is already open', async () => {
    const n = node([{ limits: { bytes: 1 } }], ['/dns4/relay/tcp/443/wss/p2p/R/p2p-circuit/webrtc/p2p/P', '/dns4/relay/tcp/443/wss/p2p/R/p2p-circuit/p2p/P']);
    expect(upgradeDirect(n, peer, 1_000)).toBe(true);
    await vi.waitFor(() => expect((n as unknown as { dial: ReturnType<typeof vi.fn> }).dial).toHaveBeenCalledTimes(1));
    const dialed = ((n as unknown as { dial: ReturnType<typeof vi.fn> }).dial.mock.calls[0]![0] as { toString(): string }[]).map((m) => m.toString());
    expect(dialed).toEqual(['/dns4/relay/tcp/443/wss/p2p/R/p2p-circuit/webrtc/p2p/P']);
    expect(upgradeDirect(n, peer, 2_000)).toBe(false);
    expect(upgradeDirect(n, peer, 1_000 + 5 * 60_000 + 1)).toBe(true);
    const direct = node([{ limits: undefined }], ['/webrtc']);
    expect(upgradeDirect(direct, { toString: () => 'other' } as never, 1_000)).toBe(false);
  });

  it('refuses an invalid clock without recording it, and a future stamp is stale', () => {
    const n = node([{ limits: { bytes: 1 } }], ['/webrtc']);
    const p = (id: string) => ({ toString: () => id }) as never;
    for (const [i, bad] of [NaN, Infinity, -1].entries()) {
      expect(upgradeDirect(n, p('bad' + i), bad)).toBe(false);
      expect(upgradeDirect(n, p('bad' + i), 1_000)).toBe(true);
    }
    expect(upgradeDirect(n, p('stepped'), 100_000)).toBe(true);
    expect(upgradeDirect(n, p('stepped'), 1_000)).toBe(true);
    expect(upgradeDirect(n, p('stepped'), 2_000)).toBe(false);
  });
});
