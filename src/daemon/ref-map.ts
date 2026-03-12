import type { RefPrefix } from '../shared/types.js';

interface RefInput {
  backendNodeId: number;
  role: string;
  name: string;
}

export class RefMap {
  private refToNodeId = new Map<string, number>();
  private nodeIdToRef = new Map<number, string>();
  private counter = 0;

  constructor(private prefix: RefPrefix) {}

  assign(nodes: RefInput[]): void {
    this.refToNodeId.clear();
    this.nodeIdToRef.clear();
    this.counter = 0;

    for (const node of nodes) {
      this.counter++;
      const ref = `${this.prefix}${this.counter}`;
      this.refToNodeId.set(ref, node.backendNodeId);
      this.nodeIdToRef.set(node.backendNodeId, ref);
    }
  }

  resolve(ref: string): number | null {
    return this.refToNodeId.get(ref) ?? null;
  }

  getRef(backendNodeId: number): string | null {
    return this.nodeIdToRef.get(backendNodeId) ?? null;
  }

  get size(): number {
    return this.refToNodeId.size;
  }
}
