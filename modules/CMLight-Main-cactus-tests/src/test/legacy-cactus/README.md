# Legacy live-Cactus test archive

Tests under `src/test/legacy-cactus/` are pre-existing Cactus / live-CMS integration
tests kept verbatim for future refactoring onto a real integration harness.

They are **not compiled and not run** by the hermetic module build: the module's
`maven-compiler-plugin` `testIncludes` compiles only the adjudicated hermetic suites
listed in `pom.xml`. Moving a file here is not a deletion — the source is preserved.

Reason (issue #9283): these tests depend on a live Spring WebApplicationContext, the
legacy `PSSiteDataServletTestCaseFixture`, a running CMS servlet container and, in
some cases, external network hosts. They cannot run hermetically.

## #9373 (Batch 4) additions

- `com/percussion/util/PSRemoteRequesterTest.java` — live-server smoke tests that
  log in to a running CMS at `localhost:9992` (default test credentials) and call
  seeded applications (`sys_cmpCommunities/communities.xml`, `rx_ceImage/image`
  content 302/312). The tests only print responses or write temp files and make no
  assertions; `testSendBinary2` has its only remote call commented out. They cannot
  run hermetically without a live CMS and seeded content. Stale class-level
  `@Disabled` annotation removed from the archived copy.
- The duplicate `com/percussion/testing/` harness samples (`HandlerSampleJupiterTest`,
  `HandlerSampleParameterizedTest`, `PSJunitRequestHandlerPlatformTest`) were
  **removed** from this module rather than archived: they are copies of the
  authoritative harness fixtures/tests in `system/src/test/java/com/percussion/testing/`
  (tracked by system Batch 4, #9325), reference `PSJunitRequestHandler` from the
  `perc-system` test-jar which is not a dependency of this module, and their
  intentionally failing/skipped sample methods exist only to exercise the
  `PSJunitRequestHandler` XML translation contract.
