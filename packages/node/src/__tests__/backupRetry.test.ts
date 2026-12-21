import { describe, it, expect, vi } from 'vitest';
import { KeyRing, MemoryBlockstore, MemorySnapshotStore, FILES_DOC } from '@ghostdrive/protocol';
import { BackupMirror } from '../backup.js';

describe('BackupMirror missing-block retry', () => {
  it('retries on a timer, stops cleanly, and rearms on start', async () => {
    vi.useFakeTimers();
    try {
      const keys = await KeyRing.fromSeedPhrase('abandon '.repeat(11) + 'about');
      const node = { keys, local: new MemoryBlockstore(), exchange: { served: 0 }, libp2p: { peerId: { toString: () => 'peer' }, getPeers: () => [], addEventListener: () => undefined, removeEventListener: () => undefined }, network: { has: async () => false, get: async () => undefined } };
      const mirror = new BackupMirror(node as never, new MemorySnapshotStore(), { retryMs: 1000 });
      mirror.docs.change(FILES_DOC, (d) => { d['cid-a'] = { name: 'a.txt', cid: 'cid-a', size: 1, addedAt: 1, capString: 'not-a-cap' }; });
      await mirror.start();
      expect(mirror.stats.missing).toBe(1);
      const first = mirror.stats.lastMirror;
      await vi.advanceTimersByTimeAsync(1000);
      expect(mirror.stats.lastMirror).toBeGreaterThan(first);
      await mirror.stop();
      const stopped = mirror.stats.lastMirror;
      await vi.advanceTimersByTimeAsync(10_000);
      expect(mirror.stats.lastMirror).toBe(stopped);
      await mirror.start();
      await vi.advanceTimersByTimeAsync(1000);
      expect(mirror.stats.lastMirror).toBeGreaterThan(stopped);
      await mirror.stop();
    } finally { vi.useRealTimers(); }
  });
});
