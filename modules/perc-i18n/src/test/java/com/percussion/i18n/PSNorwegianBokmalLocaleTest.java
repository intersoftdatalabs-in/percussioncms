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
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.net.URISyntaxException;
import java.net.URL;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import javax.xml.parsers.DocumentBuilderFactory;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;
import org.xml.sax.InputSource;

/**
 * Regression guard for issue #8501: Norwegian Bokmål ({@code nb}) ships in the canonical TMX
 * bodies but was never declared in the TMX headers, so {@code PSTmxResourceBundle} silently
 * skipped every {@code nb} TUV at load time. The header declarations plus this reachability test
 * keep the locale wired for runtime consumption.
 */
public class PSNorwegianBokmalLocaleTest {

  private static final List<String> CANONICAL_BUNDLES =
      List.of("CmsUi.tmx", "SystemResources.tmx", "DeveloperUi.tmx");

  @Test
  public void canonicalHeaders_declareNorwegianBokmal() throws Exception {
    for (String name : CANONICAL_BUNDLES) {
      Path f = resolveBundle(name);
      assertNotNull(f, name + " not found");
      Set<String> headerLangs = collectHeaderLanguages(parse(f));
      assertTrue(headerLangs.contains("nb"), name + " header must declare supportedlanguage nb");
    }
  }

  @Test
  public void norwegianBokmalTuvs_areReachableThroughResourceBundle() throws Exception {
    PSTmxResourceBundle bundle = PSTmxResourceBundle.getInstance();
    bundle.flushCacheForTest();
    try {
      for (String name : CANONICAL_BUNDLES) {
        Path f = resolveBundle(name);
        assertNotNull(f, name + " not found");
        bundle.addResourcesToCacheForTest(parse(f));
      }

      Map<String, Map<String, PSTmxUnit>> buckets = bundle.getResourceBundlesForTest();
      assertTrue(buckets.containsKey("nb"), "nb language bucket missing from runtime cache");
      assertFalse(buckets.get("nb").isEmpty(), "nb language bucket must contain TUVs");

      // Representative segments from each canonical bundle: Norwegian differs from en-us and
      // resolves from the nb bucket instead of falling back to English.
      assertTranslated(bundle, "perc.ui.common.label@Change Password", "Endre passord");
      assertTranslated(bundle, "psx.ce.action@Check-in", "Innsjekking");
      assertTranslated(bundle, "perc.ui.developer@Developer", "Utvikler");
    } finally {
      bundle.flushCacheForTest();
    }
  }

  private static void assertTranslated(
      PSTmxResourceBundle bundle, String key, String expectedNorwegian) {
    String nb = bundle.getString(key, "nb");
    String enUs = bundle.getString(key, "en-us");
    assertEquals(expectedNorwegian, nb, "unexpected nb translation for " + key);
    assertNotEquals(enUs, nb, "nb must not fall back to en-us for " + key);
  }

  private static Set<String> collectHeaderLanguages(Document doc) {
    Set<String> langs = new LinkedHashSet<>();
    NodeList headers = doc.getElementsByTagName("header");
    if (headers.getLength() == 0 || !(headers.item(0) instanceof Element header)) {
      return langs;
    }
    NodeList props = header.getElementsByTagName("prop");
    for (int i = 0; i < props.getLength(); i++) {
      Element prop = (Element) props.item(i);
      if ("supportedlanguage".equals(prop.getAttribute("type"))) {
        String lang = normalizeLang(prop.getTextContent());
        if (!lang.isEmpty()) {
          langs.add(lang);
        }
      }
    }
    return langs;
  }

  private static Path resolveBundle(String name) throws URISyntaxException {
    URL url = PSNorwegianBokmalLocaleTest.class.getResource("/i18n/" + name);
    if (url != null && "file".equalsIgnoreCase(url.getProtocol())) {
      Path p = Paths.get(url.toURI());
      if (Files.isRegularFile(p)) {
        return p;
      }
    }
    Path[] candidates =
        new Path[] {
          Paths.get("src", "main", "resources", "i18n", name),
          Paths.get("modules", "perc-i18n", "src", "main", "resources", "i18n", name),
        };
    for (Path candidate : candidates) {
      Path abs = candidate.toAbsolutePath().normalize();
      if (Files.isRegularFile(abs)) {
        return abs;
      }
    }
    return null;
  }

  private static String normalizeLang(String raw) {
    if (raw == null || raw.isBlank()) {
      return "";
    }
    return raw.trim().toLowerCase(Locale.ROOT).replace('_', '-');
  }

  private static Document parse(Path f) throws Exception {
    DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
    factory.setIgnoringComments(true);
    factory.setIgnoringElementContentWhitespace(true);
    factory.setValidating(false);
    factory.setNamespaceAware(true);
    var is = new InputSource(f.toUri().toASCIIString());
    is.setEncoding("UTF-8");
    return factory.newDocumentBuilder().parse(is);
  }
}
