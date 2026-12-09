'use strict';
// Safety copy (profile standard / strict): the Never do / Ask first rules, for users without their own
// safety hooks. Never do → deny. Ask first → ask, with a note on what the user should have been told.
// Local, recoverable actions inside the project on a feature branch, or in Claude's scratchpad, run
// without asking (ADR-0017); what leaves the machine, touches main/master or can't be undone still asks.
// Same rules, patterns and wording as the author's personal safety hook, so the two don't drift
// (test cases: tests/lib/safety.test.js). Off when HOLD_MY_DEV_SPECS_SAFETY=off, in the minimal profile,
// or when "safety" is in disabledHooks; inert in projects without the settings file.
// Secret reads (Read / Grep) are checked in the fail-open Read entry (read-call.js), the rest in the
// blocking tool-call entry (tool-call.js).
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { projectRoot, loadConfig } = require('./project');
const { isHookEnabled, SAFETY_SWITCH } = require('./profile');

const HOME = os.homedir();
const ASK_NOTE = 'Before approving, Claude should have told you: what exactly changes or gets deleted, how to undo it, and which instruction of yours led here.';

// ---------- Paths and secrets ----------

function expandHome(p) {
  if (p === '~') return HOME;
  if (p.startsWith('~/')) return path.join(HOME, p.slice(2));
  return p.replace(/^\$HOME(?=\/|$)/, HOME).replace(/^\$\{HOME\}(?=\/|$)/, HOME);
}

const resolveFrom = (cwd, p) => path.resolve(cwd || process.cwd(), expandHome(p));

