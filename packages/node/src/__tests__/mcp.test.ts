import { createHmac } from 'node:crypto';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { describe, expect, it } from 'vitest';
import { NodeApi, createMcpServer } from '../mcp.js';

class StubApi extends NodeApi {
  constructor(private readonly entries: unknown[]) {
    super({ baseUrl: 'http://127.0.0.1', token: 'test' });
  }

  override json<T>(): Promise<T> {
    return Promise.resolve(this.entries as T);
  }
}

const entries = [1, 2, 3].map((n) => ({
  name: `file-${n}.txt`,
  capString: `cap-file-${n}`,
  cid: `cid-${n}`,
  mime: 'text/plain',
  size: n,
  created: n,
}));

async function listFiles(handles: Map<string, string>): Promise<{ name: string; cap: string }[]> {
  const server = createMcpServer(new StubApi(entries), { remote: { handles, secret: 'test-secret' } });
  const client = new Client({ name: 'test', version: '0.0.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  try {
    const res = await client.callTool({ name: 'ghostdrive_list', arguments: {} });
    const content = res.content as { type: string; text: string }[];
    const body = JSON.parse(content[0]!.text) as { files: { name: string; cap: string }[] };
    return body.files;
  } finally {
    await client.close();
    await server.close();
  }
}

describe('connector handle eviction', () => {
  it('drops the oldest handles, not rows of the list being built', async () => {
    const handles = new Map<string, string>();
    for (let i = 0; i < 20_000; i++) handles.set(`h:old-${i}`, `cap-old-${i}`);
    const files = await listFiles(handles);
    expect(files).toHaveLength(3);
    for (const file of files) expect(handles.get(file.cap)).toMatch(/^cap-file-/);
    expect(handles.size).toBe(20_000);
    expect(handles.has('h:old-0')).toBe(false);
    expect(handles.has('h:old-1')).toBe(false);
    expect(handles.has('h:old-2')).toBe(false);
    expect(handles.has('h:old-3')).toBe(true);
  });

  it('refreshes the recency of a handle the list hands out again', async () => {
    const handles = new Map<string, string>();
    const refreshed = `h:${createHmac('sha256', 'test-secret').update('cap-file-3').digest('hex').slice(0, 24)}`;
    handles.set(refreshed, 'cap-file-3');
    for (let i = 0; i < 19_999; i++) handles.set(`h:old-${i}`, `cap-old-${i}`);
    const files = await listFiles(handles);
    expect(files).toHaveLength(3);
    for (const file of files) expect(handles.get(file.cap)).toMatch(/^cap-file-/);
    expect(handles.get(refreshed)).toBe('cap-file-3');
    expect(handles.size).toBe(20_000);
    expect(handles.has('h:old-0')).toBe(false);
    expect(handles.has('h:old-1')).toBe(false);
    expect(handles.has('h:old-2')).toBe(true);
  });
});
