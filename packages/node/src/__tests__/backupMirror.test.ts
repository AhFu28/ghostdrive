import { describe, expect, it } from 'vitest';
import { BACKUP_DOCS, BackupMirror } from '../backup.js';

type LocalHeads = () => Promise<readonly { docId: string }[]>;

function mirrorWithHead(head: (id: string) => Promise<never>): LocalHeads {
  const node = {
    keys: { keyId: 'device-1' },
    local: {},
    exchange: {},
    libp2p: {},
    network: { has: async () => false, get: async () => undefined },
  };
  const mirror = new BackupMirror(node as never, {} as never);
  (mirror.docs as { head: (id: string) => Promise<never> }).head = head;
  return (mirror.sync as unknown as { primary: { localHeads: LocalHeads } }).primary.localHeads;
}

describe('backup localHeads', () => {
  it('announces every readable document when one head cannot be read', async () => {
    const bad = BACKUP_DOCS[0];
    const localHeads = mirrorWithHead(async (id) => {
      if (id === bad) throw new Error('snapshot block missing');
      return { docId: id } as never;
    });
    const heads = await localHeads();
    expect(heads).toHaveLength(BACKUP_DOCS.length - 1);
    expect(heads.map((h) => h.docId)).toEqual(BACKUP_DOCS.slice(1));
  });

  it('announces all documents when every head reads', async () => {
    const localHeads = mirrorWithHead(async (id) => ({ docId: id }) as never);
    const heads = await localHeads();
    expect(heads.map((h) => h.docId)).toEqual([...BACKUP_DOCS]);
  });
});
