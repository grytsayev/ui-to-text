import type { Command } from 'commander';
import { encodePipeline } from '../../encode/pipeline.js';
import type { VerbosityLevel } from '../../shared/types.js';

export function registerEncodeCommands(program: Command): void {
  program
    .command('encode <image>')
    .description('Convert screenshot to text format via CV pipeline')
    .option('-d, --detailed', 'Include estimated visual properties')
    .option('-m, --minimal', 'Interactive elements only')
    .action(async (image, opts) => {
      const level: VerbosityLevel = opts.minimal ? 'minimal' : opts.detailed ? 'detailed' : 'standard';
      const output = await encodePipeline(image, level);
      process.stdout.write(output);
    });
}
