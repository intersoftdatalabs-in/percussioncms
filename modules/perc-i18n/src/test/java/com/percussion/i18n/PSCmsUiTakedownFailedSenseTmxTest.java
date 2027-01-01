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
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.InputStream;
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
import java.util.Map;
import javax.xml.parsers.DocumentBuilderFactory;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;
import org.xml.sax.InputSource;

/**
 * Semantic-sense parity pin for the batch-A {@code perc.ui.explorer@Takedown failed} cells fixed
 * under issue #9764 (residual from PR #9671 / issue #8487, parent #4530).
 *
 * <p>The {@code es}/{@code de}/{@code pl} cells shipped literal or wrong-sense renderings:
 * {@code es} "El derribo falló" (demolition / shooting-down / physical tackle) instead of the
 * unpublish/withdraw product sense, {@code de} "Die Deaktivierung ist fehlgeschlagen"
 * (deactivation), and {@code pl} "Usunięcie nie powiodło się" (removal). The attested sibling
 * {@code perc.ui.publish.modern@Take down failed} carries the reviewed product-sense renders for
 * all three locales, so the pin aligns the explorer cell with that sibling.
 *
 * <p>The same pin was extended under residual issue #9793 (from PR #9792 / #9764) for the
 * {@code fr}/{@code it}/{@code pt}/{@code nl} generic-removal stems ("Échec du retrait",
 * "Rimozione fallita", "Falha na remoção", "Verwijdering is mislukt"), which likewise differed
 * from the publish.modern take-down-from-publish sense. Those cells now carry the sibling
 * renders ("Dépublication a échoué", "Ritiro fallito", "Despublicação falhou",
 * "Depubliceren is mislukt") in the TMX and in the translate cache in lockstep.
 *
 * <p>The shared translate cache ({@code scripts/cache/i18n_translate.json}) is keyed by {@code
 * sha256(target + NUL + en-us source)} only, so the cache entries must ship in lockstep with the
 * TMX or a re-translate would resurrect the wrong sense.
 */
public class PSCmsUiTakedownFailedSenseTmxTest {

  private static final String EXPLORER_TUID = "perc.ui.explorer@Takedown failed";
  private static final String SIBLING_TUID = "perc.ui.publish.modern@Take down failed";
  private static final String SOURCE = "Takedown failed";

  /** Pinned #9764/#9793 cells: locale -> expected product-sense segment. */
  private static final Map<String, String> PINNED_9764 = new LinkedHashMap<>();

  /** Defective cells replaced by #9764/#9793: locale -> wrong-sense segment. */
  private static final Map<String, String> WRONG_9764 = new LinkedHashMap<>();

  static {
    PINNED_9764.put("es", "Error al retirar");
    PINNED_9764.put("de", "Zurückziehen fehlgeschlagen");
    PINNED_9764.put("pl", "Wycofywanie publikacji nie powiodło się");
    // #9793 generic-removal stems aligned to the publish.modern sibling sense.
    PINNED_9764.put("fr", "Dépublication a échoué");
    PINNED_9764.put("it", "Ritiro fallito");
    PINNED_9764.put("pt", "Despublicação falhou");
    PINNED_9764.put("nl", "Depubliceren is mislukt");

    WRONG_9764.put("es", "El derribo falló");
    WRONG_9764.put("de", "Die Deaktivierung ist fehlgeschlagen");
    WRONG_9764.put("pl", "Usunięcie nie powiodło się");
    WRONG_9764.put("fr", "Échec du retrait");
    WRONG_9764.put("it", "Rimozione fallita");
    WRONG_9764.put("pt", "Falha na remoção");
    WRONG_9764.put("nl", "Verwijdering is mislukt");
  }

  @Test
  public void takedownFailedSense_pinsCorrectedCellsAndCache() throws Exception {
    Path cmsUi = resolveTmx("CmsUi.tmx");
    assertNotNull(cmsUi, "CmsUi.tmx not found");
    Map<String, Map<String, String>> segments = loadSegmentsByTuid(parse(cmsUi));

    Map<String, String> langs = segments.get(EXPLORER_TUID);
    assertNotNull(langs, EXPLORER_TUID + " missing from CmsUi.tmx");
    assertEquals(SOURCE, langs.get("en-us"), "CmsUi.tmx en-us source for " + EXPLORER_TUID);

    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    Map<String, String> cache = parseFlatJsonStringMap(cacheFile);

    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, String> pin : PINNED_9764.entrySet()) {
      String lang = pin.getKey();
      String expected = pin.getValue();
      String actual = langs.get(lang);
      if (!expected.equals(actual)) {
        offenders.add(lang + " TMX expected=" + expected + " actual=" + actual);
      }
      String cached = cache.get(translateCacheKey(SOURCE, lang));
      if (!expected.equals(cached)) {
        offenders.add(lang + " cache expected=" + expected + " actual=" + cached);
      }
      String wrong = WRONG_9764.get(lang);
      if (wrong.equals(actual)) {
        offenders.add(lang + " TMX still carries the wrong-sense segment: " + wrong);
      }
      if (wrong.equals(cached)) {
        offenders.add(lang + " cache still carries the wrong-sense segment: " + wrong);
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "CmsUi.tmx #9764/#9793 Takedown failed sense pins failed (es/de/pl/fr/it/pt/nl product-sense): "
            + offenders);
  }

