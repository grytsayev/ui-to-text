import type { BoundingBox } from './types.js';

export function formatBox(box: BoundingBox): string {
  return `box:${box.x},${box.y},${box.width}x${box.height}`;
}

export function formatColor(value: string): string {
  // Handle rgb() format from CDP
  const rgbMatch = value.match(/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/);
  if (rgbMatch) {
    const hex = '#' + [rgbMatch[1], rgbMatch[2], rgbMatch[3]]
      .map(n => parseInt(n).toString(16).padStart(2, '0'))
      .join('');
    return shortenHex(hex.toUpperCase());
  }

  // Handle rgba() format
  const rgbaMatch = value.match(/^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/);
  if (rgbaMatch) {
    if (parseFloat(rgbaMatch[4]) === 0) return 'transparent';
    const hex = '#' + [rgbaMatch[1], rgbaMatch[2], rgbaMatch[3]]
      .map(n => parseInt(n).toString(16).padStart(2, '0'))
      .join('');
    return shortenHex(hex.toUpperCase());
  }

  // Already hex
  if (value.startsWith('#')) {
    return shortenHex(value.toUpperCase());
  }

  return value;
}

function shortenHex(hex: string): string {
  if (hex.length === 7 && hex[1] === hex[2] && hex[3] === hex[4] && hex[5] === hex[6]) {
    return `#${hex[1]}${hex[3]}${hex[5]}`;
  }
  return hex;
}

export function formatFont(styles: Record<string, string>): string {
  const size = styles['font-size'];
  const weight = styles['font-weight'];
  if (!size) return '';
  return weight ? `${size}/${weight}` : size;
}

export function formatPadding(styles: Record<string, string>): string {
  const t = styles['padding-top'];
  const r = styles['padding-right'];
  const b = styles['padding-bottom'];
  const l = styles['padding-left'];
  if (!t && !r && !b && !l) return '';
  if (t === b && r === l && t === r) return t;
  if (t === b && r === l) return `${t},${r}`;
  return `${t},${r},${b},${l}`;
}

export function indent(level: number): string {
  return '  '.repeat(level);
}
