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
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HexFormat;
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
 * Quick-preview drawer i18n registration for issue #9804 (parent #4530).
 *
 * <p>PreviewDrawer chrome ({@code PREVIEW_DRAWER_*} in {@code
 * WebUI/src/main/ts/contentExplorer/messages.ts}) added five {@code
 * perc.ui.explorer@} keys carrying only the batch-B locales plus {@code lou}. This test pins
 * the completed ship-locale serialization: each key has exactly one {@code <tu>} with an {@code
 * en-us} segment matching the TypeScript fallback text, a non-blank segment in every shipped
 * locale (batch A {@code de/es/fr/it/nb/nl/pl/pt/sv/tr} back-filled via {@code
 * i18n_translate_direct.py}, batch B {@code ar/bn/he/hi/ja-jp/ru/te/uk/zh-cn/zh-tw}, {@code lou},
 * {@code en-us}), and shared-cache agreement for the back-filled batch-A cells (cache key
 * {@code sha256(target + "\0" + enText)}, same mechanics as {@code
 * PSExplorerScheduleConfirmKeysTmxTest}).
 *
 * <p>Issue #9856 aligned the remaining divergent batch-B cells ({@code Preview viewport} {@code
 * he/ja-jp/te/uk/zh-tw}, {@code Mobile} {@code ar}) to the shared cache/design.modern peer wording
 * and pins cache agreement for every batch-B cell as well, so a pipeline re-run or copy-edit cannot
 * drift the explorer cells away from the cache again.
 */
public class PSExplorerQuickPreviewKeysTmxTest {

  private static final String PREFIX = "perc.ui.explorer@";

  /** Expected {@code perc.ui.explorer@...} tuid suffix (English) for every drawer key. */
  private static final List<String> EXPECTED_ENGLISH =
      List.of("Quick preview", "Preview viewport", "Desktop", "Mobile", "Open in new tab");

  /** Shipped locales every drawer key must carry: en-us + lou + batch A + batch B (22). */
  private static final List<String> SHIPPED_LOCALES =
      List.of(
          "en-us", "lou",
          "de", "es", "fr", "it", "nb", "nl", "pl", "pt", "sv", "tr",
          "ar", "bn", "he", "hi", "ja-jp", "ru", "te", "uk", "zh-cn", "zh-tw");

  /** Batch-A locales back-filled for #9804 via the direct translate pipeline. */
  private static final List<String> BATCH_A_LOCALES =
      List.of("de", "es", "fr", "it", "nb", "nl", "pl", "pt", "sv", "tr");

  /** Batch-B locales aligned to the shared cache for #9856. */
  private static final List<String> BATCH_B_LOCALES =
      List.of("ar", "bn", "he", "hi", "ja-jp", "ru", "te", "uk", "zh-cn", "zh-tw");

  @Test
  public void quickPreviewKeys_carryEveryShippedLocale() throws Exception {
    Map<String, Map<String, List<String>>> segsByTuidAndLang = loadSegsByTuidAndLang();
    List<String> gaps = new ArrayList<>();
    for (String en : EXPECTED_ENGLISH) {
      String tuid = PREFIX + en;
      Map<String, List<String>> byLang = segsByTuidAndLang.get(tuid);
      if (byLang == null) {
        gaps.add(tuid + " missing TU");
        continue;
      }
      List<String> enSegs = byLang.getOrDefault("en-us", List.of());
      if (enSegs.size() != 1 || !en.equals(enSegs.get(0))) {
        gaps.add(tuid + " en-us expected exactly [" + en + "] actual=" + enSegs);
      }
      for (String loc : SHIPPED_LOCALES) {
        List<String> segs = byLang.get(loc);
        if (segs == null || segs.size() != 1 || segs.get(0).isBlank()) {
          gaps.add(tuid + " [" + loc + "] missing/blank/duplicate");
        }
      }
    }
    assertTrue(gaps.isEmpty(), "CmsUi.tmx quick-preview keys incomplete: " + gaps);
  }

