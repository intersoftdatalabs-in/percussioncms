/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 *
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package com.percussion.tablefactory;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.sql.Types;
import java.util.List;
import java.util.Properties;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Verifies PostgreSQL {@code ALTER TABLE ... ALTER COLUMN ... TYPE ...} statement generation in
 * {@link PSJdbcStatementFactory#getAlterTableStatement} (#7667).
 */
@Tag("UnitTest")
class PSJdbcStatementFactoryPostgresAlterTest {

  @Test
  void getAlterTableStatementGeneratesPostgresAlterColumnType() throws Exception {
    var props = new Properties();
    props.setProperty(PSJdbcDbmsDef.PWD_ENCRYPTED_PROPERTY, "N");
    props.setProperty(PSJdbcDbmsDef.DB_DRIVER_NAME_PROPERTY, "postgresql");
    props.setProperty(PSJdbcDbmsDef.DB_DRIVER_CLASS_NAME_PROPERTY, "org.postgresql.Driver");
    props.setProperty(PSJdbcDbmsDef.DB_SERVER_PROPERTY, "//localhost:5432/percdb");
    props.setProperty(PSJdbcDbmsDef.DB_NAME_PROPERTY, "percdb");
    props.setProperty(PSJdbcDbmsDef.UID_PROPERTY, "percuser");
    props.setProperty(PSJdbcDbmsDef.PWD_PROPERTY, "test");
    props.setProperty(PSJdbcDbmsDef.DB_BACKEND_PROPERTY, "POSTGRES");
    var dbmsDef = new PSJdbcDbmsDef(props);

    var dataTypeMap = new PSJdbcDataTypeMap("MYSQL", "mysql", null);
    var col =
        new PSJdbcColumnDef(
            dataTypeMap,
            "BODY_TEXT",
            PSJdbcTableComponent.ACTION_REPLACE,
            Types.VARCHAR,
            "255",
            false,
            null);
    var schema = new PSJdbcTableSchema("CT_MY_TYPE", List.of(col).iterator());
    schema.setAlter(true);

    String sql = PSJdbcStatementFactory.buildAlterColumnSql(dbmsDef, "CT_MY_TYPE", col);

    assertTrue(sql.startsWith("ALTER TABLE CT_MY_TYPE ALTER COLUMN BODY_TEXT TYPE "), sql);
    assertFalse(sql.toUpperCase().contains("NOT NULL"), sql);
  }
}
