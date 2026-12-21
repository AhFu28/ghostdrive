import { describe, it, expect } from 'vitest';
import { Drive, MemoryBlockstore, KeyRing, blocksOf } from '../index.js';

describe('blocksOf', () => {
  it('lists repeated convergent chunks once and the file still reads back', async () => {
    const ring = await KeyRing.fromSeedPhrase('abandon '.repeat(11) + 'about');
    const drive = new Drive(new MemoryBlockstore(), ring);
    const data = new Uint8Array(64 * 1024);
    const cap = await drive.putFile('zeros.bin', data, { policy: 'convergent', chunking: { min: 256, avg: 512, max: 1024 } });
    const blocks = await blocksOf(drive.store, cap);
    expect(blocks.length).toBeGreaterThan(1);
    expect(new Set(blocks).size).toBe(blocks.length);
    expect(blocks.length).toBeLessThan(20);
    expect(await drive.readFile(cap)).toEqual(data);
  });
});
