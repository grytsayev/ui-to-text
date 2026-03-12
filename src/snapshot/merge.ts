import type { DOMNode, AXNodeData } from './capture.js';
import type { UINode } from '../shared/types.js';

interface MergeOptions {
  showHidden: boolean;
}

export function mergeTrees(
  domNodes: DOMNode[],
  axNodes: AXNodeData[],
  options: MergeOptions,
): UINode[] {
  const domByBackendId = new Map<number, DOMNode>();
  flattenDOM(domNodes, domByBackendId);

  const axById = new Map<string, AXNodeData>();
  for (const ax of axNodes) {
    axById.set(ax.nodeId, ax);
  }

  const rootAXNodes = axNodes.filter(
    (ax) => !axNodes.some((other) => other.childIds.includes(ax.nodeId)),
  );

  const result: UINode[] = [];
  for (const ax of rootAXNodes) {
    const nodeResult = buildMergedNode(ax, axById, domByBackendId, options);
    if (nodeResult) {
      if (Array.isArray(nodeResult)) {
        result.push(...nodeResult);
      } else {
        result.push(nodeResult);
      }
    }
  }

  return result;
}

function flattenDOM(nodes: DOMNode[], map: Map<number, DOMNode>): void {
  for (const node of nodes) {
    map.set(node.backendNodeId, node);
    flattenDOM(node.children, map);
  }
}

function buildMergedNode(
  ax: AXNodeData,
  axById: Map<string, AXNodeData>,
  domByBackendId: Map<number, DOMNode>,
  options: MergeOptions,
): UINode | UINode[] | null {
  const dom =
    ax.backendDOMNodeId !== undefined
      ? domByBackendId.get(ax.backendDOMNodeId)
      : undefined;

  if (!options.showHidden && dom && isInvisible(dom)) return null;

  const children: UINode[] = [];
  for (const childId of ax.childIds) {
    const childAx = axById.get(childId);
    if (!childAx) continue;
    const childResult = buildMergedNode(childAx, axById, domByBackendId, options);
    if (childResult) {
      if (Array.isArray(childResult)) {
        children.push(...childResult);
      } else {
        children.push(childResult);
      }
    }
  }

  // Ignored nodes promote their children to the parent
  if (ax.ignored && !options.showHidden) {
    return children.length > 0 ? children : null;
  }

  const backendNodeId = ax.backendDOMNodeId ?? dom?.backendNodeId ?? 0;

  if (ax.role === 'none' || ax.role === 'generic') {
    if (children.length > 0 && !ax.name) {
      if (children.length === 1) return children[0];
      return {
        role: 'group',
        name: '',
        ref: null,
        backendNodeId,
        box: dom?.box ?? null,
        styles: dom?.styles ?? {},
        properties: {},
        children,
      };
    }
    if (!ax.name && children.length === 0 && !options.showHidden) return null;
  }

  return {
    role: ax.role || dom?.tag.toLowerCase() || 'unknown',
    name: ax.name,
    ref: null,
    backendNodeId,
    box: dom?.box ?? null,
    styles: dom?.styles ?? {},
    properties: ax.properties as Record<string, string | number | boolean>,
    children,
  };
}

function isInvisible(dom: DOMNode): boolean {
  if (dom.styles.visibility === 'hidden') return true;
  if (dom.styles.display === 'none') return true;
  if (dom.box && dom.box.width === 0 && dom.box.height === 0) return true;
  return false;
}
