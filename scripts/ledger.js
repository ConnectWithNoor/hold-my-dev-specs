#!/usr/bin/env node
'use strict';
// Ledger script for skills and the master: node "${CLAUDE_PLUGIN_ROOT}/scripts/ledger.js" <command>.
// Commands and rules: hooks/scripts/lib/ledger-cli.js and guides/ledger.md.
const { runLedgerCli } = require('../hooks/scripts/lib/ledger-cli');

const { code, out, err } = runLedgerCli(process.argv.slice(2));
if (out) process.stdout.write(`${out}\n`);
if (err) process.stderr.write(`${err}\n`);
process.exitCode = code;
