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
 * Developer template create wizard / editable General properties / delete chrome keys (#8345,
 * parent #1690) are present in {@code DeveloperUi.tmx} with the English fallback segments used
 * by {@code WebUI/src/main/ts/developer/messages.ts}. The developer keys belong in the canonical
 * {@code DeveloperUi.tmx} bundle (there are no {@code perc.ui.developer@} keys in
 * {@code CmsUi.tmx}); sibling content-type tests pin the full locale matrix.
 */
public class PSDeveloperTemplatePropertiesKeysTmxTest {

  private static final List<String> EXPECTED_ENGLISH =
      List.of(
          "New template",
          "Output properties",
          "General and publishing",
          "Slots and content types",
          "Create template",
          "Template created.",
          "Could not create template.",
          "Admin role is required to create or delete templates.",
          "Template name is required, must start with a letter, and use only letters, digits, '.', '_' or '-'.",
          "Assembly and publishing properties",
          "Lock the template to edit assembler, output, active assembly, MIME/charset, location, publishing, and global template properties.",
          "Character set",
          "Location prefix",
          "Location suffix",
          "Publish when",
          "Global template usage",
          "Global template",
          "Global template GUID (for example 0-4-42)",
          "Delete template",
          "Delete this template?",
          "Template deleted.",
          "Could not delete template.",
          "Copy template",
          "Copy design fields, source, bindings, slots, and content-type associations from",
          "The source is not locked or modified. Associated sites are not copied.",
          "New template name",
          "Start with a letter; use letters, digits, '.', '_' or '-'; no spaces.",
          "Copying...",
          "Could not copy template.",
          "Template copied.",
          "Assembly URL",
          "Style sheet",
          "Legacy variant properties. Edit the assembly URL and style sheet path with the design lock held, then save.");

  @Test
  public void templateCreatePropertyDeleteKeys_areRegisteredWithEnglishFallback() throws Exception {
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
        "DeveloperUi.tmx missing #8345 template wizard/property/delete keys: " + missing);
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
    URL url = PSDeveloperTemplatePropertiesKeysTmxTest.class.getResource("/i18n/DeveloperUi.tmx");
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
