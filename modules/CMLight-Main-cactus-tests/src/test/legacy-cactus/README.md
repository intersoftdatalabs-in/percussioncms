# Legacy live-Cactus test archive

Tests under `src/test/legacy-cactus/` are pre-existing Cactus / live-CMS integration
tests kept verbatim for future refactoring onto a real integration harness.

They are **not compiled and not run** by the hermetic module build: the module's
`maven-compiler-plugin` `testIncludes` compiles only the adjudicated hermetic suites
listed in `pom.xml`. Moving a file here is not a deletion — the source is preserved.

Reason (issue #9283): these tests depend on a live Spring WebApplicationContext, the
legacy `PSSiteDataServletTestCaseFixture`, a running CMS servlet container and, in
some cases, external network hosts. They cannot run hermetically.

## Batch 3 (#9372) — Lucene search engine live-server tests

Three Batch 3 tests moved here because they are live-server integration tests by
construction (their own class Javadoc: "must be run in the server context and requires
the `rxs_generic_ce` content type to be present and running"):

| Archived class | Why it cannot run hermetically |
|---|---|
| `search.PSSearchEngineTest` | Requires an initialized `PSSearchEngine` singleton backed by `PSServer` configuration (`getSearchConfig().getIndexDirectory()`), `PSServer.getServerProps()`, and the persisted `PSSearchIndexEventQueue` singleton; its status and `isAvailable` assertions also target a pre-Lucene status/state contract. |
| `search.PSSearchIndexerTest` | End-to-end indexing into a Lucene index: needs seeded `rxs_generic_ce` (content type 311) item definitions, `PSIdGenerator` next-number DB blocks, and the server-scoped search engine/indexer singletons. |
| `search.PSSearchQueryTest` | End-to-end Lucene field/body queries against the same seeded content type 311 index and server search engine singletons, including `maxResults` handling. |

The archived copies are preserved from `src/test/java` with the stale class-level
`@Disabled` annotation removed (they are outside `testSourceDirectory` and never
compiled or executed, and #9372 requires zero remaining `@Disabled` annotations for
those files). Active hermetic contract coverage for the search surfaces lives in the
`system` module (`PSSearchEngineNegativeTest`, `PSSearchQueryTypedTest`,
`PSSearchIndexerImplTypedTest`). Re-run these archived suites only when a live CMS
integration harness is available.
