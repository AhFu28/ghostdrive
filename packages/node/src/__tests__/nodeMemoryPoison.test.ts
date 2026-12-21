import { describe, expect, it } from 'vitest';
import * as Automerge from '@automerge/automerge';
import { DocStore, KeyRing, MemoryBlockstore, MemorySnapshotStore } from '@ghostdrive/protocol';
import type { Notes } from '@ghostdrive/protocol';
import { NodeMemory } from '../memory.js';
import { GhostNode } from '../node.js';
import type { Embedder } from '../ai.js';

const fake: Embedder = {
  async embed(texts, kind) {
    const prefix = kind === 'query' ? 'query: ' : '';
    return texts.map((t) => {
      const v = new Float32Array(64);
      for (const w of (prefix + t).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)) {
        let h = 0;
        for (const c of w) h = (h * 31 + c.charCodeAt(0)) >>> 0;
        v[h % 64]! += 1;
      }
      const n = Math.hypot(...v) || 1;
      return Float32Array.from(v, (x) => x / n);
    });
  },
};

describe('poison source', () => {
  it('healthy source still indexes', async () => {
    const node = await GhostNode.create();
    const keys = await KeyRing.fromRootMaterial(new Uint8Array(32).fill(9));
    const blocks = new MemoryBlockstore();
    const docs = new DocStore({ automerge: Automerge, blocks, keys, heads: new MemorySnapshotStore() });
    await docs.change<Notes>('notes:v1', (d) => {
      d.n1 = { title: 'Poison', body: 'poison pill', created: 1, updated: 1 };
      d.n2 = { title: 'Lease', body: 'The studio lease in Lisbon', created: 2, updated: 2 };
    });
    const embedder: Embedder = {
      embed: async (texts, kind) => {
        if (texts.some((t) => t.includes('poison'))) throw new Error('poison embed');
        return fake.embed(texts, kind);
      },
    };
    const memory = new NodeMemory(node.reader, docs, blocks, embedder);
    await memory.reindex();
    expect(memory.stats.error).toContain('poison embed');
    expect(memory.stats.pending).toBe(0);
    const hits = await memory.search('studio lease Lisbon', 3, 0.1);
    expect(hits.some((h) => h.chunk.title === 'Lease')).toBe(true);
  });
});
