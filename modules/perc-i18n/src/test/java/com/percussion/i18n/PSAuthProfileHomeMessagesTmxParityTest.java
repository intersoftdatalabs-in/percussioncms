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

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.net.URISyntaxException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import javax.xml.parsers.DocumentBuilderFactory;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;
import org.xml.sax.InputSource;

/**
 * Parity guard between Auth / Profile / Home TypeScript message keys ({@code
 * perc.ui.auth.modern@*}, {@code perc.ui.profile.modern@*}, {@code perc.ui.home.modern@*})
 * referenced under {@code WebUI/src/main/ts} and their English catalog entries in {@code
 * CmsUi.tmx} (issue #8676, parent #4530), modeled after {@code
 * PSPublishMessagesTmxParityTest} and {@code PSDesignArchitectureMessagesTmxParityTest}.
 *
 * <p>Asserts every literal auth/profile/home modern key is cataloged in {@code CmsUi.tmx}
 * exactly once with a single non-blank {@code en-us} segment. For keys cataloged by #8676 the
 * segment is the text after {@code @} (the WebUI fallback label); 17 pre-existing home entries
 * ship fuller or reworded copy than their compact key suffix and are pinned verbatim in {@link
 * #PINNED_DIVERGENT_SEGMENTS} so their shipped wording cannot drift silently. This is an
 * English-catalog parity guard only: non-en locales back-fill later via {@code
 * i18n_translate.py}, so no non-en segment is required here.
 *
 * <p>Also covers the single remaining {@code perc.ui.explorer@No actions} key referenced from
 * {@code contentExplorer/ActionToolbar.tsx} (outside {@code messages.ts}, so {@code
 * PSExplorerMessagesTmxParityTest} does not see it).
 */
public class PSAuthProfileHomeMessagesTmxParityTest {

  private static final String AUTH_PREFIX = "perc.ui.auth.modern@";
  private static final String PROFILE_PREFIX = "perc.ui.profile.modern@";
  private static final String HOME_PREFIX = "perc.ui.home.modern@";
  private static final String EXPLORER_NO_ACTIONS_KEY = "perc.ui.explorer@No actions";

  /**
   * Pre-existing home catalog entries whose shipped {@code en-us} segment intentionally differs
   * from the compact key suffix after {@code @}. Pin the shipped segment verbatim: changing
   * either the suffix expectation or the catalog copy must update this map.
   */
  private static final Map<String, String> PINNED_DIVERGENT_SEGMENTS =
      Map.ofEntries(
          Map.entry(HOME_PREFIX + "Asset Type", "Asset type"),
          Map.entry(HOME_PREFIX + "Choose Content Type", "What do you want to add?"),
          Map.entry(HOME_PREFIX + "Create Asset", "Asset"),
          Map.entry(HOME_PREFIX + "Create Blog Post", "Blog post"),
          Map.entry(
              HOME_PREFIX + "Create Hint",
              "Add a page, asset, or blog post using the same steps as before."),
          Map.entry(
              HOME_PREFIX + "Create Not Authorized",
              "You are not authorized to create content in this location."),
          Map.entry(HOME_PREFIX + "Create Page", "Create page"),
          Map.entry(HOME_PREFIX + "Create Validation", "Complete all required fields."),
          Map.entry(
              HOME_PREFIX + "Error",
              "Something went wrong. Try again or re-sign in if your session expired."),
          Map.entry(HOME_PREFIX + "File Name", "File name"),
          Map.entry(
              HOME_PREFIX + "File Name Too Long",
              "File name must be 255 characters or fewer."),
          Map.entry(HOME_PREFIX + "Loading", "Loading…"),
          Map.entry(
              HOME_PREFIX + "No Bookmarks",
              "You have not bookmarked any content. Open content and use the bookmark action"
                  + " to add it here."),
          Map.entry(HOME_PREFIX + "No Recent Items", "No recent items"),
          Map.entry(HOME_PREFIX + "No Search Results", "No search results"),
          Map.entry(HOME_PREFIX + "Select", "Select…"),
          Map.entry(
              HOME_PREFIX + "Unavailable",
              "This page has moved or is no longer available. Use Home or Widget Builder from"
                  + " the main navigation."));

