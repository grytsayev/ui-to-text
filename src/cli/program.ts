import { Command } from 'commander';
import { registerSessionCommands } from './commands/session.js';
import { registerNavigateCommands } from './commands/navigate.js';
import { registerSnapCommands } from './commands/snap.js';
import { registerActionCommands } from './commands/actions.js';
import { registerTabCommands } from './commands/tabs.js';
import { registerViewportCommands } from './commands/viewport.js';
import { registerModelsCommands } from './commands/models.js';
import { registerFigmaCommands } from './commands/figma.js';
import { registerEncodeCommands } from './commands/encode.js';
import { UitxtError, formatError } from '../shared/errors.js';

export const program = new Command();

program
  .name('uitxt')
  .description('LLM-optimized UI text representation tool')
  .version('0.1.0');

registerSessionCommands(program);
registerNavigateCommands(program);
registerSnapCommands(program);
registerActionCommands(program);
registerTabCommands(program);
registerViewportCommands(program);
registerModelsCommands(program);
registerFigmaCommands(program);
registerEncodeCommands(program);

process.on('uncaughtException', (err) => {
  if (err instanceof UitxtError) {
    process.stderr.write(formatError(err) + '\n');
    process.exit(err.exitCode);
  }
  process.stderr.write(`ERROR [1]: ${err.message}\n`);
  process.exit(1);
});
