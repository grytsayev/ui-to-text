import { readFileSync, existsSync } from 'node:fs';
import { resolveHomePath } from '../shared/config.js';
import { UitxtError, ExitCode } from '../shared/errors.js';
import type { DaemonInfo } from '../shared/types.js';

export function readDaemonInfo(path?: string): DaemonInfo | null {
  const infoPath = path ?? resolveHomePath('~/.uitxt/daemon.json');
  if (!existsSync(infoPath)) return null;

  const info: DaemonInfo = JSON.parse(readFileSync(infoPath, 'utf-8'));

  try {
    process.kill(info.pid, 0);
    return info;
  } catch {
    return null;
  }
}

export function isDaemonAlive(path?: string): boolean {
  return readDaemonInfo(path) !== null;
}

function getDaemonUrl(path?: string): string {
  const info = readDaemonInfo(path);
  if (!info) {
    throw new UitxtError(ExitCode.DaemonNotRunning, 'Daemon not running. Run `uitxt start` to launch a browser session.');
  }
  return `http://127.0.0.1:${info.port}`;
}

export async function daemonRequest<T = unknown>(
  method: 'GET' | 'POST',
  path: string,
  body?: Record<string, unknown>,
): Promise<T> {
  const url = getDaemonUrl();
  const response = await fetch(`${url}${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!response.ok) {
    const text = await response.text();
    throw new UitxtError(ExitCode.GeneralError, `Daemon error: ${text}`);
  }

  return response.json() as Promise<T>;
}