  private static final Pattern DOUBLE_QUOTED_LITERAL =
      Pattern.compile("\"(?:[^\"\\\\\\r\\n]|\\\\.)*\"");
  private static final Pattern SINGLE_QUOTED_LITERAL =
      Pattern.compile("'(?:[^'\\\\\\r\\n]|\\\\.)*'");
  private static final Pattern BACKTICK_LITERAL = Pattern.compile("`(?:[^`\\\\]|\\\\.)*`");

  @Test
  public void allAuthKeys_areCatalogedInCmsUiTmx() throws Exception {
    assertNamespaceParity(AUTH_PREFIX);
  }

  @Test
  public void allProfileKeys_areCatalogedInCmsUiTmx() throws Exception {
    assertNamespaceParity(PROFILE_PREFIX);
  }

  @Test
  public void allHomeKeys_areCatalogedInCmsUiTmx() throws Exception {
    assertNamespaceParity(HOME_PREFIX);
  }

  @Test
  public void explorerNoActionsKey_isCatalogedInCmsUiTmx() throws Exception {
    Path actionToolbar = resolveActionToolbarTsx();
    assertNotNull(actionToolbar, "WebUI/src/main/ts/contentExplorer/ActionToolbar.tsx not found");
    String source = Files.readString(actionToolbar, StandardCharsets.UTF_8);
    assertTrue(
        source.contains(EXPLORER_NO_ACTIONS_KEY),
        "Expected " + EXPLORER_NO_ACTIONS_KEY + " referenced in ActionToolbar.tsx");

    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");
    List<String> enSegs = loadEnSegments(parse(cmsUi), EXPLORER_NO_ACTIONS_KEY).getOrDefault(
        EXPLORER_NO_ACTIONS_KEY, List.of());
    assertTrue(
        enSegs.size() == 1 && "No actions".equals(enSegs.get(0)),
        "CmsUi.tmx must catalog " + EXPLORER_NO_ACTIONS_KEY + " once with en-us segment"
            + " 'No actions': " + enSegs);
  }

  /**
   * Auth/profile/home (and the explorer {@code No actions}) entries are cataloged at most once;
   * duplicate {@code tuid}s resolve last-wins at runtime and are order-fragile (see {@code
   * PSTmxCatalogIntegrityTest}).
   */
  @Test
  public void authProfileHomeCatalogEntries_haveNoDuplicateTuids() throws Exception {
    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");

    Map<String, Integer> counts = new LinkedHashMap<>();
    NodeList tus = parse(cmsUi).getElementsByTagName("tu");
    for (int i = 0; i < tus.getLength(); i++) {
      String tuid = ((Element) tus.item(i)).getAttribute("tuid");
      if (isAuthProfileHomeOrExplorerNoActionsKey(tuid)) {
        counts.merge(tuid, 1, Integer::sum);
      }
    }
    List<String> duplicates = new ArrayList<>();
    counts.forEach(
        (tuid, count) -> {
          if (count > 1) {
            duplicates.add(tuid + " x" + count);
          }
        });
    assertFalse(counts.isEmpty(), "Expected auth/profile/home entries in CmsUi.tmx");
    assertTrue(
        duplicates.isEmpty(),
        "CmsUi.tmx has duplicate auth/profile/home tuids: " + duplicates);
  }

  private static void assertNamespaceParity(String prefix) throws Exception {
    Path tsRoot = resolveWebUiTsRoot();
    assertNotNull(tsRoot, "WebUI/src/main/ts directory not found");

    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");

    Set<String> tsKeys = extractKeys(tsRoot, prefix);
    assertFalse(tsKeys.isEmpty(), "Expected " + prefix + "* keys under WebUI/src/main/ts");

    Map<String, List<String>> enSegsByTuid = loadEnSegments(parse(cmsUi), prefix);
    List<String> missing = new ArrayList<>();
    List<String> mismatched = new ArrayList<>();
    for (String tuid : tsKeys) {
      collectKeyMismatch(tuid, enSegsByTuid.get(tuid), missing, mismatched);
    }
    System.out.printf(
        "PSAuthProfileHomeMessagesTmxParityTest: %d referenced %s* keys; missing=%d,"
            + " mismatched=%d%n",
        tsKeys.size(), prefix, missing.size(), mismatched.size());
    assertTrue(missing.isEmpty(), "CmsUi.tmx missing " + prefix + "* keys: " + missing);
    assertTrue(
        mismatched.isEmpty(),
        "CmsUi.tmx en-us segments differ from WebUI key suffixes: " + mismatched);
  }

