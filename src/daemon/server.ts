import Fastify from 'fastify';
import { SessionManager } from './session-manager.js';
import { loadConfig, resolveHomePath } from '../shared/config.js';
import { DAEMON_INFO_PATH } from '../shared/constants.js';
import { writeFileSync, mkdirSync, unlinkSync } from 'node:fs';
import { dirname } from 'node:path';
import { takeSnapshot } from '../snapshot/pipeline.js';

const config = loadConfig();
const server = Fastify();
const session = new SessionManager();

let idleTimer: ReturnType<typeof setTimeout> | null = null;
let requestQueue: Promise<unknown> = Promise.resolve();

function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  const result = requestQueue.then(fn, fn);
  requestQueue = result.then(
    () => {},
    () => {},
  );
  return result;
}

function resetIdleTimer(): void {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    shutdown();
  }, config.idleTimeoutMinutes * 60 * 1000);
}

const daemonInfoPath = resolveHomePath(DAEMON_INFO_PATH);

function writeDaemonInfo(port: number): void {
  const dir = dirname(daemonInfoPath);
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    daemonInfoPath,
    JSON.stringify({
      pid: process.pid,
      port,
      startedAt: new Date().toISOString(),
    }),
  );
}

function removeDaemonInfo(): void {
  try {
    unlinkSync(daemonInfoPath);
  } catch {
    /* daemon info may not exist */
  }
}

async function shutdown(): Promise<void> {
  await session.stop();
  removeDaemonInfo();
  setImmediate(() => process.exit(0));
}

server.addHook('onRequest', async () => {
  resetIdleTimer();
});

// --- Health ---

server.get('/health', async () => ({ status: 'ok' }));

// --- Session ---

server.post<{ Body: { url?: string; userDataDir?: string; storageState?: string } }>(
  '/session/start',
  async (req) => {
    return enqueue(async () => {
      await session.start({
        userDataDir: req.body.userDataDir,
        storageState: req.body.storageState,
      });
      if (req.body.url) {
        try {
          await session.getActivePage().goto(req.body.url);
        } catch (err: any) {
          return { status: 'started', warning: `Navigation failed: ${err.message}` };
        }
      }
      return { status: 'started' };
    });
  },
);

server.post('/session/stop', async (_, reply) => {
  reply.send({ status: 'stopped' });
  setImmediate(() => shutdown());
});

server.get('/session/status', async () => {
  const tabs = session.listTabs();
  return { tabs, activeTab: tabs[0]?.id ?? null };
});

server.post<{ Body: { path: string } }>('/session/save-auth', async (req) => {
  return enqueue(async () => {
    await session.saveAuth(req.body.path);
    return { status: 'saved', path: req.body.path };
  });
});

// --- Navigation ---

server.post<{ Body: { url: string } }>('/navigate/go', async (req) => {
  return enqueue(async () => {
    await session.getActivePage().goto(req.body.url);
    return { status: 'ok', url: req.body.url };
  });
});

server.post('/navigate/back', async () => {
  return enqueue(async () => {
    await session.getActivePage().goBack();
    return { status: 'ok' };
  });
});

server.post('/navigate/forward', async () => {
  return enqueue(async () => {
    await session.getActivePage().goForward();
    return { status: 'ok' };
  });
});

// --- Action helpers ---

function validateActionRef(ref: string): void {
  if (ref.startsWith('f') || ref.startsWith('e')) {
    throw new Error(
      `Ref ${ref} is not actionable — only snapshot refs (s*) can be used with actions.`,
    );
  }
}

// --- Actions ---

server.post<{ Body: { ref: string } }>('/action/click', async (req) => {
  return enqueue(async () => {
    validateActionRef(req.body.ref);
    const nodeId = session.refMap.resolve(req.body.ref);
    if (nodeId === null) return { error: 'stale_ref', ref: req.body.ref };
    const page = session.getActivePage();
    const cdp = await session.getCDPSession();
    const { model } = await cdp.send('DOM.getBoxModel', { backendNodeId: nodeId });
    await cdp.send('DOM.scrollIntoViewIfNeeded', { backendNodeId: nodeId });
    const x = (model.border[0] + model.border[4]) / 2;
    const y = (model.border[1] + model.border[5]) / 2;
    await page.mouse.click(x, y);
    return { status: 'ok' };
  });
});

