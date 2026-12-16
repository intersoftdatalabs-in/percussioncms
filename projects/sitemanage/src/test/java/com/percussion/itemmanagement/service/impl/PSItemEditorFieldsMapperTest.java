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
package com.percussion.itemmanagement.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.itemmanagement.data.PSItemEditorField;
import com.percussion.itemmanagement.data.PSItemEditorFields;
import com.percussion.share.dao.impl.PSContentItem;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

@Tag("UnitTest")
class PSItemEditorFieldsMapperTest {

  @Test
  void omitsSystemFieldsExceptTitle() {
    assertTrue(PSItemEditorFieldsMapper.isEditableFieldName("sys_title"));
    assertTrue(PSItemEditorFieldsMapper.isEditableFieldName("sys_communityid"));
    assertTrue(PSItemEditorFieldsMapper.isEditableFieldName("displaytitle"));
    assertFalse(PSItemEditorFieldsMapper.isEditableFieldName("sys_contentid"));
    assertFalse(PSItemEditorFieldsMapper.isEditableFieldName("sys_workflowid"));
    assertFalse(PSItemEditorFieldsMapper.isEditableFieldName(""));
  }

  @Test
  void stringifiesScalarsAndSkipsBinary() {
    assertEquals("", PSItemEditorFieldsMapper.stringifyFieldValue(null));
    assertEquals("hello", PSItemEditorFieldsMapper.stringifyFieldValue("hello"));
    assertEquals("7", PSItemEditorFieldsMapper.stringifyFieldValue(7));
    assertEquals("true", PSItemEditorFieldsMapper.stringifyFieldValue(true));
    assertNull(PSItemEditorFieldsMapper.stringifyFieldValue(new byte[] {1, 2}));
    assertEquals("a", PSItemEditorFieldsMapper.stringifyFieldValue(List.of("a")));
    assertEquals("", PSItemEditorFieldsMapper.stringifyFieldValue(List.of()));
  }

  @Test
  void stringifiesMultiValueCollectionsWithoutTruncation() {
    // #8170: every element survives, joined on MULTI_VALUE_SEPARATOR.
    assertEquals(
        "a\nb", PSItemEditorFieldsMapper.stringifyFieldValue(List.of("a", "b")));
    assertEquals(
        "a\nb\nc", PSItemEditorFieldsMapper.stringifyFieldValue(List.of("a", "b", "c")));
    assertEquals(
        "1\n2", PSItemEditorFieldsMapper.stringifyFieldValue(List.of(1, 2)));
    // Binary and null elements are skipped, not stringified as text.
    assertEquals(
        "a\nb",
        PSItemEditorFieldsMapper.stringifyFieldValue(
            java.util.Arrays.asList("a", new byte[] {1, 2}, null, "b")));
    // A collection holding only binary values stringifies to empty.
    assertEquals(
        "", PSItemEditorFieldsMapper.stringifyFieldValue(List.of(new byte[] {1, 2})));
  }

  @Test
  void splitMultiValueInvertsStringify() {
    assertTrue(PSItemEditorFieldsMapper.splitMultiValue(null).isEmpty());
    assertTrue(PSItemEditorFieldsMapper.splitMultiValue("").isEmpty());
    assertEquals(List.of("a"), PSItemEditorFieldsMapper.splitMultiValue("a"));
    assertEquals(
        List.of("a", "b"), PSItemEditorFieldsMapper.splitMultiValue("a\nb"));
    assertEquals(
        List.of("a", "", "b"), PSItemEditorFieldsMapper.splitMultiValue("a\n\nb"));
  }

