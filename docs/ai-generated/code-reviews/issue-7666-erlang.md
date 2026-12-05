# Pre-push local code review — issue #7666 (epic #7663 slice-1)

## Static gate (mkd-code-review --machine-only)

## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 6 analyzed
- In-diff: 0 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: .github/workflows/h2-qa-playwright.yml:214 (preexisting)
- Rule: `secrets.heuristic`
- Tool: `secrets.heuristic`
- Description: Possible secret or credential material (line 214)
- Suggestion: Remove secrets from source; use env, vault, or mkd-secrets.
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

Adjudication: preexisting, out-of-diff (line 214 reads `ADMIN_PASSWORD` from
the QA harness environment; this slice touches lines 165-169 only). Not a
leak, not in scope — recorded, not suppressed (no out-of-diff edits).

## Codex review

The compiler baseline moves to Java 25 without updating runtime selection or operator prerequisites. Existing installations can still select Java 21 and then fail to load the rebuilt application.

Full review comments:

- [P1] Raise runtime Java validation alongside the compiler baseline — pom.xml:194-195
  With `release=${java.version}` now producing Java 25 bytecode, existing installations using Java 21–24 cannot load the rebuilt CMS classes. However, both `modules/perc-jetty/src/main/jetty/resolve-java-home.sh` and its `.bat` counterpart still accept Java 21+, including an existing `java.properties` selection. Update runtime discovery and its tests alongside this change so startup rejects incompatible runtimes instead of proceeding into `UnsupportedClassVersionError`.

- [P2] Update installation and upgrade prerequisites to Java 25 — product-docs/8.2/developer/build-source.md:18-18
  Operators following `product-docs/8.2/getting-started/install.md` or `upgrade.md` are still instructed to install JDK 21, which cannot run the Java 25 bytecode introduced here. Updating only the developer build page leaves the installation and upgrade procedures incorrect. Update those operator-facing prerequisites and migration steps in the same change, as required by [AGENTS.md:252–253](../../../AGENTS.md#L252-L253).

Disposition (implementer): both findings are valid epic-level concerns and
are tracked in the backlog child #7667 ([7663/slice-2]: installer/preinstall
+ perc-doctor enforcement, Docker images, remaining product-docs pages),
filed before this PR. They are outside the slice-1 boundary ordered for this
seat (toolchain properties + enforcer + CI pins + build-source.md note).
Merging slice-1 introduces no new in-repo failure mode: all touched modules
build green on JDK 25+ (see PR build evidence), CI pins move to JDK 25, and
no shipped-installation behavior changes until slice-2 lands. Host Erlang
phase may re-judge.
