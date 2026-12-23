import { describe, expect, it } from 'vitest';
  import { createChallenge } from '../proof.js';
  
  describe('createChallenge', () => {
    it('refuses a fractional or NaN block or sample size', () => {
      for (const blockSize of [NaN, Infinity, 0, -1, 1.5]) {
        expect(() => createChallenge('cid', blockSize)).toThrow(/blockSize/);
      }
      for (const sampleLength of [NaN, Infinity, 0, -1, 1.5]) {
        expect(() => createChallenge('cid', undefined, sampleLength)).toThrow(/sampleLength/);
      }
    });
  });
  