  @Test
  void multiValueRoundTripPreservesEveryElement() {
    // Read: a stored Collection surfaces every value on the wire.
    PSContentItem item = new PSContentItem();
    Map<String, Object> fields = new HashMap<>();
    fields.put("interests", new java.util.ArrayList<>(List.of("news", "events")));
    fields.put("displaytitle", "A");
    item.setFields(fields);

    PSItemEditorFields out =
        PSItemEditorFieldsMapper.fromContentItem(item, "admin");
    String wire =
        out.getFields().stream()
            .filter(f -> "interests".equals(f.getName()))
            .map(PSItemEditorField::getValue)
            .findFirst()
            .orElseThrow();
    assertEquals("news\nevents", wire);

    // Write: the same wire value lands back as a List, not first-only.
    PSItemEditorFieldsMapper.applyUpdates(
        item, List.of(new PSItemEditorField("interests", wire)));
    assertEquals(List.of("news", "events"), item.getFields().get("interests"));

    // Scalars keep the historical String store.
    PSItemEditorFieldsMapper.applyUpdates(
        item, List.of(new PSItemEditorField("displaytitle", "B")));
    assertEquals("B", item.getFields().get("displaytitle"));

    // Multi-line scalars (long text, HTML) are never split: only a stored
    // Collection shape implies multi intent, so single-value fields cannot
    // corrupt on save.
    PSItemEditorFieldsMapper.applyUpdates(
        item, List.of(new PSItemEditorField("displaytitle", "line one\nline two")));
    assertEquals("line one\nline two", item.getFields().get("displaytitle"));

    // A separator in a new value with no stored shape stays a String (the
    // same value the next read surfaces); truncation never drops a segment.
    PSItemEditorFieldsMapper.applyUpdates(
        item, List.of(new PSItemEditorField("tags", "a\nb")));
    assertEquals("a\nb", item.getFields().get("tags"));

    // Clearing a multi field stores an empty List.
    PSItemEditorFieldsMapper.applyUpdates(
        item, List.of(new PSItemEditorField("interests", "")));
    assertEquals(List.of(), item.getFields().get("interests"));
  }

  @Test
  void fromContentItemMapsEditableScalars() {
    PSContentItem item = new PSContentItem();
    item.setId("42");
    item.setType("percPage");
    item.setName("Home");
    Map<String, Object> fields = new java.util.LinkedHashMap<>();
    fields.put("sys_title", "Home");
    fields.put("sys_contentid", "42");
    fields.put("displaytitle", "Welcome");
    fields.put("body", new byte[] {1});
    item.setFields(fields);

    PSItemEditorFields out = PSItemEditorFieldsMapper.fromContentItem(item, "admin");
    assertEquals("42", out.getContentId());
    assertEquals("percPage", out.getContentType());
    assertEquals("Home", out.getName());
    assertEquals("admin", out.getCheckoutUser());
    assertEquals(2, out.getFields().size());
    // #8204: the item's field order survives instead of an alphabetical sort.
    assertEquals("sys_title", out.getFields().get(0).getName());
    assertEquals("Home", out.getFields().get(0).getValue());
    assertEquals("displaytitle", out.getFields().get(1).getName());
    assertEquals("Welcome", out.getFields().get(1).getValue());
  }

  @Test
  void fromContentItemPreservesInsertionOrderForSequenceSorting() {
    // #8204: the React editor orders rows by content-type sequence; the
    // mapper must not reshuffle them alphabetically first.
    PSContentItem item = new PSContentItem();
    Map<String, Object> fields = new java.util.LinkedHashMap<>();
    fields.put("z_last", "1");
    fields.put("a_first", "2");
    fields.put("m_middle", "3");
    item.setFields(fields);

    PSItemEditorFields out = PSItemEditorFieldsMapper.fromContentItem(item, "");
    assertEquals(
        List.of("z_last", "a_first", "m_middle"),
        out.getFields().stream().map(PSItemEditorField::getName).toList());
  }

  @Test
  void applyUpdatesIgnoresSystemExceptTitle() {
    PSContentItem item = new PSContentItem();
    Map<String, Object> fields = new HashMap<>();
    fields.put("sys_title", "Old");
    fields.put("sys_contentid", "42");
    fields.put("displaytitle", "A");
    item.setFields(fields);

    PSItemEditorFieldsMapper.applyUpdates(
        item,
        List.of(
            new PSItemEditorField("sys_title", "New"),
            new PSItemEditorField("sys_contentid", "99"),
            new PSItemEditorField("displaytitle", "B")));

    assertEquals("New", item.getFields().get("sys_title"));
    assertEquals("42", item.getFields().get("sys_contentid"));
    assertEquals("B", item.getFields().get("displaytitle"));
  }

