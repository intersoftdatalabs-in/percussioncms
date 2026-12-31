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
import java.util.Set;
import java.util.regex.Pattern;
import javax.xml.parsers.DocumentBuilderFactory;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;
import org.xml.sax.InputSource;

/**
 * Hebrew attribute-sense parity pin for the remaining {@code CmsUi.tmx} segments that shipped the
 * real-estate/asset stem {@code נכס} for English attribute {@code propert*} sources (issue #9185,
 * residual of #9053 / #8943, parent #4530).
 *
 * <p>#9053 aligned every {@code DeveloperUi.tmx} Hebrew {@code propert*} cell and the three {@code
 * CmsUi.tmx} shared-cache companions ({@code Properties}, {@code Add property}). This pin covers
 * the three residual {@code CmsUi.tmx} segments:
 *
 * <ul>
 *   <li>{@code perc.ui.design.modern@Remove property {0}} — attribute sense {@code הסר את המאפיין
 *       {0}}, matching the {@code Property name}/{@code Add property} stem.
 *   <li>{@code perc.ui.design.modern@Editable property bindings} — construct form {@code כריכות
 *       מאפיינים} attested by the sibling {@code perc.ui.design.modern@No property bindings
 *       configured.} ({@code לא הוגדרו כריכות מאפיינים.}).
 *   <li>{@code perc.ui.template.layout@Region Properties} — attribute sense {@code מאפייני אזור}.
 * </ul>
 *
 * <p>The shared translate cache ({@code scripts/cache/i18n_translate.json}) is keyed by {@code
 * sha256(target + NUL + en-us source)} only, so the cache entries must flip in lockstep with the
 * TMX or a re-translate would resurrect the wrong asset sense. Same-source companions in the other
 * canonical TMX files must also agree.
 */
public class PSCmsUiHebrewPropertySenseTmxTest {

  /** The three residual Hebrew cells pinned by #9185. */
  private static final Map<String, Map<String, String>> PINNED_9185 = new LinkedHashMap<>();

  /**
   * English source attested asset-sense TUs in CmsUi.tmx (Google Analytics properties). The final
   * entry (#8487 batch-B backfill) is attested for the opposite reason: its English source
   * contains both words -- {@code asset} renders as the asset stem {@code נכס} (matching every
   * sibling perc.ui.explorer@* Hebrew segment) while {@code properties} renders as the attribute
   * sense {@code מאפיינים}; the stem present in that segment therefore never translates
   * {@code propert*}.
   */
  private static final Set<String> ASSET_SENSE_ALLOWLIST =
      Set.of(
          "perc.ui.google.setup.gadget@Select Google Profile",
          "perc.ui.google.setup.gadget@Select Google Analytics Profile",
          "perc.ui.google.setup.gadget@Enter API Key",
          "perc.ui.explorer@Select a page, file, or asset to view or save properties.");

  private static final Pattern PROPERTY_SOURCE = Pattern.compile("propert", Pattern.CASE_INSENSITIVE);

  static {
    Map<String, String> removeProperty = new LinkedHashMap<>();
    removeProperty.put("en-us", "Remove property {0}");
    removeProperty.put("he", "הסר את המאפיין {0}");
    removeProperty.put("wrong-he", "הסר את הנכס {0}");
    PINNED_9185.put("perc.ui.design.modern@Remove property {0}", removeProperty);

    Map<String, String> editableBindings = new LinkedHashMap<>();
    editableBindings.put("en-us", "Editable property bindings");
    editableBindings.put("he", "כריכות מאפיינים הניתנות לעריכה");
    editableBindings.put("wrong-he", "כריכות נכס הניתנות לעריכה");
    PINNED_9185.put("perc.ui.design.modern@Editable property bindings", editableBindings);

    Map<String, String> regionProperties = new LinkedHashMap<>();
    regionProperties.put("en-us", "Region Properties");
    regionProperties.put("he", "מאפייני אזור");
    regionProperties.put("wrong-he", "נכסי אזור");
    PINNED_9185.put("perc.ui.template.layout@Region Properties", regionProperties);
  }

