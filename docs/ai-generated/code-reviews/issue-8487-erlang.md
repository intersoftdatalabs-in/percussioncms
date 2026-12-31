# Issue #8487 final batch-B slice — Erlang pre-push review

Branch `fix/issue-8487-explorer-batch-b-181-240` vs `origin/main` (d22643aeab). Work seat 1
(model `muse-ember-1.1`, cycle stonemonkey-20261230T205404Z) ran the review itself via the
skill CLI (no nested subagent, no Ollama), per night-issue-prs Work contract. This change
absorbs the completed, previously un-PR'd work from branch
`fix/issue-8487-explorer-batch-b-i18n` (9 commits: final all-keys backfill + takedown/staging/
check-in semantic copy-edit rounds) by cherry-pick onto current `origin/main` in the assigned
lane; the superseded branch remains checked out in its stale Dec-29 lane worktree for the host
sweep to retire. The stuck cache conflict during absorption was union-resolved with
`resolve_i18n_cache_conflicts.py` (0 collisions except 2 round-5 copy-edit keys, taken from the
incoming side).

## mkd-code-review (machine-only, gate advisory)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 4 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

LLM stage skipped by `--machine-only` per operator direction (no local Ollama). Codex was
attempted first and hit its usage limit (`codex review` exit 1, quota), so the `agy`
(`gemini-helium-low`) fallback ran per contract.

### LLM review (agy / gemini-helium-low)

`no actionable regressions`

