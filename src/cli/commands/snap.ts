import type { Command } from 'commander';
import { daemonRequest } from '../client.js';

export function registerSnapCommands(program: Command): void {
  program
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
