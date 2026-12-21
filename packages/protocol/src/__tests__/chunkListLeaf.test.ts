import { describe, it, expect } from 'vitest';
import { encodeChunkList, IPFS_LEAF_MAX, splitChunkRefs, type ChunkRef } from '../manifest.js';
describe('splitChunkRefs', () => {
  it('splits 2000 convergent refs by encoded size into leaf-sized groups', () => {
    const ref: ChunkRef = { cid: 'bafkrei' + 'a'.repeat(52), size: 262144, k: 'a'.repeat(43) };
    const refs = Array.from({ length: 2000 }, () => ref);
    const groups = splitChunkRefs(refs);
    expect(groups.map((g) => g.length)).toEqual([1956, 44]);
    for (const group of groups) expect(encodeChunkList(group).byteLength + 28).toBeLessThanOrEqual(IPFS_LEAF_MAX);
  });
  it('keeps small ref sets in one group', () => {
    const refs: ChunkRef[] = [{ cid: 'bafkrei' + 'a'.repeat(52), size: 10 }];
    expect(splitChunkRefs(refs).map((g) => g.length)).toEqual([1]);
  });
});
