import { describe, expect, it } from 'vitest';
import { decodeBase64 } from '../mcp.js';

const HELLO = [104, 101, 108, 108, 111];

// Every form Buffer.from decodes correctly must keep working; everything
// else must throw instead of silently storing different bytes.
const valid: Array<[string, number[]]> = [
  // Existing behavior: empty input decodes to zero bytes.
  ['', []],
  // Standard, padded.
  ['aGVsbG8=', HELLO],
  ['YWI=', [97, 98]],
  ['YQ==', [97]],
  ['+//+', [251, 255, 254]],
  ['+w==', [251]],
  ['//8=', [255, 255]],
  // Line-wrapped / whitespace anywhere.
  ['aGVs\nbG8=', HELLO],
  ['  aGVsbG8=\r\n', HELLO],
  ['aGVs\tbG8=', HELLO],
  // Unpadded.
  ['aGVsbG8', HELLO],
  ['YWI', [97, 98]],
  ['YQ', [97]],
  ['+w', [251]],
  // Base64url, padded and unpadded, exercising both - and _.
  ['-__-', [251, 255, 254]],
  ['-w==', [251]],
  ['-w', [251]],
  ['__8=', [255, 255]],
  ['__8', [255, 255]],
  // Wrapped base64url without padding.
  ['-__\n-', [251, 255, 254]],
];

const invalid: string[] = [
  // Invalid characters Buffer.from would silently drop.
  'aGVsbG8!',
  '####',
  'aGVs*bG8=',
  'éééé',
  // Core length 1 mod 4 can never be valid.
  'a',
  'abcde',
  '-',
  // Malformed padding.
  'YQ=',
  'YQ===',
  'aGVsbG8===',
  'YWI==',
  'YQ==YQ==',
  '=YQ==',
  '====',
  'YWI=Y',
  // Mixed standard and url-safe alphabets.
  '+__-',
  '-//+',
  // Non-canonical trailing bits: decodes, but not to bytes that re-encode
  // to the input, so the caller did not send what would be stored.
  'AB==',
  'AAB=',
];

describe('decodeBase64 (ghostdrive_add)', () => {
  it.each(valid)('accepts %j', (input, bytes) => {
    expect([...decodeBase64(input)]).toEqual(bytes);
  });

  it.each(invalid)('rejects %j', (input) => {
    expect(() => decodeBase64(input)).toThrow(/invalid base64/);
  });

  it('decodes every accepted variant to the same bytes as standard base64', () => {
    const standard = decodeBase64(Buffer.from([251, 255, 254]).toString('base64'));
    expect(decodeBase64('-__-')).toEqual(standard);
    expect(decodeBase64('+//+')).toEqual(standard);
  });
});
