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
