// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { MemoryBlockstore, VerifyingBlockstore } from '../blockstore.js';
import { Drive, verifyFile } from '../drive.js';
import { KeyRing } from '../identity.js';

const MNEMONIC = 'legal winner thank year wave sausage worth useful legal winner thank yellow';

describe('verifyFile manifest reporting', () => {
  it('reports a tampered manifest as corrupt, not missing', async () => {
    const inner = new MemoryBlockstore();
    const store = new VerifyingBlockstore(inner);
    const ring = await KeyRing.fromMnemonic(MNEMONIC);
    const drive = new Drive(store, ring);
    const cap = await drive.putFile(new TextEncoder().encode('manifest contents'), { name: 'a.txt' });
    await inner.put(cap.cid, new TextEncoder().encode('not a manifest'));
    const result = await verifyFile(store, cap);
    expect(result.ok).toBe(false);
    expect(result.manifestPresent).toBe(true);
    expect(result.corrupt).toEqual([cap.cid]);
    expect(result.missing).toEqual([]);
  });

  it('still reports a deleted manifest as missing', async () => {
    const inner = new MemoryBlockstore();
    const store = new VerifyingBlockstore(inner);
    const ring = await KeyRing.fromMnemonic(MNEMONIC);
    const drive = new Drive(store, ring);
    const cap = await drive.putFile(new TextEncoder().encode('manifest contents'), { name: 'a.txt' });
    await inner.delete(cap.cid);
    const result = await verifyFile(store, cap);
    expect(result.ok).toBe(false);
    expect(result.manifestPresent).toBe(false);
    expect(result.missing).toEqual([cap.cid]);
    expect(result.corrupt).toEqual([]);
  });
});
