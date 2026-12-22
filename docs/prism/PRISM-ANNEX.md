# PRISM Instantiation Annex (template)

Project-specific answers for the [PRISM Method](PRISM-METHOD.md) and [Workflow](PRISM-WORKFLOW.md). Copy this file into a repo, fill every row, and keep METHOD and Workflow unchanged. New repos start at [PRISM-WIZARD.md](PRISM-WIZARD.md).

Blank or unresolvable rows make dependent Workflow steps stop and report. Rows marked `(required)` may not be `N/A`. `N/A` + reason means the capability does not apply to this project; `none` means it applies and is currently empty (no drift, no human-QA step). For proof rows, write the exact commands a seat can run, not a description.

This repository's filled annex is [PRISM-ANNEX-percussioncms.md](PRISM-ANNEX-percussioncms.md).

| PRISM element | Fill with |
|---|---|
| Constitution embed | Vendored, sealed Universal Code path; pinned signer key file (upstream's `allowed_signers`, vendored with UC); signature-verification command against that key (required). A digest-only check is not a seal check. |
| Root contract | Primary repository contract (defines area/local overrides) (required) |
| Phase 7 cadence | Who/what runs Workflow steps 23–36, how often, and where that is written; a human is valid. Bound waits: heartbeat or timebox, hard timeout, one retry with a different approach, capped live-proof retries (required) |
| Rule-file classes (human gate) | Paths that need human approval (required) |
| Supported platforms | OS, runtimes, and engines portability must cover (required) |
| Workspace mechanism | Isolation (worktree, clone, or copy); whether solo work may use the primary checkout; override seeding and its check, or `none` if the project has no local override files; cleanup; shared resources seats must not mutate (required) |
| Forge, change request, tracker | Where changes open, items track, and trusted authors resolve (required) |
| Claim mechanism | How items are claimed, verified, expired, and released; queue-time vs seat-start (required) |
| Integration branch and push policy | Integration/base branch name; base-branch protection; whether force-push needs a lease/lock (required) |
| Forge wait policy | Whether seats poll remote CI/checks (or `none`) |
| Follow-up order | How in-flight threads and conflicts are drained; whether conflicting changes may be combined (step 33) (or `none`) |
| Triage debt and residuals | How debt competes with product work; maximum residual items filed per change (required) |
| Live-proof teardown | How harnesses/environments are torn down (or `N/A` + reason) |
| Cycle-verify human routing | Human-QA phase after step 35 (or `none`) |
| Proof ladder — one item | Static checks, tests, tiering (which changes may run affected scope) and its full-suite exclusions, isolated caches (Phases 0–6) (required) |
| Proof ladder — integration tip | Serialized proof of the integration tip once per Phase 7 (step 35); exact commands (required) |
| Live / UI proof | Runtime/UI harness and tiers (or `N/A` + reason) |
| Interactive-only fallback | What happens when no scripted proof exists (or `N/A` + reason) |
| Reviewable form | How binary or designer-generated sources become reviewable text (or `N/A` + reason, e.g. all sources are text) |
| Reviewer | Independent role (not the implementer; the human owner is valid), tool, sanitizer, report path, and approval/merge fallback if the forge blocks self-approval (required) |
| Pattern memory | Single canonical home; a path to create is enough (required) |
| Security analyzer and suppression ledger | Alert source for step 34, ledger, analyzer config (or `N/A` + reason: no analyzer, step 34 is a known zero, nothing may be suppressed) |
| Docs tree | Customer-facing docs and smoke (or `N/A` + reason) |
| License rule | Header rule for new files (or `N/A` + reason) |
| Close action | Close syntax, per-criterion evidence on the integration tip, and whether merge auto-closes items (required) |
| Phase 7 mapping | "Workflow Phase 7 as written" (steps 23–36), or local names mapped to step numbers (required) |
| Known contract drift | Contract text that disagrees with this Annex (or `none`) |
