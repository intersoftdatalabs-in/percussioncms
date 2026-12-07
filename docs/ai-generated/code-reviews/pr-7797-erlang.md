# Erlang review — issue #7797 (FP adjudication, `perc_path_constants.js` Finder URL joins)

Adjudicating issue: #7797 (residual from Erlang review of PR #7795, cycle stonemonkey-20261207T054052Z).
Scope: 6 preexisting `paths.hardcoded_sep` rows at
`WebUI/src/main/webapp/cm/app/js/legacy/plugins/perc_path_constants.js:357,358,359,360,361,363`.

Verdict: all 6 are FALSE POSITIVES — each flagged slash builds a CMS logical
finder/folder path (`/Assets`, `/Sites`, `/Design`, `/Search`, `/Recycling`,
`/Design/web_resources/themes`) consumed by content-explorer dialogs
(`PercCopySiteDialog`, `PercNavigationManager`, `perc_utils`, `PercNewAssetDialog`)
and REST service URLs — never an OS filesystem path. Browser-side JS has no
OS-path join concept here; `/` is the CMS/URL separator by product convention
on all platforms. Same FP class as
#5897/#5898/#5910/#5924/#5927/#6359/#6701/#7270/#7271/#7320. No portable-API
fix is applicable; adjudicated with per-line in-source suppressions.
Comment-only; no runtime behavior change.

## Static gate (mkd-code-review --machine-only, branch diff vs origin/main)

## Summary

Machine analysis found **6** finding(s) (6 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 1 analyzed
- In-diff: 6 finding(s); preexisting: 0
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No active issues._

### Suppressed Findings (6)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `WebUI/src/main/webapp/cm/app/js/legacy/plugins/perc_path_constants.js:357` -- *Justification*: : adjudicated intentional (issue #7797, same as #5897/#5898/#5910/#5924/#5927/#6359/#6701/#7270/#7271/#7320) — leading slash builds the CMS logical finder root path, not an OS filesystem path. (via in_source_mkd)
- `paths.hardcoded_sep` on `WebUI/src/main/webapp/cm/app/js/legacy/plugins/perc_path_constants.js:358` -- *Justification*: : adjudicated intentional (issue #7797, same as #5897/#5898/#5910/#5924/#5927/#6359/#6701/#7270/#7271/#7320) — leading slash builds the CMS logical finder root path, not an OS filesystem path. (via in_source_mkd)
- `paths.hardcoded_sep` on `WebUI/src/main/webapp/cm/app/js/legacy/plugins/perc_path_constants.js:359` -- *Justification*: : adjudicated intentional (issue #7797, same as #5897/#5898/#5910/#5924/#5927/#6359/#6701/#7270/#7271/#7320) — leading slash builds the CMS logical finder root path, not an OS filesystem path. (via in_source_mkd)
- `paths.hardcoded_sep` on `WebUI/src/main/webapp/cm/app/js/legacy/plugins/perc_path_constants.js:360` -- *Justification*: : adjudicated intentional (issue #7797, same as #5897/#5898/#5910/#5924/#5927/#6359/#6701/#7270/#7271/#7320) — leading slash builds the CMS logical finder root path, not an OS filesystem path. (via in_source_mkd)
- `paths.hardcoded_sep` on `WebUI/src/main/webapp/cm/app/js/legacy/plugins/perc_path_constants.js:361` -- *Justification*: : adjudicated intentional (issue #7797, same as #5897/#5898/#5910/#5924/#5927/#6359/#6701/#7270/#7271/#7320) — leading slash builds the CMS logical finder root path, not an OS filesystem path. (via in_source_mkd)
- `paths.hardcoded_sep` on `WebUI/src/main/webapp/cm/app/js/legacy/plugins/perc_path_constants.js:363` -- *Justification*: : adjudicated intentional (issue #7797, same as #5897/#5898/#5910/#5924/#5927/#6359/#6701/#7270/#7271/#7320) — slashes build the CMS logical folder path, not an OS filesystem path. (via in_source_mkd)

</details>

### Codex review

The diff only adds suppression comments; executable code remains unchanged. The annotated slashes represent CMS logical paths rather than filesystem paths, so the suppression rationale matches their usage.

(No `[P0]`/`[P1]` findings — non-blocking.)
