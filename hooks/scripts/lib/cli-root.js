'use strict';
// Finds the project for the plugin's command-line scripts (scripts/*.js). Claude Code doesn't pass
// CLAUDE_PROJECT_DIR to commands run through the Bash tool, so the scripts look upwards from the
// current folder for the project settings file; CLAUDE_PROJECT_DIR wins when it is set.
const fs = require('fs');
const path = require('path');
const { CONFIG_REL } = require('./project');

function findProjectRoot(cwd, env = {}) {
  if (env.CLAUDE_PROJECT_DIR && fs.existsSync(path.join(env.CLAUDE_PROJECT_DIR, CONFIG_REL))) return env.CLAUDE_PROJECT_DIR;
  let dir = path.resolve(cwd);
  for (;;) {
    if (fs.existsSync(path.join(dir, CONFIG_REL))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

module.exports = { findProjectRoot };
