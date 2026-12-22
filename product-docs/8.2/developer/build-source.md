---
id: developer-build-source
title: Build from source
description: Build Percussion CMS 8.2 and product-docs from the monorepo
version: "8.2"
order: 54
tags: [developer, build]
---

# Build from source

Instructions for developers building Percussion CMS 8.2 from this monorepo.
The supported build line is the **`main`** branch (JDK 25); the Java 8
maintenance line lives in the separate `percussioncms-java8` repository and
is not built from this tree.

## Prerequisites

| Tool | Notes |
|------|--------|
| **JDK 25** | `JAVA_HOME` must point at JDK 25 (root `pom.xml` pins `java.version=25`). A JDK 8/11/17 `JAVA_HOME` fails the build with release-version errors — check `java -version` in the same shell that runs Maven. |
| **Maven wrapper** | Use the repo-root `mvnw` / `mvnw.cmd` (Maven `[3.6,)` via the wrapper; do not require a global Maven version fight). Run it from the module directory so the wrapper path is relative to that module's depth. |
| **Git** | Clone `intersoftdatalabs-in/percussioncms`; the wrapper and all `scripts/*.sh` / `scripts/*.bat` entry points ship in-tree. |
| **Node.js 26 LTS** | Required for WebUI / Node-based modules (`WebUI` frontend, `perc-common-ui-bundle`) when those modules are built. Version is centralized as `<node.version>` (`v26.14.0`) in root `pom.xml`; `frontend-maven-plugin` (2.0.2) downloads it automatically on Linux, Windows, and macOS — you do not need a matching system Node except to run Vitest/Playwright directly (see below). |
| **Docker (optional)** | Only for QA mode: `python docker/scripts/perc-devctl.py qa-up` builds a one-shot H2 CMS cell and prints its URL. Not needed for compile/unit-test work. |
| **Windows long paths** | Enable long path support when building Node-heavy modules on Windows, and run the `.bat` / `.cmd` entry points from `cmd` (not PowerShell alias shadowing of `mvnw`). |

Shell parity: every Unix entry point below has a Windows counterpart
(`mvnw.cmd`, `scripts\build-cms-docs.bat`, `scripts\ci-smoke-product-docs.bat`).
Prefer the checked-in scripts over hand-rolled equivalents so Linux, Windows,
and macOS builds take the same steps.

## Choose the build scope

Full monorepo builds are large and slow. Pick the smallest scope that proves
your change, and widen only when a gate below requires it:

| Scope | When | Command shape |
|-------|------|---------------|
| **Standalone module** (default) | 1 leaf module changed, no downstream reactor dependents | `cd <module>` then `../mvnw clean install` (adjust `../` by depth) |
| **Producer → consumer** | Two changed modules where B depends on A | Install A standalone first, then B, so B resolves the fresh `8.2.0-SNAPSHOT` from the local repo |
| **Root reactor (justified only)** | Parent `pom.xml` / `dependencyManagement` change, types moved across modules, packaging/distribution modules, or a stale installed SNAPSHOT cannot be fixed by installing the producer first | `./mvnw -pl <modules> -am package` from the repo root — justify the reactor in the PR body |

Never use `-DskipTests` / `-Dmaven.test.skip` to green-wash a build: the
gate is a real compile **plus** passing tests, with no new warnings on the
modules you own. For day-to-day PR work, an affected-scope run
(`package -Dtest=<affected classes> -Dsurefire.failIfNoSpecifiedTests=false`;
Vitest: the affected spec files) is the per-change evidence, and the full
module suite re-runs on the integration tip before the cycle closes. Shared
Spring/CXF contexts, component-scanned beans, DI wiring, static shared
state, and `rest`/sitemanage adaptor interfaces keep **full** per-module
suites — a focused `-Dtest` alone is not sufficient there.

## Full reactor build

```bash
# Linux / macOS
./mvnw clean install

# Windows
mvnw.cmd clean install
```

## Standalone module builds

```bash
cd rest
../mvnw clean install
```

```bat
cd projects\sitemanage
..\..\mvnw.cmd clean install
```

