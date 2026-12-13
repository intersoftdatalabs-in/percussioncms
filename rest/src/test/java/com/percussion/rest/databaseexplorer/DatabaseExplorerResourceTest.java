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

package com.percussion.rest.databaseexplorer;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

@Tag("UnitTest")
public class DatabaseExplorerResourceTest {

  private IDatabaseExplorerAdaptor adaptor;
  private DatabaseExplorerResource resource;

  @BeforeEach
  public void setUp() {
    adaptor = mock(IDatabaseExplorerAdaptor.class);
    resource = new DatabaseExplorerResource(adaptor);
  }

  @Test
  public void listDatasourcesDelegates() {
    DatabaseExplorerDatasource ds = new DatabaseExplorerDatasource();
    ds.setId("cms");
    when(adaptor.listDatasources()).thenReturn(List.of(ds));
    List<DatabaseExplorerDatasource> out = resource.listDatasources();
    assertEquals(1, out.size());
    assertEquals("cms", out.get(0).getId());
    verify(adaptor).listDatasources();
  }

  @Test
  public void listDatasourcesNullSafe() {
    when(adaptor.listDatasources()).thenReturn(null);
    assertTrue(resource.listDatasources().isEmpty());
  }

  @Test
  public void listDatasourcesWrapsUnexpectedAs500() {
    IllegalStateException boom = new IllegalStateException("boom");
    when(adaptor.listDatasources()).thenThrow(boom);
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.listDatasources());
    assertEquals(500, ex.getResponse().getStatus());
    assertSame(boom, ex.getCause());
  }

  @Test
  public void listDatasourcesNonAdminIs403() {
    when(adaptor.listDatasources())
        .thenThrow(new WebApplicationException("Admin role required", Response.Status.FORBIDDEN));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.listDatasources());
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void missingAdaptorReturnsServiceUnavailableOnListDatasources() {
    DatabaseExplorerResource bare = new DatabaseExplorerResource();
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, bare::listDatasources);
    assertEquals(503, ex.getResponse().getStatus());
  }

  @Test
  public void listTablesDelegates() {
    DatabaseExplorerTable table = new DatabaseExplorerTable();
    table.setName("CONTENTSTATUS");
    table.setType("TABLE");
    when(adaptor.listTables(eq("cms"))).thenReturn(List.of(table));
    List<DatabaseExplorerTable> out = resource.listTables("cms");
    assertEquals(1, out.size());
    assertEquals("CONTENTSTATUS", out.get(0).getName());
    verify(adaptor).listTables("cms");
  }

  @Test
  public void listTablesUnknownIsGeneric404WithoutRawName() {
    when(adaptor.listTables(eq("missing"))).thenReturn(null);
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.listTables("missing"));
    assertEquals(404, ex.getResponse().getStatus());
    assertEquals(DatabaseExplorerResource.DATASOURCE_NOT_FOUND, ex.getMessage());
    assertFalse(ex.getMessage().contains("missing"));
  }

  @Test
  public void listTablesNonAllowListedIs400WithoutEcho() {
    when(adaptor.listTables(eq("secret_prod")))
        .thenThrow(new IllegalArgumentException("Datasource is not allow-listed"));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.listTables("secret_prod"));
    assertEquals(400, ex.getResponse().getStatus());
    assertEquals("Datasource is not allow-listed", ex.getMessage());
    assertFalse(ex.getMessage().contains("secret_prod"));
  }

  @Test
  public void listTablesIllegalArgumentWithJdbcUrlIsSanitized() {
    when(adaptor.listTables(any()))
        .thenThrow(new IllegalArgumentException("jdbc:h2:mem:secret;PASSWORD=x"));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.listTables("cms"));
    assertEquals(400, ex.getResponse().getStatus());
    assertEquals(DatabaseExplorerResource.INVALID_DATASOURCE, ex.getMessage());
    assertFalse(ex.getMessage().contains("jdbc"));
    assertFalse(ex.getMessage().contains("PASSWORD"));
  }

  @Test
  public void listTablesWrapsUnexpectedAs500() {
    IllegalStateException boom = new IllegalStateException("down");
    when(adaptor.listTables(eq("cms"))).thenThrow(boom);
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.listTables("cms"));
    assertEquals(500, ex.getResponse().getStatus());
    assertSame(boom, ex.getCause());
  }

  @Test
  public void listColumnsDelegates() {
    DatabaseExplorerColumn col = new DatabaseExplorerColumn();
    col.setName("CONTENTID");
    col.setTypeName("INTEGER");
    when(adaptor.listColumns(eq("cms"), eq("CONTENTSTATUS"), eq("PUBLIC")))
        .thenReturn(List.of(col));
    List<DatabaseExplorerColumn> out = resource.listColumns("cms", "CONTENTSTATUS", "PUBLIC");
    assertEquals(1, out.size());
    assertEquals("CONTENTID", out.get(0).getName());
    verify(adaptor).listColumns("cms", "CONTENTSTATUS", "PUBLIC");
  }

  @Test
  public void listColumnsUnknownTableIs404WithoutEcho() {
    when(adaptor.listColumns(eq("cms"), eq("NOPE"), eq(null))).thenReturn(null);
    when(adaptor.listTables(eq("cms"))).thenReturn(List.of());
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.listColumns("cms", "NOPE", null));
    assertEquals(404, ex.getResponse().getStatus());
    assertEquals(DatabaseExplorerResource.TABLE_NOT_FOUND, ex.getMessage());
    assertFalse(ex.getMessage().contains("NOPE"));
  }

  @Test
  public void listColumnsUnavailableDatasourceIs404() {
    when(adaptor.listColumns(eq("cms"), eq("T"), eq(null))).thenReturn(null);
    when(adaptor.listTables(eq("cms"))).thenReturn(null);
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.listColumns("cms", "T", null));
    assertEquals(404, ex.getResponse().getStatus());
    assertEquals(DatabaseExplorerResource.DATASOURCE_NOT_FOUND, ex.getMessage());
  }

  @Test
  public void listColumnsUnsafeTableIs400WithoutEcho() {
    when(adaptor.listColumns(eq("cms"), eq("T;DROP"), eq(null)))
        .thenThrow(new IllegalArgumentException("Invalid table"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.listColumns("cms", "T;DROP", null));
    assertEquals(400, ex.getResponse().getStatus());
    assertFalse(ex.getMessage().contains("DROP"));
  }

  @Test
  public void previewRowsDelegatesWithDefaultLimit() {
    DatabaseExplorerPreview preview = new DatabaseExplorerPreview();
    preview.setColumns(List.of("ID"));
    when(adaptor.previewRows(eq("cms"), eq("CONTENTSTATUS"), eq(null), eq(25)))
        .thenReturn(preview);
    DatabaseExplorerPreview out = resource.previewRows("cms", "CONTENTSTATUS", null, null);
    assertEquals(List.of("ID"), out.getColumns());
    verify(adaptor).previewRows("cms", "CONTENTSTATUS", null, 25);
  }

  @Test
  public void previewRowsForwardsExplicitLimitAndSchema() {
    DatabaseExplorerPreview preview = new DatabaseExplorerPreview();
    when(adaptor.previewRows(eq("cms"), eq("T"), eq("PUBLIC"), eq(10))).thenReturn(preview);
    assertSame(preview, resource.previewRows("cms", "T", "PUBLIC", "10"));
  }

  @Test
  public void previewRowsBlankSchemaSearchesAllSchemas() {
    DatabaseExplorerPreview preview = new DatabaseExplorerPreview();
    when(adaptor.previewRows(eq("cms"), eq("T"), eq(null), eq(25))).thenReturn(preview);
    assertSame(preview, resource.previewRows("cms", "T", "  ", ""));
  }

  @Test
  public void previewRowsInvalidLimitIs400() {
    for (String bad : new String[] {"0", "-3", "many", "10;DROP"}) {
      WebApplicationException ex =
          assertThrows(
              WebApplicationException.class,
              () -> resource.previewRows("cms", "CONTENTSTATUS", null, bad));
      assertEquals(400, ex.getResponse().getStatus(), "limit=" + bad);
      assertEquals(DatabaseExplorerResource.INVALID_LIMIT, ex.getMessage());
    }
    verify(adaptor, never()).previewRows(any(), any(), any(), anyInt());
  }

  @Test
  public void previewRowsUnknownTableIs404WithoutEcho() {
    when(adaptor.previewRows(eq("cms"), eq("NOPE"), eq(null), eq(25))).thenReturn(null);
    when(adaptor.listTables(eq("cms"))).thenReturn(List.of());
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.previewRows("cms", "NOPE", null, "25"));
    assertEquals(404, ex.getResponse().getStatus());
    assertEquals(DatabaseExplorerResource.TABLE_NOT_FOUND, ex.getMessage());
    assertFalse(ex.getMessage().contains("NOPE"));
  }

  @Test
  public void parsePreviewLimitDefaultsAndRejects() {
    assertEquals(25, DatabaseExplorerResource.parsePreviewLimit(null));
    assertEquals(25, DatabaseExplorerResource.parsePreviewLimit("  "));
    assertEquals(10, DatabaseExplorerResource.parsePreviewLimit("10"));
    assertThrows(
        WebApplicationException.class, () -> DatabaseExplorerResource.parsePreviewLimit("0"));
    assertThrows(
        WebApplicationException.class, () -> DatabaseExplorerResource.parsePreviewLimit("x"));
  }

  @Test
  public void looksLikeRawSecretOrSql() {
    assertTrue(DatabaseExplorerResource.looksLikeRawSecretOrSql("jdbc:h2:mem:x"));
    assertTrue(DatabaseExplorerResource.looksLikeRawSecretOrSql("password=secret"));
    // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #8146, parent #8120/PR #8144) — Windows-path literal is detection-pattern test input to looksLikeRawSecretOrSql, not filesystem construction.
    assertTrue(DatabaseExplorerResource.looksLikeRawSecretOrSql("C:\\Windows\\secret"));
    assertFalse(DatabaseExplorerResource.looksLikeRawSecretOrSql("Invalid datasource"));
    assertFalse(DatabaseExplorerResource.looksLikeRawSecretOrSql("Datasource is not allow-listed"));
  }

  @Test
  public void missingAdaptorReturnsServiceUnavailableOnListTables() {
    DatabaseExplorerResource bare = new DatabaseExplorerResource();
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> bare.listTables("cms"));
    assertEquals(503, ex.getResponse().getStatus());
    verify(adaptor, never()).listTables(any());
  }
}
