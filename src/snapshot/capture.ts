import type { CDPSession } from 'playwright';
import { COMPUTED_STYLE_WHITELIST } from '../shared/constants.js';
import type { BoundingBox } from '../shared/types.js';

export interface DOMNode {
  index: number;
  tag: string;
  backendNodeId: number;
  text: string;
  attributes: Record<string, string>;
  box: BoundingBox | null;
  styles: Record<string, string>;
  isClickable: boolean;
  children: DOMNode[];
}

export interface AXNodeData {
  nodeId: string;
  role: string;
  name: string;
  backendDOMNodeId: number | undefined;
  ignored: boolean;
  properties: Record<string, unknown>;
  childIds: string[];
}

export async function captureDOM(cdp: CDPSession) {
  return cdp.send('DOMSnapshot.captureSnapshot', {
    computedStyles: [...COMPUTED_STYLE_WHITELIST],
    includeDOMRects: true,
    includePaintOrder: true,
    includeBlendedBackgroundColors: true,
    includeShadowRoots: true,
  });
}

export async function captureAXTree(cdp: CDPSession) {
  await cdp.send('Accessibility.enable');
  const result = await cdp.send('Accessibility.getFullAXTree', {});
  await cdp.send('Accessibility.disable');
  return result;
}

export function buildDOMTree(snapshot: any): DOMNode[] {
  const allRoots: DOMNode[] = [];

  for (const doc of snapshot.documents) {
    const strings: string[] = snapshot.strings;
    const nodes = doc.nodes;
    const layout = doc.layout;

    const layoutMap = new Map<number, number>();
    for (let i = 0; i < layout.nodeIndex.length; i++) {
      layoutMap.set(layout.nodeIndex[i], i);
    }

    const clickableSet = new Set<number>();
    if (nodes.isClickable?.index) {
      for (const idx of nodes.isClickable.index) {
        clickableSet.add(idx);
      }
    }

    const domNodes: DOMNode[] = [];
    const nodeCount = nodes.parentIndex.length;

    for (let i = 0; i < nodeCount; i++) {
      const layoutIdx = layoutMap.get(i);
      const bounds = layoutIdx !== undefined ? layout.bounds[layoutIdx] : null;

      const attrs: Record<string, string> = {};
      const attrPairs = nodes.attributes[i] ?? [];
      for (let a = 0; a < attrPairs.length; a += 2) {
        attrs[strings[attrPairs[a]]] = strings[attrPairs[a + 1]];
      }

      const styles: Record<string, string> = {};
      if (layoutIdx !== undefined && layout.styles[layoutIdx]) {
        const styleIndices = layout.styles[layoutIdx];
        for (let s = 0; s < styleIndices.length; s++) {
          const propName = COMPUTED_STYLE_WHITELIST[s];
          const value = strings[styleIndices[s]];
          if (propName && value) {
            styles[propName] = value;
          }
        }
      }

      const textLayoutIdx = layoutIdx !== undefined ? layoutIdx : -1;
      const textStringIdx = layout?.text?.[textLayoutIdx] ?? nodes.nodeValue?.[i] ?? 0;

      domNodes.push({
        index: i,
        tag: strings[nodes.nodeName[i]] ?? '',
        backendNodeId: nodes.backendNodeId?.[i] ?? i,
        text: strings[textStringIdx] ?? '',
        attributes: attrs,
        box: bounds
          ? {
              x: Math.round(bounds[0]),
              y: Math.round(bounds[1]),
              width: Math.round(bounds[2]),
              height: Math.round(bounds[3]),
            }
          : null,
        styles,
        isClickable: clickableSet.has(i),
        children: [],
      });
    }

    for (let i = 0; i < nodeCount; i++) {
      const parentIdx = nodes.parentIndex[i];
      if (parentIdx === -1) {
        allRoots.push(domNodes[i]);
      } else if (domNodes[parentIdx]) {
        domNodes[parentIdx].children.push(domNodes[i]);
      }
    }
  }

  return allRoots;
}

export function parseAXNodes(axResponse: any): AXNodeData[] {
  return axResponse.nodes.map((node: any) => ({
    nodeId: node.nodeId,
    role: node.role?.value ?? '',
    name: node.name?.value ?? '',
    backendDOMNodeId: node.backendDOMNodeId,
    ignored: node.ignored ?? false,
    properties: Object.fromEntries(
      (node.properties ?? []).map((p: any) => [p.name, p.value?.value]),
    ),
    childIds: node.childIds ?? [],
  }));
}
