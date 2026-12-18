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
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** Nested JSON document path parsing/projection/extraction (#8405, PDT-02/MAP-02). */
class PSPipelineNestedJsonTest {

  @Test
  void parsePath_acceptsSlashJsonPathAndDottedSpellings() {
    assertEquals(List.of("a", "b", "c"), PSPipelineNestedJson.parsePath("a/b/c"));
    assertEquals(List.of("a", "b", "c"), PSPipelineNestedJson.parsePath("$.a.b.c"));
    assertEquals(List.of("a", "b", "c"), PSPipelineNestedJson.parsePath("a.b.c"));
    assertEquals(List.of("a", "b", "c"), PSPipelineNestedJson.parsePath(" a / b / c "));
  }

  @Test
  void parsePath_stripsAttributeMarkersAndRejectsUnsafeSegments() {
    assertEquals(List.of("link", "url"), PSPipelineNestedJson.parsePath("link/@url"));
    assertEquals(List.of("a", "0"), PSPipelineNestedJson.parsePath("a/0"));
    assertTrue(PSPipelineNestedJson.parsePath("a/has space").isEmpty());
    assertTrue(PSPipelineNestedJson.parsePath("a[0]").isEmpty());
    assertTrue(PSPipelineNestedJson.parsePath("").isEmpty());
    assertTrue(PSPipelineNestedJson.parsePath(null).isEmpty());
    assertTrue(PSPipelineNestedJson.parsePath("$").isEmpty());
  }

  @Test
  void nestedJsonPath_requiresTwoSegmentsAndNoAttributeSegment() {
    assertTrue(PSPipelineNestedJson.isNestedJsonPath("a/b/c"));
    assertTrue(PSPipelineNestedJson.isNestedJsonPath("$.a.b.c"));
    assertFalse(PSPipelineNestedJson.isNestedJsonPath("a"));
    assertFalse(PSPipelineNestedJson.isNestedJsonPath("link/@url"));
    assertFalse(PSPipelineNestedJson.isNestedJsonPath("Properties/@Type"));
    assertTrue(PSPipelineNestedJson.isMultiSegmentPath("link/@url"));
  }

  @Test
  void putNested_buildsMapTreeAndSiblingLeavesShareParents() {
    Map<String, Object> root = new LinkedHashMap<>();
    PSPipelineNestedJson.putNested(root, List.of("address", "city"), "Austin");
    PSPipelineNestedJson.putNested(root, List.of("address", "zip"), "78701");
    PSPipelineNestedJson.putNested(root, List.of("items", "0", "sku"), "X1");

    assertEquals("Austin", PSPipelineNestedJson.findNested(root, List.of("address", "city")));
    assertEquals("78701", PSPipelineNestedJson.findNested(root, List.of("address", "zip")));
    assertEquals("X1", PSPipelineNestedJson.findNested(root, List.of("items", "0", "sku")));
  }

  @Test
  void findNested_distinguishesAbsentFromPresentNullAndIsCaseInsensitive() {
    Map<String, Object> inner = new LinkedHashMap<>();
    inner.put("City", null);
    Map<String, Object> root = new LinkedHashMap<>();
    root.put("address", inner);

    assertNull(PSPipelineNestedJson.findNested(root, List.of("ADDRESS", "city")));
    assertEquals(
        PSPipelineNestedJson.ABSENT,
        PSPipelineNestedJson.findNested(root, List.of("address", "zip")));
    assertEquals(
        PSPipelineNestedJson.ABSENT,
        PSPipelineNestedJson.findNested(root, List.of("address", "city", "deeper")));
  }

  @Test
  void hugeArrayIndex_isRejectedInsteadOfAllocating() {
    // Regression (#8405 agy BLOCK 3): an unbounded index must not pad a list toward OOM.
    assertTrue(PSPipelineNestedJson.parsePath("items/100000/sku").isEmpty());
    assertTrue(PSPipelineNestedJson.parsePath("items/2147483647/sku").isEmpty());
    // int-overflow indexes parse to -1 internally and must still be rejected (#8405 round-4).
    assertTrue(PSPipelineNestedJson.parsePath("items/2147483648/sku").isEmpty());
    assertTrue(PSPipelineNestedJson.parsePath("items/9999999999/sku").isEmpty());
    Map<String, Object> root = new LinkedHashMap<>();
    root.put("items", new java.util.ArrayList<>());
    PSPipelineNestedJson.putNested(root, List.of("items", "100000", "sku"), "X");
    assertTrue(((java.util.List<?>) root.get("items")).isEmpty());
    assertEquals(List.of("items", "999", "sku"), PSPipelineNestedJson.parsePath("items/999/sku"));
  }

  @Test
  void leafAndDotJoined_helpers() {
    assertEquals("c", PSPipelineNestedJson.leafSegment("a/b/c"));
    assertEquals("url", PSPipelineNestedJson.leafSegment("link/@url"));
    assertEquals("a.b.c", PSPipelineNestedJson.dotJoinedPath("$.a.b.c"));
    assertNull(PSPipelineNestedJson.leafSegment("not a path!"));
  }
}
