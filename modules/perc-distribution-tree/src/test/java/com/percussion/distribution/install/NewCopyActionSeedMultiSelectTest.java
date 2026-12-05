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
package com.percussion.distribution.install;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import javax.xml.parsers.DocumentBuilder;
import javax.xml.parsers.DocumentBuilderFactory;
import javax.xml.parsers.ParserConfigurationException;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.w3c.dom.NodeList;
import org.xml.sax.SAXException;

/**
 * Regression guard for issue #7702 (parent #4530): the same-folder New Copy menu action
 * (ACTIONID 109, {@code Workflow_NewVersion}) must declare {@code SupportsMultiSelect=yes} in the
 * installer seed. The SPA shell hides menus without that property while more than one row is
 * checked ({@code menuVisibility.isMenuVisibleByVisibilityContexts}), so without this row the
 * multi-select New Copy entry never reaches the Create menu and the #5247/#7702 batch is
 * unreachable from the product Explorer route.
 *
 * <p>Peer seed-data guards: {@link PublishNowActionSeedUrlTest}. Paths use {@link Path#of(String,
 * String...)} / {@link Path#resolve(String)} only (portable across Windows and Unix).
 */
@Tag("UnitTest")
class NewCopyActionSeedMultiSelectTest {

  /** Relative to module CWD when Surefire runs standalone {@code clean install}. */
  private static final Path CMS_TABLE_DATA =
      Path.of("src/main/resources/distribution/rxconfig/Installer/data/cmsTableData.xml");

  /** Upgrade-safe TableFactory replace — peer of other multi-select action seeds. */
  private static final String UPGRADE_SAFE_ACTION = "r";

  private static final String UPGRADE_SAFE_ON_CREATE_ONLY = "no";

  @Test
  void newCopyAction_stillSeededAsWorkflowNewVersion() throws Exception {
    assertTrue(
        Files.isRegularFile(CMS_TABLE_DATA), "missing seed: " + CMS_TABLE_DATA.toAbsolutePath());

    Document doc = parse(CMS_TABLE_DATA);
    Element row = menuActionRowByName(doc, "Workflow_NewVersion");
    assertNotNull(row, "ACTION Workflow_NewVersion row missing from cmsTableData RXMENUACTION");
    assertEquals("109", columnValue(row, "ACTIONID"));
  }

  @Test
  void newCopyAction_declaresSupportsMultiSelect() throws Exception {
    Document doc = parse(CMS_TABLE_DATA);
    List<Element> rows = menuActionPropertyRows(doc, "109", "SupportsMultiSelect");
    assertTrue(
        rows.stream().anyMatch(row -> "yes".equalsIgnoreCase(columnValue(row, "PROPVALUE"))),
        "ACTIONID 109 must declare SupportsMultiSelect=yes so multi-select shows New Copy (#7702)");
  }

  @Test
  void newCopyMultiSelectProperty_isUpgradeSafeReplace() throws Exception {
    Document doc = parse(CMS_TABLE_DATA);
    List<Element> rows = menuActionPropertyRows(doc, "109", "SupportsMultiSelect");
    assertTrue(!rows.isEmpty(), "ACTIONID 109 SupportsMultiSelect row missing from cmsTableData");
    for (Element row : rows) {
      assertEquals(
          UPGRADE_SAFE_ACTION,
          row.getAttribute("action"),
          "SupportsMultiSelect seed must use action=r replace so upgrades rewrite existing DBs");
      assertEquals(
          UPGRADE_SAFE_ON_CREATE_ONLY,
          row.getAttribute("onTableCreateOnly"),
          "SupportsMultiSelect seed must use onTableCreateOnly=no so upgrades apply it");
    }
  }

  private static Document parse(Path path)
      throws IOException, ParserConfigurationException, SAXException {
    DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
    factory.setNamespaceAware(false);
    factory.setValidating(false);
    DocumentBuilder builder = factory.newDocumentBuilder();
    try (var in = Files.newInputStream(path)) {
      return builder.parse(in);
    }
  }

  /** First RXMENUACTION row whose NAME column matches, or {@code null}. */
  private static Element menuActionRowByName(Document doc, String actionName) {
    for (Element row : tableRows(doc, "RXMENUACTION")) {
      if (actionName.equals(columnValue(row, "NAME"))) {
        return row;
      }
    }
    return null;
  }

  /** RXMENUACTIONPROPERTIES rows for the given ACTIONID + PROPNAME. */
  private static List<Element> menuActionPropertyRows(
      Document doc, String actionId, String propName) {
    List<Element> out = new ArrayList<>();
    for (Element row : tableRows(doc, "RXMENUACTIONPROPERTIES")) {
      if (actionId.equals(columnValue(row, "ACTIONID"))
          && propName.equals(columnValue(row, "PROPNAME"))) {
        out.add(row);
      }
    }
    return out;
  }

  private static List<Element> tableRows(Document doc, String tableName) {
    List<Element> rows = new ArrayList<>();
    NodeList tables = doc.getElementsByTagName("table");
    for (int t = 0; t < tables.getLength(); t++) {
      Element table = (Element) tables.item(t);
      if (!tableName.equals(table.getAttribute("name"))) {
        continue;
      }
      NodeList rowNodes = table.getElementsByTagName("row");
      for (int r = 0; r < rowNodes.getLength(); r++) {
        rows.add((Element) rowNodes.item(r));
      }
    }
    return rows;
  }

  private static String columnValue(Element row, String columnName) {
    NodeList columns = row.getChildNodes();
    for (int i = 0; i < columns.getLength(); i++) {
      Node n = columns.item(i);
      if (n.getNodeType() != Node.ELEMENT_NODE) {
        continue;
      }
      Element col = (Element) n;
      if (!"column".equals(col.getTagName())) {
        continue;
      }
      if (columnName.equals(col.getAttribute("name"))) {
        return col.getTextContent() == null ? null : col.getTextContent().trim();
      }
    }
    return null;
  }
}
