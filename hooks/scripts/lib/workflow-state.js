'use strict';
// UserPromptSubmit: a 2–3 line status note for Claude (not shown to the user), from the active ledger.
// Skipped when the message contains the project's skip keyword (default #nostate).
const { projectRoot, loadConfig } = require('./project');
const { loadActiveLedger, isApproved, gateOpen, laneOf } = require('./ledger');
const { isHookEnabled } = require('./profile');

// The next step per lane and stage, once nothing is awaited and the approvals match the stage.
const NEXT = {
  tiny: {
    spec: 'write the 2–3 line restatement (goal, change, check); then set awaiting: both and ask the user to confirm',
    build: 'a short test author run writes the test (reports/T01-tests.md), then build it, run the checks, then one verifier check for the whole change',
    validate: 'run the final check; write reports/final-check.md',
  },
  standard: {
    spec: 'write spec.md + rubric.md + plan.md (open questions empty); then set awaiting: both and ask for one approval',
    plan: 'write plan.md; then set awaiting: both and ask for one approval',
    tasks: 'write tasks.md (1–3 vertical slices); then set stage: build',
    build: 'test author writes all acceptance tests (reports/tests.md), then build the next slice; one verifier for the whole feature at the end',
    validate: 'start the feature verifier (reports/verify-<n>.md); then the final check (reports/final-check.md)',
  },
  'high-risk': {
    spec: 'write spec.md + rubric.md + plan.md (open questions empty), get the plan reviewed (reports/plan-review.md); then set awaiting: both and ask for one approval',
    plan: 'write plan.md, get it reviewed (reports/plan-review.md); then set awaiting: both and ask for one approval',
    tasks: 'write tasks.md and one context manifest per task; then set stage: build',
    build: 'dispatch and monitor the next task; verify each one',
    validate: 'run the convergence check (reports/convergence.md), then the final check against the rubric (reports/final-check.md)',
  },
  any: {
    review: 'ask the user to check the result (manual review)',
    ship: 'ship and monitor as the project settings say',
    done: 'this feature is finished; new work needs a new feature',
  },
};
// After the approval, before building: where each lane goes next.
const AFTER_APPROVAL = {
  tiny: 'approved — set stage: build; a short test author run writes the test, then build it, run the checks, then one verifier check',
  standard: 'approved — write tasks.md (1–3 vertical slices), set stage: build, then start the test author for all acceptance tests',
  'high-risk': 'approved — write tasks.md and one context manifest per task, then set stage: build',
};

const wrap = (lines) => `<workflow-state>\n${lines.join('\n')}\n</workflow-state>`;

function taskRow(text, task) {
  const m = text.match(new RegExp(`^\\|\\s*${task}\\s*\\|\\s*([a-z-]+)\\s*\\|\\s*(\\d*)\\s*\\|`, 'm'));
  return m ? { status: m[1], round: m[2] } : null;
}

function nextStep(h) {
  const lane = laneOf(h);
  if (h.stage === 'done') return NEXT.any.done;
  if (h.awaiting !== 'none') {
    return `waiting for the user's approval (a reply starting with "yes", "ok" or "approve"; extra words are notes) — don't build until then`;
  }
  const building = ['build', 'validate', 'review', 'ship'].includes(h.stage);
  if (building && !gateOpen(h)) {
    return 'approvals are missing (revoked?): stop dispatching, report finished tasks, go back to spec review; ask what should change, then set awaiting: both';
  }
  if (!building && gateOpen(h)) return AFTER_APPROVAL[lane];
  if (!building && isApproved(h.spec_approved)) return 'spec approved — write plan.md; then set awaiting: plan and ask for the approval';
  return (NEXT[lane] && NEXT[lane][h.stage]) || NEXT.any[h.stage] || NEXT[lane].spec;
}

function stateNote(input, env) {
  const root = projectRoot(input, env);
  const cfg = loadConfig(root);
  if (cfg.status === 'absent') return undefined;
  if (cfg.status !== 'ok') return wrap([`hold-my-dev-specs: project settings are ${cfg.status} — finish setup first.`]);
  if (!isHookEnabled('workflow-state', cfg.config, env)) return undefined;
  if (typeof input.prompt === 'string' && input.prompt.includes(cfg.config.workflowState.skipKeyword)) return undefined;

  const ledger = loadActiveLedger(root);
  if (ledger.status === 'none') return wrap(['hold-my-dev-specs: no active feature.']);
  if (ledger.status === 'broken') return wrap([`hold-my-dev-specs: ${ledger.reason} — repair the ledger first.`]);

  const h = ledger.header;
  const mark = (v) => (isApproved(v) ? '✓' : '✗');
  const shown = laneOf(h) === h.lane ? `${h.lane} lane` : `${laneOf(h)} lane; ledger says ${h.lane}`;
  const lines = [`feature ${h.feature} (${shown}) · stage ${h.stage} · spec ${mark(h.spec_approved)} plan ${mark(h.plan_approved)}`];
  if (h.active_task !== 'none') {
    const row = taskRow(ledger.text, h.active_task);
    lines.push(`task ${h.active_task}${row ? ` · ${row.status}${row.round ? ` · round ${row.round}` : ''}` : ''}`);
  }
  lines.push(`next: ${nextStep(h)}`);
  return wrap(lines);
}

module.exports = { stateNote };
