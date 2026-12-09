'use strict';
// The database guard (scripts/env-check.js): runs the project's readiness.databaseCheck.command, prints
// what it says, and stops when that names production. Helpers run it before any check that touches data.
// Exit codes: 0 = not production · 1 = production (stop) · 2 = the command failed or printed nothing
// (can't tell: stop) · 3 = not set up (settings missing, unfinished, or no databaseCheck).
// The printed output hides passwords in URLs and "password=…"-style values.
const { spawnSync } = require('child_process');
const { loadConfig } = require('./project');
const { findProjectRoot } = require('./cli-root');

const TIMEOUT_MS = 60000;

function redact(text) {
  return text
    .replace(/([a-z][a-z0-9+.-]*:\/\/[^:\s/@]*:)[^@\s]+@/gi, '$1***@')
    .replace(/\b(password|passwd|pwd|secret|token|api[_-]?key)(\s*[=:]\s*)("[^"]*"|'[^']*'|\S+)/gi, '$1$2***');
}

// → { code, out, err } (the CLI prints them); never throws.
function runEnvCheck({ cwd = process.cwd(), env = process.env, timeoutMs = TIMEOUT_MS } = {}) {
  const fail = (code, err) => ({ code, out: '', err: `env-check: ${err}` });
  const root = findProjectRoot(cwd, env);
  if (!root) return fail(3, 'no project settings (.claude/hold-my-dev-specs.json) here — not set up. Stop: don\'t run checks that touch data.');
  const cfg = loadConfig(root);
  if (cfg.status !== 'ok') return fail(3, `project settings are ${cfg.status} — not set up. Stop: don't run checks that touch data.`);
  const check = cfg.config.readiness && cfg.config.readiness.databaseCheck;
  if (!check) return fail(3, 'readiness.databaseCheck is not set up in the project settings, so nobody can tell which database local services use. Stop and ask the user (setup can add it).');

  const r = spawnSync('sh', ['-c', check.command], { cwd: root, encoding: 'utf8', timeout: timeoutMs, maxBuffer: 4 * 1024 * 1024 });
  const output = `${r.stdout || ''}${r.stderr || ''}`.trim();
  const shown = [`$ ${redact(check.command)}`, redact(output) || '(no output)'].join('\n');
  if (r.error || r.status !== 0) {
    const why = r.error ? (r.error.code === 'ETIMEDOUT' ? `timed out after ${Math.round(timeoutMs / 1000)} s` : r.error.message) : `exit code ${r.status}`;
    return { code: 2, out: shown, err: `env-check: STOP — the database check failed (${why}), so it can't tell which database is used. Don't run checks that touch data; tell the user.` };
  }
  if (!output) return { code: 2, out: shown, err: 'env-check: STOP — the database check printed nothing, so it can\'t tell which database is used. Don\'t run checks that touch data; tell the user.' };
  const pattern = new RegExp(check.productionPattern, 'i');
  const hit = output.match(pattern);
  if (hit) {
    return { code: 1, out: shown, err: `env-check: STOP — the output matches the production pattern /${check.productionPattern}/i ("${redact(hit[0])}"). Local services point at production. Don't run any check that touches data; tell the user.` };
  }
  return { code: 0, out: `${shown}\nenv-check: OK — no match for the production pattern /${check.productionPattern}/i.`, err: '' };
}

module.exports = { redact, runEnvCheck };
