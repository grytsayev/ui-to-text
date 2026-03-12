import { UitxtError, ExitCode } from '../shared/errors.js';

export interface FigmaFileData {
  document: any;
  name: string;
}

export async function fetchFigmaNode(
  fileUrlOrKey: string,
  nodeId?: string,
): Promise<any> {
  throw new UitxtError(
    ExitCode.DependencyMissing,
    'Figma MCP integration not yet implemented. This will connect to the Figma MCP server to fetch design data.',
  );
}
