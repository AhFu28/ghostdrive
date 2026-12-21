import { describe, it, expect, vi } from 'vitest';
import { OpfsSnapshotStore } from '../localIndex.js';

describe('OpfsSnapshotStore.write', () => {
  it('aborts the writable on a quota failure and keeps the old snapshot', async () => {
    const old = new TextEncoder().encode('old-snapshot');
    const abort = vi.fn(async () => undefined);
    const writable = {
      write: vi.fn(async () => { throw new DOMException('quota', 'QuotaExceededError'); }),
      close: vi.fn(async () => undefined),
      abort,
    };
    const file = {
      createWritable: async () => writable,
      getFile: async () => ({ arrayBuffer: async () => old.buffer.slice(old.byteOffset, old.byteOffset + old.byteLength) }),
    };
    const dir = { getFileHandle: async () => file };
    const root = { getDirectoryHandle: async () => dir };
    const store = new OpfsSnapshotStore(root as never);
    await expect(store.write('index', new TextEncoder().encode('new-snapshot'))).rejects.toThrow('quota');
    expect(abort).toHaveBeenCalledTimes(1);
    expect(writable.close).not.toHaveBeenCalled();
    expect(await store.read('index')).toEqual(old);
  });
});
