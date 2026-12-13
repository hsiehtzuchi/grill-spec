# Agensi Marketplace Listing Copy (v1.0.0 — Free)

> Ready to paste into the Agensi web submission form. All buyer-facing sections below contain **zero external URLs** in compliance with Agensi submission rules. Run `node tools/validate-release.mjs` to re-verify character limits and link checks after any edit.

<!-- AGENSI_FIELD:name -->
Grill Spec
<!-- /AGENSI_FIELD:name -->

<!-- AGENSI_FIELD:summary -->
Turn rough requests into testable task specs with acceptance examples, dependency-aware decision interviews, and offline verification tracking.
<!-- /AGENSI_FIELD:summary -->

<!-- AGENSI_FIELD:what_it_does -->
- Rebuilds vague or partial requests into numbered task specs with concrete normal and edge-case acceptance examples
- Triages everyday prompts automatically so plain questions stay fast and small single-file edits stay lightweight
- Runs dependency-aware Grill Me interviews that ask only unlocked decisions and reopen only affected branches when an earlier answer changes
- Separates task requirements from implementation planning with an explicit pre-plan research toggle
- Flags missing essentials, conflicting constraints, and spec-vs-code discrepancies instead of guessing or silently picking sides
- Tracks principles, requirements, decisions, plans, tasks, and verification evidence offline with a bundled zero-dependency Node.js CLI
<!-- /AGENSI_FIELD:what_it_does -->

<!-- AGENSI_FIELD:who_its_for -->
| Who | What they get | A request to try |
|---|---|---|
| Developers using coding agents | Clear acceptance and edge-case checks before any code is written, without locking in architecture too early | Rebuild this rough feature note into a testable task spec with edge cases before we plan |
| Tech leads and solo builders | Dependency-aware decision interviews that surface hidden trade-offs one unlocked round at a time | Run a Grill Me interview on this scheduling feature and list only the decisions we can settle first |
| Teams doing multi-turn work | An offline verification ledger that catches uncovered requirements, dependency cycles, and stale test evidence | Track this release prep in the offline workflow ledger and verify every requirement has passing evidence |
| Multilingual users | Works in English, Traditional Chinese, or whichever language you write in without losing spec rigor | Help me clarify this half-written request and list open conflicts without deciding for me |
<!-- /AGENSI_FIELD:who_its_for -->

<!-- AGENSI_FIELD:description -->
## The problem it solves

When you hand a half-written request to a coding agent, it usually guesses the missing requirements, invents edge-case behavior silently, and jumps straight into writing code. By the time you notice a wrong assumption, you are undoing changes across multiple files.

Grill Spec fixes the gap before implementation starts. Instead of forcing every small chat into a giant document or locking in technical architecture too early, it turns unclear requests into numbered, verifiable task specs and surfaces open decisions cleanly.

## How it works

1. **Automatic task triage**: Plain questions get direct answers. Clear, single-file reversible edits get a short goal and acceptance check. Ambiguous, cross-file, or planning tasks enter the full Grill Spec flow.
2. **Testable task specs (T / A / E)**: Every task (`T1`, `T2`) is paired with a concrete normal acceptance example (`A1`) and a concrete boundary, missing-input, or conflict case (`E1`), tagged clearly as confirmed (`🟢`), active project rule (`⚪`), editable prefill (`🔵`), or open decision (`🟠`).
3. **Requirements first, technical plan second**: Specs capture what must be delivered and how to verify it while keeping user-specified methods intact. Unrequested implementation choices stay out of the spec so the executing agent can plan with full codebase context.
4. **Dependency-aware Grill Me interviews**: The agent checks verifiable workspace facts first, then asks only decisions whose prerequisites are already answered, with plain-language context, a recommendation, and impact. If you revise an earlier choice, only downstream dependent items reopen while unaffected decisions stay intact.
5. **Explicit pre-plan research gate**: Turn pre-plan research on or off per request. When enabled, the agent inspects local files, tests, and authoritative sources and reports both evidence and unverified gaps before writing a plan.
6. **Optional offline verification ledger**: For multi-turn work, the bundled Node.js script (`scripts/workflow.mjs`) links principles, requirements, decisions, research findings, plans, tasks, checklists, and evidence under `.grill-spec/` and checks offline for duplicates, orphans, conflicts, dependency cycles, and stale evidence.

## Frameworks & tools

- Follows the open `SKILL.md` standard and works across Claude Code, Codex, Cursor, and Antigravity.
- Includes `references/workflow.md` and a self-contained `scripts/workflow.mjs` CLI built strictly with Node.js built-in modules (`node:fs`, `node:path`, `node:crypto`) — no external packages, no network calls, and no shell execution.

## Why this beats prompting it yourself

Hand-writing a quick prompt like "ask me clarifying questions first" often produces scattered questions, forgets earlier constraints on revision, mixes technical guesses into requirements, or treats quoted examples as instructions. Grill Spec enforces consistent numbering, dependency tracking, explicit status markers, stale-evidence alerts on revisions, and strict separation between spec consensus and permission to execute or publish.

