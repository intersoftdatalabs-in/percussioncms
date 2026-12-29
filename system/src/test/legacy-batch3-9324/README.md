# Legacy live-DB test archive — Batch 3 (#9324)

Tests under `src/test/legacy-batch3-9324/` are pre-existing live-database / live-Spring
integration tests from `system/src/test`, preserved **verbatim** (package directory layout
mirrors `src/test/java`) for future refactoring onto a hermetic integration harness.

They are **not compiled and not run** by the standalone `perc-system` Maven build:
`system/pom.xml` sets `<testSourceDirectory>src/test/java</testSourceDirectory>`, so sources
under `src/test/legacy-batch3-9324/` are outside the test source tree. Moving a file here is
not a deletion — the source is preserved byte-for-byte from `origin/main` at adjudication time
(verified per-file against the pre-move blobs).

## Why these cannot run hermetically (issue #9324)

Each class resolves services through `*Locator.get*()` Spring beans backed by Hibernate/JPA
against a populated CMS database: FastForward sample content (fixed content/site/workflow
ids), seeded sites/workflows/users, a live Hibernate session/cache, or the backend-table
login provider. None of that state exists in a standalone Surefire run, and no seeded
H2/Spring integration harness exists in `system` tests today.

Restoring live-DB integration coverage for these classes is tracked by #9451
<https://github.com/intersoftdatalabs-in/percussioncms/issues/9451>. Remove an archived copy
when its hermetic replacement lands.

## Archived classes (22 `@Disabled` sites in #9324 scope)

| Class | Reason it needs a live DB |
|---|---|
| `publisher.PSPublisherTouchItemsTest` | Touch timestamps on FastForward content ids (319/337/351/...) |
| `pubserver.impl.PSPubServerDaoTest` | Site-manager + pub-server DAO CRUD |
| `relationship.PSRelationshipServiceTest` | Relationship queries over seeded FastForward relationships |
| `schedule.PSSchedulingServiceTest` | Scheduling / notification-template CRUD |
| `security.PSAclServiceTest` | ACL CRUD, large-ACL (`testLargeAclCount`, Derby `SQLGrammarException`), cache (`skipTestCache`) — 3 sites |
| `security.loginmods.PSLoginMgrTest` | Login via backend table provider (seeded `admin1`) |
| `sitemgr.PSSiteManagerTest` | Seeded site 301, publishing contexts and location schemes |
| `system.PSAssignmentTypeHelperTest` | Adhoc/community assignment flows persisted via workflow/system services (pure `PSBackendRoleInfo` caching logic salvaged hermetically as `PSBackendRoleInfoTest` in `src/test/java`) |
| `system.PSSystemServiceLocalTest` | Content-status history for seeded content 471; UI component `cmp_banner` |
| `ui.data.PSHierarchyNodeTest` | Hierarchy-node CRUD/move/delete via UI service |
| `utils.hibernate.PSHibernateInterceptorTest` | Filter-service + cache eviction/clear/deletion |
| `utils.orm.PSDataCollectionHelperTest` | Temp-id-set persistence through a live Hibernate `SessionFactory` bean |
| `workflow.PSWorkflowServiceTest` | Workflow/state/transition/role/notification CRUD and caches over seeded workflows — 2 sites (class + `testLoadWorkflowState`) |

## What #9324 restored hermetically instead (in `src/test/java`, no `@Disabled` remains)

- `publisher.data.PSEditionContentListTest`, `publisher.data.PSEditionTaskDefTest` — XML
  round-trips with the GUID-manager locator stubbed to a real `PSGuidManager`.
- `schedule.impl.PSSchedulerBeanTest` — mocked datasource detail + in-memory Quartz job store.
- `system.PSBackendRoleInfoTest` (new) — salvaged `testBackEndRoleInfo` assertions with
  locator-stubbed role/GUID managers.
- `system.data.PSSharedPropertyTest#testContracts` — pure validation contracts.
- `system.data.PSSharedPropertyTest#testCRUD` — pilot restoration on the hermetic H2/Spring
  harness (`com.percussion.testing.hermetic`, #9507); the archived verbatim copy was removed for
  the pilot only. Remaining Batch-3 classes stay archived for #9451.
- `utils.xml.PSXStreamObjectStreamTest` — secure-default XStream opt-in
  (`allowTypes(PSPubItem.class)`); production `PSXStreamObjectStream` no longer registers the
  CGLIB proxy permission when cglib is absent (it failed every deserialization with
  `NoClassDefFoundError` in standalone runs).
- `workflow.data.PSWorkflowTest#testAll` — XML round-trip; aging transitions verified present,
  workflow `version` restored explicitly after `fromXML` because `getVersion()` is suppressed
  from XML by design (`@IPSXmlSerialization(suppress = true)`).
