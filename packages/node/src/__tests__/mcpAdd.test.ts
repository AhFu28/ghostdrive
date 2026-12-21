import { describe, it, expect, vi } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createMcpServer } from '../mcp.js';

async function harness() {
  const call = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { headers: { 'content-type': 'application/json' } }));
  const server = createMcpServer({ call } as never);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '0.0.0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return { client, call };
}

function textOf(result: unknown): string {
  const content = (result as { content: Array<{ type: string; text?: string }> }).content;
  return content.map((c) => c.text ?? '').join(' ');
}

describe('ghostdrive_add', () => {
  it('refuses text and base64 together without calling the API', async () => {
    const { client, call } = await harness();
    const result = await client.callTool({ name: 'ghostdrive_add', arguments: { name: 'a.txt', text: 'hello', base64: Buffer.from('world').toString('base64') } });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain('not both');
    expect(call).not.toHaveBeenCalled();
  });

  it('refuses empty text with base64 instead of storing an empty file', async () => {
    const { client, call } = await harness();
    const result = await client.callTool({ name: 'ghostdrive_add', arguments: { name: 'a.txt', text: '', base64: Buffer.from('world').toString('base64') } });
    expect(result.isError).toBe(true);
    expect(call).not.toHaveBeenCalled();
  });

  it('still accepts text alone', async () => {
    const { client, call } = await harness();
    const result = await client.callTool({ name: 'ghostdrive_add', arguments: { name: 'a.txt', text: 'hello' } });
    expect(result.isError).toBeFalsy();
    expect(call).toHaveBeenCalledTimes(1);
  });
});
