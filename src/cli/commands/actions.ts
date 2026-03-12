import type { Command } from 'commander';
import { daemonRequest } from '../client.js';

export function registerActionCommands(program: Command): void {
  program
    .command('click')
    .alias('c')
    .argument('<ref>', 'Element reference')
    .description('Click an element')
    .action(async (ref) => {
      await daemonRequest('POST', '/action/click', { ref });
    });

  program
    .command('type')
    .alias('ty')
    .argument('<ref>', 'Element reference')
    .argument('<text>', 'Text to type')
    .description('Type into an input')
    .action(async (ref, text) => {
      await daemonRequest('POST', '/action/type', { ref, text });
    });

  program
    .command('clear')
    .argument('<ref>', 'Element reference')
    .description('Clear input value')
    .action(async (ref) => {
      await daemonRequest('POST', '/action/clear', { ref });
    });

  program
    .command('select')
    .argument('<ref>', 'Element reference')
    .argument('<value>', 'Option value')
    .description('Select dropdown value')
    .action(async (ref, value) => {
      await daemonRequest('POST', '/action/select', { ref, value });
    });

  program
    .command('check')
    .argument('<ref>', 'Element reference')
    .description('Check checkbox/radio')
    .action(async (ref) => {
      await daemonRequest('POST', '/action/check', { ref, checked: true });
    });

  program
    .command('uncheck')
    .argument('<ref>', 'Element reference')
    .description('Uncheck checkbox')
    .action(async (ref) => {
      await daemonRequest('POST', '/action/check', { ref, checked: false });
    });

  program
    .command('hover')
    .argument('<ref>', 'Element reference')
    .description('Hover over element')
    .action(async (ref) => {
      await daemonRequest('POST', '/action/hover', { ref });
    });

  program
    .command('press')
    .argument('<key>', 'Key to press (Enter, Escape, Tab, etc.)')
    .description('Press a keyboard key')
    .action(async (key) => {
      await daemonRequest('POST', '/action/press', { key });
    });

  program
    .command('scroll')
    .argument('[target]', 'ref, up, or down', 'down')
    .description('Scroll viewport or element into view')
    .action(async (target) => {
      await daemonRequest('POST', '/action/scroll', { target });
    });

  program
    .command('wait')
    .alias('w')
    .argument('<ref>', 'Element reference')
    .option('--timeout <ms>', 'Wait timeout in ms', '5000')
    .description('Wait for element to appear')
    .action(async (ref, opts) => {
      await daemonRequest('POST', '/action/wait', { ref, timeout: parseInt(opts.timeout, 10) });
    });
}
