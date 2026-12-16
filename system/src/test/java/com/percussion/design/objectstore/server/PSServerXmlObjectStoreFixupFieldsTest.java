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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.spy;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.data.PSDatabaseMetaData;
import com.percussion.data.PSMetaDataCache;
import com.percussion.data.PSTableMetaData;
import com.percussion.design.objectstore.PSBackEndColumn;
import com.percussion.design.objectstore.PSBackEndCredential;
import com.percussion.design.objectstore.PSBackEndTable;
import com.percussion.design.objectstore.PSDateLiteral;
import com.percussion.design.objectstore.PSExtensionCall;
import com.percussion.design.objectstore.PSExtensionParamValue;
import com.percussion.design.objectstore.PSField;
import com.percussion.design.objectstore.PSFieldSet;
import com.percussion.design.objectstore.PSNumericLiteral;
import com.percussion.design.objectstore.PSSearchConfig;
import com.percussion.design.objectstore.PSServerConfiguration;
import com.percussion.design.objectstore.PSTableLocator;
import com.percussion.design.objectstore.PSTableRef;
import com.percussion.design.objectstore.PSTableSet;
import com.percussion.design.objectstore.PSTextLiteral;
import com.percussion.extension.PSExtensionRef;
import com.percussion.server.PSServer;
import com.percussion.utils.jdbc.PSConnectionDetail;
import java.sql.SQLException;
import java.sql.Types;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;

/**
 * Behavior-preservation tests for {@link PSServerXmlObjectStore#fixupFields(PSFieldSet,
 * java.util.Iterator, Map)} after extracting its helpers (issue #8314).
 */
@DisplayName("PSServerXmlObjectStore fixupFields (#8314)")
class PSServerXmlObjectStoreFixupFieldsTest {

  @Test
  void fixupFields_rejectsNullArguments() {
    assertThrows(
        IllegalArgumentException.class,
        () ->
            PSServerXmlObjectStore.fixupFields(null, List.<PSTableSet>of().iterator(), Map.of()));
    assertThrows(
        IllegalArgumentException.class,
        () -> PSServerXmlObjectStore.fixupFields(new PSFieldSet("main"), null, Map.of()));
  }

  @Test
  void fixupFields_setsLiteralDataTypesAndReturnsEarlyWithoutTableSets() throws Exception {
    PSFieldSet fs = new PSFieldSet("main");
    PSField dateField = new PSField("dateField", mock(PSDateLiteral.class));
    PSField numericField = new PSField("numericField", mock(PSNumericLiteral.class));
    PSField textField = new PSField("textField", new PSTextLiteral("value"));
    fs.add(dateField);
    fs.add(numericField);
    fs.add(textField);

    PSServerXmlObjectStore.fixupFields(fs, List.<PSTableSet>of().iterator(), Map.of());

    assertEquals(PSField.DT_DATETIME, dateField.getDataType());
    assertEquals(PSField.DT_INTEGER, numericField.getDataType());
    assertEquals(PSField.DT_TEXT, textField.getDataType());
    // No table sets -> metadata is empty and fixupFields returns before mime type fixup.
    assertNull(textField.getMimeType());
  }

  @Test
  void fixupFields_rebindsExtensionCallBackendColumnsFromTablesMap() throws Exception {
    PSFieldSet fs = new PSFieldSet("main");
    PSBackEndTable sourceTable = new PSBackEndTable("T1");
    PSBackEndColumn paramColumn = new PSBackEndColumn(sourceTable, "COL_A");
    PSExtensionCall call =
        new PSExtensionCall(
            new PSExtensionRef("Java", "test", "testExtension"),
            new PSExtensionParamValue[] {new PSExtensionParamValue(paramColumn)});
    fs.add(new PSField("extField", call));

    PSBackEndTable mappedTable = new PSBackEndTable("T1");
    Map<String, PSBackEndTable> tables = Map.of("t1", mappedTable);

    PSServerXmlObjectStore.fixupFields(fs, List.<PSTableSet>of().iterator(), tables);

    assertSame(mappedTable, paramColumn.getTable());
  }

