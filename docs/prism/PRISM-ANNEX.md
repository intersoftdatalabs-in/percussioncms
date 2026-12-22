# PRISM Instantiation Annex (template)

Project-specific answers for the [PRISM Method](PRISM-METHOD.md) and [Workflow](PRISM-WORKFLOW.md). Copy this file into a repo, fill every row, and keep METHOD and Workflow unchanged. New repos start at [PRISM-WIZARD.md](PRISM-WIZARD.md).

Use explicit `N/A` (with reason) or `none` when a row does not apply. Blank or unresolvable rows make dependent Workflow steps stop and report. Do not `N/A` Universal Code, the unattended-cycle contract, or the host loop.

This repository's filled annex is [PRISM-ANNEX-percussioncms.md](PRISM-ANNEX-percussioncms.md).

| PRISM element | Fill with |
|---|---|
| Constitution embed | Vendored, sealed path (or `global` if none) |
| Root contract | Primary repository contract (defines area/local overrides) |
| Unattended-cycle contract | Who/what runs Phase 7, cadence, and where that is written (required; a human host is valid) |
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
| Proof ladder — seat | Static checks, tests, tiering/exclusions, isolated caches |
| Proof ladder — cycle verify | Serialized full-suite proof |
| Live / UI proof | Runtime/UI harness and tiers (or `N/A`) |
| Interactive-only fallback | What happens when no scripted proof exists |
| Reviewer | Role, tool, binary/designer text form, sanitizer, report path |
| Pattern memory | Single canonical home |
| Suppression ledger | Ledger and analyzer config |
| Docs tree | Customer-facing docs and smoke (or `N/A`) |
| License rule | Header rule for new files |
| Close action | Close syntax and evidence |
| Host loop | Concrete phase names, or "Workflow Phase 7 as written" (required) |
| Known contract drift | Contract text that disagrees with this Annex (or `none`) |
