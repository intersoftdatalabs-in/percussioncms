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
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.xml.parsers.DocumentBuilderFactory;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;
import org.xml.sax.InputSource;

/**
 * Product-wide Hindi terminology pin for the unapprove family (issue #9766, residual of
 * PR #9671 / issue #8487, parent #4530).
 *
 * <p>Decision: "Unapprove" in Hindi is approval revocation, rendered with the single
 * stem {@code अनुमोदन रद्द} product-wide ({@code perc.ui.editor@},
 * {@code perc.ui.explorer@}, {@code perc.ui.publish.modern@}). The shipped lexeme
 * {@code अस्वीकृत} ("disapproved") conflates unapprove with reject (hi Reject =
 * {@code अस्वीकार करना}), so every unapprove-family hi cell that used it — four
 * editor cells that instead used the {@code हटाया} removal phrasing included, for a
 * single rendering — now uses {@code अनुमोदन रद्द}. Reject/deprecated cells outside
 * the unapprove family are untouched and pinned as guards.
 *
 * <p>The shared translate cache ({@code scripts/cache/i18n_translate.json}) is keyed by
 * {@code sha256(target + NUL + en-us source)} only, so the cache entries must ship in
 * lockstep with the TMX or a re-translate would resurrect the old lexeme (the
 * translate-shell engine still renders "Unapprove" as {@code अस्वीकृत करें}).
 */
public class PSCmsUiHiUnapproveTerminologyTmxTest {

  private static final Pattern PLACEHOLDER = Pattern.compile("\\{[^}]+\\}");
  private static final String DISAPPROVED = "अस्वीकृत";
  private static final String REVOCATION_STEM = "अनुमोदन रद्द";

  /** Pinned #9766 cells: full tuid -> expected hi segment. */
  private static final Map<String, String> PINNED_HI = new LinkedHashMap<>();

  static {
    PINNED_HI.put(
        "perc.ui.editor@Unapprove from incremental", "वृद्धिशील से अनुमोदन रद्द करें");
    PINNED_HI.put("perc.ui.editor@Unapproving…", "अनुमोदन रद्द किया जा रहा है…");
    PINNED_HI.put(
        "perc.ui.editor@Unapprove from the incremental queue",
        "वृद्धिशील कतार से अनुमोदन रद्द करें");
    PINNED_HI.put("perc.ui.editor@Unapprove", "अनुमोदन रद्द करें");
    PINNED_HI.put(
        "perc.ui.editor@Unapproved from the incremental queue",
        "वृद्धिशील कतार से अनुमोदन रद्द किया गया");
    PINNED_HI.put(
        "perc.ui.editor@Could not unapprove this item on the incremental queue.",
        "वृद्धिशील कतार पर इस आइटम का अनुमोदन रद्द नहीं किया जा सका.");
    PINNED_HI.put(
        "perc.ui.editor@You are not allowed to unapprove this item on the incremental queue.",
        "आपको वृद्धिशील कतार पर इस आइटम का अनुमोदन रद्द करने की अनुमति नहीं है।");
    PINNED_HI.put(
        "perc.ui.editor@This item could not be unapproved on the incremental queue.",
        "इस आइटम का वृद्धिशील कतार में अनुमोदन रद्द नहीं किया जा सका.");
    PINNED_HI.put(
        "perc.ui.editor@Unapprove was blocked. The item stays approved.",
        "अनुमोदन रद्द करना अवरुद्ध कर दिया गया था. आइटम स्वीकृत रहता है.");
    PINNED_HI.put(
        "perc.ui.editor@Only a page or asset can be unapproved on the incremental queue.",
        "वृद्धिशील कतार पर केवल एक पृष्ठ या परिसंपत्ति का अनुमोदन रद्द किया जा सकता है।");
    PINNED_HI.put(
        "perc.ui.publish.modern@This queued item could not be unapproved",
        "इस कतारबद्ध आइटम का अनुमोदन रद्द नहीं किया जा सका");
    PINNED_HI.put("perc.ui.publish.modern@Unapprove", "अनुमोदन रद्द करें");
    PINNED_HI.put(
        "perc.ui.explorer@Unapprove this page or asset on the incremental publish queue?",
        "वृद्धिशील प्रकाशन कतार पर इस पृष्ठ या संपत्ति का अनुमोदन रद्द करें?");
    PINNED_HI.put(
        "perc.ui.explorer@Unapproved on the incremental queue",
        "वृद्धिशील कतार पर अनुमोदन रद्द किया गया");
    PINNED_HI.put(
        "perc.ui.explorer@Select a page or asset before unapproving it on the incremental queue",
        "वृद्धिशील कतार पर किसी पृष्ठ या परिसंपत्ति का अनुमोदन रद्द करने से पहले उसका चयन करें");
    PINNED_HI.put(
        "perc.ui.explorer@Folders are not unapproved on the incremental queue",
        "वृद्धिशील कतार पर फ़ोल्डरों का अनुमोदन रद्द नहीं किया जाता है");
    PINNED_HI.put(
        "perc.ui.explorer@Only a page or asset on the incremental queue can be unapproved",
        "वृद्धिशील कतार पर केवल एक पृष्ठ या परिसंपत्ति का अनुमोदन रद्द किया जा सकता है");
    PINNED_HI.put(
        "perc.ui.explorer@Could not unapprove this item on the incremental queue (HTTP 400)",
        "वृद्धिशील कतार (HTTP 400) पर इस आइटम का अनुमोदन रद्द नहीं किया जा सका");
    PINNED_HI.put(
        "perc.ui.explorer@You are not allowed to unapprove this item (HTTP 403)",
        "आपको इस आइटम का अनुमोदन रद्द करने की अनुमति नहीं है (HTTP 403)");
    PINNED_HI.put(
        "perc.ui.explorer@This item could not be unapproved on the incremental queue (HTTP 409)",
        "वृद्धिशील कतार (HTTP 409) पर इस आइटम का अनुमोदन रद्द नहीं किया जा सका");
    PINNED_HI.put(
        "perc.ui.explorer@Unapprove {count} selected items on the incremental publish queue?"
            + " Folders in the selection are not unapproved.",
        "वृद्धिशील प्रकाशन कतार पर चयनित {count} आइटमों का अनुमोदन रद्द करें?"
            + " चयन में फ़ोल्डरों का अनुमोदन रद्द नहीं किया जाता है.");
    PINNED_HI.put(
        "perc.ui.explorer@Folders are not unapproved: {names}",
        "फ़ोल्डरों का अनुमोदन रद्द नहीं किया जाता: {names}");
    PINNED_HI.put(
        "perc.ui.explorer@Not every selected item was unapproved. {detail}",
        "प्रत्येक चयनित आइटम का अनुमोदन रद्द नहीं किया गया था. {detail}");
    PINNED_HI.put(
        "perc.ui.explorer@Nothing in the selection can be unapproved. Folders are not unapproved.",
        "चयन में किसी का भी अनुमोदन रद्द नहीं किया जा सकता."
            + " फ़ोल्डरों का अनुमोदन रद्द नहीं किया जाता है.");
  }

