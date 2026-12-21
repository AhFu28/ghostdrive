import { describe, expect, it } from 'vitest';
import { MemoryBlockstore } from '../blockstore.js';
import { Drive, readFile, readFileStream } from '../drive.js';

describe('unusable drive limits', () => {
  it('NaN concurrency and read-ahead fall back instead of breaking put, read, and stream', async () => {
    const store = new MemoryBlockstore();
    const drive = new Drive(store);
    const data = new Uint8Array(700_000);
    for (let i = 0; i < data.length; i++) data[i] = i % 251;
    const res = await drive.putFile(data, { name: 'x.bin', mime: 'application/octet-stream', concurrency: NaN });
    expect(await readFile(store, res.capString, { concurrency: NaN })).toEqual(data);
    const parts: Uint8Array[] = [];
    for await (const part of readFileStream(store, res.capString, { readAhead: NaN })) parts.push(part);
    const streamed = new Uint8Array(data.length);
    let off = 0;
    for (const part of parts) { streamed.set(part, off); off += part.length; }
    expect(off).toBe(data.length);
    expect(streamed).toEqual(data);
  });

  it('fractional limits floor and Infinity means no limit', async () => {
    const store = new MemoryBlockstore();
    const drive = new Drive(store);
    const data = new Uint8Array(300_000).fill(9);
    const res = await drive.putFile(data, { name: 'y.bin', mime: 'application/octet-stream', concurrency: 1.9 });
    expect(await readFile(store, res.capString, { concurrency: Infinity })).toEqual(data);
    const parts: Uint8Array[] = [];
    for await (const part of readFileStream(store, res.capString, { readAhead: Infinity })) parts.push(part);
    expect(parts.reduce((n, p) => n + p.length, 0)).toBe(data.length);
  });
});