  private static Map<String, List<String>> loadEnSegments(Document doc, String prefixOrKey) {
    Map<String, List<String>> enSegsByTuid = new LinkedHashMap<>();
    NodeList tus = doc.getElementsByTagName("tu");
    for (int i = 0; i < tus.getLength(); i++) {
      Element tu = (Element) tus.item(i);
      String tuid = tu.getAttribute("tuid");
      if (!tuid.startsWith(prefixOrKey)) {
        continue;
      }
      List<String> enSegs = enSegsByTuid.computeIfAbsent(tuid, k -> new ArrayList<>());
      collectEnglishSegments(tu, enSegs);
    }
    return enSegsByTuid;
  }

  private static void collectEnglishSegments(Element tu, List<String> enSegs) {
    NodeList tuvs = tu.getElementsByTagName("tuv");
    for (int j = 0; j < tuvs.getLength(); j++) {
      Element tuv = (Element) tuvs.item(j);
      String lang = tuv.getAttribute("xml:lang");
      if (lang == null || lang.isBlank()) {
        lang = tuv.getAttribute("lang");
      }
      if (!"en-us".equalsIgnoreCase(lang)) {
        continue;
      }
      NodeList segs = tuv.getElementsByTagName("seg");
      if (segs.getLength() > 0) {
        enSegs.add(segs.item(0).getTextContent());
      }
    }
  }

  private static void collectKeyMismatch(
      String tuid, List<String> enSegs, List<String> missing, List<String> mismatched) {
    if (enSegs == null || enSegs.isEmpty() || enSegs.stream().anyMatch(String::isBlank)) {
      missing.add(tuid);
      return;
    }
    String expectedEn = PINNED_DIVERGENT_SEGMENTS.get(tuid);
    if (expectedEn == null) {
      expectedEn = tuid.substring(tuid.indexOf('@') + 1);
    }
    if (enSegs.size() != 1 || !expectedEn.equals(enSegs.get(0))) {
      mismatched.add(tuid + " -> " + enSegs);
    }
  }

  private static boolean isAuthProfileHomeOrExplorerNoActionsKey(String key) {
    return key != null
        && ((key.startsWith(AUTH_PREFIX) && key.length() > AUTH_PREFIX.length())
            || (key.startsWith(PROFILE_PREFIX) && key.length() > PROFILE_PREFIX.length())
            || (key.startsWith(HOME_PREFIX) && key.length() > HOME_PREFIX.length())
            || EXPLORER_NO_ACTIONS_KEY.equals(key));
  }

  private static Set<String> extractKeys(Path tsRoot, String prefix) throws IOException {
    Set<String> keys = new LinkedHashSet<>();
    try (Stream<Path> paths = Files.walk(tsRoot)) {
      for (Path file : paths.filter(Files::isRegularFile).sorted().toList()) {
        String name = file.getFileName().toString();
        if (!name.endsWith(".ts") && !name.endsWith(".tsx")) {
          continue;
        }
        String source = Files.readString(file, StandardCharsets.UTF_8);
        if (!source.contains(prefix)) {
          continue;
        }
        collectKeys(source, DOUBLE_QUOTED_LITERAL, prefix, keys);
        collectKeys(source, SINGLE_QUOTED_LITERAL, prefix, keys);
        collectTemplateKeys(source, prefix, keys);
      }
    }
    return keys;
  }

