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
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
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
 * TipTap editor i18n registration for epic #5622 (slice #5732).
 *
 * <p>The React editor host resolves toolbar + dialog strings through {@code window.I18N} (the
 * {@code tmx.jsp?mode=js&prefix=perc.ui.} catalog for the session locale) with an English
 * {@code @}-fallback. Every {@code perc.ui.editor@...} key the TipTap toolbar
 * ({@code TipTapToolbar.tsx}) and Percussion plugin dialogs ({@code TipTapPercussionBar.tsx})
 * render must therefore be registered in {@code CmsUi.tmx}; otherwise non-English sessions silently
 * stay English. This test pins that registration: each key has exactly one {@code <tu>} with an
 * {@code en-us} segment matching the TypeScript fallback text.
 */
public class PSTipTapEditorKeysTmxTest {

  /** Expected {@code perc.ui.editor@...} tuid suffix (English) for every TipTap toolbar/dialog key. */
  private static final List<String> EXPECTED_ENGLISH = List.of(
      "Rich text",
      "Add row",
      "Remove row",
      "Formatting toolbar",
      "Undo",
      "Redo",
      "Bold",
      "Italic",
      "Underline",
      "Strikethrough",
      "Text style",
      "Paragraph",
      "Blockquote",
      "Align left",
      "Align center",
      "Align right",
      "Justify",
      "Bullet list",
      "Numbered list",
      "Outdent list item",
      "Indent list item",
      "Link",
      "Remove link",
      "Link address",
      "Apply link",
      "Close link editor",
      "Leave the address empty to remove the link.",
      "That link address cannot be used.",
      "Inline code",
      "Code block",
      "Insert table",
      "Add column",
      "Remove column",
      "Merge cells",
      "Split cell",
      "Delete table",
      "Table caption",
      "Caption text",
      "Apply caption",
      "Close caption editor",
      "Leave the caption empty to remove it.",
      "Table properties",
      "First row is a header row",
      "First column is a header column",
      "Table summary",
      "Leave the summary empty to remove it.",
      "Apply table properties",
      "Close table properties editor",
      "Percussion content",
      "Insert inline link",
      "Insert inline image",
      "Insert inline template",
      "Insert HTML fragment",
      "Insert global variable",
      "Insert more link",
      "View HTML source",
      "Close",
      "Apply",
      "Link address or CMS path",
      "Link text",
      "Title",
      "Target",
      "Same window",
      "New window",
      "Parent window",
      "Top window",
      "Image address or CMS path",
      "Alternate text",
      "Decorative image",
      "Width",
      "Height",
      "Alignment",
      "No alignment",
      "Left",
      "Right",
      "Top",
      "Middle",
      "Bottom",
      "Template path",
      "Template text",
      "HTML fragment",
      "Global variable",
      "HTML source",
      "Fill in the required fields.");

  /** Toolbar group names for issue #6589: every parity group carries a translated name. */
  private static final List<String> GROUP_ENGLISH =
      List.of(
          "History",
          "Text formatting",
          "Style",
          "Text alignment",
          "Lists",
          "Links",
          "Code",
          "Tables");

  /** Expected {@code perc.ui.editor@...} suffixes for the #5900 content-picker lookup. */
  private static final List<String> PICKER_ENGLISH_5900 =
      List.of(
          "Browse\u2026",
          "Pick CMS content",
          "Folder",
          "List",
          "Search",
          "Search CMS content",
          "Use selected",
          "No content found.",
          "Content lookup failed.",
          "Loading\u2026",
          "Could not read the selected item.");

  @Test
  public void tiptapToolbarAndDialogKeys_areRegisteredWithEnglish() throws Exception {
    assertKeysRegistered(loadEnSegsByTuid(), EXPECTED_ENGLISH);
    assertKeysRegistered(loadEnSegsByTuid(), GROUP_ENGLISH);
    // No exact-size pin: later editor slices may register further perc.ui.editor keys.
  }

  @Test
  public void contentPickerKeys_areRegisteredWithEnglish() throws Exception {
    assertKeysRegistered(loadEnSegsByTuid(), PICKER_ENGLISH_5900);
  }

  /**
   * Slice-4 residual chrome for issue #7694: the link-address placeholder, the CMS path
   * placeholders (site/asset pickers), and the more-link edit-time badge (text + accessible
   * name) resolve through the same {@code perc.ui.editor@...} catalog instead of hardcoded
   * English. The badge text and accessible name carry full ship-matrix TUVs (back-filled
   * by issue #7949 and pinned in the floor/above-floor coverage tests below). The three
   * placeholders stay en-us-only by design: they are locale-invariant identifiers (a URL
   * scheme example and literal CMS path roots), so the English segment renders identically
   * in every session locale and translating them would corrupt the hint.
   */
  private static final List<String> RESIDUAL_CHROME_ENGLISH_7694 =
      List.of("https://…", "/Sites/…", "/Assets/…", "More", "More link marker");

  @Test
  public void residualChromeKeys_areRegisteredWithEnglish() throws Exception {
    assertKeysRegistered(loadEnSegsByTuid(), RESIDUAL_CHROME_ENGLISH_7694);
  }

