import { describe, it, expect } from 'vitest';
import { Ghostdrive } from '../client.js';
describe('keyword recall memory filter', () => {
  it('does not read binary or oversized files under memory/ as text', async () => {
    const files = [
      { name: 'memory/photo.jpg', mime: 'image/jpeg', size: 100, capString: 'cap-jpg', cid: 'c1', addedAt: 1 },
      { name: 'memory/archive.zip', mime: 'application/zip', size: 100, capString: 'cap-zip', cid: 'c2', addedAt: 1 },
      { name: 'memory/huge.md', mime: 'text/markdown', size: 26 * 1024 * 1024, capString: 'cap-huge', cid: 'c3', addedAt: 1 },
      { name: 'memory/notes.md', mime: 'text/markdown', size: 40, capString: 'cap-notes', cid: 'c4', addedAt: 1 },
    ];
    const readCaps: string[] = [];
    const fetchFn = async (url: string) => {
      if (url.includes('/v1/search')) return new Response('down', { status: 503 });
      if (url.includes('/v1/ls')) return Response.json({ files });
      if (url.includes('/v1/cat')) { readCaps.push(new URL(url).searchParams.get('cap') ?? ''); return new Response('garage door code is 1234'); }
      return new Response('nope', { status: 404 });
    };
    const gd = new Ghostdrive({ baseUrl: 'http://node.test', token: 't', fetch: fetchFn as typeof fetch });
    const hits = await gd.recall('garage door code');
    expect(readCaps).toEqual(['cap-notes']);
    expect(hits.map((h) => h.title)).toEqual(['memory/notes.md']);
  });
});
