import { describe, it, expect } from 'vitest';
import { parseFigmaUrl } from '../../src/figma/url-parser.js';

describe('parseFigmaUrl', () => {
  it('parses full Figma URL with node-id', () => {
    const result = parseFigmaUrl('https://www.figma.com/design/AbC123/MyFile?node-id=42-1337');
    expect(result).toEqual({ fileKey: 'AbC123', nodeId: '42:1337' });
  });

  it('parses Figma URL without node-id', () => {
    const result = parseFigmaUrl('https://www.figma.com/design/AbC123/MyFile');
    expect(result).toEqual({ fileKey: 'AbC123', nodeId: undefined });
  });

  it('handles node-id with colon format in URL', () => {
    const result = parseFigmaUrl('https://www.figma.com/design/XyZ789/Test?node-id=42%3A1337');
    expect(result).toEqual({ fileKey: 'XyZ789', nodeId: '42:1337' });
  });
});
