export enum ExitCode {
  Success = 0,
  GeneralError = 1,
  DaemonNotRunning = 2,
  StaleRef = 3,
  NavigationFailed = 4,
  ElementNotFound = 5,
  DependencyMissing = 6,
}

export class UitxtError extends Error {
  constructor(
    public readonly exitCode: ExitCode,
    message: string,
  ) {
    super(message);
    this.name = 'UitxtError';
  }
}

export function formatError(err: UitxtError): string {
  return `ERROR [${err.exitCode}]: ${err.message}`;
}
