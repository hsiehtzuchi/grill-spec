# Offline Spec & Verification Workflow (`scripts/workflow.mjs`)

Use this optional, zero-dependency Node.js CLI when a multi-turn project needs persistent, auditable linkage across principles, requirements, decisions, research findings, plans, tasks, checklists, and verification evidence.

- **Runtime**: Node.js built-ins only (`node:fs`, `node:path`, `node:crypto`). No external packages, no network calls, no shell execution, and no workspace crawling.
- **Storage**: Writes JSON files strictly under `.grill-spec/<item-id>/<stage>.json` inside the current working directory.
- **Safety**: Do not put secrets, credentials, or sensitive personal data in `.grill-spec/`, and avoid publishing `.grill-spec/` tracking artifacts unless intended.
- **Item ID rule**: Must start with a lowercase letter or digit, contain only `[a-z0-9_-]`, and be at most 64 characters.

## Stages & Commands

Invoke from the target project root (replace `<skill-dir>` with the folder containing `SKILL.md`):

```sh
node "<skill-dir>/scripts/workflow.mjs" <command> <item-id> [--replace]
```

- **Write stages** (read JSON from stdin; pass `--replace` to update an existing stage):
  1. `constitution` — Active principles (`P1`, `P2`, ...)
  2. `spec` — Goal, scope, exclusions, deliverables, `research` boolean, and prioritized requirements (`R1`, `R2`, ...)
  3. `clarify` — Numbered decisions (`D1`, `D2`, ...) with `depends`, `status` (`open` | `unknown` | `confirmed` | `proposed` | `rule`), `answer`, and `source`
  4. `research` — Verified facts (`F1`, `F2`, ...) linked to requirements with `source` and `finding` (required before `plan` when `research: true`)
  5. `plan` — High-level `approach`, `risks`, optional `artifacts` (`data-model`, `contracts`, `quickstart`), and `steps` (`S1`, `S2`, ...) covering requirements, principles, and research findings
  6. Optional artifacts (only when listed in `plan.artifacts`): `data-model` (`M1`), `contracts` (`A1`), `quickstart` (`Q1`)
  7. `tasks` — Ordered tasks (`T1`, `T2`, ...) linked to `requirements`, `step`, and `depends`
  8. `checklist` — Verification checks (`C1`, `C2`, ...) linked to `requirements`
  9. `evidence` — Observed execution results (`pass` | `fail` | `blocked`) merged by `(requirement, task, check)` with `observation` and `source`
- **Read-only commands**:
  - `show <item-id>` — Print current stored state.
  - `analyze <item-id>` — Check for duplicate IDs, orphan references, uncovered requirements/principles/findings, ID conflicts, dependency cycles, unresolved `open`/`unknown` decisions, and `stale` downstream stages.
  - `verify <item-id>` — Check full evidence coverage across requirements, tasks, and checks, plus `stale-evidence` and `unconfirmed` (`proposed`) decisions.
  - `export <item-id>` — Export Markdown summaries and `verify.md` into a timestamped `export-*` subfolder inside `.grill-spec/<item-id>/`.

## End-to-End Example (Synthetic Demo)

Run in a throwaway directory to verify the CLI offline:

```sh
wf() { node "<skill-dir>/scripts/workflow.mjs" "$1" stage-demo; }

wf constitution <<'JSON'
[{"id":"P1","rule":"Keep event schedule data local","source":"Demo policy #1"}]
JSON

wf spec <<'JSON'
{"goal":"Check whether stage performances fit within a venue slot","scope":"Single stage, no overlaps","exclude":"Do not shorten performances","deliverable":"Feasibility verdict and missing minutes","research":true,"requirements":[{"id":"R1","priority":1,"need":"Compute whether all acts fit and report deficit minutes","source":"Demo request","acceptance":"Four 20-min acts in a 60-min slot report 20 min short; 80-min slot fits","exception":"Zero acts reports insufficient data"}]}
JSON

wf clarify <<'JSON'
[{"id":"D1","requirements":["R1"],"depends":[],"question":"May the venue slot be extended automatically?","answer":"No, extending violates venue booking rules","status":"confirmed","source":"Demo venue owner reply"}]
JSON

wf research <<'JSON'
[{"id":"F1","requirements":["R1"],"source":"Demo schedule sheet row 2","finding":"Slot length is a contiguous 60 minutes in integer minutes"}]
JSON

wf plan <<'JSON'
{"approach":"Compare integer minute totals against slot capacity locally","risks":"Empty schedules can look feasible unless checked first","artifacts":["data-model","contracts","quickstart"],"steps":[{"id":"S1","requirements":["R1"],"principles":["P1"],"findings":["F1"],"method":"Reject empty input, sum durations, and report positive deficit"}]}
JSON

wf data-model <<'JSON'
[{"id":"M1","requirements":["R1"],"entity":"Slot","fields":"capacity_min, act_durations_min","constraints":"Positive integers, at least one act"}]
JSON

wf contracts <<'JSON'
[{"id":"A1","requirements":["R1"],"interface":"checkSlot","input":"Slot","output":"fits, deficit_min","errors":"Empty act list returns insufficient data"}]
JSON

wf quickstart <<'JSON'
[{"id":"Q1","requirements":["R1"],"setup":"Create a 60-min slot","action":"Add four 20-min acts","expected":"Outputs 20 min short"}]
JSON

wf tasks <<'JSON'
[{"id":"T1","requirements":["R1"],"step":"S1","depends":[],"work":"Implement duration sum and empty-list guard"},{"id":"T2","requirements":["R1"],"step":"S1","depends":["T1"],"work":"Format output and test deficit, exact fit, and empty cases"}]
JSON

wf checklist <<'JSON'
[{"id":"C1","requirements":["R1"],"check":"Verify deficit, exact fit, and empty input without altering act durations"}]
JSON

wf analyze

wf evidence <<'JSON'
[{"requirement":"R1","task":"T1","check":"C1","result":"pass","observation":"Deficit=20, exact=0, empty=insufficient data","source":"Demo unit tests rows 1-3"},{"requirement":"R1","task":"T2","check":"C1","result":"pass","observation":"Formatted output matches all three cases with unchanged durations","source":"Demo integration tests rows 4-6"}]
JSON

wf verify
wf export
```

## Exit Codes & Diagnostics

- `0`: Command or check passed.
- `1`: `analyze` or `verify` found actionable issues (`duplicate`, `orphan`, `uncovered`, `conflict`, `cycle`, `stale`, `stale-evidence`, `unconfirmed`, or failed/blocked evidence).
- `2`: Invalid JSON, schema mismatch, invalid path/symlink, or write error.

The CLI validates structure, traceability, and freshness; the agent and user still remain responsible for factual accuracy, authorization, and running real tests.
