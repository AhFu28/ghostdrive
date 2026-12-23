import { describe, expect, it } from 'vitest';
  import { bucketFor, padPayload, unpadPayload } from '../padding.js';
  
  describe('padding lengths', () => {
    it('refuses lengths that are not byte counts', () => {
      for (const bad of [NaN, Infinity, -1, 1.5]) {
        expect(() => bucketFor(bad)).toThrow(/sealedLength/);
        expect(() => padPayload(new Uint8Array([1]), bad)).toThrow(/overhead/);
      }
      expect(bucketFor(0)).toBeGreaterThan(0);
      expect(unpadPayload(padPayload(new Uint8Array([1, 2, 3]), 16))).toEqual(new Uint8Array([1, 2, 3]));
    });
  });
  