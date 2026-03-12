import { describe, it, expect } from 'vitest';
import { loadConfig, resolveHomePath } from '../../src/shared/config.js';

describe('resolveHomePath', () => {
  it('expands ~ to home directory', () => {
    const result = resolveHomePath('~/.uitxt/config.json');
    expect(result).not.toContain('~');
    expect(result).toContain('.uitxt/config.json');
  });

  it('leaves absolute paths unchanged', () => {
    const result = resolveHomePath('/tmp/test');
    expect(result).toBe('/tmp/test');
  });
});

describe('loadConfig', () => {
  it('returns defaults when no config file exists', () => {
    const config = loadConfig('/tmp/nonexistent-uitxt-config.json');
    expect(config.port).toBe(7600);
    expect(config.defaultFormat).toBe('standard');
    expect(config.idleTimeoutMinutes).toBe(30);
  });
});