  @Test
  void applyUpdatesWritesCommunityId() {
    PSContentItem item = new PSContentItem();
    Map<String, Object> fields = new HashMap<>();
    fields.put("sys_communityid", "10");
    item.setFields(fields);
    PSItemEditorFieldsMapper.applyUpdates(item, List.of(new PSItemEditorField("sys_communityid", "20")));
    assertEquals("20", item.getFields().get("sys_communityid"));
  }

  @Test
  void fillCommunityWhenAbsentCopiesStatusIdAndKeepsExplicitValue() {
    PSItemEditorFields missing = new PSItemEditorFields();
    PSItemEditorFieldsMapper.fillCommunityWhenAbsent(missing, 20);
    assertEquals("20", missing.getFields().get(0).getValue());

    PSItemEditorFields cleared = new PSItemEditorFields();
    cleared.setFields(List.of(new PSItemEditorField("sys_communityid", "")));
    PSItemEditorFieldsMapper.fillCommunityWhenAbsent(cleared, 20);
    assertEquals("", cleared.getFields().get(0).getValue());

    PSItemEditorFields ignored = new PSItemEditorFields();
    PSItemEditorFieldsMapper.fillCommunityWhenAbsent(ignored, 0);
    assertTrue(ignored.getFields().isEmpty());
  }

  @Test
  void communityClearIsBlankOnlyAndEmptyOptionIsKept() {
    assertFalse(PSItemEditorFieldsMapper.isCommunityClear(null));
    assertFalse(PSItemEditorFieldsMapper.isCommunityClear(List.of()));
    assertFalse(
        PSItemEditorFieldsMapper.isCommunityClear(List.of(new PSItemEditorField("sys_title", ""))));
    assertFalse(
        PSItemEditorFieldsMapper.isCommunityClear(
            List.of(new PSItemEditorField("sys_communityid", "20"))));
    assertTrue(
        PSItemEditorFieldsMapper.isCommunityClear(
            List.of(new PSItemEditorField("sys_communityid", ""))));
    assertTrue(
        PSItemEditorFieldsMapper.isCommunityClear(
            List.of(new PSItemEditorField("sys_communityid", "  "))));

    PSItemEditorFields empty = new PSItemEditorFields();
    PSItemEditorFieldsMapper.presentEmptyCommunity(empty);
    assertEquals("", empty.getFields().get(0).getValue());
    PSItemEditorFieldsMapper.presentEmptyCommunity(empty);
    assertEquals(1, empty.getFields().size());

    PSItemEditorFields kept = new PSItemEditorFields();
    kept.setFields(List.of(new PSItemEditorField("sys_communityid", "")));
    PSItemEditorFieldsMapper.presentEmptyCommunity(kept);
    assertEquals("", kept.getFields().get(0).getValue());
  }

  @Test
  void rejectInvalidYesNoLeavesNumericAndBlankAlone() {
    PSItemEditorField ok = new PSItemEditorField("no_propagate", "yes");
    ok.setDataType("boolean");
    PSItemEditorField blank = new PSItemEditorField("optional", "");
    blank.setDataType("boolean");
    PSItemEditorField qty = new PSItemEditorField("qty", "abc");
    qty.setDataType("integer");
    PSItemEditorFieldsMapper.rejectInvalidYesNo(List.of(ok, blank, qty));

    PSItemEditorField bad = new PSItemEditorField("no_propagate", "maybe");
    bad.setDataType("boolean");
    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class,
            () -> PSItemEditorFieldsMapper.rejectInvalidYesNo(List.of(bad)));
    assertTrue(ex.getMessage().contains("no_propagate"));
  }

  @Test
  void applyUpdatesStoresCanonicalYesNoAndLeavesSiblingText() {
    PSContentItem item = new PSContentItem();
    Map<String, Object> fields = new HashMap<>();
    fields.put("no_propagate", "yes");
    fields.put("summary", "Hello");
    item.setFields(fields);
    PSItemEditorField flag = new PSItemEditorField("no_propagate", " NO ");
    flag.setDataType("boolean");
    PSItemEditorFieldsMapper.applyUpdates(item, List.of(flag));
    assertEquals("no", item.getFields().get("no_propagate"));
    assertEquals("Hello", item.getFields().get("summary"));
  }
}
