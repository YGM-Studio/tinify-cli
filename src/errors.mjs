export class CliError extends Error {
  constructor(message, { exitCode = 1 } = {}) {
    super(message);
    this.name = "CliError";
    this.exitCode = exitCode;
  }
}

export class TinifyApiError extends Error {
  constructor(message, { status, code } = {}) {
    super(message);
    this.name = "TinifyApiError";
    this.status = status;
    this.code = code;
  }
}