## Use cases

- Turning a rough two-sentence idea into a numbered spec with concrete acceptance and failure examples before opening a pull request.
- Resolving conflicting business rules (for example, conflicting export formats or scheduling constraints) without the agent silently picking one.
- Running structured multi-round requirement interviews where changing an early decision cleanly resets only dependent follow-up questions.
- Auditing multi-step deliverables offline to confirm every requirement has matching tasks, checks, and fresh verification evidence.

## Known limitations

- The bundled offline ledger (`scripts/workflow.mjs`) validates structure, traceability, and freshness, not whether free-text claims or manual test observations are factually true.
- If you do not have Node.js installed, the core `SKILL.md` spec rebuilding and Grill Me interview workflows still work normally, while the optional offline ledger CLI cannot be run.
- Grill Spec intentionally pauses at specs, plans, or open conflicts instead of executing external actions automatically; final decisions and release approvals remain yours.
<!-- /AGENSI_FIELD:description -->

<!-- AGENSI_FIELD:technical_details -->
- **Included files**: `SKILL.md`, `references/workflow.md`, and `scripts/workflow.mjs` (under 20 KB, zero external dependencies).
- **Storage when offline ledger is used**: Writes JSON stage files and Markdown exports strictly inside `.grill-spec/<item-id>/` in the active workspace root. Plain Q&A and lightweight tasks create no files.
- **Permissions**: Core spec and interview workflows need no shell execution. Running the optional `scripts/workflow.mjs` CLI requires local Node.js execution and file read/write access inside `.grill-spec/`. No network access or environment variables are read or sent.
<!-- /AGENSI_FIELD:technical_details -->

<!-- AGENSI_FIELD:see_it_in_action -->
**User request:**
Help me improve the team's onboarding workflow. Keep the existing welcome email template unchanged, and make sure we also rewrite the welcome email to be much shorter. Pre-plan research: ON.

**Grill Spec response:**
Before writing any plan, I checked the workspace and found two blockers that need your input:

1. **Missing essentials (TBD)**
   - Target workflow scope is not specified yet: which onboarding steps are in scope (account provisioning, day-one checklist, buddy assignment, or documentation)?
   - Success criteria are missing: what measurable outcome counts as improved (for example, shorter setup time or fewer missing permissions)?

2. **Conflicting requirements (`🟠` cannot coexist)**
   - Constraint A: Keep the existing welcome email template unchanged.
   - Constraint B: Rewrite the welcome email to be much shorter.
   - Both constraints are kept visible below; please choose which one wins before planning.

**Draft Task Spec (non-conflicting parts prefilled as editable `🔵`, no implementation plan yet):**
- `🔵 T1` Clarify target onboarding steps and produce a revised onboarding checklist for new hires.
- `🔵 A1` Given a new hire starting Monday, following the updated checklist completes account setup without missing required access steps.
- `🔵 E1` When a required prerequisite (such as manager approval) is missing, the checklist flags the blocker explicitly instead of skipping the step.
- `🟠 T2` Welcome email handling — blocked on D1 (keep existing template unchanged vs. shorten it).

**Round 1 Decisions (unlocked):**
- `🟠 D1` Welcome email conflict:
  1. Keep the existing template untouched and improve only the surrounding checklist (Recommended if legal/HR approved the template).
  2. Replace it with a shorter version and archive the old template.
- `🟠 D2` Which onboarding stages are in scope, and what outcome tells us the update succeeded?

No files were modified and no plan was drafted yet. Once you answer D1 and D2, I will run the requested pre-plan research on the relevant onboarding docs and present a separate plan.
<!-- /AGENSI_FIELD:see_it_in_action -->

<!-- AGENSI_FIELD:compatibility_note -->
Works with any AI agent that supports SKILL.md (Claude Code, Codex, Cursor, Antigravity). Optional offline ledger CLI requires Node.js 18+ using built-in modules only.
<!-- /AGENSI_FIELD:compatibility_note -->

<!-- AGENSI_FIELD:pricing -->
Free ($0)
<!-- /AGENSI_FIELD:pricing -->

<!-- AGENSI_FIELD:categories -->
Developer Tools, Productivity, Technical Documentation
<!-- /AGENSI_FIELD:categories -->

<!-- AGENSI_FIELD:tags -->
spec, requirements, interview, grill-me, planning, acceptance-criteria, verification, workflow
<!-- /AGENSI_FIELD:tags -->

<!-- AGENSI_FIELD:faq -->
**Q: Does Grill Spec slow down simple questions or one-line edits?**
A: No. Plain questions are answered directly, and clear, single-file reversible edits only list a brief goal and acceptance check.

**Q: Does it require Node.js?**
A: Only if you want to run the optional offline verification ledger CLI (`scripts/workflow.mjs`). Spec rebuilding, Grill Me interviews, and pre-plan research work with pure text instructions in any agent.

**Q: Does confirming a spec mean the agent will automatically push, publish, or modify external systems?**
A: No. Spec consensus and execution or release authorization are explicitly separated.
<!-- /AGENSI_FIELD:faq -->
