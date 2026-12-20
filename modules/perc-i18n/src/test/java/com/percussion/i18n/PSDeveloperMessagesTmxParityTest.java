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
 * <p>Batch A (#8680) owns the alphabetical slice {@code $.data.items} through {@code Could not
 * lock configuration.}; batch B (#8681) owns the next slice {@code Could not lock content type.}
 * through {@code Locale}; batch C (#8682) owns the next slice {@code Locale auto-translations
 * cleared.} through {@code Search title, id, or text}. This test asserts 100% parity for every
 * referenced key inside the combined enforced range ({@code $.data.items} through {@code Search
 * title, id, or text}) and reports the remaining missing key count still owned by batch D
 * (#8683). It is an English-catalog parity guard only: non-en locales back-fill later via
 * {@code i18n_translate.py}, so no non-en (or {@code lou}) segment is required here.
 */
public class PSDeveloperMessagesTmxParityTest {

  private static final String PREFIX = "perc.ui.developer@";
  private static final String BATCH_A_START = PREFIX + "$.data.items";
  private static final String BATCH_C_END = PREFIX + "Search title, id, or text";

  private static final Pattern DOUBLE_QUOTED_LITERAL =
      Pattern.compile("\"(?:[^\"\\\\\\r\\n]|\\\\.)*\"");
  private static final Pattern SINGLE_QUOTED_LITERAL =
      Pattern.compile("'(?:[^'\\\\\\r\\n]|\\\\.)*'");
  private static final Pattern BACKTICK_LITERAL = Pattern.compile("`(?:[^`\\\\]|\\\\.)*`");

  @Test
  public void developerKeysInBatchAThroughCRange_areCatalogedInDeveloperUiTmx() throws Exception {
    Path tsRoot = resolveWebUiTsRoot();
    assertNotNull(tsRoot, "WebUI/src/main/ts directory not found");

    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");

    Set<String> tsKeys = extractDeveloperKeys(tsRoot);
    assertFalse(tsKeys.isEmpty(), "Expected perc.ui.developer@ keys under WebUI/src/main/ts");

    List<String> enforcedKeys =
        tsKeys.stream()
            .filter(k -> k.compareTo(BATCH_A_START) >= 0 && k.compareTo(BATCH_C_END) <= 0)
            .sorted()
            .toList();
    assertFalse(
        enforcedKeys.isEmpty(), "Expected perc.ui.developer@ keys in the batch A-C range");

    Document doc = parse(developerTmx);
    Map<String, List<String>> enSegsByTuid = loadDeveloperEnSegments(doc);
    List<String> missing = new ArrayList<>();
    List<String> mismatched = new ArrayList<>();
    for (String tuid : enforcedKeys) {
      collectParityMismatch(tuid, enSegsByTuid.get(tuid), missing, mismatched);
    }
    List<String> remaining = missingKeysAfterEnforcedRange(tsKeys, enSegsByTuid);
    System.out.printf(
        "PSDeveloperMessagesTmxParityTest: batch A-C range has %d keys; remaining missing keys for"
            + " batch D: %d%n",
        enforcedKeys.size(), remaining.size());

    assertTrue(
        missing.isEmpty(),
        "DeveloperUi.tmx missing batch A-C perc.ui.developer@ keys: " + missing);
    assertTrue(
        mismatched.isEmpty(),
        "DeveloperUi.tmx en-us segments differ from WebUI/src/main/ts literals: " + mismatched);
  }

  /**
   * Batch A-C entries are cataloged at most once; duplicate {@code tuid}s resolve last-wins at
   * runtime and are order-fragile (see {@code PSTmxCatalogIntegrityTest}).
   */
  @Test
  public void batchAThroughCCatalogEntries_haveNoDuplicateTuids() throws Exception {
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");

    Map<String, Integer> counts = new LinkedHashMap<>();
    NodeList tus = parse(developerTmx).getElementsByTagName("tu");
    for (int i = 0; i < tus.getLength(); i++) {
      String tuid = ((Element) tus.item(i)).getAttribute("tuid");
      if (tuid.startsWith(PREFIX)
          && tuid.compareTo(BATCH_A_START) >= 0
          && tuid.compareTo(BATCH_C_END) <= 0) {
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
    assertFalse(
        counts.isEmpty(), "Expected batch A-C perc.ui.developer@ entries in DeveloperUi.tmx");
    assertTrue(duplicates.isEmpty(), "DeveloperUi.tmx has duplicate batch A-C tuids: " + duplicates);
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

  private static List<String> missingKeysAfterEnforcedRange(
      Set<String> tsKeys, Map<String, List<String>> enSegsByTuid) {
    return tsKeys.stream()
        .filter(k -> k.compareTo(BATCH_C_END) > 0)
        .filter(
            k -> {
              List<String> segs = enSegsByTuid.get(k);
              return segs == null || segs.isEmpty();
            })
        .sorted()
        .toList();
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
