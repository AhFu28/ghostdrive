import { describe, expect, it } from 'vitest';
import { Messenger, type DeliveryResult } from '../messaging.js';

function messenger(results: DeliveryResult[]) {
  const m = new Messenger({} as never, {
    ghostId: 'ghost',
    identityRecord: async () => { throw new Error('unused'); },
    onMessage: async () => true,
  });
  const calls: string[] = [];
  (m as { providers: unknown }).providers = async () => results.map((_, i) => `peer-${i}`);
  (m as { deliverTo: unknown }).deliverTo = async (peer: string) => {
    calls.push(peer);
    return results[calls.length - 1];
  };
  return { m, calls };
}

const env = { to: 'ghost' } as never;
const full: DeliveryResult = { ok: false, reason: 'full', detail: 'inbox full' };
const unreachable: DeliveryResult = { ok: false, reason: 'unreachable', detail: 'no route' };

describe('Messenger.deliver full answer', () => {
  it('keeps a full answer instead of a later unreachable, trying every peer', async () => {
    const { m, calls } = messenger([full, unreachable]);
    await expect(m.deliver(env)).resolves.toEqual(full);
    expect(calls).toEqual(['peer-0', 'peer-1']);
  });

  it('lets a later ok win over an earlier full', async () => {
    const { m } = messenger([full, { ok: true, peer: 'peer-1' }]);
    await expect(m.deliver(env)).resolves.toEqual({ ok: true, peer: 'peer-1' });
  });

  it('lets a later refused win over an earlier full', async () => {
    const refused: DeliveryResult = { ok: false, reason: 'refused', detail: 'not for me' };
    const { m } = messenger([full, refused]);
    await expect(m.deliver(env)).resolves.toEqual(refused);
  });

  it('still reports unreachable when no peer answers full', async () => {
    const { m } = messenger([unreachable, unreachable]);
    await expect(m.deliver(env)).resolves.toEqual(unreachable);
  });
});
