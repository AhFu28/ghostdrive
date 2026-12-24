import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readProbeState, serializeProbeSaves, writeProbeState } from '../retrievalProber.js';

type State = Parameters<typeof writeProbeState>[1];

function state(marker: number): State {
  return {
    history: {},
    tallies: {},
    seen: [],
    reports: [{ marker, pad: 'x'.repeat(50_000) }],
  } as unknown as State;
}

async function tick(): Promise<void> {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('serializeProbeSaves', () => {
  it('runs queued saves one at a time, in order', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const started: number[] = [];
    let calls = 0;
    const save = serializeProbeSaves(async () => {
      const id = calls++;
      started.push(id);
      if (id === 0) await gate;
    });
    const saves = [save(), save(), save()];
    await tick();
    expect(started).toEqual([0]);
    release();
    await Promise.all(saves);
    expect(started).toEqual([0, 1, 2]);
  });

  it('20 concurrent saves of a large state leave the last state intact, with no rejects', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ghostdrive-prober-save-'));
    const path = dir; // repoPath is a directory; probesFile() joins 'probes.json' onto it
    let current = state(-1);
    // Same shape as RetrievalProber.save: the write reads the latest state when its turn comes.
    const save = serializeProbeSaves(async () => { await writeProbeState(path, current); });
    const saves: Array<Promise<void>> = [];
    for (let i = 0; i < 20; i++) {
      current = state(i);
      saves.push(save());
    }
    await Promise.all(saves);
    const read = await readProbeState(path);
    const first = read.reports[0] as unknown as { marker: number };
    expect(first.marker).toBe(19);
  });

  it('one failing save rejects to its caller but does not poison the chain', async () => {
    let attempts = 0;
    const save = serializeProbeSaves(async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('disk full');
    });
    await expect(save()).rejects.toThrow('disk full');
    await expect(save()).resolves.toBeUndefined();
    expect(attempts).toBe(2);
  });
});
