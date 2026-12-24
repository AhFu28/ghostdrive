import { describe, expect, it } from 'vitest';
import { addTunnelConfig } from '../meshTunnelConfig.js';

type Tunnel = { name: string; local: number };
const oldTunnel: Tunnel = { name: 'web', local: 8080 };
const newTunnel: Tunnel = { name: 'web', local: 9090 };

describe('adding a mesh tunnel', () => {
  it('closes the just-opened server exactly once and rethrows when persisting fails', async () => {
    let closes = 0;
    const current = [oldTunnel];
    await expect(
      addTunnelConfig(
        current,
        newTunnel,
        async () => ({ close: () => { closes += 1; } }),
        async () => { throw new Error('config is read-only'); },
      ),
    ).rejects.toThrow('config is read-only');
    expect(closes).toBe(1);
    expect(current).toEqual([oldTunnel]);
  });

  it('listens before persisting and returns the same-name replacement without closing on success', async () => {
    const order: string[] = [];
    let closes = 0;
    const server = { close: () => { closes += 1; } };
    const added = await addTunnelConfig(
      [{ name: 'api', local: 3000 }, oldTunnel],
      newTunnel,
      async () => { order.push('listen'); return server; },
      async (next) => {
        order.push('persist');
        expect(next).toEqual([{ name: 'api', local: 3000 }, newTunnel]);
      },
    );
    expect(order).toEqual(['listen', 'persist']);
    expect(added.tunnels).toEqual([{ name: 'api', local: 3000 }, newTunnel]);
    expect(added.server).toBe(server);
    expect(closes).toBe(0);
  });

  it('does not persist when listening fails, so no ghost config is left', async () => {
    let persists = 0;
    await expect(
      addTunnelConfig(
        [oldTunnel],
        newTunnel,
        async () => { throw new Error('EADDRINUSE'); },
        async () => { persists += 1; },
      ),
    ).rejects.toThrow('EADDRINUSE');
    expect(persists).toBe(0);
  });

  it('a retry after a persist failure succeeds with a fresh server', async () => {
    const closes: number[] = [];
    let attempt = 0;
    const listen = async () => {
      const index = closes.length;
      closes.push(0);
      return { close: () => { closes[index] += 1; } };
    };
    const persist = async () => {
      attempt += 1;
      if (attempt === 1) throw new Error('config is read-only');
    };
    await expect(addTunnelConfig([oldTunnel], newTunnel, listen, persist)).rejects.toThrow('config is read-only');
    const added = await addTunnelConfig([oldTunnel], newTunnel, listen, persist);
    expect(added.tunnels).toEqual([newTunnel]);
    expect(closes).toEqual([1, 0]);
  });
});
