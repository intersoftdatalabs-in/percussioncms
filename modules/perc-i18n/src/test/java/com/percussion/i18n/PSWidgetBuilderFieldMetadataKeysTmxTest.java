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
import org.xml.sax.InputSource;

/**
 * Widget Builder field/metadata editing keys for issue #8542 (parent #4530).
 *
 * <p>{@code DefinitionEditor.tsx} and {@code DefinitionList.tsx} use the {@code
 * perc.ui.widgetbuilder.modern@} keys below for the tooltip/icon inputs, field
 * name/label authoring, move/remove field actions, and the deployed-status
 * column. This test pins the catalog side: each key has exactly one {@code
 * <tu>} whose {@code en-us} segment matches the TypeScript fallback text
 * (same mechanics as {@code PSBlogBaseTemplateKeysTmxTest}).</p>
 */
public class PSWidgetBuilderFieldMetadataKeysTmxTest {

  /** Full tuids (prefix@english) for every new #8542 key. */
  private static final List<String> EXPECTED_TUIDS =
      List.of(
          "perc.ui.widgetbuilder.modern@Label",
          "perc.ui.widgetbuilder.modern@Prefix",
          "perc.ui.widgetbuilder.modern@Version",
          "perc.ui.widgetbuilder.modern@Author",
          "perc.ui.widgetbuilder.modern@Publisher URL",
          "perc.ui.widgetbuilder.modern@Description",
          "perc.ui.widgetbuilder.modern@Responsive",
          "perc.ui.widgetbuilder.modern@Widget HTML",
          "perc.ui.widgetbuilder.modern@JS resources (one per line)",
          "perc.ui.widgetbuilder.modern@CSS resources (one per line)",
          "perc.ui.widgetbuilder.modern@Tooltip Message",
          "perc.ui.widgetbuilder.modern@Widget Tray Icon Path",
          "perc.ui.widgetbuilder.modern@Fields",
          "perc.ui.widgetbuilder.modern@Field name",
          "perc.ui.widgetbuilder.modern@Field label",
          "perc.ui.widgetbuilder.modern@Remove Field",
          "perc.ui.widgetbuilder.modern@Move Up",
          "perc.ui.widgetbuilder.modern@Move Down",
          "perc.ui.widgetbuilder.modern@Actions",
          "perc.ui.widgetbuilder.modern@Deployed Status",
          "perc.ui.widgetbuilder.modern@Not deployed",
          "perc.ui.widgetbuilder.modern@Unknown",
          "perc.ui.widgetbuilder.modern@Field type",
          // Bare status word for the list badge; modern@Deployed is the
          // post-deploy banner sentence ("Widget package deploy requested
          // successfully.") and must not be reused for the badge.
          "perc.ui.widgetbuilder.status@Deployed");

  @Test
  public void widgetBuilderFieldMetadataKeys_areRegisteredWithEnglish() throws Exception {
    Map<String, List<String>> enSegsByTuid = loadEnSegsByTuid();
    assertNotNull(enSegsByTuid, "CmsUi.tmx not found");
    for (String tuid : EXPECTED_TUIDS) {
      List<String> segs = enSegsByTuid.get(tuid);
      assertTrue(segs != null && !segs.isEmpty(), "CmsUi.tmx missing widget builder key: " + tuid);
      assertTrue(segs.size() == 1, "CmsUi.tmx has duplicate widget builder keys: " + tuid);
      String english = tuid.substring(tuid.indexOf('@') + 1);
      assertTrue(
          english.equals(segs.get(0)),
          "CmsUi.tmx en-us seg differs from TS fallback: " + tuid + " -> " + segs.get(0));
    }
  }

  private static Map<String, List<String>> loadEnSegsByTuid() throws Exception {
    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");

    Map<String, List<String>> enSegsByTuid = new LinkedHashMap<>();
    Document doc = parse(cmsUi);
    NodeList tus = doc.getElementsByTagName("tu");
    for (int i = 0; i < tus.getLength(); i++) {
      Element tu = (Element) tus.item(i);
      String tuid = tu.getAttribute("tuid");
      if (!tuid.startsWith("perc.ui.widgetbuilder.modern@")
          && !tuid.startsWith("perc.ui.widgetbuilder.status@")) {
        continue;
      }
      NodeList tuvs = tu.getElementsByTagName("tuv");
      for (int j = 0; j < tuvs.getLength(); j++) {
        Element tuv = (Element) tuvs.item(j);
        if (!"en-us".equals(readXmlLang(tuv))) {
          continue;
        }
        NodeList segs = tuv.getElementsByTagName("seg");
        if (segs.getLength() > 0) {
          enSegsByTuid
              .computeIfAbsent(tuid, k -> new ArrayList<>())
              .add(segs.item(0).getTextContent());
        }
      }
    }
    return enSegsByTuid;
  }

  private static String readXmlLang(Element tuv) {
    String lang = tuv.getAttributeNS("http://www.w3.org/XML/1998/namespace", "lang");
    if (lang == null || lang.isEmpty()) {
      lang = tuv.getAttribute("xml:lang");
    }
    return lang == null ? "" : lang.trim().toLowerCase(java.util.Locale.ROOT);
  }

  /**
   * Resolve {@code CmsUi.tmx} portably: prefer the test classpath resource (Maven surefire), then
   * fall back to common source-tree locations relative to the process working directory.
   */
  private static Path resolveCmsUiTmx() throws URISyntaxException {
    URL url = PSWidgetBuilderFieldMetadataKeysTmxTest.class.getResource("/i18n/CmsUi.tmx");
    if (url != null && "file".equalsIgnoreCase(url.getProtocol())) {
      Path p = Paths.get(url.toURI());
      if (Files.isRegularFile(p)) {
        return p;
      }
    }
    Path[] candidates =
        new Path[] {
          Paths.get("src", "main", "resources", "i18n", "CmsUi.tmx"),
          Paths.get("modules", "perc-i18n", "src", "main", "resources", "i18n", "CmsUi.tmx"),
        };
    for (Path c : candidates) {
      Path abs = c.toAbsolutePath().normalize();
      if (Files.isRegularFile(abs)) {
        return abs;
      }
    }
    return null;
  }

  private static Document parse(Path file) throws Exception {
    DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
    factory.setNamespaceAware(true);
    factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
    try (var in = Files.newInputStream(file)) {
      return factory.newDocumentBuilder().parse(new InputSource(in));
    }
  }
}
