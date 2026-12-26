# scripts/

Repository-wide operational and helper scripts. Per the project's AGENTS.md, generated scripts MUST live under this directory (or the owning module's script directory). Scratch work uses `./tmp`; do not use system temp dirs.

## Scope (per spec 994-python-build-scripts)

All build-time scripts in this directory are cross-platform Python 3.9+ (FR-001). The migration delivers per-directory PRs (FR-001a); the `scripts/` directory is **Scope 1** and landed in **US2**. See [`specs/994-python-build-scripts/spec.md`](../../specs/994-python-build-scripts/spec.md) for the full in-scope/out-of-scope split and [`specs/994-python-build-scripts/contracts/cli-schemas.md`](../../specs/994-python-build-scripts/contracts/cli-schemas.md) for the CLI contract of each script.

Out of scope for spec 994 (must NOT be touched):
- Repo-root Maven wrapper (`./mvnw` / `mvnw.cmd`) — already cross-platform; use it for builds.
- Anything under `system/release/`, `system/installResources/`, `system/Tools/`, etc. — runtime scripts deployed with customer installations (FR-013).

## Scripts

### `linux-service-namespace-soak.sh` / `linux-service-namespace-soak.bat`

Linux-only user+mount namespace exercise of `install-jetty-service.sh` and
`DTSProductionService.sh` (GH-1989). Mounts private tmpfs trees over `/etc`,
`/run`, and `/var`, and places fake `systemctl` / `chkconfig` / `service` on
`PATH`. Proves systemd install (unit `TimeoutStartSec=1800`, enable, no
chkconfig, no `systemctl start`), `--initd` rejection, fail-closed install
without systemd (legacy install untouched), seeded legacy init.d-only →
systemd migration on install, and uninstall with no leftover
unit or SysV links. Refuses host
uid 0. This is **not** a customer-host `journalctl` sign-off; the real
in-container `systemctl`/`journalctl` soak is
`python docker/scripts/perc-devctl.py qa-service-lifecycle --product cms|dts`
(GH-1989).

```bash
bash scripts/linux-service-namespace-soak.sh cms <installRoot> <evidenceDir>
bash scripts/linux-service-namespace-soak.sh dts <installRoot> <evidenceDir>
```

Windows: `scripts\linux-service-namespace-soak.bat` exits 1 (no user namespaces).
Maven: `LinuxServiceNamespaceSoakTest`, `DtsLinuxServiceNamespaceSoakTest`.

### `night-rtk-metrics.py` / `night-rtk-metrics.cmd`

Snapshot `rtk gain -f json` and an optional **delta** for overnight token-savings
metrics (`scratch/rtk-gain-before.json`, `scratch/rtk-gain-after.json`,
`scratch/rtk-metrics.json`). Used by `night-issue-prs` 2.2.1. Fail-open if `rtk`
is not on `PATH`. Does not merge or call GitHub.

```bash
python3 scripts/night-rtk-metrics.py --snapshot scratch/rtk-gain-before.json
python3 scripts/night-rtk-metrics.py --snapshot scratch/rtk-gain-after.json \
  --delta-from scratch/rtk-gain-before.json --out scratch/rtk-metrics.json
python3 scripts/test_night_rtk_metrics.py
```

Windows: `scripts\night-rtk-metrics.cmd` with the same flags. The delta is RTK
elided CLI output, not Grok billed tokens.

### `opencode-night-issue-prs.py`

Launcher for the opencode `night-issue-prs` overnight workflow (mirrors
`.grok/workflows/night-issue-prs.rhai` **v2.2.5** for opencode runners). Resolves
the dedicated worktree, sets the `NIGHT_*` env vars that the
`.opencode/plugins/night/index.ts` V2 plugin reads, and invokes
`opencode --standalone run --auto --agent night-worker`.

V2 `opencode run` has **no `--command` flag**. The launcher reads
`.opencode/commands/<name>.md`, strips the YAML frontmatter, substitutes
`$ARGUMENTS` with the JSON payload, and sends the rendered body as the message
positional. `--command` therefore selects the **template**, not a built-in CLI
command. `--standalone` starts a private server so the exported `NIGHT_*` env
vars actually reach the plugin and the bash tool.

- **Purpose**: Unattended overnight issue burn-down + PR follow-up. Phase list,
  skip matrix, and hard bans live in `.opencode/commands/night-issue-prs.md`,
  `.opencode/agents/night-worker.md`, and the canonical
  `.grok/workflows/README.md`.
- **Defaults**: `max_issues=3`, `base_branch=main`,
  `command=night-issue-prs`, `worktree=<home>/.opencode/worktrees/intersoft-workspace-percussioncms/night-issue-prs`,
  `report=<worktree>/scratch/night-report.md`, `max_parallel_work=1`
  (sequential; pilot 2 seats need distinct `PERC_QA_CELL_SUFFIX` per seat —
  see `night-phase-timer.py` and `docker/scripts/perc-devctl.py qa-up`).
- **Worktree sync is stall-proof**: uncommitted tracked state is stashed
  (labeled, never discarded) before the sync checkout. Untracked files the
  sync ref already tracks (a prior run's untracked report that has since
  landed on the base branch) are moved aside to
  `<worktree>/tmp/night-sync-backup/<UTC stamp>/` — nothing is deleted —
  so checkout restores the authoritative tracked version instead of
  aborting every cycle with "untracked working tree files would be
  overwritten". Untracked files the ref does not track are left alone.
- **Operator overrides**: root `AGENTS.local.md` is gitignored, so git never
  carries it into the worktree — the launcher copies it one way
  (primary → worktree) on every sync and refreshes it when the primary
  copy changes. Never edited in, or copied back from, the worktree.
- **GitHub account pre-flight** (on by default): before sync/cleanup,
  backlog refill, or `opencode`, the launcher *process* verifies the active
  `gh` account and runs `gh auth switch -u <account>` itself when it differs,
  then re-verifies — models still must never run auth writes
  (`AGENTS.local.md`). This keeps unattended cycles from stalling/aborting
  when the active account flips to a personal login (2026-12-23 incident).
  Target: `--gh-account` > `$NIGHT_GH_ACCOUNT` >
  `$NIGHT_EXPECTED_GH_ACCOUNT` > `natechadwick-intsof`, host-scoped via
  `--gh-host` > `$NIGHT_GH_HOST` > `github.com`;
  opt out with `--no-gh-auth-switch`. Unreachable target aborts before launch
  (exit 2). `--ensure-gh-account-only` runs just the pre-flight;
  `night-loop-iteration.sh` calls it first. Never runs under `--dry-run`.
- **Maven isolation** (#6707, on by default): the launcher prepends
  `-Dmaven.repo.local=<worktree>/tmp/m2-worktree/repository` to `MAVEN_ARGS`
  and records the effective path in `NIGHT_M2_REPO`, so every `mvn` the night
  agents run resolves/installs inside the worktree instead of the shared
  `~/.m2` — a `clean install` from a feature branch can no longer overwrite
  the rest/sitemanage SNAPSHOTs another cell's `qa-up` boots (the
  Frankenstein-classpath Spring failure). An explicit `-Dmaven.repo.local`
  already present in `MAVEN_ARGS` keeps winning (Maven last-wins);
  `--no-m2-isolate` opts out entirely. The launcher creates the directory
  and then seeds third-party (non-`SNAPSHOT`) artifacts from the resolved
  shared repository exactly once (marker-guarded at
  `<worktree>/tmp/m2-worktree/.worktree-m2-seeded`; repeat runs are a
  no-op), so the first worktree build does not re-download the internet —
  `--no-m2-seed` skips seeding, `--m2-seed-from <dir>` overrides the source.
  Seeding is best-effort (warns, never aborts the run) and never runs under
  `--dry-run`; it is also skipped when an explicit `-Dmaven.repo.local`
  redirects the agent's builds elsewhere. Project `SNAPSHOT`s are never
  copied — they are rebuilt in place (see `docker/README.md`). The
  `qa-up` strict preflight (`--m2-root` default resolves the same way via
  `maven_local_repo.resolve_m2_repository`) fails fast on stale or poisoned
  jars before the matrix run. The one-shot manual equivalent remains
  `python3 docker/scripts/maven_local_repo.py --repo-root <worktree>`.
