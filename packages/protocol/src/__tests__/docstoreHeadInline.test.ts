// SPDX-License-Identifier: Apache-2.0
import * as Automerge from '@automerge/automerge';
import { describe, expect, it } from 'vitest';
import { MemoryBlockstore } from '../blockstore.js';
import { DocStore, type FilesDoc } from '../docstore.js';
import { KeyRing } from '../identity.js';

const MNEMONIC = 'legal winner thank year wave sausage worth useful legal winner thank yellow';

describe('DocStore.head inline window', () => {
  it('skips a newest block that cannot inline and still inlines older small blocks', async () => {
    const ring = await KeyRing.fromMnemonic(MNEMONIC);
    const store = new MemoryBlockstore();
    const device = new DocStore<FilesDoc>(store, ring.vaultKey, { compactEvery: 1000 });
    let doc = Automerge.init<FilesDoc>();
    doc = Automerge.change(doc, (d) => {
      d.files = {};
    });
    await device.save(doc);
    doc = Automerge.change(doc, (d) => {
      d.files['small.txt'] = { name: 'small.txt' } as never;
    });
    const small = await device.save(doc);
    doc = Automerge.change(doc, (d) => {
      d.files['big.txt'] = { name: 'x'.repeat(64_000) } as never;
    });
    const big = await device.save(doc);
    const head = await device.head();
    expect(head).not.toBeNull();
    const inlined = Object.keys(head!.inline);
    expect(inlined).not.toContain(big.cid);
    expect(inlined).toContain(small.cid);
    const total = Object.values(head!.inline).reduce((sum, b64) => sum + atob(b64).length, 0);
    expect(total).toBeLessThanOrEqual(16 * 1024);
  });
});