  /**
   * Styled-span color + bookmark chrome for issue #8397: the Color toolbar group
   * (text/highlight pickers, clear-styling, bookmark dialog) registers its
   * {@code perc.ui.editor@...} keys en-us like the #8396 architecture keys.
   * Issue #8457 back-filled non-English ship-matrix TUVs for all 10 keys, so
   * they are pinned in both the floor and above-floor coverage tests below.
   */
  private static final List<String> COLOR_BOOKMARK_ENGLISH_8397 =
      List.of(
          "Color",
          "Text color",
          "Highlight color",
          "Clear text styling",
          "Bookmark",
          "Bookmark name",
          "Apply bookmark",
          "Close bookmark editor",
          "Leave the name empty to remove the bookmark.",
          "That bookmark name cannot be used.");

  @Test
  public void colorBookmarkKeys_areRegisteredWithEnglish() throws Exception {
    assertKeysRegistered(loadEnSegsByTuid(), COLOR_BOOKMARK_ENGLISH_8397);
  }

  /**
   * Above-floor locale back-fill for issue #5735: every TipTap toolbar/dialog key has a
   * non-blank TUV in each of the 12 above-floor ship locales, so those sessions render
   * translated strings instead of silent English fallback.
   */
  private static final List<String> ABOVE_FLOOR_LOCALES =
      List.of(
          "hi", "bn", "te", "tr", "ar", "he", "it", "ja-jp", "nb", "pl", "sv", "zh-cn");

  @Test
  public void aboveFloorLocales_haveFullTipTapCoverage() throws Exception {
    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");
    Map<String, Set<String>> langsByTuid = loadLangsByTuid(parse(cmsUi));
    List<String> gaps = new ArrayList<>();
    List<String> allToolbarKeys = new ArrayList<>(EXPECTED_ENGLISH);
    allToolbarKeys.addAll(GROUP_ENGLISH);
    allToolbarKeys.addAll(PICKER_ENGLISH_5900);
    // Localizable slice-4 residual chrome (#7949 back-fill). The three placeholders
    // (https://…, /Sites/…, /Assets/…) are locale-invariant identifiers and stay
    // en-us-only by design, so they are excluded from matrix coverage here.
    allToolbarKeys.add("More");
    allToolbarKeys.add("More link marker");
    // Styled-span color/bookmark chrome (#8397, back-filled by #8457).
    allToolbarKeys.addAll(COLOR_BOOKMARK_ENGLISH_8397);
    for (String en : allToolbarKeys) {
      String tuid = "perc.ui.editor@" + en;
      Set<String> langs = langsByTuid.getOrDefault(tuid, Set.of());
      for (String loc : ABOVE_FLOOR_LOCALES) {
        if (!langs.contains(loc)) {
          gaps.add(tuid + " [" + loc + "]");
        }
      }
    }
    assertTrue(
        gaps.isEmpty(), "CmsUi.tmx TipTap keys missing above-floor TUVs: " + gaps);
  }

  /**
   * Floor-locale back-fill for issue #7081 (PR #7075 review): every TipTap toolbar/dialog key
   * has a non-blank TUV in each of the 9 shipped floor locales, so de/fr/zh-tw/es/… sessions
   * do not fall back to English for a single hint while the other 86 keys translate.
   */
  private static final List<String> FLOOR_LOCALES =
      List.of("de", "fr", "zh-tw", "es", "nl", "pt", "ru", "uk", "lou");

  @Test
  public void floorLocales_haveFullTipTapCoverage() throws Exception {
    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");
    Map<String, Set<String>> langsByTuid = loadLangsByTuid(parse(cmsUi));
    List<String> gaps = new ArrayList<>();
    List<String> allToolbarKeys = new ArrayList<>(EXPECTED_ENGLISH);
    allToolbarKeys.addAll(GROUP_ENGLISH);
    allToolbarKeys.addAll(PICKER_ENGLISH_5900);
    // Localizable slice-4 residual chrome (#7949 back-fill). The three placeholders
    // (https://…, /Sites/…, /Assets/…) are locale-invariant identifiers and stay
    // en-us-only by design, so they are excluded from matrix coverage here.
    allToolbarKeys.add("More");
    allToolbarKeys.add("More link marker");
    // Styled-span color/bookmark chrome (#8397, back-filled by #8457).
    allToolbarKeys.addAll(COLOR_BOOKMARK_ENGLISH_8397);
    for (String en : allToolbarKeys) {
      String tuid = "perc.ui.editor@" + en;
      Set<String> langs = langsByTuid.getOrDefault(tuid, Set.of());
      for (String loc : FLOOR_LOCALES) {
        if (!langs.contains(loc)) {
          gaps.add(tuid + " [" + loc + "]");
        }
      }
    }
    assertTrue(gaps.isEmpty(), "CmsUi.tmx TipTap keys missing floor-locale TUVs: " + gaps);
  }

