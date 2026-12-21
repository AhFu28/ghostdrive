import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cidOf } from '@ghostdrive/protocol';
import { FsBlockstore } from '../fsBlockstore.js';

describe('FsBlockstore.put', () => {
  it('repairs a corrupt block instead of keeping it', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'fs-blockstore-'));
    const store = new FsBlockstore(dir);
    const good = new TextEncoder().encode('the real block');
    const cid = await cidOf(good);
    await writeFile(join(dir, cid), new TextEncoder().encode('corrupt bytes!'));
    expect(await store.get(cid)).not.toEqual(good);
    await store.put(cid, good);
    expect(await store.get(cid)).toEqual(good);
    await store.put(cid, good);
    expect(await store.get(cid)).toEqual(good);
  });
});
