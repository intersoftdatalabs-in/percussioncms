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
package com.percussion.design.objectstore.server;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.data.PSDatabaseMetaData;
import com.percussion.data.PSTableMetaData;
import com.percussion.design.objectstore.PSField;
import java.sql.SQLException;
import java.sql.Types;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Stale table-metadata retry for backend column fixup (issue #8307).
 *
 * <p>{@link PSDatabaseMetaData} caches {@link PSTableMetaData} per table with no DDL
 * invalidation, so the first system-def load after a column add failed with {@code "no such
 * column ..."} and the search indexer logged an ERROR per item. {@link
 * PSServerXmlObjectStore#fixupBackendFieldType} flushes the cached entry and retries once on a
 * missing-column failure.
 */
@DisplayName("PSServerXmlObjectStore stale table-metadata retry (#8307)")
class PSServerXmlObjectStoreFixupRetryTest {

  @Test
  void isMissingBackendColumn_detectsStaleSnapshotMessage() {
    assertTrue(
        PSServerXmlObjectStore.isMissingBackendColumn(new SQLException("no such column QA123")));
    assertTrue(
        PSServerXmlObjectStore.isMissingBackendColumn(
            new SQLException("Column \"QA123\" not found")));
  }

  @Test
  void isMissingBackendColumn_detectsSqlStatesAndVendorCodes() {
    assertTrue(
        PSServerXmlObjectStore.isMissingBackendColumn(new SQLException("x", "42122", 0)));
    assertTrue(
        PSServerXmlObjectStore.isMissingBackendColumn(new SQLException("x", "42S22", 0)));
    assertTrue(
        PSServerXmlObjectStore.isMissingBackendColumn(new SQLException("x", "42703", 0)));
    assertTrue(
        PSServerXmlObjectStore.isMissingBackendColumn(new SQLException("ORA-00904 oops", null, 904)));
    assertTrue(
        PSServerXmlObjectStore.isMissingBackendColumn(
            new SQLException("Invalid column name", null, 207)));
  }

  @Test
  void isMissingBackendColumn_rejectsUnrelatedFailures() {
    assertFalse(PSServerXmlObjectStore.isMissingBackendColumn(new SQLException("connection reset")));
    assertFalse(PSServerXmlObjectStore.isMissingBackendColumn(new SQLException()));
  }

  @Test
  void fixupBackendFieldType_flushesAndRetriesOnStaleColumn() throws Exception {
    PSDatabaseMetaData dbMeta = mock(PSDatabaseMetaData.class);
    PSTableMetaData stale = mock(PSTableMetaData.class);
    PSTableMetaData fresh = mock(PSTableMetaData.class);
    PSField field = mock(PSField.class);

    when(dbMeta.getTableMetaData(eq("PUBLIC"), eq("CONTENTSTATUS"))).thenReturn(stale, fresh);
    when(stale.loadDataTypes(anyString())).thenReturn(Map.of());
    when(stale.getColumnType(eq("QACOL"))).thenThrow(new SQLException("no such column QACOL"));
    when(fresh.loadDataTypes(anyString())).thenReturn(Map.of());
    when(fresh.getColumnType(eq("QACOL"))).thenReturn((short) Types.VARCHAR);
    when(fresh.getSize(eq("QACOL"))).thenReturn(50);
    when(fresh.getScale(eq("QACOL"))).thenReturn(0);
    when(fresh.getTypeName(eq("QACOL"))).thenReturn("VARCHAR");

    PSServerXmlObjectStore.fixupBackendFieldType(
        field, "QACOL", "CONTENTSTATUS", dbMeta, "PUBLIC", "CONTENTSTATUS", true);

    verify(dbMeta, times(1)).flushTableMetaData(eq("CONTENTSTATUS"), eq("PUBLIC"));
    verify(dbMeta, times(2)).getTableMetaData(eq("PUBLIC"), eq("CONTENTSTATUS"));
    verify(field, times(1)).fixupDataType(eq(Types.VARCHAR), eq(50), eq(0), eq("VARCHAR"), eq(true));
  }

  @Test
  void fixupBackendFieldType_propagatesGenuineFailureWithoutFlush() throws Exception {
    PSDatabaseMetaData dbMeta = mock(PSDatabaseMetaData.class);
    PSTableMetaData stale = mock(PSTableMetaData.class);
    PSField field = mock(PSField.class);

    when(dbMeta.getTableMetaData(eq("PUBLIC"), eq("CONTENTSTATUS"))).thenReturn(stale);
    when(stale.loadDataTypes(anyString())).thenReturn(Map.of());
    when(stale.getColumnType(eq("QACOL"))).thenThrow(new SQLException("connection reset"));

    assertThrows(
        SQLException.class,
        () ->
            PSServerXmlObjectStore.fixupBackendFieldType(
                field, "QACOL", "CONTENTSTATUS", dbMeta, "PUBLIC", "CONTENTSTATUS", true));

    verify(dbMeta, never()).flushTableMetaData(anyString(), anyString());
    verify(field, never()).fixupDataType(anyInt(), anyInt(), anyInt(), anyString(), anyBoolean());
  }

  @Test
  void fixupBackendFieldType_propagatesWhenStillMissingAfterRefresh() throws Exception {
    PSDatabaseMetaData dbMeta = mock(PSDatabaseMetaData.class);
    PSTableMetaData stale = mock(PSTableMetaData.class);
    PSTableMetaData fresh = mock(PSTableMetaData.class);
    PSField field = mock(PSField.class);

    when(dbMeta.getTableMetaData(eq("PUBLIC"), eq("CONTENTSTATUS"))).thenReturn(stale, fresh);
    when(stale.loadDataTypes(anyString())).thenReturn(Map.of());
    when(stale.getColumnType(eq("QACOL"))).thenThrow(new SQLException("no such column QACOL"));
    when(fresh.loadDataTypes(anyString())).thenReturn(Map.of());
    when(fresh.getColumnType(eq("QACOL"))).thenThrow(new SQLException("no such column QACOL"));

    assertThrows(
        SQLException.class,
        () ->
            PSServerXmlObjectStore.fixupBackendFieldType(
                field, "QACOL", "CONTENTSTATUS", dbMeta, "PUBLIC", "CONTENTSTATUS", true));

    verify(dbMeta, times(1)).flushTableMetaData(eq("CONTENTSTATUS"), eq("PUBLIC"));
  }
}
