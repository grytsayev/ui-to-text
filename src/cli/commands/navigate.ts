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
