import { describe, it, expect } from 'vitest';
import { rgbToHex, dominantColor } from '../../src/encode/color-sampler.js';

describe('rgbToHex', () => {
  it('converts RGB to hex', () => {
    expect(rgbToHex(255, 255, 255)).toBe('#FFFFFF');
    expect(rgbToHex(0, 0, 0)).toBe('#000000');
    expect(rgbToHex(37, 99, 235)).toBe('#2563EB');
  });
});

describe('dominantColor', () => {
  it('returns hex from uniform pixel buffer', () => {
    const buffer = Buffer.from([
      255, 0, 0, 255,
      255, 0, 0, 255,
      255, 0, 0, 255,
      255, 0, 0, 255,
    ]);
    expect(dominantColor(buffer, 2, 2)).toBe('#FF0000');
  });
});
