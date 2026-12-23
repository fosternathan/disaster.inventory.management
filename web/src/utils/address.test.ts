import { describe, expect, it } from 'vitest';
import { formatAddress } from './address';

describe('formatAddress', () => {
  it('separates state and zip with a space, not a comma', () => {
    expect(formatAddress({ addressLine1: '1309 Main St', city: 'Dallas', stateCode: 'TX', zipCode: '75202' })).toBe('1309 Main St, Dallas, TX 75202');
  });

  it('skips missing parts', () => {
    expect(formatAddress({ city: 'Dallas', stateCode: 'TX' })).toBe('Dallas, TX');
    expect(formatAddress({ zipCode: '75202' })).toBe('75202');
    expect(formatAddress(null)).toBe('');
  });
});
