import type { UINode } from '../shared/types.js';
import { formatBox, indent } from '../shared/format.js';

export function formatStandard(tree: UINode[]): string {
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

  lines.push(`${indent(level)}${parts.join(' ')}`);

  for (const child of node.children) {
    formatNode(child, level + 1, lines);
  }
}
