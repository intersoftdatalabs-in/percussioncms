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
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.percussion.cms.objectstore.PSAaRelationship;
import com.percussion.design.objectstore.PSLocator;
import com.percussion.rest.assembly.AssemblyRevisionCompare;
import com.percussion.rest.assembly.AssemblyRevisionCompareField;
import com.percussion.rest.assembly.AssemblyRevisionCompareItem;
import com.percussion.rest.assembly.AssemblyRevisionCompareSlot;
import com.percussion.services.assembly.IPSTemplateSlot;
import com.percussion.share.dao.impl.PSContentItem;
import com.percussion.utils.guid.IPSGuid;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

@Tag("UnitTest")
class AssemblyRevisionCompareBuilderTest {

  private static final int CONTENT_ID = 100;
  private static final int TEMPLATE_ID = 7;

  @Test
  void compare_returnsNullWhenTemplateMissing() {
    AssemblyRevisionCompareBuilder builder =
        builder(null, revisions(), relationshipLookup());

    assertNull(builder.compare(CONTENT_ID, TEMPLATE_ID, 1, 2));
  }

  @Test
  void compare_returnsNullWhenEitherRevisionMissing() {
    Map<Integer, PSContentItem> items = new HashMap<>();
    items.put(1, item("Title one"));
    AssemblyRevisionCompareBuilder builder = builder(slots(), items, relationshipLookup());

    assertNull(builder.compare(CONTENT_ID, TEMPLATE_ID, 1, 2));
  }

  @Test
  void compare_reportsChangedAndUnchangedFieldRows() {
    AssemblyRevisionCompareBuilder builder = builder(slots(), revisions(), relationshipLookup());

    AssemblyRevisionCompare out = builder.compare(CONTENT_ID, TEMPLATE_ID, 1, 2);

    assertEquals(CONTENT_ID, out.getContentId());
    assertEquals(TEMPLATE_ID, out.getTemplateId());
    assertEquals(1, out.getRev1());
    assertEquals(2, out.getRev2());
    assertTrue(out.getLeftPreviewUrl().contains("sys_revision=1"));
    assertTrue(out.getRightPreviewUrl().contains("sys_revision=2"));

    Map<String, AssemblyRevisionCompareField> byName = new LinkedHashMap<>();
    for (AssemblyRevisionCompareField row : out.getFields()) {
      byName.put(row.getName(), row);
    }
    assertTrue(byName.get("sys_title").isChanged());
    assertEquals("Title one", byName.get("sys_title").getLeftValue());
    assertEquals("Title two", byName.get("sys_title").getRightValue());
    assertEquals("same", byName.get("body").getLeftValue());
    assertEquals("same", byName.get("body").getRightValue());
    assertEquals(false, byName.get("body").isChanged());
  }

  @Test
  void compare_reportsAddedRemovedAndMovedSlotItems() {
    AssemblyRevisionCompareBuilder builder = builder(slots(), revisions(), relationshipLookup());

    AssemblyRevisionCompare out = builder.compare(CONTENT_ID, TEMPLATE_ID, 1, 3);

    assertEquals(1, out.getSlots().size());
    AssemblyRevisionCompareSlot slot = out.getSlots().get(0);
    assertEquals(5, slot.getSlotId());
    assertEquals("main", slot.getName());
    assertEquals("Main", slot.getLabel());
    // rev1: 201, 202. rev3: 202, 203. 203 added, 201 removed, 202 moved.
    assertEquals(List.of(203), slot.getAdded());
    assertEquals(List.of(201), slot.getRemoved());
    assertEquals(List.of(202), slot.getMoved());
    assertTrue(slot.isChanged());
    assertEquals(List.of(201, 202), contentIds(slot.getLeftItems()));
    assertEquals(List.of(202, 203), contentIds(slot.getRightItems()));
    assertEquals("Snippet 202", slot.getRightItems().get(0).getName());
  }

  @Test
  void compare_slotWithSameItemsInSameOrderIsUnchanged() {
    AssemblyRevisionCompareBuilder builder = builder(slots(), revisions(), relationshipLookup());

    AssemblyRevisionCompare out = builder.compare(CONTENT_ID, TEMPLATE_ID, 1, 2);

    AssemblyRevisionCompareSlot slot = out.getSlots().get(0);
    assertTrue(slot.getAdded().isEmpty());
    assertTrue(slot.getRemoved().isEmpty());
    assertTrue(slot.getMoved().isEmpty());
    assertEquals(false, slot.isChanged());
  }

  @Test
  void compare_duplicateSnippetIdsAreMatchedByOccurrence() {
    AssemblyRevisionCompareBuilder builder =
        builder(
            slots(),
            revisions(),
            (contentId, revision, slotId) -> {
              List<PSAaRelationship> out = new ArrayList<>();
              if (revision == 1) {
                out.add(relationship(201, 1));
                out.add(relationship(201, 2));
              } else {
                out.add(relationship(201, 1));
                out.add(relationship(201, 2));
              }
              return out;
            });

    AssemblyRevisionCompare out = builder.compare(CONTENT_ID, TEMPLATE_ID, 1, 2);

    AssemblyRevisionCompareSlot slot = out.getSlots().get(0);
    assertTrue(slot.getAdded().isEmpty());
    assertTrue(slot.getRemoved().isEmpty());
    assertTrue(slot.getMoved().isEmpty());
    assertTrue(slot.getRetemplated().isEmpty());
    assertEquals(false, slot.isChanged());
  }

