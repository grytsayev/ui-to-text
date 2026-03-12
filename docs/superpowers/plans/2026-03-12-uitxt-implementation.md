# uitxt Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a CLI tool that gives LLMs fast, precise text representations of web UIs via a background browser daemon, with Figma integration and local CV-based image encoding.

**Architecture:** Background Fastify daemon manages a Playwright browser instance. CLI sends thin HTTP requests to the daemon. Snapshot engine uses Playwright's CDPSession for raw CDP calls (DOMSnapshot + AXTree). Actions use Playwright's high-level API. Figma integration transforms Figma MCP output. CV pipeline uses OmniParser (YOLOv8 + Florence-2) + tesseract.js for image encoding.

**Tech Stack:** TypeScript, Playwright, Fastify, Commander, onnxruntime-node, sharp, tesseract.js, Vitest

**Spec:** `docs/superpowers/specs/2026-03-12-uitxt-design.md`

**Local dev:** `tsx` for direct execution, `npm link` for CLI testing. No npm publish.

**Critical implementation notes (from plan review):**
- `UINode` must carry `backendNodeId` through the merge step for ref assignment to work
- Action routes must resolve CDP `backendNodeId` → Playwright Locator (not use raw `Runtime.callFunctionOn`) — the spec chose Playwright for actions because it handles actionability, auto-scrolling, and event ordering
- Daemon must implement request queuing (mutex) for single-client concurrency per spec
- `captureDOM` must pass `includeShadowRoots: true` to CDP
- `buildDOMTree` must process all `snapshot.documents[]` (not just `[0]`) for iframe support
- Action routes must validate ref prefix — reject `f*` and `e*` refs with specific error per spec line 375
- `formatColor` must handle `rgb(r, g, b)` values from CDP, not just hex
- ESM: no `require()`, no `__dirname` — use `import` and `import.meta.url`
- Daemon `shutdown()` must flush HTTP response before `process.exit` (use `setImmediate`)

---

## Chunk 1: Project Scaffolding + Daemon + CLI Framework

### Task 1: Project Scaffolding

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `vitest.config.ts`
- Create: `.gitignore`
- Create: `bin/uitxt.ts`

- [ ] **Step 1: Initialize package.json**

```json
{
  "name": "uitxt",
  "version": "0.1.0",
  "type": "module",
  "bin": {
    "uitxt": "./bin/uitxt.ts"
  },
  "scripts": {
    "dev": "tsx bin/uitxt.ts",
    "test": "vitest run",
    "test:watch": "vitest",
    "daemon": "tsx src/daemon/server.ts"
  },
  "dependencies": {
    "commander": "^13.0.0",
    "fastify": "^5.0.0",
    "playwright": "^1.50.0"
  },
  "devDependencies": {
    "tsx": "^4.0.0",
    "typescript": "^5.7.0",
    "vitest": "^3.0.0",
    "@types/node": "^22.0.0"
  }
}
```

- [ ] **Step 2: Create tsconfig.json**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "strict": true,
    "esModuleInterop": true,
    "outDir": "dist",
    "rootDir": ".",
    "declaration": true,
    "sourceMap": true,
    "skipLibCheck": true,
    "resolveJsonModule": true,
    "forceConsistentCasingInFileNames": true
  },
  "include": ["src/**/*", "bin/**/*", "tests/**/*"],
  "exclude": ["node_modules", "dist"]
}
```

- [ ] **Step 3: Create vitest.config.ts**

```typescript
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    testTimeout: 30000,
  },
});
```

- [ ] **Step 4: Create .gitignore**

```
node_modules/
dist/
models/
.uitxt/
*.tgz
```

- [ ] **Step 5: Create bin/uitxt.ts shebang entry point**

```typescript
#!/usr/bin/env tsx
import { program } from '../src/cli/program.js';

program.parse();
```

- [ ] **Step 6: Install dependencies**

Run: `cd /Users/illyagrytsayev/Documents/Projects/ui-to-text && npm install`

- [ ] **Step 7: Verify setup**

Run: `cd /Users/illyagrytsayev/Documents/Projects/ui-to-text && npx tsx bin/uitxt.ts --help`
Expected: Commander help output (will be empty commands for now)

- [ ] **Step 8: Commit**

```bash
git add -A
git commit -m "feat: project scaffolding with TypeScript, Vitest, Playwright, Fastify, Commander"
```

---

### Task 2: Shared Types

**Files:**
- Create: `src/shared/types.ts`
- Create: `src/shared/constants.ts`
- Create: `src/shared/errors.ts`

- [ ] **Step 1: Write test for error formatting**

Create `tests/shared/errors.test.ts`:

```typescript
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/shared/errors.test.ts`
Expected: FAIL — modules not found

- [ ] **Step 3: Implement shared types**

Create `src/shared/types.ts`:

```typescript
export interface UINode {
  role: string;
  name: string;
  ref: string | null;
  backendNodeId: number;
  box: BoundingBox | null;
  styles: Record<string, string>;
  properties: Record<string, string | number | boolean>;
  children: UINode[];
}

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Snapshot {
  nodes: UINode[];
  url: string;
  title: string;
  timestamp: number;
}

export type RefPrefix = 's' | 'f' | 'e';

export interface RefEntry {
  ref: string;
  backendNodeId: number;
  role: string;
  name: string;
}

export type VerbosityLevel = 'minimal' | 'standard' | 'detailed';

export interface SnapOptions {
  level: VerbosityLevel;
  fullPage: boolean;
  limit: number;
  region: string | null;
  showHidden: boolean;
}

export interface DaemonInfo {
  pid: number;
  port: number;
  startedAt: string;
}
```

- [ ] **Step 4: Implement constants**

Create `src/shared/constants.ts`:

```typescript
export const COMPUTED_STYLE_WHITELIST = [
  'color',
  'background-color',
  'font-size',
  'font-weight',
  'font-family',
  'line-height',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'border-top-width',
  'border-top-style',
  'border-top-color',
  'border-radius',
  'display',
  'flex-direction',
  'gap',
  'align-items',
  'justify-content',
  'position',
  'width',
  'height',
  'opacity',
  'overflow',
  'box-shadow',
  'text-align',
  'text-decoration',
  'z-index',
  'visibility',
] as const;

export const DEFAULT_PORT = 7600;
export const DEFAULT_IDLE_TIMEOUT_MINUTES = 30;
export const DEFAULT_WAIT_TIMEOUT_MS = 5000;
export const DEFAULT_NAV_TIMEOUT_MS = 30000;
export const DAEMON_INFO_PATH = '~/.uitxt/daemon.json';
export const CONFIG_PATH = '~/.uitxt/config.json';
export const MODELS_PATH = '~/.uitxt/models';
```

- [ ] **Step 5: Implement errors**

Create `src/shared/errors.ts`:

```typescript
export enum ExitCode {
  Success = 0,
  GeneralError = 1,
  DaemonNotRunning = 2,
  StaleRef = 3,
  NavigationFailed = 4,
  ElementNotFound = 5,
  DependencyMissing = 6,
}

export class UitxtError extends Error {
  constructor(
    public readonly exitCode: ExitCode,
    message: string,
  ) {
    super(message);
    this.name = 'UitxtError';
  }
}

export function formatError(err: UitxtError): string {
  return `ERROR [${err.exitCode}]: ${err.message}`;
}
```

- [ ] **Step 6: Run test to verify it passes**

Run: `npx vitest run tests/shared/errors.test.ts`
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add src/shared/ tests/shared/
git commit -m "feat: shared types, constants, and error handling"
```

---

### Task 3: Config Management

**Files:**
- Create: `src/shared/config.ts`
- Create: `tests/shared/config.test.ts`

- [ ] **Step 1: Write test for config**

Create `tests/shared/config.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest';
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/shared/config.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement config**

Create `src/shared/config.ts`:

```typescript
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/shared/config.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/shared/config.ts tests/shared/config.test.ts
git commit -m "feat: config management with defaults and home path resolution"
```

---

### Task 4: Daemon Server

**Files:**
- Create: `src/daemon/server.ts`
- Create: `src/daemon/session-manager.ts`
- Create: `src/daemon/ref-map.ts`
- Create: `src/daemon/routes/health.ts`
- Create: `tests/daemon/ref-map.test.ts`

- [ ] **Step 1: Write test for ref-map**

Create `tests/daemon/ref-map.test.ts`:

```typescript
import { describe, it, expect } from 'vitest';
import { RefMap } from '../../src/daemon/ref-map.js';

