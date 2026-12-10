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

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertNotNull;

import java.sql.Types;
import java.util.List;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Verifies case-insensitive primary/update key matching in {@link PSJdbcTableSchema#setTableData}
 * for databases such as PostgreSQL that fold unquoted metadata column names to lowercase (#7667).
 */
@Tag("UnitTest")
class PSJdbcTableSchemaKeyCaseTest {

  @Test
  void setTableDataAcceptsUpdateRowWhenKeyColumnCaseDiffers() throws Exception {
    var dataTypeMap = new PSJdbcDataTypeMap("MYSQL", "mysql", null);
    var idCol =
        new PSJdbcColumnDef(
            dataTypeMap,
            "log_summary_id",
            PSJdbcTableComponent.ACTION_CREATE,
            Types.INTEGER,
            null,
            false,
            null);
    var statusCol =
        new PSJdbcColumnDef(
            dataTypeMap,
            "status",
            PSJdbcTableComponent.ACTION_CREATE,
            Types.VARCHAR,
            "50",
            true,
            null);
    var schema = new PSJdbcTableSchema("DPL_LOG_SUMMARY", List.of(idCol, statusCol).iterator());
    schema.setPrimaryKey(
        new PSJdbcPrimaryKey(
            List.of("log_summary_id").iterator(), PSJdbcTableComponent.ACTION_CREATE));

    var updateRow =
        new PSJdbcRowData(
            List.of(
                    new PSJdbcColumnData("LOG_SUMMARY_ID", "42"),
                    new PSJdbcColumnData("STATUS", "INSTALLED"))
                .iterator(),
            PSJdbcRowData.ACTION_UPDATE);
    var tableData = new PSJdbcTableData("DPL_LOG_SUMMARY", List.of(updateRow).iterator());

    assertDoesNotThrow(() -> schema.setTableData(tableData));
    assertNotNull(schema.getTableData());
  }
}
