import type { CDPSession } from 'playwright';
import type { UINode, SnapOptions } from '../shared/types.js';
import { captureDOM, captureAXTree, buildDOMTree, parseAXNodes } from './capture.js';
import { mergeTrees } from './merge.js';
import { formatMinimal } from './format-minimal.js';
import { formatStandard } from './format-standard.js';
import { formatDetailed } from './format-detailed.js';
import { formatInspect } from './format-inspect.js';
import { RefMap } from '../daemon/ref-map.js';

const INTERACTIVE_ROLES = new Set([
  'button', 'link', 'textbox', 'input', 'checkbox', 'radio',
  'combobox', 'listbox', 'menuitem', 'tab', 'switch', 'searchbox',
  'slider', 'spinbutton',
]);

const LANDMARK_ROLES = new Set([
  'heading', 'navigation', 'main', 'banner', 'contentinfo',
  'complementary', 'form', 'region', 'search',
]);

export async function takeSnapshot(
  cdp: CDPSession,
  refMap: RefMap,
  options: SnapOptions,
): Promise<string> {
  const [domRaw, axRaw] = await Promise.all([captureDOM(cdp), captureAXTree(cdp)]);

  const domTree = buildDOMTree(domRaw);
  const axNodes = parseAXNodes(axRaw);
  const merged = mergeTrees(domTree, axNodes, { showHidden: options.showHidden });

  const refsToAssign = collectRefsInOrder(merged);
  refMap.assign(refsToAssign);
  applyRefs(merged, refMap);

  let nodes = merged;
  if (options.limit > 0) {
    nodes = limitNodes(nodes, options.limit);
  }

  switch (options.level) {
    case 'minimal': return formatMinimal(nodes);
    case 'detailed': return formatDetailed(nodes);
    default: return formatStandard(nodes);
  }
}

export function inspectElement(
  tree: UINode[],
  ref: string,
): string | null {
  const { node, parent } = findNodeByRef(tree, ref, null);
  if (!node) return null;
  return formatInspect(node, parent ?? undefined);
}

function collectRefsInOrder(nodes: UINode[]): Array<{ backendNodeId: number; role: string; name: string }> {
  const interactive: Array<{ backendNodeId: number; role: string; name: string }> = [];
  const landmarks: typeof interactive = [];
  const other: typeof interactive = [];

  function walk(nodeList: UINode[]): void {
    for (const node of nodeList) {
      if (INTERACTIVE_ROLES.has(node.role)) {
        interactive.push({ backendNodeId: node.backendNodeId, role: node.role, name: node.name });
      } else if (LANDMARK_ROLES.has(node.role)) {
        landmarks.push({ backendNodeId: node.backendNodeId, role: node.role, name: node.name });
      } else {
        other.push({ backendNodeId: node.backendNodeId, role: node.role, name: node.name });
      }
      walk(node.children);
    }
  }

  walk(nodes);
  return [...interactive, ...landmarks, ...other];
}

function applyRefs(nodes: UINode[], refMap: RefMap): void {
  function walk(nodeList: UINode[]): void {
    for (const node of nodeList) {
      node.ref = refMap.getRef(node.backendNodeId);
      walk(node.children);
    }
  }
  walk(nodes);
}

function limitNodes(nodes: UINode[], limit: number): UINode[] {
  let count = 0;
  function walk(nodeList: UINode[]): UINode[] {
    const result: UINode[] = [];
    for (const node of nodeList) {
      if (count >= limit) break;
      count++;
      result.push({ ...node, children: walk(node.children) });
    }
    return result;
  }
  return walk(nodes);
}

function findNodeByRef(
  nodes: UINode[],
  ref: string,
  parent: UINode | null,
): { node: UINode | null; parent: UINode | null } {
  for (const node of nodes) {
    if (node.ref === ref) return { node, parent };
    const found = findNodeByRef(node.children, ref, node);
    if (found.node) return found;
  }
  return { node: null, parent: null };
}
