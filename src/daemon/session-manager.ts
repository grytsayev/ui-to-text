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

    const page = this.context.pages()[0] ?? (await this.context.newPage());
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
