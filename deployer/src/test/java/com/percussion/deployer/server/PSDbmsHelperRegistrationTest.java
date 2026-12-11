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

package com.percussion.deployer.server;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.spy;

import com.percussion.error.PSDeployException;
import com.percussion.tablefactory.PSJdbcColumnData;
import com.percussion.tablefactory.PSJdbcRowData;
import com.percussion.tablefactory.PSJdbcTableData;
import com.percussion.util.PSEntrySet;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * Tests case-insensitive column lookup and null-safe error reporting in {@link PSDbmsHelper}
 * (PostgreSQL lowercase column folding in #7667).
 */
class PSDbmsHelperRegistrationTest {

  @Test
  void getRegistrationEntriesMatchesCaseFoldedColumns() throws Exception {
    PSDbmsHelper helper = spy(PSDbmsHelper.getInstance());
    var row =
        new PSJdbcRowData(
            List.of(
                    new PSJdbcColumnData("communityid", "1001"),
                    new PSJdbcColumnData("name", "Default"))
                .iterator(),
            PSJdbcRowData.ACTION_INSERT);
    var tableData = new PSJdbcTableData("RXCOMMUNITY", List.of(row).iterator());

    doReturn(tableData)
        .when(helper)
        .catalogTableData(eq("RXCOMMUNITY"), any(String[].class), any());

    List<PSEntrySet<String, String>> entries =
        helper.getRegistrationEntries("RXCOMMUNITY", "COMMUNITYID", "NAME", null);

    assertEquals(1, entries.size());
    assertEquals("1001", entries.get(0).getKey());
    assertEquals("Default", entries.get(0).getValue());
  }

  @Test
  void getRegistrationEntriesThrowsDeployExceptionWhenColumnMissing() throws Exception {
    PSDbmsHelper helper = spy(PSDbmsHelper.getInstance());
    var row =
        new PSJdbcRowData(
            List.of(new PSJdbcColumnData("name", "Default")).iterator(),
            PSJdbcRowData.ACTION_INSERT);
    var tableData = new PSJdbcTableData("RXCOMMUNITY", List.of(row).iterator());

    doReturn(tableData)
        .when(helper)
        .catalogTableData(eq("RXCOMMUNITY"), any(String[].class), any());

    assertThrows(
        PSDeployException.class,
        () -> helper.getRegistrationEntries("RXCOMMUNITY", "COMMUNITYID", "NAME", null));
  }

  @Test
  void getColumnStringMatchesCaseFoldedAndRejectsMissing() throws Exception {
    PSDbmsHelper helper = PSDbmsHelper.getInstance();
    var row =
        new PSJdbcRowData(
            List.of(new PSJdbcColumnData("title", "MyTitle")).iterator(),
            PSJdbcRowData.ACTION_INSERT);

    assertEquals("MyTitle", helper.getColumnString("RXTABLE", "TITLE", row));
    assertThrows(PSDeployException.class, () -> helper.getColumnString("RXTABLE", "MISSING", row));
  }
}
