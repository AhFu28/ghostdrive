import { describe, expect, it } from 'vitest';
import { connectorControlFor, type ConnectorState } from '../connectorControl.js';

describe('connectorControlFor', () => {
  it('a rotate that cannot be persisted does not take effect, and the retry rotates exactly once', async () => {
    const persisted: ConnectorState[] = [];
    let fail = true;
    const control = connectorControlFor({ on: true, epoch: 5 }, async (next) => {
      if (fail) throw new Error('config write failed');
      persisted.push(next);
    });
    await expect(control.set({ rotate: true })).rejects.toThrow('config write failed');
    expect(control.get()).toEqual({ on: true, epoch: 5 }); // old link not revoked in memory either
    fail = false;
    await expect(control.set({ rotate: true })).resolves.toEqual({ on: true, epoch: 6 });
    expect(persisted).toEqual([{ on: true, epoch: 6 }]);
  });

  it('a switch-off that cannot be persisted stays on', async () => {
    const control = connectorControlFor({ on: true, epoch: 2 }, async () => {
      throw new Error('disk full');
    });
    await expect(control.set({ on: false })).rejects.toThrow('disk full');
    expect(control.get()).toEqual({ on: true, epoch: 2 });
  });

  it('concurrent rotate and off persist in accepted order, epoch monotonic', async () => {
    const persisted: ConnectorState[] = [];
    const gates: (() => void)[] = [];
    const control = connectorControlFor({ on: true, epoch: 1 }, (next) =>
      new Promise<void>((resolve) => {
        gates.push(() => {
          persisted.push(next);
          resolve();
        });
      }),
    );
    const rotate = control.set({ rotate: true });
    const off = control.set({ on: false });
    // Only the first operation is persisting; the second waits its turn.
    await new Promise((r) => setTimeout(r, 0));
    expect(gates).toHaveLength(1);
    gates[0]?.();
    await expect(rotate).resolves.toEqual({ on: true, epoch: 2 });
    await new Promise((r) => setTimeout(r, 0));
    expect(gates).toHaveLength(2);
    gates[1]?.();
    await expect(off).resolves.toEqual({ on: false, epoch: 2 });
    expect(persisted).toEqual([
      { on: true, epoch: 2 },
      { on: false, epoch: 2 },
    ]);
    expect(control.get()).toEqual(persisted[persisted.length - 1]);
  });

  it('logs only after a successful persist', async () => {
    const logged: ConnectorState[] = [];
    let fail = true;
    const control = connectorControlFor(
      { on: false, epoch: 0 },
      async () => {
        if (fail) throw new Error('nope');
      },
      (next) => logged.push(next),
    );
    await expect(control.set({ on: true })).rejects.toThrow('nope');
    expect(logged).toEqual([]);
    fail = false;
    await control.set({ on: true });
    expect(logged).toEqual([{ on: true, epoch: 0 }]);
  });
});
