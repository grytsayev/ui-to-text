import { describe, it, expect } from 'vitest';
import { transformFigmaNode } from '../../src/figma/transform.js';

describe('transformFigmaNode', () => {
  it('transforms a TEXT node', () => {
    const figmaNode = {
      id: '1:1',
      name: 'Title',
      type: 'TEXT',
      absoluteBoundingBox: { x: 100, y: 200, width: 300, height: 40 },
      fills: [{ type: 'SOLID', color: { r: 0.067, g: 0.094, b: 0.153, a: 1 } }],
      style: { fontSize: 24, fontWeight: 700, fontFamily: 'Inter' },
      characters: 'Welcome back',
      children: [],
    };

    const result = transformFigmaNode(figmaNode, { x: 100, y: 200 });
    expect(result.role).toBe('text');
    expect(result.name).toBe('Welcome back');
    expect(result.box).toEqual({ x: 0, y: 0, width: 300, height: 40 });
    expect(result.styles).toHaveProperty('color');
    expect(result.styles).toHaveProperty('font-size', '24px');
    expect(result.styles).toHaveProperty('font-weight', '700');
  });

  it('transforms a FRAME with auto-layout', () => {
    const figmaNode = {
      id: '2:1',
      name: 'Card',
      type: 'FRAME',
      absoluteBoundingBox: { x: 100, y: 200, width: 400, height: 500 },
      fills: [{ type: 'SOLID', color: { r: 1, g: 1, b: 1, a: 1 } }],
      layoutMode: 'VERTICAL',
      itemSpacing: 16,
      cornerRadius: 12,
      children: [],
    };

    const result = transformFigmaNode(figmaNode, { x: 100, y: 200 });
    expect(result.role).toBe('container');
    expect(result.styles['flex-direction']).toBe('column');
    expect(result.styles.gap).toBe('16px');
    expect(result.styles['border-radius']).toBe('12px');
    expect(result.styles['background-color']).toMatch(/#[A-Fa-f0-9]{6}/);
  });
});
