# Erlang independent review — PR #7686 (erlang 0.1.1)
Reviewer is independent of the Work implementer; no fixes implemented in this turn.
No Ollama; no provider keys; machine-only static gate + Codex LLM review (§4a).

## Summary

Machine analysis found **14** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 44 analyzed
- In-diff: 0 finding(s); preexisting: 14
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: deliverytiersuite/delivery-tier-suite/delivery-tier-distribution/src/main/java/com/percussion/preinstall/java/JavaCandidateDiscovery.java:180 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 180)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 2 -- Severity: bug

- File: deliverytiersuite/delivery-tier-suite/delivery-tier-distribution/src/main/java/com/percussion/preinstall/java/JavaCandidateDiscovery.java:182 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 182)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 3 -- Severity: bug

- File: deliverytiersuite/delivery-tier-suite/delivery-tier-distribution/src/main/java/com/percussion/preinstall/java/JavaCandidateDiscovery.java:183 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 183)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 4 -- Severity: bug

- File: deliverytiersuite/delivery-tier-suite/delivery-tier-distribution/src/main/java/com/percussion/preinstall/java/JavaCandidateDiscovery.java:251 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 251)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 5 -- Severity: bug

- File: deliverytiersuite/delivery-tier-suite/delivery-tier-distribution/src/main/java/com/percussion/preinstall/java/JavaHomeResolver.java:366 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 366)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 6 -- Severity: bug

- File: modules/perc-distribution-tree/src/main/java/com/percussion/preinstall/java/JavaCandidateDiscovery.java:179 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 179)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 7 -- Severity: bug

- File: modules/perc-distribution-tree/src/main/java/com/percussion/preinstall/java/JavaCandidateDiscovery.java:181 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 181)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 8 -- Severity: bug

- File: modules/perc-distribution-tree/src/main/java/com/percussion/preinstall/java/JavaCandidateDiscovery.java:182 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 182)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 9 -- Severity: bug

- File: modules/perc-distribution-tree/src/main/java/com/percussion/preinstall/java/JavaCandidateDiscovery.java:248 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 248)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 10 -- Severity: bug

- File: modules/perc-distribution-tree/src/main/java/com/percussion/preinstall/java/JavaHomeResolver.java:366 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 366)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 11 -- Severity: bug

- File: modules/perc-jetty/src/main/jetty/StartJetty.sh:77 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 77)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 12 -- Severity: bug

- File: modules/perc-jetty/src/main/jetty/service/install-jetty-service.sh:212 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 212)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 13 -- Severity: bug

- File: modules/perc-jetty/src/main/jetty/service/install-jetty-service.sh:213 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 213)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 14 -- Severity: bug

- File: modules/perc-jetty/src/main/jetty/service/install-jetty-service.sh:215 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 215)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Codex review

```
The changes consistently raise Java runtime validation to 25 across CMS and DTS, matching the existing Maven baseline. Tests and product documentation reflect the new minimum; no actionable regressions were identified. Tests were not executed.
```

Codex verdict: zero in-diff `[P0]`/`[P1]` findings (recorded Codex approval per §4a).

### Erlang adjudication (independent, this run)
- In-diff bugs: 0. Mechanical 21→25 minimum-Java bump applied consistently across both preinstall copies (CMS `perc-distribution-tree` + DTS `delivery-tier-distribution`), `perc-doctor` constant + scripts, `perc-jetty` resolvers (`.sh` + `.bat` lockstep), tests, fixtures, READMEs, product-docs.
- Rename check: `isValidJava21Home` → `isValidJavaHome` — no stale callers remain on the head (`git grep` clean; only intentional `"major 21 must fail minimum major 25"` negative-test strings).
- Fixture check: `fake-java-home` shell fixture re-based (`-21` now rejected, `-25` minimum, `-26` accepted, default `25`) with comments updated — matches the new `REQUIRED_MAJOR = 25`.
- Cross-platform: every `.sh` change has a matching `.bat` change and vice versa (verified in diff file list). No new hardcoded-separator filesystem joins introduced by this slice.
- Preexisting rows (14, all `paths.hardcoded_sep`): adjudicated **false positives**, not filed as residuals —
  - `JavaCandidateDiscovery` `Path.of("C:/…")` / `Path.of("/usr/lib/jvm")` / `Path.of("/Library/…")` rows sit inside explicit `os.contains("win"/"mac")` branches (both sides covered) → institutional-memory OS-branch exemption;
  - `JavaHomeResolver:366` rows are `release`-file `key=value` string parsing, not path construction;
  - `StartJetty.sh:77` (`/etc/default/*`, `/var/run/…`) and `install-jetty-service.sh:212/213/215` (`/var/run/rxjetty/…`, `mkdir/chown/chmod`) are Linux-service FHS paths in Linux-only service scripts whose Windows counterparts (`.bat`) ship lockstep in the same directories.
- Out-of-scope note (not blocking, not filed): `specs/991-system-java-home/*.md` still narrate "major 21" — historical design docs, untouched by convention (specs are not product-docs and were not part of the seated slice).
- Checks: `Analyze (java-kotlin)` SUCCESS, product-docs smoke SUCCESS, signed-commits green, CodeQL gate green.
- Verdict: **LGTM — approve + squash-merge eligible** (Erlang LGTM + Codex zero in-diff P0/P1 + green checks).