  @Test
  void fixupFields_throwsSqlExceptionWhenExtensionCallTableMissing() {
    PSFieldSet fs = new PSFieldSet("main");
    PSBackEndColumn paramColumn = new PSBackEndColumn(new PSBackEndTable("T1"), "COL_A");
    PSExtensionCall call =
        new PSExtensionCall(
            new PSExtensionRef("Java", "test", "testExtension"),
            new PSExtensionParamValue[] {new PSExtensionParamValue(paramColumn)});
    fs.add(new PSField("extField", call));

    SQLException ex =
        assertThrows(
            SQLException.class,
            () ->
                PSServerXmlObjectStore.fixupFields(
                    fs, List.<PSTableSet>of().iterator(), Map.of()));
    assertNotNull(ex.getMessage());
    assertEquals("T1", paramColumn.getTable().getAlias());
  }

  @Test
  void fixupFields_fixesBackendTypesAndMimeTypes() throws Exception {
    PSBackEndTable table = new PSBackEndTable("T1");
    table.setConnectionDetail(
        new PSConnectionDetail(
            "ds", "org.h2.Driver", "db", "PUBLIC", "jdbc:h2:mem:fixupFieldsTest"));
    PSBackEndColumn column = new PSBackEndColumn(table, "COL_A");
    PSField backendField = spy(new PSField("beField", column));
    PSField binaryField = new PSField("binField", null);
    binaryField.setDataType(PSField.DT_BINARY);
    PSField presetMimeField = new PSField("presetField", new PSTextLiteral("x"));
    presetMimeField.setMimeType("application/xml");
    PSField textField = new PSField("textField", new PSTextLiteral("x"));

    PSFieldSet fs = new PSFieldSet("main");
    fs.add(backendField);
    fs.add(binaryField);
    fs.add(presetMimeField);
    fs.add(textField);

    PSTableSet tableSet = createTableSet();
    PSDatabaseMetaData dbMeta = mock(PSDatabaseMetaData.class);
    PSTableMetaData tableMeta = mock(PSTableMetaData.class);
    // The table has no explicit table name, so fixupFields falls back to its alias ("T1").
    when(dbMeta.getTableMetaData(eq("PUBLIC"), eq("T1"))).thenReturn(tableMeta);
    when(tableMeta.loadDataTypes(eq("T1"))).thenReturn(Map.of());
    when(tableMeta.getColumnType(eq("COL_A"))).thenReturn((short) Types.VARCHAR);
    when(tableMeta.getSize(eq("COL_A"))).thenReturn(50);
    when(tableMeta.getScale(eq("COL_A"))).thenReturn(0);
    when(tableMeta.getTypeName(eq("COL_A"))).thenReturn("VARCHAR");

    try (MockedStatic<PSMetaDataCache> metaCache = mockStatic(PSMetaDataCache.class);
        MockedStatic<PSServer> server = mockStatic(PSServer.class)) {
      metaCache
          .when(() -> PSMetaDataCache.getCachedDatabaseMetaData(any(PSTableSet.class)))
          .thenReturn(dbMeta);
      PSServerConfiguration config = mock(PSServerConfiguration.class);
      PSSearchConfig searchConfig = new PSSearchConfig();
      searchConfig.setFtsEnabled(true);
      when(config.getSearchConfig()).thenReturn(searchConfig);
      server.when(PSServer::getServerConfiguration).thenReturn(config);

      PSServerXmlObjectStore.fixupFields(fs, List.of(tableSet).iterator(), Map.of());
    }

    verify(backendField)
        .fixupDataType(eq(Types.VARCHAR), eq(50), eq(0), eq("VARCHAR"), eq(true));
    verify(tableMeta).loadDataTypes(eq("T1"));
    assertEquals("text/plain", textField.getMimeType());
    assertEquals("application/octet-stream", binaryField.getMimeType());
    assertEquals("application/xml", presetMimeField.getMimeType());
  }

  private static PSTableSet createTableSet() {
    PSBackEndCredential credential = new PSBackEndCredential("cred");
    credential.setDataSource("ds");
    PSTableLocator locator = new PSTableLocator(credential);
    PSTableRef tableRef = new PSTableRef("CONTENTSTATUS", "T1");
    return new PSTableSet(locator, tableRef);
  }
}
