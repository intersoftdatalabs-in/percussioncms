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
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.xml.PSXmlDocumentBuilder;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;

/**
 * GH-7987: out-of-box locales default to not enabled for content. On a new install (and for
 * locales added by an upgrade) only {@code en-us} ships content-enabled ({@code CONTENTUSABLE=1});
 * every other seed row ships {@code =0} so unused locales do not clutter the content editing UI.
 * Upgrade refresh rows ({@code action="u"}) must not carry the flag at all so they cannot clobber
 * the migrator stamp ({@code PSLocaleCodeMigrator}) or the seed default, and seed identity columns
 * must be unique so added locales actually install (a duplicate {@code LOCALEID} is silently
 * skipped by the insert-if-not-exist pass).
 */
@Tag("UnitTest")
class RxLocaleSeedContentUsableTest {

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
  void onlyEnUsShipsContentEnabled() throws Exception {
    List<Element> inserts = localeRows("i");
    assertFalse(inserts.isEmpty(), "RXLOCALE seed must carry insert rows");

    List<String> enabled = new ArrayList<>();
    for (Element row : inserts) {
      String code = column(row, "LANGUAGESTRING");
      String usable = column(row, "CONTENTUSABLE");
      assertFalse(
          usable == null || usable.isBlank(),
          "insert row for '" + code + "' must carry an explicit CONTENTUSABLE (GH-7987)");
      if ("1".equals(usable.trim())) {
        enabled.add(code);
      }
    }
    assertEquals(
        List.of("en-us"),
        enabled,
        "only en-us ships content-enabled; upgrade-added locales default to disabled (GH-7987)");
  }

  @Test
  void seedIdentityColumnsAreUnique() throws Exception {
    List<Element> inserts = localeRows("i");

    Set<String> ids = new HashSet<>();
    Set<String> dupIds = new HashSet<>();
    Set<String> codes = new HashSet<>();
    Set<String> dupCodes = new HashSet<>();
    for (Element row : inserts) {
      if (!ids.add(column(row, "LOCALEID").trim())) {
        dupIds.add(column(row, "LOCALEID").trim());
      }
      String code = column(row, "LANGUAGESTRING").trim().toLowerCase(java.util.Locale.ROOT);
      if (!codes.add(code)) {
        dupCodes.add(code);
      }
    }
    assertTrue(
        dupIds.isEmpty(),
        "duplicate seed LOCALEID(s) would silently skip locales on install: " + dupIds);
    assertTrue(
        dupCodes.isEmpty(),
        "duplicate seed LANGUAGESTRING(s) would install duplicate locales: " + dupCodes);
  }

  @Test
  void upgradeRefreshRowsDoNotCarryContentUsable() throws Exception {
    List<Element> updates = localeRows("u");
    assertFalse(updates.isEmpty(), "expected upgrade refresh rows for es/hi");
    for (Element row : updates) {
      assertNullColumn(
          row,
          "CONTENTUSABLE",
          "action=\"u\" row for '"
              + column(row, "LANGUAGESTRING")
              + "' must omit CONTENTUSABLE so upgrades cannot clobber the stamp/seed default"
              + " (GH-7987)");
    }
  }

  private static List<Element> localeRows(String action) throws Exception {
    assertTrue(Files.isRegularFile(TABLE_DATA), () -> TABLE_DATA.toAbsolutePath().toString());
    Document doc;
    try (var in = Files.newInputStream(TABLE_DATA)) {
      doc = PSXmlDocumentBuilder.createXmlDocument(in, false);
    }
    List<Element> rows = new ArrayList<>();
    NodeList tables = doc.getElementsByTagName("table");
    for (int i = 0; i < tables.getLength(); i++) {
      if (!(tables.item(i) instanceof Element table)
          || !"RXLOCALE".equals(table.getAttribute("name"))) {
        continue;
      }
      NodeList children = table.getChildNodes();
      for (int j = 0; j < children.getLength(); j++) {
        if (children.item(j) instanceof Element row
            && "row".equals(row.getTagName())
            && action.equals(row.getAttribute("action"))) {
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

  private static void assertNullColumn(Element row, String name, String message) {
    NodeList cols = row.getElementsByTagName("column");
    for (int i = 0; i < cols.getLength(); i++) {
      if (cols.item(i) instanceof Element col && name.equals(col.getAttribute("name"))) {
        throw new AssertionError(message);
      }
    }
  }
}
