# Issue #8932 DeveloperUi Batch 4 (C) non-en backfill — Erlang pre-push review

Branch `fix/issue-8932-developerui-batch4-c` vs `origin/main`. Work seat model `deepseek-v4.1-flash` ran the review itself via the skill CLI (no nested subagent, no Ollama), per night-issue-prs Work contract.

## mkd-code-review (machine-only, gate advisory)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 1 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

LLM stage skipped by `--machine-only` per operator direction (no local Ollama); the independent LLM review below was run via Codex instead.

### Codex review

No actionable correctness defects were found in the translation backfill or accompanying tests. The focused PSDeveloperMessagesTmxParityTest suite passed all 20 tests; the full module build was not run.

## Diff audit (Work seat)

- 570 Batch 4 C missing-all-21 keys back-filled across all 21 ship-matrix
  locales: +11,970 non-blank TUVs added; all 666 C Developer keys now carry
  all 21 locales (0 gaps); the 96 C keys already complete on `origin/main`
  are left untouched and excluded from the backfill guards; the exact 570
  backfilled scope is asserted against the 96-key exclusion set.
- Protected-token sweep on all 570 keys: embedded executable literals,
  FQN/path tokens, URLs, dotted/underscore/camel identifiers, code
  literals, MessageFormat placeholders, generic ALLCAPS acronyms, code ids
  (`UPD-02`/`UPD-03`/`UI-01`) and numbers stay byte-identical in every
  locale; only surrounding prose is translated.
- Special-segment handling: pinned `cms` datasource-id placeholder and
  `Content-Disposition` header (both exact `en-us` copies), `PSXApplication`,
  `href`, choice pipe-row `label|value|seq` + `|`, conditional examples
  (`sys_title <> ""`, `ext:FQN`, `ref:name`, `ref:`), config `'..'`;
  reused shipped peer terminology for `Catalog`, `Custom...` and
  `Child sets`; disambiguated wrong-sense MT for `Clearing…` (`Emptying…`),
  `fail closed` (`deny requests`), `blank URL` (`empty URL`),
  `Condition`/`Condition rule` (`Rule condition`), `Cookie` (`HTTP cookie`
  + standard web-cookie terms), `Check host` (`Check HTTP host`),
  `Collapse` (`Collapse node`), `Command` (`Menu command`),
  `Clear description*` (`Remove description*`), `Custom order`
  (`Custom sort order`), `Child menus`/`Children` (`Submenus`),
  `Child composition`/`Child list` (`Submenu *`), `Child set name`
  (`Child field set name`), and conditional `Extension` wording in
  fr/ja/zh; prose slash compounds (`AND/OR`, `Blank/repository`,
  `Packaged/system`, `add/delete`, `date/number/currency`, `name/value`,
  `user/standard`, `variable/operator/value`) translate naturally.
- `zh-tw` derived from `zh-cn` with OpenCC `s2tw` (+ `發佈`→`發布`,
  `隻讀`→`唯讀`); `lou` seeded offline via `i18n_lou_draft.py` draft seed
  (existing residual #8942 tracks lou draft English copies).
- `i18n_translate.json`: +11,113 cache entries added, 1 shared entry updated
  (`Custom...` ru to the standard adjective sense `Пользовательский...`);
  shared entries for Community zh-tw, Create folder zh-tw and Catalog it
  are kept aligned with the existing CmsUi/SystemResources peers while the
  new Developer `Catalog` it ships the noun `Catalogo`.
- Extends `PSDeveloperMessagesTmxParityTest` with #8932 Batch 4 guards:
  21-locale non-blank coverage (666 C keys; assert exactly 570 backfilled),
  boundary-aware embedded-literal preservation (68 keys), MessageFormat
  placeholder parity (7 keys), and pinned syntax/identity guards
  (`cms`/`Content-Disposition` verbatim, choice pipe count = 3, conditional
  examples, config `'..'`, `PSXApplication`, 3 `href` keys).
- Standalone JDK 25 `cd modules/perc-i18n && ../../mvnw clean package`:
  BUILD SUCCESS, Tests run: 215, Failures: 0, Errors: 0, Skipped: 0
  (`PSDeveloperMessagesTmxParityTest` 20/20, `PSTmxCatalogIntegrityTest`
  6/6, `PSZhTwTraditionalTmxTest` 3/3). Issue verification
  `cd modules/perc-i18n && ../../mvnw clean test -Dtest='PSTmxCatalogIntegrityTest,*Tmx*Test'`:
  BUILD SUCCESS, Tests run: 178, Failures: 0, Errors: 0, Skipped: 0.
  Only pre-existing javadoc warnings on untouched
  `PSLocaleCodeMigrator`/`PSLocaleCodeRewrite`.
- `product-docs`: N/A (translation catalog backfill only; no UX/API/operator
  behavior change). C5: N/A (no WebUI product screen change).
