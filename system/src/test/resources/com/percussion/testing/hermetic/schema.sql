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

-- Shared SSO state store (#9533); mirrors cmsTableDef.xml PSX_SSO_* definitions.
CREATE TABLE PSX_SSO_ASSERTION_REPLAY (
  ASSERTION_ID_HASH VARCHAR(64) NOT NULL,
  EXPIRES_AT TIMESTAMP NOT NULL,
  PRIMARY KEY (ASSERTION_ID_HASH)
);

CREATE TABLE PSX_SSO_PENDING_LOGIN (
  STATE_KEY VARCHAR(64) NOT NULL,
  KIND VARCHAR(16) NOT NULL,
  PROVIDER_ID VARCHAR(64) NOT NULL,
  REQUEST_ID VARCHAR(128),
  NONCE VARCHAR(512),
  CODE_VERIFIER VARCHAR(512),
  REDIRECT_URI VARCHAR(2048),
  POST_LOGIN_REDIRECT VARCHAR(2048),
  LOCALE VARCHAR(32),
  CORRELATION_HASH VARCHAR(64),
  LINKING_USER_NAME VARCHAR(255),
  CREATED_AT TIMESTAMP NOT NULL,
  EXPIRES_AT TIMESTAMP NOT NULL,
  PRIMARY KEY (STATE_KEY)
);
