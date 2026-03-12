import type { UINode } from '../shared/types.js';
import { formatBox, formatColor, formatFont, formatPadding, indent } from '../shared/format.js';

export function formatDetailed(tree: UINode[]): string {
  const lines: string[] = [];
  for (const node of tree) {
    formatNode(node, 0, lines);
  }
  return lines.join('\n') + '\n';
}

function formatNode(node: UINode, level: number, lines: string[]): void {
  const parts: string[] = [];
  parts.push(node.role);
  if (node.name) parts.push(`"${node.name}"`);
  if (node.ref) parts.push(`[${node.ref}]`);
  if (node.properties.level) parts.push(`level:${node.properties.level}`);
  if (node.box) parts.push(formatBox(node.box));

  const bg = node.styles['background-color'];
  if (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') {
    parts.push(`bg:${formatColor(bg)}`);
  }

  const color = node.styles.color;
  if (color) parts.push(`color:${formatColor(color)}`);

  const font = formatFont(node.styles);
  if (font) parts.push(`font:${font}`);

  const radius = node.styles['border-radius'];
  if (radius && radius !== '0px') parts.push(`radius:${radius}`);

  const padding = formatPadding(node.styles);
  if (padding) parts.push(`padding:${padding}`);

  const borderWidth = node.styles['border-top-width'];
  const borderColor = node.styles['border-top-color'];
  if (borderWidth && borderWidth !== '0px' && borderColor) {
    parts.push(`border:${borderWidth}/${formatColor(borderColor)}`);
  }

  lines.push(`${indent(level)}${parts.join(' ')}`);

  for (const child of node.children) {
    formatNode(child, level + 1, lines);
  }
}
