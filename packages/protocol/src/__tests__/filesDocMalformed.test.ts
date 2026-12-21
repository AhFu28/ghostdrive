import { describe, it, expect } from 'vitest';
import * as A from '@automerge/automerge';
import { listFileRecords, removeFileRecord, upsertFileRecord, type FilesDoc } from '../filesDoc.js';
const rec = { name: 'a.txt', cid: 'cid-a', size: 3, addedAt: 1 };
describe('malformed file records', () => {
  it('re-adding replaces a primitive or array record instead of wedging', () => {
    for (const junk of ['oops', 42, ['x']] as const) {
      let doc = A.from<{ files: Record<string, unknown> }>({ files: { 'cid-a': junk } });
      expect(() => { doc = A.change(doc, (d) => upsertFileRecord(d.files as FilesDoc, rec)); }).not.toThrow();
      expect(listFileRecords(doc.files as FilesDoc).map((r) => r.name)).toEqual(['a.txt']);
    }
  });
  it('remove is a no-op on a malformed record', () => {
    let doc = A.from<{ files: Record<string, unknown> }>({ files: { 'cid-a': 'oops' } });
    expect(() => { doc = A.change(doc, (d) => removeFileRecord(d.files as FilesDoc, 'cid-a', 9)); }).not.toThrow();
  });
});
