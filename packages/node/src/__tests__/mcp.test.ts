import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { describe, expect, it } from 'vitest';
import { createMcpServer } from '../mcp.js';

describe('ghostdrive_add base64', () => {
  it('refuses invalid base64 without calling /v1/add, and accepts valid base64', async () => {
    const calls: string[] = [];
    const api = {
      call: async (method: string, path: string) => {
        calls.push(`${method} ${path}`);
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      },
    };
    const server = createMcpServer(api as never);
    const client = new Client({ name: 'test', version: '0.0.0' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await Promise.all([client.connect(clientTransport), server.connect(serverTransport)]);
    try {
      const bad = await client.callTool({
        name: 'ghostdrive_add',
        arguments: { name: 'x.bin', base64: 'not!base64' },
      });
      expect(bad.isError).toBe(true);
      expect(JSON.stringify(bad.content)).toMatch(/not valid base64/);
      expect(calls).toEqual([]);
      const good = await client.callTool({
        name: 'ghostdrive_add',
        arguments: { name: 'x.bin', base64: 'aGk=' },
      });
      expect(good.isError).not.toBe(true);
      expect(calls).toHaveLength(1);
      expect(calls[0]).toContain('/v1/add');
    } finally {
      await client.close();
      await server.close();
    }
    
  });
});
}
