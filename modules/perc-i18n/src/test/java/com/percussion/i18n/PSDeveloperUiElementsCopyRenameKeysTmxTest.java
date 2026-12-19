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
 * Developer UI Elements (Display Formats, Searches, Views) copy and display-format rename keys
 * (#8548, parent #1690) are present in {@code DeveloperUi.tmx} with the English fallback segments
 * used by {@code WebUI/src/main/ts/developer/messages.ts}.
 */
public class PSDeveloperUiElementsCopyRenameKeysTmxTest {

  private static final List<String> EXPECTED_ENGLISH =
      List.of(
          "Name is the catalog key. Use Rename display format to change the name.",
          "Copy display format",
          "Copy label, description, columns, default sort, allowed communities, and usage flags from",
          "The source is not locked or modified. Packaged/system formats can be copied into editable formats.",
          "New display format name",
          "Copying...",
          "Could not copy display format.",
          "Display format copied.",
          "Rename display format",
          "Rename this display format. The catalog and title show the new name only after the server accepts it. Label, description, columns, default sort, allowed communities, and usage flags stay as they are.",
          "Rename",
          "Renaming...",
          "Display format renamed.",
          "Could not rename display format.",
          "Packaged/system display formats cannot be renamed.",
          "Copy search",
          "Copy type, label, description, display format, custom URL, options, and field criteria from",
          "The source is not locked or modified. Packaged/system searches can be copied into editable user searches.",
          "New search name",
          "Could not copy search.",
          "Search copied.",
          "Copy view",
          "The source is not locked or modified. Packaged/system standard views can be copied; Inbox-family views cannot be copied.",
          "New view name",
          "Could not copy view.",
          "View copied.");

  @Test
  public void uiElementsCopyRenameKeys_areRegisteredWithEnglishFallback() throws Exception {
    Map<String, String> enByTuid = loadDeveloperEnglishSegments();
    List<String> missing = new ArrayList<>();
    List<String> mismatched = new ArrayList<>();
    for (String en : EXPECTED_ENGLISH) {
      String tuid = "perc.ui.developer@" + en;
      String shipped = enByTuid.get(tuid);
      if (shipped == null) {
        missing.add(tuid);
      } else if (!en.equals(shipped)) {
        mismatched.add(tuid + " -> " + shipped);
      }
    }
    assertTrue(
        missing.isEmpty(),
        "DeveloperUi.tmx missing #8548 UI elements copy/rename keys: " + missing);
    assertTrue(
        mismatched.isEmpty(),
        "DeveloperUi.tmx English fallback differs from messages.ts: " + mismatched);
    assertEquals(EXPECTED_ENGLISH.size(), EXPECTED_ENGLISH.stream().distinct().count());
  }

  private static Map<String, String> loadDeveloperEnglishSegments() throws Exception {
    Path tmx = resolveDeveloperUiTmx();
    assertNotNull(tmx, "DeveloperUi.tmx not found");
    DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
    factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
    Document doc = factory.newDocumentBuilder().parse(tmx.toFile());
    Map<String, String> out = new LinkedHashMap<>();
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
          out.putIfAbsent(tuid, segs.item(0).getTextContent());
        }
      }
    }
    return out;
  }

  private static Path resolveDeveloperUiTmx() throws URISyntaxException {
    URL url =
        PSDeveloperUiElementsCopyRenameKeysTmxTest.class.getResource("/i18n/DeveloperUi.tmx");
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
