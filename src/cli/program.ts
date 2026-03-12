import { Command } from 'commander';
import { registerModelsCommands } from './commands/models.js';

export const program = new Command();

program
  .name('uitxt')
  .description('LLM-optimized UI text representation tool')
  .version('0.1.0');

registerModelsCommands(program);
