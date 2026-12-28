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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.net.URISyntaxException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import javax.xml.parsers.DocumentBuilderFactory;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;

/**
 * Developer Sites HTML-injection / jQuery-override / protocol &amp; default-document keys (#9407,
 * parent #1690): every new {@code perc.ui.developer@} segment used by {@code SiteDetailPanel} is
 * present in {@code DeveloperUi.tmx} with a non-blank segment in all 21 ship-matrix locales, the
 * copy-paste tokens {@code http}/{@code https} and {@code index.html} stay byte-identical in every
 * locale, and the checked-in translate cache agrees with the shipped TMX segments ({@code lou}
 * has no cache entry, as before).
 */
public class PSDeveloperSiteInjectionKeysTmxTest {

  private static final List<String> EXPECTED_ENGLISH =
      List.of(
          "Override system jQuery",
          "Override system jQuery UI",
          "Additional head content",
          "After body open content",
          "Before body close content",
          "Stored as text and inserted into published pages at the matching location. Blank"
              + " clears the stored markup on save.",
          "Protocol must be http or https.",
          "Default document must be a file name such as index.html, without path separators.",
          "Default file extension must be letters or digits without a leading dot, or blank.");

  private static final List<String> SHIP_MATRIX_21_LOCALES =
      List.of(
          "ar", "bn", "de", "es", "fr", "he", "hi", "it", "ja-jp", "lou", "nb", "nl", "pl", "pt",
          "ru", "sv", "te", "tr", "uk", "zh-cn", "zh-tw");

  private static final Map<String, List<String>> REQUIRED_TOKENS_BY_EN = new LinkedHashMap<>();

  static {
    REQUIRED_TOKENS_BY_EN.put("Protocol must be http or https.", List.of("http", "https"));
    REQUIRED_TOKENS_BY_EN.put(
        "Default document must be a file name such as index.html, without path separators.",
        List.of("index.html"));
  }

