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
