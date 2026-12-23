import { describe, expect, it } from 'vitest';
  import { serialized } from '../accountQueue.js';
  
  const A = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
  const B = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
  
  describe('serialized', () => {
    it('a nested send for the same account runs instead of deadlocking', async () => {
      const order: string[] = [];
      const outer = serialized(A, async () => {
        order.push('outer-start');
        await serialized(A.toUpperCase(), async () => { order.push('inner'); });
        order.push('outer-end');
        return 'done';
      });
      await expect(outer).resolves.toBe('done');
      expect(order).toEqual(['outer-start', 'inner', 'outer-end']);
    });
  
    it('an A-B-A nest is caught, and the queue still works after', async () => {
      const value = await serialized(A, () => serialized(B, () => serialized(A, async () => 7)));
      expect(value).toBe(7);
      await expect(serialized(A, async () => 8)).resolves.toBe(8);
    });
  
    it('independent sends for one account still queue in order', async () => {
      const order: number[] = [];
      const first = serialized(A, async () => { await new Promise((r) => setTimeout(r, 20)); order.push(1); });
      const second = serialized(A, async () => { order.push(2); });
      await Promise.all([first, second]);
      expect(order).toEqual([1, 2]);
    });
  });
  