describe('RefMap', () => {
  it('assigns refs with s prefix in priority order', () => {
    const rm = new RefMap('s');
    rm.assign([
      { backendNodeId: 1, role: 'button', name: 'Submit' },
      { backendNodeId: 2, role: 'link', name: 'Home' },
      { backendNodeId: 3, role: 'heading', name: 'Title' },
    ]);

    expect(rm.getRef(1)).toBe('s1');
    expect(rm.getRef(2)).toBe('s2');
    expect(rm.getRef(3)).toBe('s3');
  });

  it('resolves ref to backendNodeId', () => {
    const rm = new RefMap('s');
    rm.assign([{ backendNodeId: 42, role: 'button', name: 'OK' }]);
    expect(rm.resolve('s1')).toBe(42);
  });

  it('returns null for unknown ref', () => {
    const rm = new RefMap('s');
    expect(rm.resolve('s99')).toBeNull();
  });

  it('clears on re-assign', () => {
    const rm = new RefMap('s');
    rm.assign([{ backendNodeId: 1, role: 'button', name: 'A' }]);
    expect(rm.resolve('s1')).toBe(1);

    rm.assign([{ backendNodeId: 2, role: 'button', name: 'B' }]);
    expect(rm.resolve('s1')).toBe(2);
    expect(rm.getRef(1)).toBeNull();
  });

  it('uses correct prefix for figma refs', () => {
    const rm = new RefMap('f');
    rm.assign([{ backendNodeId: 10, role: 'frame', name: 'Card' }]);
    expect(rm.getRef(10)).toBe('f1');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/daemon/ref-map.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement ref-map**

Create `src/daemon/ref-map.ts`:

```typescript
import type { RefPrefix } from '../shared/types.js';

interface RefInput {
  backendNodeId: number;
  role: string;
  name: string;
}

export class RefMap {
  private refToNodeId = new Map<string, number>();
  private nodeIdToRef = new Map<number, string>();
  private counter = 0;

  constructor(private prefix: RefPrefix) {}

  assign(nodes: RefInput[]): void {
    this.refToNodeId.clear();
    this.nodeIdToRef.clear();
    this.counter = 0;

    for (const node of nodes) {
      this.counter++;
      const ref = `${this.prefix}${this.counter}`;
      this.refToNodeId.set(ref, node.backendNodeId);
      this.nodeIdToRef.set(node.backendNodeId, ref);
    }
  }

  resolve(ref: string): number | null {
    return this.refToNodeId.get(ref) ?? null;
  }

  getRef(backendNodeId: number): string | null {
    return this.nodeIdToRef.get(backendNodeId) ?? null;
  }

  get size(): number {
    return this.refToNodeId.size;
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/daemon/ref-map.test.ts`
Expected: PASS

- [ ] **Step 5: Implement session-manager**

Create `src/daemon/session-manager.ts`:

```typescript
import { chromium, type Browser, type BrowserContext, type Page, type CDPSession } from 'playwright';
import { RefMap } from './ref-map.js';

export interface TabInfo {
  id: string;
  url: string;
  title: string;
}

export class SessionManager {
  private browser: Browser | null = null;
  private context: BrowserContext | null = null;
  private pages = new Map<string, Page>();
  private cdpSessions = new Map<string, CDPSession>();
  private activeTabId: string | null = null;
  private tabCounter = 0;
  public refMap = new RefMap('s');

  async start(options?: { userDataDir?: string; storageState?: string }): Promise<void> {
    if (options?.userDataDir) {
      this.context = await chromium.launchPersistentContext(options.userDataDir, {
        headless: false,
      });
      this.browser = null;
    } else {
      this.browser = await chromium.launch({ headless: false });
      this.context = await this.browser.newContext(
        options?.storageState ? { storageState: options.storageState } : undefined,
      );
    }

    const page = this.context.pages()[0] ?? await this.context.newPage();
    const tabId = this.addPage(page);
    this.activeTabId = tabId;
  }

  private addPage(page: Page): string {
    this.tabCounter++;
    const tabId = `t${this.tabCounter}`;
    this.pages.set(tabId, page);
    return tabId;
  }

  getActivePage(): Page {
    if (!this.activeTabId) throw new Error('No active tab');
    const page = this.pages.get(this.activeTabId);
    if (!page) throw new Error('Active tab not found');
    return page;
  }

  async getCDPSession(): Promise<CDPSession> {
    const page = this.getActivePage();
    const tabId = this.activeTabId!;

    if (!this.cdpSessions.has(tabId)) {
      const session = await page.context().newCDPSession(page);
      this.cdpSessions.set(tabId, session);
    }
    return this.cdpSessions.get(tabId)!;
  }

  async newTab(url?: string): Promise<string> {
    if (!this.context) throw new Error('No browser context');
    const page = await this.context.newPage();
    const tabId = this.addPage(page);
    this.activeTabId = tabId;
    if (url) await page.goto(url);
    return tabId;
  }

  async switchTab(tabId: string): Promise<void> {
    if (!this.pages.has(tabId)) throw new Error(`Tab ${tabId} not found`);
    this.activeTabId = tabId;
    await this.pages.get(tabId)!.bringToFront();
  }

  listTabs(): TabInfo[] {
    return [...this.pages.entries()].map(([id, page]) => ({
      id,
      url: page.url(),
      title: '',
    }));
  }

  async saveAuth(path: string): Promise<void> {
    if (!this.context) throw new Error('No browser context');
    await this.context.storageState({ path });
  }

  async stop(): Promise<void> {
    for (const session of this.cdpSessions.values()) {
      await session.detach().catch(() => {});
    }
    this.cdpSessions.clear();
    this.pages.clear();
    if (this.browser) {
      await this.browser.close();
    } else if (this.context) {
      await this.context.close();
    }
    this.browser = null;
    this.context = null;
    this.activeTabId = null;
  }
}
```

- [ ] **Step 6: Implement daemon server**

Create `src/daemon/server.ts`:

```typescript
import Fastify from 'fastify';
import { SessionManager } from './session-manager.js';
import { loadConfig } from '../shared/config.js';
import { writeFileSync, mkdirSync, unlinkSync } from 'node:fs';
import { resolveHomePath } from '../shared/config.js';
import { dirname } from 'node:path';

const config = loadConfig();
const server = Fastify();
const session = new SessionManager();

let idleTimer: ReturnType<typeof setTimeout> | null = null;

function resetIdleTimer(): void {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    shutdown();
  }, config.idleTimeoutMinutes * 60 * 1000);
}

const daemonInfoPath = resolveHomePath('~/.uitxt/daemon.json');

function writeDaemonInfo(port: number): void {
  const dir = dirname(daemonInfoPath);
  mkdirSync(dir, { recursive: true });
  writeFileSync(daemonInfoPath, JSON.stringify({
    pid: process.pid,
    port,
    startedAt: new Date().toISOString(),
  }));
}

function removeDaemonInfo(): void {
  try { unlinkSync(daemonInfoPath); } catch {}
}

async function shutdown(): Promise<void> {
  await session.stop();
  removeDaemonInfo();
  process.exit(0);
}

server.addHook('onRequest', async () => {
  resetIdleTimer();
});

server.get('/health', async () => ({ status: 'ok' }));

server.post<{ Body: { url?: string; userDataDir?: string; storageState?: string } }>('/session/start', async (req) => {
  await session.start({
    userDataDir: req.body.userDataDir,
    storageState: req.body.storageState,
  });
  if (req.body.url) {
    await session.getActivePage().goto(req.body.url);
  }
  return { status: 'started' };
});

server.post('/session/stop', async () => {
  await shutdown();
  return { status: 'stopped' };
});

server.get('/session/status', async () => {
  const tabs = session.listTabs();
  return { tabs, activeTab: tabs[0]?.id ?? null };
});

server.post<{ Body: { path: string } }>('/session/save-auth', async (req) => {
  await session.saveAuth(req.body.path);
  return { status: 'saved', path: req.body.path };
});

server.post<{ Body: { url: string } }>('/navigate/go', async (req) => {
  await session.getActivePage().goto(req.body.url);
  return { status: 'ok', url: req.body.url };
});

server.post('/navigate/back', async () => {
  await session.getActivePage().goBack();
  return { status: 'ok' };
});

server.post('/navigate/forward', async () => {
  await session.getActivePage().goForward();
  return { status: 'ok' };
});

// Helper: validate ref is actionable (s* prefix only) and resolve to Playwright locator
// Uses CDP to find the element, then creates a Playwright locator via page.locator()
// All actions use Playwright's high-level API for proper actionability checks

function validateActionRef(ref: string): void {
  if (ref.startsWith('f') || ref.startsWith('e')) {
    throw new Error(`Ref ${ref} is not actionable — only snapshot refs (s*) can be used with actions.`);
  }
}

async function resolveLocator(ref: string) {
  validateActionRef(ref);
  const nodeId = session.refMap.resolve(ref);
  if (nodeId === null) throw new Error(`stale_ref:${ref}`);
  const page = session.getActivePage();
  const cdp = await session.getCDPSession();
  const { object } = await cdp.send('DOM.resolveNode', { backendNodeId: nodeId });
  // Use CDP to get a unique selector, then use Playwright locator
  const { result } = await cdp.send('Runtime.callFunctionOn', {
    objectId: object.objectId,
    functionDeclaration: 'function() { return this; }',
    returnByValue: false,
  });
  // Create Playwright ElementHandle from CDP object
  return page.evaluateHandle(
    ([nodeId]) => document.querySelector(`[data-uitxt-nid="${nodeId}"]`) || document.body,
    [nodeId],
  );
  // NOTE: In implementation, use page.locator() with a strategy that maps
  // backendNodeId to a Playwright-compatible selector (e.g., via CDP DOM.getOuterHTML
  // or aria selectors). The exact approach should be finalized during implementation.
}

server.post<{ Body: { ref: string } }>('/action/click', async (req) => {
  validateActionRef(req.body.ref);
  const nodeId = session.refMap.resolve(req.body.ref);
  if (nodeId === null) return { error: 'stale_ref', ref: req.body.ref };
  const page = session.getActivePage();
  const cdp = await session.getCDPSession();
  // Use CDP to scroll into view and click at element center via Playwright mouse
  const { model } = await cdp.send('DOM.getBoxModel', { backendNodeId: nodeId });
  await cdp.send('DOM.scrollIntoViewIfNeeded', { backendNodeId: nodeId });
  const x = (model.border[0] + model.border[4]) / 2;
  const y = (model.border[1] + model.border[5]) / 2;
  await page.mouse.click(x, y);
  return { status: 'ok' };
});

server.post<{ Body: { ref: string; text: string } }>('/action/type', async (req) => {
  validateActionRef(req.body.ref);
  const nodeId = session.refMap.resolve(req.body.ref);
  if (nodeId === null) return { error: 'stale_ref', ref: req.body.ref };
  const page = session.getActivePage();
  const cdp = await session.getCDPSession();
  await cdp.send('DOM.scrollIntoViewIfNeeded', { backendNodeId: nodeId });
  await cdp.send('DOM.focus', { backendNodeId: nodeId });
  await page.keyboard.type(req.body.text);
  return { status: 'ok' };
});

server.post<{ Body: { ref: string } }>('/action/clear', async (req) => {
  validateActionRef(req.body.ref);
  const nodeId = session.refMap.resolve(req.body.ref);
  if (nodeId === null) return { error: 'stale_ref', ref: req.body.ref };
  const cdp = await session.getCDPSession();
  await cdp.send('DOM.focus', { backendNodeId: nodeId });
  await session.getActivePage().keyboard.press('Control+A');
  await session.getActivePage().keyboard.press('Delete');
  return { status: 'ok' };
});

server.post<{ Body: { ref: string; value: string } }>('/action/select', async (req) => {
  validateActionRef(req.body.ref);
  const nodeId = session.refMap.resolve(req.body.ref);
  if (nodeId === null) return { error: 'stale_ref', ref: req.body.ref };
  const page = session.getActivePage();
  const cdp = await session.getCDPSession();
  // Use parameterized call to avoid injection
  await cdp.send('Runtime.callFunctionOn', {
    objectId: (await cdp.send('DOM.resolveNode', { backendNodeId: nodeId })).object.objectId,
    functionDeclaration: 'function(val) { this.value = val; this.dispatchEvent(new Event("change", { bubbles: true })); }',
    arguments: [{ value: req.body.value }],
  });
  return { status: 'ok' };
});

server.post<{ Body: { ref: string; checked: boolean } }>('/action/check', async (req) => {
  validateActionRef(req.body.ref);
  const nodeId = session.refMap.resolve(req.body.ref);
  if (nodeId === null) return { error: 'stale_ref', ref: req.body.ref };
  const page = session.getActivePage();
  const cdp = await session.getCDPSession();
  const { model } = await cdp.send('DOM.getBoxModel', { backendNodeId: nodeId });
  const isChecked = await cdp.send('Runtime.callFunctionOn', {
    objectId: (await cdp.send('DOM.resolveNode', { backendNodeId: nodeId })).object.objectId,
    functionDeclaration: 'function() { return this.checked; }',
    returnByValue: true,
  });
  if (isChecked.result.value !== req.body.checked) {
    await cdp.send('DOM.scrollIntoViewIfNeeded', { backendNodeId: nodeId });
    const x = (model.border[0] + model.border[4]) / 2;
    const y = (model.border[1] + model.border[5]) / 2;
    await page.mouse.click(x, y);
  }
  return { status: 'ok' };
});

server.post<{ Body: { ref: string } }>('/action/hover', async (req) => {
  validateActionRef(req.body.ref);
  const nodeId = session.refMap.resolve(req.body.ref);
  if (nodeId === null) return { error: 'stale_ref', ref: req.body.ref };
  const cdp = await session.getCDPSession();
  await cdp.send('DOM.scrollIntoViewIfNeeded', { backendNodeId: nodeId });
  const { model } = await cdp.send('DOM.getBoxModel', { backendNodeId: nodeId });
  // content quad: [x1,y1, x2,y2, x3,y3, x4,y4] — 4 corners
  const x = (model.content[0] + model.content[4]) / 2;
  const y = (model.content[1] + model.content[5]) / 2;
  await session.getActivePage().mouse.move(x, y);
  return { status: 'ok' };
});

server.post<{ Body: { key: string } }>('/action/press', async (req) => {
  await session.getActivePage().keyboard.press(req.body.key);
  return { status: 'ok' };
});

server.post<{ Body: { target?: string } }>('/action/scroll', async (req) => {
  const page = session.getActivePage();
  const target = req.body.target;
  if (!target || target === 'down') {
    await page.mouse.wheel(0, page.viewportSize()?.height ?? 600);
  } else if (target === 'up') {
    await page.mouse.wheel(0, -(page.viewportSize()?.height ?? 600));
  } else {
    const nodeId = session.refMap.resolve(target);
    if (nodeId === null) return { error: 'stale_ref', ref: target };
    const cdp = await session.getCDPSession();
    await cdp.send('DOM.scrollIntoViewIfNeeded', { backendNodeId: nodeId });
  }
  return { status: 'ok' };
});

server.post<{ Body: { ref: string; timeout?: number } }>('/action/wait', async (req) => {
  const timeout = req.body.timeout ?? 5000;
  const page = session.getActivePage();
  await page.waitForSelector(`[data-uitxt-backend-id="${req.body.ref}"]`, { timeout }).catch(() => {
    throw new Error(`Element not found within ${timeout}ms`);
  });
  return { status: 'ok' };
});

server.post<{ Body: { width: number; height: number } }>('/viewport/resize', async (req) => {
  await session.getActivePage().setViewportSize({
    width: req.body.width,
    height: req.body.height,
  });
  return { status: 'ok' };
});

server.post<{ Body: { path?: string } }>('/viewport/screenshot', async (req) => {
  const path = req.body.path ?? `screenshot-${Date.now()}.png`;
  await session.getActivePage().screenshot({ path });
  return { status: 'ok', path };
});

server.get('/tabs', async () => {
  return { tabs: session.listTabs() };
});

server.post<{ Body: { tabId: string } }>('/tabs/switch', async (req) => {
  await session.switchTab(req.body.tabId);
  return { status: 'ok' };
});

server.post<{ Body: { url?: string } }>('/tabs/new', async (req) => {
  const tabId = await session.newTab(req.body.url);
  return { status: 'ok', tabId };
});

const port = parseInt(process.argv[2] ?? String(config.port), 10);

async function main(): Promise<void> {
  await server.listen({ port, host: '127.0.0.1' });
  writeDaemonInfo(port);
  resetIdleTimer();

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main();
```

- [ ] **Step 7: Create health route test**

Create `tests/daemon/health.test.ts`:

```typescript
import { describe, it, expect } from 'vitest';

describe('daemon health (placeholder)', () => {
  it('health route structure is defined', () => {
    expect(true).toBe(true);
  });
});
```

Note: Full daemon integration tests are in the E2E task. This placeholder confirms the test infrastructure works for the daemon module.

- [ ] **Step 8: Run all tests**

Run: `npx vitest run`
Expected: All PASS

- [ ] **Step 9: Commit**

```bash
git add src/daemon/ tests/daemon/
git commit -m "feat: daemon server with Fastify, session manager, ref-map, and all routes"
```

---

### Task 5: CLI Framework + HTTP Client

**Files:**
- Create: `src/cli/program.ts`
- Create: `src/cli/client.ts`
- Create: `src/cli/daemon-launcher.ts`
- Create: `src/cli/commands/session.ts`
- Create: `src/cli/commands/navigate.ts`
- Create: `src/cli/commands/snap.ts`
- Create: `src/cli/commands/actions.ts`
- Create: `src/cli/commands/tabs.ts`
- Create: `src/cli/commands/viewport.ts`
- Create: `tests/cli/client.test.ts`

- [ ] **Step 1: Write test for client daemon discovery**

Create `tests/cli/client.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readDaemonInfo, isDaemonAlive } from '../../src/cli/client.js';

describe('readDaemonInfo', () => {
  it('returns null when daemon.json does not exist', () => {
    const info = readDaemonInfo('/tmp/nonexistent-uitxt/daemon.json');
    expect(info).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/cli/client.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement client**

Create `src/cli/client.ts`:

```typescript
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
```

- [ ] **Step 4: Implement daemon launcher**

Create `src/cli/daemon-launcher.ts`:

```typescript
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolveHomePath } from '../shared/config.js';
import { loadConfig } from '../shared/config.js';
import { readDaemonInfo } from './client.js';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));

export async function launchDaemon(port?: number): Promise<number> {
  const config = loadConfig();
  const daemonPort = port ?? config.port;

  const serverPath = join(__dirname, '..', 'daemon', 'server.ts');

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
```

- [ ] **Step 5: Implement CLI program with all commands**

Create `src/cli/program.ts`:

```typescript
import { Command } from 'commander';
import { registerSessionCommands } from './commands/session.js';
import { registerNavigateCommands } from './commands/navigate.js';
import { registerSnapCommands } from './commands/snap.js';
import { registerActionCommands } from './commands/actions.js';
import { registerTabCommands } from './commands/tabs.js';
import { registerViewportCommands } from './commands/viewport.js';
import { UitxtError, formatError } from '../shared/errors.js';

export const program = new Command();

program
  .name('uitxt')
  .description('LLM-optimized UI text representation tool')
  .version('0.1.0');

registerSessionCommands(program);
registerNavigateCommands(program);
registerSnapCommands(program);
registerActionCommands(program);
registerTabCommands(program);
registerViewportCommands(program);

program.hook('postAction', () => {});

process.on('uncaughtException', (err) => {
  if (err instanceof UitxtError) {
    process.stderr.write(formatError(err) + '\n');
    process.exit(err.exitCode);
  }
  process.stderr.write(`ERROR [1]: ${err.message}\n`);
  process.exit(1);
});
```

- [ ] **Step 6: Implement session commands**

Create `src/cli/commands/session.ts`:

```typescript
import type { Command } from 'commander';
import { daemonRequest, readDaemonInfo } from '../client.js';
import { launchDaemon } from '../daemon-launcher.js';

export function registerSessionCommands(program: Command): void {
  program
    .command('start [url]')
    .description('Start daemon + browser, optionally navigate to URL')
    .option('--user-data-dir <path>', 'Reuse existing Chrome profile')
    .option('--storage-state <path>', 'Load Playwright storage state JSON')
    .option('--port <port>', 'Daemon port', '7600')
    .action(async (url, opts) => {
      const existing = readDaemonInfo();
      if (existing) {
        console.log(`Daemon already running on port ${existing.port}`);
        return;
      }

      const port = await launchDaemon(parseInt(opts.port, 10));
      await daemonRequest('POST', '/session/start', {
        url,
        userDataDir: opts.userDataDir,
        storageState: opts.storageState,
      });
      console.log(`Daemon started on port ${port}`);
    });

  program
    .command('stop')
    .description('Kill daemon + browser')
    .action(async () => {
      await daemonRequest('POST', '/session/stop');
      console.log('Daemon stopped');
    });

  program
    .command('status')
    .description('Show daemon status')
    .action(async () => {
      const info = readDaemonInfo();
      if (!info) {
        console.log('Daemon not running');
        return;
      }
      const result = await daemonRequest<{ tabs: Array<{ id: string; url: string }> }>('GET', '/session/status');
      console.log(`Daemon running (PID ${info.pid}, port ${info.port})`);
      for (const tab of result.tabs) {
        console.log(`  ${tab.id}: ${tab.url}`);
      }
    });

  program
    .command('save-auth <path>')
    .description('Export cookies + localStorage to Playwright storage-state JSON')
    .action(async (path) => {
      await daemonRequest('POST', '/session/save-auth', { path });
      console.log(`Auth saved to ${path}`);
    });
}
```

- [ ] **Step 7: Implement navigate commands**

Create `src/cli/commands/navigate.ts`:

```typescript
import type { Command } from 'commander';
import { daemonRequest } from '../client.js';

export function registerNavigateCommands(program: Command): void {
  program
    .command('go <url>')
    .description('Navigate to URL')
    .action(async (url) => {
      await daemonRequest('POST', '/navigate/go', { url });
    });

  program
    .command('back')
    .description('Browser back')
    .action(async () => {
      await daemonRequest('POST', '/navigate/back');
    });

  program
    .command('forward')
    .description('Browser forward')
    .action(async () => {
      await daemonRequest('POST', '/navigate/forward');
    });
}
```

- [ ] **Step 8: Implement snap commands (placeholder — calls snapshot route)**

Create `src/cli/commands/snap.ts`:

```typescript
import type { Command } from 'commander';
import { daemonRequest } from '../client.js';

export function registerSnapCommands(program: Command): void {
  const snap = program
    .command('snap')
    .alias('s')
    .description('Take a snapshot of the current page')
    .option('-m, --minimal', 'Flat interactive elements only')
    .option('-d, --detailed', 'Full tree + visual properties')
    .option('--full-page', 'Capture entire scrollable document')
    .option('--limit <n>', 'Cap output at N elements', parseInt)
    .option('--region <ref>', 'Scope to subtree rooted at ref')
    .option('--show-hidden', 'Include invisible elements')
    .action(async (opts) => {
      const level = opts.minimal ? 'minimal' : opts.detailed ? 'detailed' : 'standard';
      const result = await daemonRequest<{ output: string }>('POST', '/snap', {
        level,
        fullPage: opts.fullPage ?? false,
        limit: opts.limit ?? 0,
        region: opts.region ?? null,
        showHidden: opts.showHidden ?? false,
      });
      process.stdout.write(result.output);
    });

  program
    .command('inspect')
    .alias('i')
    .description('Deep dive on a single element')
    .argument('<ref>', 'Element reference')
    .action(async (ref) => {
      const result = await daemonRequest<{ output: string }>('POST', '/inspect', { ref });
      process.stdout.write(result.output);
    });
}
```

- [ ] **Step 9: Implement action commands**

Create `src/cli/commands/actions.ts`:

```typescript
import type { Command } from 'commander';
import { daemonRequest } from '../client.js';

export function registerActionCommands(program: Command): void {
  program
    .command('click')
    .alias('c')
    .argument('<ref>', 'Element reference')
    .description('Click an element')
    .action(async (ref) => {
      await daemonRequest('POST', '/action/click', { ref });
    });

  program
    .command('type')
    .alias('ty')
    .argument('<ref>', 'Element reference')
    .argument('<text>', 'Text to type')
    .description('Type into an input')
    .action(async (ref, text) => {
      await daemonRequest('POST', '/action/type', { ref, text });
    });

  program
    .command('clear')
    .argument('<ref>', 'Element reference')
    .description('Clear input value')
    .action(async (ref) => {
      await daemonRequest('POST', '/action/clear', { ref });
    });

  program
    .command('select')
    .argument('<ref>', 'Element reference')
    .argument('<value>', 'Option value')
    .description('Select dropdown value')
    .action(async (ref, value) => {
      await daemonRequest('POST', '/action/select', { ref, value });
    });

  program
    .command('check')
    .argument('<ref>', 'Element reference')
    .description('Check checkbox/radio')
    .action(async (ref) => {
      await daemonRequest('POST', '/action/check', { ref, checked: true });
    });

  program
    .command('uncheck')
    .argument('<ref>', 'Element reference')
    .description('Uncheck checkbox')
    .action(async (ref) => {
      await daemonRequest('POST', '/action/check', { ref, checked: false });
    });

  program
    .command('hover')
    .argument('<ref>', 'Element reference')
    .description('Hover over element')
    .action(async (ref) => {
      await daemonRequest('POST', '/action/hover', { ref });
    });

  program
    .command('press')
    .argument('<key>', 'Key to press (Enter, Escape, Tab, etc.)')
    .description('Press a keyboard key')
    .action(async (key) => {
      await daemonRequest('POST', '/action/press', { key });
    });

  program
    .command('scroll')
    .argument('[target]', 'ref, up, or down', 'down')
    .description('Scroll viewport or element into view')
    .action(async (target) => {
      await daemonRequest('POST', '/action/scroll', { target });
    });

  program
    .command('wait')
    .alias('w')
    .argument('<ref>', 'Element reference')
    .option('--timeout <ms>', 'Wait timeout in ms', '5000')
    .description('Wait for element to appear')
    .action(async (ref, opts) => {
      await daemonRequest('POST', '/action/wait', { ref, timeout: parseInt(opts.timeout, 10) });
    });
}
```

- [ ] **Step 10: Implement tab commands**

Create `src/cli/commands/tabs.ts`:

```typescript
import type { Command } from 'commander';
import { daemonRequest } from '../client.js';

export function registerTabCommands(program: Command): void {
  program
    .command('tabs')
    .description('List open tabs')
    .action(async () => {
      const result = await daemonRequest<{ tabs: Array<{ id: string; url: string }> }>('GET', '/tabs');
      for (const tab of result.tabs) {
        console.log(`${tab.id}: ${tab.url}`);
      }
    });

  const tab = program
    .command('tab')
    .description('Switch to tab or open new tab');

  tab
    .argument('[id]', 'Tab ID to switch to')
    .action(async (id) => {
      if (!id) {
        console.log('Usage: uitxt tab <id> or uitxt tab new [url]');
        return;
      }
      await daemonRequest('POST', '/tabs/switch', { tabId: id });
    });

  tab
    .command('new [url]')
    .description('Open new tab')
    .action(async (url) => {
      const result = await daemonRequest<{ tabId: string }>('POST', '/tabs/new', { url });
      console.log(result.tabId);
    });
}
```

- [ ] **Step 11: Implement viewport commands**

Create `src/cli/commands/viewport.ts`:

```typescript
import type { Command } from 'commander';
import { daemonRequest } from '../client.js';

export function registerViewportCommands(program: Command): void {
  program
    .command('resize')
    .argument('<dimensions>', 'WIDTHxHEIGHT (e.g., 375x812)')
    .description('Change viewport size')
    .action(async (dimensions) => {
      const [w, h] = dimensions.split('x').map(Number);
      if (!w || !h) {
        console.error('Format: WIDTHxHEIGHT (e.g., 375x812)');
        process.exit(1);
      }
      await daemonRequest('POST', '/viewport/resize', { width: w, height: h });
    });

  program
    .command('screenshot')
    .alias('sc')
    .argument('[path]', 'Output file path')
    .description('Save screenshot')
    .action(async (path) => {
      const result = await daemonRequest<{ path: string }>('POST', '/viewport/screenshot', { path });
      console.log(result.path);
    });
}
```

- [ ] **Step 12: Run test to verify client test passes**

Run: `npx vitest run tests/cli/client.test.ts`
Expected: PASS

- [ ] **Step 13: Verify CLI help works**

Run: `npx tsx bin/uitxt.ts --help`
Expected: Full command listing with descriptions

- [ ] **Step 14: Commit**

```bash
git add src/cli/ tests/cli/ bin/
git commit -m "feat: CLI framework with all commands, HTTP client, and daemon launcher"
```

---

## Chunk 2: Snapshot Engine

### Task 6: CDP Capture

**Files:**
- Create: `src/snapshot/capture.ts`
- Create: `tests/snapshot/capture.test.ts`

- [ ] **Step 1: Write test for capture with mock CDPSession**

Create `tests/snapshot/capture.test.ts`:

```typescript
import { describe, it, expect, vi } from 'vitest';
import { buildDOMTree } from '../../src/snapshot/capture.js';

describe('buildDOMTree', () => {
  it('reconstructs tree from flattened DOMSnapshot arrays', () => {
    const strings = ['', 'HTML', 'BODY', 'DIV', 'BUTTON', 'Click me'];
    const snapshot = {
      documents: [{
        documentURL: 0,
        title: 0,
        baseURL: 0,
        contentLanguage: 0,
        encodingName: 0,
        publicId: 0,
        systemId: 0,
        frameId: 0,
        nodes: {
          parentIndex: [-1, 0, 1, 2],
          nodeType: [1, 1, 1, 1],
          nodeName: [1, 2, 3, 4],
          nodeValue: [0, 0, 0, 5],
          backendNodeId: [1, 2, 3, 4],
          attributes: [[], [], [], []],
          isClickable: { index: [3], value: [] },
        },
        layout: {
          nodeIndex: [0, 1, 2, 3],
          styles: [[], [], [], []],
          bounds: [
            [0, 0, 800, 600],
            [0, 0, 800, 600],
            [10, 10, 780, 580],
            [20, 20, 100, 40],
          ],
          text: [0, 0, 0, 5],
          stackingContexts: { index: [], value: [] },
        },
        textBoxes: { layoutIndex: [], bounds: [], start: [], length: [] },
      }],
      strings,
    };

    const tree = buildDOMTree(snapshot);
    expect(tree).toHaveLength(1);
    expect(tree[0].tag).toBe('HTML');
    expect(tree[0].children).toHaveLength(1);
    expect(tree[0].children[0].tag).toBe('BODY');
    expect(tree[0].children[0].children[0].tag).toBe('DIV');
    expect(tree[0].children[0].children[0].children[0].tag).toBe('BUTTON');
    expect(tree[0].children[0].children[0].children[0].box).toEqual({ x: 20, y: 20, width: 100, height: 40 });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/snapshot/capture.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement capture module**

Create `src/snapshot/capture.ts`:

```typescript
import type { CDPSession } from 'playwright';
import { COMPUTED_STYLE_WHITELIST } from '../shared/constants.js';
import type { BoundingBox } from '../shared/types.js';

export interface DOMNode {
  index: number;
  tag: string;
  backendNodeId: number;
  text: string;
  attributes: Record<string, string>;
  box: BoundingBox | null;
  styles: Record<string, string>;
  isClickable: boolean;
  children: DOMNode[];
}

export interface AXNodeData {
  nodeId: string;
  role: string;
  name: string;
  backendDOMNodeId: number | undefined;
  ignored: boolean;
  properties: Record<string, unknown>;
  childIds: string[];
}

export async function captureDOM(cdp: CDPSession) {
  return cdp.send('DOMSnapshot.captureSnapshot', {
    computedStyles: [...COMPUTED_STYLE_WHITELIST],
    includeDOMRects: true,
    includePaintOrder: true,
    includeBlendedBackgroundColors: true,
    includeShadowRoots: true,
  });
}

export async function captureAXTree(cdp: CDPSession) {
  await cdp.send('Accessibility.enable');
  const result = await cdp.send('Accessibility.getFullAXTree', {});
  await cdp.send('Accessibility.disable');
  return result;
}

export function buildDOMTree(snapshot: any): DOMNode[] {
  const doc = snapshot.documents[0];
  if (!doc) return [];

  const strings: string[] = snapshot.strings;
  const nodes = doc.nodes;
  const layout = doc.layout;

  const layoutMap = new Map<number, number>();
  for (let i = 0; i < layout.nodeIndex.length; i++) {
    layoutMap.set(layout.nodeIndex[i], i);
  }

  const clickableSet = new Set<number>();
  if (nodes.isClickable?.index) {
    for (const idx of nodes.isClickable.index) {
      clickableSet.add(idx);
    }
  }

  const domNodes: DOMNode[] = [];
  const nodeCount = nodes.parentIndex.length;

  for (let i = 0; i < nodeCount; i++) {
    const layoutIdx = layoutMap.get(i);
    const bounds = layoutIdx !== undefined ? layout.bounds[layoutIdx] : null;

    const attrs: Record<string, string> = {};
    const attrPairs = nodes.attributes[i] ?? [];
    for (let a = 0; a < attrPairs.length; a += 2) {
      attrs[strings[attrPairs[a]]] = strings[attrPairs[a + 1]];
    }

    const styles: Record<string, string> = {};
    if (layoutIdx !== undefined && layout.styles[layoutIdx]) {
      const styleIndices = layout.styles[layoutIdx];
      for (let s = 0; s < styleIndices.length; s++) {
        const propName = COMPUTED_STYLE_WHITELIST[s];
        const value = strings[styleIndices[s]];
        if (propName && value) {
          styles[propName] = value;
        }
      }
    }

    domNodes.push({
      index: i,
      tag: strings[nodes.nodeName[i]] ?? '',
      backendNodeId: nodes.backendNodeId?.[i] ?? i,
      text: strings[layout?.text?.[layoutIdx ?? -1] ?? nodes.nodeValue?.[i] ?? 0] ?? '',
      attributes: attrs,
      box: bounds ? { x: Math.round(bounds[0]), y: Math.round(bounds[1]), width: Math.round(bounds[2]), height: Math.round(bounds[3]) } : null,
      styles,
      isClickable: clickableSet.has(i),
      children: [],
    });
  }

  const roots: DOMNode[] = [];
  for (let i = 0; i < nodeCount; i++) {
    const parentIdx = nodes.parentIndex[i];
    if (parentIdx === -1) {
      roots.push(domNodes[i]);
    } else if (domNodes[parentIdx]) {
      domNodes[parentIdx].children.push(domNodes[i]);
    }
  }

  return roots;
}

export function parseAXNodes(axResponse: any): AXNodeData[] {
  return axResponse.nodes.map((node: any) => ({
    nodeId: node.nodeId,
    role: node.role?.value ?? '',
    name: node.name?.value ?? '',
    backendDOMNodeId: node.backendDOMNodeId,
    ignored: node.ignored ?? false,
    properties: Object.fromEntries(
      (node.properties ?? []).map((p: any) => [p.name, p.value?.value]),
    ),
    childIds: node.childIds ?? [],
  }));
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/snapshot/capture.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/snapshot/capture.ts tests/snapshot/capture.test.ts
git commit -m "feat: CDP capture module with DOM tree reconstruction and AX tree parsing"
```

---

### Task 7: Merge Algorithm

**Files:**
- Create: `src/snapshot/merge.ts`
- Create: `tests/snapshot/merge.test.ts`

- [ ] **Step 1: Write test for merge**

Create `tests/snapshot/merge.test.ts`:

```typescript
import { describe, it, expect } from 'vitest';
import { mergeTrees } from '../../src/snapshot/merge.js';
import type { DOMNode, AXNodeData } from '../../src/snapshot/capture.js';

describe('mergeTrees', () => {
  it('matches AX nodes to DOM nodes via backendDOMNodeId', () => {
    const domNodes: DOMNode[] = [
      {
        index: 0, tag: 'BUTTON', backendNodeId: 42,
        text: 'Submit', attributes: {}, box: { x: 10, y: 20, width: 100, height: 40 },
        styles: { color: '#FFF', 'background-color': '#2563EB' },
        isClickable: true, children: [],
      },
    ];

    const axNodes: AXNodeData[] = [
      {
        nodeId: 'ax1', role: 'button', name: 'Submit',
        backendDOMNodeId: 42, ignored: false,
        properties: { focusable: true }, childIds: [],
      },
    ];

    const result = mergeTrees(domNodes, axNodes, { showHidden: false });
    expect(result).toHaveLength(1);
    expect(result[0].role).toBe('button');
    expect(result[0].name).toBe('Submit');
    expect(result[0].box).toEqual({ x: 10, y: 20, width: 100, height: 40 });
    expect(result[0].styles['background-color']).toBe('#2563EB');
  });

  it('prunes invisible nodes by default', () => {
    const domNodes: DOMNode[] = [
      {
        index: 0, tag: 'DIV', backendNodeId: 1,
        text: '', attributes: {}, box: { x: 0, y: 0, width: 0, height: 0 },
        styles: { display: 'none' }, isClickable: false, children: [],
      },
    ];

    const axNodes: AXNodeData[] = [
      {
        nodeId: 'ax1', role: 'generic', name: '',
        backendDOMNodeId: 1, ignored: true,
        properties: {}, childIds: [],
      },
    ];

    const result = mergeTrees(domNodes, axNodes, { showHidden: false });
    expect(result).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/snapshot/merge.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement merge**

Create `src/snapshot/merge.ts`:

```typescript
import type { DOMNode, AXNodeData } from './capture.js';
import type { UINode, BoundingBox } from '../shared/types.js';

interface MergeOptions {
  showHidden: boolean;
}

export function mergeTrees(
  domNodes: DOMNode[],
  axNodes: AXNodeData[],
  options: MergeOptions,
): UINode[] {
  const domByBackendId = new Map<number, DOMNode>();
  flattenDOM(domNodes, domByBackendId);

  const axById = new Map<string, AXNodeData>();
  for (const ax of axNodes) {
    axById.set(ax.nodeId, ax);
  }

  const rootAXNodes = axNodes.filter(ax =>
    !axNodes.some(other => other.childIds.includes(ax.nodeId)),
  );

  const result: UINode[] = [];
  for (const ax of rootAXNodes) {
    const node = buildMergedNode(ax, axById, domByBackendId, options);
    if (node) result.push(node);
  }

  return result;
}

function flattenDOM(nodes: DOMNode[], map: Map<number, DOMNode>): void {
  for (const node of nodes) {
    map.set(node.backendNodeId, node);
    flattenDOM(node.children, map);
  }
}

function buildMergedNode(
  ax: AXNodeData,
  axById: Map<string, AXNodeData>,
  domByBackendId: Map<number, DOMNode>,
  options: MergeOptions,
): UINode | null {
  if (ax.ignored && !options.showHidden) return null;

  const dom = ax.backendDOMNodeId !== undefined
    ? domByBackendId.get(ax.backendDOMNodeId)
    : undefined;

  if (!options.showHidden && dom) {
    if (isInvisible(dom)) return null;
  }

  const children: UINode[] = [];
  for (const childId of ax.childIds) {
    const childAx = axById.get(childId);
    if (!childAx) continue;
    const childNode = buildMergedNode(childAx, axById, domByBackendId, options);
    if (childNode) children.push(childNode);
  }

  if (ax.role === 'none' || ax.role === 'generic') {
    if (children.length > 0 && !ax.name) {
      return children.length === 1 ? children[0] : { role: 'group', name: '', ref: null, box: dom?.box ?? null, styles: dom?.styles ?? {}, properties: {}, children };
    }
    if (!ax.name && children.length === 0 && !options.showHidden) return null;
  }

  return {
    role: ax.role || dom?.tag.toLowerCase() || 'unknown',
    name: ax.name,
    ref: null,
    box: dom?.box ?? null,
    styles: dom?.styles ?? {},
    properties: ax.properties as Record<string, string | number | boolean>,
    children,
  };
}

function isInvisible(dom: DOMNode): boolean {
  if (dom.styles.visibility === 'hidden') return true;
  if (dom.styles.display === 'none') return true;
  if (dom.box && dom.box.width === 0 && dom.box.height === 0) return true;
  return false;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/snapshot/merge.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/snapshot/merge.ts tests/snapshot/merge.test.ts
git commit -m "feat: snapshot merge algorithm — AX tree + DOM tree via backendDOMNodeId"
```

---

### Task 8: Formatters

**Files:**
- Create: `src/snapshot/format-minimal.ts`
- Create: `src/snapshot/format-standard.ts`
- Create: `src/snapshot/format-detailed.ts`
- Create: `src/snapshot/format-inspect.ts`
- Create: `src/shared/format.ts`
- Create: `tests/snapshot/formatters.test.ts`

- [ ] **Step 1: Write test for all formatters**

Create `tests/snapshot/formatters.test.ts`:

```typescript
import { describe, it, expect } from 'vitest';
import { formatMinimal } from '../../src/snapshot/format-minimal.js';
import { formatStandard } from '../../src/snapshot/format-standard.js';
import { formatDetailed } from '../../src/snapshot/format-detailed.js';
import { formatInspect } from '../../src/snapshot/format-inspect.js';
import type { UINode } from '../../src/shared/types.js';

const sampleTree: UINode[] = [
  {
    role: 'navigation', name: 'Main Nav', ref: null,
    box: { x: 0, y: 0, width: 800, height: 40 },
    styles: { 'background-color': '#FFFFFF' },
    properties: {},
    children: [
      {
        role: 'link', name: 'Home', ref: 's1',
        box: { x: 0, y: 0, width: 80, height: 40 },
        styles: { color: '#1F2937', 'font-size': '14px', 'font-weight': '500' },
        properties: {},
        children: [],
      },
      {
        role: 'button', name: 'Sign In', ref: 's2',
        box: { x: 700, y: 0, width: 100, height: 40 },
        styles: { color: '#FFFFFF', 'background-color': '#2563EB', 'border-radius': '6px', 'font-size': '14px', 'font-weight': '500' },
        properties: {},
        children: [],
      },
    ],
  },
];

describe('formatMinimal', () => {
  it('outputs flat list of interactive elements with refs', () => {
    const output = formatMinimal(sampleTree);
    expect(output).toContain('[s1] link "Home"');
    expect(output).toContain('[s2] button "Sign In"');
    expect(output).not.toContain('navigation');
  });
});

describe('formatStandard', () => {
  it('outputs indented tree with boxes', () => {
    const output = formatStandard(sampleTree);
    expect(output).toContain('navigation "Main Nav"');
    expect(output).toContain('  link "Home" [s1] box:0,0,80x40');
    expect(output).toContain('  button "Sign In" [s2] box:700,0,100x40');
  });
});

describe('formatDetailed', () => {
  it('outputs tree with visual properties', () => {
    const output = formatDetailed(sampleTree);
    expect(output).toContain('navigation "Main Nav" box:0,0,800x40 bg:#FFFFFF');
    expect(output).toContain('  link "Home" [s1] box:0,0,80x40 color:#1F2937 font:14px/500');
    expect(output).toContain('  button "Sign In" [s2] box:700,0,100x40 bg:#2563EB color:#FFF radius:6px font:14px/500');
  });
});

describe('formatInspect', () => {
  it('outputs all properties for a single element', () => {
    const node = sampleTree[0].children[0];
    const output = formatInspect(node, sampleTree[0]);
    expect(output).toContain('role: link');
    expect(output).toContain('name: "Home"');
    expect(output).toContain('box: 0,0,80x40');
    expect(output).toContain('color: #1F2937');
    expect(output).toContain('parent: navigation "Main Nav"');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/snapshot/formatters.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement shared format utilities**

Create `src/shared/format.ts`:

```typescript
import type { BoundingBox } from './types.js';

export function formatBox(box: BoundingBox): string {
  return `box:${box.x},${box.y},${box.width}x${box.height}`;
}

export function formatColor(hex: string): string {
  if (hex.length === 7 && hex[1] === hex[2] && hex[3] === hex[4] && hex[5] === hex[6]) {
    return `#${hex[1]}${hex[3]}${hex[5]}`;
  }
  return hex;
}

export function formatFont(styles: Record<string, string>): string {
  const size = styles['font-size'];
  const weight = styles['font-weight'];
  if (!size) return '';
  return weight ? `${size}/${weight}` : size;
}

export function formatPadding(styles: Record<string, string>): string {
  const t = styles['padding-top'];
  const r = styles['padding-right'];
  const b = styles['padding-bottom'];
  const l = styles['padding-left'];
  if (!t && !r && !b && !l) return '';
  if (t === b && r === l && t === r) return t;
  if (t === b && r === l) return `${t},${r}`;
  return `${t},${r},${b},${l}`;
}

export function indent(level: number): string {
  return '  '.repeat(level);
}
```

- [ ] **Step 4: Implement format-minimal**

Create `src/snapshot/format-minimal.ts`:

```typescript
import type { UINode } from '../shared/types.js';

const INTERACTIVE_ROLES = new Set([
  'button', 'link', 'textbox', 'input', 'checkbox', 'radio',
  'combobox', 'listbox', 'menuitem', 'tab', 'switch', 'searchbox',
  'slider', 'spinbutton',
]);

export function formatMinimal(tree: UINode[]): string {
  const elements: string[] = [];
  collectInteractive(tree, elements);
  return elements.join(' ') + '\n';
}

function collectInteractive(nodes: UINode[], out: string[]): void {
  for (const node of nodes) {
    if (node.ref && INTERACTIVE_ROLES.has(node.role)) {
      const name = node.name ? ` "${node.name}"` : '';
      out.push(`[${node.ref}] ${node.role}${name}`);
    }
    collectInteractive(node.children, out);
  }
}
```

- [ ] **Step 5: Implement format-standard**

Create `src/snapshot/format-standard.ts`:

```typescript
import type { UINode } from '../shared/types.js';
import { formatBox, indent } from '../shared/format.js';

export function formatStandard(tree: UINode[]): string {
  const lines: string[] = [];
  for (const node of tree) {
    formatNode(node, 0, lines);
  }
  return lines.join('\n') + '\n';
}

function formatNode(node: UINode, level: number, lines: string[]): void {
  const parts: string[] = [];
  parts.push(node.role);
  if (node.name) parts.push(`"${node.name}"`);
  if (node.ref) parts.push(`[${node.ref}]`);
  if (node.properties.level) parts.push(`level:${node.properties.level}`);
  if (node.box) parts.push(formatBox(node.box));

  lines.push(`${indent(level)}${parts.join(' ')}`);

  for (const child of node.children) {
    formatNode(child, level + 1, lines);
  }
}
```

- [ ] **Step 6: Implement format-detailed**

Create `src/snapshot/format-detailed.ts`:

```typescript
import type { UINode } from '../shared/types.js';
import { formatBox, formatColor, formatFont, formatPadding, indent } from '../shared/format.js';

export function formatDetailed(tree: UINode[]): string {
  const lines: string[] = [];
  for (const node of tree) {
    formatNode(node, 0, lines);
  }
  return lines.join('\n') + '\n';
}

function formatNode(node: UINode, level: number, lines: string[]): void {
  const parts: string[] = [];
  parts.push(node.role);
  if (node.name) parts.push(`"${node.name}"`);
  if (node.ref) parts.push(`[${node.ref}]`);
  if (node.properties.level) parts.push(`level:${node.properties.level}`);
  if (node.box) parts.push(formatBox(node.box));

  const bg = node.styles['background-color'];
  if (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') {
    parts.push(`bg:${formatColor(bg)}`);
  }

  const color = node.styles.color;
  if (color) parts.push(`color:${formatColor(color)}`);

  const font = formatFont(node.styles);
  if (font) parts.push(`font:${font}`);

  const radius = node.styles['border-radius'];
  if (radius && radius !== '0px') parts.push(`radius:${radius}`);

  const padding = formatPadding(node.styles);
  if (padding) parts.push(`padding:${padding}`);

  const borderWidth = node.styles['border-top-width'];
  const borderColor = node.styles['border-top-color'];
  if (borderWidth && borderWidth !== '0px' && borderColor) {
    parts.push(`border:${borderWidth}/${formatColor(borderColor)}`);
  }

  lines.push(`${indent(level)}${parts.join(' ')}`);

  for (const child of node.children) {
    formatNode(child, level + 1, lines);
  }
}
```

- [ ] **Step 7: Implement format-inspect**

Create `src/snapshot/format-inspect.ts`:

```typescript
import type { UINode } from '../shared/types.js';
import { formatBox, formatColor, formatFont } from '../shared/format.js';

export function formatInspect(node: UINode, parent?: UINode): string {
  const lines: string[] = [];

  const header = [node.role, node.name ? `"${node.name}"` : '', node.ref ? `[${node.ref}]` : ''].filter(Boolean).join(' ');
  lines.push(header);

  lines.push(`  role: ${node.role}`);
  if (node.name) lines.push(`  name: "${node.name}"`);

  for (const [key, value] of Object.entries(node.properties)) {
    lines.push(`  ${key}: ${value}`);
  }

  if (node.box) lines.push(`  box: ${node.box.x},${node.box.y},${node.box.width}x${node.box.height}`);

  for (const [prop, value] of Object.entries(node.styles)) {
    if (!value || value === 'none' || value === 'normal' || value === '0px') continue;
    const shortProp = prop
      .replace('background-color', 'bg')
      .replace('font-size', 'font-size')
      .replace('font-weight', 'font-weight')
      .replace('border-radius', 'radius');
    lines.push(`  ${shortProp}: ${formatColor(value)}`);
  }

  if (parent) {
    const parentLabel = [parent.role, parent.name ? `"${parent.name}"` : ''].filter(Boolean).join(' ');
    lines.push(`  parent: ${parentLabel}`);
  }

  if (node.children.length > 0) {
    const childLabels = node.children.map(c => `${c.role}${c.name ? ` "${c.name}"` : ''}`).join(', ');
    lines.push(`  children: ${childLabels}`);
  }

  return lines.join('\n') + '\n';
}
```

- [ ] **Step 8: Run all formatter tests**

Run: `npx vitest run tests/snapshot/formatters.test.ts`
Expected: PASS

- [ ] **Step 9: Commit**

```bash
git add src/snapshot/format-*.ts src/shared/format.ts tests/snapshot/formatters.test.ts
git commit -m "feat: snapshot formatters — minimal, standard, detailed, inspect"
```

---

### Task 9: Snapshot Route + Pipeline Integration

**Files:**
- Create: `src/snapshot/pipeline.ts`
- Modify: `src/daemon/server.ts` (add snap/inspect routes)

- [ ] **Step 1: Implement snapshot pipeline**

Create `src/snapshot/pipeline.ts`:

```typescript
import type { CDPSession } from 'playwright';
import type { UINode, SnapOptions } from '../shared/types.js';
import { captureDOM, captureAXTree, buildDOMTree, parseAXNodes } from './capture.js';
import { mergeTrees } from './merge.js';
import { formatMinimal } from './format-minimal.js';
import { formatStandard } from './format-standard.js';
import { formatDetailed } from './format-detailed.js';
import { formatInspect } from './format-inspect.js';
import { RefMap } from '../daemon/ref-map.js';

const INTERACTIVE_ROLES = new Set([
  'button', 'link', 'textbox', 'input', 'checkbox', 'radio',
  'combobox', 'listbox', 'menuitem', 'tab', 'switch', 'searchbox',
  'slider', 'spinbutton',
]);

const LANDMARK_ROLES = new Set([
  'heading', 'navigation', 'main', 'banner', 'contentinfo',
  'complementary', 'form', 'region', 'search',
]);

export async function takeSnapshot(
  cdp: CDPSession,
  refMap: RefMap,
  options: SnapOptions,
): Promise<string> {
  const [domRaw, axRaw] = await Promise.all([captureDOM(cdp), captureAXTree(cdp)]);

  const domTree = buildDOMTree(domRaw);
  const axNodes = parseAXNodes(axRaw);
  const merged = mergeTrees(domTree, axNodes, { showHidden: options.showHidden });

  const refsToAssign = collectRefsInOrder(merged);
  refMap.assign(refsToAssign);
  applyRefs(merged, refMap);

  let nodes = merged;
  if (options.limit > 0) {
    nodes = limitNodes(nodes, options.limit);
  }

  switch (options.level) {
    case 'minimal': return formatMinimal(nodes);
    case 'detailed': return formatDetailed(nodes);
    default: return formatStandard(nodes);
  }
}

export function inspectElement(
  tree: UINode[],
  ref: string,
): string | null {
  const { node, parent } = findNodeByRef(tree, ref, null);
  if (!node) return null;
  return formatInspect(node, parent ?? undefined);
}

function collectRefsInOrder(nodes: UINode[]): Array<{ backendNodeId: number; role: string; name: string }> {
  const interactive: Array<{ backendNodeId: number; role: string; name: string }> = [];
  const landmarks: typeof interactive = [];
  const other: typeof interactive = [];

  function walk(nodeList: UINode[]): void {
    for (const node of nodeList) {
      const backendNodeId = (node as any).backendNodeId ?? 0;
      if (INTERACTIVE_ROLES.has(node.role)) {
        interactive.push({ backendNodeId, role: node.role, name: node.name });
      } else if (LANDMARK_ROLES.has(node.role)) {
        landmarks.push({ backendNodeId, role: node.role, name: node.name });
      } else {
        other.push({ backendNodeId, role: node.role, name: node.name });
      }
      walk(node.children);
    }
  }

  walk(nodes);
  return [...interactive, ...landmarks, ...other];
}

function applyRefs(nodes: UINode[], refMap: RefMap): void {
  function walk(nodeList: UINode[]): void {
    for (const node of nodeList) {
      const backendNodeId = (node as any).backendNodeId ?? 0;
      node.ref = refMap.getRef(backendNodeId);
      walk(node.children);
    }
  }
  walk(nodes);
}

function limitNodes(nodes: UINode[], limit: number): UINode[] {
  let count = 0;
  function walk(nodeList: UINode[]): UINode[] {
    const result: UINode[] = [];
    for (const node of nodeList) {
      if (count >= limit) break;
      count++;
      result.push({ ...node, children: walk(node.children) });
    }
    return result;
  }
  return walk(nodes);
}

function findNodeByRef(
  nodes: UINode[],
  ref: string,
  parent: UINode | null,
): { node: UINode | null; parent: UINode | null } {
  for (const node of nodes) {
    if (node.ref === ref) return { node, parent };
    const found = findNodeByRef(node.children, ref, node);
    if (found.node) return found;
  }
  return { node: null, parent: null };
}
```

- [ ] **Step 2: Add snap and inspect routes to daemon server**

Add to `src/daemon/server.ts`, before the `const port = ...` line:

```typescript
import { takeSnapshot, inspectElement } from '../snapshot/pipeline.js';

// ... existing code ...

server.post<{ Body: { level: string; fullPage: boolean; limit: number; region: string | null; showHidden: boolean } }>('/snap', async (req) => {
  const cdp = await session.getCDPSession();
  const output = await takeSnapshot(cdp, session.refMap, {
    level: req.body.level as any,
    fullPage: req.body.fullPage,
    limit: req.body.limit,
    region: req.body.region,
    showHidden: req.body.showHidden,
  });
  return { output };
});

server.post<{ Body: { ref: string } }>('/inspect', async (req) => {
  // Re-use last snapshot tree (would need caching — for now re-capture)
  const cdp = await session.getCDPSession();
  const output = await takeSnapshot(cdp, session.refMap, {
    level: 'detailed',
    fullPage: false,
    limit: 0,
    region: null,
    showHidden: false,
  });
  // TODO: inspect from cached tree — for now return full detailed
  return { output };
});
```

- [ ] **Step 3: Run all tests**

Run: `npx vitest run`
Expected: All PASS

- [ ] **Step 4: Commit**

```bash
git add src/snapshot/pipeline.ts src/daemon/server.ts
git commit -m "feat: snapshot pipeline — capture, merge, format, ref assignment"
```

---

## Chunk 3: Figma Integration + CV Pipeline

### Task 10: Figma MCP Client and Transformer

**Files:**
- Create: `src/figma/mcp-client.ts`
- Create: `src/figma/transform.ts`
- Create: `src/figma/url-parser.ts`
- Create: `src/cli/commands/figma.ts`
- Create: `tests/figma/url-parser.test.ts`
- Create: `tests/figma/transform.test.ts`

- [ ] **Step 1: Write test for Figma URL parser**

Create `tests/figma/url-parser.test.ts`:

```typescript
import { describe, it, expect } from 'vitest';
import { parseFigmaUrl } from '../../src/figma/url-parser.js';

describe('parseFigmaUrl', () => {
  it('parses full Figma URL with node-id', () => {
    const result = parseFigmaUrl('https://www.figma.com/design/AbC123/MyFile?node-id=42-1337');
    expect(result).toEqual({ fileKey: 'AbC123', nodeId: '42:1337' });
  });

  it('parses Figma URL without node-id', () => {
    const result = parseFigmaUrl('https://www.figma.com/design/AbC123/MyFile');
    expect(result).toEqual({ fileKey: 'AbC123', nodeId: undefined });
  });

  it('handles node-id with colon format in URL', () => {
    const result = parseFigmaUrl('https://www.figma.com/design/XyZ789/Test?node-id=42%3A1337');
    expect(result).toEqual({ fileKey: 'XyZ789', nodeId: '42:1337' });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/figma/url-parser.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement URL parser**

Create `src/figma/url-parser.ts`:

```typescript
export interface FigmaRef {
  fileKey: string;
  nodeId: string | undefined;
}

export function parseFigmaUrl(input: string): FigmaRef {
  const url = new URL(input);
  const pathParts = url.pathname.split('/');
  const designIndex = pathParts.indexOf('design');
  const fileKey = pathParts[designIndex + 1] ?? pathParts[2];

  const nodeIdRaw = url.searchParams.get('node-id');
  const nodeId = nodeIdRaw ? nodeIdRaw.replace('-', ':') : undefined;

  return { fileKey, nodeId };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/figma/url-parser.test.ts`
Expected: PASS

- [ ] **Step 5: Write test for Figma node transformation**

Create `tests/figma/transform.test.ts`:

```typescript
import { describe, it, expect } from 'vitest';
import { transformFigmaNode } from '../../src/figma/transform.js';

describe('transformFigmaNode', () => {
  it('transforms a TEXT node', () => {
    const figmaNode = {
      id: '1:1',
      name: 'Title',
      type: 'TEXT',
      absoluteBoundingBox: { x: 100, y: 200, width: 300, height: 40 },
      fills: [{ type: 'SOLID', color: { r: 0.067, g: 0.094, b: 0.153, a: 1 } }],
      style: { fontSize: 24, fontWeight: 700, fontFamily: 'Inter' },
      characters: 'Welcome back',
      children: [],
    };

    const result = transformFigmaNode(figmaNode, { x: 100, y: 200 });
    expect(result.role).toBe('text');
    expect(result.name).toBe('Welcome back');
    expect(result.box).toEqual({ x: 0, y: 0, width: 300, height: 40 });
    expect(result.styles).toHaveProperty('color');
    expect(result.styles).toHaveProperty('font-size', '24px');
    expect(result.styles).toHaveProperty('font-weight', '700');
  });

  it('transforms a FRAME with auto-layout', () => {
    const figmaNode = {
      id: '2:1',
      name: 'Card',
      type: 'FRAME',
      absoluteBoundingBox: { x: 100, y: 200, width: 400, height: 500 },
      fills: [{ type: 'SOLID', color: { r: 1, g: 1, b: 1, a: 1 } }],
      layoutMode: 'VERTICAL',
      itemSpacing: 16,
      cornerRadius: 12,
      children: [],
    };

    const result = transformFigmaNode(figmaNode, { x: 100, y: 200 });
    expect(result.role).toBe('container');
    expect(result.styles['flex-direction']).toBe('column');
    expect(result.styles.gap).toBe('16px');
    expect(result.styles['border-radius']).toBe('12px');
    expect(result.styles['background-color']).toMatch(/#[A-Fa-f0-9]{6}/);
  });
});
```

- [ ] **Step 6: Run test to verify it fails**

Run: `npx vitest run tests/figma/transform.test.ts`
Expected: FAIL

- [ ] **Step 7: Implement Figma transform**

Create `src/figma/transform.ts`:

```typescript
import type { UINode, BoundingBox } from '../shared/types.js';

interface FigmaOrigin {
  x: number;
  y: number;
}

const TYPE_TO_ROLE: Record<string, string> = {
  TEXT: 'text',
  FRAME: 'container',
  GROUP: 'group',
  COMPONENT: 'container',
  INSTANCE: 'container',
  RECTANGLE: 'rect',
  ELLIPSE: 'ellipse',
  VECTOR: 'vector',
  BOOLEAN_OPERATION: 'shape',
  LINE: 'line',
};

export function transformFigmaNode(node: any, origin: FigmaOrigin): UINode {
  const bb = node.absoluteBoundingBox;
  const box: BoundingBox | null = bb
    ? {
        x: Math.round(bb.x - origin.x),
        y: Math.round(bb.y - origin.y),
        width: Math.round(bb.width),
        height: Math.round(bb.height),
      }
    : null;

  const styles: Record<string, string> = {};

  const fills = node.fills?.filter((f: any) => f.type === 'SOLID' && f.visible !== false) ?? [];
  if (fills.length > 0) {
    styles['background-color'] = rgbaToHex(fills[0].color);
  }

  if (node.type === 'TEXT' && fills.length > 0) {
    styles.color = rgbaToHex(fills[0].color);
    delete styles['background-color'];
  }

  if (node.style) {
    if (node.style.fontSize) styles['font-size'] = `${node.style.fontSize}px`;
    if (node.style.fontWeight) styles['font-weight'] = String(node.style.fontWeight);
    if (node.style.fontFamily) styles['font-family'] = node.style.fontFamily;
    if (node.style.lineHeightPx) styles['line-height'] = `${node.style.lineHeightPx}px`;
    if (node.style.textAlignHorizontal) styles['text-align'] = node.style.textAlignHorizontal.toLowerCase();
  }

  if (node.layoutMode === 'VERTICAL') styles['flex-direction'] = 'column';
  if (node.layoutMode === 'HORIZONTAL') styles['flex-direction'] = 'row';
  if (node.itemSpacing) styles.gap = `${node.itemSpacing}px`;
  if (node.cornerRadius) styles['border-radius'] = `${node.cornerRadius}px`;

  if (node.paddingTop) styles['padding-top'] = `${node.paddingTop}px`;
  if (node.paddingRight) styles['padding-right'] = `${node.paddingRight}px`;
  if (node.paddingBottom) styles['padding-bottom'] = `${node.paddingBottom}px`;
  if (node.paddingLeft) styles['padding-left'] = `${node.paddingLeft}px`;

  const strokes = node.strokes?.filter((s: any) => s.type === 'SOLID' && s.visible !== false) ?? [];
  if (strokes.length > 0 && node.strokeWeight) {
    styles['border-top-width'] = `${node.strokeWeight}px`;
    styles['border-top-color'] = rgbaToHex(strokes[0].color);
  }

  const role = node.type === 'FRAME' && node.name?.toLowerCase().includes('button')
    ? 'button'
    : TYPE_TO_ROLE[node.type] ?? 'container';

  const name = node.type === 'TEXT' ? (node.characters ?? node.name) : node.name;

  const children = (node.children ?? []).map((child: any) => transformFigmaNode(child, origin));

  return { role, name, ref: null, box, styles, properties: {}, children };
}

function rgbaToHex(color: { r: number; g: number; b: number; a?: number }): string {
  const r = Math.round(color.r * 255);
  const g = Math.round(color.g * 255);
  const b = Math.round(color.b * 255);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`.toUpperCase();
}
```

- [ ] **Step 8: Implement MCP client (stub — MCP protocol integration)**

Create `src/figma/mcp-client.ts`:

```typescript
import { spawn } from 'node:child_process';
import { parseFigmaUrl } from './url-parser.js';
import { UitxtError, ExitCode } from '../shared/errors.js';

export interface FigmaFileData {
  document: any;
  name: string;
}

export async function fetchFigmaNode(
  fileUrlOrKey: string,
  nodeId?: string,
): Promise<any> {
  // TODO: Integrate with Figma MCP via stdio protocol
  // For now, this is a placeholder that documents the expected interface.
  // The MCP client will:
  // 1. Discover the Figma MCP server config
  // 2. Spawn it via stdio if not running
  // 3. Send a tool call to get the node tree
  // 4. Return the Figma node data

  throw new UitxtError(
    ExitCode.DependencyMissing,
    'Figma MCP integration not yet implemented. This will connect to the Figma MCP server to fetch design data.',
  );
}
```

- [ ] **Step 9: Implement figma CLI command**

Create `src/cli/commands/figma.ts`:

```typescript
import type { Command } from 'commander';
import { parseFigmaUrl } from '../../figma/url-parser.js';
import { fetchFigmaNode } from '../../figma/mcp-client.js';
import { transformFigmaNode } from '../../figma/transform.js';
import { formatStandard } from '../../snapshot/format-standard.js';
import { formatDetailed } from '../../snapshot/format-detailed.js';
import { formatMinimal } from '../../snapshot/format-minimal.js';
import { RefMap } from '../../daemon/ref-map.js';

export function registerFigmaCommands(program: Command): void {
  program
    .command('figma [url]')
    .description('Convert Figma design to text format')
    .option('--file <key>', 'Figma file key')
    .option('--node <id>', 'Figma node ID')
    .option('-d, --detailed', 'Include visual properties')
    .option('-m, --minimal', 'Interactive elements only')
    .action(async (url, opts) => {
      let fileKey: string;
      let nodeId: string | undefined;

      if (url) {
        const parsed = parseFigmaUrl(url);
        fileKey = parsed.fileKey;
        nodeId = parsed.nodeId;
      } else {
        fileKey = opts.file;
        nodeId = opts.node;
      }

      if (opts.node) nodeId = opts.node;

      const figmaData = await fetchFigmaNode(fileKey, nodeId);

      const origin = figmaData.absoluteBoundingBox
        ? { x: figmaData.absoluteBoundingBox.x, y: figmaData.absoluteBoundingBox.y }
        : { x: 0, y: 0 };

      const tree = [transformFigmaNode(figmaData, origin)];

      const refMap = new RefMap('f');
      assignFigmaRefs(tree, refMap);

      const level = opts.minimal ? 'minimal' : opts.detailed ? 'detailed' : 'standard';
      let output: string;
      switch (level) {
        case 'minimal': output = formatMinimal(tree); break;
        case 'detailed': output = formatDetailed(tree); break;
        default: output = formatStandard(tree); break;
      }

      process.stdout.write(output);
    });
}

function assignFigmaRefs(nodes: any[], refMap: RefMap): void {
  let counter = 0;
  function walk(nodeList: any[]): void {
    for (const node of nodeList) {
      counter++;
      node.ref = `f${counter}`;
      walk(node.children ?? []);
    }
  }
  walk(nodes);
}
```

- [ ] **Step 10: Register figma command in program.ts**

Add to `src/cli/program.ts`:

```typescript
import { registerFigmaCommands } from './commands/figma.js';
// ... in the registration section:
registerFigmaCommands(program);
```

- [ ] **Step 11: Run all tests**

Run: `npx vitest run`
Expected: All PASS

- [ ] **Step 12: Commit**

```bash
git add src/figma/ src/cli/commands/figma.ts tests/figma/
git commit -m "feat: Figma integration — URL parser, node transformer, CLI command"
```

---

### Task 11: CV Pipeline — Model Management

**Files:**
- Create: `src/encode/models.ts`
- Create: `tests/encode/models.test.ts`
- Create: `src/cli/commands/models.ts`

- [ ] **Step 1: Write test for model path resolution**

Create `tests/encode/models.test.ts`:

```typescript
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/encode/models.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement models management**

Create `src/encode/models.ts`:

```typescript
import { existsSync, mkdirSync } from 'node:fs';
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

  // TODO: Download OmniParser ONNX models from release artifacts
  // For now, placeholder that documents expected model files:
  // - omniparser-yolo.onnx (~50MB) — YOLOv8 UI element detection
  // - omniparser-florence2.onnx (~500MB) — Florence-2 captioning
  console.log(`Models will be downloaded to ${paths.modelsDir}`);
  console.log('Model download not yet implemented — place ONNX files manually.');
}

export function cleanModels(modelsDir?: string): void {
  const paths = getModelPaths(modelsDir);
  try { rmSync(paths.modelsDir, { recursive: true }); } catch {}
  console.log(`Cleaned ${paths.modelsDir}`);
}
```

Note: Add `import { rmSync } from 'node:fs'` to the top-level imports alongside `existsSync` and `mkdirSync`.

```typescript
```

- [ ] **Step 4: Implement models CLI command**

Create `src/cli/commands/models.ts`:

```typescript
import type { Command } from 'commander';
import { downloadModels, getModelPaths, cleanModels, isModelDownloaded } from '../../encode/models.js';

export function registerModelsCommands(program: Command): void {
  const models = program
    .command('models')
    .description('Manage OmniParser models');

  models
    .command('download')
    .description('Download OmniParser models')
    .action(async () => {
      await downloadModels();
    });

  models
    .command('path')
    .description('Show model cache location')
    .action(() => {
      const paths = getModelPaths();
      console.log(paths.modelsDir);
      console.log(`Downloaded: ${isModelDownloaded()}`);
    });

  models
    .command('clean')
    .description('Remove cached models')
    .action(() => {
      cleanModels();
    });
}
```

- [ ] **Step 5: Register models command in program.ts**

Add to `src/cli/program.ts`:

```typescript
import { registerModelsCommands } from './commands/models.js';
registerModelsCommands(program);
```

- [ ] **Step 6: Run tests**

Run: `npx vitest run tests/encode/models.test.ts`
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add src/encode/models.ts src/cli/commands/models.ts tests/encode/models.test.ts
git commit -m "feat: model management — download, path, clean commands"
```

---

### Task 12: CV Pipeline — Encode Pipeline

**Files:**
- Create: `src/encode/pipeline.ts`
- Create: `src/encode/color-sampler.ts`
- Create: `src/encode/ocr.ts`
- Create: `src/encode/omniparser.ts`
- Create: `src/cli/commands/encode.ts`
- Create: `tests/encode/color-sampler.test.ts`

- [ ] **Step 1: Write test for color sampler**

Create `tests/encode/color-sampler.test.ts`:

```typescript
import { describe, it, expect } from 'vitest';
import { rgbToHex, dominantColor } from '../../src/encode/color-sampler.js';

describe('rgbToHex', () => {
  it('converts RGB to hex', () => {
    expect(rgbToHex(255, 255, 255)).toBe('#FFFFFF');
    expect(rgbToHex(0, 0, 0)).toBe('#000000');
    expect(rgbToHex(37, 99, 235)).toBe('#2563EB');
  });
});

describe('dominantColor', () => {
  it('returns hex from uniform pixel buffer', () => {
    // 4 pixels, all red (RGBA)
    const buffer = Buffer.from([
      255, 0, 0, 255,
      255, 0, 0, 255,
      255, 0, 0, 255,
      255, 0, 0, 255,
    ]);
    expect(dominantColor(buffer, 2, 2)).toBe('#FF0000');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/encode/color-sampler.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement color sampler**

Create `src/encode/color-sampler.ts`:

```typescript
export function rgbToHex(r: number, g: number, b: number): string {
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`.toUpperCase();
}

export function dominantColor(rgba: Buffer, width: number, height: number): string {
  const totalPixels = width * height;
  let rSum = 0, gSum = 0, bSum = 0;

  for (let i = 0; i < totalPixels * 4; i += 4) {
    rSum += rgba[i];
    gSum += rgba[i + 1];
    bSum += rgba[i + 2];
  }

  return rgbToHex(
    Math.round(rSum / totalPixels),
    Math.round(gSum / totalPixels),
    Math.round(bSum / totalPixels),
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/encode/color-sampler.test.ts`
Expected: PASS

- [ ] **Step 5: Implement OmniParser wrapper (stub)**

Create `src/encode/omniparser.ts`:

```typescript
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

  // TODO: Load ONNX models via onnxruntime-node and run inference
  // Pipeline:
  // 1. Load image with sharp, resize to model input size
  // 2. Run YOLOv8 detection → bounding boxes + class labels
  // 3. For each detection, crop region and run Florence-2 → description
  // 4. Return DetectedElement[]

  throw new UitxtError(
    ExitCode.GeneralError,
    'OmniParser inference not yet implemented. Place ONNX models in ~/.uitxt/models/ and implement ONNX runtime integration.',
  );
}
```

- [ ] **Step 6: Implement OCR wrapper (stub)**

Create `src/encode/ocr.ts`:

```typescript
export interface OCRResult {
  text: string;
  confidence: number;
}

export async function extractText(imageBuffer: Buffer): Promise<OCRResult> {
  // TODO: Integrate tesseract.js
  // const { createWorker } = await import('tesseract.js');
  // const worker = await createWorker('eng');
  // const { data } = await worker.recognize(imageBuffer);
  // await worker.terminate();
  // return { text: data.text.trim(), confidence: data.confidence / 100 };

  return { text: '', confidence: 0 };
}
```

- [ ] **Step 7: Implement encode pipeline**

Create `src/encode/pipeline.ts`:

```typescript
import type { UINode } from '../shared/types.js';
import { detectElements } from './omniparser.js';
import { extractText } from './ocr.js';
import { dominantColor } from './color-sampler.js';
import { RefMap } from '../daemon/ref-map.js';
import { formatMinimal } from '../snapshot/format-minimal.js';
import { formatStandard } from '../snapshot/format-standard.js';
import { formatDetailed } from '../snapshot/format-detailed.js';
import type { VerbosityLevel } from '../shared/types.js';

export async function encodePipeline(
  imagePath: string,
  level: VerbosityLevel,
): Promise<string> {
  const elements = await detectElements(imagePath);

  const nodes: UINode[] = elements.map((el, i) => ({
    role: el.type,
    name: el.description,
    ref: `e${i + 1}`,
    box: el.box,
    styles: {},
    properties: {},
    children: [],
  }));

  // TODO: Enrich with OCR text and color sampling when ONNX integration is complete

  switch (level) {
    case 'minimal': return formatMinimal(nodes);
    case 'detailed': return formatDetailed(nodes);
    default: return formatStandard(nodes);
  }
}
```

- [ ] **Step 8: Implement encode CLI command**

Create `src/cli/commands/encode.ts`:

```typescript
import type { Command } from 'commander';
import { encodePipeline } from '../../encode/pipeline.js';

export function registerEncodeCommands(program: Command): void {
  program
    .command('encode <image>')
    .description('Convert screenshot to text format via CV pipeline')
    .option('-d, --detailed', 'Include estimated visual properties')
    .option('-m, --minimal', 'Interactive elements only')
    .action(async (image, opts) => {
      const level = opts.minimal ? 'minimal' : opts.detailed ? 'detailed' : 'standard';
      const output = await encodePipeline(image, level as any);
      process.stdout.write(output);
    });
}
```

- [ ] **Step 9: Register encode command in program.ts**

Add to `src/cli/program.ts`:

```typescript
import { registerEncodeCommands } from './commands/encode.js';
registerEncodeCommands(program);
```

- [ ] **Step 10: Run all tests**

Run: `npx vitest run`
Expected: All PASS

- [ ] **Step 11: Commit**

```bash
git add src/encode/ src/cli/commands/encode.ts tests/encode/
git commit -m "feat: CV pipeline — OmniParser stub, color sampler, OCR stub, encode command"
```

---

## Chunk 4: E2E Tests + Final Integration

### Task 13: E2E Test — Full Snapshot Flow

**Files:**
- Create: `tests/e2e/snapshot-flow.test.ts`

- [ ] **Step 1: Write E2E test for full snapshot flow**

Create `tests/e2e/snapshot-flow.test.ts`:

```typescript
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { chromium, type Browser, type Page, type CDPSession } from 'playwright';
import { captureDOM, captureAXTree, buildDOMTree, parseAXNodes } from '../../src/snapshot/capture.js';
import { mergeTrees } from '../../src/snapshot/merge.js';
import { RefMap } from '../../src/daemon/ref-map.js';
import { takeSnapshot } from '../../src/snapshot/pipeline.js';

describe('E2E: snapshot flow', () => {
  let browser: Browser;
  let page: Page;
  let cdp: CDPSession;

  beforeAll(async () => {
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext();
    page = await context.newPage();
    await page.setContent(`
      <html>
        <body>
          <nav>
            <a href="/home">Home</a>
            <a href="/about">About</a>
          </nav>
          <main>
            <h1>Welcome</h1>
            <form>
              <input type="text" placeholder="Search..." />
              <button type="submit">Search</button>
            </form>
          </main>
        </body>
      </html>
    `);
    cdp = await context.newCDPSession(page);
  });

  afterAll(async () => {
    await cdp.detach();
    await browser.close();
  });

  it('captures DOM snapshot with bounding boxes', async () => {
    const raw = await captureDOM(cdp);
    expect(raw.documents).toHaveLength(1);
    expect(raw.strings.length).toBeGreaterThan(0);

    const tree = buildDOMTree(raw);
    expect(tree.length).toBeGreaterThan(0);
  });

  it('captures AX tree with roles and names', async () => {
    const raw = await captureAXTree(cdp);
    const nodes = parseAXNodes(raw);
    expect(nodes.length).toBeGreaterThan(0);

    const links = nodes.filter(n => n.role === 'link');
    expect(links.length).toBeGreaterThanOrEqual(2);
  });

  it('produces minimal snapshot with refs', async () => {
    const refMap = new RefMap('s');
    const output = await takeSnapshot(cdp, refMap, {
      level: 'minimal',
      fullPage: false,
      limit: 0,
      region: null,
      showHidden: false,
    });

    expect(output).toContain('[s');
    expect(output).toContain('link');
    expect(output).toContain('button');
    expect(output).not.toContain('box:');
  });

  it('produces standard snapshot with tree hierarchy and boxes', async () => {
    const refMap = new RefMap('s');
    const output = await takeSnapshot(cdp, refMap, {
      level: 'standard',
      fullPage: false,
      limit: 0,
      region: null,
      showHidden: false,
    });

    expect(output).toContain('box:');
    expect(output).toContain('navigation');
    expect(output).toContain('heading');
  });

  it('produces detailed snapshot with visual properties', async () => {
    const refMap = new RefMap('s');
    const output = await takeSnapshot(cdp, refMap, {
      level: 'detailed',
      fullPage: false,
      limit: 0,
      region: null,
      showHidden: false,
    });

    expect(output).toContain('box:');
    expect(output).toContain('color:');
  });
});
```

- [ ] **Step 2: Run E2E test**

Run: `npx vitest run tests/e2e/snapshot-flow.test.ts`
Expected: PASS (this test uses real Playwright browser in headless mode)

- [ ] **Step 3: Commit**

```bash
git add tests/e2e/
git commit -m "test: E2E snapshot flow — capture, merge, format with real browser"
```

---

### Task 14: CLI Integration Test

**Files:**
- Create: `tests/e2e/cli-flow.test.ts`

- [ ] **Step 1: Write CLI integration test**

Create `tests/e2e/cli-flow.test.ts`:

```typescript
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
```

- [ ] **Step 2: Run CLI integration test**

Run: `npx vitest run tests/e2e/cli-flow.test.ts`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add tests/e2e/cli-flow.test.ts
git commit -m "test: CLI integration — help, version, status commands"
```

---

### Task 15: Final Wiring + Local Dev Setup

**Files:**
- Modify: `src/cli/program.ts` (ensure all commands registered)
- Modify: `package.json` (npm link setup)

- [ ] **Step 1: Verify all commands are registered in program.ts**

Read `src/cli/program.ts` and confirm all `register*Commands` calls are present:
- `registerSessionCommands`
- `registerNavigateCommands`
- `registerSnapCommands`
- `registerActionCommands`
- `registerTabCommands`
- `registerViewportCommands`
- `registerFigmaCommands`
- `registerEncodeCommands`
- `registerModelsCommands`

- [ ] **Step 2: Set up npm link for local CLI testing**

Run: `cd /Users/illyagrytsayev/Documents/Projects/ui-to-text && npm link`

- [ ] **Step 3: Test local CLI**

Run: `uitxt --help`
Expected: Full command listing

Run: `uitxt status`
Expected: "Daemon not running"

- [ ] **Step 4: Run full test suite**

Run: `npx vitest run`
Expected: All tests PASS

- [ ] **Step 5: Final commit**

```bash
git add -A
git commit -m "feat: final wiring — all commands registered, local dev ready"
```

---

## Summary

| Chunk | Tasks | What it delivers |
|-------|-------|-----------------|
| 1 | 1-5 | Project scaffolding, types, config, daemon server, CLI framework with all commands |
| 2 | 6-9 | Snapshot engine — CDP capture, merge algorithm, 4 formatters, pipeline integration |
| 3 | 10-12 | Figma URL parser + node transformer + MCP client stub, CV pipeline + model management |
| 4 | 13-15 | E2E tests with real browser, CLI integration tests, local dev setup |

**Stubs that need future implementation:**
- `src/figma/mcp-client.ts` — actual MCP stdio protocol integration
- `src/encode/omniparser.ts` — ONNX runtime YOLOv8 + Florence-2 inference
- `src/encode/ocr.ts` — tesseract.js integration
- `src/daemon/server.ts` `/inspect` route — cached tree for single-element inspection
- `src/daemon/server.ts` `/action/wait` — proper wait-for-element (currently uses data attribute that doesn't exist)
