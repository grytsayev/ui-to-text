import type { UINode, BoundingBox } from '../shared/types.js';

interface FigmaOrigin {
  x: number;
  y: number;
}

const TYPE_TO_ROLE: Record<string, string> = {
  TEXT: 'text',
  FRAME: 'container',
  GROUP: 'group',
  COMPONENT: 'container',
  INSTANCE: 'container',
  RECTANGLE: 'rect',
  ELLIPSE: 'ellipse',
  VECTOR: 'vector',
  BOOLEAN_OPERATION: 'shape',
  LINE: 'line',
};

export function transformFigmaNode(node: any, origin: FigmaOrigin): UINode {
  const bb = node.absoluteBoundingBox;
  const box: BoundingBox | null = bb
    ? {
        x: Math.round(bb.x - origin.x),
        y: Math.round(bb.y - origin.y),
        width: Math.round(bb.width),
        height: Math.round(bb.height),
      }
    : null;

  const styles: Record<string, string> = {};

  const fills = node.fills?.filter((f: any) => f.type === 'SOLID' && f.visible !== false) ?? [];
  if (fills.length > 0) {
    styles['background-color'] = rgbaToHex(fills[0].color);
  }

  if (node.type === 'TEXT' && fills.length > 0) {
    styles.color = rgbaToHex(fills[0].color);
    delete styles['background-color'];
  }

  if (node.style) {
    if (node.style.fontSize) styles['font-size'] = `${node.style.fontSize}px`;
    if (node.style.fontWeight) styles['font-weight'] = String(node.style.fontWeight);
    if (node.style.fontFamily) styles['font-family'] = node.style.fontFamily;
    if (node.style.lineHeightPx) styles['line-height'] = `${node.style.lineHeightPx}px`;
    if (node.style.textAlignHorizontal)
      styles['text-align'] = node.style.textAlignHorizontal.toLowerCase();
  }

  if (node.layoutMode === 'VERTICAL') styles['flex-direction'] = 'column';
  if (node.layoutMode === 'HORIZONTAL') styles['flex-direction'] = 'row';
  if (node.itemSpacing) styles.gap = `${node.itemSpacing}px`;
  if (node.cornerRadius) styles['border-radius'] = `${node.cornerRadius}px`;

  if (node.paddingTop) styles['padding-top'] = `${node.paddingTop}px`;
  if (node.paddingRight) styles['padding-right'] = `${node.paddingRight}px`;
  if (node.paddingBottom) styles['padding-bottom'] = `${node.paddingBottom}px`;
  if (node.paddingLeft) styles['padding-left'] = `${node.paddingLeft}px`;

  const strokes = node.strokes?.filter((s: any) => s.type === 'SOLID' && s.visible !== false) ?? [];
  if (strokes.length > 0 && node.strokeWeight) {
    styles['border-top-width'] = `${node.strokeWeight}px`;
    styles['border-top-color'] = rgbaToHex(strokes[0].color);
  }

  const role =
    node.type === 'FRAME' && node.name?.toLowerCase().includes('button')
      ? 'button'
      : (TYPE_TO_ROLE[node.type] ?? 'container');

  const name = node.type === 'TEXT' ? (node.characters ?? node.name) : node.name;

  const children = (node.children ?? []).map((child: any) => transformFigmaNode(child, origin));

  return { role, name, ref: null, backendNodeId: 0, box, styles, properties: {}, children };
}

function rgbaToHex(color: { r: number; g: number; b: number; a?: number }): string {
  const r = Math.round(color.r * 255);
  const g = Math.round(color.g * 255);
  const b = Math.round(color.b * 255);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`.toUpperCase();
}