server.post<{ Body: { ref: string; text: string } }>('/action/type', async (req) => {
  return enqueue(async () => {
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
});

server.post<{ Body: { ref: string } }>('/action/clear', async (req) => {
  return enqueue(async () => {
    validateActionRef(req.body.ref);
    const nodeId = session.refMap.resolve(req.body.ref);
    if (nodeId === null) return { error: 'stale_ref', ref: req.body.ref };
    const cdp = await session.getCDPSession();
    await cdp.send('DOM.focus', { backendNodeId: nodeId });
    await session.getActivePage().keyboard.press('Control+A');
    await session.getActivePage().keyboard.press('Delete');
    return { status: 'ok' };
  });
});

server.post<{ Body: { ref: string; value: string } }>('/action/select', async (req) => {
  return enqueue(async () => {
    validateActionRef(req.body.ref);
    const nodeId = session.refMap.resolve(req.body.ref);
    if (nodeId === null) return { error: 'stale_ref', ref: req.body.ref };
    const cdp = await session.getCDPSession();
    await cdp.send('Runtime.callFunctionOn', {
      objectId: (await cdp.send('DOM.resolveNode', { backendNodeId: nodeId })).object.objectId,
      functionDeclaration:
        'function(val) { this.value = val; this.dispatchEvent(new Event("change", { bubbles: true })); }',
      arguments: [{ value: req.body.value }],
    });
    return { status: 'ok' };
  });
});

server.post<{ Body: { ref: string; checked: boolean } }>('/action/check', async (req) => {
  return enqueue(async () => {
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
});

server.post<{ Body: { ref: string } }>('/action/hover', async (req) => {
  return enqueue(async () => {
    validateActionRef(req.body.ref);
    const nodeId = session.refMap.resolve(req.body.ref);
    if (nodeId === null) return { error: 'stale_ref', ref: req.body.ref };
    const cdp = await session.getCDPSession();
    await cdp.send('DOM.scrollIntoViewIfNeeded', { backendNodeId: nodeId });
    const { model } = await cdp.send('DOM.getBoxModel', { backendNodeId: nodeId });
    const x = (model.content[0] + model.content[4]) / 2;
    const y = (model.content[1] + model.content[5]) / 2;
    await session.getActivePage().mouse.move(x, y);
    return { status: 'ok' };
  });
});

server.post<{ Body: { key: string } }>('/action/press', async (req) => {
  return enqueue(async () => {
    await session.getActivePage().keyboard.press(req.body.key);
    return { status: 'ok' };
  });
});

server.post<{ Body: { target?: string } }>('/action/scroll', async (req) => {
  return enqueue(async () => {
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
});

server.post<{ Body: { ref: string; timeout?: number } }>('/action/wait', async (req) => {
  return enqueue(async () => {
    const timeout = req.body.timeout ?? 5000;
    const page = session.getActivePage();
    await page
      .waitForSelector(`[data-uitxt-backend-id="${req.body.ref}"]`, { timeout })
      .catch(() => {
        throw new Error(`Element not found within ${timeout}ms`);
      });
    return { status: 'ok' };
  });
});

// --- Viewport ---

server.post<{ Body: { width: number; height: number } }>('/viewport/resize', async (req) => {
  return enqueue(async () => {
    await session.getActivePage().setViewportSize({
      width: req.body.width,
      height: req.body.height,
    });
    return { status: 'ok' };
  });
});

server.post<{ Body: { path?: string } }>('/viewport/screenshot', async (req) => {
  return enqueue(async () => {
    const path = req.body.path ?? `screenshot-${Date.now()}.png`;
    await session.getActivePage().screenshot({ path });
    return { status: 'ok', path };
  });
});

// --- Tabs ---

server.get('/tabs', async () => {
  return { tabs: session.listTabs() };
});

server.post<{ Body: { tabId: string } }>('/tabs/switch', async (req) => {
  return enqueue(async () => {
    await session.switchTab(req.body.tabId);
    return { status: 'ok' };
  });
});

server.post<{ Body: { url?: string } }>('/tabs/new', async (req) => {
  return enqueue(async () => {
    const tabId = await session.newTab(req.body.url);
    return { status: 'ok', tabId };
  });
});

// --- Snapshot ---

server.post<{ Body: { level: string; fullPage: boolean; limit: number; region: string | null; showHidden: boolean } }>('/snap', async (req) => {
  return enqueue(async () => {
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
});

server.post<{ Body: { ref: string } }>('/inspect', async (req) => {
  return enqueue(async () => {
    const cdp = await session.getCDPSession();
    const output = await takeSnapshot(cdp, session.refMap, {
      level: 'detailed',
      fullPage: false,
      limit: 0,
      region: null,
      showHidden: false,
    });
    return { output };
  });
});

// --- Start ---

const port = parseInt(process.argv[2] ?? String(config.port), 10);

async function main(): Promise<void> {
  await server.listen({ port, host: '127.0.0.1' });
  writeDaemonInfo(port);
  resetIdleTimer();

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main();
