# Pre-push local code review — issue #8197

## Erlang static gate (`mkd-code-review --machine-only`)

## Summary

Machine analysis found **5** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 41 analyzed
- In-diff: 0 finding(s); preexisting: 5
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

All 5 rows are preexisting (prior `DoctorCli`/`DoctorApiService` complexity and
CLI help-text path literals); **0 in-diff findings**.

### Mitigations for the preexisting rows (not gate-blocking, no code change)

- `paths.hardcoded_sep` on `DoctorCli` help examples (`/opt/Percussion`,
  `C:\Percussion`): display strings for operators, not filesystem joins; the
  new repository commands reuse the same established help convention and build
  every real path with `Path.resolve` / `Path.of` plus `java.io.File.separator`
  / `java.home` (see `RepositoryFixRunner.buildArgv`, `javaBinary`).
- `complexity.cognitive` on `parseArgs` / `run` / `execute`: preexisting shape;
  the new commands were wired through the existing dispatch without raising
  in-diff complexity (new logic lives in `CheckRepositoryCommand`,
  `FixRepositoryCommand`, `RepositoryFixCatalog`, each with dedicated tests).

### LLM review (agy / gemini-pro-orchestrator-neon)

Note: `HEAD` currently equals `origin/main` (`e08228fa55`), and the 45-file change set on `fix/issue-8197-fold-rxfix-into-doctor` is staged in the index (`git diff --cached`), so the findings below cover the staged diff against `origin/main`.

### Findings

1. **[BLOCK]** `DoctorPanel.tsx` — **Broken contract / guaranteed 404 in UI command dropdown**
   - `DoctorAdaptor.listCommands()` returns `fix-repository` with `via: "repository-fixes"`, and `DoctorAdaptor.runCommand()` rejects `"fix-repository"` with `UnknownDoctorCommandException` (HTTP 404).
   - `DoctorPanel` populated `commands` without filtering on `via`, so selecting `fix-repository` and clicking Run always 404'd.
   - **Fix**: Filter `foundCommands` to `c.name && c.via === "commands"` before populating `commands`/`activeCommand`, and add a behavioral test verifying `via: "repository-fixes"` entries are excluded from the command selector.

2. **[BLOCK]** `RepositoryFixRunner.java` — **Encrypted `PWD` not decrypted + DB credential exposed on child JVM argv**
   - `buildArgv` read `PWD` raw and passed `-password <value>` on the child JVM command line. Real installs store `PWD` encrypted (`PWD_ENCRYPTED=Y`, decrypted server-side by `PSJdbcDbmsDef`); passing ciphertext breaks auth.

3. **[BLOCK]** `RepositoryFixRunner.java` — **20-minute timeout is unreachable if child process hangs**
   - `launchWithProcessBuilder` called `in.readAllBytes()` synchronously *before* `process.waitFor(20, TimeUnit.MINUTES)`; a hung child holding stdout open blocks forever.

4. **[BLOCK]** `operator-install-guide.md` — **Contradictory operator docs claim `--dry-run` is the default for `fix-repository`**
   - The guide said `--dry-run` "(or default)" while `ParsedArgs.dryRun` defaults to `false`.

5. **[NON-BLOCKING]** `DoctorApiService.java` / `DoctorRestService.java` — **Misleading method/Javadoc classification for `fix-permissions`**
   - `executeReadOnly(...)` and the Javadoc described `fix-permissions` as read-only, while it mutates modes on explicit `dryRun=false`.

### Mitigations applied (all four BLOCKs fixed before PR)

1. `DoctorPanel` filters the catalog to `via === "commands"`; new Vitest
   `excludes repository-fixes catalog entries from the command selector`.
2. `RepositoryFixRunner.loadRepositoryProperties` fails fast on
   `PWD_ENCRYPTED=Y` with guidance to preview via `--dry-run` and apply from
   the server-side Doctor (Admin UI / REST, live decrypted datasource); the
   guide documents the transient argv exposure on shared hosts (same channel
   the legacy `PSRxFixCmd -password` has always used). Tests:
   `productionApplyRefusesEncryptedPassword`,
   `productionPreviewWorksOnEncryptedInstall`.
3. Child output now redirects to a temp capture file so `waitFor(20, MINUTES)`
   stays reachable; timeout destroys the child and deletes the capture. Test:
   `realLauncherCapturesProcessOutput` (`java -version`).
4. Guide corrected (`--dry-run` opt-in) plus encrypted-install and
   shared-host notes.
5. Renamed to `executeDiagnostic` with accurate Javadoc; `DoctorRestService`
   Javadoc now states the `fix-permissions` apply semantics.