  @Test
  void compare_reportsTemplateChangesForItemsKeptInPlace() {
    AssemblyRevisionCompareBuilder builder = builder(slots(), revisions(), relationshipLookup());

    AssemblyRevisionCompare out = builder.compare(CONTENT_ID, TEMPLATE_ID, 1, 4);

    AssemblyRevisionCompareSlot slot = out.getSlots().get(0);
    assertEquals(List.of(202), slot.getRetemplated());
    assertTrue(slot.isChanged());
  }

  @Test
  void compare_ordersSlotItemsBySortRank() {
    AssemblyRevisionCompareBuilder builder = builder(slots(), revisions(), relationshipLookup());

    AssemblyRevisionCompare out = builder.compare(CONTENT_ID, TEMPLATE_ID, 1, 2);

    // relationshipLookup returns rev1 unsorted (202 rank 2, 201 rank 1).
    assertEquals(List.of(201, 202), contentIds(out.getSlots().get(0).getLeftItems()));
  }

  // ---- fixtures ----------------------------------------------------------

  private static AssemblyRevisionCompareBuilder builder(
      List<IPSTemplateSlot> slots,
      Map<Integer, PSContentItem> items,
      AssemblyRevisionCompareBuilder.SlotRelationshipLoader relationships) {
    return new AssemblyRevisionCompareBuilder(
        (contentId, revision) -> items.get(revision),
        templateId -> slots,
        relationships,
        ids -> {
          Map<Integer, String> names = new LinkedHashMap<>();
          for (Integer id : ids) {
            names.put(id, "Snippet " + id);
          }
          return names;
        },
        (contentId, templateId, revision) ->
            "/Rhythmyx/assembler/render?sys_contentid="
                + contentId
                + "&sys_template="
                + templateId
                + "&sys_revision="
                + revision);
  }

  private static Map<Integer, PSContentItem> revisions() {
    Map<Integer, PSContentItem> items = new HashMap<>();
    items.put(1, item("Title one"));
    items.put(2, item("Title two"));
    items.put(3, item("Title three"));
    items.put(4, item("Title four"));
    return items;
  }

  private static PSContentItem item(String title) {
    PSContentItem item = new PSContentItem();
    Map<String, Object> fields = new HashMap<>();
    fields.put("sys_title", title);
    fields.put("body", "same");
    item.setFields(fields);
    return item;
  }

  private static List<IPSTemplateSlot> slots() {
    IPSTemplateSlot slot = mock(IPSTemplateSlot.class);
    IPSGuid slotGuid = mock(IPSGuid.class);
    when(slotGuid.getUUID()).thenReturn(5);
    when(slot.getGUID()).thenReturn(slotGuid);
    when(slot.getName()).thenReturn("main");
    when(slot.getLabel()).thenReturn("Main");
    List<IPSTemplateSlot> out = new ArrayList<>();
    out.add(slot);
    return out;
  }

  private static AssemblyRevisionCompareBuilder.SlotRelationshipLoader relationshipLookup() {
    return (contentId, revision, slotId) -> {
      List<PSAaRelationship> out = new ArrayList<>();
      if (revision == 1) {
        // deliberately unsorted: the builder must order by sort rank
        out.add(relationship(202, 2));
        out.add(relationship(201, 1));
      } else if (revision == 2) {
        out.add(relationship(201, 1));
        out.add(relationship(202, 2));
      } else if (revision == 3) {
        out.add(relationship(202, 1));
        out.add(relationship(203, 2));
      } else if (revision == 4) {
        // same snippets and positions as rev1, but 202 renders with a new template
        out.add(relationship(201, 1, 9));
        out.add(relationship(202, 2, 11));
      }
      return out;
    };
  }

  private static PSAaRelationship relationship(int dependentId, int sortRank) {
    return relationship(dependentId, sortRank, 9);
  }

  private static PSAaRelationship relationship(int dependentId, int sortRank, int templateUUID) {
    PSAaRelationship rel = mock(PSAaRelationship.class);
    when(rel.getDependent()).thenReturn(new PSLocator(dependentId, 1));
    IPSGuid templateId = mock(IPSGuid.class);
    when(templateId.getUUID()).thenReturn(templateUUID);
    when(rel.getTemplateId()).thenReturn(templateId);
    when(rel.getSortRank()).thenReturn(sortRank);
    return rel;
  }

  private static List<Integer> contentIds(List<AssemblyRevisionCompareItem> items) {
    List<Integer> out = new ArrayList<>();
    for (AssemblyRevisionCompareItem item : items) {
      out.add(item.getContentId());
    }
    return out;
  }
}
