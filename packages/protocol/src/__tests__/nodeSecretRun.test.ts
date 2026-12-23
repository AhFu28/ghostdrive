import { describe, expect, it } from 'vitest';
import { run } from '../nodeSecret.js';

  describe('nodeSecret run', () => {
    it('a store write that never answers times out instead of hanging for ever', async () => {
      const started = Date.now();
      const r = await run(process.execPath, ['-e', 'process.stdin.resume(); setInterval(() => {}, 1000)'], 'kek\n', 100);
      expect(r.code).toBe(1);
      expect(r.err).toMatch(/did not answer within 100 ms/);
      expect(Date.now() - started).toBeLessThan(5000);
    });

    it('a store write that answers returns its output', async () => {
      const r = await run(process.execPath, ['-e', 'process.stdin.on("data", (d) => process.stdout.write(d))'], 'hello', 5000);
      expect(r).toEqual({ code: 0, out: 'hello', err: '' });
    });
  });
