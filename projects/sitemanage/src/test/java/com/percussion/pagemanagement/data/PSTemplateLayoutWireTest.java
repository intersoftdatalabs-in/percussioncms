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
package com.percussion.pagemanagement.data;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.pagemanagement.dao.impl.PSWidgetItemIdGenerator;
import com.percussion.share.service.exception.PSBeanValidationUtils;
import com.percussion.share.dao.PSSerializerUtils;
import java.util.Map;
import org.junit.jupiter.api.Test;

/**
 * Backend wire verification for the Design SPA CM1 page-template layout editor (issue #8395,
 * Phase D4 / G-10).
 *
 * <p>The Design SPA loads and saves CM1 page templates through {@code
 * /services/pagemanagement/template} using the JAXB {@code <Template>} XML contract (the same
 * contract the retired classic layout editor used). This test pins the exact wire shape produced
 * by {@code WebUI/src/main/ts/api/design/pageTemplateXml.ts}: region tree, region/widget
 * associations, widget properties/CSS properties JSON values, theme, CSS override/region, and
 * client-generated positive numeric widget ids for new widgets (the SPA generates legacy-style
 * ids before save so Oval validation passes; existing ids are preserved).</p>
 */
public class PSTemplateLayoutWireTest {

  private static final String WIRE_XML =
      "<Template>\n"
          + "  <id>1-101-7</id>\n"
          + "  <name>sample.layout</name>\n"
          + "  <label>Sample Layout</label>\n"
          + "  <description>Sample page template</description>\n"
          + "  <theme>perc-default</theme>\n"
          + "  <cssOverride>.sample { color: red; }</cssOverride>\n"
          + "  <cssRegion>$perc_cssRegion</cssRegion>\n"
          + "  <htmlHeader>&lt;meta name=\"x\" content=\"keep\"&gt;</htmlHeader>\n"
          + "  <bodyMarkup>&lt;div id=\"container\"&gt;&lt;/div&gt;</bodyMarkup>\n"
          + "  <additionalHeadContent>preserved-head</additionalHeadContent>\n"
          + "  <regionTree>\n"
          + "    <regionWidgetAssociations>\n"
          + "      <regionWidget>\n"
          + "        <regionId>content</regionId>\n"
          + "        <widgetItems>\n"
          + "          <widgetItem>\n"
          + "            <cssProperties>\n"
          + "              <property><name>bg</name><value>\"#fff\"</value></property>\n"
          + "            </cssProperties>\n"
          + "            <definitionId>percWidgetOne</definitionId>\n"
          + "            <description>Primary widget</description>\n"
          + "            <id>957627309</id>\n"
          + "            <name>Hero</name>\n"
          + "            <properties>\n"
          + "              <property><name>title</name><value>{\"text\":\"Hello\"}</value></property>\n"
          + "              <property><name>count</name><value>3</value></property>\n"
          + "            </properties>\n"
          + "          </widgetItem>\n"
          + "          <widgetItem>\n"
          + "            <cssProperties/>\n"
          + "            <definitionId>percWidgetThree</definitionId>\n"
          + "            <description>New Widget Description</description>\n"
          + "            <id>424242424</id>\n"
          + "            <name>New Widget</name>\n"
          + "            <properties/>\n"
          + "          </widgetItem>\n"
          + "        </widgetItems>\n"
          + "      </regionWidget>\n"
          + "    </regionWidgetAssociations>\n"
          + "    <rootRegion>\n"
          + "      <regionId>percRoot</regionId>\n"
          + "      <children>\n"
          + "        <code><templateCode>#perc_templateHeader()</templateCode></code>\n"
          + "        <region>\n"
          + "          <regionId>container</regionId>\n"
          + "          <startTag>&lt;div id=\"container\"&gt;</startTag>\n"
          + "          <children>\n"
          + "            <region>\n"
          + "              <regionId>content</regionId>\n"
          + "              <startTag>&lt;div id=\"content\"&gt;</startTag>\n"
          + "              <children>\n"
          + "                <code><templateCode>#region(\"content\",\"\",\"\",\"\",\"\")</templateCode></code>\n"
          + "              </children>\n"
          + "              <cssClass>content-updated</cssClass>\n"
          + "              <endTag>&lt;/div&gt;</endTag>\n"
          + "            </region>\n"
          + "          </children>\n"
          + "          <cssClass>container-class</cssClass>\n"
          + "          <endTag>&lt;/div&gt;</endTag>\n"
          + "        </region>\n"
          + "        <code><templateCode>#perc_templateFooter()</templateCode></code>\n"
          + "      </children>\n"
          + "    </rootRegion>\n"
          + "  </regionTree>\n"
          + "</Template>";

