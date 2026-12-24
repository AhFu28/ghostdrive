import { describe, expect, it } from 'vitest';
import { MemoryIndex, type MemoryChunk } from '../memory/memoryIndex.js';

const chunk = (id: string, ref: string): MemoryChunk => ({
  id,
  ref,
  kind: 'note',
  title: ref,
  text: id,
  updated: 1,
});

function seeded(): MemoryIndex {
  const index = new MemoryIndex('test-model', 2);
  index.replaceRef('a', 'fp-a', [chunk('a1', 'a'), chunk('a2', 'a')], [new Float32Array([1, 0]), new Float32Array([0.8, 0.6])]);
  index.replaceRef('b', 'fp-b', [chunk('b1', 'b'), chunk('b2', 'b')], [new Float32Array([0, 1]), new Float32Array([0.6, 0.8])]);
  index.replaceRef('c', 'fp-c', [chunk('c1', 'c')], [new Float32Array([-1, 0])]);
  return index;
}

describe('MemoryIndex.removeRefs', () => {
  it('removes a batch in one compaction, ignoring missing and duplicate refs', () => {
    const index = seeded();
    expect(index.removeRefs(['a', 'missing', 'a', 'c'])).toBe(2);
    expect(index.size).toBe(2);
    expect(index.sources).toBe(1);
    expect(index.refList()).toEqual(['b']);
    expect(index.fingerprintOf('b')).toBe('fp-b');
    expect(index.fingerprintOf('a')).toBeUndefined();
    const hits = index.search(new Float32Array([0, 1]), 8, 0);
    expect(hits.map((h) => h.chunk.id)).toEqual(['b1', 'b2']);
    expect(hits[0]?.score).toBeCloseTo(1);
    expect(hits[1]?.score).toBeCloseTo(0.8);
  });

  it('empty and foreign batches remove nothing', () => {
    const index = seeded();
    expect(index.removeRefs([])).toBe(0);
    expect(index.removeRefs(['foreign'])).toBe(0);
    expect(index.size).toBe(5);
    expect(index.sources).toBe(3);
  });

  it('removeRef still removes once and then reports false', () => {
    const index = seeded();
    expect(index.removeRef('b')).toBe(true);
    expect(index.removeRef('b')).toBe(false);
    expect(index.refList()).toEqual(['a', 'c']);
    expect(index.size).toBe(3);
  });
});
