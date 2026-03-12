import type { UINode, VerbosityLevel } from '../shared/types.js';
import { detectElements } from './omniparser.js';
import { formatMinimal } from '../snapshot/format-minimal.js';
import { formatStandard } from '../snapshot/format-standard.js';
import { formatDetailed } from '../snapshot/format-detailed.js';

export async function encodePipeline(
  imagePath: string,
  level: VerbosityLevel,
): Promise<string> {
  const elements = await detectElements(imagePath);

  const nodes: UINode[] = elements.map((el, i) => ({
    role: el.type,
    name: el.description,
    ref: `e${i + 1}`,
    backendNodeId: 0,
    box: el.box,
    styles: {},
    properties: {},
    children: [],
  }));

  switch (level) {
    case 'minimal': return formatMinimal(nodes);
    case 'detailed': return formatDetailed(nodes);
    default: return formatStandard(nodes);
  }
}
