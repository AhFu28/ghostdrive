import { describe, it, expect } from 'vitest';
import { MemoryBlockstore } from '../blockstore.js';
import { Drive, readFile } from '../drive.js';
import { KeyRing } from '../keyring.js';
const data = new TextEncoder().encode('convergent repair me please');
describe('re-putting a convergent file', () => {
  it('repairs a corrupt stored chunk instead of deduping it', async () => {
    const store = new MemoryBlockstore();
    const drive = new Drive(store, await KeyRing.fromSeedPhrase('abandon '.repeat(11) + 'about'));
    const first = await drive.putFile('a.txt', data, { keyMode: 'convergent' });
    const cid = first.manifest.chunks[0].cid;
    const good = (await store.get(cid))!;
    await store.put(cid, new Uint8Array(good.byteLength).fill(7));
    await drive.putFile('a.txt', data, { keyMode: 'convergent' });
    expect(await readFile(store, first.capString)).toEqual(data);
  });
  it('still dedupes when the stored bytes are intact', async () => {
    const store = new MemoryBlockstore();
    const drive = new Drive(store, await KeyRing.fromSeedPhrase('abandon '.repeat(11) + 'about'));
    await drive.putFile('a.txt', data, { keyMode: 'convergent' });
    const again = await drive.putFile('a.txt', data, { keyMode: 'convergent' });
    expect(again.bytesStored).toBe(0);
    expect(again.bytesDeduped).toBeGreaterThan(0);
  });
});
