/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 *
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

# Pre-push local code review — issue #8134

Branch: `fix/issue-8134-explorer-tmx-parity` vs `origin/main`.
Diff: 1 file, +33 lines (`modules/perc-i18n/.../CmsUi.tmx` — 11 new `<tu>` entries,
`en-us` + `lou` each, peer pattern from #8071/#8080).

## Static gate (mkd-code-review --machine-only)

- Command: `mkd-code-review analyze --pack percussion --format markdown
  --gate advisory --git-base "origin/main" --machine-only`
- Gate verdict: **May commit/push: yes**.
- In-diff findings on the changed file: **0** (no report row references
  `CmsUi.tmx`; all 2460 rows are preexisting findings elsewhere).
- No BLOCKs in diff. Preexisting rows do not block per night-gates C1–C5.

## LLM review (agy / gemini-pro-orchestrator-neon)

**no actionable regressions**

Reviewed `git diff origin/main...HEAD` (CmsUi.tmx, 1 file, +33 lines)
against root and modules/perc-i18n/AGENTS.md:

- **Key & placeholder parity**: All 11 added `<tu>` entries match
  messages.ts (`DROP_STATUS_REGION` through `DROP_UPLOAD_FAILURES`)
  verbatim in `tuid` and `en-us` `<seg>`, include non-blank `lou` draft
  `<seg>` values matching the `#8071`/`#8080` peer pattern, and preserve
  `{path}`, `{count}`, and `{details}` placeholders.
- **XML & catalog integrity**: `xmllint --noout
  modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx` passed cleanly.
- **Verification**: perc-i18n suite passed
  (`Tests run: 104, Failures: 0, Errors: 0`), including
  PSExplorerMessagesTmxParityTest and PSTmxCatalogIntegrityTest.

(Sanitized via `scripts/sanitize-erlang-review.py`; raw CLI stdout redacts
home-directory paths and is not committed.)
