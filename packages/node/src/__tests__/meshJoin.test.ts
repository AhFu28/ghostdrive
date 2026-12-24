import { describe, expect, it } from 'vitest';
import { Mesh } from '../mesh.js';

const tick = () => new Promise((resolve) => setTimeout(resolve, 20));

// The proof itself (auth stream, signature, responder cap) is covered by the
// real-node mesh tests; here prove/stillMesh are stubbed so the sharing in
// join() is measured directly: one in-flight proof per connection.
function fixture() {
  const connection = { id: 'conn-1', remotePeer: { toString: () => 'peer-1' } };
  const mesh = new Mesh({
    libp2p: { dial: async () => connection },
    keys: {}, identity: async () => ({}), services: () => ({}), moved: async () => false,
  } as never);
  const internals = mesh as unknown as {
    prove(c: unknown): Promise<unknown>;
    stillMesh(c: unknown): Promise<boolean>;
  };
  internals.stillMesh = async () => false;
  return { mesh, connection, internals };
}

describe('mesh join proof sharing', () => {
  it('20 concurrent joins on one connection share a single proof', async () => {
    const { mesh, connection, internals } = fixture();
    let proofs = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    internals.prove = async (c) => { proofs += 1; await gate; return c; };
    const joins = Array.from({ length: 20 }, () => mesh.join('peer-1' as never));
    await tick();
    // On main every join opens its own auth stream: 20 proofs, and past the
    // responder's inbound cap the extra joins are rejected outright.
    expect(proofs).toBe(1);
    release();
    const joined = await Promise.all(joins);
    expect(joined.every((c) => c === (connection as never))).toBe(true);
    expect(proofs).toBe(1);
  });

  it('a failed proof is shared by concurrent waiters and not cached', async () => {
    const { mesh, internals } = fixture();
    let proofs = 0;
    let fail = true;
    internals.prove = async (c) => {
      proofs += 1;
      if (fail) throw new Error('proof refused');
      return c;
    };
    const joins = [mesh.join('peer-1' as never), mesh.join('peer-1' as never), mesh.join('peer-1' as never)];
    await expect(Promise.all(joins)).rejects.toThrow('proof refused');
    expect(proofs).toBe(1);
    fail = false;
    await mesh.join('peer-1' as never);
    expect(proofs).toBe(2);
  });
});