  @Test
  void unmarshalsDesignSpaTemplateLayoutWireShape() throws Exception {
    PSTemplate template = PSSerializerUtils.unmarshal(WIRE_XML, PSTemplate.class);
    assertNotNull(template);
    assertEquals("sample.layout", template.getName());
    assertEquals("perc-default", template.getTheme());
    assertEquals(".sample { color: red; }", template.getCssOverride());
    assertEquals("$perc_cssRegion", template.getCssRegion());
    assertEquals("preserved-head", template.getAdditionalHeadContent());

    PSRegionTree tree = template.getRegionTree();
    assertNotNull(tree);
    assertNotNull(tree.getRootRegion());
    assertEquals("percRoot", tree.getRootRegion().getRegionId());
    assertTrue(normalizedBodyContains(template, "id=\"container\""));

    var descendants = tree.getDescendentRegions();
    assertEquals(2, descendants.size());
    PSRegion contentRegion =
        descendants.stream()
            .filter(region -> "content".equals(region.getRegionId()))
            .findFirst()
            .orElseThrow();
    assertEquals("content-updated", contentRegion.getCssClass());
    PSRegion containerRegion =
        descendants.stream()
            .filter(region -> "container".equals(region.getRegionId()))
            .findFirst()
            .orElseThrow();
    assertEquals("container-class", containerRegion.getCssClass());

    assertTrue(template.hasWidget("percWidgetOne"));
    assertTrue(template.hasWidget("percWidgetThree"));
    var regionWidgets = tree.getRegion("content");
    assertNotNull(regionWidgets);
    assertEquals(2, regionWidgets.getWidgetItems().size());
    PSWidgetItem hero = regionWidgets.getWidgetItems().get(0);
    assertEquals("Hero", hero.getName().orElse(""));
    Map<String, Object> properties = hero.getProperties();
    assertEquals("Hello", ((Map<?, ?>) properties.get("title")).get("text"));
    assertEquals(3, properties.get("count"));
    assertEquals("#fff", hero.getCssProperties().get("bg"));

    PSWidgetItem newWidget = regionWidgets.getWidgetItems().get(1);
    assertEquals("percWidgetThree", newWidget.getDefinitionId());
    assertEquals("New Widget", newWidget.getName().orElse(""));
    assertEquals("New Widget Description", newWidget.getDescription().orElse(""));
    assertEquals("424242424", newWidget.getId());

    // Save-path contract: PSTemplateDao invokes the id generator before persisting; existing ids
    // are preserved (the SPA generates legacy-style positive numeric ids for new widgets so Oval
    // validation passes before save).
    new PSWidgetItemIdGenerator().generateIds(tree);
    assertEquals("957627309", hero.getId());
    assertEquals("424242424", newWidget.getId());
    // SPA XML round-trip requires no Oval bean-validation failures on the persisted wire shape.
    assertTrue(
        PSBeanValidationUtils.defaultValidator.validate(template).getAllErrors().isEmpty());
  }

  @Test
  void marshalsTemplateLayoutBackToJaxbXml() {
    PSTemplate template = PSSerializerUtils.unmarshal(WIRE_XML, PSTemplate.class);
    String xml = PSSerializerUtils.marshal(template);
    assertNotNull(xml);
    assertTrue(xml.contains("<Template"));
    assertTrue(xml.contains("<rootRegion>"));
    assertTrue(xml.contains("<regionWidgetAssociations>"));
    assertTrue(xml.contains("<cssOverride>.sample { color: red; }</cssOverride>"));
    PSTemplate roundTrip = PSSerializerUtils.unmarshal(xml, PSTemplate.class);
    assertEquals(template.getTheme(), roundTrip.getTheme());
    assertEquals("percWidgetThree", roundTrip.getWidgets().get(1).getDefinitionId());
  }

  private static boolean normalizedBodyContains(PSTemplate template, String fragment) {
    return template.getBodyMarkup() != null && template.getBodyMarkup().contains(fragment);
  }
}
