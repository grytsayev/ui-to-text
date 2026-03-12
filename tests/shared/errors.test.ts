import { describe, it, expect } from 'vitest';
import { UitxtError, ExitCode, formatError } from '../../src/shared/errors.js';

describe('UitxtError', () => {
  it('formats error with code and message', () => {
    const err = new UitxtError(ExitCode.DaemonNotRunning, 'Daemon not running. Run `uitxt start` to launch a browser session.');
    expect(formatError(err)).toBe('ERROR [2]: Daemon not running. Run `uitxt start` to launch a browser session.');
  });

  it('formats stale ref error', () => {
    const err = new UitxtError(ExitCode.StaleRef, 'Ref s4 is stale — snapshot has changed. Run `uitxt snap` to get fresh refs.');
    expect(formatError(err)).toBe('ERROR [3]: Ref s4 is stale — snapshot has changed. Run `uitxt snap` to get fresh refs.');
  });
});
