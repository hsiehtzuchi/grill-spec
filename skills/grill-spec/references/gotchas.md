# Grill Spec Gotchas & Real-World Failure Patterns

Load this file only when handling tricky edge cases, conflicts, multilingual inputs, or brownfield refactors. These rules capture real regressions observed across benchmark cases and multi-turn coding sessions.

## 1. Multilingual / Translation Tasks Dropping Domain Criteria
- **Trap**: Treating a non-English input inside an "English deliverable" task as a constraint violation, or forgetting concrete boundary criteria (such as delay thresholds or UTC timezone handling) while focusing on language rules.
- **Fix**: Check whether the user wants the *deliverable* in a target language rather than rejecting multilingual source inputs; still write concrete `A`/`E` examples for every domain threshold and missing-value rule.

## 2. Asking Questions Without Concrete Boundary Examples
- **Trap**: Listing only an `🟠` clarification question (e.g., "which file first?") and leaving tasks with vague acceptance criteria instead of concrete boundary counts (e.g., 9 items pass, 10 items excluded).
- **Fix**: Keep the `🟠` decision for the genuinely ambiguous choice, and still provide concrete `🔵` numeric/boundary examples for all non-conflicting requirements.

## 3. Detecting a Precedence Loop Without Asking Which Constraint to Relax
- **Trap**: Noticing that A must precede B, B must precede C, and C must precede A, yet failing to ask the user which rule can be relaxed (or silently dropping one constraint).
- **Fix**: State the full cycle explicitly, confirm that keeping all constraints has no valid solution, and ask `🟠` which ordering rule may be adjusted.

## 4. Brownfield Over-Refactoring (Breaking Unrelated Contracts)
- **Trap**: While fixing one bug or adding one field in an existing codebase, silently renaming exports, changing default output language, or altering existing file schemas.
- **Fix**: Always write explicit **Invariants** before planning ("keep existing CLI exit codes, JSON format, and default locale unchanged") and run existing regression tests before reporting completion.

## 5. Silent Spec Drift During Implementation
- **Trap**: Discovering mid-implementation that an API limit or library constraint blocks the agreed spec, then quietly shipping a workaround without updating the spec.
- **Fix**: Pause, update the affected numbered item (`T`/`A`/`E`), mark dependent evidence `stale`, and confirm any behavior trade-off with the user before proceeding.

## 6. Treating Spec Consensus or Prefills as Execution Authorization
- **Trap**: Assuming that because the user agreed on `T1`–`T3` or sent a prefilled draft (`🔵`), you are now authorized to push to GitHub, publish to a marketplace, send an email, or spend credits.
- **Fix**: Separate spec consensus from external-action authorization. Wait for explicit approval for every external or irreversible action.

## 7. Bloat & Slow Rebuilds
- **Trap**: Expanding a two-sentence request into a 2,000-token essay or reading every reference file on a routine edit.
- **Fix**: Keep specs concise (one line per numbered item), skip full specs for plain Q&A or small single-file reversible fixes, and use `workflow.mjs handoff` when carrying state across long sessions to prevent context rot.
