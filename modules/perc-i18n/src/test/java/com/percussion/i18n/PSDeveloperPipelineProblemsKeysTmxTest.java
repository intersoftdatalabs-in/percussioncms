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
 * Developer Pipelines Problems / Validation panel keys (#9962, parent #1690): the re-validate
 * controls and the not-found validation message used by {@code PipelineDetailPanel} are present in
 * {@code DeveloperUi.tmx} with a non-blank segment in all 21 ship-matrix locales, and the retired
 * "deferred until wave 3 validation ships" banner entry is gone from the catalog.
 */
public class PSDeveloperPipelineProblemsKeysTmxTest {

  private static final List<String> EXPECTED_ENGLISH =
      List.of(
          "Re-validate",
          "Re-validating…",
          "Validation is not available for this pipeline (application not found or not visible).");

  private static final String RETIRED_DEFERRED_EN =
      "Validation / problems REST is not available on this server yet"
          + " (deferred until wave 3 validation ships).";

  private static final List<String> SHIP_MATRIX_21_LOCALES =
      List.of(
          "ar", "bn", "de", "es", "fr", "he", "hi", "it", "ja-jp", "lou", "nb", "nl", "pl", "pt",
          "ru", "sv", "te", "tr", "uk", "zh-cn", "zh-tw");

  @Test
  public void pipelineProblemsKeys_areCompleteInAll21Locales() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadDeveloperSegmentsByTuid();
    List<String> offenders = new ArrayList<>();
    for (String en : EXPECTED_ENGLISH) {
      String tuid = "perc.ui.developer@" + en;
      Map<String, String> byLang = segsByTuid.get(tuid);
      if (byLang == null) {
        offenders.add(tuid + " [missing TU]");
        continue;
      }
      if (!en.equals(byLang.get("en-us"))) {
        offenders.add(tuid + " [en-us] segment differs from messages.ts literal");
      }
      for (String lang : SHIP_MATRIX_21_LOCALES) {
        String seg = byLang.get(lang);
        if (seg == null || seg.isBlank()) {
          offenders.add(tuid + " [" + lang + "] missing/blank");
        }
      }
    }
    assertEquals(
        EXPECTED_ENGLISH.size(),
        EXPECTED_ENGLISH.stream().distinct().count(),
        "duplicate expected English segments");
    assertTrue(offenders.isEmpty(), "DeveloperUi.tmx pipeline problems key gaps: " + offenders);
  }

  @Test
  public void retiredDeferredValidationBanner_isAbsentFromCatalog() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadDeveloperSegmentsByTuid();
    String tuid = "perc.ui.developer@" + RETIRED_DEFERRED_EN;
    assertTrue(
        !segsByTuid.containsKey(tuid),
        "DeveloperUi.tmx still carries the retired deferred validation banner: " + tuid);
  }

  private static Map<String, Map<String, String>> loadDeveloperSegmentsByTuid() throws Exception {
    Path tmx = resolveDeveloperUiTmx();
    Document doc =
        DocumentBuilderFactory.newInstance().newDocumentBuilder().parse(tmx.toFile());
    Map<String, Map<String, String>> out = new LinkedHashMap<>();
    NodeList tus = doc.getElementsByTagName("tu");
    for (int i = 0; i < tus.getLength(); i++) {
      Element tu = (Element) tus.item(i);
      String tuid = tu.getAttribute("tuid");
      if (!tuid.startsWith("perc.ui.developer@")) {
        continue;
      }
      Map<String, String> byLang = new LinkedHashMap<>();
      NodeList tuvs = tu.getElementsByTagName("tuv");
      for (int j = 0; j < tuvs.getLength(); j++) {
        Element tuv = (Element) tuvs.item(j);
        String lang = tuv.getAttribute("xml:lang");
        NodeList segs = tuv.getElementsByTagName("seg");
        if (segs.getLength() > 0) {
          byLang.put(lang, segs.item(0).getTextContent());
        }
      }
      out.put(tuid, byLang);
    }
    return out;
  }

  private static Path resolveDeveloperUiTmx() throws URISyntaxException {
    URL url = PSDeveloperPipelineProblemsKeysTmxTest.class.getResource("/i18n/DeveloperUi.tmx");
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
    throw new AssertionError("DeveloperUi.tmx not found");
  }
}
