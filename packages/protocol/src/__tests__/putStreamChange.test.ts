import { describe, it, expect } from 'vitest';
import { MemoryBlockstore } from '../blockstore.js';
import { Drive } from '../drive.js';
import { KeyRing } from '../keyring.js';
describe('putStream source changes', () => {
  it('rejects a same-size source that changes bytes between passes', async () => {
    const drive = new Drive(new MemoryBlockstore(), await KeyRing.fromSeedPhrase('abandon '.repeat(11) + 'about'));
    let pass = 0;
    const open = async function* () { yield new Uint8Array(4096).fill(pass++ === 0 ? 1 : 2); };
    await expect(drive.putStream('a.bin', open)).rejects.toThrow(/changed between passes/);
  });
  it('accepts an unchanged source', async () => {
    const drive = new Drive(new MemoryBlockstore(), await KeyRing.fromSeedPhrase('abandon '.repeat(11) + 'about'));
    const open = async function* () { yield new Uint8Array(4096).fill(1); };
    const res = await drive.putStream('a.bin', open);
    expect(res.manifest.size).toBe(4096);
  });
});
