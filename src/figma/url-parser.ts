export interface FigmaRef {
  fileKey: string;
  nodeId: string | undefined;
}

export function parseFigmaUrl(input: string): FigmaRef {
  const url = new URL(input);
  const pathParts = url.pathname.split('/');
  const designIndex = pathParts.indexOf('design');
  const fileKey = pathParts[designIndex + 1] ?? pathParts[2];

  const nodeIdRaw = url.searchParams.get('node-id');
  const nodeId = nodeIdRaw ? nodeIdRaw.replace('-', ':') : undefined;

  return { fileKey, nodeId };
}
