import { describe, expect, it } from 'vitest';
import { noteSources, threadSources } from '../memory/memorySources.js';

describe('memory source timestamps', () => {
  it('notes fall back to creation instead of epoch 0', () => {
    const sources = noteSources({
      createdOnly: { title: 'A', body: 'a', created: 1000 },
      staleUpdated: { title: 'B', body: 'b', created: 2000, updated: 1500 },
      invalidUpdated: { title: 'C', body: 'c', created: 3000, updated: 'soon' },
      undated: { title: 'D', body: 'd' },
    });
    expect(Object.fromEntries(sources.map((s) => [s.ref, s.updated]))).toEqual({
      'note:createdOnly': 1000,
      'note:staleUpdated': 2000,
      'note:invalidUpdated': 3000,
      'note:undated': 0,
    });
  });

  it('threads fall back to creation and entry times instead of epoch 0', () => {
    const sources = threadSources({
      threads: {
        entries: {
          title: 'A',
          entries: [
            { id: '1', role: 'user', text: 'hi', at: 1000 },
            { id: '2', role: 'assistant', text: 'hello', at: 4000 },
          ],
        },
        created: { title: 'B', created: 2000, entries: [{ id: '1', role: 'user', text: 'hi', at: 'soon' }] },
        staleUpdated: { title: 'C', created: 1000, updated: 1500, entries: [{ id: '1', role: 'user', text: 'hi', at: 3000 }] },
        undated: { title: 'D', entries: [{ id: '1', role: 'user', text: 'hi' }] },
      },
    });
    expect(Object.fromEntries(sources.map((s) => [s.ref, s.updated]))).toEqual({
      'thread:entries': 4000,
      'thread:created': 2000,
      'thread:staleUpdated': 3000,
      'thread:undated': 0,
    });
  });
});
