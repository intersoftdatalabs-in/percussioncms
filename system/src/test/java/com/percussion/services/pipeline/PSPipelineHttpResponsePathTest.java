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

package com.percussion.services.pipeline;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.pipeline.http.PSPipelineHttpResponsePath;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** REST datasource response-path selector (Slice C part 2, parent #1690). */
@DisplayName("Pipeline HTTP response path (Slice C part 2)")
class PSPipelineHttpResponsePathTest {

  private static final String DOCUMENT =
      "{\"data\":{\"items\":[{\"sku\":\"A\"},{\"sku\":\"B\"}],\"total\":2},\"rows\":[{\"sku\":\"C\"}]}";

  @Test
  @DisplayName("allow-list accepts dotted member paths with indexes")
  void isAllowed_acceptsDottedPaths() {
    assertTrue(PSPipelineHttpResponsePath.isAllowed("$.data.items"));
    assertTrue(PSPipelineHttpResponsePath.isAllowed("$.rows[0].items"));
    assertTrue(PSPipelineHttpResponsePath.isAllowed("$.a"));
    assertFalse(PSPipelineHttpResponsePath.isAllowed(null));
    assertFalse(PSPipelineHttpResponsePath.isAllowed("  "));
    assertFalse(PSPipelineHttpResponsePath.isAllowed("data.items"));
    assertFalse(PSPipelineHttpResponsePath.isAllowed("$.data items"));
    assertFalse(PSPipelineHttpResponsePath.isAllowed("$.data..items"));
    assertFalse(PSPipelineHttpResponsePath.isAllowed("$.data[*]"));
    assertFalse(PSPipelineHttpResponsePath.isAllowed("$.data[-1]"));
    assertFalse(PSPipelineHttpResponsePath.isAllowed("$"));
  }

  @Test
  @DisplayName("allow-list agrees with the execution parser (segment and index bounds)")
  void isAllowed_agreesWithParser() {
    assertFalse(PSPipelineHttpResponsePath.isAllowed("$.a.a.a.a.a.a.a.a.a.a.a.a.a.a.a.a.a"));
    assertFalse(PSPipelineHttpResponsePath.isAllowed("$.items[2147483648]"));
    assertFalse(PSPipelineHttpResponsePath.isAllowed("$.items[99999999999999999999]"));
    assertTrue(PSPipelineHttpResponsePath.isAllowed("$.data.items[0].sku"));
  }

  @Test
  @DisplayName("blank path returns the whole document")
  void select_blankReturnsRoot() throws Exception {
    JSONObject root = new JSONObject(DOCUMENT);
    assertEquals(root.toString(), ((JSONObject) PSPipelineHttpResponsePath.select(root, null)).toString());
    assertEquals(root.toString(), ((JSONObject) PSPipelineHttpResponsePath.select(root, "  ")).toString());
  }

  @Test
  @DisplayName("select navigates members and indexes")
  void select_navigatesMembersAndIndexes() throws Exception {
    JSONObject root = new JSONObject(DOCUMENT);
    Object items = PSPipelineHttpResponsePath.select(root, "$.data.items");
    assertInstanceOf(JSONArray.class, items);
    assertEquals(2, ((JSONArray) items).length());

    Object first = PSPipelineHttpResponsePath.select(root, "$.data.items[0]");
    assertInstanceOf(JSONObject.class, first);
    assertEquals("A", ((JSONObject) first).getString("sku"));

    Object sku = PSPipelineHttpResponsePath.select(root, "$.rows[0].sku");
    assertEquals("C", sku);
  }

  @Test
  @DisplayName("select fails closed on missing nodes and shape mismatches")
  void select_failsClosed() throws Exception {
    JSONObject root = new JSONObject(DOCUMENT);
    assertThrows(
        PSPipelineIrException.class,
        () -> PSPipelineHttpResponsePath.select(root, "$.missing.items"));
    assertThrows(
        PSPipelineIrException.class,
        () -> PSPipelineHttpResponsePath.select(root, "$.data.items[9]"));
    assertThrows(
        PSPipelineIrException.class,
        () -> PSPipelineHttpResponsePath.select(root, "$.data.total.items"));
    assertThrows(
        PSPipelineIrException.class,
        () -> PSPipelineHttpResponsePath.select(root, "$.data.items.sku"));
    assertThrows(
        PSPipelineIrException.class, () -> PSPipelineHttpResponsePath.select(null, "$.data"));
  }

  @Test
  @DisplayName("select rejects non-allow-list paths")
  void select_rejectsBadPaths() throws Exception {
    JSONObject root = new JSONObject(DOCUMENT);
    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineHttpResponsePath.select(root, "$.data[*]"));
    assertTrue(ex.getMessage().contains("responsePath"), ex.getMessage());
  }
}