  @Test
  public void quickPreviewBatchAKeys_cacheAgreesWithShippedTmx() throws Exception {
    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    Map<String, String> cached = parseFlatJsonStringMap(cacheFile);
    Map<String, Map<String, List<String>>> segsByTuidAndLang = loadSegsByTuidAndLang();
    List<String> offenders = new ArrayList<>();
    for (String en : EXPECTED_ENGLISH) {
      String tuid = PREFIX + en;
      Map<String, List<String>> byLang = segsByTuidAndLang.getOrDefault(tuid, Map.of());
      for (String loc : BATCH_A_LOCALES) {
        List<String> segs = byLang.get(loc);
        String tmxSeg = segs == null || segs.isEmpty() ? null : segs.get(0);
        String cachedSeg = cached.get(cacheKey(en, loc));
        if (tmxSeg == null || !tmxSeg.equals(cachedSeg)) {
          offenders.add(tuid + " [" + loc + "] tmx=" + tmxSeg + " cache=" + cachedSeg);
        }
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "i18n_translate.json cache disagrees with #9804 batch-A back-fill: " + offenders);
  }

  @Test
  public void quickPreviewBatchBKeys_cacheAgreesWithShippedTmx() throws Exception {
    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    Map<String, String> cached = parseFlatJsonStringMap(cacheFile);
    Map<String, Map<String, List<String>>> segsByTuidAndLang = loadSegsByTuidAndLang();
    List<String> offenders = new ArrayList<>();
    for (String en : EXPECTED_ENGLISH) {
      String tuid = PREFIX + en;
      Map<String, List<String>> byLang = segsByTuidAndLang.getOrDefault(tuid, Map.of());
      for (String loc : BATCH_B_LOCALES) {
        List<String> segs = byLang.get(loc);
        String tmxSeg = segs == null || segs.isEmpty() ? null : segs.get(0);
        String cachedSeg = cached.get(cacheKey(en, loc));
        if (tmxSeg == null || !tmxSeg.equals(cachedSeg)) {
          offenders.add(tuid + " [" + loc + "] tmx=" + tmxSeg + " cache=" + cachedSeg);
        }
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "i18n_translate.json cache disagrees with #9856 batch-B alignment: " + offenders);
  }

  private static Map<String, Map<String, List<String>>> loadSegsByTuidAndLang() throws Exception {
    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");

    Map<String, Map<String, List<String>>> segsByTuidAndLang = new LinkedHashMap<>();
    Document doc = parse(cmsUi);
    NodeList tus = doc.getElementsByTagName("tu");
    for (int i = 0; i < tus.getLength(); i++) {
      Element tu = (Element) tus.item(i);
      String tuid = tu.getAttribute("tuid");
      if (!tuid.startsWith(PREFIX) || !EXPECTED_ENGLISH.contains(tuid.substring(PREFIX.length()))) {
        continue;
      }
      Map<String, List<String>> byLang =
          segsByTuidAndLang.computeIfAbsent(tuid, k -> new LinkedHashMap<>());
      NodeList tuvs = tu.getElementsByTagName("tuv");
      for (int j = 0; j < tuvs.getLength(); j++) {
        Element tuv = (Element) tuvs.item(j);
        String lang = normalizeLang(readXmlLang(tuv));
        NodeList segs = tuv.getElementsByTagName("seg");
        if (segs.getLength() > 0) {
          byLang.computeIfAbsent(lang, k -> new ArrayList<>()).add(segs.item(0).getTextContent());
        }
      }
    }
    return segsByTuidAndLang;
  }

  /** Cache key shape shared with {@code i18n_translate_direct.py}: sha256(target || NUL || text). */
  private static String cacheKey(String text, String target) throws Exception {
    MessageDigest digest = MessageDigest.getInstance("SHA-256");
    digest.update(target.getBytes(StandardCharsets.UTF_8));
    digest.update((byte) 0);
    digest.update(text.getBytes(StandardCharsets.UTF_8));
    return HexFormat.of().formatHex(digest.digest());
  }

  /**
   * Resolve {@code CmsUi.tmx} portably: prefer the test classpath resource (Maven surefire), then
   * fall back to common source-tree locations relative to the process working directory.
   */
  private static Path resolveCmsUiTmx() throws URISyntaxException {
    URL url = PSExplorerQuickPreviewKeysTmxTest.class.getResource("/i18n/CmsUi.tmx");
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

  private static Path resolveTranslateCache() {
    Path[] candidates =
        new Path[] {
          Paths.get("scripts", "cache", "i18n_translate.json"),
          Paths.get("modules", "perc-i18n", "scripts", "cache", "i18n_translate.json"),
        };
    for (Path c : candidates) {
      Path abs = c.toAbsolutePath().normalize();
      if (Files.isRegularFile(abs)) {
        return abs;
      }
    }
    return null;
  }

  /** Minimal flat {@code {"<sha256hex>": "<text>"}} reader for the checked-in cache. */
  private static Map<String, String> parseFlatJsonStringMap(Path file) throws Exception {
    String text = Files.readString(file, StandardCharsets.UTF_8);
    Map<String, String> values = new LinkedHashMap<>();
    int i = 0;
    while (true) {
      int keyStart = text.indexOf('"', i);
      if (keyStart < 0) {
        break;
      }
      int keyEnd = text.indexOf('"', keyStart + 1);
      int colon = text.indexOf(':', keyEnd);
      int valueStart = text.indexOf('"', colon);
      StringBuilder value = new StringBuilder();
      int j = valueStart + 1;
      while (j < text.length()) {
        char ch = text.charAt(j);
        if (ch == '\\' && j + 1 < text.length()) {
          char next = text.charAt(j + 1);
          switch (next) {
            case 'n' -> value.append('\n');
            case 't' -> value.append('\t');
            case 'r' -> value.append('\r');
            case 'u' -> {
              value.append((char) Integer.parseInt(text.substring(j + 2, j + 6), 16));
              j += 4;
            }
            default -> value.append(next);
          }
          j += 2;
          continue;
        }
        if (ch == '"') {
          break;
        }
        value.append(ch);
        j++;
      }
      values.put(text.substring(keyStart + 1, keyEnd), value.toString());
      i = j + 1;
    }
    return values;
  }

  private static String readXmlLang(Element tuv) {
    String lang = tuv.getAttributeNS("http://www.w3.org/XML/1998/namespace", "lang");
    if (lang == null || lang.isBlank()) {
      lang = tuv.getAttribute("xml:lang");
    }
    if (lang == null || lang.isBlank()) {
      lang = tuv.getAttribute("lang");
    }
    return lang != null ? lang : "";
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
    InputSource in = new InputSource(f.toUri().toASCIIString());
    in.setEncoding("UTF-8");
    return factory.newDocumentBuilder().parse(in);
  }
}