  /**
   * Regression guard for issue #6172: the #6162 back-fill shipped 11 Telugu TipTap segments
   * containing literal ASCII {@code u200c} (a dropped-backslash ZWNJ escape). Nothing at runtime
   * unescapes it, so it renders as visible garbage in the editor. Every
   * {@code perc.ui.editor@} segment in every locale must therefore be free of ASCII
   * {@code uXXXX} escape artifacts; real non-spacing marks must be stored as real Unicode
   * (e.g. U+200C ZWNJ, which Telugu requires between a virama-final stem and a
   * consonant-initial suffix, as in {@code లింక్‌ని}).
   *
   * <p>Scoped to TipTap keys only: the wider catalog endemic artifacts were repaired
   * catalog-wide by issue #6173 (guarded by {@code PSTmxCatalogIntegrityTest}), so this
   * key-scoped guard remains as the TipTap-specific regression pin.
   */
  @Test
  public void tiptapSegments_haveNoAsciiEscapeArtifacts() throws Exception {
    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");
    Document doc = parse(cmsUi);
    Pattern asciiEscape = Pattern.compile("u[0-9a-fA-F]{4}");
    List<String> offenders = new ArrayList<>();
    NodeList tus = doc.getElementsByTagName("tu");
    for (int i = 0; i < tus.getLength(); i++) {
      Element tu = (Element) tus.item(i);
      String tuid = tu.getAttribute("tuid");
      if (!tuid.startsWith("perc.ui.editor@")) {
        continue;
      }
      NodeList tuvs = tu.getElementsByTagName("tuv");
      for (int j = 0; j < tuvs.getLength(); j++) {
        Element tuv = (Element) tuvs.item(j);
        String lang = normalizeLang(readXmlLang(tuv));
        NodeList segs = tuv.getElementsByTagName("seg");
        for (int k = 0; k < segs.getLength(); k++) {
          String seg = segs.item(k).getTextContent();
          if (seg != null && asciiEscape.matcher(seg).find()) {
            offenders.add(tuid + " [" + lang + "]");
          }
        }
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "CmsUi.tmx TipTap segments contain ASCII uXXXX escape artifacts: " + offenders);
  }

  private static Map<String, Set<String>> loadLangsByTuid(Document doc) {
    Map<String, Set<String>> langsByTuid = new LinkedHashMap<>();
    NodeList tus = doc.getElementsByTagName("tu");
    for (int i = 0; i < tus.getLength(); i++) {
      Element tu = (Element) tus.item(i);
      String tuid = tu.getAttribute("tuid");
      if (!tuid.startsWith("perc.ui.editor@")) {
        continue;
      }
      NodeList tuvs = tu.getElementsByTagName("tuv");
      for (int j = 0; j < tuvs.getLength(); j++) {
        Element tuv = (Element) tuvs.item(j);
        String lang = normalizeLang(readXmlLang(tuv));
        NodeList segs = tuv.getElementsByTagName("seg");
        if (!lang.isEmpty()
            && segs.getLength() > 0
            && !segs.item(0).getTextContent().isBlank()) {
          langsByTuid.computeIfAbsent(tuid, k -> new LinkedHashSet<>()).add(lang);
        }
      }
    }
    return langsByTuid;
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
      if (!tuid.startsWith("perc.ui.editor@")) {
        continue;
      }
      collectEnSeg(enSegsByTuid, tuid, tu);
    }
    return enSegsByTuid;
  }

  private static void collectEnSeg(
      Map<String, List<String>> enSegsByTuid, String tuid, Element tu) {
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

  private static void assertKeysRegistered(
      Map<String, List<String>> enSegsByTuid, List<String> expected) {
    Set<String> missing = new LinkedHashSet<>();
    List<String> mismatched = new ArrayList<>();
    List<String> duplicated = new ArrayList<>();
    for (String en : expected) {
      String tuid = "perc.ui.editor@" + en;
      List<String> segs = enSegsByTuid.get(tuid);
      if (segs == null || segs.isEmpty()) {
        missing.add(tuid);
      } else {
        if (segs.size() > 1) {
          duplicated.add(tuid);
        }
        if (!en.equals(segs.get(0))) {
          mismatched.add(tuid + " -> " + segs.get(0));
        }
      }
    }
    assertTrue(missing.isEmpty(), "CmsUi.tmx missing TipTap editor keys: " + missing);
    assertTrue(duplicated.isEmpty(), "CmsUi.tmx has duplicate TipTap editor keys: " + duplicated);
    assertTrue(mismatched.isEmpty(), "CmsUi.tmx en-us seg differs from TS fallback: " + mismatched);
  }

  /**
   * Resolve {@code CmsUi.tmx} portably: prefer the test classpath resource (Maven surefire), then
   * fall back to common source-tree locations relative to the process working directory.
   */
  private static Path resolveCmsUiTmx() throws URISyntaxException {
    URL url = PSTipTapEditorKeysTmxTest.class.getResource("/i18n/CmsUi.tmx");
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
    var is = new InputSource(f.toUri().toASCIIString());
    is.setEncoding("UTF-8");
    return factory.newDocumentBuilder().parse(is);
  }
}