  private static void collectKeys(
      String source, Pattern literalPattern, String prefix, Set<String> keys) {
    Matcher matcher = literalPattern.matcher(source);
    while (matcher.find()) {
      String literal = matcher.group();
      if (!literal.contains(prefix)) {
        continue;
      }
      String decoded = unescapeJsString(literal.substring(1, literal.length() - 1));
      if (decoded.startsWith(prefix) && decoded.length() > prefix.length()) {
        keys.add(decoded);
      }
    }
  }

  private static void collectTemplateKeys(String source, String prefix, Set<String> keys) {
    Matcher matcher = BACKTICK_LITERAL.matcher(source);
    while (matcher.find()) {
      String literal = matcher.group();
      if (!literal.contains(prefix) || literal.contains("${")) {
        continue;
      }
      String decoded = unescapeJsString(literal.substring(1, literal.length() - 1));
      if (decoded.startsWith(prefix) && decoded.length() > prefix.length()) {
        keys.add(decoded);
      }
    }
  }

  /**
   * Decode the JavaScript string escapes used inside {@code perc.ui.*.modern@*} literals, so
   * both sides are compared after unescaping (the XML parser decodes {@code tuid} values).
   */
  private static String unescapeJsString(String raw) {
    StringBuilder out = new StringBuilder(raw.length());
    for (int i = 0; i < raw.length(); i++) {
      char c = raw.charAt(i);
      if (c != '\\' || i + 1 >= raw.length()) {
        out.append(c);
        continue;
      }
      char next = raw.charAt(++i);
      switch (next) {
        case 'n' -> out.append('\n');
        case 'r' -> out.append('\r');
        case 't' -> out.append('\t');
        case 'b' -> out.append('\b');
        case 'f' -> out.append('\f');
        case 'v' -> out.append('\u000B');
        case '0' -> out.append('\0');
        default -> out.append(next);
      }
    }
    return out.toString();
  }

  private static Document parse(Path xml) throws Exception {
    DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
    factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
    factory.setFeature("http://xml.org/sax/features/external-general-entities", false);
    factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
    factory.setXIncludeAware(false);
    factory.setExpandEntityReferences(false);
    try (var in = Files.newInputStream(xml)) {
      return factory.newDocumentBuilder().parse(new InputSource(in));
    }
  }

  /**
   * Resolve {@code WebUI/src/main/ts} portably: walk up from the process working directory
   * (Maven surefire runs with the module dir as CWD), then fall back to parents of the resolved
   * TMX path and module-relative candidates. All joins use {@link Path#resolve} so the test runs
   * on Windows, Linux, and macOS.
   */
  private static Path resolveWebUiTsRoot() throws URISyntaxException {
    Path rel = Paths.get("WebUI", "src", "main", "ts");
    Path dir = Paths.get("").toAbsolutePath().normalize();
    for (int i = 0; i < 4 && dir != null; i++) {
      Path candidate = dir.resolve(rel);
      if (Files.isDirectory(candidate)) {
        return candidate;
      }
      dir = dir.getParent();
    }
    Path tmx = resolveCmsUiTmx();
    if (tmx != null) {
      Path root = tmx.toAbsolutePath().normalize();
      for (int i = 0; i < 8 && root != null; i++) {
        Path candidate = root.resolve(rel);
        if (Files.isDirectory(candidate)) {
          return candidate;
        }
        root = root.getParent();
      }
    }
    Path fallback = Paths.get("..", "..", "WebUI", "src", "main", "ts").toAbsolutePath().normalize();
    return Files.isDirectory(fallback) ? fallback : null;
  }

  private static Path resolveActionToolbarTsx() throws URISyntaxException {
    Path tsRoot = resolveWebUiTsRoot();
    if (tsRoot == null) {
      return null;
    }
    Path candidate = tsRoot.resolve(Paths.get("contentExplorer", "ActionToolbar.tsx"));
    return Files.isRegularFile(candidate) ? candidate : null;
  }

  /**
   * Resolve {@code CmsUi.tmx} portably: prefer the test classpath resource (Maven surefire),
   * then fall back to common source-tree locations relative to the process working directory.
   */
  private static Path resolveCmsUiTmx() throws URISyntaxException {
    URL url = PSAuthProfileHomeMessagesTmxParityTest.class.getResource("/i18n/CmsUi.tmx");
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
}
