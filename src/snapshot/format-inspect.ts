import type { UINode } from '../shared/types.js';
import { formatColor } from '../shared/format.js';

export function formatInspect(node: UINode, parent?: UINode): string {
  const lines: string[] = [];

  const header = [node.role, node.name ? `"${node.name}"` : '', node.ref ? `[${node.ref}]` : ''].filter(Boolean).join(' ');
  lines.push(header);

  lines.push(`  role: ${node.role}`);
  if (node.name) lines.push(`  name: "${node.name}"`);

  for (const [key, value] of Object.entries(node.properties)) {
    lines.push(`  ${key}: ${value}`);
  }

  if (node.box) lines.push(`  box: ${node.box.x},${node.box.y},${node.box.width}x${node.box.height}`);

  for (const [prop, value] of Object.entries(node.styles)) {
    if (!value || value === 'none' || value === 'normal' || value === '0px') continue;
    const shortProp = prop
      .replace('background-color', 'bg')
      .replace('border-radius', 'radius');
    lines.push(`  ${shortProp}: ${formatColor(value)}`);
  }

  if (parent) {
    const parentLabel = [parent.role, parent.name ? `"${parent.name}"` : ''].filter(Boolean).join(' ');
    lines.push(`  parent: ${parentLabel}`);
  }

  if (node.children.length > 0) {
    const childLabels = node.children.map(c => `${c.role}${c.name ? ` "${c.name}"` : ''}`).join(', ');
    lines.push(`  children: ${childLabels}`);
  }

  return lines.join('\n') + '\n';
}
