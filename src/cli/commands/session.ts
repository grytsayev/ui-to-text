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
      const result = await daemonRequest<{ status: string; warning?: string }>('POST', '/session/start', {
        url,
        userDataDir: opts.userDataDir,
        storageState: opts.storageState,
      });
      console.log(`Daemon started on port ${port}`);
      if (result.warning) console.log(`Warning: ${result.warning}`);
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
