import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { MemoryBlockstore } from '@ghostdrive/protocol';
import { createApiServer } from '../api.js';
import { GhostNode } from '../node.js';

const TOKEN = 'test-token';
let base = '';
let dir = '';
let node: GhostNode;
let server: ReturnType<typeof createApiServer>;

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'ghostdrive-upload-vault-'));
  node = await GhostNode.create(new MemoryBlockstore(), { repoDir: '' });
  server = createApiServer(node, TOKEN, { uploadsDir: dir });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  rmSync(dir, { recursive: true, force: true });
});

const headers = { authorization: `Bearer ${TOKEN}` };

describe('upload completion vault listing', () => {
  it('retries addFile when the first listing failed, then stops calling it', async () => {
    const addFile = vi.fn()
      .mockRejectedValueOnce(new Error('vault unavailable'))
      .mockResolvedValue({ inVault: true });
    node.addFile = addFile as typeof node.addFile;
    const created = await fetch(`${base}/v1/uploads`, {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'hello.txt', size: 5, mime: 'text/plain' }),
    });
    const { id } = await created.json() as { id: string };
    const appended = await fetch(`${base}/v1/uploads/${id}`, {
      method: 'PATCH',
      headers: { ...headers, 'content-type': 'application/octet-stream', 'x-upload-offset': '0' },
      body: 'hello',
    });
    expect(appended.status).toBe(200);
    const complete = () => fetch(`${base}/v1/uploads/${id}/complete`, { method: 'POST', headers });
    const first = await complete();
    expect(first.status).toBe(500);
    const second = await complete();
    expect(second.status).toBe(200);
    expect((await second.json() as { inVault: boolean }).inVault).toBe(true);
    const third = await complete();
    expect(third.status).toBe(200);
    expect((await third.json() as { inVault: boolean }).inVault).toBe(true);
    expect(addFile).toHaveBeenCalledTimes(2);
  });
});