  @Test
  public void hiUnapproveTerminology_pinsRevocationCellsCacheAndInvariant() throws Exception {
    Path cmsUi = resolveTmx("CmsUi.tmx");
    assertNotNull(cmsUi, "CmsUi.tmx not found");
    Map<String, Map<String, String>> segments = loadSegmentsByTuid(parse(cmsUi));

    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    Map<String, String> cache = parseFlatJsonStringMap(cacheFile);

    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, String> entry : PINNED_HI.entrySet()) {
      String tuid = entry.getKey();
      String expected = entry.getValue();
      String en = tuid.substring(tuid.indexOf('@') + 1);
      Map<String, String> langs = segments.get(tuid);
      if (langs == null) {
        offenders.add(tuid + " missing from CmsUi.tmx");
        continue;
      }
      if (!en.equals(langs.get("en-us"))) {
        offenders.add(tuid + " en-us source expected=" + en + " actual=" + langs.get("en-us"));
      }
      String actual = langs.get("hi");
      if (!expected.equals(actual)) {
        offenders.add(tuid + " [hi] expected=" + expected + " actual=" + actual);
      }
      String cached = cache.get(translateCacheKey(en, "hi"));
      if (!expected.equals(cached)) {
        offenders.add(tuid + " [hi] cache expected=" + expected + " actual=" + cached);
      }
      if (!placeholders(en).equals(placeholders(actual))) {
        offenders.add(
            tuid
                + " [hi] placeholder drift expected="
                + placeholders(en)
                + " actual="
                + placeholders(actual));
      }
      if (actual != null && actual.contains(DISAPPROVED)) {
        offenders.add(tuid + " [hi] still uses the disapproved lexeme: " + actual);
      }
    }

    // Invariant: no unapprove-family hi cell anywhere in CmsUi.tmx may fall back to
    // the disapproved lexeme, and every one must carry the revocation stem.
    for (Map.Entry<String, Map<String, String>> entry : segments.entrySet()) {
      String tuid = entry.getKey();
      if (!tuid.toLowerCase(java.util.Locale.ROOT).contains("unapprov")) {
        continue;
      }
      String hi = entry.getValue().get("hi");
      if (hi == null) {
        offenders.add(tuid + " [hi] unapprove-family cell missing hi segment");
      } else if (hi.contains(DISAPPROVED)) {
        offenders.add(tuid + " [hi] unapprove-family cell uses disapproved lexeme: " + hi);
      } else if (!hi.contains(REVOCATION_STEM)) {
        offenders.add(tuid + " [hi] unapprove-family cell lacks revocation stem: " + hi);
      }
    }

    // Guards: reject sense outside the unapprove family keeps its lexeme.
    Map<String, String> rejected = segments.get("perc.ui.editor@Item rejected.");
    if (rejected == null || !"आइटम अस्वीकृत.".equals(rejected.get("hi"))) {
      offenders.add(
          "perc.ui.editor@Item rejected. guard expected=आइटम अस्वीकृत. actual="
              + (rejected == null ? null : rejected.get("hi")));
    }

    assertTrue(
        offenders.isEmpty(),
        "CmsUi.tmx #9766 hi unapprove terminology pins failed"
            + " (single अनुमोदन रद्द revocation rendering): "
            + offenders);
    assertEquals(24, PINNED_HI.size(), "#9766 pin count must cover the whole unapprove family");
  }

  private static String placeholders(String text) {
    if (text == null) {
      return "";
    }
    List<String> found = new ArrayList<>();
    Matcher m = PLACEHOLDER.matcher(text);
    while (m.find()) {
      found.add(m.group());
    }
    return found.toString();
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
    URL url = PSCmsUiHiUnapproveTerminologyTmxTest.class.getResource("/i18n/" + fileName);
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
        break;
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
