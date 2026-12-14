# SC-004 Operator Trial — Results Record (T035 / #6152)

**Spec**: `specs/008-dce-phase3-action-depth` · **Task**: T035 · **Issue**: [#6152](https://github.com/intersoftdatalabs-in/percussioncms/issues/6152) · **Date**: 2026-12-11 → 2026-12-14
**Cell**: fresh H2 `cms-8.2.0` on `http://127.0.0.1:9995`, demo site `CorporateInvestments`, item `Corporate Investments Home` (Public). All flows driven live in the browser as `Admin`.

## Gate basis

The trial originally required ≥3 operators. Per [human review note](https://github.com/intersoftdatalabs-in/percussioncms/issues/6152#issuecomment-7700744835) (2026-12-14), the 3-operator repetition was removed as low-value once the flows pass — operator-1 full pass plus the agent-executed remaining flows below constitute the accepted evidence.

## Operator 1 — full pass (2026-12-11): ALL PASS

Recorded in [operator-1 results](https://github.com/intersoftdatalabs-in/percussioncms/issues/6152#issuecomment-7597514236):

| Flow (quickstart) | Result |
|---|---|
| Q1/Q2 Transition offers + execute + refresh (`Expire` → `Archive`, offers recomputed to `Republish`/`Revive`) | PASS — offers exact, no dead options |
| Q3/Q4 Properties review (General read-only Path + Display groups; edit → "Properties saved" → reopen persists) | PASS |
| Q5 Create (`Briefs` → Create Page lists exactly `page`; created `SC004-Trial-Page.html`, in-folder) | PASS |
| Q6 Partial-failure bulk (home + `Briefs` folder → "1 transitioned, 1 skipped, 0 failed", per-item lines) | PASS |

Zero app JS console errors. Cell left clean (homepage `Public`, title `Corporate Investments`, `Briefs` empty).

## Remaining flows — agent-executed (2026-12-14): ALL PASS

Operator 2's Flow 1 (Expire → Archive → Republish) verified live and left untouched; flows 2–4 executed live in the browser, recorded in [remaining-flows results](https://github.com/intersoftdatalabs-in/percussioncms/issues/6152#issuecomment-7698378557):

| Flow | Result |
|---|---|
| Flow 2 — properties review + edit-persist + reopen | PASS — "Properties saved", persisted on reopen, restored |
| Flow 3 — create (exact `page` type; empty-name OK correctly blocked with "Enter a page name"; created `OP3-Trial-Page.html`, checked in + deleted) | PASS |
| Flow 4 — bulk Expire on home + `Briefs` folder → "1 transitioned, 1 skipped, 0 failed" with per-item lines; server confirms `Public → Archive`; restored to `Public` | PASS |

Zero app JS console errors. Cell left clean: homepage `Public` (`Expire`/`Quick Edit` offers), display title `Corporate Investments`, `Briefs` empty, 14/14 items in `CorporateInvestments`.

## Acceptance

- [x] Transition/review/create flows completed and verified (operator-1 full pass + remaining flows executed).
- [x] Partial-failure case executed with per-item results verified.
- [x] Results recorded here and on #6152; T035 closed.
