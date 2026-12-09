#!/usr/bin/env node
'use strict';
// Database guard for helpers: node "${CLAUDE_PLUGIN_ROOT}/scripts/env-check.js", before any check that
// touches data. Exit 0 = not production; anything else = stop. Details: hooks/scripts/lib/env-check.js.
const { runEnvCheck } = require('../hooks/scripts/lib/env-check');

const { code, out, err } = runEnvCheck();
if (out) process.stdout.write(`${out}\n`);
if (err) process.stderr.write(`${err}\n`);
process.exitCode = code;
