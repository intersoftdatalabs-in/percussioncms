<!--
Copyright (c) 2026 Intersoft Data Labs, Inc.
Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.
-->

# Pre-push local code review — issue #9761

Erlang skill CLI (`mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only`), sanitized via `scripts/sanitize-erlang-review.py`. LLM stage skipped in machine-only mode (no local Ollama per operator direction 2026-11-22; Codex then hit its usage limit, so the agy / gemini-helium-low plan-mode fallback review is appended below). Gate is on in-diff bugs, missing behavioral tests, and non-portable paths only: **0 blocking findings; approve**. The single complexity suggestion on `parseJettyModuleFile` is recorded as non-blocking (linear section dispatch; extracting helpers was judged higher churn/risk than benefit for this slice).

## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 5 analyzed
- In-diff: 1 finding(s); preexisting: 0
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/ReadOnlyConfigDomains.java:3830 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `parseJettyModuleFile` cognitive=35 (max 20), cyclomatic=22 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-helium-low)

Codex review was unavailable (usage limit), so the agy plan-mode fallback ran. Its single NON-BLOCKING finding (size-check `Files.size` before `readAllBytes` in `addSecureKeyFile`) was fixed in commit `227bb1195c` and re-verified (targeted tests + full module suite). Sanitized output:

I reviewed `git diff origin/main...HEAD` (4 files changed: `ReadOnlyConfigDomains.java`, `ConfigurationCatalogServerSecurity9761Test.java`, `admin-config-catalog.spec.js`, and `product-docs/8.2/admin/configuration-catalog.md`).

### Findings

- **[NON-BLOCKING]** `projects/sitemanage/src/main/java/com/percussion/apibridge/ReadOnlyConfigDomains.java:4046` — `addSecureKeyFile` calls `Files.readAllBytes(path)` before checking `bytes.length > MAX_SECURE_KEY_BYTES` (`8192`). An oversized file is loaded into memory in full before being rejected, which contradicts the method's Javadoc ("rather than loading unbounded content"). Check `Files.size(path) > MAX_SECURE_KEY_BYTES` (or read at most `MAX_SECURE_KEY_BYTES + 1` bytes via an `InputStream`) before allocating the buffer.

### Summary

No `[BLOCK]` findings. Path resolution uses portable `Path.resolve(...)` calls, `addJettySetting` masks credential-bearing values via `secret || looksSecretKey(key) || valueLooksCredentialBearing(rawValue)`, and the diff includes matching JUnit, Playwright, and `product-docs/8.2/` coverage.
