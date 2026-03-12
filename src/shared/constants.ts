export const COMPUTED_STYLE_WHITELIST = [
  'color',
  'background-color',
  'font-size',
  'font-weight',
  'font-family',
  'line-height',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'border-top-width',
  'border-top-style',
  'border-top-color',
  'border-radius',
  'display',
  'flex-direction',
  'gap',
  'align-items',
  'justify-content',
  'position',
  'width',
  'height',
  'opacity',
  'overflow',
  'box-shadow',
  'text-align',
  'text-decoration',
  'z-index',
  'visibility',
] as const;

export const DEFAULT_PORT = 7600;
export const DEFAULT_IDLE_TIMEOUT_MINUTES = 30;
export const DEFAULT_WAIT_TIMEOUT_MS = 5000;
export const DEFAULT_NAV_TIMEOUT_MS = 30000;
export const DAEMON_INFO_PATH = '~/.uitxt/daemon.json';
export const CONFIG_PATH = '~/.uitxt/config.json';
export const MODELS_PATH = '~/.uitxt/models';
