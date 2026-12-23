import { describe, expect, it } from 'vitest';
  import { Client } from '@modelcontextprotocol/sdk/client/index.js';
  import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
  import { createMcpServer } from '../mcp.js';

  const entries = [
    { name: 'report-jan.pdf', capString: 'cap-jan', cid: 'cid-jan', mime: 'application/pdf', size: 10, created: 5 },
    { name: 'report-feb.pdf', capString: 'cap-feb', cid: 'cid-feb', mime: 'application/pdf', size: 10, created: 4 },
    { name: 'report-mar.pdf', capString: 'cap-mar', cid: 'cid-mar', mime: 'application/pdf', size: 10, created: 3 },
    { name: 'photo.png', capString: 'cap-photo', cid: 'cid-photo', mime: 'image/png', size: 10, created: 2 },
    { name: 'notes.txt', capString: 'cap-notes', cid: 'cid-notes', mime: 'text/plain', size: 10, created: 1 },
  ];

  async function list(args: { query?: string; limit?: number }) {
    const api = {
      json: async (_method: string, path: string) => {
        if (path !== '/v1/ls') throw new Error('unexpected path ' + path);
        return entries;
      },
      call: async () => { throw new Error('unexpected call'); },
    };
    const server = createMcpServer(api as Parameters<typeof createMcpServer>[0]);
    const client = new Client({ name: 'test', version: '0.0.0' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    await client.connect(clientTransport);
    try {
      const result = await client.callTool({ name: 'ghostdrive_list', arguments: args });
      const content = result.content as { type: string; text: string }[];
      return JSON.parse(content[0]!.text) as { count: number; matched: number; total: number; files: unknown[] };
    } finally {
      await client.close();
      await server.close();
    }
  }

  describe('ghostdrive_list matched count', () => {
    it('reports how many files the query matched before limit cut the page', async () => {
      const page = await list({ query: 'report', limit: 2 });
      expect(page).toMatchObject({ count: 2, matched: 3, total: 5 });
      expect(page.files).toHaveLength(2);
      const all = await list({ query: 'report', limit: 50 });
      expect(all).toMatchObject({ count: 3, matched: 3, total: 5 });
      expect(all.files).toHaveLength(3);
    });
  });
