import { spawn } from 'node:child_process';
import { resolveHomePath, loadConfig } from '../shared/config.js';
import { readDaemonInfo } from './client.js';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __filename = fileURLToPath(import.meta.url);
const __dirnamePath = dirname(__filename);

export async function launchDaemon(port?: number): Promise<number> {
  const config = loadConfig();
  const daemonPort = port ?? config.port;

  const serverPath = join(__dirnamePath, '..', 'daemon', 'server.ts');

  const child = spawn('npx', ['tsx', serverPath, String(daemonPort)], {
    detached: true,
    stdio: 'ignore',
    env: { ...process.env },
  });

  child.unref();

  const daemonInfoPath = resolveHomePath('~/.uitxt/daemon.json');
  const maxWait = 10000;
  const start = Date.now();

  while (Date.now() - start < maxWait) {
    await new Promise(r => setTimeout(r, 200));
    const info = readDaemonInfo(daemonInfoPath);
    if (info) return info.port;
  }

  throw new Error('Daemon failed to start within 10s');
}
