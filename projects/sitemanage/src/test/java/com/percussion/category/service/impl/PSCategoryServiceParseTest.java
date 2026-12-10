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
package com.percussion.category.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.category.data.PSCategory;
import com.percussion.share.service.exception.PSDataServiceException;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

/**
 * Regression tests for issue #7989 (Admin -&gt; Categories empty, adding a root category errors
 * out).
 *
 * <p>The React Admin UI double-encoded the save payload (stringify in the component plus stringify
 * in the shared {@code post()} helper), so the server received a JSON string literal wrapping the
 * tree object and Jackson failed with "no String-argument constructor/factory method to deserialize
 * from String value". The endpoint must unwrap that shape instead of failing, and must surface a
 * {@link PSDataServiceException} (not a swallowed log plus null) for genuinely unparseable input.
 */
class PSCategoryServiceParseTest {

  private static final String TREE_JSON =
      "{\"title\":\"Categories\",\"topLevelNodes\":[{\"id\":\"cat-48jryv7wr\",\"title\":\"Colors\","
          + "\"selectable\":true,\"children\":[{\"id\":\"cat-leaf\",\"title\":\"Red\","
          + "\"selectable\":true,\"children\":[],\"createdBy\":\"admin\"}],"
          + "\"createdBy\":\"admin\"}]}";

  @Test
  void plainTreePayloadParsesWithNestedChildren() throws Exception {
    PSCategory parsed = PSCategoryService.parseCategoryTree(TREE_JSON);

    assertNotNull(parsed);
    assertEquals("Categories", parsed.getTitle());
    assertEquals(1, parsed.getTopLevelNodes().size());
    assertEquals("Colors", parsed.getTopLevelNodes().get(0).getTitle());
    assertEquals(
        1,
        parsed.getTopLevelNodes().get(0).getChildNodes().size(),
        "nested children must survive the parse");
    assertEquals(
        "Red", parsed.getTopLevelNodes().get(0).getChildNodes().get(0).getTitle());
  }

  @Test
  void childNodesAliasPayloadPreservesNestedChildren() throws Exception {
    // Payloads using the Java-field key (older React UI revisions, direct API users)
    // must not silently drop nested nodes.
    String aliasJson = TREE_JSON.replace("\"children\"", "\"childNodes\"");

    PSCategory parsed = PSCategoryService.parseCategoryTree(aliasJson);

    assertNotNull(parsed);
    assertEquals(1, parsed.getTopLevelNodes().size());
    assertEquals(
        1,
        parsed.getTopLevelNodes().get(0).getChildNodes().size(),
        "childNodes alias must map onto nested children");
    assertEquals(
        "Red", parsed.getTopLevelNodes().get(0).getChildNodes().get(0).getTitle());
  }

  @Test
  void doubleEncodedPayloadUnwrapsAndParses() throws Exception {
    // Exact failure shape from #7989: the tree object wrapped in a JSON string literal.
    String doubleEncoded = JsonMapper.builder().build().writeValueAsString(TREE_JSON);

    PSCategory parsed = PSCategoryService.parseCategoryTree(doubleEncoded);

    assertNotNull(parsed);
    assertEquals("Categories", parsed.getTitle());
    assertEquals(1, parsed.getTopLevelNodes().size());
    assertEquals("Colors", parsed.getTopLevelNodes().get(0).getTitle());
    assertEquals(1, parsed.getTopLevelNodes().get(0).getChildNodes().size());
  }

  @Test
  void unparseablePayloadThrowsDataServiceException() {
    PSDataServiceException ex =
        assertThrows(
            PSDataServiceException.class,
            () -> PSCategoryService.parseCategoryTree("{not valid json"));

    assertTrue(
        ex.getMessage() != null && ex.getMessage().contains("Could not parse category tree"),
        "expected a descriptive parse failure, got: " + ex.getMessage());
  }

  @Test
  void doubleEncodedGarbageThrowsDataServiceException() throws Exception {
    String wrappedGarbage =
        JsonMapper.builder().build().writeValueAsString("just a plain string");

    assertThrows(
        PSDataServiceException.class,
        () -> PSCategoryService.parseCategoryTree(wrappedGarbage));
  }

  @Test
  void blankPayloadRejected() {
    assertThrows(
        IllegalArgumentException.class, () -> PSCategoryService.parseCategoryTree("   "));
    assertThrows(
        IllegalArgumentException.class, () -> PSCategoryService.parseCategoryTree(null));
  }
}
