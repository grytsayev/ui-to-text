import { Command } from 'commander';

export const program = new Command();

program
  .name('uitxt')
  .description('LLM-optimized UI text representation tool')
  .version('0.1.0');
