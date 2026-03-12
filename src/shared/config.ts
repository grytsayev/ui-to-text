import { readFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_PORT, DEFAULT_IDLE_TIMEOUT_MINUTES } from './constants.js';
import type { VerbosityLevel } from './types.js';

export interface UitxtConfig {
  port: number;
  defaultFormat: VerbosityLevel;
  idleTimeoutMinutes: number;
  modelsPath: string;
}

const DEFAULT_CONFIG: UitxtConfig = {
  port: DEFAULT_PORT,
  defaultFormat: 'standard',
  idleTimeoutMinutes: DEFAULT_IDLE_TIMEOUT_MINUTES,
  modelsPath: resolveHomePath('~/.uitxt/models'),
};

export function resolveHomePath(p: string): string {
  if (p.startsWith('~/')) {
    return join(homedir(), p.slice(2));
  }
  return p;
}

export function loadConfig(configPath?: string): UitxtConfig {
  const path = configPath ?? resolveHomePath('~/.uitxt/config.json');
  if (!existsSync(path)) {
    return { ...DEFAULT_CONFIG };
  }
  const raw = JSON.parse(readFileSync(path, 'utf-8'));
  return {
    ...DEFAULT_CONFIG,
    ...raw,
    modelsPath: raw.modelsPath ? resolveHomePath(raw.modelsPath) : DEFAULT_CONFIG.modelsPath,
  };
}
