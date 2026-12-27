# Legacy live-Cactus test archive

Tests under `src/test/legacy-cactus/` are pre-existing Cactus / live-CMS integration
tests kept verbatim for future refactoring onto a real integration harness.

They are **not compiled and not run** by the hermetic module build: the module's
`maven-compiler-plugin` `testIncludes` compiles only the adjudicated hermetic suites
listed in `pom.xml`. Moving a file here is not a deletion — the source is preserved.

Reason (issue #9283): these tests depend on a live Spring WebApplicationContext, the
legacy `PSSiteDataServletTestCaseFixture`, a running CMS servlet container and, in
some cases, external network hosts. They cannot run hermetically.
