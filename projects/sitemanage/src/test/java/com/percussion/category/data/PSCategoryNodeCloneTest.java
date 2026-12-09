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
package com.percussion.category.data;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotSame;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * {@link PSCategoryNode#clone()} must field-copy without {@code super.clone()}: the WAR can load
 * perc-system's {@code PSAbstractDataObject} (no {@code clone()}), so the call would resolve to
 * {@code Object.clone()} instead of the BeanUtils copy (issue #7978). Same pattern as {@code
 * PSUser#clone()} / {@code PSRole#clone()}.
 */
class PSCategoryNodeCloneTest {

  @Test
  void cloneCopiesAllFieldsWithoutSuperClone() throws Exception {
    var node = sampleNode();
    var child = new PSCategoryNode();
    child.setId("child");
    child.setTitle("Child");
    node.setChildNodes(new ArrayList<>(List.of(child)));

    var copy = node.clone();

    assertNotSame(node, copy);
    assertEquals("n1", copy.getId());
    assertEquals("Top story", copy.getTitle());
    assertFalse(copy.isSelectable());
    assertEquals("prev", copy.getPreviousCategoryName());
    assertFalse(copy.isShowInPgMetaData());
    assertFalse(copy.isInitialViewCollapsed());
    assertEquals("creator", copy.getCreatedBy());
    assertEquals(LocalDateTime.of(2026, 3, 4, 5, 6, 7), copy.getCreationDate());
    assertEquals("editor", copy.getLastModifiedBy());
    assertEquals(LocalDateTime.of(2026, 5, 6, 7, 8, 9), copy.getLastModifiedDate());
    assertTrue(copy.isDeleted());
    assertEquals("old-id", copy.getOldId());
    assertEquals("mysite", copy.getAllowedSites());
    // publishDate/selected were previously carried only by the BeanUtils base copy.
    assertEquals(LocalDateTime.of(2026, 7, 8, 9, 10, 11), copy.getPublishDate());
    assertTrue(copy.isSelected());
    assertEquals(1, copy.getChildNodes().size());
    assertEquals("child", copy.getChildNodes().get(0).getId());
  }

  @Test
  void cloneDeepCopiesChildNodes() throws Exception {
    var node = sampleNode();
    node.setChildNodes(new ArrayList<>());

    var copy = node.clone();
    node.getChildNodes().add(new PSCategoryNode());

    assertEquals(0, copy.getChildNodes().size());
  }

  @Test
  void clonePreservesNullChildNodes() throws Exception {
    var node = sampleNode();
    node.setChildNodes(null);

    var copy = node.clone();

    assertNull(copy.getChildNodes());
  }

  @Test
  void cloneNeverDispatchesToShadowableSuperClone() throws Exception {
    SuperCloneDispatchAudit.assertNoSuperCloneDispatch(PSCategoryNode.class);
  }

  private static PSCategoryNode sampleNode() {
    var node = new PSCategoryNode();
    node.setId("n1");
    node.setTitle("Top story");
    node.setSelectable(false);
    node.setPreviousCategoryName("prev");
    node.setShowInPgMetaData(false);
    node.setInitialViewCollapsed(false);
    node.setCreatedBy("creator");
    node.setCreationDate(LocalDateTime.of(2026, 3, 4, 5, 6, 7));
    node.setLastModifiedBy("editor");
    node.setLastModifiedDate(LocalDateTime.of(2026, 5, 6, 7, 8, 9));
    node.setPublishDate(LocalDateTime.of(2026, 7, 8, 9, 10, 11));
    node.setDeleted(true);
    node.setSelected(true);
    node.setOldId("old-id");
    node.setAllowedSites("mysite");
    return node;
  }
}
