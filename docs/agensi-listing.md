# Agensi Marketplace Listing Copy (v1.1.0 — Free)

> Ready to paste into the Agensi web submission form. All buyer-facing sections below contain **zero external URLs** in compliance with Agensi submission rules. Run `node tools/validate-release.mjs` to re-verify character limits and link checks after any edit.

<!-- AGENSI_FIELD:name -->
Grill Spec
<!-- /AGENSI_FIELD:name -->

<!-- AGENSI_FIELD:summary -->
Turn rough requests into compact, testable task specs with brownfield invariants, dependency-aware interviews, and executable verification.
<!-- /AGENSI_FIELD:summary -->

<!-- AGENSI_FIELD:what_it_does -->
- Rebuilds vague or partial requests into compact numbered task specs with concrete normal and edge-case acceptance examples
- Protects existing brownfield codebases with explicit invariants and blast-radius checks before any plan is written
- Runs dependency-aware Grill Me interviews that ask only unlocked decisions and reopen only affected branches when an earlier answer changes
- Prevents silent spec drift mid-implementation by requiring numbered spec updates before shipping workarounds
- Enforces executable verification before completion and keeps everyday questions fast with strict token and negative-trigger rules
- Generates single-page offline handoff packets and verification ledgers via a bundled zero-dependency Node.js CLI
<!-- /AGENSI_FIELD:what_it_does -->

<!-- AGENSI_FIELD:who_its_for -->
| Who | What they get | A request to try |
|---|---|---|
| Developers on existing codebases | Clear brownfield invariants and acceptance checks before edits start, preventing accidental regressions | Add a new language flag to our CLI without breaking existing tests or file formats — build the spec first |
| Tech leads and solo builders | Dependency-aware decision interviews that surface hidden conflicts one unlocked round at a time | Run a Grill Me interview on this scheduling feature and list only the decisions we can settle first |
| Teams running long agent sessions | Compact offline handoff packets and executable verification checks that prevent context rot and spec drift | Generate a clean English handoff packet and verify every requirement has passing test evidence |
| Multilingual users | Works in English, Traditional Chinese, or whichever language you write in without burning extra tokens | Help me clarify this half-written request and list open conflicts without deciding for me |
<!-- /AGENSI_FIELD:who_its_for -->

<!-- AGENSI_FIELD:description -->
## The problem it solves

When you hand a half-written request to a coding agent, three things go wrong: it guesses missing requirements silently, over-refactors existing brownfield code and breaks unrelated tests, or drifts away from the agreed spec halfway through a long session.

Grill Spec solves all three without slowing down routine chat. Its core `SKILL.md` stays intentionally compact (under 90 lines) with clear negative triggers so plain questions and single-line fixes stay instant, while complex or ambiguous work gets a rigorous, verifiable task spec before any code is touched.

## How it works

1. **Fast triage & token discipline**: Plain factual questions and read-only explanations skip spec overhead entirely. Small single-file reversible edits get a 2–3 line goal and check. Deep reference files (`references/gotchas.md`, `references/examples.md`, `references/workflow.md`) load strictly on demand.
2. **Testable task specs + brownfield invariants**: Every task (`T1`, `T2`) pairs a concrete normal acceptance example (`A1`) with a boundary, missing-input, or conflict case (`E1`), plus explicit **Invariants** listing existing interfaces, formats, and tests that must not break.
3. **Requirements first, technical plan second**: Specs define what must be delivered and how to verify it while preserving user-specified methods. Unrequested architecture choices wait for the separate planning phase.
4. **Dependency-aware Grill Me interviews**: The agent inspects checkable workspace facts first, then asks only decisions whose prerequisites are settled, with brief context, a recommendation, and impact. Revising an earlier choice reopens only downstream branches.
5. **Anti-drift spec sync & executable verification**: If an implementation constraint invalidates the spec mid-flight, the agent stops and updates the numbered spec first instead of shipping silent workarounds. Automated verification commands must actually be run with observed output before marking work done.
6. **Offline handoff & verification ledger**: The bundled zero-dependency Node.js CLI (`scripts/workflow.mjs`, under 20 KB) tracks principles, specs, invariants, decisions, plans, tasks, checks, and evidence under `.grill-spec/`, checks for duplicates, orphans, conflicts, cycles, and stale evidence, and outputs single-page `handoff` packets in English or Traditional Chinese (`--lang en|zh`).

## Frameworks & tools

- Follows the open `SKILL.md` progressive-disclosure standard for Claude Code, Codex, Cursor, and Antigravity.
- Bundles `references/gotchas.md`, `references/examples.md`, `references/workflow.md`, and a standalone `scripts/workflow.mjs` CLI built strictly with Node.js built-ins (`node:fs`, `node:path`, `node:crypto`) — no external packages, no network calls, and no shell execution.

## Why this beats prompting it yourself

Casual prompts like "ask clarifying questions first" tend to bloat context windows, ask premature downstream questions, break existing brownfield code, or quietly ignore earlier constraints when hitting a snag. Grill Spec enforces a compact token budget, explicit invariants, dependency-tracked interviews, anti-drift spec sync, executable verification, and a hard boundary between spec consensus and authorization to push, send, or publish.

## Use cases

