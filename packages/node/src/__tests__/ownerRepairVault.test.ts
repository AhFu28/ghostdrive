// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { repairVaultForEscrow } from '../owner.js';

const ESCROW_A = '0x1111111111111111111111111111111111111111' as const;
const ESCROW_B = '0x2222222222222222222222222222222222222222' as const;
const VAULT = '0x3333333333333333333333333333333333333333' as const;
const FLAG_VAULT = '0x4444444444444444444444444444444444444444' as const;

describe('repairVaultForEscrow', () => {
  it('an explicit flag wins, even when the escrow moves', () => {
    expect(repairVaultForEscrow({ escrow: ESCROW_A, repairVault: VAULT }, ESCROW_B, FLAG_VAULT)).toBe(FLAG_VAULT);
  });

  it('the same escrow keeps its repair vault', () => {
    expect(repairVaultForEscrow({ escrow: ESCROW_A, repairVault: VAULT }, ESCROW_A)).toBe(VAULT);
  });

  it('a moved escrow drops the previous escrow repair vault', () => {
    expect(repairVaultForEscrow({ escrow: ESCROW_A, repairVault: VAULT }, ESCROW_B)).toBeUndefined();
  });

  it('no previous repair vault stays unset', () => {
    expect(repairVaultForEscrow({ escrow: ESCROW_A }, ESCROW_A)).toBeUndefined();
    expect(repairVaultForEscrow({ escrow: ESCROW_A }, ESCROW_B)).toBeUndefined();
  });
});
