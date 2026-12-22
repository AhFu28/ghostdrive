import { describe, expect, it } from 'vitest';
import { tokenPriceForToken } from '../owner.js';

const OLD = '0x00000000000000000000000000000000000000a1';
const NEW = '0x00000000000000000000000000000000000000b2';
const cfg = { token: OLD, tokenUsd: 2.5 };

describe('tokenPriceForToken', () => {
  it('drops the saved price when the payment token changes', () => {
    expect(tokenPriceForToken(cfg, NEW, undefined)).toBeUndefined();
    expect(tokenPriceForToken(cfg, NEW, '0')).toBeUndefined();
    expect(tokenPriceForToken(cfg, NEW, 'not-a-price')).toBeUndefined();
  });

  it('keeps the saved price for the same token, whatever its case', () => {
    expect(tokenPriceForToken(cfg, OLD, undefined)).toBe(2.5);
    expect(tokenPriceForToken(cfg, OLD.toUpperCase(), undefined)).toBe(2.5);
    expect(tokenPriceForToken(cfg, OLD, '0')).toBe(2.5);
  });

  it('an explicit valid flag wins for any token', () => {
    expect(tokenPriceForToken(cfg, NEW, '3.25')).toBe(3.25);
    expect(tokenPriceForToken(undefined, NEW, '3.25')).toBe(3.25);
    expect(tokenPriceForToken(undefined, NEW, undefined)).toBeUndefined();
  });
});
