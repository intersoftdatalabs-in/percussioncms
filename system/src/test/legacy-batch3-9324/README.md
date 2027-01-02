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
| `sitemgr.PSSiteManagerTest` | Seeded site 301, publishing contexts and location schemes |
| `system.PSAssignmentTypeHelperTest` | Adhoc/community assignment flows persisted via workflow/system services (pure `PSBackendRoleInfo` caching logic salvaged hermetically as `PSBackendRoleInfoTest` in `src/test/java`) |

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

## Restored onto the hermetic harness by #9451

The following archived classes were restored hermetically on the H2/Spring harness and their
archived copies removed:

- `system.PSSystemServiceLocalTest` — content 471 status-history rows and `cmp_banner` UI component
  property reads against seeded `CONTENTSTATUSHISTORY` / `RXSYSCOMPONENT*` tables.
- `ui.data.PSHierarchyNodeTest` — hierarchy-node property CRUD, move, remove and recursive delete
  through the real transactional `sys_uiService` bean over `PSX_WB_HIERARCHY_NODE*` tables (the
  archived test never added the `grade` property it asserted; it is seeded before the first save).
- `utils.orm.PSDataCollectionHelperTest` — temp id-set stateless inserts (including RX-11516
  duplicates), criteria reads and HQL clearing over `PSX_TEMPIDS`.
- `schedule.PSSchedulingServiceTest` — schedule CRUD against an in-memory Quartz scheduler
  (RAM job store) plus notification-template and task-log CRUD over `PSX_SCH_NOTIF_TEMPLATE` /
  `PSX_SCH_TASK_LOG`; invalid cron rejection assertions updated for Quartz 2.5.2 `RuntimeException`
  while still proving the existing schedule survives.
- `utils.hibernate.PSHibernateInterceptorTest` (#9760 slice 2) — item-filter CRUD, lookup, update
  and delete through the real transactional `sys_filtermanager` bean over `PSX_ITEM_FILTER*`
  tables, plus Hibernate interceptor event tracking and committed-change memory invalidation
  through the production Ehcache in-memory listener (the modern filter service no longer caches
  filters, so the archived `handleDataEviction` call is covered by the interceptor notification →
  cache eviction path).
- `workflow.PSWorkflowServiceTest` (#9759 slice 1) — workflow/state/transition/role/notification
  CRUD, adhoc users, content approvals, workflow caches and `testLoadWorkflowState` through the
  real transactional `sys_workflowService` bean over seeded FastForward workflows 4/5 (installer
  `RxffTableData.xml` rows) plus a minimal workflow-6 fixture; the archived
  `testWorkflowCommunity` method exercised the ACL service rather than the workflow service and
  is covered by the restored `PSAclServiceTest` community-visibility cases below.
- `security.PSAclServiceTest` (#9636 slice 3) — ACL/entry/permission CRUD, serialization and
  persist, community visibility and bulk-load coverage through the real transactional
  `sys_aclService` bean over `PSX_ACLS` / `PSX_ACLENTRIES` / `PSX_ACLENTRYPERMISSIONS`. The
  archived empty TODO `testLargeAclCount` (whose `2*MAX` paging threshold no longer exists) is
  restored as a 1000-ACL full-load consistency test; `skipTestCache` (removed second-level ACL
  cache) is restored as `testAclCacheCoherence` over the remaining object-guid-to-acl-guid map;
  `deleteAcls` asserts the current `PSServiceSecurityException` missing-ACL contract.
- `security.loginmods.PSLoginMgrTest` (#9636 slice 3) — real `PSLoginMgr` login through the real
  `PSBackEndTableProvider` against a private in-memory H2 `USERLOGIN` table seeded with
  `admin1`/`demo`; the provider's JDBC access is routed to H2 via the `PSConnectionHelper` static
  stub and the role-manager locators are stubbed for the `loginDisabled` attribute lookup.

Five archived classes remain for #9451.
