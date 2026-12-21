// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { fitModel } from '../ai.js';

describe('fitModel GiB ladder', () => {
  it('a PC sold as 32/16/8 GB reports GiB and still fits its rung', () => {
    // totalmem() / 1024 ** 3 for 32/16/8 GB of RAM.
    expect(fitModel([], 31.5)).toBe('qwen3.5:9b');
    expect(fitModel([], 15.7)).toBe('qwen3.5:4b');
    expect(fitModel([], 7.7)).toBe('qwen3.5:2b');
  });

  it('below the smallest rung falls back to the smallest model', () => {
    expect(fitModel([], 4)).toBe('qwen3.5:0.8b');
  });
});
