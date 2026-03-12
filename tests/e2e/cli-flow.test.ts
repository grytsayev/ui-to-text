import { describe, it, expect } from 'vitest';
import { execSync } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const CLI = resolve(__dirname, '../../bin/uitxt.ts');
const run = (args: string) => execSync(`npx tsx ${CLI} ${args}`, { encoding: 'utf-8', timeout: 10000 });

describe('CLI integration', () => {
  it('shows help', () => {
    const output = run('--help');
    expect(output).toContain('uitxt');
    expect(output).toContain('start');
    expect(output).toContain('snap');
    expect(output).toContain('click');
    expect(output).toContain('figma');
    expect(output).toContain('encode');
  });

  it('shows version', () => {
    const output = run('--version');
    expect(output.trim()).toBe('0.1.0');
  });

  it('status reports daemon not running', () => {
    const output = run('status');
    expect(output).toContain('not running');
  });
});
