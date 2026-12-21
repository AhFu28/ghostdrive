import { describe, it, expect, beforeAll } from 'vitest';
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import { KeyRing } from '../keyring.js';
import { LocalIndex, type SnapshotStore } from '../localIndex.js';
import type { VaultEntry } from '../filesDoc.js';
let sqlite: Awaited<ReturnType<typeof sqlite3InitModule>>;
beforeAll(async () => { sqlite = await sqlite3InitModule(); });
const entry = (name: string): VaultEntry => ({ name, cid: 'cid-' + name, size: 10, addedAt: 1 });
describe('LocalIndex.close', () => {
  it('flushes a change made while its snapshot write is in flight', async () => {
    const keys = await KeyRing.fromSeedPhrase('abandon '.repeat(11) + 'about');
    let snapshot: Uint8Array | undefined;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let writes = 0;
    const store: SnapshotStore = { read: async () => snapshot, write: async (_name, bytes) => { if (++writes === 1) await gate; snapshot = bytes.slice(); } };
    const idx = await LocalIndex.open({ keys, store, sqlite });
    idx.upsert([entry('one.txt')]);
    const closing = idx.close();
    await new Promise((resolve) => setTimeout(resolve, 20));
    idx.upsert([entry('two.txt')]);
    release();
    await closing;
    const reopened = await LocalIndex.open({ keys, store, sqlite });
    expect(reopened.count()).toBe(2);
    await reopened.close();
  });
});
