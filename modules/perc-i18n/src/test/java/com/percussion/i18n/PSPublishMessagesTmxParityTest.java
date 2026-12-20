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
 * Parity guard between Publishing TypeScript message keys ({@code perc.ui.publish.*@*})
 * referenced under {@code WebUI/src/main/ts} (mostly {@code i18n/message.ts}) and their
 * English catalog entries in {@code CmsUi.tmx} (issue #8674, parent #4530), modeled after
 * {@code PSAssemblyMessagesTmxParityTest} and {@code PSDeveloperMessagesTmxParityTest}.
 *
 * <p>Asserts every literal {@code perc.ui.publish.*@*} key is cataloged in {@code CmsUi.tmx}
 * exactly once with a single non-blank {@code en-us} segment. For keys cataloged by #8674 the
 * segment is the text after {@code @} (the WebUI fallback label); 18 pre-existing entries ship
 * fuller copy than their compact key suffix and are pinned verbatim in {@link
 * #PINNED_DIVERGENT_SEGMENTS} so their shipped wording cannot drift silently. This is an
 * English-catalog parity guard only: non-en locales back-fill later via {@code
 * i18n_translate.py}, so no non-en segment is required here.
 */
public class PSPublishMessagesTmxParityTest {

  private static final String PREFIX = "perc.ui.publish.";

  /**
   * Pre-existing #8674-era catalog entries whose shipped {@code en-us} segment intentionally
   * differs from the compact key suffix after {@code @}. Pin the shipped segment verbatim:
   * changing either the suffix expectation or the catalog copy must update this map.
   */
  private static final Map<String, String> PINNED_DIVERGENT_SEGMENTS =
      Map.ofEntries(
          Map.entry(
              PREFIX + "incrementalPreview@No items queued for incremental",
              "There are no items queued for incremental publishing"),
          Map.entry(PREFIX + "modern@Add Server", "Add server"),
          Map.entry(
              PREFIX + "modern@Bad Server Configuration",
              "Publish server configuration is invalid."),
          Map.entry(
              PREFIX + "modern@Confirm Delete Design Object",
              "Delete this design object? This cannot be undone."),
          Map.entry(
              PREFIX + "modern@Confirm Delete Server", "Delete this publish server?"),
          Map.entry(PREFIX + "modern@Delivery Type", "Delivery type"),
          Map.entry(
              PREFIX + "modern@Discard Changes", "Discard unsaved server changes?"),
          Map.entry(PREFIX + "modern@Edit Server", "Edit server"),
          Map.entry(
              PREFIX + "modern@Ignore Unmodified Assets", "Ignore unmodified assets"),
          Map.entry(PREFIX + "modern@No Active Jobs", "No active publishing jobs."),
          Map.entry(
              PREFIX + "modern@No Logs", "No publishing logs match the current filters."),
          Map.entry(
              PREFIX + "modern@No Servers",
              "No publish servers configured. Add a server before publishing."),
          Map.entry(
              PREFIX + "modern@No Sites", "No sites are available for publishing."),
          Map.entry(PREFIX + "modern@Publish Forbidden", "You are not allowed to publish."),
          Map.entry(PREFIX + "modern@Publish Related Items", "Publish related items"),
          Map.entry(
              PREFIX + "modern@Section Coming Soon",
              "This Publishing section is not available yet."),
          Map.entry(PREFIX + "modern@Server Name", "Server name"),
          Map.entry(PREFIX + "modern@Set as Publish Now Server", "Set as Publish Now server"));

  private static final Pattern DOUBLE_QUOTED_LITERAL =
      Pattern.compile("\"(?:[^\"\\\\\\r\\n]|\\\\.)*\"");
  private static final Pattern SINGLE_QUOTED_LITERAL =
      Pattern.compile("'(?:[^'\\\\\\r\\n]|\\\\.)*'");
  private static final Pattern BACKTICK_LITERAL = Pattern.compile("`(?:[^`\\\\]|\\\\.)*`");

  @Test
  public void allPublishKeys_areCatalogedInCmsUiTmx() throws Exception {
    Path tsRoot = resolveWebUiTsRoot();
    assertNotNull(tsRoot, "WebUI/src/main/ts directory not found");

    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");

    Set<String> tsKeys = extractPublishKeys(tsRoot);
    assertFalse(
        tsKeys.isEmpty(), "Expected perc.ui.publish.*@* keys under WebUI/src/main/ts");

    Map<String, List<String>> enSegsByTuid = loadPublishEnSegments(parse(cmsUi));
    List<String> missing = new ArrayList<>();
    List<String> mismatched = new ArrayList<>();
    for (String tuid : tsKeys) {
      collectKeyMismatch(tuid, enSegsByTuid.get(tuid), missing, mismatched);
    }
    System.out.printf(
        "PSPublishMessagesTmxParityTest: %d referenced perc.ui.publish.*@* keys; missing=%d,"
            + " mismatched=%d%n",
        tsKeys.size(), missing.size(), mismatched.size());
    assertTrue(missing.isEmpty(), "CmsUi.tmx missing perc.ui.publish.*@* keys: " + missing);
    assertTrue(
        mismatched.isEmpty(),
        "CmsUi.tmx en-us segments differ from WebUI key suffixes: " + mismatched);
  }

  /**
   * Publish entries are cataloged at most once; duplicate {@code tuid}s resolve last-wins at
   * runtime and are order-fragile (see {@code PSTmxCatalogIntegrityTest}).
   */
  @Test
  public void publishCatalogEntries_haveNoDuplicateTuids() throws Exception {
    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");

    Map<String, Integer> counts = new LinkedHashMap<>();
    NodeList tus = parse(cmsUi).getElementsByTagName("tu");
    for (int i = 0; i < tus.getLength(); i++) {
      String tuid = ((Element) tus.item(i)).getAttribute("tuid");
      if (isPublishMessageKey(tuid)) {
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
        counts.isEmpty(), "Expected perc.ui.publish.*@* entries in CmsUi.tmx");
    assertTrue(
        duplicates.isEmpty(), "CmsUi.tmx has duplicate perc.ui.publish.*@* tuids: " + duplicates);
  }

  private static Map<String, List<String>> loadPublishEnSegments(Document doc) {
    Map<String, List<String>> enSegsByTuid = new LinkedHashMap<>();
    NodeList tus = doc.getElementsByTagName("tu");
    for (int i = 0; i < tus.getLength(); i++) {
      Element tu = (Element) tus.item(i);
      String tuid = tu.getAttribute("tuid");
      if (!isPublishMessageKey(tuid)) {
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

  private static boolean isPublishMessageKey(String key) {
    return key != null
        && key.startsWith(PREFIX)
        && key.indexOf('@') > PREFIX.length()
        && key.indexOf('@') < key.length() - 1;
  }

  private static Set<String> extractPublishKeys(Path tsRoot) throws IOException {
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
      if (isPublishMessageKey(decoded)) {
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
      if (isPublishMessageKey(decoded)) {
        keys.add(decoded);
      }
    }
  }

  /**
   * Decode the JavaScript string escapes used inside {@code perc.ui.publish.*@*} literals, so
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

  /**
   * Resolve {@code CmsUi.tmx} portably: prefer the test classpath resource (Maven surefire),
   * then fall back to common source-tree locations relative to the process working directory.
   */
  private static Path resolveCmsUiTmx() throws URISyntaxException {
    URL url = PSPublishMessagesTmxParityTest.class.getResource("/i18n/CmsUi.tmx");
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