- **Model routing & quota fallback**: `.opencode/agents/*.md`
  frontmatter routes editing/fixing agents (`work`, `security-audit`,
  `pr-follow-up`, `pr-cluster`, `erlang-fix`) to `opencode-go/muse-ember-1.1`
  (night Work seats A/B-alternate: odd spawns use `work` →
  `opencode-go/muse-ember-1.1`, even spawns use `work-deepseek` →
  `opencode-go/deepseek-v4.1-flash#high`), and `triage` plus
  orchestration/verify/review hosts (`night-worker`, `preflight`, `reconcile`,
  `peer-pr-review`, `erlang-review`, `cycle-verify`) to
  `opencode-go/muse-ember-1.1` (while `erlang-review` shells out to
  `codex` with `agy` `gemini-helium-low` fallback, and
  `scripts/night-backlog-refill.py` falls back to `codex exec` when `agy`
  fails or is unavailable; its low-water count is **product-only** —
  actionable `tech-debt` / p7 / p8 `Residual:` issues are reported as
  `actionable_debt_count` but never suppress the FAT product refill; on a
  successful run it also commits any new `openspec/changes/refill-*/`
  draft — proposal/design/tasks **plus `analysis.md`** (the audit trail
  future refills reconcile against) — on a `docs/refill-*` branch and
  opens a docs PR (`spec_pr_status`/`spec_pr_url` in the payload), so
  generated specs and analysis are checked in instead of re-derived).
  If an overridden `google-ai-plan` run hits quota
  exhaustion, `.opencode/plugins/night/index.ts` records a cooldown marker at
  `<worktree>/scratch/google-ai-plan-quota.json` and switches editing/fixing
  agents to `opencode-go/muse-ember-1.1` (keeping `work-deepseek` on
  `opencode-go/deepseek-v4.1-flash#high`; `triage` to
  `opencode-go/beam-contributor`). Separately, if `opencode-go/muse-ember-1.1`
  hits quota or unavailability, the plugin records
  `<worktree>/scratch/muse-ember-quota.json` and switches all phases running
  `muse-ember-1.1` to `opencode-go/beam-contributor`; review/orchestration
  agents (`night-worker`, `triage`, `preflight`, `reconcile`, `peer-pr-review`,
  `erlang-review`, `cycle-verify`) retry down `NIGHT_FREE_MODEL_CHAIN`
  (`muse-ember-1.1 → beam-contributor → iceman-contributor-free → subq-savant-1.4-free#high →
  deepseek-v4.1-flash#high`; helpers `free_model_chain` / `next_free_model` /
  `free_model_config_override` in `scripts/opencode-night-issue-prs.py`,
  `FREE_MODEL_FALLBACK_CHAIN` / `isFreeModelUnavailableError` /
  `applyFreeModelFallback` in `.opencode/plugins/night/index.ts`).
  `erlang-review` never runs inline — it retries down the chain. The launcher
  honors both cooldown markers via `OPENCODE_CONFIG_CONTENT` and retries once
  if a cycle aborts on exhaustion.
- **Hot-reloading `.opencode/agents/*.md` mid-cycle**: after fast-forwarding
  the `night-issue-prs` worktree, touch `<worktree>/scratch/reload-agents`.
  `.opencode/plugins/night/index.ts` atomically consumes the sentinel on the
  next turn and calls `ctx.agent.reload()` so subsequent subagent spawns pick up
  updated agent models and prompts without interrupting the active cycle
  (plugin JS and the initial host CLI prompt still take effect on the next cycle).
- **Usage**:

  ```bash
  python3 scripts/opencode-night-issue-prs.py --max-issues 3
  python3 scripts/opencode-night-issue-prs.py --dry-run --max-issues 5
  python3 scripts/opencode-night-issue-prs.py --max-issues 1 --max-prs 8 --no-include-pr-followup
  # Pilot: 2 concurrent Work seats (host rule change still required; each seat
  # exports a distinct PERC_QA_CELL_SUFFIX so QA cells stay isolated)
  python3 scripts/opencode-night-issue-prs.py --max-issues 12 --max-parallel-work 2
  # Dev: sync worktree to local main instead of origin/main (no push required)
  python3 scripts/opencode-night-issue-prs.py --sync-from-local --max-issues 1
  # Verbose
  python3 scripts/opencode-night-issue-prs.py -v --dry-run
  # Override command template with a custom prompt
  python3 scripts/opencode-night-issue-prs.py --prompt "echo hello"
  ```

  `--dry-run` prints the resolved argv (with the message summarized by character
  count) and validates that the command template exists and contains
  `$ARGUMENTS`. It never creates the worktree or scratch dirs.

- **Cron wiring**:

  ```cron
  # /etc/cron.d/percussioncms-night-issue-prs
  0 1 * * * cd /path/to/percussioncms && /usr/bin/env python3 scripts/opencode-night-issue-prs.py --max-issues 3 >> /var/log/percussioncms-night.log 2>&1
  ```

- **Windows Task Scheduler**:

  ```bat
  schtasks /create /tn "percussioncms-night" /tr "cmd /c cd /d C:\path\to\percussioncms && python scripts\opencode-night-issue-prs.py --max-issues 3" /sc daily /st 01:00
  ```

- **Plugin**: `.opencode/plugins/night/index.ts` (`Plugin.define`, V2) fills any
  missing `NIGHT_*` defaults on `ctx.shell.hook("create.before")` and denies the
  hard-banned shell patterns through `ctx.permission.hook("evaluate")` when a
  night session is detected. Agent-level `permissions:` in
  `.opencode/agents/night-worker.md` cover the rest. The plugin does not create
  the worktree — the launcher owns that.
- **Tests**: `python3 -m pytest scripts/test_opencode_night_issue_prs.py -v`
  (no `opencode` binary or real worktree required).
- **Prereqs**: Python 3.9+, `opencode` on `PATH`, repo-root access (the script
  derives `repo_root` from its own path), outbound network once per run for
  `git fetch origin <base_branch>`.
- **Worktree hygiene**: see `.opencode/rules/worktree-hygiene.md` for the
  cleanup contract. The launcher auto-runs
  `scripts/prune-stale-worktrees.py --apply --force
  --delete-local-branches` after sync and again after the run (even on
  failure) unless `--no-cleanup` is passed; `--cleanup-include-no-pr` also
  drops worktrees whose branch has no linked PR. It also switches the
  dedicated worktree back to the sync branch (`checkout -B`) so a feature
  branch left checked out by a prior run is never reset in place.
- **Note**: This is an **operational** script, not part of spec 994. Spec 994
  cross-platform-Python conventions are followed voluntarily (no `shell=True`,
  no hardcoded separators, stdlib-only at runtime, scratch under `./tmp`-equivalent).

### `night-seed-worktree.py` / `night-seed-worktree.sh` / `night-seed-worktree.cmd`

Copy gitignored `AGENTS.local.md` files (root and nested module copies) one
way from the primary checkout into a git worktree. The night-issue-prs
cycle calls this immediately after every `git worktree add` (the dedicated
night worktree is also seeded by the launcher on every sync) so lane and
shard worktrees get the operator GH identity and signing settings without
a post-checkout hook.

