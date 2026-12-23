import { BitArray, Code128Reader } from '@zxing/library'
import { describe, expect, it } from 'vitest'
import { code128 } from './code128'

// Read back with the same library the camera scanner uses, so a wrong pattern cannot pass.
function read(text: string) {
  const code = code128(text)!
  const row = new BitArray(code.width)
  for (const [start, width] of code.bars) for (let x = start; x < start + width; x++) row.set(x)
  return new Code128Reader().decodeRow(0, row).getText()
}

describe('code128', () => {
  it('draws item numbers a scanner reads back exactly', () => {
    for (const text of ['VZN-0001', 'E548-C01', 'LT 5470/A', 'abcXYZ~!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}', '0123456789']) expect(read(text)).toBe(text)
  })

  it('reads back every printable character', () => {
    const all = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('')
    for (let i = 0; i < all.length; i += 12) expect(read(`A${all.slice(i, i + 12)}Z`)).toBe(`A${all.slice(i, i + 12)}Z`)
  })

  it('draws nothing for text it cannot hold', () => {
    expect(code128('')).toBeNull()
    expect(code128('café')).toBeNull()
  })
})
