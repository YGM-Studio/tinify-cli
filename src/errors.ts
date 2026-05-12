export class CliError extends Error {
  readonly exitCode: number;

  constructor(message: string, { exitCode = 1 }: { exitCode?: number } = {}) {
    super(message);
    this.name = "CliError";
    this.exitCode = exitCode;
  }
}

export class TinifyApiError extends Error {
  readonly status: number | undefined;
  readonly code: string | undefined;

  constructor(message: string, { status, code }: { status?: number; code?: string } = {}) {
    super(message);
    this.name = "TinifyApiError";
    this.status = status;
    this.code = code;
  }
}
