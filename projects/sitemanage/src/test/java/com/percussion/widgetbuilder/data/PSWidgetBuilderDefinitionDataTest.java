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
package com.percussion.widgetbuilder.data;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.widgetbuilder.PSWidgetBuilderDefinition;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * Hermetic behavioral tests for {@link PSWidgetBuilderDefinitionData} (Batch G, #9327), replacing
 * the migration placeholder. Covers default state, null-rejecting setters, DAO round-trips in
 * both directions, and equality.
 */
class PSWidgetBuilderDefinitionDataTest {

  private static PSWidgetBuilderFieldData field(String name, String label, String type) {
    var field = new PSWidgetBuilderFieldData();
    field.setName(name);
    field.setLabel(label);
    field.setType(type);
    return field;
  }

  private static PSWidgetBuilderDefinitionData sampleData() {
    var data = new PSWidgetBuilderDefinitionData();
    data.setAuthor("Jane Author");
    data.setDescription("A sample widget");
    data.setLabel("Sample");
    data.setPrefix("acme");
    data.setPublisherUrl("https://example.com/publisher");
    data.setVersion("1.2.3");
    data.setResponsive(true);
    data.setToolTipMessage("Sample tooltip");
    data.setWidgetTrayCustomizedIconPath("/images/icon.png");

    var fields = new PSWidgetBuilderFieldsListData();
    fields.setFields(List.of(field("TitleText", "Title Text", "TEXT")));
    data.setFieldsList(fields);

    var js = new PSWidgetBuilderResourceListData();
    js.setResourceList(List.of("js/app.js"));
    data.setJsFileList(js);

    var css = new PSWidgetBuilderResourceListData();
    css.setResourceList(List.of("css/site.css"));
    data.setCssFileList(css);

    data.setWidgetHtml("<div>sample</div>");
    return data;
  }

  @Test
  void defaultConstructorStartsEmptyAndNonNull() {
    var data = new PSWidgetBuilderDefinitionData();

    assertNotNull(data.getFieldsList());
    assertTrue(data.getFieldsList().getFields().isEmpty());
    assertNotNull(data.getJsFileList());
    assertTrue(data.getJsFileList().getResourceList().isEmpty());
    assertNotNull(data.getCssFileList());
    assertTrue(data.getCssFileList().getResourceList().isEmpty());
    assertNull(data.getWidgetHtml());
    assertEquals(0, data.getWidgetId());
    assertFalse(data.isResponsive());
  }

  @Test
  void settersRejectNull() {
    var data = new PSWidgetBuilderDefinitionData();

    // commons-lang3 Validate.notNull raises NullPointerException.
    assertThrows(NullPointerException.class, () -> data.setFieldsList(null));
    assertThrows(NullPointerException.class, () -> data.setWidgetHtml(null));
    assertThrows(NullPointerException.class, () -> data.setJsFileList(null));
    assertThrows(NullPointerException.class, () -> data.setCssFileList(null));
  }

  @Test
  void createDaoObjectCopiesSummaryAndSerializesLists() {
    var data = sampleData();
    data.setWidgetId(42);

    var dao = PSWidgetBuilderDefinitionData.createDaoObject(data);

    assertEquals(42, dao.getWidgetBuilderDefinitionId());
    assertEquals("Jane Author", dao.getAuthor().orElse(null));
    assertEquals("Sample", dao.getLabel().orElse(null));
    assertEquals("acme", dao.getPrefix().orElse(null));
    assertEquals("https://example.com/publisher", dao.getPublisherUrl().orElse(null));
    assertEquals("1.2.3", dao.getVersion().orElse(null));
    assertEquals("A sample widget", dao.getDescription().orElse(null));
    assertEquals("Sample tooltip", dao.getToolTipMessage().orElse(null));
    assertEquals("/images/icon.png", dao.getWidgetTrayCustomizedIconPath().orElse(null));
    assertTrue(dao.isResponsive());
    assertEquals("<div>sample</div>", dao.getWidgetHtml());

    // Serialized list payloads round-trip back to the same list contents.
    assertEquals(
        data.getFieldsList().getFields(),
        PSWidgetBuilderFieldsListData.fromXml(dao.getFields()).getFields());
    assertEquals(
        data.getJsFileList().getResourceList(),
        PSWidgetBuilderResourceListData.fromXml(dao.getJsFiles()).getResourceList());
    assertEquals(
        data.getCssFileList().getResourceList(),
        PSWidgetBuilderResourceListData.fromXml(dao.getCssFiles()).getResourceList());
  }

  @Test
  void createDaoObjectLeavesIdUnsetForNewWidgets() {
    var data = sampleData();
    assertEquals(0, data.getWidgetId());

    var dao = PSWidgetBuilderDefinitionData.createDaoObject(data);

    // New (unsaved) widgets keep the DAO's default "new entity" id of -1.
    assertEquals(-1, dao.getWidgetBuilderDefinitionId());
  }

  @Test
  void constructorFromDaoParsesListsAndSummary() {
    var source = sampleData();
    var dao = PSWidgetBuilderDefinitionData.createDaoObject(source);
    dao.setWidgetBuilderDefinitionId(7);

    var data = new PSWidgetBuilderDefinitionData(dao);

    assertEquals(7, data.getWidgetId());
    assertEquals("Jane Author", data.getAuthor());
    assertEquals("Sample", data.getLabel());
    assertEquals("acme", data.getPrefix());
    assertEquals("1.2.3", data.getVersion());
    assertTrue(data.isResponsive());
    assertEquals("<div>sample</div>", data.getWidgetHtml());
    assertEquals(source.getFieldsList().getFields(), data.getFieldsList().getFields());
    assertEquals(source.getJsFileList().getResourceList(), data.getJsFileList().getResourceList());
    assertEquals(source.getCssFileList().getResourceList(), data.getCssFileList().getResourceList());
  }

  @Test
  void constructorFromDaoWithBlankListsKeepsEmptyDefaults() {
    var dao = new PSWidgetBuilderDefinition();
    dao.setFields("");
    dao.setCssFiles(null);
    dao.setJsFiles("  ");
    dao.setWidgetHtml("<p>only html</p>");

    var data = new PSWidgetBuilderDefinitionData(dao);

    assertTrue(data.getFieldsList().getFields().isEmpty());
    assertTrue(data.getCssFileList().getResourceList().isEmpty());
    assertTrue(data.getJsFileList().getResourceList().isEmpty());
    assertEquals("<p>only html</p>", data.getWidgetHtml());
  }

  @Test
  void equalityCoversDefinitionPayload() {
    var a = sampleData();
    var b = sampleData();

    assertEquals(a, b);
    assertEquals(a.hashCode(), b.hashCode());

    b.setWidgetHtml("<div>changed</div>");
    assertNotEquals(a, b);
  }
}
