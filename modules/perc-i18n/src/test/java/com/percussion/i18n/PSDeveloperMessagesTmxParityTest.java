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
 * XML-aware parity scanner between Developer TypeScript message keys ({@code
 * perc.ui.developer@*}) referenced under {@code WebUI/src/main/ts/} and their English
 * catalog entries in {@code DeveloperUi.tmx} (issue #8680, parent #1690), modeled after
 * {@code PSAssemblyMessagesTmxParityTest}.
 *
 * <p>Batch A (#8680) added the alphabetical slice {@code $.data.items} through {@code Could not
 * lock configuration.}; batch B (#8681) added {@code Could not lock content type.} through {@code
 * Locale}; batch C (#8682) added {@code Locale auto-translations cleared.} through {@code Search
 * title, id, or text}; batch D (#8683) adds the remaining keys ({@code Section} through the end of
 * the namespace) and locks 100% parity. This test asserts every referenced {@code
 * perc.ui.developer@*} key has an exact {@code en-us} entry in {@code DeveloperUi.tmx}. It is an
 * English-catalog parity guard only: non-en locales back-fill later via {@code
 * i18n_translate.py}, so no non-en (or {@code lou}) segment is required here.
 */
public class PSDeveloperMessagesTmxParityTest {

  private static final String PREFIX = "perc.ui.developer@";

  /**
   * Dead {@code *_GAP_*} / {@code PLACEHOLDER_*} message keys pruned from {@code
   * WebUI/src/main/ts/developer/messages.ts} by #8685 (parent #1690). Their orphaned catalog
   * entries were removed from {@code DeveloperUi.tmx} by #8746 and must not be re-added.
   */
  private static final List<String> RETIRED_GAP_TUIDS =
      List.of(
          PREFIX + "Rule and parameter editing not supported via this chrome",
          PREFIX + "Allowed-community editing is not in this chrome.",
          PREFIX + "Default sort column and direction can be set on user formats.",
          PREFIX + "Allowed-community editing not supported via this API",
          PREFIX + "Cascading child menu composition not supported via this API",
          PREFIX + "Usage / command / visibility tab completeness is a later slice.",
          PREFIX + "Visibility context editing not supported via this API",
          PREFIX + "View field criterion editing not supported via this API",
          PREFIX + "Extension method map editing not supported via this chrome",
          PREFIX + "Workflow update / delete is not supported from this Developer surface",
          PREFIX + "Configuration create / update / save not supported via this API",
          PREFIX + "Locking and concurrent edit are not exposed on this Developer surface",
          PREFIX + "Control XSL source editing not supported via this API",
          PREFIX + "Not implemented yet",
          PREFIX
              + "This section is planned for Developer P0. See"
              + " docs/ai-generated/tasks/developer-module-p0 and docs/developer-module.");

  private static final Pattern DOUBLE_QUOTED_LITERAL =
      Pattern.compile("\"(?:[^\"\\\\\\r\\n]|\\\\.)*\"");
  private static final Pattern SINGLE_QUOTED_LITERAL =
      Pattern.compile("'(?:[^'\\\\\\r\\n]|\\\\.)*'");
  private static final Pattern BACKTICK_LITERAL = Pattern.compile("`(?:[^`\\\\]|\\\\.)*`");

  @Test
  public void allDeveloperKeys_areCatalogedInDeveloperUiTmx() throws Exception {
    Path tsRoot = resolveWebUiTsRoot();
    assertNotNull(tsRoot, "WebUI/src/main/ts directory not found");

    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");

    Set<String> tsKeys = extractDeveloperKeys(tsRoot);
    assertFalse(tsKeys.isEmpty(), "Expected perc.ui.developer@ keys under WebUI/src/main/ts");

    List<String> allKeys = tsKeys.stream().sorted().toList();

    Document doc = parse(developerTmx);
    Map<String, List<String>> enSegsByTuid = loadDeveloperEnSegments(doc);
    List<String> missing = new ArrayList<>();
    List<String> mismatched = new ArrayList<>();
    for (String tuid : allKeys) {
      collectParityMismatch(tuid, enSegsByTuid.get(tuid), missing, mismatched);
    }
    System.out.printf(
        "PSDeveloperMessagesTmxParityTest: all %d referenced perc.ui.developer@ keys have en-us"
            + " parity%n",
        allKeys.size());

    assertTrue(
        missing.isEmpty(), "DeveloperUi.tmx missing perc.ui.developer@ keys: " + missing);
    assertTrue(
        mismatched.isEmpty(),
        "DeveloperUi.tmx en-us segments differ from WebUI/src/main/ts literals: " + mismatched);
  }

  /**
   * Every cataloged {@code perc.ui.developer@*} entry appears at most once; duplicate {@code
   * tuid}s resolve last-wins at runtime and are order-fragile (see {@code
   * PSTmxCatalogIntegrityTest}).
   */
  @Test
  public void catalogEntries_haveNoDuplicateTuids() throws Exception {
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");

    Map<String, Integer> counts = new LinkedHashMap<>();
    NodeList tus = parse(developerTmx).getElementsByTagName("tu");
    for (int i = 0; i < tus.getLength(); i++) {
      String tuid = ((Element) tus.item(i)).getAttribute("tuid");
      if (tuid.startsWith(PREFIX)) {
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
    assertFalse(counts.isEmpty(), "Expected perc.ui.developer@ entries in DeveloperUi.tmx");
    assertTrue(duplicates.isEmpty(), "DeveloperUi.tmx has duplicate developer tuids: " + duplicates);
  }

  /**
   * #8746: the 15 orphaned {@code *_GAP_*} / {@code PLACEHOLDER_*} catalog entries whose
   * message keys #8685 pruned from {@code messages.ts} are gone from {@code DeveloperUi.tmx}.
   */
  @Test
  public void retiredGapKeys_areAbsentFromDeveloperUiTmx() throws Exception {
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");

    Map<String, List<String>> enSegsByTuid = loadDeveloperEnSegments(parse(developerTmx));
    List<String> present =
        RETIRED_GAP_TUIDS.stream().filter(enSegsByTuid::containsKey).sorted().toList();
    assertTrue(
        present.isEmpty(),
        "DeveloperUi.tmx still carries retired #8685 gap/placeholder keys: " + present);
  }

  private static Map<String, List<String>> loadDeveloperEnSegments(Document doc) {
    Map<String, List<String>> enSegsByTuid = new LinkedHashMap<>();
    NodeList tus = doc.getElementsByTagName("tu");
    for (int i = 0; i < tus.getLength(); i++) {
      Element tu = (Element) tus.item(i);
      String tuid = tu.getAttribute("tuid");
      if (!tuid.startsWith(PREFIX)) {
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

  private static void collectParityMismatch(
      String tuid, List<String> enSegs, List<String> missing, List<String> mismatched) {
    if (enSegs == null || enSegs.isEmpty()) {
      missing.add(tuid);
      return;
    }
    String expectedEn = tuid.substring(PREFIX.length());
    if (enSegs.size() != 1 || !expectedEn.equals(enSegs.get(0))) {
      mismatched.add(tuid + " -> " + enSegs);
    }
  }

  private static Set<String> extractDeveloperKeys(Path tsRoot) throws IOException {
    Set<String> keys = new LinkedHashSet<>();
    try (Stream<Path> paths = Files.walk(tsRoot)) {
      for (Path file : paths.filter(Files::isRegularFile).sorted().toList()) {
        String name = file.getFileName().toString();
        if (!name.endsWith(".ts") && !name.endsWith(".tsx")) {
          continue;
        }
        String source = Files.readString(file, StandardCharsets.UTF_8);
        if (!source.contains(PREFIX)) {
          continue;
        }
        collectKeys(source, DOUBLE_QUOTED_LITERAL, keys);
        collectKeys(source, SINGLE_QUOTED_LITERAL, keys);
        collectTemplateKeys(source, keys);
      }
    }
    return keys;
  }

  private static void collectKeys(String source, Pattern literalPattern, Set<String> keys) {
    Matcher matcher = literalPattern.matcher(source);
    while (matcher.find()) {
      String literal = matcher.group();
      if (!literal.contains(PREFIX)) {
        continue;
      }
      String decoded = unescapeJsString(literal.substring(1, literal.length() - 1));
      if (decoded.startsWith(PREFIX)) {
        keys.add(decoded);
      }
    }
  }

  private static void collectTemplateKeys(String source, Set<String> keys) {
    Matcher matcher = BACKTICK_LITERAL.matcher(source);
    while (matcher.find()) {
      String literal = matcher.group();
      if (!literal.contains(PREFIX) || literal.contains("${")) {
        continue;
      }
      String decoded = unescapeJsString(literal.substring(1, literal.length() - 1));
      if (decoded.startsWith(PREFIX)) {
        keys.add(decoded);
      }
    }
  }

  /**
   * Decode the JavaScript string escapes used inside {@code perc.ui.developer@} literals. Keys
   * such as {@code Conditional: ... sys_title <> ""} are written with {@code \"} in TypeScript,
   * while the XML {@code tuid} value is decoded by the DOM parser, so both sides must be compared
   * after unescaping.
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
    Path tmx = resolveDeveloperUiTmx();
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

  /**
   * Resolve {@code DeveloperUi.tmx} portably: prefer the test classpath resource (Maven surefire),
   * then fall back to common source-tree locations relative to the process working directory.
   */
  private static Path resolveDeveloperUiTmx() throws URISyntaxException {
    URL url = PSDeveloperMessagesTmxParityTest.class.getResource("/i18n/DeveloperUi.tmx");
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
}
