# Grill Spec Examples (English & Traditional Chinese)

Load this file only when you want a reference layout for tricky scenarios. Never copy sample values into real user tasks.

## Example 1: Vague Request (Missing Essentials)
**User**: `Help me improve the workflow.`

**Good Grill Spec output**:
- `🟠 Q1` Which workflow is in scope (for example, PR review, CI release, or customer onboarding), and what measurable outcome counts as improved?
- `🔵 T1` Clarify target workflow scope and success metric before drafting a plan (purpose, inputs, and outputs remain `TBD` until answered).
- `🔵 A1` Given a named workflow and target metric, the revised spec pairs each deliverable with concrete pass/fail checks.
- `🔵 E1` If no target workflow is specified, stop and ask without guessing or editing files.

## Example 2: Conflicting Constraints (Keep Both Visible, Never Pick Silently)
**User**: `Keep the existing welcome email template unchanged, and rewrite the welcome email to be half as long.`

**Good Grill Spec output**:
- **Conflict (`🟠`)**: "Keep template unchanged" and "rewrite to half length" cannot coexist.
- `🟠 D1` Which constraint applies?
  1. Keep the existing template unchanged and adjust only surrounding steps (Recommended if already approved).
  2. Replace it with a shorter version and archive the old template.
- No files modified until `D1` is settled.

## Example 3: Brownfield Modification With Invariants & Executable Checks
**User**: `Add --lang en support to tools/workflow.mjs without breaking existing tests.`

**Good Grill Spec output**:
- **Invariants (`⚪`)**: Existing CLI flags, `.grill-spec/` JSON schema, default `zh` output, and all existing `test/workflow.test.mjs` cases remain unchanged; script stays under 20 KB with zero external dependencies.
- `🔵 T1` Add optional `--lang en|zh` to `export` and `handoff` commands in `tools/workflow.mjs`.
- `🔵 A1` Running `node tools/workflow.mjs export demo --lang en` exits `0` and outputs English Markdown headings; omitting `--lang` preserves Chinese headings.
- `🔵 E1` Running `node tools/workflow.mjs export demo --lang jp` exits `2` with usage help and writes no files.
- **Executable Verification**: `node --test test/workflow.test.mjs` must exit `0` with observed pass count reported.

## Example 4: 繁體中文 — 實作中遇到規格漂移（Bidirectional Spec Sync）
**情境**：規格要求把所有新功能都放進單一腳本且 ≤ 20 KB，實作時發現檔案膨脹到 21.8 KB。

**正確處理**：
1. **先停下來，不偷偷超出 20 KB 上限**。
2. 回頭更新受影響編號（例如說明精簡字典壓回 ≤ 20 KB，或提案拆出獨立 `handoff.mjs` 並問 `🟠`）。
3. 確認方案、重跑驗證並貼出實際位元組數與測試結果後才報完成。
