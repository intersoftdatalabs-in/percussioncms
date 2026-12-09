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
import static org.junit.jupiter.api.Assertions.assertNotSame;
import static org.junit.jupiter.api.Assertions.assertNull;

import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * {@link PSCategory#clone()} must field-copy without {@code super.clone()}: the WAR can load
 * perc-system's {@code PSAbstractDataObject} (no {@code clone()}), so the call would resolve to
 * {@code Object.clone()} instead of the BeanUtils copy (issue #7978). Same pattern as {@code
 * PSUser#clone()} / {@code PSRole#clone()}.
 */
class PSCategoryCloneTest {

  @Test
  void cloneCopiesAllFieldsWithoutSuperClone() throws Exception {
    var category = new PSCategory();
    category.setTitle("News");
    category.setAllowedSites("mysite");
    var node = new PSCategoryNode();
    node.setId("n1");
    node.setTitle("Top story");
    category.setTopLevelNodes(new ArrayList<>(List.of(node)));

    var copy = category.clone();

    assertNotSame(category, copy);
    assertEquals("News", copy.getTitle());
    // allowedSites was previously carried only by the BeanUtils base copy.
    assertEquals("mysite", copy.getAllowedSites());
    assertEquals(1, copy.getTopLevelNodes().size());
    assertEquals("n1", copy.getTopLevelNodes().get(0).getId());
  }

  @Test
  void cloneDeepCopiesTopLevelNodes() throws Exception {
    var category = new PSCategory();
    category.setTitle("News");
    category.setTopLevelNodes(new ArrayList<>());

    var copy = category.clone();
    category.getTopLevelNodes().add(new PSCategoryNode());

    assertEquals(0, copy.getTopLevelNodes().size());
  }

  @Test
  void clonePreservesNullTopLevelNodes() throws Exception {
    var category = new PSCategory();
    category.setTitle("News");
    category.setTopLevelNodes(null);

    var copy = category.clone();

    assertNull(copy.getTopLevelNodes());
  }

  @Test
  void cloneNeverDispatchesToShadowableSuperClone() throws Exception {
    SuperCloneDispatchAudit.assertNoSuperCloneDispatch(PSCategory.class);
  }
}
