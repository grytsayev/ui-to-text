import { describe, it, expect } from 'vitest';
import { readDaemonInfo, isDaemonAlive } from '../../src/cli/client.js';

describe('readDaemonInfo', () => {
  it('returns null when daemon.json does not exist', () => {
    const info = readDaemonInfo('/tmp/nonexistent-uitxt/daemon.json');
    expect(info).toBeNull();
  });
});
