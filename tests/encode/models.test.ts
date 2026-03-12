import { describe, it, expect } from 'vitest';
import { getModelPaths, isModelDownloaded } from '../../src/encode/models.js';

describe('getModelPaths', () => {
  it('returns expected model file paths', () => {
    const paths = getModelPaths('/tmp/test-models');
    expect(paths.yolo).toContain('yolo');
    expect(paths.florence).toContain('florence');
  });
});

describe('isModelDownloaded', () => {
  it('returns false when models directory does not exist', () => {
    expect(isModelDownloaded('/tmp/nonexistent-uitxt-models-xyz')).toBe(false);
  });
});
