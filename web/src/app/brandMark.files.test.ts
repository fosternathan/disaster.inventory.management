import { describe, expect, it } from 'vitest';
import favicon from '../../public/favicon.svg?raw';
import logo from '../../public/logo.svg?raw';

// Scenario 113: the header logo and the browser tab icon are the same inventory mark.
const drawing = (svg: string) => [...svg.matchAll(/<(rect|path|polygon|circle) [^>]*>/g)].map((m) => m[0]);

describe('brand mark', () => {
  it('draws the same stocked shelving in the header logo and the favicon', () => {
    expect(drawing(logo)).toEqual(drawing(favicon));
    expect(drawing(logo).length).toBeGreaterThan(8);
  });
});
