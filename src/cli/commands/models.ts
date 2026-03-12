import type { Command } from 'commander';
import { downloadModels, getModelPaths, cleanModels, isModelDownloaded } from '../../encode/models.js';

export function registerModelsCommands(program: Command): void {
  const models = program
    .command('models')
    .description('Manage OmniParser models');

  models
    .command('download')
    .description('Download OmniParser models')
    .action(async () => {
      await downloadModels();
    });

  models
    .command('path')
    .description('Show model cache location')
    .action(() => {
      const paths = getModelPaths();
      console.log(paths.modelsDir);
      console.log(`Downloaded: ${isModelDownloaded()}`);
    });

  models
    .command('clean')
    .description('Remove cached models')
    .action(() => {
      cleanModels();
    });
}
