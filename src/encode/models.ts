import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { loadConfig } from '../shared/config.js';

export interface ModelPaths {
  yolo: string;
  florence: string;
  modelsDir: string;
}

export function getModelPaths(modelsDir?: string): ModelPaths {
  const dir = modelsDir ?? loadConfig().modelsPath;
  return {
    yolo: join(dir, 'omniparser-yolo.onnx'),
    florence: join(dir, 'omniparser-florence2.onnx'),
    modelsDir: dir,
  };
}

export function isModelDownloaded(modelsDir?: string): boolean {
  const paths = getModelPaths(modelsDir);
  return existsSync(paths.yolo) && existsSync(paths.florence);
}

export async function downloadModels(modelsDir?: string): Promise<void> {
  const paths = getModelPaths(modelsDir);
  mkdirSync(paths.modelsDir, { recursive: true });
  console.log(`Models will be downloaded to ${paths.modelsDir}`);
  console.log('Model download not yet implemented — place ONNX files manually.');
}

export function cleanModels(modelsDir?: string): void {
  try {
    const paths = getModelPaths(modelsDir);
    rmSync(paths.modelsDir, { recursive: true });
    console.log(`Cleaned ${paths.modelsDir}`);
  } catch {
    // Directory may not exist — nothing to clean
  }
}
