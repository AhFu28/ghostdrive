import { describe, expect, it } from 'vitest';
import { BACKUP_DOCS, importAnnouncedDocs } from '../backup.js';

const tick = () => new Promise((resolve) => setTimeout(resolve, 20));

describe('backup mirror announced-doc import', () => {
  it('imports four at a time, dedupes, skips foreign docs, and isolates failures', async () => {
    const ids = BACKUP_DOCS.slice(0, 8);
    const head = (docId: string, marker: string) => ({ docId, marker }) as never;
    const remote = [
      ...ids.map((id) => head(id, 'first')),
      head(ids[0]!, 'last'),
      head('foreign:v1', 'foreign'),
    ];
    const imported: { docId: string; marker: string }[] = [];
    let started = 0;
    let inFlight = 0;
    let peak = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const docs = {
      importRemote: async (h: { docId: string; marker: string }) => {
        started += 1;
        inFlight += 1;
        peak = Math.max(peak, inFlight);
        await gate;
        inFlight -= 1;
        imported.push(h);
        if (h.docId === ids[2]) throw new Error('blocks unreachable');
        return true;
      },
    };
    const pending = importAnnouncedDocs(docs as never, remote, {} as never);
    await tick();
    // On main onRemote imports sequentially: one doc has started while the
    // gate is held, and every doc behind a dead one waits its full deadline.
    expect(started).toBe(4);
    expect(peak).toBe(4);
    release();
    await pending;
    expect(started).toBe(8);
    expect(peak).toBe(4);
    expect(imported.map((h) => h.docId).sort()).toEqual([...ids].sort());
    expect(imported.find((h) => h.docId === ids[0])!.marker).toBe('last');
    expect(imported.some((h) => h.docId === 'foreign:v1')).toBe(false);
  });
});
