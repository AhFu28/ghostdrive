import { describe, it, expect } from 'vitest';
import { LocalIndex, MemorySnapshotStore, type IndexEntry } from '../localIndex.js';
const entry = (id: string): IndexEntry => ({ id, kind: 'note', title: id, text: 'hello ' + id, updatedAt: 1 });
describe('LocalIndex.close', () => {
  it('flushes a change made while its snapshot write is in flight', async () => {
    const inner = new MemorySnapshotStore();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let writes = 0;
    const store = { read: () => inner.read(), write: async (bytes: Uint8Array) => { if (++writes === 1) await gate; await inner.write(bytes); } };
    const idx = await LocalIndex.open(store);
    idx.upsert(entry('one'));
    const closing = idx.close();
    await new Promise((resolve) => setTimeout(resolve, 20));
    idx.upsert(entry('two'));
    release();
    await closing;
    const reopened = await LocalIndex.open(inner);
    expect(reopened.count()).toBe(2);
    await reopened.close();
  });
});
