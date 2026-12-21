import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MemoryBlockstore } from '@ghostdrive/protocol';
import { createApiServer } from '../api.js';
import { GhostNode } from '../node.js';

const TOKEN = 'test-token';
let base = '';
let node: GhostNode;
let server: ReturnType<typeof createApiServer>;

beforeAll(async () => {
  node = await GhostNode.create(new MemoryBlockstore(), { repoDir: '' });
  server = createApiServer({ node, token: TOKEN, version: 'test', allowLan: true });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe('keep=new name reservation', () => {
  it('two racing adds for one name keep both files, putFile still parallel', async () => {
    const original = node.drive.putFile.bind(node.drive);
    let entered = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    node.drive.putFile = (async (...args: Parameters<typeof original>) => {
      entered++;
      if (entered === 2) release();
      await gate;
      return original(...args);
    }) as typeof original;
    const add = (body: string) => fetch(`${base}/v1/add?name=race.txt&keep=new`, {
      method: 'POST',
      headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/octet-stream' },
      body,
    }).then(async (r) => ({ status: r.status, json: await r.json() as { name: string } }));
    const [a, b] = await Promise.all([add('first'), add('second')]);
    expect(entered).toBe(2);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(new Set([a.json.name, b.json.name])).toEqual(new Set(['race.txt', 'race (2).txt']));
    expect(new Set(node.index.map((e) => e.name))).toEqual(new Set(['race.txt', 'race (2).txt']));
  });
});
