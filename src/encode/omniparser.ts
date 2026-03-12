import { UitxtError, ExitCode } from '../shared/errors.js';
import { isModelDownloaded } from './models.js';
import type { BoundingBox } from '../shared/types.js';

export interface DetectedElement {
  type: string;
  box: BoundingBox;
  confidence: number;
  description: string;
}

export async function detectElements(imagePath: string): Promise<DetectedElement[]> {
  if (!isModelDownloaded()) {
    throw new UitxtError(
      ExitCode.DependencyMissing,
      'OmniParser models not found. Run `uitxt models download` first.',
    );
  }

  throw new UitxtError(
    ExitCode.GeneralError,
    'OmniParser inference not yet implemented. Place ONNX models in ~/.uitxt/models/ and implement ONNX runtime integration.',
  );
}
