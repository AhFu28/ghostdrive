import { describe, it, expect } from 'vitest';
import { isTextual } from '../mcp.js';

const enc = new TextEncoder();

describe('isTextual', () => {
  it('treats known binary mime types as binary even without a NUL in the head', () => {
    expect(isTextual('application/pdf', enc.encode('%PDF-1.7\n1 0 obj\n<<>>\nendobj'))).toBe(false);
    expect(isTextual('image/gif', enc.encode('GIF89a'))).toBe(false);
    expect(isTextual('image/png', new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(false);
    expect(isTextual('application/zip', enc.encode('PK\x03\x04'))).toBe(false);
  });

  it('keeps svg and json textual', () => {
    expect(isTextual('image/svg+xml', enc.encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBe(true);
    expect(isTextual('application/json; charset=utf-8', enc.encode('{"a":1}'))).toBe(true);
    expect(isTextual('application/vnd.api+json', enc.encode('{"data":[]}'))).toBe(true);
  });

  it('requires valid UTF-8 without NUL otherwise', () => {
    expect(isTextual('text/plain', enc.encode('héllo'))).toBe(true);
    expect(isTextual('text/plain', new Uint8Array([0x68, 0x69, 0xff, 0xfe]))).toBe(false);
    expect(isTextual('text/plain', new Uint8Array([0x68, 0x00, 0x69]))).toBe(false);
    expect(isTextual('application/octet-stream', enc.encode('plain bytes'))).toBe(false);
  });
});
