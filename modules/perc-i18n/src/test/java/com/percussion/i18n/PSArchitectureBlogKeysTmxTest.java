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
import java.util.Locale;
import java.util.Map;
import javax.xml.parsers.DocumentBuilderFactory;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;
import org.xml.sax.InputSource;

/**
 * Architecture SPA first-class blog section authoring keys (#8396, parent #4530).
 *
 * <p>{@code architecture/messages.ts} adds the {@code perc.ui.architecture.modern@} blog keys and
 * {@code api/architecture/sectionMutations.ts} uses the validation keys. This test pins the
 * catalog side: each key has exactly one {@code <tu>} whose {@code en-us} segment matches the
 * TypeScript fallback text.
 */
public class PSArchitectureBlogKeysTmxTest {

  /** Full tuids (prefix@english) for every new #8396 key. */
  private static final List<String> EXPECTED_TUIDS =
      List.of(
          "perc.ui.architecture.modern@Blog sections are first-class here: create one with a blog"
              + " index and post template, edit its properties, and list or create posts.",
          "perc.ui.architecture.modern@Create blog section",
          "perc.ui.architecture.modern@Blog posts",
          "perc.ui.architecture.modern@Choose a blog index template (contains the Blog List"
              + " widget) and a blog post template (contains the Blog Post widget).",
          "perc.ui.architecture.modern@Blog index template",
          "perc.ui.architecture.modern@Blog post template",
          "perc.ui.architecture.modern@Loading blog templates…",
          "perc.ui.architecture.modern@No blog index templates are eligible on this site.",
          "perc.ui.architecture.modern@No blog post templates are eligible on this site.",
          "perc.ui.architecture.modern@Create blog index and blog post base templates in Design"
              + " before creating a blog section.",
          "perc.ui.architecture.modern@Open Design blog base templates",
          "perc.ui.architecture.modern@Choose a blog index template.",
          "perc.ui.architecture.modern@Choose a blog post template.",
          "perc.ui.architecture.modern@Description is too long (max 4000 characters)",
          "perc.ui.architecture.modern@Blog section properties",
          "perc.ui.architecture.modern@Edit the blog title, description, and blog post template"
              + " binding. The landing page path is shown for reference.",
          "perc.ui.architecture.modern@Description",
          "perc.ui.architecture.modern@Landing page path",
          "perc.ui.architecture.modern@Loading blog properties…",
          "perc.ui.architecture.modern@Could not load blog properties.",
          "perc.ui.architecture.modern@Loading blog post templates…",
          "perc.ui.architecture.modern@No eligible blog post templates are available for this"
              + " site.",
          "perc.ui.architecture.modern@Posts in this blog section. Create a new post with the"
              + " bound blog post template.",
          "perc.ui.architecture.modern@Loading blog posts…",
          "perc.ui.architecture.modern@Could not load blog posts.",
          "perc.ui.architecture.modern@No posts in this blog yet.",
          "perc.ui.architecture.modern@Close",
          "perc.ui.architecture.modern@Post title",
          "perc.ui.architecture.modern@File name",
          "perc.ui.architecture.modern@Create post",
          "perc.ui.architecture.modern@Creating post…",
          "perc.ui.architecture.modern@Could not create the blog post.",
          "perc.ui.architecture.modern@Created post {0}.",
          "perc.ui.architecture.modern@The post was created, but the editor could not be opened.",
          "perc.ui.architecture.modern@New blog post",
          "perc.ui.architecture.modern@File name is required",
          "perc.ui.architecture.modern@File name is too long (max 255 characters)",
          "perc.ui.architecture.modern@File name must be a file name, not a path");

  @Test
  public void architectureBlogKeys_areRegisteredWithEnglish() throws Exception {
    Map<String, List<String>> enSegsByTuid = loadEnSegsByTuid();
    assertNotNull(enSegsByTuid, "CmsUi.tmx not found");
    for (String tuid : EXPECTED_TUIDS) {
      List<String> segs = enSegsByTuid.get(tuid);
      assertTrue(segs != null && !segs.isEmpty(), "CmsUi.tmx missing blog key: " + tuid);
      assertTrue(segs.size() == 1, "CmsUi.tmx has duplicate blog keys: " + tuid);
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
      if (!tuid.startsWith("perc.ui.architecture.modern@")) {
        continue;
      }
      NodeList tuvs = tu.getElementsByTagName("tuv");
      for (int j = 0; j < tuvs.getLength(); j++) {
        Element tuv = (Element) tuvs.item(j);
        if (!"en-us".equals(normalizeLang(readXmlLang(tuv)))) {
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

  /** Resolve {@code CmsUi.tmx} portably: test classpath first, then source-tree paths. */
  private static Path resolveCmsUiTmx() throws URISyntaxException {
    URL url = PSArchitectureBlogKeysTmxTest.class.getResource("/i18n/CmsUi.tmx");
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

  private static String readXmlLang(Element tuv) {
    String lang = tuv.getAttribute("xml:lang");
    if ((lang == null || lang.isEmpty())
        && tuv.hasAttributeNS("http://www.w3.org/XML/1998/namespace", "lang")) {
      lang = tuv.getAttributeNS("http://www.w3.org/XML/1998/namespace", "lang");
    }
    return lang == null ? "" : lang;
  }

  private static String normalizeLang(String lang) {
    return (lang == null ? "" : lang).trim().replace('_', '-').toLowerCase(Locale.ROOT);
  }
}
