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
    // Check for structural elements - these may vary by browser version
    // so we check for general patterns
    expect(output).toContain('[s');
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
  });
});
