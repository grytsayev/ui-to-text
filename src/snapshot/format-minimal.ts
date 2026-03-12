import type { UINode } from '../shared/types.js';

const INTERACTIVE_ROLES = new Set([
  'button', 'link', 'textbox', 'input', 'checkbox', 'radio',
  'combobox', 'listbox', 'menuitem', 'tab', 'switch', 'searchbox',
  'slider', 'spinbutton',
]);

export function formatMinimal(tree: UINode[]): string {
  const elements: string[] = [];
  collectInteractive(tree, elements);
  return elements.join(' ') + '\n';
}

function collectInteractive(nodes: UINode[], out: string[]): void {
  for (const node of nodes) {
    if (node.ref && INTERACTIVE_ROLES.has(node.role)) {
      const name = node.name ? ` "${node.name}"` : '';
      out.push(`[${node.ref}] ${node.role}${name}`);
    }
    collectInteractive(node.children, out);
  }
}
