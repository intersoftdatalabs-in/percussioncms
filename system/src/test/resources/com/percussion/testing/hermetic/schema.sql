-- Hermetic H2 schema seed for the system-module Spring/H2 integration harness (#9507 pilot).
--
-- Mirrors the installer table definitions used by the archived Batch-3 classes
-- (modules/perc-distribution-tree/src/main/resources/distribution/rxconfig/Installer/data/cmsTableDef.xml).
-- H2 treats VALUE and DAY as reserved words, so the harness JDBC URL always carries
-- NON_KEYWORDS=VALUE,DAY via PSJdbcUtils.getJdbcUrl (H2_NON_KEYWORDS).
--
-- Extend this script (and fastforward-fixtures.sql) as #9451 restores the remaining
-- archived classes; keep every statement idempotent per fresh in-memory database.

CREATE TABLE PSX_SHARED_PROPERTIES (
  ID BIGINT NOT NULL,
  VERSION INTEGER NOT NULL,
  NAME VARCHAR(50) NOT NULL,
  VALUE VARCHAR(255),
  PRIMARY KEY (ID)
);
