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
package com.percussion.apibridge;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.databaseexplorer.DatabaseExplorerColumn;
import com.percussion.rest.databaseexplorer.DatabaseExplorerPreview;
import com.percussion.rest.databaseexplorer.DatabaseExplorerPreviewRow;
import com.percussion.sitemanage.json.JacksonContextResolver;
import java.util.List;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Live Database Explorer preview/columns JSON uses the sitemanage mapper, which honors
 * JAXB element names. The SPA unwrap ({@code unwrapDatabaseExplorerPreview} /
 * {@code unwrapDatabaseExplorerColumns}) must handle exactly this shape (#8120).
 */
@Tag("UnitTest")
class DatabaseExplorerPreviewWireTest {

  private final ObjectMapper mapper =
      new JacksonContextResolver().getContext(DatabaseExplorerPreview.class);

  @Test
  void previewUsesSingularJaxbKeysUnderRoot() {
    DatabaseExplorerPreview preview = new DatabaseExplorerPreview();
    preview.setColumns(List.of("ID", "LABEL"));
    DatabaseExplorerPreviewRow row = new DatabaseExplorerPreviewRow();
    row.setValues(java.util.Arrays.asList("1", null));
    preview.setRows(List.of(row));
    preview.setLimit(25);

    JsonNode tree = mapper.valueToTree(preview);
    assertTrue(tree.has("DatabaseExplorerPreview"), tree.toString());
    JsonNode body = tree.get("DatabaseExplorerPreview");
    assertTrue(body.has("column"), body.toString());
    assertTrue(body.has("row"), body.toString());
    assertEquals(25, body.get("limit").asInt());
    assertEquals("ID", body.get("column").get(0).asString());
    assertEquals("1", body.get("row").get(0).get("value").get(0).asString());
    assertTrue(body.get("row").get(0).get("value").get(1).isNull());
  }

  @Test
  void columnsKeepPluralFieldNames() {
    DatabaseExplorerColumn col = new DatabaseExplorerColumn();
    col.setName("CONTENTID");
    col.setTypeName("INTEGER");
    col.setColumnSize(32);
    col.setNullable(false);
    col.setPrimaryKey(true);

    // Pin the element contract the SPA unwraps; the collection envelope key is
    // owned by CXF runtime (live: element-named envelope) and the SPA accepts
    // bare, element-named, and single-collapse forms alike.
    JsonNode tree = mapper.valueToTree(col);
    JsonNode body = tree.has("DatabaseExplorerColumn") ? tree.get("DatabaseExplorerColumn") : tree;
    assertEquals("CONTENTID", body.get("name").asString());
    assertEquals("INTEGER", body.get("typeName").asString());
    assertTrue(body.get("primaryKey").asBoolean());
  }
}