function isInside(child, parent) {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

// Secret files: .env (not templates), private keys, credential stores.
const SECRET_PATH_RES = [
  /(^|\/)\.env(\.(?!example$|sample$|template$|dist$)[^/\s]+)?$/i,
  /(^|\/)\.envrc$/i,
  /\.(pem|key|p12|pfx|keystore|jks)$/i,
  /(^|\/)id_(rsa|dsa|ecdsa|ed25519)$/,
  /(^|\/)\.ssh\//,
  /(^|\/)\.aws\//,
  /(^|\/)\.gnupg\//,
  /(^|\/)\.claude\/\.credentials\.json$/,
  /(^|\/)\.git-credentials$/,
  /(^|\/)\.netrc$/,
  /(^|\/)\.config\/gh\/hosts\.yml$/,
  /(^|\/)\.docker\/config\.json$/,
  /(^|\/)credentials\.json$/i,
];

function isSecretPath(p) {
  if (!p) return false;
  const full = expandHome(p);
  return SECRET_PATH_RES.some((re) => re.test(full));
}

// Same idea for paths mentioned inside a shell command (tokens, not whole strings).
const SECRET_TOKEN_RES = [
  // bare or path-like: .env, ./.env, $DIR/.env, <.env
  /(^|[\s=\/(<>])\.env(\.(?!example\b|sample\b|template\b|dist\b)[A-Za-z0-9_-]+)?(?=$|[\s'";|&)<>])/,
  // quoted on its own: '.env', ".env.local" (not text inside a longer quote such as jq '.env // x')
  /(['"])\.env(\.(?!example\b|sample\b|template\b|dist\b)[A-Za-z0-9_-]+)?\1/,
  // direnv files: .envrc (bare, path-like or quoted)
  /(^|[\s=\/(<>'"])\.envrc(?=$|[\s'";|&)<>])/,
  /\b[\w.\/-]+\.(pem|key|p12|pfx|keystore|jks)\b/,
  /\bid_(rsa|dsa|ecdsa|ed25519)\b(?!\.pub)/,
  /(~|\$HOME|\/home\/[^\/\s]+)\/\.(ssh|aws|gnupg)\b/,
  /\.claude\/\.credentials\.json/,
  /\.git-credentials\b/,
  /(~|\$HOME|\/home\/[^\/\s]+)\/\.netrc\b/,
  /\.config\/gh\/hosts\.yml/,
  /\.docker\/config\.json/,
];

function mentionsSecretPath(cmd) {
  // Empty quote pairs vanish in the shell (.e""nv runs as .env), so drop them before checking.
  const normalized = cmd.replace(/""|''/g, '');
  return SECRET_TOKEN_RES.some((re) => re.test(normalized));
}

// High-confidence secret value patterns (low false-positive rate).
const SECRET_VALUE_RES = [
  ['private key', /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY-----/],
  ['AWS access key', /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/],
  ['GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,})\b/],
  ['Anthropic API key', /\bsk-ant-[A-Za-z0-9_-]{20,}/],
  ['OpenAI API key', /\bsk-(?!ant-)(?:proj-)?[A-Za-z0-9_-]{32,}/],
  ['Slack token', /\bxox[abprs]-[A-Za-z0-9-]{10,}/],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/],
  ['Stripe live key', /\b[sr]k_live_[0-9A-Za-z]{20,}/],
];

function findSecretValues(text) {
  const found = [];
  for (const [name, re] of SECRET_VALUE_RES) if (re.test(text)) found.push(name);
  return found;
}

function git(args, cwd) {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000 });
  } catch {
    return '';
  }
}

// ---------- Git and project context ----------

// git's global options, which may come before the subcommand: git -C <dir> -c k=v --no-pager … <sub>.
const GIT_WORD = String.raw`(?:"[^"]*"|'[^']*'|\S+)`;
const GIT_OPT = String.raw`(?:-[Cc]\s+${GIT_WORD}|--(?:git-dir|work-tree|namespace|super-prefix|config-env)(?:=\S+|\s+${GIT_WORD})|--exec-path(?:=\S+)?|--(?:no-pager|paginate|bare|no-replace-objects|no-lazy-fetch|no-optional-locks|no-advice|literal-pathspecs|glob-pathspecs|noglob-pathspecs|icase-pathspecs)|-[pP])`;
const GIT_PREFIX_RE = new RegExp(String.raw`\bgit((?:\s+${GIT_OPT})+)(?=\s)`, 'g');

// The command with git's global options removed, so "git -C x push" reads as "git push".
const stripGitOptions = (cmd) => cmd.replace(GIT_PREFIX_RE, 'git');

// Every folder a "git -C <dir>" in the command moves into (resolved from cwd).
function gitDirs(cmd, cwd) {
  const dirs = [];
  for (const m of cmd.matchAll(GIT_PREFIX_RE)) {
    let dir = cwd;
    let found = false;
    for (const o of m[1].matchAll(new RegExp(String.raw`(?:^|\s)-C\s+(${GIT_WORD})`, 'g'))) {
      dir = resolveFrom(dir, stripQuotes(o[1]));
      found = true;
    }
    if (found) dirs.push(dir);
  }
  return dirs;
}

const MAIN_RE = /^(main|master)$/;
const headOf = (dir) => git(['rev-parse', '--abbrev-ref', 'HEAD'], dir).trim();
const onMainIn = (cwd, dirs) => [cwd, ...dirs].some((d) => MAIN_RE.test(headOf(d)));

function realResolve(p) {
  try { return fs.realpathSync(p); } catch { /* not there (yet) */ }
  try { return path.join(fs.realpathSync(path.dirname(p)), path.basename(p)); } catch { return p; }
}

// The current project = the git root of cwd. "Feature context" = inside it, on a named branch that is
// not main/master (also for every "git -C" folder). Only there do local, recoverable actions run unasked.
function projectRootOf(cwd) {
  const top = git(['rev-parse', '--show-toplevel'], cwd).trim();
  return top ? realResolve(top) : '';
}

function onFeatureBranch(dir) {
  const b = git(['symbolic-ref', '-q', '--short', 'HEAD'], dir).trim();
  return Boolean(b) && !MAIN_RE.test(b);
}

function featureContext(cwd, dirs = []) {
  const root = projectRootOf(cwd);
  if (!root) return false;
  if (!dirs.every((d) => isInside(realResolve(d), root))) return false;
  return [cwd, ...dirs].every(onFeatureBranch);
}

// Claude's scratchpad: /tmp/claude-<uid>/… (strictly inside it).
function inScratchpad(p) {
  if (typeof process.getuid !== 'function') return false;
  const base = path.join('/tmp', `claude-${process.getuid()}`);
  const bases = [base, realResolve(base)];
  const strictly = (x) => bases.some((b) => isInside(x, b) && x !== b);
  return strictly(p) && strictly(realResolve(p));
}

// ---------- Bash: Never do ----------

function checkRemotePipe(cmd) {
  const pipeToShell = /\b(curl|wget)\b[^;&\n]*\|\s*(sudo\s+)?(\S+=\S+\s+)*(env\s+)?((ba|z|da|k|fi)?sh|python[\d.]*|perl|ruby|node)\b/;
  const procSubst = /\b((ba|z)?sh|source|\.)\s+<\(\s*(curl|wget)\b/;
  const cmdSubst = /\b(ba|z)?sh\s+-c\s+["']?\$\(\s*(curl|wget)\b/;
  if (pipeToShell.test(cmd) || procSubst.test(cmd) || cmdSubst.test(cmd)) {
    return 'Never do: running a script straight from the internet (download piped into a shell). Download it, show it to the user, then run it only with approval.';
  }
  return null;
}

function checkDiskWipe(cmd) {
  if (/\b(mkfs(\.\w+)?|wipefs|fdisk|sfdisk|parted|sgdisk)\b/.test(cmd)
    || /\bdd\b[^;&|\n]*\bof=\/dev\//.test(cmd)
    || /\bshred\b[^;&|\n]*\/dev\//.test(cmd)
    || />\s*\/dev\/(sd|nvme|vd|hd|mmcblk)/.test(cmd)) {
    return 'Never do: disk or partition tools can wipe drives.';
  }
  return null;
}

const stripQuotes = (t) => t.replace(/^['"]|['"]$/g, '');

// Drops shell redirections (> x, 2>/dev/null, &>> log, < in) from an argument list.
function withoutRedirections(tokens) {
  const out = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (/^(\d*|&)(>>?|<)$/.test(t)) { i++; continue; }
    if (/^(\d*|&)(>>?|<)./.test(t)) continue;
    out.push(t);
  }
  return out;
}

// A delete that is local and recoverable: inside Claude's scratchpad, or inside the current project
// (not the project folder itself, not .git, not a bare "*" at its top) while on a feature branch.
function isLocalDelete(t, cwd, ctx) {
  const p = expandHome(t);
  if (/[$`{}()!\\]/.test(p)) return false; // variables, substitutions, brace expansion: can't tell
  const resolved = resolveFrom(cwd, p);
  if (inScratchpad(resolved)) return true;
  if (ctx.cd) return false; // a cd earlier in the command: cwd is no longer known
  if (ctx.root === undefined) ctx.root = featureContext(cwd) ? projectRootOf(cwd) : '';
  if (!ctx.root) return false;
  const real = realResolve(resolved);
  if (real === ctx.root || !isInside(real, ctx.root) || !isInside(resolved, ctx.root)) return false;
  if (isInside(real, path.join(ctx.root, '.git'))) return false;
  if (/^[*?.[\]]+$/.test(path.basename(p)) && /[*?[]/.test(p) && path.dirname(real) === ctx.root) return false;
  return true;
}

// Finds every rm invocation (also inside sh -c, sudo, subshells, xargs) and classifies it.
// Local, recoverable deletes (see isLocalDelete) don't ask; everything else asks or is denied.
function checkRm(cmd, cwd) {
  const re = /(?:^|[\s;&|(`'"]|\$\()rm\s+([^;&|)`\n]*)/g;
  let m;
  let sawRm = false;
  let allLocal = true;
  const ctx = { cd: /(^|[\s;&|(`'"])(cd|pushd)(\s|$)|\benv\s+(-C|--chdir)\b/.test(cmd) };
  while ((m = re.exec(cmd)) !== null) {
    sawRm = true;
    const tokens = withoutRedirections(m[1].trim().split(/\s+/).map(stripQuotes).filter(Boolean));
    const flags = tokens.filter((t) => t.startsWith('-'));
    const targets = tokens.filter((t) => !t.startsWith('-'));
    const recursive = flags.some((f) => f === '--recursive' || /^-[a-zA-Z]*[rR]/.test(f));
    if (flags.includes('--no-preserve-root')) return { deny: 'Never do: rm with --no-preserve-root.' };
    if (recursive) {
      for (const t of targets) {
        if (/^\$(?!HOME\b|\{HOME\})/.test(t)) continue; // unknown variable -> falls to Ask first
        const resolved = resolveFrom(cwd, t.replace(/\/\*$/, ''));
        if (inScratchpad(resolved)) continue;
        if (resolved === '/' || resolved === HOME || !isInside(resolved, cwd)) {
          return { deny: `Never do: recursive delete outside the project (${t}).` };
        }
      }
    }
    if (!targets.length || !targets.every((t) => isLocalDelete(t, cwd, ctx))) allLocal = false;
  }
  if (!sawRm || allLocal) return null;
  return { ask: 'Ask first: deleting files.' };
}

const GIT_LOSE_WORK = 'Ask first: git action that can lose work or rewrite history.';
const INSTALL_ASK = 'Ask first: installing a package/library (say whether the approved plan lists it).';

// "npx <tool>" runs an installed tool when node_modules/.bin/<tool> exists (from the command's folder);
// otherwise it downloads one. -y / --yes, -p / --package and <pkg>@<version> always install.
function checkNpx(cmd, cwd) {
  const re = /(?:^|[\s;&|(`]|\$\()npx\s+([^;&|)`\n]*)/g;
  let m;
  while ((m = re.exec(cmd)) !== null) {
    const tokens = m[1].trim().split(/\s+/).map(stripQuotes).filter(Boolean);
    if (tokens.some((x) => ['-y', '--yes', '-p'].includes(x) || x.startsWith('--package'))) return { ask: INSTALL_ASK };
    const pkg = tokens.find((x) => !x.startsWith('-'));
    if (!pkg) continue;
    if (pkg.lastIndexOf('@') > 0) return { ask: INSTALL_ASK };
    const bin = pkg.split('/').pop();
    if (!fs.existsSync(path.join(cwd, 'node_modules', '.bin', bin))) return { ask: INSTALL_ASK };
  }
  return null;
}

// Changing Claude configuration — except commands that only read it, and git commands that only
// stage, commit or show it (also after git's global options: git -C <dir> diff …).
const CLAUDE_CONFIG_RE = /(~|\$HOME|\/home\/[^\/\s]+)\/\.claude\/(settings|hooks|CLAUDE\.md|guides|agents|skills)|(^|[\s'"])\.claude\/(settings|hooks|agents|skills)/;
const GIT_READ_RE = new RegExp(String.raw`^\s*git(?:\s+${GIT_OPT})*\s+(add|commit|diff|log|show|status|blame|ls-files|ls-tree|shortlog|rev-parse)(?=\s|$)`);
const READ_ONLY_RE = /^\s*(ls|cat|head|tail|grep|egrep|fgrep|rg|wc|stat|diff|find|file|du|tree|readlink|realpath|cmp|md5sum|sha\d+sum)(?=\s|$)/;

// One part of a command (between ; && || |) that only reads: a read-only tool, no command or process
// substitution, no redirection except to /dev/null, no find -delete / -exec, no rg --pre.
function isReadOnlyPart(part) {
  if (!READ_ONLY_RE.test(part)) return false;
  if (/\$\(|`|<\(|>\(/.test(part)) return false;
  const rest = part.replace(/(\d*|&)>>?\s*\/dev\/null\b|\d*>&\d/g, '');
  if (/>/.test(rest)) return false;
  if (/^\s*find\b/.test(part) && /\s-(delete|exec|execdir|ok|okdir|fprint0?|fprintf|fls)\b/.test(part)) return false;
  if (/^\s*rg\b/.test(part) && /\s--pre\b/.test(part)) return false;
  return true;
}

function checkClaudeConfig(cmd) {
  for (const part of cmd.split(/&&|\|\||[;|\n]/)) {
    if (GIT_READ_RE.test(part) || isReadOnlyPart(part)) continue;
    if (CLAUDE_CONFIG_RE.test(part)) return { ask: 'Ask first: changing Claude configuration.' };
  }
  return null;
}

// A pathspec that throws away the whole tree: ".", a pattern, ":/…" magic, or the project root (or above).
function isWholeTreePath(t, cwd, dirs) {
  if (t === '.' || /[*?[]/.test(t) || t.startsWith(':')) return true;
  const root = projectRootOf(cwd);
  return [cwd, ...dirs].some((d) => {
    const r = realResolve(resolveFrom(d, t));
    return root && (r === root || !isInside(r, root));
  });
}

// `git checkout <path>` throws away uncommitted changes to that path, with or without `--`.
// `.`, a pathspec pattern or the whole tree always asks. A file or folder (an argument after `--`, or
// an existing path from cwd or the -C folder) asks only outside the feature context (main/master, or
// outside the project). A branch switch (or a new branch from -b / -B / --orphan) stays allowed.
// `cmd` has git's global options removed; `dirs` are the -C folders.
function checkCheckout(cmd, cwd, dirs = []) {
  const re = /\bgit\s+checkout\b([^;&|)`\n]*)/g;
  let m;
  let paths = false;
  while ((m = re.exec(cmd)) !== null) {
    const tokens = m[1].trim().split(/\s+/).map(stripQuotes).filter(Boolean);
    let afterDashes = false;
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      if (!afterDashes && ['-b', '-B', '--orphan'].includes(t)) { i++; continue; }
      if (!afterDashes && t === '--') { afterDashes = true; paths = true; continue; }
      if (t === '.' || /[*?[]/.test(t) || (afterDashes && isWholeTreePath(t, cwd, dirs))) return { ask: GIT_LOSE_WORK };
      if (!afterDashes && t.startsWith('-')) continue;
      if (afterDashes || [cwd, ...dirs].some((d) => fs.existsSync(resolveFrom(d, t)))) {
        if (isWholeTreePath(t, cwd, dirs)) return { ask: GIT_LOSE_WORK };
        paths = true;
      }
    }
  }
  return paths && !featureContext(cwd, dirs) ? { ask: GIT_LOSE_WORK } : null;
}

// `git restore <file>` (working tree) and `git stash` (push / save / apply / pop / branch): local and
// recoverable enough to run unasked in the feature context; elsewhere they ask. `git restore --staged`
// only unstages; `git stash list | show` only read; `stash drop | clear` always ask (ASK_RULES).
function checkRestoreStash(cmd, cwd, dirs = []) {
  let needsFeature = false;
  for (const m of cmd.matchAll(/\bgit\s+restore\b([^;&|)`\n]*)/g)) {
    const tokens = m[1].trim().split(/\s+/).map(stripQuotes).filter(Boolean);
    if (tokens[0] === '--staged') continue;
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      if (['-s', '--source', '--pathspec-from-file'].includes(t)) { i++; continue; }
      if (t.startsWith('--pathspec-from-file')) return { ask: GIT_LOSE_WORK };
      if (t.startsWith('-')) continue;
      if (isWholeTreePath(t, cwd, dirs)) return { ask: GIT_LOSE_WORK };
    }
    needsFeature = true;
  }
  for (const m of cmd.matchAll(/\bgit\s+stash\b(?!-)\s*(\S*)/g)) {
    if (!['list', 'show', 'create', 'store', 'drop', 'clear'].includes(stripQuotes(m[1]))) needsFeature = true;
  }
  return needsFeature && !featureContext(cwd, dirs) ? { ask: GIT_LOSE_WORK } : null;
}

// `cmd` has git's global options removed; `dirs` are the -C folders.
function checkPush(cmd, cwd, dirs = []) {
  const segs = cmd.split(/&&|\|\||;|\n|\|/).filter((s) => /\bgit\b.*\bpush\b/.test(s) && !/\bgit\s+stash\s+push\b/.test(s));
  if (!segs.length) return null;
  for (const s of segs) {
    const force = /\s(--force(-with-lease)?(=\S+)?|-[a-zA-Z]*f[a-zA-Z]*|--mirror)(\s|$)/.test(s) || /\s\+\S+/.test(s);
    const deletesMain = /\s(--delete|-d)\b[^\n]*\b(main|master)\b/.test(s) || /\s:(main|master)\b/.test(s);
    const namesMain = /\b(main|master)\b/.test(s);
    const afterPush = s.split(/\bpush\b/)[1] || '';
    const hasRefspec = afterPush.trim().split(/\s+/).filter((t) => t && !t.startsWith('-')).length >= 2;
    const onMain = !hasRefspec && onMainIn(cwd, dirs);
    if (deletesMain || (force && (namesMain || onMain))) {
      return { deny: 'Never do: force-push to, or delete, main/master (rewrites shared history).' };
    }
  }
  return { ask: 'Ask first: pushing to a remote (leaves this machine).' };
}

// `cmd` has git's global options removed; the commit is checked in cwd and in every -C folder.
function checkCommitSecrets(cmd, cwd, dirs = []) {
  if (!/\bgit\b[^;&|\n]*\bcommit\b/.test(cmd)) return null;
  for (const dir of [...new Set([cwd, ...dirs])]) {
    const r = commitSecretsIn(cmd, dir);
    if (r) return r;
  }
  return null;
}

function commitSecretsIn(cmd, cwd) {
  const all = /\bcommit\b[^;&|\n]*\s(-a|--all|-[a-zA-Z]*a[a-zA-Z]*)(\s|$)/.test(cmd);
  const addsToo = /\bgit\b[^;&|\n]*\badd\b/.test(cmd);
  const names = git(['diff', '--cached', '--name-only'], cwd).split('\n');
  let diff = git(['diff', '--cached', '-U0'], cwd);
  if (all || addsToo) {
    names.push(...git(['diff', '--name-only'], cwd).split('\n'));
    diff += git(['diff', '-U0'], cwd);
  }
  if (addsToo) {
    for (const f of git(['ls-files', '--others', '--exclude-standard'], cwd).split('\n').filter(Boolean)) {
      names.push(f);
      try {
        const full = path.join(cwd, f);
        if (fs.statSync(full).size < 200000) diff += `\n+${fs.readFileSync(full, 'utf8')}`;
      } catch { /* unreadable -> skip */ }
    }
  }
  const badFiles = names.filter((n) => n && isSecretPath(n));
  const added = diff.split('\n').filter((l) => l.startsWith('+')).join('\n');
  const kinds = findSecretValues(added);
  if (badFiles.length || kinds.length) {
    const what = [...badFiles.map((f) => `file ${f}`), ...kinds].join(', ');
    return { deny: `Never do: this commit would include secrets (${what}). Remove them, or add the file to .gitignore.` };
  }
  return null;
}

// ---------- Bash: Ask first ----------

// curl that sends data asks, unless every address it talks to is this machine (localhost, 127.0.0.1,
// 0.0.0.0, [::1]). A proxy, --resolve / --connect-to or a config file (-K) could send it elsewhere: asks.
const CURL_SENDS_RE = /\bcurl\b[^;&|\n]*\s(-X\s*(POST|PUT|PATCH|DELETE)|--data\b|-d\s|--data-\w+|-F\s|--form\b|-T\s|--upload-file\b)/i;
const LOCAL_URL_RE = /^(?:https?:\/\/)?(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?::\d+)?(?:[/?#]\S*)?$/i;
const CURL_VALUE_SHORT = 'AbcCdDeEFHmorQtTuUwXyYz';
const CURL_VALUE_LONG = /^--(data(-\w+)?|json|form(-string)?|header|proxy-header|request|output|dump-header|cookie(-jar)?|write-out|user(-agent)?|referer|upload-file|max-time|connect-timeout|retry(-delay|-max-time)?|range|cacert|capath|cert|key|cert-type|key-type|limit-rate|max-filesize|noproxy|oauth2-bearer|output-dir|trace(-ascii)?|stderr|interface|local-port|aws-sigv4|variable|expect100-timeout|keepalive-time|happy-eyeballs-timeout-ms)$/;
const CURL_ELSEWHERE_RE = /^--(proxy|preproxy|resolve|connect-to|config|socks4a?|socks5(-hostname)?|url-query)(=|$)/;

function shellWords(s) {
  return (s.match(/(?:'[^']*'|"(?:\\.|[^"\\])*"|[^\s'"])+/g) || []).map((w) => w.replace(/'([^']*)'|"((?:\\.|[^"\\])*)"/g, '$1$2'));
}

function curlIsLocal(segment) {
  const words = shellWords(segment.replace(/^[\s\S]*?\bcurl\b/, ''));
  const urls = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w === '--url') { urls.push(words[++i] || ''); continue; }
    if (w.startsWith('--url=')) { urls.push(w.slice(6)); continue; }
    if (CURL_ELSEWHERE_RE.test(w)) return false;
    if (w.startsWith('--')) { if (CURL_VALUE_LONG.test(w)) i++; continue; }
    if (w.startsWith('-') && w.length > 1) {
      for (let k = 1; k < w.length; k++) {
        if ('xK'.includes(w[k])) return false;
        if (CURL_VALUE_SHORT.includes(w[k])) { if (k === w.length - 1) i++; break; }
      }
      continue;
    }
    if (/^(\d*|&)(>>?|<)/.test(w)) { if (/^(\d*|&)(>>?|<)$/.test(w)) i++; continue; }
    urls.push(w);
  }
  return urls.length > 0 && urls.every((u) => LOCAL_URL_RE.test(u));
}

function checkCurl(cmd) {
  for (const seg of cmd.split(/&&|\|\||;|\n|\|/)) {
    if (CURL_SENDS_RE.test(seg) && !curlIsLocal(seg)) return { ask: 'Ask first: sending data to an online service.' };
  }
  return null;
}

const ASK_RULES = [
  [/\bgh\s+(pr\s+(create|merge|close|comment|review)|release\s+create|repo\s+(create|delete|edit)|issue\s+(create|comment|close)|gist\s+create|api\b)/, 'Ask first: GitHub action that changes something online.'],
  [/\b(npm|pnpm|yarn)\s+publish\b|\bcargo\s+publish\b|\btwine\s+upload\b|\bgem\s+push\b|\bdocker\s+push\b/, 'Ask first: publishing a package or image.'],
  [/\b(vercel|netlify\s+deploy|fly\s+deploy|flyctl\s+deploy|railway\s+up|heroku\b|kubectl\s+(apply|delete|create|replace|rollout)|terraform\s+(apply|destroy)|pulumi\s+(up|destroy)|serverless\s+deploy|firebase\s+deploy|wrangler\s+(deploy|publish))\b/, 'Ask first: deploying or changing live infrastructure.'],
  [/\b(scp|sftp)\b|\brsync\b[^;&|\n]*\s\S+:/, 'Ask first: copying files to another machine.'],
  [/\b(sendmail|mailx?|mutt)\b/, 'Ask first: sending email.'],
  [/\bgit\s+(reset\s+--hard|clean\s+-[a-zA-Z]*f|stash\s+(drop|clear)|branch\s+-[dD]\b|filter-branch|filter-repo)/, GIT_LOSE_WORK],
  [/\b(DROP\s+(TABLE|DATABASE|SCHEMA)|TRUNCATE\s+TABLE?|DELETE\s+FROM)\b/i, 'Ask first: deleting database data.'],
  [/\b(prisma\s+migrate|alembic\s+(upgrade|downgrade)|db:migrate|manage\.py\s+migrate|knex\s+migrate|sequelize\s+db:migrate|flyway\s+migrate|dbmate\s+(up|down|migrate))\b/, 'Ask first: database migration.'],
  [/\bfind\b[^;&|\n]*\s(-delete|-exec\s+rm)\b/, 'Ask first: deleting files.'],
  [/(^|[\s;&|(])sudo\s/, 'Ask first: running with administrator rights (sudo).'],
  [/\bchmod\b[^;&|\n]*(\s0?777\b|\s[ugoa]*a[ugoa]*\+rwx\b|\s-R\b[^;&|\n]*\s0?777\b)/, 'Ask first: chmod 777 removes all protection (anyone can read, change, or run it).'],
  [/\b(pacman|yay|paru)\s+-(S|R|U)/, 'Ask first: installing or removing system packages.'],
  [/\b(npm|pnpm)\s+(i|install|add|ci)\b|\byarn\s+(add|install)\b|\byarn\s*$|\bbun\s+(add|install|i)\b|\bpip3?\s+install\b|\buv\s+(add|pip\s+install|tool\s+install)\b|\bpoetry\s+add\b|\bpipx\s+install\b|\bcargo\s+(add|install)\b|\bgo\s+(get|install)\b|\bgem\s+install\b|\bcomposer\s+(require|install)\b|\bbunx\s/, INSTALL_ASK],
];

function analyzeBash(cmd, cwd) {
  if (mentionsSecretPath(cmd)) {
    return { deny: 'Never do: this command touches a secret file (.env, keys, ~/.ssh, ~/.aws, credentials). Templates like .env.example are fine.' };
  }
  for (const check of [checkRemotePipe, checkDiskWipe]) {
    const r = check(cmd);
    if (r) return { deny: r };
  }
  // git checks read the command without git's global options, and look in every -C folder too.
  const gcmd = stripGitOptions(cmd);
  const dirs = gitDirs(cmd, cwd);
  const rm = checkRm(cmd, cwd);
  if (rm && rm.deny) return rm;
  const push = checkPush(gcmd, cwd, dirs);
  if (push && push.deny) return push;
  const commit = checkCommitSecrets(gcmd, cwd, dirs);
  if (commit) return commit;
  if (/\bgit\b[^;&|\n]*\bcommit\b/.test(gcmd) && onMainIn(cwd, dirs)) {
    return { ask: 'Ask first: committing directly on main/master (work belongs on a feature branch).' };
  }
  if (/\bgit\s+merge\b(?!-)(?![^;&|\n]*\s--(abort|quit)\b)/.test(gcmd) && onMainIn(cwd, dirs)) {
    return { ask: 'Ask first: merging into main/master (the production branch).' };
  }
  if (rm) return rm;
  if (push) return push;
  const checkout = checkCheckout(gcmd, cwd, dirs) || checkRestoreStash(gcmd, cwd, dirs);
  if (checkout) return checkout;
  for (const [re, reason] of ASK_RULES) if (re.test(cmd) || re.test(gcmd)) return { ask: reason };
  return checkCurl(cmd) || checkNpx(cmd, cwd) || checkClaudeConfig(cmd);
}

// ---------- File tools ----------

const CONFIG_EXEMPT = ['projects', 'plans', 'state'].map((d) => path.join(HOME, '.claude', d));

function isClaudeConfigPath(p) {
  const full = path.resolve(p);
  const userClaude = path.join(HOME, '.claude');
  if (isInside(full, userClaude)) return !CONFIG_EXEMPT.some((d) => isInside(full, d));
  return /\/\.claude\//.test(full);
}

// A Grep glob such as ".env*", "**/.env" or "*.pem" (also inside {a,b}) that names secret files.
function isSecretGlob(glob) {
  if (typeof glob !== 'string') return false;
  return glob.split(/[{},\s]+/).filter(Boolean).some((g) =>
    /(^|\/)\.env(rc)?(\*|\.\*)?$/.test(g) || isSecretPath(g.replace(/\*+/g, 'x')));
}

function analyzeFileTool(tool, input, cwd) {
  const p = input.file_path || input.notebook_path || input.path || '';
  const full = p ? resolveFrom(cwd, p) : '';
  if (tool === 'Read' || tool === 'Grep') {
    if ((full && isSecretPath(full)) || (tool === 'Grep' && isSecretGlob(input.glob))) {
      return { deny: 'Never do: reading a secret file. Templates like .env.example are fine.' };
    }
    return null;
  }
  if (full && isSecretPath(full)) return { ask: 'Ask first: writing to a secret file.' };
  if (full && isClaudeConfigPath(full)) return { ask: 'Ask first: changing Claude configuration.' };
  return null;
}

const FILE_TOOLS = ['Read', 'Grep', 'Edit', 'Write', 'MultiEdit', 'NotebookEdit'];

// The rules alone, for one tool call → { deny } · { ask } (reason incl. the note) · null.
function analyze(input) {
  const tool = input.tool_name || '';
  const ti = input.tool_input || {};
  const cwd = input.cwd || process.cwd();
  let r = null;
  if (tool === 'Bash') r = analyzeBash(String(ti.command || ''), cwd);
  else if (FILE_TOOLS.includes(tool)) r = analyzeFileTool(tool, ti, cwd);
  if (r && r.ask) return { ask: `${r.ask} ${ASK_NOTE}` };
  return r;
}

// Whether the safety copy is on for this call. Broken or unfinished settings keep it on (safe side).
function safetyOn(input, env) {
  if (env[SAFETY_SWITCH] === 'off') return false;
  const cfg = loadConfig(projectRoot(input, env));
  if (cfg.status === 'absent') return false;
  if (cfg.status !== 'ok') return true;
  return isHookEnabled('safety', cfg.config, env);
}

const decideSafety = (input, env) => (safetyOn(input, env) ? analyze(input) : null);

module.exports = { HOME, ASK_NOTE, isSecretPath, mentionsSecretPath, findSecretValues, analyze, safetyOn, decideSafety };