### Verification summary
- **Diff scope**: `origin/main...HEAD` (9 commits, 6 files under `modules/perc-i18n/` and `docs/ai-generated/code-reviews/issue-8487-erlang.md`).
- **TMX & cache integrity**: [CmsUi.tmx](modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx) parses as well-formed XML (6,429 `<tu>` entries); [i18n_translate.json](modules/perc-i18n/scripts/cache/i18n_translate.json) parses as valid JSON (173,580 entries); 0 placeholder mismatches found across all `perc.ui.explorer@*` TUs.
- **Test updates**:
  - [PSCmsUiHebrewPropertySenseTmxTest.java](modules/perc-i18n/src/test/java/com/percussion/i18n/PSCmsUiHebrewPropertySenseTmxTest.java#L73-L86): justify-documented allowlist entry for the `asset` + `properties` source string.
  - [PSCrossNamespaceVariantTmxParityTest.java](modules/perc-i18n/src/test/java/com/percussion/i18n/PSCrossNamespaceVariantTmxParityTest.java#L102-L125): expected-count updates (`Content` `hi` 8→9, `Remove` `te`/`zh-tw` 10→11, `Removed` `hi` 2→3) match the added `perc.ui.explorer@*` segments.
  - [PSExplorerMessagesTmxParityTest.java](modules/perc-i18n/src/test/java/com/percussion/i18n/PSExplorerMessagesTmxParityTest.java): adds semantic copy-edit sense pins and corresponding cache-agreement tests for the TMX updates.
- **Review doc**: [issue-8487-erlang.md](docs/ai-generated/code-reviews/issue-8487-erlang.md#L50-L81) records the machine-only pre-push check (0 findings).

*(No code edits made; no Maven suite re-run during this read-only diff review.)*

## Independent diff audit (Work seat)

- Scope: every remaining `perc.ui.explorer@` key in `CmsUi.tmx` (1,135 total) now carries
  non-blank segments in all ten batch-B locales (ar, bn, he, hi, ja-jp, ru, te, uk, zh-cn,
  zh-tw): 0 missing in every locale (11,350 cells checked), vs ar 812 / bn 859 / he 812 /
  hi 845 / ja-jp 812 / ru 811 / te 857 / uk 812 / zh-cn 812 / zh-tw 816 missing before this
  slice. Inserted via `i18n_translate_direct.py --tuid-prefix perc.ui.explorer@ --batch-size 25`
  per locale (serialized, cache-resumable); zh-tw derived from zh-cn via OpenCC `s2tw`.
- Placeholder parity: independent scan of all 11,350 batch-B cells — 0 blank, 0 `Ellipsis`
  placeholder mismatches vs `en-us`. zh-tw identical to zh-cn in only 70 cells (no
  simplified/traditional distinction); Traditional characters verified by
  `PSZhTwTraditionalTmxTest`.
- Tests: `PSExplorerMessagesTmxParityTest` gains full-matrix non-blank + placeholder coverage
  for every explorer key plus semantic copy-edit sense pins with cache-agreement guards;
  `PSCrossNamespaceVariantTmxParityTest` counts updated deliberately (Content hi 8->9,
  Removed hi 2->3, Remove te/zh-tw 10->11); `PSCmsUiHebrewPropertySenseTmxTest` allowlist
  attests the one explorer key whose Hebrew render uses the asset sense.
- Build (JDK 25): `cd modules/perc-i18n && JAVA_HOME=/usr/lib/jvm/java-25-openjdk ../../mvnw -B package`
  → BUILD SUCCESS, Tests run: 392, Failures: 0, Errors: 0, Skipped: 0 (full module suite;
  TMX is a shared resource so no tiering).
- Product-docs: N/A (translation data backfill only; no behavior, screen, API, or config
  change). C5: N/A (no WebUI/browser surface touched).

## Erlang-fix rebase addendum (cycle stonemonkey-20261230T205404Z, PR #9671)

Erlang BLOCK (review on head `221530b86b49`) was conflict-only vs then-current `main`:
`CmsUi.tmx` + `scripts/cache/i18n_translate.json`. Fix seat (erlang-fix, `muse-ember-1.1`)
rebased `fix/issue-8487-explorer-batch-b-181-240` onto fresh `origin/main` `44cd793bb4`
(#9696; includes #9684/#9689/#9686/#9679/#9674 TMX siblings) in a disposable worktree:

- **TMX union**: 6,460 TUs = current `main` exactly (0 main TUs missing, 0 extra). All
  main-added TUs preserved (17 configcatalog, 11 assembly, 2 design.modern, 2 explorer).
  All 1,135 seat-1 explorer TUs' batch-B cells preserved verbatim for the 1,134 surviving
  keys (0 cells changed); the one exception is `perc.ui.explorer@Custom URL views cannot be
  run from Explorer`, deleted on `main` by #9679 as a proven-dead key removed from
  `messages.ts` — deletion honored, not resurrected. The 2 explorer TUs #9679 added
  (`Open in Views`, `Custom URL views are managed from Developer Views`, en-us+lou only on
  main) were backfilled in all ten batch-B locales via `i18n_translate_direct.py`
  (zh-tw derived from zh-cn via OpenCC `s2tw`), so the all-explorer invariant holds on
  the union: 1,136 explorer TUs × 10 locales = 11,360 cells, **0 missing/blank, 0 sorted
  placeholder mismatches**; zh-tw identical to zh-cn in 70 cells (unchanged), new TUs
  Traditional (`視圖`/`自定義`). Cache union via `resolve_i18n_cache_conflicts.py`
  (173,980 entries; copy-edit collisions taken from the replayed-commit side).
- **Parity pins recomputed on the live union** (no blind copy): `PSCrossNamespaceVariantTmxParityTest`
  counts match exactly as pinned (Content `hi`=9, Remove `te`/`zh-tw`=11, Removed `hi`=3;
  all other adjudicated groups also match), so no pin change was needed there;
  `PSCmsUiHebrewPropertySenseTmxTest` allowlist entry unchanged and green.
- **Main-side defects exposed by the rebase** (verified identical on `origin/main`
  `44cd793bb4`, absent at base `d22643aeab`; full suite was red on them before this fix):
  six configcatalog `te` ASCII `u200c` artifacts (#9674/#9684) repaired to real U+200C via
  `repair_tmx_escape_artifacts.py` (cache synced for the 6 keys only; the script's broader
  cache sync of `te`/`Preview template` + `te`/`Scopes` was reverted to the union values);
  `perc.ui.assembly@Preview template` (#9686) shipped English in every locale — segments
  restored from the shared cache (same values as sister `perc.ui.editor@Preview template`);
  `PSAssemblyAuthMessagesTmxParityTest` assembly pin 213→224 for the 11 #9686 TUs.
- **Full suite on the rebased tip**: `cd modules/perc-i18n && JAVA_HOME=/usr/lib/jvm/java-25-openjdk ../../mvnw -B clean package`
  → **BUILD SUCCESS, Tests run: 394, Failures: 0, Errors: 0, Skipped: 0** (392 seat-1 tests
  + 2 landed on main meanwhile; no tiering, no `-DskipTests`).
- **Pre-push review on the rebased tip**: `mkd-code-review analyze --pack percussion
  --format markdown --gate advisory --git-base origin/main --machine-only` → **0 findings,
  0 blocking bugs, approve** (5 files analyzed). Codex dual review on `origin/main..HEAD`:
  "No actionable regressions found. TMX keys and existing translations are preserved except
  for intentional copy edits; added translations retain English interpolation placeholders."

## Erlang-fix2 addendum (cycle stonemonkey-20261230T205404Z, PR #9671)

Erlang re-review BLOCK (review `pullrequestreview-6570390372` on head `e6c41ca36d`):
two Codex [P2] semantic mistranslations in PR-added batch-B cells, plus main had moved
to `38c057e92b82` (#9690 batch-A slice 6) leaving the PR CONFLICTING. Fix2 seat
(erlang-fix, `muse-ember-1.1`) in a disposable worktree:

- **Rebase**: replayed all 13 PR commits onto fresh `origin/main` `38c057e92b82`.
  TMX resolved with `resolve_tmx_conflicts.py` + TU-chunk union for structural hunks
  (0 same-language collisions); cache with `resolve_i18n_cache_conflicts.py` union
  (copy-edit collisions taken from the replayed-commit side). Result: 6,460 TUs =
  main exactly (0 main TUs missing, dead `Custom URL views cannot be run from Explorer`
  stays deleted, 0 extra); rebased TMX cells = old-head cells ∪ main cells (0 missing
  either way); cache 176,039 keys = union of main (168,474) and old head (173,980/-overlap),
  0 missing from either side. Parity pins match the live union unmodified
  (PSCrossNamespaceVariant / PSCmsUiHebrewPropertySense / PSExplorerMessagesTmxParityTest
  targeted run green).
- **Round-8 semantic copy-edits** (TMX + shared cache together via
  `i18n_translate_direct.cache_key`, pinned by
  `PSExplorerMessagesTmxParityTest.semanticCopyEdit8487Round8_*`): bulk force-check-in
  ar/he payment senses → checkout stems of the single-item key (ar سحبهم, he
  הצ'ק-אאוט שלהם, plus دخول/נשלחות clause coherence); Hebrew take-down dialog
  download senses → unpublish/remove stems (`בטל פרסום של פריטים נבחרים`,
  `פריטים לביטול פרסום:`, `תוצאות ביטול הפרסום`) and the remaining same-family
  he download-stem cells (`להסיר`, `ההסרה נכשלה`, הוסר…); bounded-audit extras —
  cash-register/exit-sense `Loading checkout owner` (he קופה, ar الخروج), log-out-sense
  ar `Checked out to {user}`, log-in-sense ar optional-comment cell (editor twin aligned,
  same cache key). The fix2 Codex dual review (`codex review --base origin/main`,
  exit 0, suite 398 green) added 2 same-class [P2]s, also fixed here: checkout-owner
  ru/uk/zh cash-register/payment senses (владельца кассы / каси / 结帐) → content-checkout
  stems (извлечения / вилучення / 签出), and IA internal-audit senses (zh 内审关系,
  ar التدقيق الداخلي) → IA preserved as in sibling keys (`IA 关系`, `علاقات IA`).
  24 TMX cells (23 explorer + 1 editor twin), 23 cache keys.
  Reviewed-not-changed: ar إنزال take-down cells (bring-down sense, not download تنزيل);
  pre-existing main he `not taken down` = לא הורידו (not PR-added).
- **Independent scan** on the rebased+fixed tip: 1,136 explorer TUs × 10 batch-B
  locales = 11,360 cells, **0 missing, 0 blank, 0 placeholder mismatches**; no
  payment/download stems remain in PR-added family cells.
- **Full suite**: `cd modules/perc-i18n && JAVA_HOME=/usr/lib/jvm/java-25-openjdk ../../mvnw -B clean package`
  → **BUILD SUCCESS, Tests run: 398, Failures: 0, Errors: 0, Skipped: 0** (394 pre-fix2
  + 2 round-8 tests + main-side additions; 11 pre-existing javadoc warnings, none new).
- **Pre-push review**: `mkd-code-review analyze --pack percussion --format markdown
  --gate advisory --git-base origin/main --machine-only` → **0 findings, 0 blocking
  bugs, approve** (5 files analyzed).

## Erlang-fix3 addendum (cycle stonemonkey-20261230T205404Z, PR #9671)

Erlang re-review2 BLOCK (review `pullrequestreview-6570640960` on head `36b78b507271`):
three Codex [P2] semantic mistranslations in PR-added batch-B cells. Fix3 seat
(erlang-fix, `muse-ember-1.1`) in a disposable worktree on the live head (no rebase:
`origin/main` unchanged at `38c057e92b82`, merge-base = main):

- **Round-9 semantic copy-edits** (TMX + shared cache together via
  `i18n_translate_direct.cache_key`, pinned by
  `PSExplorerMessagesTmxParityTest.semanticCopyEdit8487Round9_*`): BLOCK cells —
  bulk check-in confirmation inspection senses (ar التحقق من, he לבדוק, ru Проверить,
  uk Перевірити) → check-in stems of the following clause (ar إيداع, he לבצע צ'ק-אין,
  ru Зарегистрировать, uk Зареєструвати); ja force-check-in "will no longer be able
  to check out" (bulk + single-item explorer, editor twin aligned on the same cache
  key) → 現在のチェックアウトを失います ("lose their current checkout"); ja
  "Item is not checked out to you" dropped qualifier → あなたに restored.
- **Systematic family audit**: enumerated every PR-filled `perc.ui.explorer@` TU whose
  English matches the check-in/check-out/force/take-down/unpublish family — 23 TUs by
  the literal substrings, 50 TUs in the expanded semantic family (checked/checkout/
  taking/taken variants; 4 site-checkbox "unchecked/checked items" TUs excluded as a
  different sense) — and audited all 10 batch-B locales (500 cells) for wrong-domain
  senses (inspection/payment/download/log-in/log-out/cash-register), dropped
  qualifiers, and negation/ability flips. Found 52 defective explorer cells (45 beyond
  the 7 BLOCK cells, incl. te bulk check-in inspection) + 1 editor-twin alignment =
  53 TMX cells, 52 cache keys: inspection stems in ar/he/ru/uk/te across
  checked-out-by/to, folders, nothing-selected, not-every, cannot-* and
  not-allowed-to-check-out families (uk перевірено на {user} → оформлено на {user} in
  the four Cannot-* TUs and Checked out to {user}; ar log-out-sense Checked out by;
  he deleted-sense who-has cell → יצא אליו; he left-sense could-not-load cell → יצא
  אליו); bare bn/hi "check" without ইন/इन; bn force-bulk say-verb → জোর করে check-in;
  te reduce-sense Take down results → తీసివేయడం ఫలితాలు. Each correction reuses the
  established sibling stem for that locale/operation. Volume flagged (>40 cap):
  host to decide ship vs leave-open; all in-family cells fixed regardless.
  Reviewed-not-changed (borderline, correct sense): ru/uk registration stems for
  check-in (established family stem, not inspection), ru/uk "return" stems
  (возвращены/повернення sense = check-in-as-return, internally consistent),
  ar تسجيل الوصول / إيداع and ar إنزال take-down (bring-down, not download — fix2
  adjudication), bn নামানো and hi नीचे ले जाना take-down compositions, zh 检出
  (git/software check-out) in Folders-not-checked-out, uk issuance verbs
  (Виписав/виписався, ru Выписался) for checked-out labels.
- **Independent scan** on the fixed tip: 6,460 TUs = main exactly; 1,136 explorer
  TUs × 10 batch-B locales = 11,360 cells, **0 missing, 0 blank, 0 placeholder
  mismatches**; inspection/log-out/deleted stems above no longer present in the
  audited family (sole remaining తనిఖీ hit is the excluded checkbox-sense
  "Recycle the checked items?" TU).
- **Full suite**: `cd modules/perc-i18n && JAVA_HOME=/usr/lib/jvm/java-25-openjdk ../../mvnw -B clean package`
  → **BUILD SUCCESS, Tests run: 400, Failures: 0, Errors: 0, Skipped: 0** (398 pre-fix3
  + 2 round-9 tests; 11 pre-existing javadoc warnings, none new). Targeted precheck
  (Explorer 34 + EditorAM 7 + HebrewPropertySense 4 + CrossNamespaceVariant 3 = 48/0).
- **Pre-push review**: `mkd-code-review analyze --pack percussion --format markdown
  --gate advisory --git-base origin/main --machine-only` → **0 findings, 0 blocking
  bugs, approve** (5 files analyzed). Codex dual pre-push: see PR mitigation comment
  (new P2s outside the audited check-in family, if any, are listed there for
  re-review adjudication rather than chased in this pass).

## Erlang-fix4 addendum (cycle stonemonkey-20261231T152716Z, PR #9671)

Erlang BLOCK on head `fc0aa2ea62` (muse-ember-1.1): #9718 sense defects still in-diff
(te/ar/bn state-sense in "Nothing in the selection can be unapproved...", ja/bn
publish-sense for "Reveal in folder") plus agy-verified ru/uk/he/ar/te/bn explorer
unapprove-family state/reject senses, and a 2-file merge conflict vs current `main`.
Fix4 seat (erlang-fix, `muse-ember-1.1`) in a disposable worktree:

- **Rebase**: replayed all 21 PR commits onto fresh `origin/main` `0dcce64b1a`
  (#9730; includes #9710 chain and #9741). Cache conflicts resolved with
  `resolve_i18n_cache_conflicts.py` at each stop (PR side wins collisions, per
  precedent); `CmsUi.tmx` auto-merged at every stop; the final cache-union commit
  dropped as already upstream. Verified on the rebased tree: 6,540 TUs = main
  exactly (0 missing/extra), TMX cells = union of main and old head (0 missing,
  0 differing from both sides), cache 176,709 keys = exact union of main (169,117)
  and old head `fc0aa2ea62` (176,429) with all 55 collisions taken from the PR side,
  `git merge-tree origin/main HEAD` clean. Assembly pin recounted programmatically
  on the merged tree: 239 `perc.ui.assembly*` TUs (auth 81), matching main's pin
  with the #9710 (235) and #9665 (239) chain notes preserved.

- **Round-10 semantic copy-edits** (TMX + shared cache together via
  `i18n_translate_direct.cache_key`, pinned by
  `PSExplorerMessagesTmxParityTest.semanticCopyEdit8487Round10_*`): systematic audit
  of every PR-added `perc.ui.explorer@` unapprove/reveal TU (13 TUs, all 10 batch-B
  locales). 54 defective cells fixed, each reusing the established sibling revocation
  stem (ar `إلغاء الموافقة`, bn `অনুমোদন বাতিল`, he `בטל אישור`, ru `отменить одобрение`,
  te `ఆమోదాన్ని తీసివేయడం`, uk `скасувати схвалення`) or show stem (bn `দেখান`,
  ja-jp `表示`): state-sense labels/folders/nothing/not-every cells (ru/uk/he/te/bn),
  reject senses (ru `Отклонить`/`отклонен`, ar `رفض`) -> revoke stems, ar wrong-subject
  queue cell and reversed-polarity bulk/not-every cells, ar `عدم الموافقة` non-approval
  cells, te approve-instead-of-unapprove and broken-permission cells (HTTP 400/403),
  bn not-approve negation in the bulk confirmation, he double-negative bulk cell,
  and ja/bn publish senses in "Reveal in folder" plus bn publish noun in "Reveal".
  Volume flagged (>40 cap): host to decide ship vs leave-open; all in-family cells
  fixed regardless. Reviewed-not-changed: ja/zh unapprove cells (already correct
  revocation stems, #9719 values kept), hi `अस्वीकृत` established stem (editor parity;
  only the bulk cell's `{count}` placement corrected), correct HTTP-sibling cells.
  Out of scope and untouched: editor@/publish.modern@ preexisting same-pattern cells
  and the es "Takedown failed" cell (preexisting at merge-base, residual #9764).

- **Independent scan** on the rebased+fixed tip: 1,149 explorer TUs × 10 batch-B
  locales = 11,490 cells, **0 missing, 0 blank, 0 placeholder mismatches**.

- **Full suite**: `cd modules/perc-i18n && JAVA_HOME=/usr/lib/jvm/java-25-openjdk ../../mvnw -B clean package`
  → **BUILD SUCCESS, Tests run: 414, Failures: 0, Errors: 0, Skipped: 0** (400 at
  fix3 head + main-side additions + 2 round-10 tests; 11 pre-existing javadoc
  warnings, none new; no `-DskipTests`).
