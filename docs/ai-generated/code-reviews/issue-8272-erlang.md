# Erlang review — issue #8272

Adjudication: verified FP (help-text OS example strings). Sinks print verbatim CLI help examples; no filesystem path join.

## Static gate (mkd-code-review --machine-only)

## Summary

Machine analysis found **3** finding(s) (3 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 2 analyzed
- In-diff: 3 finding(s); preexisting: 0
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No active issues._

### Suppressed Findings (3)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `modules/perc-doctor/src/main/java/com/intsof/percussioncms/doctor/DoctorCli.java:627` -- *Justification*: : adjudicated FP (issue #8272, same as #6924) — help-text Windows install-root example, not an OS path join; Path.resolve would corrupt the documented example. (via in_source_mkd)
- `paths.hardcoded_sep` on `modules/perc-doctor/src/main/java/com/intsof/percussioncms/doctor/DoctorCli.java:638` -- *Justification*: : adjudicated FP (issue #8272, same as #6924) — help-text Windows install-root example, not an OS path join; Path.resolve would corrupt the documented example. (via in_source_mkd)
- `paths.hardcoded_sep` on `modules/perc-doctor/src/test/java/com/intsof/percussioncms/doctor/DoctorCliTest.java:578` -- *Justification*: : adjudicated FP (issue #8272, same as #6924) — assertion pins the intentional Windows help-text example, not an OS path join. (via in_source_mkd)

</details>

## LLM review (agy / gemini-pro-orchestrator-neon)

No actionable regressions.

### Verification
- Inspected `git diff origin/main...HEAD` (`cd99518002`, 2 files, +18 lines):
  - [DoctorCli.java](file://~/.worktrees/intersoft-workspace-percussioncms/night-20261215-c/modules/perc-doctor/src/main/java/com/intsof/percussioncms/doctor/DoctorCli.java#L625-L639): Both `// mkd-code-review[paths.hardcoded_sep]` suppressions sit immediately above the flagged `--help` Windows example string literals, match code reality (verbatim CLI help text, not OS path joins), and cite issue `#8272` and precedent `#6924` per `AGENTS.md`.
  - [DoctorCliTest.java](file://~/.worktrees/intersoft-workspace-percussioncms/night-20261215-c/modules/perc-doctor/src/test/java/com/intsof/percussioncms/doctor/DoctorCliTest.java#L564-L579): `helpShowsBothUnixAndWindowsInstallRootExamples` exercises `DoctorCli.run(["--help"])` and verifies both `/opt/Percussion` and `C:\Percussion` examples are printed; `DoctorCliTest` passes (`../../mvnw test -Dtest=DoctorCliTest -q`).

### Findings
- `[NON-BLOCKING]` [DoctorCliTest.java:576-577](file://~/.worktrees/intersoft-workspace-percussioncms/night-20261215-c/modules/perc-doctor/src/test/java/com/intsof/percussioncms/doctor/DoctorCliTest.java#L576-L577): In `HEAD`, the assertion `out.contains("C:\\Percussion")` only has a plain comment rather than a `// mkd-code-review[paths.hardcoded_sep]` marker (there is an unstaged working-tree edit adding it that is not yet committed to `HEAD`).
- `[NON-BLOCKING]` [DoctorCli.java:617](file://~/.worktrees/intersoft-workspace-percussioncms/night-20261215-c/modules/perc-doctor/src/main/java/com/intsof/percussioncms/doctor/DoctorCli.java#L617) (and lines 619, 622, 630, 633, 641): Preexisting sibling `C:\Percussion` help-text examples in `printHelp` are unannotated (out of scope for the two flagged sinks in `#8272`).
