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
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.xml.PSXmlDocumentBuilder;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;

/**
 * Regression guard for issue #8501: the install seed must register Norwegian Bokmål ({@code nb})
 * as a visible base locale with its {@code Europe/Oslo} format profile so the existing {@code nb}
 * TMX translations are reachable at runtime.
 */
@Tag("UnitTest")
class RxLocaleSeedNorwegianTest {

  private static final Path TABLE_DATA =
      Path.of(
          "src",
          "main",
          "resources",
          "distribution",
          "rxconfig",
          "Installer",
          "data",
          "cmsTableData.xml");

  @Test
  void rxLocaleSeed_hasNorwegianBokmalBaseRow() throws Exception {
    List<Element> rows = tableRows("RXLOCALE");
    List<Element> nbRows = new ArrayList<>();
    int maxId = -1;
    for (Element row : rows) {
      String code = column(row, "LANGUAGESTRING");
      if ("nb".equals(code)) {
        nbRows.add(row);
      }
      if ("i".equals(row.getAttribute("action"))) {
        String id = column(row, "LOCALEID");
        int parsed = Integer.parseInt(id.trim());
        if (parsed > maxId) {
          maxId = parsed;
        }
        assertTrue(
            !"nb".equals(code) || "63".equals(id.trim()),
            "nb RXLOCALE row must use the next free LOCALEID (63), got: " + id);
      }
    }
    assertTrue(maxId >= 63, "expected nb LOCALEID 63 to be within the seed id range");

    assertEquals(1, nbRows.size(), "expected exactly one nb RXLOCALE seed row");
    Element nb = nbRows.get(0);
    assertEquals("i", nb.getAttribute("action"));
    assertEquals("Norwegian Bokmål", column(nb, "DISPLAYNAME"));
    assertEquals("105", column(nb, "SORTORDER"));
    assertEquals("1", column(nb, "STATUS"));
    assertEquals("1", column(nb, "ISBASE"));
    assertEquals("0", column(nb, "CONTENTUSABLE"));
    assertEquals("0", column(nb, "VERSION"));
  }

  @Test
  void rxLocaleFormatSeed_hasNorwegianBokmalOsloProfile() throws Exception {
    List<Element> nbRows = new ArrayList<>();
    for (Element row : tableRows("RXLOCALEFORMAT")) {
      if ("nb".equals(column(row, "LANGUAGESTRING"))) {
        nbRows.add(row);
      }
    }
    assertEquals(1, nbRows.size(), "expected exactly one nb RXLOCALEFORMAT seed row");
    Element nb = nbRows.get(0);
    assertEquals("ltr", column(nb, "TEXTDIR"));
    assertEquals("dd.MM.yyyy", column(nb, "DATEPATTERN"));
    assertEquals("HH:mm", column(nb, "TIMEPATTERN"));
    assertEquals(",", column(nb, "DECIMALSEP"));
    assertEquals("\u00A0", column(nb, "GROUPINGSEP"));
    assertEquals("NOK", column(nb, "CURRENCYCODE"));
    assertEquals("1", column(nb, "FIRSTDAYOFWEEK"));
    assertEquals("metric", column(nb, "MEASUREMENTSYSTEM"));
    assertEquals("Europe/Oslo", column(nb, "DEFAULTTZ"));
    assertEquals("latn", column(nb, "NUMBERINGSYSTEM"));
    assertEquals("gregory", column(nb, "CALENDAR"));
    assertEquals("0", column(nb, "VERSION"));
  }

  private static List<Element> tableRows(String tableName) throws Exception {
    assertTrue(Files.isRegularFile(TABLE_DATA), () -> TABLE_DATA.toAbsolutePath().toString());
    Document doc;
    try (var in = Files.newInputStream(TABLE_DATA)) {
      doc = PSXmlDocumentBuilder.createXmlDocument(in, false);
    }
    List<Element> rows = new ArrayList<>();
    NodeList tables = doc.getElementsByTagName("table");
    for (int i = 0; i < tables.getLength(); i++) {
      if (!(tables.item(i) instanceof Element table)
          || !tableName.equals(table.getAttribute("name"))) {
        continue;
      }
      NodeList children = table.getChildNodes();
      for (int j = 0; j < children.getLength(); j++) {
        if (children.item(j) instanceof Element row && "row".equals(row.getTagName())) {
          rows.add(row);
        }
      }
    }
    return rows;
  }

  private static String column(Element row, String name) {
    NodeList cols = row.getElementsByTagName("column");
    for (int i = 0; i < cols.getLength(); i++) {
      if (cols.item(i) instanceof Element col && name.equals(col.getAttribute("name"))) {
        return col.getTextContent() == null ? "" : col.getTextContent();
      }
    }
    return "";
  }
}
