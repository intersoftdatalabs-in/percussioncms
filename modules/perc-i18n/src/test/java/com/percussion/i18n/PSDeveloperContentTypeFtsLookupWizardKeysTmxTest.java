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
 * Developer Content Types FTS flags, choice lookup URL parameter, and create-wizard
 * Communities/Workflows chrome keys (#8348, parent #1690) are present in
 * {@code DeveloperUi.tmx} with the English fallback segments used by
 * {@code WebUI/src/main/ts/developer/messages.ts}.
 *
 * <p>The developer keys belong in the canonical {@code DeveloperUi.tmx} bundle — there
 * are no {@code perc.ui.developer@} keys in {@code CmsUi.tmx} — following the same
 * bundle placement as the sibling content-type slices (#7138/#7222/#8345).
 */
public class PSDeveloperContentTypeFtsLookupWizardKeysTmxTest {

  /** New {@code perc.ui.developer@...} keys added by #8348 (en-us fallback text). */
  private static final List<String> EXPECTED_ENGLISH =
      List.of(
          "Enable search transformation",
          "Tokenize search content",
          "User customizable search properties",
          "Lookup URL parameters",
          "Parameter name",
          "Parameter value",
          "No lookup URL parameters.",
          "Filter lookup URL parameters",
          "Communities and workflows",
          "Initial workflows (optional)",
          "Optional. Pick the workflows this type may use and the default; they are saved when the type is created. Leave none picked to keep the server default.",
          "Loading workflows...",
          "No workflows available.",
          "Could not load workflows. You can still create the type.",
          "Community visibility for a content type is controlled by ACLs after creation, not by this wizard. The communities on this server are listed for reference.",
          "Loading communities...",
          "No communities available.");

  /** Pre-existing keys reused by the #8348 wizard that must stay registered. */
  private static final List<String> REUSED_ENGLISH =
      List.of("Communities", "Default workflow", "Could not load communities.");

  @Test
  public void ftsLookupWizardKeys_areRegisteredWithEnglishFallback() throws Exception {
    Map<String, String> enByTuid = loadDeveloperEnglishSegments();
    List<String> missing = new ArrayList<>();
    List<String> mismatched = new ArrayList<>();
    for (String en : EXPECTED_ENGLISH) {
      assertKeyRegistered(enByTuid, en, missing, mismatched);
    }
    assertTrue(
        missing.isEmpty(),
        "DeveloperUi.tmx missing #8348 FTS/lookup/create-wizard keys: " + missing);
    assertTrue(
        mismatched.isEmpty(),
        "DeveloperUi.tmx English fallback differs from messages.ts: " + mismatched);
    assertEquals(EXPECTED_ENGLISH.size(), EXPECTED_ENGLISH.stream().distinct().count());
  }

  @Test
  public void reusedWizardKeys_remainRegistered() throws Exception {
    Map<String, String> enByTuid = loadDeveloperEnglishSegments();
    List<String> missing = new ArrayList<>();
    for (String en : REUSED_ENGLISH) {
      if (!enByTuid.containsKey("perc.ui.developer@" + en)) {
        missing.add("perc.ui.developer@" + en);
      }
    }
    assertTrue(missing.isEmpty(), "DeveloperUi.tmx missing reused #8348 keys: " + missing);
  }

  private static void assertKeyRegistered(
      Map<String, String> enByTuid,
      String en,
      List<String> missing,
      List<String> mismatched) {
    String tuid = "perc.ui.developer@" + en;
    String shipped = enByTuid.get(tuid);
    if (shipped == null) {
      missing.add(tuid);
    } else if (!en.equals(shipped)) {
      mismatched.add(tuid + " -> " + shipped);
    }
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
    URL url = PSDeveloperContentTypeFtsLookupWizardKeysTmxTest.class.getResource("/i18n/DeveloperUi.tmx");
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