  @Test
  public void siteInjectionKeys_areCompleteInAll21Locales() throws Exception {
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
      for (String token : REQUIRED_TOKENS_BY_EN.getOrDefault(en, List.of())) {
        for (Map.Entry<String, String> entry : byLang.entrySet()) {
          if (entry.getValue() == null || !entry.getValue().contains(token)) {
            offenders.add(tuid + " [" + entry.getKey() + "] missing token " + token);
          }
        }
      }
    }
    assertEquals(
        EXPECTED_ENGLISH.size(),
        EXPECTED_ENGLISH.stream().distinct().count(),
        "duplicate expected English segments");
    assertTrue(
        offenders.isEmpty(),
        "DeveloperUi.tmx #9407 site injection keys incomplete: " + offenders);
  }

  @Test
  public void siteInjectionKeys_cacheAgreesWithShippedTmx() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadDeveloperSegmentsByTuid();
    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    Map<String, String> cached = parseFlatJsonStringMap(Files.readString(cacheFile));

    List<String> offenders = new ArrayList<>();
    int verified = 0;
    for (String en : EXPECTED_ENGLISH) {
      Map<String, String> byLang =
          segsByTuid.getOrDefault("perc.ui.developer@" + en, Map.of());
      for (String lang : SHIP_MATRIX_21_LOCALES) {
        if ("lou".equals(lang)) {
          continue;
        }
        String cachedValue = cached.get(translateCacheKey(en, lang));
        String tmxValue = byLang.get(lang);
        if (cachedValue == null || !cachedValue.equals(tmxValue)) {
          offenders.add(
              "perc.ui.developer@" + en + " [" + lang + "] cache="
                  + cachedValue + " tmx=" + tmxValue);
        } else {
          verified++;
        }
      }
    }
    assertEquals(180, verified, "expected every #9407 non-lou cache entry to verify");
    assertTrue(
        offenders.isEmpty(),
        "i18n_translate.json cache disagrees with DeveloperUi.tmx #9407 keys: " + offenders);
  }

  private static Map<String, Map<String, String>> loadDeveloperSegmentsByTuid() throws Exception {
    Path tmx = resolveDeveloperUiTmx();
    assertNotNull(tmx, "DeveloperUi.tmx not found");
    DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
    factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
    Document doc = factory.newDocumentBuilder().parse(tmx.toFile());
    Map<String, Map<String, String>> out = new LinkedHashMap<>();
    NodeList tus = doc.getElementsByTagName("tu");
    for (int i = 0; i < tus.getLength(); i++) {
      Element tu = (Element) tus.item(i);
      Map<String, String> byLang = new HashMap<>();
      NodeList tuvs = tu.getElementsByTagName("tuv");
      for (int j = 0; j < tuvs.getLength(); j++) {
        Element tuv = (Element) tuvs.item(j);
        NodeList segs = tuv.getElementsByTagName("seg");
        if (segs.getLength() > 0) {
          byLang.put(tuv.getAttribute("xml:lang"), segs.item(0).getTextContent());
        }
      }
      out.put(tu.getAttribute("tuid"), byLang);
    }
    return out;
  }

  private static String translateCacheKey(String text, String target)
      throws NoSuchAlgorithmException {
    MessageDigest digest = MessageDigest.getInstance("SHA-256");
    digest.update(target.getBytes(StandardCharsets.UTF_8));
    digest.update((byte) 0);
    digest.update(text.getBytes(StandardCharsets.UTF_8));
    return HexFormat.of().formatHex(digest.digest());
  }

  /** Parses the flat {@code {"<sha256hex>": "<text>"}} translate cache (string values only). */
  private static Map<String, String> parseFlatJsonStringMap(String json) {
    Map<String, String> out = new LinkedHashMap<>();
    int[] pos = {0};
    skipWhitespace(json, pos);
    expect(json, pos, '{');
    skipWhitespace(json, pos);
    if (peek(json, pos) == '}') {
      return out;
    }
    while (true) {
      skipWhitespace(json, pos);
      String key = parseJsonString(json, pos);
      skipWhitespace(json, pos);
      expect(json, pos, ':');
      skipWhitespace(json, pos);
      String value = parseJsonString(json, pos);
      out.put(key, value);
      skipWhitespace(json, pos);
      char next = peek(json, pos);
      if (next == ',') {
        pos[0]++;
      } else if (next == '}') {
        pos[0]++;
        break;
      } else {
        throw new IllegalArgumentException("Unexpected char '" + next + "' in cache JSON");
      }
    }
    return out;
  }

  private static void skipWhitespace(String json, int[] pos) {
    while (pos[0] < json.length() && Character.isWhitespace(json.charAt(pos[0]))) {
      pos[0]++;
    }
  }

  private static char peek(String json, int[] pos) {
    if (pos[0] >= json.length()) {
      throw new IllegalArgumentException("Truncated cache JSON");
    }
    return json.charAt(pos[0]);
  }

  private static void expect(String json, int[] pos, char expected) {
    if (peek(json, pos) != expected) {
      throw new IllegalArgumentException(
          "Expected '" + expected + "' in cache JSON at " + pos[0]);
    }
    pos[0]++;
  }

  private static String parseJsonString(String json, int[] pos) {
    expect(json, pos, '"');
    StringBuilder out = new StringBuilder();
    while (pos[0] < json.length()) {
      char c = json.charAt(pos[0]++);
      if (c == '"') {
        return out.toString();
      }
      if (c != '\\') {
        out.append(c);
        continue;
      }
      if (pos[0] >= json.length()) {
        break;
      }
      char esc = json.charAt(pos[0]++);
      switch (esc) {
        case '"', '\\', '/' -> out.append(esc);
        case 'b' -> out.append('\b');
        case 'f' -> out.append('\f');
        case 'n' -> out.append('\n');
        case 'r' -> out.append('\r');
        case 't' -> out.append('\t');
        case 'u' -> {
          if (pos[0] + 4 > json.length()) {
            throw new IllegalArgumentException("Truncated unicode escape in cache JSON");
          }
          out.append((char) Integer.parseInt(json.substring(pos[0], pos[0] + 4), 16));
          pos[0] += 4;
        }
        default -> throw new IllegalArgumentException("Unexpected escape '\\" + esc + "'");
      }
    }
    throw new IllegalArgumentException("Unterminated JSON string in cache JSON");
  }

  private static Path resolveDeveloperUiTmx() throws URISyntaxException {
    URL url = PSDeveloperSiteInjectionKeysTmxTest.class.getResource("/i18n/DeveloperUi.tmx");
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
}
