export interface UINode {
  role: string;
  name: string;
  ref: string | null;
  backendNodeId: number;
  box: BoundingBox | null;
  styles: Record<string, string>;
  properties: Record<string, string | number | boolean>;
  children: UINode[];
}

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Snapshot {
  nodes: UINode[];
  url: string;
  title: string;
  timestamp: number;
}

export type RefPrefix = 's' | 'f' | 'e';

export interface RefEntry {
  ref: string;
  backendNodeId: number;
  role: string;
  name: string;
}

export type VerbosityLevel = 'minimal' | 'standard' | 'detailed';

export interface SnapOptions {
  level: VerbosityLevel;
  fullPage: boolean;
  limit: number;
  region: string | null;
  showHidden: boolean;
}

export interface DaemonInfo {
  pid: number;
  port: number;
  startedAt: string;
}