- **Usage**:

  ```bash
  python3 scripts/night-seed-worktree.py <worktree>
  python3 scripts/night-seed-worktree.py --check <worktree>
  python3 scripts/night-seed-worktree.py --m2 <worktree>
  eval "$(python3 scripts/night-seed-worktree.py --m2 <worktree>)"
  bash scripts/night-seed-worktree.sh --check <worktree>
  ```

  `--check` seeds if missing, then exits 2 if the primary still has
  `AGENTS.local.md` that the worktree does not (seat-start / preflight
  stop). `--overwrite` refreshes existing copies from the primary. `--m2`
  (opt-in, #6709) also creates the per-worktree Maven local repository via
  the canonical `docker/scripts/maven_local_repo.py` helper and prints the
  `MAVEN_ARGS` export that isolates the seat's SNAPSHOT builds from sibling
  worktrees (`--m2-seed-from` overrides the seed source, `--no-m2-seed`
  skips the copy). Missing source is a no-op. The script never prints file contents.

- **For other runners**: pull this workflow and keep your own
  `AGENTS.local.md` in your primary checkout. No git hook is required.
- **Tests**: `python3 -m pytest scripts/test_night_seed_worktree.py -v`.

### `night-phase-timer.py`

Wall-clock phase timer for the `night-issue-prs` workflow (issue #6785):
records phase start/end timestamps to a JSON state file and renders a
Markdown table for `night-report.md`, so regressions against the 45m–2h
cycle target are visible.

- **Usage** (run from the repo root; `--state` should sit next to the report):

  ```bash
  TIMINGS="$(dirname "$NIGHT_REPORT_PATH")/phase-timings.json"
  python3 scripts/night-phase-timer.py start Work --state "$TIMINGS"
  # ... phase runs ...
  python3 scripts/night-phase-timer.py end Work --state "$TIMINGS"
  python3 scripts/night-phase-timer.py report --state "$TIMINGS"
  ```

  `report` prints a `## Phase timings (wall-clock, UTC)` table plus a total
  line — paste or append it into the report. A repeated `start` resets the
  phase (retry-safe); `end` with no `start` exits 2. State defaults to
  `$NIGHT_TIMINGS_PATH` else `./phase-timings.json`.
- **Tests**: `python3 -m pytest scripts/test_night_phase_timer.py -v`.

### `night-timer-run.sh` / `night-timer-run.cmd`

Timer entry point for the opencode `night-issue-prs` workflow: one bounded
cycle per invocation (default `MAX_ISSUES=5`, overridable via env or
`--max-issues`). Intended for a systemd timer (Linux) or Task Scheduler
(Windows) firing every 2h — overlapping triggers exit immediately instead of
stacking.

- **Locking**: `flock -n` on `tmp/night-issue-prs.lock` (Linux/macOS);
  `mkdir`-based lock dir on Windows (plus Task Scheduler's "Do not start a
  new instance"). Contended `.sh` runs exit 1 in milliseconds; contended
  `.cmd` runs exit 0 (skip treated as success so the Scheduler doesn't alert).
  Worktree untouched either way. Also guards timer-vs-manual overlap.
  `LOCK_FILE` env overrides the lock path (used by tests).
- **Model**: `MODEL` env is empty by default on both `.sh` and `.cmd` so
  per-agent `.opencode/agents/<name>.md` frontmatter routing (and the `night`
  plugin's `google-ai-plan` → `opencode-go/muse-ember-1.1`
  quota fallback) takes effect. Set `MODEL="<provider>/<model>#<variant>"`
  (or pass `--model`) to pin all agents to a single model.
- **Report rotation**: stamps `NIGHT_REPORT_PATH` per run
  (`<worktree>/scratch/night-report-<UTC>.md`) so consecutive cycles don't
  overwrite `scratch/night-report.md`.
- **Usage**:

  ```bash
  scripts/night-timer-run.sh                      # one cycle, max 5 issues
  MAX_ISSUES=2 scripts/night-timer-run.sh         # smaller cycle
  MAX_PARALLEL_WORK=2 scripts/night-timer-run.sh  # pilot: 2 Work seats
  scripts/night-timer-run.sh --dry-run            # validate without invoking opencode
  ```

- **systemd (user)**: `~/.config/systemd/user/percussioncms-night.{service,timer}`,
  `OnCalendar=*-*-* 00/2:00:00`, `Type=oneshot` (a tick firing while the
  previous cycle is still active is skipped by systemd *and* by the lock),
  `TimeoutStartSec=0` (cycles run 60–90+ min). Enable with
  `systemctl --user enable --now percussioncms-night.timer`.
- **Windows**: `scripts\night-timer-run.cmd` + Task Scheduler every 2h with
  "Do not start a new instance".
- **Prereqs**: same as `opencode-night-issue-prs.py` (`opencode` on `PATH`,
  `gh` auth for `natechadwick-intsof`, network for `git fetch`). Run as your
  user (user units), never root.

### `night-loop-tick.sh` / `night-loop-iteration.sh`

Automation loop poll + single-iteration runner (Unix-only automation host),
polled every 15 minutes. Preferred driver is the systemd user timer
(templates checked in under `scripts/systemd/`); an OpenCode automation
`every` shell action calling `night-loop-tick.sh` is the fallback driver.
Run only **one** driver at a time — pause the OpenCode automation when the
timer is enabled, and vice versa. (2026-12-26: an exited OpenCode serve
silently stopped its ticks for ~11h with no cycle running; systemd ticks
survive OpenCode restarts and, with user linger, run from boot.)

Install the timer (Linux automation host):

```bash
sed "s|__PERCUSSIONCMS_REPO_ROOT__|$PWD|g" scripts/systemd/night-issue-prs-tick.service \
  > ~/.config/systemd/user/night-issue-prs-tick.service
cp scripts/systemd/night-issue-prs-tick.timer ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now night-issue-prs-tick.timer
```

The service is `Type=oneshot` with `KillMode=none`: the tick exits right
after launching the cycle detached (`setsid` + `nohup`, up to 4h), and
`KillMode=none` stops systemd reaping that iteration with the oneshot's
cgroup. Tick output lands in the user journal
(`journalctl --user -u night-issue-prs-tick.service`).

- `night-loop-tick.sh`: checks lock/cooldown/adaptive idle backoff (`~/.cache/night-issue-prs`) and spawns `night-loop-iteration.sh` detached when eligible.
- `night-loop-iteration.sh`: owns the single-cycle lock/heartbeat/zero-yield tracking and invokes `opencode-night-issue-prs.py --max-issues "$NIGHT_LOOP_MAX_ISSUES"` (**default `12`**; was temporarily `5` in `#7981`). Override via `NIGHT_LOOP_MAX_ISSUES`. Before backlog refill it runs the launcher's `--ensure-gh-account-only` pre-flight (switches the active `gh` account in the launcher process, never in a model) and aborts the cycle fast when the target account is unreachable; opt out with `NIGHT_GH_AUTH_SWITCH=0`, override the account with `NIGHT_GH_ACCOUNT`.

### `night-cycle-notify.py`

Fail-open webhook at the end of a `night-issue-prs` cycle. POSTs a small JSON
body (`event=night-cycle-finished`, repo, report path, finished timestamp,
hostname, and PR URLs parsed from the report) to
`$NIGHT_CYCLE_WEBHOOK_URL`. Optional `$NIGHT_CYCLE_WEBHOOK_AUTH_HEADER` is a
full `Name: value` header line; its value is never printed. If the URL is
unset the script exits 0 silently. Timeouts are ~10s; the process always
exits 0 so a notify failure cannot fail the cycle. Invoked as the last
action of `.opencode/commands/night-issue-prs.md`.

```bash
python3 "${NIGHT_CYCLE_NOTIFY_SCRIPT:-scripts/night-cycle-notify.py}"
python3 -m pytest scripts/test_night_cycle_notify.py -v
```

Optional `$NIGHT_CYCLE_NOTIFY_SCRIPT` may be set to an absolute path to this
script; if unset, the repo-relative path is used. The script already honors
`$NIGHT_REPORT_PATH` and `$NIGHT_REPO`.

This is an **operational** script, not part of spec 994. Env vars must be
exported in the process that runs the cycle (interactive shell and/or the
`percussioncms-night` systemd user service); the script does not read a
config file.

### `build-cms-docs.bat` / `build-cms-docs.sh`

Build the **product documentation Virtual Site** (`product-docs/`) to static HTML using the
`system` module Virtual Site build service (`PSVirtualSiteBuildMain`).

- **Purpose**: Offline/CI dogfood of Git-backed docs assembly (Markdown + frontmatter → HTML).
- **Defaults**: site root = repo `product-docs/`; output = `tmp/product-docs-site/`.
- **Usage**:

  ```bat
  scripts\build-cms-docs.bat
  scripts\build-cms-docs.bat C:\path\to\product-docs C:\path\to\out
  ```

  ```bash
  scripts/build-cms-docs.sh
  scripts/build-cms-docs.sh /path/to/product-docs /path/to/out
  ```

- **Prereqs**: JDK 25, repo-root `mvnw`/`mvnw.cmd`, network once for Maven deps.
- **Design docs**: `docs/ai-generated/tasks/virtual-sites-git-docs/`.

### `ci-smoke-product-docs.bat` / `ci-smoke-product-docs.sh`

Path-filtered CI / local **smoke** around `build-cms-docs` (issue #2704).

- **Purpose**: Clean the output dir, run the docs build, and **fail** if no versioned
  `index.html` is emitted (default check: `tmp/product-docs-site/8.2/index.html`).
- **CI**: `.github/workflows/product-docs-build.yml` (ubuntu) installs `system` +
  upstream reactor SNAPSHOTs, then runs the `.sh` smoke script.
- **Windows operators**: use the `.bat` entrypoint for the same assertions; CI itself
  stays on ubuntu to control runner cost.
- **Usage**:

  ```bat
  scripts\ci-smoke-product-docs.bat
  scripts\ci-smoke-product-docs.bat C:\path\to\product-docs C:\path\to\out
  ```

  ```bash
  scripts/ci-smoke-product-docs.sh
  scripts/ci-smoke-product-docs.sh /path/to/product-docs /path/to/out
  ```

- **Failure path**: non-zero build exit (broken md/config/link ids) **or** missing
  index HTML → exit 1. See `product-docs/README.md` → **CI smoke**.
- **Failure artifacts**: after wipe, the smoke scripts **recreate** the output root and
  write `.ci-smoke-meta.txt` so the workflow `if: failure()` upload of
  `tmp/product-docs-site/` always has a path and at least one file (partial build
  output is preserved when the builder emits anything before failing).

### Definition XML inventory gates (G4 / #3026 Widget, #3581 Pages/Gadgets)

**Not a Python script.** Phase 5 criteria **G4** for product definition XML under Packages
ship paths is enforced in Maven Surefire for `modules/perc-packages`:

| Kind | Ship paths | API | Surefire |
|------|------------|-----|----------|
| Widget | `sys__UserDependency--rxconfig/Widgets/` | `com.percussion.packages.widgetxml.PSWidgetDefinitionXmlInventory` | `PSWidgetDefinitionXmlInventoryTest` |
| Page | `sys__UserDependency--rxconfig/Pages/` and `rxconfig/Pages/` | `com.percussion.packages.pagexml.PSPageDefinitionXmlInventory` | `PSPageDefinitionXmlInventoryTest` |
| Gadget | `sys__UserDependency--rxconfig/Gadgets/` and `rxconfig/Gadgets/` | `com.percussion.packages.gadgetxml.PSGadgetDefinitionXmlInventory` | `PSGadgetDefinitionXmlInventoryTest` |

Shared Page/Gadget scanner: `com.percussion.packages.inventory.PSDefinitionXmlShipPathInventory`
(combined `PAGE|GADGET|ALL` CLI). Tests fail if dummy non-waived fixture XML is introduced
under a non-waived package. **Widget** waiver is empty after perc.Test ship-exit (#3736);
**Pages/Gadgets** waiver is empty after perc.Test page dual-ship exit (#3737).
Cross-platform: `Path` / `Files` only (no hardcoded separators).

### Dual-ship page templateDef inventory gate (#3675)

**Not a Python script.** Fail-closed Surefire gate so product package-build cannot silently
re-introduce dual-ship page `*.templateDef` materialization (modern `pages/` + explicit
committed `page.installMode=dual-ship`; native is the default as of #3949). Waiver is **empty** after perc.Test page dual-ship exit
(#3737). Sibling #3674 leftover widget binaries are not dual-ship-retained. API:
`com.percussion.packages.pagexml.PSDualShipPageTemplateDefInventory` /
`PSDualShipPageTemplateDefInventoryTest`. Retirement checklist:
`docs/ai-generated/tasks/template-assembler-normalization/dual-ship-page-template-retirement.md`.

Optional CLI (after compiling the module):

```bat
cd modules\perc-packages
..\..\mvnw.cmd -q exec:java -Dexec.classpathScope=compile ^
  -Dexec.mainClass=com.percussion.packages.widgetxml.PSWidgetDefinitionXmlInventory ^
  -Dexec.args="src\main\resources\Packages"

..\..\mvnw.cmd -q exec:java -Dexec.classpathScope=compile ^
  -Dexec.mainClass=com.percussion.packages.pagexml.PSPageDefinitionXmlInventory ^
  -Dexec.args="src\main\resources\Packages"

..\..\mvnw.cmd -q exec:java -Dexec.classpathScope=compile ^
  -Dexec.mainClass=com.percussion.packages.gadgetxml.PSGadgetDefinitionXmlInventory ^
  -Dexec.args="src\main\resources\Packages"

..\..\mvnw.cmd -q exec:java -Dexec.classpathScope=compile ^
  -Dexec.mainClass=com.percussion.packages.pagexml.PSDualShipPageTemplateDefInventory ^
  -Dexec.args="src\main\resources\Packages"
```

```bash
cd modules/perc-packages
../../mvnw -q exec:java -Dexec.classpathScope=compile \
  -Dexec.mainClass=com.percussion.packages.widgetxml.PSWidgetDefinitionXmlInventory \
  -Dexec.args="src/main/resources/Packages"

../../mvnw -q exec:java -Dexec.classpathScope=compile \
  -Dexec.mainClass=com.percussion.packages.pagexml.PSPageDefinitionXmlInventory \
  -Dexec.args="src/main/resources/Packages"

../../mvnw -q exec:java -Dexec.classpathScope=compile \
  -Dexec.mainClass=com.percussion.packages.gadgetxml.PSGadgetDefinitionXmlInventory \
  -Dexec.args="src/main/resources/Packages"

../../mvnw -q exec:java -Dexec.classpathScope=compile \
  -Dexec.mainClass=com.percussion.packages.pagexml.PSDualShipPageTemplateDefInventory \
  -Dexec.args="src/main/resources/Packages"
```

Criteria doc: `docs/ai-generated/tasks/template-assembler-normalization/definition-xml-shim-removal-criteria.md`.

### M2 product/H2 zero-legacy-selection evidence (#3583 / #3738)

**Not a Python script.** Phase 5 **M2** product/H2 *selection* evidence is
enforced in Maven Surefire (`modules/perc-packages` + `projects/sitemanage`):

- Class: `com.percussion.packages.shim.PSProductPackageRootSelectionEvidence`
- Tests: `PSProductPackageRootSelectionEvidenceTest` (product tree + H2
  classpath materialize; fails if a dummy non-waived package selects
  `LEGACY_*`; waive list empty **or** `perc.Test` only)
- DAO harness: `PSWidgetDaoProductH2ZeroLegacySelectionTest` (blank
  `widgetDao.modernPackageRoots` + `rxdeploydir` materialize)
- Widget waiver: **empty after perc.Test ship-exit (#3736)** — until then, `perc.Test` /
  `PSWidget_TestProperties` only (#3738 dual-mode); after #3736, the residual is dropped
  and `PSWidget_TestProperties` must select modern-first.
- **Keep** `PSLegacyDefinitionXmlShim` (#2852). Do **not** treat a green scan
  as M2 PASS / removal-ready (M3 still FAIL).

Optional CLI (after compiling the module):

```bat
cd modules\perc-packages
..\..\mvnw.cmd -q exec:java -Dexec.classpathScope=compile ^
  -Dexec.mainClass=com.percussion.packages.shim.PSProductPackageRootSelectionEvidence ^
  -Dexec.args="src\main\resources\Packages"
```

```bash
cd modules/perc-packages
../../mvnw -q exec:java -Dexec.classpathScope=compile \
  -Dexec.mainClass=com.percussion.packages.shim.PSProductPackageRootSelectionEvidence \
  -Dexec.args="src/main/resources/Packages"
```

### Third-party license inventory (Maven + npm merge)

**Not a Python script.** Merged inventory generation for issue #1689 lives in
`com.intsof.common:utilities` as
`com.intsof.common.utilities.license.ThirdPartyLicenseInventory` (generic Java API +
`main` for `exec-maven-plugin:java`). Product wiring:

- Root: `license-maven-plugin` → `THIRD-PARTY-MAVEN.txt`
- `perc-distribution-tree`: Java merge → `THIRD-PARTY.txt` + copy into assembly
- QA rebuild chain (`docker/scripts/qa_rebuild_chain.py`) runs
  `license:aggregate-add-third-party` without `-N` before dist package (#4420)

See `src/license/README.md` and `modules/intsof-common-utilities/README.md`.

### `prune-stale-worktrees.py` / `prune-stale-worktrees.bat`

List or remove **stale git worktrees** left by agent sessions (Kilo / Grok / OpenCode).

- **Purpose**: Free disk after PRs merge. Full monorepo worktrees under `.kilo/worktrees/`, `~/.grok/worktrees/`, `~/.opencode/worktrees/`, etc. fill disks quickly when not cleaned up. Complements root `AGENTS.md` → **Git worktree hygiene (HARD GATE)** and `.opencode/rules/worktree-hygiene.md`.
- **Usage**:

  ```bash
  # Dry-run (default): show keep vs remove using gh PR state
  python3 scripts/prune-stale-worktrees.py

  # Remove worktrees whose branches have MERGED or CLOSED PRs
  python3 scripts/prune-stale-worktrees.py --apply --force --delete-local-branches

  # Also drop worktrees with no linked PR
  python3 scripts/prune-stale-worktrees.py --apply --force --include-no-pr --delete-local-branches
  ```

  Windows:

  ```bat
  scripts\prune-stale-worktrees.bat
  scripts\prune-stale-worktrees.bat --apply --force --delete-local-branches
  ```
- **Keeps**: main worktree, current cwd worktree, locked worktrees, branches with **open** PRs (unless `--include-open`).
- **Missing paths**: entries whose directory was deleted out-of-band (`rm -rf` instead of `git worktree remove`) are flagged `MISSING`; with `--apply` their stale metadata is pruned via `git worktree prune` (plus `git branch -D` with `--delete-local-branches`). Never `rm -rf` a worktree — always `git worktree remove`.
- **Prereqs**: `git`; `gh` authenticated (unless `--skip-gh` with `--include-no-pr` only).
- **Tests**: `python3 -m pytest scripts/test_prune_stale_worktrees.py -v` (or `python3 scripts/test_prune_stale_worktrees.py`).

### `nightly-i18n-refresh.sh` / `nightly_i18n_refresh.py`

Automated nightly i18n translation refresh for the 16 base locales.

- **Purpose**: Rotate through 16 base locales (`ar`, `bn`, `de`, `es`, `fr`, `he`, `hi`, `it`, `nl`, `pl`, `pt`, `ru`, `sv`, `te`, `tr`, `uk`) using `day_of_year % 16`, translate missing TUVs in TMX files, and create a PR with the changes.
- **Dedicated worktree**: Uses a persistent worktree at `~/.kilo/worktrees/nightly-i18n-refresh` (override with `--worktree <path>`). This isolates the cron job from developer checkouts and matches the worktree-hygiene rules in root `AGENTS.md`. The worktree is auto-created on first run from `origin/main` and reused thereafter.
- **Locale selection**: Default rotation via `day_of_year % 16`; override with `--locale <code>` for manual backfills.
- **Usage**:

  ```bash
  # Run with default locale rotation
  python3 scripts/nightly_i18n_refresh.py

  # Override to a specific locale (e.g., German backfill)
  python3 scripts/nightly_i18n_refresh.py --locale de

  # Dry-run (limits to 5 keys, no git operations)
  python3 scripts/nightly_i18n_refresh.py --locale de --dry-run

  # Use a custom worktree path
  python3 scripts/nightly_i18n_refresh.py --worktree /path/to/worktree

  # Verbose logging
  python3 scripts/nightly_i18n_refresh.py --verbose

  # Resume an interrupted run (keeps dirty TMX/cache on the locale branch)
  python3 scripts/nightly_i18n_refresh.py --locale tr --resume
  ```

  Or via the shell wrapper (recommended for cron):

  ```bash
  ./scripts/nightly-i18n-refresh.sh --locale de
  ./scripts/nightly-i18n-refresh.sh --locale tr --resume
  ```

- **Pre-flight checks**: Verifies `trans` (translate-shell) is on PATH, working tree is clean (in the worktree), on `main` branch (or detached HEAD at `origin/main` — git disallows two worktrees on the same branch), and the **active** `gh` account is authenticated (`gh auth status --active`). Inactive multi-account tokens that are expired do not fail this check. With **`--resume`**, the clean-tree and main-branch checks are skipped so partial work can continue; `trans` and `gh` are still required. `--resume` also requires `--locale`.
- **Resume**: After a hang or kill mid-translation, re-run with `--locale <code> --resume` from the same worktree. The wrapper leaves the dirty tree alone; `i18n_translate_direct.py` fills only missing `<tuv>`s and hits the on-disk cache for already-translated strings. Bare URL-only segments pass through without calling `trans` (avoids hangs on help-doc href keys).
- **Pipeline**: Ensures worktree exists → fetches origin/main → checks for existing PR → creates branch → runs `i18n_translate_direct.py --target <locale>` → runs `i18n_translate_direct.py --target <locale> --fix-matching-en` → commits → pushes → creates PR.
- **No spotless**: This wrapper does **not** invoke `mvnw spotless:apply`. The perc-i18n spotless config targets JSON (which we exclude due to the 4 MB translation cache) and the eclipseWtp XML formatter hangs on this environment's Eclipse OSGi classloader. TMX formatting is left to the translation script itself per `modules/perc-i18n/AGENTS.md`. The `scripts/cache/**` exclude in `modules/perc-i18n/pom.xml` is kept as defense in depth for manual spotless runs.
- **Locking**: Uses `flock` on `tmp/nightly-i18n.lock` to prevent concurrent runs.
- **PR labels**: Applies `operator:kilo` and `model:minimax-m3`.
- **Logging**: Writes to `~/logs/nightly-i18n-refresh.log` with rotation (10MB × 5 backups).
- **Platform**: Linux/macOS only. The wrapper imports `fcntl` for `flock`; Windows is unsupported (use WSL2).
- **Tests**: `python3 scripts/test_nightly_i18n_refresh.py`

### `derby-surface-inventory.py` / `derby-surface-inventory.bat`

Repo-wide inventory of Apache Derby surface area for feature **#548** (default embedded DB migration).

- **Purpose**: QC-001 / tasks T004–T005 — produce a dispositionable checklist of every `derby` / `sqlDerby` / NetworkServer / Liquibase `dbms=derby` / etc. hit for triage before GA.
- **Usage**:

  ```bash
  python3 scripts/derby-surface-inventory.py
  # Windows:
  scripts\derby-surface-inventory.bat
  ```
- **Output**: `specs/548-derby-embedded-migration/checklists/derby-surface-inventory.md`
- **Prereqs**: Python 3.9+
- **Notes**: Excludes `target/`, `node_modules/`, `.git`, `*.log`, and common binary suffixes. Assigns dispositions (`port`, `migration-only`, `docs-only`, `test-only`, `false-positive`, …). Re-run after large tree changes. Use `--fail-on-unknown` for QC-001 freeze checks (must exit 0 with zero `unknown` rows).

### `fetch-gh-code-scanning-alerts.py`

Fetch code scanning (CodeQL) alerts for a repository using the `gh` CLI and write a markdown report.

- **Purpose**: Reusable enumerator for the `004-zero-code-scanning-alerts` triage workflow and any future release-readiness check.
- **Usage**:

  ```bash
  python3 scripts/fetch-gh-code-scanning-alerts.py [--repo OWNER/REPO] [--state open|dismissed|fixed|all]
  # state: open | dismissed | fixed | all (default: open)
  python scripts/fetch-gh-code-scanning-alerts.py        # Windows
  ```
- **Output**: `docs/ai-generated/tasks/gh-codeql-alerts/alerts.md` — markdown list of alerts including alert number, rule ID, severity, file path + line, and message.
- **Prereqs**: `gh` CLI authenticated (`gh auth login`).
- **Notes**:
  - Pagination is handled automatically (`--paginate`, `per_page=100`).
  - After fetching, the script invokes `filter_stale_alerts.py` to write `alerts-stale-cache.md` (T007b).
- **Tests**: `python3 -m pytest scripts/test_fetch_gh_code_scanning_alerts.py -v`

### Matrix install smoke (docker/scripts — not this directory)

Ephemeral CMS/DTS install matrix for #1500 lives under **`docker/scripts/matrix-install-smoke.py`** (not here). It mounts `perc-distribution-tree*.jar` / `delivery-tier-distribution*.jar`, runs silent install, starts the product, probes login/health, records JSON under `docker/logs/`, and destroys the cell. See `docker/README.md`.

### `install-cms-dev.py`

Run the Percussion CMS installer ONCE on the host into a persistent `install_root/` directory. The docker **dev** runtime bind-mounts that directory into the `cms-dts` container at `/opt/Percussion/` so:

- the container's only job is to run `StartJetty.sh` (no in-container install);
- container restarts do **not** re-install (the install persists on the host);
- hot-deploys (jar swaps, config edits) are local file edits in `install_root/`, picked up by the container on the next `docker compose restart`.
- **Purpose**: One-time CMS install into `./docker/dev-data/cms-dts/install_root/` (default). Idempotent — skips install if the marker file is present.
- **Usage**:

  ```bash
  python3 scripts/install-cms-dev.py                  # one-time install
  python3 scripts/install-cms-dev.py --reset          # force reinstall
  python3 scripts/install-cms-dev.py --install-root /tmp/cms-install
  ```
- **Prereqs**:
  - JDK 25 on the host.
  - Built artifacts: `modules/perc-distribution-tree/target/perc-distribution-tree.jar` and `deliverytiersuite/delivery-tier-suite/delivery-tier-distribution/target/delivery-tier-distribution.jar` (run `./mvnw clean install -DskipTests=true`).
  - For MySQL installs: the `mysql` compose service must be running and reachable on `localhost:3306`.
- **Output**: `RESULT:OK STEP:install LOG:<path>` or `RESULT:FAIL STEP:install LOG:<path>`.
- **Tests**: `python3 -m pytest scripts/test_install_cms_dev.py -v`

### `create-large-folder-fixture.py`

Create a single CMS folder with ≥500 children for the SC-005 perf UAT scenario of feature `992-react-content-explorer`.

- **Purpose**: Tasks.md T012b perf fixture scaffolding. Run on a test CMS instance to seed the fixture used for the SC-005 pass criterion (`p95 ≤ 10 s` on standard office network).
- **Usage**:

  ```bash
  python3 scripts/create-large-folder-fixture.py \
      --base-url https://cms.local:8443 \
      --user admin1 --password <redacted> \
      --fixture-path /Sites/PerfFixture --fixture-count 500
  ```
- **Output**: A folder `FIXTURE_PATH/PerfFixtureRoot` with `FIXTURE_COUNT` children (default `/Sites/PerfFixture/PerfFixtureRoot` × 500).
- **Prereqs**: `curl`, network reachability to a running CMS instance with admin credentials.
- **Tests**: `python3 -m pytest scripts/test_create_large_folder_fixture.py -v`

### `sanitize-erlang-review.py`

Redact operator-machine details from `mkd-code-review` (Erlang) markdown
**before** it is committed to `docs/ai-generated/code-reviews/` or pasted
into a GitHub PR body. Raw CLI stdout embeds absolute home-directory paths
(`Persona source: /home/<user>/...`, `--models /home/<user>/...`,
worktree paths), the LLM-provider key env var name, provider route/model
ids (`openrouter-free`, `openrouter/free`), and stray `residual model=...`
debug lines.

- **Usage**:

  ```bash
  mkd-code-review analyze --pack percussion --format markdown ... | python3 scripts/sanitize-erlang-review.py > clean.md
  python3 scripts/sanitize-erlang-review.py --in raw.md --out clean.md
  # CI gate: fail when a leak is present
  python3 scripts/sanitize-erlang-review.py --in report.md --check
  # Bulk-clean the checked-in backlog (one chore PR)
  python3 scripts/sanitize-erlang-review.py --fix-tree docs/ai-generated/code-reviews
  # Backlog sweep of local file:// links only (no other bytes change)
  python3 scripts/sanitize-erlang-review.py --fix-file-urls docs/ai-generated/code-reviews
  ```

- **Replacements**: local `file://` worktree links
  (`file://~/.../worktrees/<ws>/<wt>/<repo-path>#L10`, `file:///home/<u>/...`,
  `file:///C:/Users/<u>/...`) → repo-relative `<repo-path>#L10` (only when the
  suffix validates against the detected repo root; illustrative/elided
  examples such as `file:///C:/...` or `file://localhost/...` are untouched).
  Layout-specific anchors (`.opencode/worktrees/<ws>/<wt>/`,
  `.worktrees/<ws>/<wt>/`) are ranked ahead of bare `worktrees/<wt>/`
  segments in repo-root and structural-fallback modes, so username segments
  equal to `worktrees`/`.worktrees` (including nonexistent-target links) and
  nested `worktrees` segments inside a repo path cannot shadow the real
  anchor;
  `/home/<u>` / `/Users/<u>` / `C:\Users\<u>` → `~`;
  worktree paths → `<worktree>`; any `.../models.<profile>.toml` path →
  `models.<profile>.toml`; `OPENROUTER_API_KEY` → `<llm-provider-key-env>`;
  `` `openrouter-free` ``, bare prose mentions, and profile filenames →
  `<llm-model>`; `llm.openrouter-free` →
  `llm`; `residual model=...` lines dropped. Generic `llm.error` text is
  preserved.
- **Tests**: `python3 -m pytest scripts/test_sanitize_erlang_review.py -v`

### `erlang-harvest-review-patterns.py`

Harvest GitHub PR **line review comments** (including closed/merged PRs) from `kilo-code-bot[bot]` (and optional other authors), cluster them into generalized themes, write a candidate report, and optionally auto-merge multi-PR themes into Erlang review pattern memory.

- **Purpose**: Keep Erlang's institutional review memory (`patterns.md`) fed from real Kilo/GitHub review history.
- **Usage**:

  ```bash
  python3 scripts/erlang-harvest-review-patterns.py [--apply] [--promote-critical]
  ```
- **Outputs**: `docs/ai-generated/code-reviews/harvest-candidates-YYYY-MM-DD.md` and, with `--apply`, appends selected bullets to `modules/ai-shared-develop/src/main/resources/skills/erlang-review/patterns.md`.
- **Prereqs**: Python 3.9+, `gh` CLI authenticated.
- **Tests**: `python3 -m pytest scripts/test_erlang_harvest_review_patterns.py -v`

### `night-queue-claim.py`

Queue-time issue claims for `night-issue-prs` (2.2.13-draft). Claims an issue
on GitHub the moment it enters a cycle's queue — the shared `in progress`
label plus a comment with a `<!-- night-claim:v1 action=claim cycle=… host=… -->`
marker — so runners on other machines skip it. State: `scratch/claims.json`.

- **Usage** (from the night worktree):

  ```bash
  python3 scripts/night-queue-claim.py init                       # new cycle id
  python3 scripts/night-queue-claim.py sweep-stale --stale-hours 24
  python3 scripts/night-queue-claim.py claim --queue scratch/decision-front.json
  python3 scripts/night-queue-claim.py release --issues 123 --reason dropped_by_triage
  python3 scripts/night-queue-claim.py release-unfinished --work-dir scratch
  python3 scripts/night-queue-claim.py release-closed   # drop label from merge-closed issues + backlog
  python3 scripts/night-queue-claim.py pre-pr-check --issues 123   # re-check before gh pr create (#7132)
  ```

- **Rules in code**: never claims assigned / closed / already-claimed issues
  (returned as `conflicts`); earliest claim comment wins a race; a release
  removes the label only when no other runner's claim is active; `claim`
  treats a label-less claim marker older than `--stale-hours` (default 24) as
  expired when no open PR covers the issue (#8697) — it posts a `scope=all`
  release marker first and then claims normally, while a marker whose issue
  still carries the `in progress` label is never expired by `claim`; the stale
  sweep skips assigned issues, issues with a covering open PR and the current
  cycle's claims. `release-closed` (#6890) releases this cycle's claims whose
  issues are now CLOSED and clears the label from every other CLOSED issue
  still carrying it (a claim on a closed issue is dead, so no live claim is
  disturbed); OPEN issues are kept. `pre-pr-check` (#7132) re-reads named
  issues immediately before `gh pr create` — CLOSED issues (or released
  claims) come back as `skip` rows (exit 3) so the Work step stands down
  instead of opening a PR for a dead issue; it is read-only and never touches
  labels, comments, or claims.json. The `.github/workflows/night-claim-cleanup.yml`
  `issues: closed` workflow does the same at close time for future merges.
- **Tests**: `python3 -m pytest scripts/test_night_queue_claim.py` (fake `gh`).

### `night-cycle-verify-gate.py`

Night cycle-verify turn-closure gate (#7019). A `cycle-verify` turn that
ends while builds still run in the background stalls the whole cycle
(no fresh `scratch/cycle-verify.json`, no Report), and sub-agent sessions
get no "background completion notice" — so the turn must finish its
gates in-turn, and the host must verify that before moving on.

- **Usage** (from the night worktree):

  ```bash
  # Host gate right after the cycle-verify task returns (exit 0 = proceed):
  python3 scripts/night-cycle-verify-gate.py check \
    --work-dir "$NIGHT_WORKTREE_PATH" --cycle-id "$NIGHT_CYCLE_ID" \
    --dispatched-at 2026-11-22T03:10:20Z \
    --output-file /tmp/cv-task-stdout.txt

  # Foreground sentinel wait INSIDE the turn (instead of &, nohup, setsid):
  python3 scripts/night-cycle-verify-gate.py wait \
    --sentinel scratch/cv-maven-chain.done --timeout 7200 --poll 15
  ```

- **Rules in code**: `check` requires BOTH the `CYCLE_VERIFY_DONE ...`
  stdout line AND `scratch/cycle-verify.json` stamping the current
  `cycle_id` with an mtime later than the dispatch instant (previous-cycle
  files are rejected as `stale_cycle_id`, pre-dispatch files as
  `stale_mtime`). Non-zero exit = re-dispatch once with an explicit
  "previous attempt returned while builds were still running" note; still
  failing = record `cycle_verify: incomplete` and run Report anyway.
  `wait` blocks in the foreground until the sentinel appears; a timeout
  is concrete blocked evidence, not a silent stall.
- **Tests**: `python3 -m pytest scripts/test_night_cycle_verify_gate.py -v` (no network).

### `gh-json.py`

`gh` JSON hygiene wrapper for night workers (#6986). gh 2.105.0 prints a
multi-line `gh event listen ...` hint to **stderr** after `gh pr view` and
related commands, so `gh ... --json ... 2>&1 | python3 -c 'json.load(...)'`
dies with `JSONDecodeError`. This wrapper forwards `gh` stdout
byte-identical, inherits stderr untouched (visible, never merged into the
JSON stream), and fails loudly with the same exit code on a non-zero `gh`
exit (`gh` missing from `PATH` is exit 127). Pure Python, so no `.cmd`
counterpart is needed.

- **Usage** (never wrap this in `2>&1` — that reintroduces the bug):

  ```bash
  python3 scripts/gh-json.py issue view 123 --json number,title,body
  python3 scripts/gh-json.py pr view 456 --json number --jq .number
  ```

- **Rule for workers**: never merge stderr into stdout (`2>&1`) when `gh`
  output is piped to a JSON parser. Use `2>/dev/null`, shape output with
  `-q`/`--jq`, or use this wrapper.
- **Tests**: `python3 -m pytest scripts/test_gh_json.py -v` (fake `gh`).
- **Shared rule**: `scripts/gh-json-hygiene.md` is the single source of
  truth (#7020 review). Every night agent/command doc that runs
  `gh --json` carries the short in-context prohibition plus a reference
  to that file (instead of a pasted copy); the five Grok prompt strings
  in `.grok/workflows/night-issue-prs.rhai` reference it the same way.
- **Reach lint**: `python3 -m pytest scripts/test_night_gh_json_hygiene.py -v`
  (no network; pins #7020 — every `gh --json` night-agent doc references
  the shared rule, and no live `2>&1 | … json` pipes remain in
  agent/rule/script files).

### `night-decision-front.py` / `night-decision-front.cmd`

Ranks the overnight implement queue from **gh JSON label/title facts** (no live
network in tests). Used by `night-issue-prs` Decision front so
Preflight/Reconcile/Triage agents are skipped when the script fills
`max_issues`.

- **Purpose**: one-per-parent product queue; skip epics, covering OPEN PRs,
  assigned / In Progress / NotSafe / migrated; emit
  peer-eligible and cluster_recommended skip signals. `qa task` / `QA (#N)`
  tickets are ordinary implement candidates when unassigned.
- **Usage**:

  ```bash
  python3 scripts/night-decision-front.py \
    --issues scratch/issues-raw.json \
    --prs scratch/prs-open.json \
    --merged-prs scratch/merged.json \
    --alerts scratch/alerts.json \
    --out scratch/decision-front.json \
    --max-issues 3
  # Windows: scripts\night-decision-front.cmd ...
  ```

  `--alerts` is `gh api code-scanning/alerts` output (open alerts; merge
  paginated pages with `jq -s 'add'`). Omit it when the fetch fails:
  `open_alert_count` becomes `-1` (unknown, Security audit runs fail-open).
  Never pass a faked empty list — a missing inventory is unknown, not zero.

- **Hard rules in code**: deterministic label rules only; covering PR from `Fixes #N` / `issue-N`
  branch; already-shipped issues routed out via merged-PR `Fixes #N` (`--merged-prs`,
  `already_merged_via#PR` — close still gated on evidence);
  at most one implement item per parent; p7/p8 only in `--low-slots`;
  `qa task` / `QA (#N)` tickets queue as ordinary implement candidates when
  unassigned (agents do QA work; assigned ones stay out);
  debt rotation is cross-tier exclusion + win-cooldown (`--debt-exclude` /
  `--debt-seated`, windowed host input so entries age out, `--debt-seed` nightly).
- **Tests**: `python3 scripts/test_night_decision_front.py`

### `write-preflight.py`

Builds a canonical `scratch/preflight.json` from files (no live `gh`) for
the `night-issue-prs` skipped-preflight path (decision-front
`signals_complete`). Replaces hand-rolled `jq --arg` writes that exceed
`ARG_MAX` on large backlogs and truncate the file to 0 bytes.

- **Usage**:

  ```bash
  python3 scripts/write-preflight.py \
    --inventory scratch/issues-raw.json \
    --decision-front scratch/decision-front.json \
    --alerts scratch/alerts.json \
    --allowed-authors "login1,login2" \
    --out scratch/preflight.json
  ```

  All inputs except `--inventory`/`--out` are optional (fail-open). A
  missing alert feed omits `open_alert_count` (unknown, not zero).

- **Output**: Phase 2G shape — `issues_compact` as an ARRAY of flag
  objects (`NotSafe` / `Destructive` / `InProgress` / `Maintainer` /
  `LargeI18n`), which `reconcile` consumes. `Destructive` is always false
  offline (no bodies fetched); Triage must still apply its safety matrix.
- **Tests**: `python3 -m pytest scripts/test_write_preflight.py -v`

### Other scripts in this directory

Each entry below has been ported to cross-platform Python 3.9+ with pytest coverage under `scripts/test_<name>.py`.

- `authenticate-sigstore.py` — Sigstore OIDC token retrieval + cache. Test: `test_authenticate_sigstore.py`.
- `gh-preflight.py` — pre-flight checks for `gh` CLI usage. Test: `test_gh_preflight.py`.
- `hot-deploy-local.py` — local hot-deploy helper for the CMS (jar modules + webui). Test: `test_hot_deploy_local.py`. H2 QA SPA copy (entry + hashed chunks, not host-install) is `docker/scripts/hot-deploy-webui-modern.py` / `perc-devctl.py qa-deploy-webui` (#3893 / #3948 / #4141 / #4123; refuses bundles missing quoted `object-storage`, `rss-atom`, `icalendar`, `sitemap-xml`, and `developer-am-new`).
- `resolve-conflicts.py` — git conflict resolution helper (ours / theirs / manual). Test: `test_resolve_conflicts.py`.
- `verify-no-finder-jsp-references.py` — CI-gate artifact-grep for spec 992 / FR-019a (modern Track B shell, hard-cut in PR #1390). Test: `test_verify_no_finder_jsp_references.py`.
- `verify-no-jqplot-vendor-refs.py` — CI-gate guard that the removed jqplot vendor library stays gone. Test: `test_verify_no_jqplot_vendor_refs.py`.
- `verify-no-cadf-legacy-auditlog.py` — Phase 2c (#2675) grep gate: `modules/jcadf-master` stays gone; no `com.ibm.cadf` / `com.percussion.auditlog` in production Java/POMs (docs/specs may still mention CADF historically). Test: `test_verify_no_cadf_legacy_auditlog.py`. Run: `python3 scripts/verify-no-cadf-legacy-auditlog.py` (Windows: `python scripts\verify-no-cadf-legacy-auditlog.py`).
- `verify-no-bare-ipsobjectstoreerrors.py` — Phase 2b (#3143 / parent #2616) freeze gate: no **new** bare production `IPSObjectStoreErrors` imports / `implements` / qualified constant uses outside an explicit allow-list (interface + utils `ObjectStoreErrorCode` bridge only; residual production list empty after #3175/#3176/#3177 — Desktop CX, Design ACL, deployer, LockManager, Handler retypes landed). Tests and comment-only mentions are ignored. Test: `test_verify_no_bare_ipsobjectstoreerrors.py`. Run: `python3 scripts/verify-no-bare-ipsobjectstoreerrors.py` (Windows: `python scripts\verify-no-bare-ipsobjectstoreerrors.py`); `--list-allowlist` prints residual paths.
- `verify-no-bare-ipserrors.py` — Phase 2b (#3586 / parent #2616) freeze gate for **remaining** `IPS*Errors` families (`IPSWebserviceErrors`, `IPSTransformationErrors`, plus other live catalogs under `system/` and `modules/`). Fails on **new** bare production call-sites outside an explicit allow-list: interface files named `IPS*Errors.java`, typed `*ErrorCodes.java` / `*ErrorCode.java` bridges, and exact residual paths in `ipserrors-residual-allowlist.txt` (sitemanage leftovers converted in #3584/#3846; system/services leftovers in #3847; servlet/WebDAV leftovers in #3848; webservices/transformation leftover call sites in #3585; leftover system/webservices SOAP/ws in #3861; leftover system/src/main cms builders in #3882; leftover cms handlers in #3883; leftover cms.objectstore + client in #3884; leftover cms.objectstore.server in #3900; leftover extensions-main in #3756/#3938; leftover system/src/main com.percussion.data (+ macro/vfs) in #3939; leftover system/src/main com.percussion.mail in #4017; leftover system/src/main com.percussion.cx in #4013; leftover IPSServerErrors DTD/workflow/relationship/date/CMS in #4142; leftover PSServer/handlers/parsers/console in #4150; leftover system/server command/cache/actions/clone/compare/config in #4153; leftover system search IPSSearchErrors in #4155; leftover system/src/main relationship.effect in #4156; leftover system install JDBC table-factory in #4157; leftover servletutils PSTomcatUtils in #4195; leftover PSDtdTree IPSXmlErrors in #4197; system server core leftovers in #4262; leftover system server webservices handlers in #4263; leftover modules+misc system in #4264; leftover Testing Extensions in #4337; leftover Tools/RxFix in #4339; leftover Testing/cms HttpItemCopier in #4338; leftover sitemanage apibridge SlotRelationshipAdaptor in #4881 — residual allow-list empty after #4881; deployer catalog/client #3739, server/handlers #3740, PSDeployJexlUtils #4196). `IPSObjectStoreErrors` stays on the sibling #3143 gate. Tests and comment-only mentions are ignored. Do **not** add directory prefixes — a new file under the same tree must fail until it is listed with an issue link. Test: `test_verify_no_bare_ipserrors.py`. Run: `python3 scripts/verify-no-bare-ipserrors.py` (Windows: `python scripts\verify-no-bare-ipserrors.py`); `--list-allowlist` prints residual paths; `--dump-residuals` reprints current production leftovers for allow-list maintenance.
- `verify-codeql-analyzer-of-record.py` — asserts the advanced CodeQL workflow + config + playbook are in place and that the default-setup is `not-configured`. Test: `test_verify_codeql_analyzer_of_record.py`.
- `verify-signed-commits.py` — pre-push gate for the night-issue-prs work + follow-up paths (#6809): `check` fails when any commit in `<base>..<head>` (default `origin/main..HEAD`) has a placeholder/unattributed author/committer or no valid (`G`) signature, so the `required_signatures` ruleset can never block a merge; `ensure-identity` fails when the effective git identity would produce unattributed/unsigned commits, and `--apply-from <work-repo>` installs the work step's identity/signing config before rebasing (`git rebase --gpg-sign`) or committing (`git commit -S`). Test: `test_verify_signed_commits.py`. Run: `python3 scripts/verify-signed-commits.py check` (Windows: `python scripts\verify-signed-commits.py check`). Wired into CI on every PR (no path filter — the gate inspects commits, not files) by `.github/workflows/signed-commits.yml` (#6855): full-history checkout, gate behavioral suite as a hard step, live `check --base "origin/${{ github.base_ref }}"` as an advisory step (CI runners carry no signer keyrings, so `required_signatures` stays the merge blocker). Contract: `test_signed_commits_workflow.py`.

### `004-zero-code-scanning-alerts` workflow scripts

All converted to cross-platform Python 3.9+ (US2). All run from the repo root.

|           Python script           |                                                                                                       Purpose                                                                                                       | Spec ref |
|-----------------------------------|---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|----------|
| `filter-stale-alerts.py`          | Filter out alerts whose file path is no longer in `git ls-files`; write the stale rows to `alerts-stale-cache.md` for audit. Invoked automatically by `fetch-gh-code-scanning-alerts.py` at the end of every fetch. | T007b    |
| `verify-triage-inventory.py`      | CI-lite check on `triage.md`: row count == open-alert count, every `false-positive`/`accepted-risk` row has non-empty `notes`, every `module_owner` is a path under `AGENTS.md`.                                    | T012     |
| `verify-distribution-archive.py`  | Rebuild `modules/perc-distribution-tree` (and `modules/perc-packages`) and assert none of the files listed in `tmp/gh-codeql-alerts/removed-files.txt` appear in the resulting JARs or `.ppkg` installer.           | T019     |
| `verify-valid-fixes.py`           | Assert every `triage.md` row with `disposition == valid` has a non-empty `linked_pr`.                                                                                                                               | T035     |
| `verify-suppressions.py`          | For every row in `suppressions.md`, require closure evidence in `justification` (code-scanning dismissal reason/URL or code-rewrite ref — a `// codeql[…]` comment alone never closes an alert, issue #6823); every concretely cited file must exist; `mkd-` rows must carry their `mkd-code-review[…]` marker. | T064 |
| `verify-pr-review-resolution.py`  | For every `linked_pr` in `triage.md`, query `gh pr view --json reviewThreads` and fail if any thread has `isResolved: false` (Constitution IX, `SC-007`).                                                           | T078b    |
| `verify-codeql-drained.py`          | For one PR, decide whether its CodeQL surface is drained: CodeQL check runs green on the head SHA **and** no open code-scanning alerts at the PR's files (alerts are scoped to `refs/pull/<N>/merge`, so PR-introduced alerts are visible and pre-existing main alerts are not flagged). A `// codeql[…]` comment alone never drains (issue #6784). Exit 0 drained / 1 not drained / 2 prerequisite. Test: `test_verify_codeql_drained.py`. Run before marking a CodeQL review thread `merged_blocker_drained`. | #6784    |
| `test-verify-triage-inventory.py` | Self-test for `verify-triage-inventory.py` against `scripts/test-fixtures/triage-good.md` and `triage-bad.md`.                                                                                                      | T013     |

#### Usage

```sh
# Re-fetch and re-triage (weekly cadence per the alerts dir README).
python3 scripts/fetch-gh-code-scanning-alerts.py --repo intersoftdatalabs-in/percussioncms

# Pre-merge gates (run before merging a closing PR).
python3 scripts/verify-triage-inventory.py
python3 scripts/verify-valid-fixes.py
python3 scripts/verify-suppressions.py
python3 scripts/verify-distribution-archive.py
python3 scripts/verify-pr-review-resolution.py
# CodeQL-thread drain gate (issue #6784): run per PR before marking drained.
python3 scripts/verify-codeql-drained.py --pr-number <N>
```

#### Test fixtures

`scripts/test-fixtures/triage-{good,bad}.md` are minimal 4-row triage inventories used by `test-verify-triage-inventory.py`. Companion `scripts/test-fixtures/alerts-{good,bad}.md` files provide the alerts.md content for the row-count check. The "bad" fixture exercises the empty-notes and unknown-module_owner failure modes; the "good" fixture is the expected clean state.

### `release-audit/` package

Cross-platform Python port of the v8.1.x → 8.2 migration audit pipeline (spec 005-migrate-8.1.7-changes). Replaces the previous bash `release-audit.sh` + `lib/*.sh` + `tests/test_*.sh` layout with a Python package (`scripts/release-audit/*.py` + `scripts/release-audit/tests/*.py`).

- **Usage**:

  ```bash
  python3 scripts/release-audit/__main__.py --help
  python3 scripts/release-audit/__main__.py --from-tag v8.1.6 --to-tag v8.1.7 \
      --target-branch development --output-dir ./tmp/release-audit/v8.1.6..v8.1.7
  ```
- **Subcommands**: `inventory`, `verdicts`, `backlog`, `report`, `port`, `all` (default).
- **Tests**: `python3 -m pytest scripts/release-audit/tests/ -v`
- **Note**: The directory name `release-audit/` contains a dash, which Python cannot import as a package name. Users invoke the entry point by file path (`python3 scripts/release-audit/__main__.py`) rather than via `python -m release_audit`.

## Conventions

- **Cross-platform Python only.** All scripts in this directory are Python 3.9+ per spec 994 FR-001. The legacy "Windows users run the `.cmd` counterpart" guidance has been retired (FR-011).
- **Stdlib only at runtime.** No third-party imports beyond pytest (which is declared in `scripts/requirements-dev.txt`, FR-006).
- **`pathlib.Path` everywhere.** No hardcoded `/` or `\\` separators in filesystem paths (FR-007; root AGENTS.md Cross-Platform File I/O & Paths).
- **`subprocess.run([...], shell=False, check=False, timeout=N)`** for every external invocation (FR-008). Never `shell=True`, `os.system`, `bash -c`, `cmd /c`.
- **Colocated pytest module** (`test_<name>.py`) per script (FR-009). Tests invoke scripts via `subprocess.run([sys.executable, str(script_path), ...])` per R4.
- **`## Behavioral Notes`** section in every script's module docstring enumerating deviations from the shell original (FR-009b).
- **`logging.getLogger(__name__)`** with format `%(asctime)s %(levelname)s %(message)s`.
- **Scripts MUST NOT write to `%TEMP%` or `$TMPDIR`**; use `./tmp` for scratch.
- **Scripts MUST NOT invent third-party APIs or extension points** — see root AGENTS.md "Evidence Over Invention".