  /**
   * The sibling {@code perc.ui.publish.modern@Take down failed} cell is the attested product-sense
   * rendering for these locales; keep both family members aligned.
   */
  @Test
  public void siblingTakeDownFailed_attestsSameSense() throws Exception {
    Path cmsUi = resolveTmx("CmsUi.tmx");
    assertNotNull(cmsUi, "CmsUi.tmx not found");
    Map<String, Map<String, String>> segments = loadSegmentsByTuid(parse(cmsUi));

    Map<String, String> langs = segments.get(SIBLING_TUID);
    assertNotNull(langs, SIBLING_TUID + " missing from CmsUi.tmx");
    for (Map.Entry<String, String> pin : PINNED_9764.entrySet()) {
      assertEquals(
          pin.getValue(),
          langs.get(pin.getKey()),
          "Sibling " + SIBLING_TUID + " [" + pin.getKey() + "] must agree with #9764/#9793");
    }
  }

  /**
   * Same-source companions across every canonical TMX file must agree with the pinned product
   * sense: the shared cache is keyed by English source only, so a companion that still shipped the
   * wrong sense would be resurrected on the next translate run.
   */
  @Test
  public void sameSourceCompanions_agreeAcrossCanonicalTmx() throws Exception {
    List<String> offenders = new ArrayList<>();
    for (String fileName : List.of("CmsUi.tmx", "DeveloperUi.tmx", "SystemResources.tmx")) {
      Path tmx = resolveTmx(fileName);
      if (tmx == null) {
        continue;
      }
      Map<String, Map<String, String>> segments = loadSegmentsByTuid(parse(tmx));
      for (Map.Entry<String, Map<String, String>> entry : segments.entrySet()) {
        Map<String, String> langs = entry.getValue();
        if (!SOURCE.equals(langs.get("en-us"))) {
          continue;
        }
        for (Map.Entry<String, String> pin : PINNED_9764.entrySet()) {
          String actual = langs.get(pin.getKey());
          if (actual != null && !pin.getValue().equals(actual)) {
            offenders.add(
                fileName
                    + " "
                    + entry.getKey()
                    + " ["
                    + pin.getKey()
                    + "] expected="
                    + pin.getValue()
                    + " actual="
                    + actual);
          }
        }
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "Shared-cache companions disagree with #9764/#9793 Takedown failed product sense: "
            + offenders);
  }

  /** Completeness guard: the explorer cell no longer carries any of the wrong batch-A senses. */
  @Test
  public void explorerCell_noWrongSenseRemains() throws Exception {
    Path cmsUi = resolveTmx("CmsUi.tmx");
    assertNotNull(cmsUi, "CmsUi.tmx not found");
    Map<String, String> langs = loadSegmentsByTuid(parse(cmsUi)).get(EXPLORER_TUID);
    assertNotNull(langs, EXPLORER_TUID + " missing from CmsUi.tmx");
    for (Map.Entry<String, String> wrong : WRONG_9764.entrySet()) {
      String actual = langs.get(wrong.getKey());
      assertNotNull(actual, EXPLORER_TUID + " [" + wrong.getKey() + "] missing");
      assertFalse(
          wrong.getValue().equals(actual),
          EXPLORER_TUID + " [" + wrong.getKey() + "] still ships wrong sense: " + actual);
    }
  }

  /** Parse a TMX file with XXE hardening (mirrors the peer parity tests). */
  private static Document parse(Path xml) throws Exception {
    DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
    factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
    factory.setFeature("http://xml.org/sax/features/external-general-entities", false);
    factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
    factory.setXIncludeAware(false);
    factory.setExpandEntityReferences(false);
    try (InputStream in = Files.newInputStream(xml)) {
      return factory.newDocumentBuilder().parse(new InputSource(in));
    }
  }

  /** Map {@code tuid} to its {@code xml:lang} -> segment text map (inline {@code tuv} only). */
  private static Map<String, Map<String, String>> loadSegmentsByTuid(Document doc) {
    Map<String, Map<String, String>> out = new LinkedHashMap<>();
    NodeList tus = doc.getElementsByTagName("tu");
    for (int i = 0; i < tus.getLength(); i++) {
      Element tu = (Element) tus.item(i);
      String tuid = tu.getAttribute("tuid");
      Map<String, String> langs = new LinkedHashMap<>();
      NodeList tuvs = tu.getElementsByTagName("tuv");
      for (int j = 0; j < tuvs.getLength(); j++) {
        Element tuv = (Element) tuvs.item(j);
        NodeList segs = tuv.getElementsByTagName("seg");
        if (segs.getLength() == 0) {
          continue;
        }
        langs.put(tuv.getAttribute("xml:lang"), segs.item(0).getTextContent());
      }
      out.put(tuid, langs);
    }
    return out;
  }

  /** Resolve a canonical TMX file portably: classpath resource, then module/repo-relative paths. */
  private static Path resolveTmx(String fileName) throws URISyntaxException {
    URL url = PSCmsUiTakedownFailedSenseTmxTest.class.getResource("/i18n/" + fileName);
    if (url != null && "file".equalsIgnoreCase(url.getProtocol())) {
      Path p = Paths.get(url.toURI());
      if (Files.isRegularFile(p)) {
        return p;
      }
    }
    Path[] candidates =
        new Path[] {
          Paths.get("src", "main", "resources", "i18n", fileName),
          Paths.get("modules", "perc-i18n", "src", "main", "resources", "i18n", fileName),
        };
    for (Path c : candidates) {
      Path abs = c.toAbsolutePath().normalize();
      if (Files.isRegularFile(abs)) {
        return abs;
      }
    }
    return null;
  }

  /**
   * Resolve {@code scripts/cache/i18n_translate.json} portably: prefer the module-relative path
   * (Maven surefire runs with the module dir as CWD), then fall back to repo-root-relative.
   */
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

  /** Mirror of {@code i18n_cache.cache_key}: {@code sha256(target + "\\0" + text)}. */
  private static String translateCacheKey(String text, String target) throws Exception {
    MessageDigest digest = MessageDigest.getInstance("SHA-256");
    digest.update(target.getBytes(StandardCharsets.UTF_8));
    digest.update((byte) 0);
    digest.update(text.getBytes(StandardCharsets.UTF_8));
    return HexFormat.of().formatHex(digest.digest());
  }

  /** Parse the flat {@code {"key": "value"}} string cache (mirrors the peer parity tests). */
  private static Map<String, String> parseFlatJsonStringMap(Path json) throws Exception {
    String raw = Files.readString(json, StandardCharsets.UTF_8).trim();
    Map<String, String> map = new LinkedHashMap<>();
    int[] pos = {0};
    skipWs(raw, pos);
    if (pos[0] >= raw.length() || raw.charAt(pos[0]) != '{') {
      return map;
    }
    pos[0]++;
    while (true) {
      skipWs(raw, pos);
      if (pos[0] >= raw.length()) {
        break;
      }
      char c = raw.charAt(pos[0]);
      if (c == '}') {
        break;
      }
      if (c == ',') {
        pos[0]++;
        continue;
      }
      if (c != '"') {
        throw new IllegalArgumentException("Expected JSON key at " + pos[0]);
      }
      String key = readJsonString(raw, pos);
      skipWs(raw, pos);
      if (pos[0] >= raw.length() || raw.charAt(pos[0]) != ':') {
        throw new IllegalArgumentException("Expected ':' at " + pos[0]);
      }
      pos[0]++;
      skipWs(raw, pos);
      if (pos[0] >= raw.length() || raw.charAt(pos[0]) != '"') {
        throw new IllegalArgumentException("Expected JSON value at " + pos[0]);
      }
      String value = readJsonString(raw, pos);
      map.put(key, value);
    }
    return map;
  }

  private static void skipWs(String s, int[] pos) {
    while (pos[0] < s.length() && Character.isWhitespace(s.charAt(pos[0]))) {
      pos[0]++;
    }
  }

  private static String readJsonString(String s, int[] pos) {
    pos[0]++; // opening quote
    StringBuilder out = new StringBuilder();
    while (pos[0] < s.length()) {
      char ch = s.charAt(pos[0]++);
      if (ch == '"') {
        return out.toString();
      }
      if (ch != '\\') {
        out.append(ch);
        continue;
      }
      char next = s.charAt(pos[0]++);
      switch (next) {
        case '"' -> out.append('"');
        case '\\' -> out.append('\\');
        case '/' -> out.append('/');
        case 'b' -> out.append('\b');
        case 'f' -> out.append('\f');
        case 'n' -> out.append('\n');
        case 'r' -> out.append('\r');
        case 't' -> out.append('\t');
        case 'u' -> {
          out.append((char) Integer.parseInt(s.substring(pos[0], pos[0] + 4), 16));
          pos[0] += 4;
        }
        default -> out.append(next);
      }
    }
    return out.toString();
  }
}
