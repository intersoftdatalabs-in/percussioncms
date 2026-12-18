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
package com.percussion.i18n;

import static org.junit.jupiter.api.Assertions.assertEquals;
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
 * Developer Pipelines Native IR lifecycle + binary BLOB/disposition keys (#8406, parent #1690) are present in
 * {@code DeveloperUi.tmx} with the English fallback segments used by {@code
 * WebUI/src/main/ts/developer/messages.ts}.
 */
public class PSDeveloperPipelineNativeIrKeysTmxTest {

  /** New {@code perc.ui.developer@...} keys added by #8406 (en-us fallback text). */
  private static final List<String> EXPECTED_ENGLISH =
      List.of(
          "Optional SQL BLOB binding (BIN-02): set table, BLOB column, key column, and key param together; the fixture path may then be left blank. Identifiers are validated server-side and the key value is bound as a parameter.",
          "SQL BLOB table",
          "SQL BLOB column",
          "SQL key column",
          "SQL key param",
          "Content-Disposition",
          "Download filename",
          "Set all SQL BLOB fields (table, column, key column, key param) or clear them all.",
          "Edit application metadata",
          "Description",
          "Request root",
          "Save metadata",
          "Saving…",
          "Application metadata saved.",
          "Could not save application metadata.",
          "Promote to Native IR",
          "Promoting…",
          "Application promoted to Native IR.",
          "Could not promote to Native IR.",
          "Native IR already exists for this application.",
          "Import Native IR JSON",
          "Paste a Native IR (pipeline-ir-v1) JSON document. Import is create-only: duplicate application names are rejected.",
          "Import Native IR",
          "Importing…",
          "Native IR imported.",
          "Could not import Native IR JSON.",
          "Paste Native IR JSON to import."
          );

  @Test
  public void nativeIrKeys_areRegisteredWithEnglishFallback() throws Exception {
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
    assertTrue(
        missing.isEmpty(),
        "DeveloperUi.tmx missing #8406 Native IR lifecycle keys: " + missing);
    assertTrue(
        duplicates.isEmpty(),
        "DeveloperUi.tmx duplicate #8406 keys: " + duplicates);
    assertTrue(
        mismatched.isEmpty(),
        "DeveloperUi.tmx English fallback differs from messages.ts: " + mismatched);
    assertEquals(EXPECTED_ENGLISH.size(), EXPECTED_ENGLISH.stream().distinct().count());
  }

  private static Map<String, List<String>> loadDeveloperEnglishSegments() throws Exception {
    Path tmx = resolveDeveloperUiTmx();
    assertNotNull(tmx, "DeveloperUi.tmx not found");
    DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
    factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
    Document doc = factory.newDocumentBuilder().parse(tmx.toFile());
    Map<String, List<String>> out = new LinkedHashMap<>();
    NodeList tus = doc.getElementsByTagName("tu");
    for (int i = 0; i < tus.getLength(); i++) {
      Element tu = (Element) tus.item(i);
      String tuid = tu.getAttribute("tuid");
      if (!tuid.startsWith("perc.ui.developer@")) {
        continue;
      }
      NodeList tuvs = tu.getElementsByTagName("tuv");
      for (int j = 0; j < tuvs.getLength(); j++) {
        Element tuv = (Element) tuvs.item(j);
        if (!"en-us".equalsIgnoreCase(tuv.getAttribute("xml:lang"))) {
          continue;
        }
        NodeList segs = tuv.getElementsByTagName("seg");
        if (segs.getLength() > 0) {
          out.computeIfAbsent(tuid, k -> new ArrayList<>()).add(segs.item(0).getTextContent());
        }
      }
    }
    return out;
  }

  private static Path resolveDeveloperUiTmx() throws URISyntaxException {
    URL url = PSDeveloperPipelineNativeIrKeysTmxTest.class.getResource("/i18n/DeveloperUi.tmx");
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
