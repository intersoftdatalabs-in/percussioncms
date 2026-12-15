# Erlang pre-push review — issue #8308

## Static gate (mkd-code-review --machine-only)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 2 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

### LLM review (agy / gemini-pro-orchestrator-neon)

No `[BLOCK]` findings — **no actionable regressions**.

### Verification Performed
- Checked entity mappings across [PSSiteItem.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-seat1/system/services/src/com/percussion/services/publisher/data/PSSiteItem.java), [PSComponentSummary.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-seat1/system/src/main/java/com/percussion/cms/objectstore/PSComponentSummary.java), and [PSRelationshipData.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-seat1/system/services/src/com/percussion/services/relationship/data/PSRelationshipData.java#L79-L81): `pfolder.ownerId` matches `PSRelationshipData.ownerId` (`@Column(name = "OWNER_ID")`), and all other referenced attributes are valid.
- Ran `./mvnw -pl system test -Dtest=PSPublisherServiceMovedItemsHqlTest`: **2/2 passed**.
- Verified both projections (`s.contentId` → `Integer.class`, `s.referenceId` → `Long.class`) parse and execute cleanly under Hibernate `7.4.13.Final` + H2 with `relationshipConfigFilter` enabled.
- Checked `AGENTS.md` / `system/AGENTS.md` gates: Apache 2.0 + `2026 Intersoft Data Labs, Inc.` header present on the new test file; JUnit 5 used; no path/portability or `product-docs/` surface changes.

### Findings

- `[NON-BLOCKING]` [PSPublisherService.java:4141-4145](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-seat1/system/services/src/com/percussion/services/publisher/impl/PSPublisherService.java#L4141-L4145) — The 5-line comment explaining `s.status = s.operation` and moved items is duplicated verbatim from [queryMovedItemIds:4118-4122](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-seat1/system/services/src/com/percussion/services/publisher/impl/PSPublisherService.java#L4118-L4122); keep it in one place.
- `[NON-BLOCKING]` [PSPublisherServiceMovedItemsHqlTest.java:30-53](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-seat1/system/src/test/java/com/percussion/services/publisher/impl/PSPublisherServiceMovedItemsHqlTest.java#L30-L53) — Assertions check the HQL string only (consistent with sibling [PSPubStatusLogQueryTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-seat1/system/src/test/java/com/percussion/services/publisher/impl/PSPubStatusLogQueryTest.java)), so they would not catch a future entity-attribute rename or Hibernate SQM grammar regression; optionally validating `createQuery(movedItemIdsHql(...), ...)` against an in-memory H2 `SessionFactory` with `PSSiteItem`, `PSComponentSummary`, and `PSRelationshipData` would make the regression test stronger.
