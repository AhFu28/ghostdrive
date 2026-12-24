import { describe, expect, it } from 'vitest';
import type { PeerId } from '@libp2p/interface';
import { rendezvousOrder } from './networkBlockstore.js';

const CID = 'bafkreigh2akiscaildcqabsyg3dfr6chu3fgpregiyms9z3k4l6d3c4j6y';

// Independent reference for the documented score: FNV-1a over `cid|peerId`, highest first.
function referenceScore(id: string): number {
  const key = `${CID}|${id}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

describe('rendezvousOrder', () => {
  it('scores each peer once: 64 peers cost at most 64 toString calls, order unchanged', () => {
    let calls = 0;
    const ids = Array.from({ length: 64 }, (_, i) => `12D3KooWPeer${String(i).padStart(3, '0')}xxxxxxxxxxxxxxxxxxxx`);
    const peers = ids.map((id) => ({
      toString: () => { calls += 1; return id; },
      equals: (other: PeerId) => other.toString() === id,
    }) as PeerId);
    const ordered = rendezvousOrder(CID, peers);
    // The comparator form rehashed on every comparison: hundreds of toString calls here.
    expect(calls).toBeLessThanOrEqual(64);
    const expected = [...ids].sort((a, b) => referenceScore(b) - referenceScore(a));
    calls = 0;
    expect(ordered.map((p) => p.toString())).toEqual(expected);
  });

  it('keeps input order on exact score ties (stable sort)', () => {
    const mk = (id: string, tag: string) => ({ tag, toString: () => id, equals: () => false }) as unknown as PeerId & { tag: string };
    const a = mk('12D3KooWSamePeerxxxxxxxxxxxxxxxxxxxxxxxx', 'a');
    const b = mk('12D3KooWSamePeerxxxxxxxxxxxxxxxxxxxxxxxx', 'b');
    const c = mk('12D3KooWOtherPeerxxxxxxxxxxxxxxxxxxxxxxx', 'c');
    const ordered = rendezvousOrder(CID, [a, c, b]) as Array<PeerId & { tag: string }>;
    expect(ordered.filter((p) => p.tag !== 'c').map((p) => p.tag)).toEqual(['a', 'b']);
  });
});
