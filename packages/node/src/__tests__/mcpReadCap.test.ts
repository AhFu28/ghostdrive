import { describe, expect, it } from 'vitest';
import { readCappedBody } from '../mcp.js';

const CAP = 256 * 1024;

describe('readCappedBody', () => {
  it('cancels an endless body just past the cap instead of buffering the whole file', async () => {
    let pulls = 0;
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulls += 1;
        controller.enqueue(new Uint8Array(64 * 1024).fill(97));
      },
      cancel() {
        cancelled = true;
      },
    });
    const { bytes, truncated } = await readCappedBody(new Response(stream), CAP);
    expect(truncated).toBe(true);
    expect(bytes.length).toBe(CAP + 1);
    expect(cancelled).toBe(true);
    // 4 chunks reach the cap, the 5th crosses it; nothing beyond a small slack is pulled.
    // Buffering the whole body (the old arrayBuffer path) would pull without bound.
    expect(pulls).toBeLessThanOrEqual(6);
  });

  it('returns a small body identical and untruncated', async () => {
    const body = new TextEncoder().encode('hello ghostdrive');
    const { bytes, truncated } = await readCappedBody(new Response(body as BodyInit), CAP);
    expect(truncated).toBe(false);
    expect(bytes).toEqual(body);
  });

  it('exactly cap bytes is not truncated; cap + 1 is', async () => {
    const exact = await readCappedBody(new Response(new Uint8Array(CAP) as BodyInit), CAP);
    expect(exact.truncated).toBe(false);
    expect(exact.bytes.length).toBe(CAP);
    const over = await readCappedBody(new Response(new Uint8Array(CAP + 1) as BodyInit), CAP);
    expect(over.truncated).toBe(true);
    expect(over.bytes.length).toBe(CAP + 1);
  });
});
