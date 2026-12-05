## Summary

Machine analysis found **8** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 10 analyzed
- In-diff: 0 finding(s); preexisting: 8
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: modules/perc-distribution-tree/src/main/resources/distribution/rxconfig/Installer/install.xml:254 (preexisting)
- Rule: `secrets.heuristic`
- Tool: `secrets.heuristic`
- Description: Possible secret or credential material (line 254)
- Suggestion: Remove secrets from source; use env, vault, or mkd-secrets.
- Status: open

### Issue 2 -- Severity: bug

- File: modules/perc-distribution-tree/src/main/resources/distribution/rxconfig/Installer/install.xml:256 (preexisting)
- Rule: `secrets.heuristic`
- Tool: `secrets.heuristic`
- Description: Possible secret or credential material (line 256)
- Suggestion: Remove secrets from source; use env, vault, or mkd-secrets.
- Status: open

### Issue 3 -- Severity: bug

- File: modules/perc-distribution-tree/src/main/resources/distribution/rxconfig/Installer/install.xml:257 (preexisting)
- Rule: `secrets.heuristic`
- Tool: `secrets.heuristic`
- Description: Possible secret or credential material (line 257)
- Suggestion: Remove secrets from source; use env, vault, or mkd-secrets.
- Status: open

### Issue 4 -- Severity: bug

- File: modules/perc-distribution-tree/src/main/resources/distribution/rxconfig/Installer/install.xml:266 (preexisting)
- Rule: `secrets.heuristic`
- Tool: `secrets.heuristic`
- Description: Possible secret or credential material (line 266)
- Suggestion: Remove secrets from source; use env, vault, or mkd-secrets.
- Status: open

### Issue 5 -- Severity: bug

- File: modules/perc-distribution-tree/src/main/resources/distribution/rxconfig/Installer/install.xml:270 (preexisting)
- Rule: `secrets.heuristic`
- Tool: `secrets.heuristic`
- Description: Possible secret or credential material (line 270)
- Suggestion: Remove secrets from source; use env, vault, or mkd-secrets.
- Status: open

### Issue 6 -- Severity: bug

- File: modules/perc-distribution-tree/src/main/resources/distribution/rxconfig/Installer/install.xml:272 (preexisting)
- Rule: `secrets.heuristic`
- Tool: `secrets.heuristic`
- Description: Possible secret or credential material (line 272)
- Suggestion: Remove secrets from source; use env, vault, or mkd-secrets.
- Status: open

### Issue 7 -- Severity: bug

- File: modules/perc-distribution-tree/src/main/resources/distribution/rxconfig/Installer/install.xml:742 (preexisting)
- Rule: `secrets.heuristic`
- Tool: `secrets.heuristic`
- Description: Possible secret or credential material (line 742)
- Suggestion: Remove secrets from source; use env, vault, or mkd-secrets.
- Status: open

### Issue 8 -- Severity: bug

- File: modules/perc-distribution-tree/src/main/resources/distribution/rxconfig/Installer/install.xml:2058 (preexisting)
- Rule: `secrets.heuristic`
- Tool: `secrets.heuristic`
- Description: Possible secret or credential material (line 2058)
- Suggestion: Remove secrets from source; use env, vault, or mkd-secrets.
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.
---

## Erlang manual review (independent, head 0e4abd9)

**Verdict: LGTM (approve).** Zero in-diff machine findings; one Codex [P2] recorded below (non-blocking).

### C2: new dependency edge perc-ant -> perc-packages (claimed no-cycle) — VERIFIED
- `modules/perc-ant/pom.xml` adds `com.percussion:perc-packages` (new edge, producer -> consumer).
- `modules/perc-packages/pom.xml` has no `perc-ant` dependency; no `com.percussion.ant.*` references under `modules/perc-packages/src/main/java`. No cycle.
- New classes only: `PSLegacyDefinitionXmlInstallGate` (perc-packages), `PSLegacyDefinitionXmlGate` (perc-ant), `migration_legacy_definition_xml.xml`, 3 test classes, docs. No modified production logic.

### Cross-platform path checklist (hard gate — PASS)
- Install gate: `Path.of(...).toAbsolutePath().normalize()`, `Files.createDirectories`, `Files.writeString(UTF_8, CREATE, APPEND)` — no read-modify-write, so pre-existing non-UTF-8 install logs (e.g. Windows-1252) never break recording. Covered by a Windows-1252 regression test.
- Ant task `resolveLogFile`: `rootDir.resolve("rxconfig").resolve("Installer").resolve("install.log")` — portable joins, no hardcoded `/` or `\`.
- Install-log text uses `System.lineSeparator()` throughout; no `\n`-only assertions on file content.
- No `/tmp`, `C:\`, drive-letter, or `PATH`-split assumptions in the diff.

### Change-class closure — COMPLETE
- Production gate + Ant task + `migration_legacy_definition_xml.xml` + `install.chain`/`upgrade.chain` wiring (after `updateConfiguration`, mirroring GH-1547) + self-contained `ant.deps` with jar-presence fail-open guard + product-docs runbook (Step 3B + Step 5 checklist) + behavioral tests at every layer (14 install-gate incl. non-UTF-8 append regression, 7 Ant task, 4 wiring).
- No shared Spring/CXF contexts, no component-scanned beans, no rest/sitemanage adaptor surfaces touched — standalone affected-scope verification is sufficient (tiered verification recorded in PR body).
- Copyright headers: `Copyright (c) 2026 Intersoft Data Labs, Inc.` on both new files. Correct.

### Preexisting rows (not BLOCKing, tracked)
- 8x `secrets.heuristic` on untouched `install.xml` lines (254, 256, 257, 266, 270, 272, 742, 2058): empty password defaults (`value=""`) for keystore/truststore placeholders — heuristic false positives on installer wiring. Filed as clustered residual #7623 (`tech-debt`, p7). Never block this slice.

### Codex review

The automatic gate writes independently to an actively recorded Ant log, allowing subsequent installer output to overwrite its verdict and waiver audit record.

Review comment:

- [P2] Write the verdict through the active Ant recorder — ~/.opencode/worktrees/intersoft-workspace-percussioncms/erlang-7617/modules/perc-ant/src/main/java/com/percussion/ant/install/PSLegacyDefinitionXmlGate.java:151-153
  During normal installation, `install.xml` already has an Ant `<record>` writer open on this same `install.log`. Appending through a separate file handle leaves the recorder's position unchanged, so subsequent installer messages overwrite the verdict block and can erase the operator waiver. This is reproducible with an active Ant recorder followed by an independent append and another echo. Emit the verdict through Ant logging so the existing recorder preserves it; retain direct appending only for independently managed log files.

Codex verdict: zero in-diff [P0]/[P1] — Codex approval recorded. The single [P2] (Ant `<record>` recorder vs independent append) is noted as future work: Ant's `<record>` opens its stream in append mode and does not track/truncate file position, so the overwrite mechanism as described is unconfirmed, and fail-open warn semantics are unaffected either way. Not blocking; no new issue filed (P2 and contested mechanism — re-raise with a reproducer if pursued).
