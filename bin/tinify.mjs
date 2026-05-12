#!/usr/bin/env node

import { runCli } from "../src/cli.mjs";

const exitCode = await runCli(process.argv.slice(2), {
  cwd: process.cwd(),
  env: process.env,
  stdin: process.stdin,
  stdout: process.stdout,
  stderr: process.stderr,
  fetchImpl: globalThis.fetch
});

process.exitCode = exitCode;
