# Offline Spec & Verification Workflow (`scripts/workflow.mjs`)

Use this optional, zero-dependency Node.js CLI when a multi-turn project needs persistent, auditable linkage across principles, requirements, decisions, research findings, plans, tasks, checklists, and verification evidence — or when you need a compact single-page `handoff` packet to prevent context rot across sessions.

- **Runtime**: Node.js built-ins only (`node:fs`, `node:path`, `node:crypto`), strictly under 20 KB. No external packages, no network calls, no shell execution, and no workspace crawling.
- **Storage**: Writes JSON files strictly under `.grill-spec/<item-id>/<stage>.json` inside the active working directory.
- **Safety**: Do not put secrets, credentials, or sensitive personal data in `.grill-spec/`.
- **Item ID rule**: Lowercase letter or digit first, `[a-z0-9_-]`, max 64 characters.

## Commands & Flags

Invoke from the target project root (replace `<skill-dir>` with the folder containing `SKILL.md`):

```sh
node "<skill-dir>/scripts/workflow.mjs" <command> <item-id> [--replace] [--lang en|zh]
```

- **Write stages** (read JSON from stdin; add `--replace` to update an existing stage):
  1. `constitution` — Active principles (`P1`, `P2`, ...)
  2. `spec` — `goal`, `scope`, `exclude`, `deliverable`, `research` (boolean), optional `invariants` (string array of brownfield contracts that must not break), and prioritized `requirements` (`R1`, ...)
  3. `clarify` — Numbered decisions (`D1`, ...) with `depends`, `status` (`open` | `unknown` | `confirmed` | `proposed` | `rule`), `answer`, and `source`
  4. `research` — Verified facts (`F1`, ...) linked to requirements (required before `plan` when `research: true`)
  5. `plan` — `approach`, `risks`, `artifacts` (`data-model`, `contracts`, `quickstart`), and `steps` (`S1`, ...)
  6. Optional artifacts (only when listed in `plan.artifacts`): `data-model` (`M1`), `contracts` (`A1`), `quickstart` (`Q1`)
  7. `tasks` — Ordered tasks (`T1`, ...) linked to `requirements`, `step`, and `depends`
  8. `checklist` — Verification checks (`C1`, ...) linked to `requirements`, with optional `verify_cmd` (exact command to run)
  9. `evidence` — Observed results (`pass` | `fail` | `blocked`) merged by `(requirement, task, check)` with `observation`, `source`, and optional `command` + `kind` (`automated` | `manual`)
- **Read-only commands**:
  - `show <item-id>` — Print current stored JSON state.
  - `analyze <item-id>` — Detect duplicates, orphans, uncovered items, conflicts, dependency cycles, unresolved decisions, and `stale` downstream stages.
  - `verify <item-id>` — Verify full evidence coverage, `stale-evidence`, and `unconfirmed` (`proposed`) decisions.
  - `handoff <item-id> [--lang en|zh]` — Print a compact, single-page Markdown handoff packet (goal, invariants, decisions, tasks, verification commands, and open issues) to avoid context rot in long sessions or subagent handoffs.
  - `export <item-id> [--lang en|zh]` — Export Markdown snapshots and `verify.md` into `.grill-spec/<item-id>/export-*` (defaults to `zh` for backward compatibility; pass `--lang en` for English).

## End-to-End Example (Synthetic Demo)

```sh
wf() { node "<skill-dir>/scripts/workflow.mjs" "$@"; }

wf constitution stage-demo <<'JSON'
[{"id":"P1","rule":"Keep event schedule data local","source":"Demo policy #1"}]
JSON

wf spec stage-demo <<'JSON'
{"goal":"Check whether stage acts fit a venue slot","scope":"Single stage, no overlaps","exclude":"Do not shorten acts","deliverable":"Feasibility verdict and deficit minutes","research":true,"invariants":["Preserve existing JSON export format"],"requirements":[{"id":"R1","priority":1,"need":"Compute total duration vs slot capacity","source":"Demo request","acceptance":"Four 20-min acts in 60-min slot -> 20 min short; 80-min slot fits","exception":"Zero acts -> insufficient data"}]}
JSON

wf clarify stage-demo <<'JSON'
[{"id":"D1","requirements":["R1"],"depends":[],"question":"May the venue slot be extended automatically?","answer":"No, violates booking rules","status":"confirmed","source":"Venue owner"}]
JSON

wf research stage-demo <<'JSON'
[{"id":"F1","requirements":["R1"],"source":"Schedule sheet row 2","finding":"Slot is contiguous 60 integer minutes"}]
JSON

wf plan stage-demo <<'JSON'
{"approach":"Sum integer durations and subtract capacity locally","risks":"Empty list could appear feasible unless guarded","artifacts":[],"steps":[{"id":"S1","requirements":["R1"],"principles":["P1"],"findings":["F1"],"method":"Reject empty list, sum durations, report deficit"}]}
JSON

wf tasks stage-demo <<'JSON'
[{"id":"T1","requirements":["R1"],"step":"S1","depends":[],"work":"Implement duration sum and empty guard"}]
JSON

wf checklist stage-demo <<'JSON'
[{"id":"C1","requirements":["R1"],"check":"Verify deficit, exact fit, and empty input","verify_cmd":"node --test test/slot.test.mjs"}]
JSON

wf analyze stage-demo

wf evidence stage-demo <<'JSON'
[{"requirement":"R1","task":"T1","check":"C1","result":"pass","kind":"automated","command":"node --test test/slot.test.mjs","observation":"3/3 cases passed","source":"CI run #1"}]
JSON

wf verify stage-demo
wf handoff stage-demo --lang en
wf export stage-demo --lang en
```

## Exit Codes

- `0`: Passed.
- `1`: `analyze` or `verify` found issues (`duplicate`, `orphan`, `uncovered`, `conflict`, `cycle`, `stale`, `stale-evidence`, `unconfirmed`, or failed/blocked evidence).
- `2`: Invalid JSON, schema error, invalid `--lang`/flag, path violation, or write lock error.