  @Test
  public void cmsUiHebrewPropertySense_pinsAttributeSenseAndCache() throws Exception {
    Path cmsUi = resolveTmx("CmsUi.tmx");
    assertNotNull(cmsUi, "CmsUi.tmx not found");
    Map<String, Map<String, String>> segments = loadSegmentsByTuid(parse(cmsUi));

    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    Map<String, String> cache = parseFlatJsonStringMap(cacheFile);

    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> entry : PINNED_9185.entrySet()) {
      String tuid = entry.getKey();
      Map<String, String> pin = entry.getValue();
      Map<String, String> langs = segments.get(tuid);
      if (langs == null) {
        offenders.add(tuid + " missing from CmsUi.tmx");
        continue;
      }
      assertEquals(pin.get("en-us"), langs.get("en-us"), "CmsUi.tmx en-us source for " + tuid);
      String he = langs.get("he");
      if (!pin.get("he").equals(he)) {
        offenders.add(tuid + " [he] expected=" + pin.get("he") + " actual=" + he);
      }
      String cached = cache.get(translateCacheKey(pin.get("en-us"), "he"));
      if (!pin.get("he").equals(cached)) {
        offenders.add(tuid + " [he] cache expected=" + pin.get("he") + " actual=" + cached);
      }
      if (pin.get("wrong-he").equals(cached) || pin.get("wrong-he").equals(he)) {
        offenders.add(tuid + " [he] still carries the wrong asset-sense segment");
      }
    }
    assertTrue(offenders.isEmpty(), "CmsUi.tmx Hebrew property-sense pins failed (#9185): " + offenders);
  }

  /**
   * The construct form {@code כריכות מאפיינים} is attested by the sibling {@code No property
   * bindings configured.} segment (and its cache entry); keep both aligned with the
   * {@code Editable property bindings} fix.
   */
  @Test
  public void siblingNoPropertyBindings_attestsConstructForm() throws Exception {
    Path cmsUi = resolveTmx("CmsUi.tmx");
    assertNotNull(cmsUi, "CmsUi.tmx not found");
    Map<String, String> langs =
        loadSegmentsByTuid(parse(cmsUi)).get("perc.ui.design.modern@No property bindings configured.");
    assertNotNull(langs, "CmsUi.tmx missing sibling No property bindings configured. TU");
    String expectedHe = "לא הוגדרו כריכות מאפיינים.";
    assertEquals(
        expectedHe, langs.get("he"), "CmsUi.tmx sibling he for No property bindings configured.");

    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    Map<String, String> cache = parseFlatJsonStringMap(cacheFile);
    assertEquals(
        expectedHe,
        cache.get(translateCacheKey("No property bindings configured.", "he")),
        "cache he for sibling No property bindings configured.");
  }

  /**
   * Same-source companions across every canonical TMX file must agree with the pinned attribute
   * sense: the shared cache is keyed by English source only, so a companion that still shipped the
   * asset sense would be resurrected on the next translate run.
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
        String tuid = entry.getKey();
        Map<String, String> langs = entry.getValue();
        String en = langs.get("en-us");
        if (en == null) {
          continue;
        }
        for (Map.Entry<String, Map<String, String>> pinEntry : PINNED_9185.entrySet()) {
          Map<String, String> pin = pinEntry.getValue();
          if (pin.get("en-us").equals(en)) {
            String he = langs.get("he");
            if (he != null && !pin.get("he").equals(he)) {
              offenders.add(fileName + " " + tuid + " [he] expected=" + pin.get("he") + " actual=" + he);
            }
          }
        }
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "Shared-cache companions disagree with attribute-sense Hebrew (#9185): " + offenders);
  }

  /**
   * Completeness guard: no remaining {@code CmsUi.tmx} Hebrew segment for an English {@code
   * propert*} source may carry the asset stem {@code נכס}, except the attested Google Analytics
   * property (asset/domain) keys.
   */
  @Test
  public void cmsUi_noRemainingHebrewAssetSenseForPropertySources() throws Exception {
    Path cmsUi = resolveTmx("CmsUi.tmx");
    assertNotNull(cmsUi, "CmsUi.tmx not found");
    Map<String, Map<String, String>> segments = loadSegmentsByTuid(parse(cmsUi));

    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> entry : segments.entrySet()) {
      String tuid = entry.getKey();
      Map<String, String> langs = entry.getValue();
      String en = langs.get("en-us");
      String he = langs.get("he");
      if (en == null || he == null) {
        continue;
      }
      if (!PROPERTY_SOURCE.matcher(en).find()) {
        continue;
      }
      if (he.contains("נכס") && !ASSET_SENSE_ALLOWLIST.contains(tuid)) {
        offenders.add(tuid + " en=" + en + " he=" + he);
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "CmsUi.tmx still ships asset-sense Hebrew for propert* sources (#9185): " + offenders);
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
    URL url = PSCmsUiHebrewPropertySenseTmxTest.class.getResource("/i18n/" + fileName);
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
