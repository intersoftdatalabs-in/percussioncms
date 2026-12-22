# PRISM Instantiation Annex (template)

Project-specific answers for the [PRISM Method](PRISM-METHOD.md) and [Workflow](PRISM-WORKFLOW.md). Copy this file into a repo, fill every row, and keep METHOD and Workflow unchanged. New repos start at [PRISM-WIZARD.md](PRISM-WIZARD.md).

Use explicit `N/A` (with reason) or `none` when a row does not apply. Blank or unresolvable rows make dependent Workflow steps stop and report. Do not `N/A` Universal Code, Phase 7 cadence, or Phase 7 mapping.

This repository's filled annex is [PRISM-ANNEX-percussioncms.md](PRISM-ANNEX-percussioncms.md).

| PRISM element | Fill with |
|---|---|
| Constitution embed | Vendored, sealed Universal Code path (required) |
| Root contract | Primary repository contract (defines area/local overrides) |
| Phase 7 cadence | Who/what runs Workflow steps 23–36, how often, and where that is written (required; a human is valid) |
| Rule-file classes (human gate) | Paths that need human approval |
| Supported platforms | OS, runtimes, and engines portability must cover |
| Workspace mechanism | Isolation, override seeding, cleanup, shared resources not to mutate |
| Forge, change request, tracker | Where changes open, items track, and trusted authors resolve |
| Claim mechanism | How items are claimed, verified, expired, and released; queue-time vs seat-start |
| Push / history-rewrite policy | Base-branch protection; whether force-push needs a lease/lock |
| Forge wait policy | Whether seats poll remote CI/checks |
| Follow-up order | How in-flight threads and conflicts are drained |
| Triage debt | How debt competes with product work |
| Live-proof teardown | How harnesses/environments are torn down |
| Cycle-verify human routing | Human-QA phase after verify, or none |
| Proof ladder — one item | Static checks, tests, tiering/exclusions, isolated caches (Phases 0–6) |
| Proof ladder — integration tip | Serialized full-suite proof once per Phase 7 (step 35) |
| Live / UI proof | Runtime/UI harness and tiers (or `N/A`) |
| Interactive-only fallback | What happens when no scripted proof exists |
| Reviewer | Role, tool, binary/designer text form, sanitizer, report path |
| Pattern memory | Single canonical home |
| Suppression ledger | Ledger and analyzer config |
| Docs tree | Customer-facing docs and smoke (or `N/A`) |
| License rule | Header rule for new files |
| Close action | Close syntax and evidence |
| Phase 7 mapping | "Workflow Phase 7 as written" (steps 23–36), or how local names map to those steps (required) |
| Known contract drift | Contract text that disagrees with this Annex (or `none`) |