- Specifying a change to an existing CLI or API while explicitly locking down backward-compatibility invariants and regression commands.
- Resolving conflicting business rules (for example, offline-only vs. live API fetch, or keep-unchanged vs. rewrite) without the agent silently picking sides.
- Running multi-round requirement interviews where changing an upstream answer cleanly resets only dependent follow-up questions.
- Producing compact single-page handoff packets to carry verified state across long sessions or subagents without context rot.

## Known limitations

- The bundled offline CLI (`scripts/workflow.mjs`) validates structure, traceability, and freshness, not whether free-text observations are factually accurate.
- Without Node.js installed, the core `SKILL.md` spec rebuilding, brownfield invariants, and Grill Me workflows still work normally, while the optional offline ledger and handoff CLI cannot run.
- Grill Spec intentionally pauses at specs, plans, conflicts, or mid-flight spec drift instead of executing external actions automatically; final decisions and release approvals remain yours.
<!-- /AGENSI_FIELD:description -->

<!-- AGENSI_FIELD:technical_details -->
- **Included files**: Compact `SKILL.md` (~86 lines), on-demand `references/gotchas.md`, `references/examples.md`, `references/workflow.md`, and `scripts/workflow.mjs` (under 20 KB, Node.js built-ins only, zero external dependencies).
- **Storage when offline ledger is used**: Writes JSON stage files and Markdown exports strictly inside `.grill-spec/<item-id>/` in the active workspace root. Plain Q&A and lightweight tasks create no files.
- **Permissions**: Core spec, invariant, and interview workflows require no shell execution. Running the optional `scripts/workflow.mjs` CLI requires local Node.js execution and file read/write access inside `.grill-spec/`. No network access or environment variables are read or sent.
<!-- /AGENSI_FIELD:technical_details -->

<!-- AGENSI_FIELD:see_it_in_action -->
**User request:**
Add a `--lang en` flag to `tools/workflow.mjs` for English exports and handoff packets, keep the existing JSON format and tests intact, and make sure the script stays under 20 KB. Pre-plan research: ON.

**Grill Spec response:**
I checked `tools/workflow.mjs` (17,727 bytes) and `test/workflow.test.mjs` (8 passing tests) before planning.

**Brownfield Invariants (`⚪` must not break):**
- Existing `.grill-spec/<item-id>/*.json` format and checksums remain unchanged.
- Default export language stays `zh` when `--lang` is omitted so all 8 existing tests pass untouched.
- Zero external dependencies, zero network calls, and total script size strictly `<= 20,480 bytes`.

**Compact Task Spec (`🔵` editable prefill, no code edited yet):**
- `🔵 T1` Add optional `--lang en|zh` to `export` and a new read-only `handoff` command in `tools/workflow.mjs`.
- `🔵 A1` Running `node tools/workflow.mjs handoff demo --lang en` exits `0` and prints a single-page English Markdown handoff packet with Goal, Invariants, Tasks, Checklist commands, and Status.
- `🔵 E1` Running `node tools/workflow.mjs handoff demo --lang jp` exits `2` with usage help and writes no files.
- **Executable Verification**: `wc -c tools/workflow.mjs` (`<= 20480`) and `node --test test/workflow.test.mjs` (`exit 0`).

**Mid-flight Spec Drift Check (built-in guard):**
If adding English labels pushes the file over 20 KB during implementation, I will pause before finishing, compress the label lookup or propose splitting `handoff.mjs` (`🟠`), and re-run both checks instead of silently exceeding the limit.

No files have been modified yet. Reply to confirm this spec and I will proceed with the plan.
<!-- /AGENSI_FIELD:see_it_in_action -->

<!-- AGENSI_FIELD:compatibility_note -->
Works with any AI agent that supports SKILL.md (Claude Code, Codex, Cursor, Antigravity). Optional offline ledger and handoff CLI requires Node.js 18+ using built-in modules only.
<!-- /AGENSI_FIELD:compatibility_note -->

<!-- AGENSI_FIELD:pricing -->
Free ($0)
<!-- /AGENSI_FIELD:pricing -->

<!-- AGENSI_FIELD:categories -->
Developer Tools, Productivity, Technical Documentation
<!-- /AGENSI_FIELD:categories -->

<!-- AGENSI_FIELD:tags -->
spec, requirements, interview, grill-me, brownfield, invariants, planning, acceptance-criteria, verification, workflow
<!-- /AGENSI_FIELD:tags -->

<!-- AGENSI_FIELD:faq -->
**Q: Does Grill Spec slow down simple questions or burn extra tokens?**
A: No. Plain factual questions and read-only explanations are explicitly excluded via negative triggers, small single-file fixes take 2–3 lines, `SKILL.md` stays under 90 lines, and reference files load strictly on demand.

**Q: Does it require Node.js?**
A: Only if you want to run the optional offline verification ledger and handoff CLI (`scripts/workflow.mjs`). Core spec rebuilding, brownfield invariants, and Grill Me interviews work with pure text instructions in any agent.

**Q: Does confirming a spec mean the agent will automatically push, publish, or modify external systems?**
A: No. Spec consensus and execution or release authorization are strictly separated.
<!-- /AGENSI_FIELD:faq -->