Build producers before consumers when both change (install the upstream
SNAPSHOT first). The two most common producer→consumer pairs are
`rest` → `projects/sitemanage` (the `IXxxAdaptor` interfaces live in `rest`;
their implementations live in `sitemanage` — never reverse the dependency)
and `system/objectstore` → `modules/perc-toolkit`.

### WebUI frontend tests (no Maven)

Vitest runs directly under Node when `WebUI/node_modules` is present
(`npm ci` in `WebUI/` installs it):

```bash
cd WebUI
npm test -- api/developer   # one affected directory, as in issue #8902
npx vitest run src/test/ts/api/developer/designGapsFallbacks.test.ts
```

`npm test` is `vitest run`; pass file or directory filters after `--` to
scope a run. UI *screen* changes additionally need the live Playwright proof
(QA mode below) — Vitest alone does not prove a browser flow.

## Product docs build

<a id="product-docs-build"></a>

The Virtual Site under `product-docs/` is built from the repo root after
`system` compiles successfully:

```bat
scripts\build-cms-docs.bat
```

```bash
scripts/build-cms-docs.sh
```

Optional arguments: `[siteRoot] [outputRoot]`. Defaults:

- site root: `product-docs/`
- output: `tmp/product-docs-site/`

The CLI exits non-zero if link checks fail (missing `id:` targets or broken
relative `.md` links). For a CI-equivalent smoke that also asserts the
default versioned index was emitted, run:

```bash
bash scripts/ci-smoke-product-docs.sh
```

The smoke (issue #2704) rebuilds into a fresh output root, writes a
`.ci-smoke-meta.txt` marker, and exits 0 only when
`<outputRoot>/8.2/index.html` exists. Keep frontmatter `id:` values stable
when editing pages — other pages link by `id:`, so renaming an id breaks
every inbound link and fails this smoke.

## QA mode (live CMS cell, optional)

For UI verification against a real server, use the all-in-docker H2 cell
instead of a local install:

```bash
python docker/scripts/perc-devctl.py qa-up      # one-shot CMS on H2
python docker/scripts/perc-devctl.py qa-health  # poll until HEALTH
# ... run surface-filtered Playwright against TEST_CMS_URL ...
python docker/scripts/perc-devctl.py qa-down    # destroy the cell(s)
```

After any hot-deploy / Jetty restart, run `qa-health` again before trusting
HTTP probes — and never HTTP-poll `/Rhythmyx/login` when `server.log`
already shows `Failed startup of context`.

## Troubleshooting

| Symptom | Likely cause | Fix |
|---------|--------------|-----|
| `invalid target release: 25` / enforcer failures | `JAVA_HOME` is not JDK 25 in this shell | Point `JAVA_HOME` at JDK 25 and re-run from a fresh shell |
| Downstream module compiles against stale types | Producer SNAPSHOT not installed, or an old jar in `~/.m2` | Install the producer standalone first; use a root reactor `package` only when that cannot fix it |
| `ApplicationContext failure threshold` cascade in one module suite | One root bean/wiring failure earlier in the log — sibling failures are fallout | Read the **first** failure (`No qualifying bean`, wrong stubbed type, …), fix that, then re-run the module suite |
| Windows: file-not-found / path-too-long in Node modules | Long paths disabled | Enable Windows long-path support, or build the module on a shorter path |
| Docs build fails on a link check | Broken `id:` target or relative `.md` link | Fix the link (or restore the `id:`); re-run `bash scripts/ci-smoke-product-docs.sh` |

## Contribution basics

- Follow root `AGENTS.md` / `CONTRIBUTING.md` for process gates.
- Add or update unit tests with code changes.
- Keep documentation under `product-docs/` in lockstep with product features when operators need it.
- Open PRs against **`main`** for the active 8.2 line.

## Related

- [Installation Overview](id:install-overview)
- [Virtual Sites](id:developer-virtual-sites)
- [REST API](id:developer-rest)
- [Extensions & packages](id:developer-extensions)
- [Product page packages](id:developer-page-packages)
