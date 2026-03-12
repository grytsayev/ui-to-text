import type { Command } from 'commander';
import { parseFigmaUrl } from '../../figma/url-parser.js';
import { fetchFigmaNode } from '../../figma/mcp-client.js';
import { transformFigmaNode } from '../../figma/transform.js';
import { formatStandard } from '../../snapshot/format-standard.js';
import { formatDetailed } from '../../snapshot/format-detailed.js';
import { formatMinimal } from '../../snapshot/format-minimal.js';

export function registerFigmaCommands(program: Command): void {
  program
    .command('figma [url]')
    .description('Convert Figma design to text format')
    .option('--file <key>', 'Figma file key')
    .option('--node <id>', 'Figma node ID')
    .option('-d, --detailed', 'Include visual properties')
    .option('-m, --minimal', 'Interactive elements only')
    .action(async (url, opts) => {
      let fileKey: string;
      let nodeId: string | undefined;

      if (url) {
        const parsed = parseFigmaUrl(url);
        fileKey = parsed.fileKey;
        nodeId = parsed.nodeId;
      } else {
        fileKey = opts.file;
        nodeId = opts.node;
      }

      if (opts.node) nodeId = opts.node;

      const figmaData = await fetchFigmaNode(fileKey, nodeId);

      const origin = figmaData.absoluteBoundingBox
        ? { x: figmaData.absoluteBoundingBox.x, y: figmaData.absoluteBoundingBox.y }
        : { x: 0, y: 0 };

      const tree = [transformFigmaNode(figmaData, origin)];

      let counter = 0;
      function assignRefs(nodes: any[]): void {
        for (const node of nodes) {
          counter++;
          node.ref = `f${counter}`;
          assignRefs(node.children ?? []);
        }
      }
      assignRefs(tree);

      const level = opts.minimal ? 'minimal' : opts.detailed ? 'detailed' : 'standard';
      let output: string;
      switch (level) {
        case 'minimal':
          output = formatMinimal(tree);
          break;
        case 'detailed':
          output = formatDetailed(tree);
          break;
        default:
          output = formatStandard(tree);
          break;
      }

      process.stdout.write(output);
    });
}
