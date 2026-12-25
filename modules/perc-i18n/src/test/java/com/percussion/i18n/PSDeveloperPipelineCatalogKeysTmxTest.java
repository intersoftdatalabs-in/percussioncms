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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package com.percussion.i18n;

import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.net.URISyntaxException;
import java.net.URL;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import javax.xml.parsers.DocumentBuilderFactory;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;

/**
 * Developer Pipelines design-time catalog picker / Guess / create-from-table keys (#8352, parent
 * #1690) are present in {@code DeveloperUi.tmx} with the English fallback segments used by {@code
 * WebUI/src/main/ts/developer/messages.ts}.
 */
public class PSDeveloperPipelineCatalogKeysTmxTest {

  /** New {@code perc.ui.developer@...} keys added by #8352 (en-us fallback text). */
  private static final List<String> EXPECTED_ENGLISH =
      List.of(
          "Refresh catalog",
          "Could not load the live catalog; manual entry still works.",
          "Pick datasource",
          "Pick table",
          "Pick column",
          "Pick schema file",
          "Pick backend column",
          "Document fields for Guess (comma-separated)",
          "id, orderId, customerName",
          "Guess mappings",
          "Guessing…",
          "Guessed mappings",
          "Could not guess mappings.",
          "Append key column from catalog",
          "Catalog primary-key columns",
          "Create from DB table",
          "Introspect an allow-listed JDBC table and create a resource with a SQL backend tank plus starter mappings.",
          "Datasource",
          "Table",
          "Resource name",
          "Created resource from table",
          "Could not create resource from table.",
          "Append sort column from catalog",
          // #9128: CatalogPickSelect empty-option placeholder, externalized from
          // PipelineCatalogPicker.tsx into DEV_MSG.
          "Catalog...");

  @Test
  public void pipelineCatalogKeys_areRegisteredWithEnglishFallback() throws Exception {
    Map<String, List<String>> enByTuid = loadDeveloperEnglishSegments();
    List<String> missing = new ArrayList<>();
    List<String> mismatched = new ArrayList<>();
    List<String> duplicates = new ArrayList<>();
    for (String en : EXPECTED_ENGLISH) {
      String tuid = "perc.ui.developer@" + en;
      List<String> shipped = enByTuid.get(tuid);
      if (shipped == null || shipped.isEmpty()) {
        missing.add(tuid);
      } else if (shipped.size() > 1) {
        duplicates.add(tuid);
      } else if (!en.equals(shipped.get(0))) {
        mismatched.add(tuid + " -> " + shipped.get(0));
      }
    }
    // "Creating…" is reused from the existing DeveloperUi bundle.
    List<String> creating = enByTuid.get("perc.ui.developer@Creating…");
    assertNotNull(creating, "DeveloperUi.tmx missing reused Creating… key");

    assertTrue(
        missing.isEmpty(),
        "DeveloperUi.tmx missing #8352 pipeline catalog keys: " + missing);
    assertTrue(duplicates.isEmpty(), "DeveloperUi.tmx duplicate #8352 keys: " + duplicates);
    assertTrue(
        mismatched.isEmpty(),
        "DeveloperUi.tmx English fallback differs from messages.ts: " + mismatched);
    assertTrue(
        EXPECTED_ENGLISH.stream().distinct().count() == EXPECTED_ENGLISH.size(),
        "EXPECTED_ENGLISH must be distinct");
  }

  private static Map<String, List<String>> loadDeveloperEnglishSegments() throws Exception {
    Path tmx = resolveDeveloperUiTmx();
    assertNotNull(tmx, "DeveloperUi.tmx not found");
    Document doc =
        DocumentBuilderFactory.newInstance().newDocumentBuilder().parse(tmx.toFile());
    NodeList tus = doc.getElementsByTagName("tu");
    Map<String, List<String>> out = new LinkedHashMap<>();
    for (int i = 0; i < tus.getLength(); i++) {
      Element tu = (Element) tus.item(i);
      String tuid = tu.getAttribute("tuid");
      if (tuid == null || !tuid.startsWith("perc.ui.developer@")) {
        continue;
      }
      NodeList tuvs = tu.getElementsByTagName("tuv");
      for (int j = 0; j < tuvs.getLength(); j++) {
        Element tuv = (Element) tuvs.item(j);
        if (!"en-us".equals(tuv.getAttribute("xml:lang"))) {
          continue;
        }
        NodeList segs = tuv.getElementsByTagName("seg");
        if (segs.getLength() > 0) {
          out.computeIfAbsent(tuid, k -> new ArrayList<>())
              .add(segs.item(0).getTextContent());
        }
      }
    }
    return out;
  }

  private static Path resolveDeveloperUiTmx() throws URISyntaxException {
    URL url = PSDeveloperPipelineCatalogKeysTmxTest.class.getResource("/i18n/DeveloperUi.tmx");
    if (url != null && "file".equalsIgnoreCase(url.getProtocol())) {
      Path p = Paths.get(url.toURI());
      if (Files.isRegularFile(p)) {
        return p;
      }
    }
    Path[] candidates =
        new Path[] {
          Paths.get("src", "main", "resources", "i18n", "DeveloperUi.tmx"),
          Paths.get("modules", "perc-i18n", "src", "main", "resources", "i18n", "DeveloperUi.tmx"),
        };
    for (Path c : candidates) {
      Path abs = c.toAbsolutePath().normalize();
      if (Files.isRegularFile(abs)) {
        return abs;
      }
    }
    return null;
  }
}
