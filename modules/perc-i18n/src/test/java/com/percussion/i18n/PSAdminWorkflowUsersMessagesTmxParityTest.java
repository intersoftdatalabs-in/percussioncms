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
import java.util.Locale;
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
 * Parity guard between Admin / Workflow / Users / Roles / Categories TypeScript message keys
 * referenced under {@code WebUI/src/main/ts} and their English catalog entries in {@code
 * CmsUi.tmx} (issue #8677, parent #4530), modeled after {@code
 * PSAuthProfileHomeMessagesTmxParityTest} and {@code PSAssemblyMessagesTmxParityTest}.
 *
 * <p>Asserts every literal key in the listed namespaces ({@code perc.ui.admin@*}, {@code
 * perc.ui.admin.authreadiness@*}, {@code perc.ui.admin.variantmigration@*}, {@code
 * perc.ui.admin.shell.task@*}, {@code perc.ui.admin.shell.task.option@*}, {@code
 * perc.ui.admin.tools.consistencychecker@*}, {@code perc.ui.admin.tools@*}, {@code
 * perc.ui.users@*}, {@code
 * perc.ui.workflow@*}, {@code perc.ui.workflow.view@*}, {@code
 * perc.ui.workflow.steps.view@*}, {@code perc.ui.role.view@*}, {@code perc.ui.categories@*}) is
 * cataloged in {@code CmsUi.tmx} exactly once with a single non-blank {@code en-us} segment.
 * For keys cataloged by #8677 the segment is the text after {@code @} (the WebUI fallback
 * label); 10 pre-existing entries ship fuller or reworded copy than their compact key suffix
 * and are pinned verbatim in {@link #PINNED_DIVERGENT_SEGMENTS} so their shipped wording cannot
 * drift silently. This is an English-catalog parity guard only: non-en locales back-fill later
 * via {@code i18n_translate.py}, so no non-en segment is required here.
 */
public class PSAdminWorkflowUsersMessagesTmxParityTest {

  private static final String AUTH_READINESS_PREFIX = "perc.ui.admin.authreadiness@";
  private static final String ADMIN_PREFIX = "perc.ui.admin@";
  private static final String VARIANT_MIGRATION_PREFIX = "perc.ui.admin.variantmigration@";
  private static final String SHELL_TASK_OPTION_PREFIX = "perc.ui.admin.shell.task.option@";
  private static final String SHELL_TASK_PREFIX = "perc.ui.admin.shell.task@";
  private static final String CONSISTENCY_CHECKER_PREFIX =
      "perc.ui.admin.tools.consistencychecker@";
  private static final String ADMIN_TOOLS_PREFIX = "perc.ui.admin.tools@";
  private static final String USERS_PREFIX = "perc.ui.users@";
  private static final String WORKFLOW_VIEW_PREFIX = "perc.ui.workflow.view@";
  private static final String WORKFLOW_STEPS_VIEW_PREFIX = "perc.ui.workflow.steps.view@";
  private static final String ROLE_VIEW_PREFIX = "perc.ui.role.view@";
  private static final String WORKFLOW_PREFIX = "perc.ui.workflow@";
  private static final String CATEGORIES_PREFIX = "perc.ui.categories@";

  private static final String[] LISTED_PREFIXES = {
    AUTH_READINESS_PREFIX,
    ADMIN_PREFIX,
    VARIANT_MIGRATION_PREFIX,
    SHELL_TASK_OPTION_PREFIX,
    SHELL_TASK_PREFIX,
    CONSISTENCY_CHECKER_PREFIX,
    ADMIN_TOOLS_PREFIX,
    USERS_PREFIX,
    WORKFLOW_VIEW_PREFIX,
    WORKFLOW_STEPS_VIEW_PREFIX,
    ROLE_VIEW_PREFIX,
    WORKFLOW_PREFIX,
    CATEGORIES_PREFIX
  };

  /**
   * Pre-existing catalog entries whose shipped {@code en-us} segment intentionally differs
   * from the compact key suffix after {@code @}. Pin the shipped segment verbatim: changing
   * either the suffix expectation or the catalog copy must update this map.
   */
  private static final Map<String, String> PINNED_DIVERGENT_SEGMENTS =
      Map.ofEntries(
          Map.entry(USERS_PREFIX + "Assigned Roles", "Assigned roles:"),
          Map.entry(USERS_PREFIX + "Confirm Password", "Confirm Password:"),
          Map.entry(USERS_PREFIX + "Password", "Password:"),
          Map.entry(WORKFLOW_VIEW_PREFIX + "Add New Workflow", "Add new workflow"),
          Map.entry(WORKFLOW_VIEW_PREFIX + "Delete Workflow", "Delete workflow"),
          Map.entry(WORKFLOW_STEPS_VIEW_PREFIX + "Add New Step", "Add new step"),
          Map.entry(WORKFLOW_PREFIX + "Default", "default"),
          Map.entry(WORKFLOW_PREFIX + "Edit Workflow Details", "Edit workflow details"),
          Map.entry(WORKFLOW_PREFIX + "Make Default", "Make this workflow default"),
          Map.entry(WORKFLOW_PREFIX + "Name", "Name:"));

  private static final Pattern DOUBLE_QUOTED_LITERAL =
      Pattern.compile("\"(?:[^\"\\\\\\r\\n]|\\\\.)*\"");
  private static final Pattern SINGLE_QUOTED_LITERAL =
      Pattern.compile("'(?:[^'\\\\\\r\\n]|\\\\.)*'");
  private static final Pattern BACKTICK_LITERAL = Pattern.compile("`(?:[^`\\\\]|\\\\.)*`");

  @Test
  public void allAuthReadinessKeys_areCatalogedInCmsUiTmx() throws Exception {
    assertNamespaceParity(AUTH_READINESS_PREFIX);
  }

  @Test
  public void allAdminKeys_areCatalogedInCmsUiTmx() throws Exception {
    assertNamespaceParity(ADMIN_PREFIX);
  }

  @Test
  public void allVariantMigrationKeys_areCatalogedInCmsUiTmx() throws Exception {
    assertNamespaceParity(VARIANT_MIGRATION_PREFIX);
  }

  @Test
  public void allShellTaskOptionKeys_areCatalogedInCmsUiTmx() throws Exception {
    assertNamespaceParity(SHELL_TASK_OPTION_PREFIX);
  }

  @Test
  public void allShellTaskKeys_areCatalogedInCmsUiTmx() throws Exception {
    assertNamespaceParity(SHELL_TASK_PREFIX);
  }

  @Test
  public void allConsistencyCheckerKeys_areCatalogedInCmsUiTmx() throws Exception {
    assertNamespaceParity(CONSISTENCY_CHECKER_PREFIX);
  }

  @Test
  public void allAdminToolsKeys_areCatalogedInCmsUiTmx() throws Exception {
    assertNamespaceParity(ADMIN_TOOLS_PREFIX);
  }

  @Test
  public void allUsersKeys_areCatalogedInCmsUiTmx() throws Exception {
    assertNamespaceParity(USERS_PREFIX);
  }

  @Test
  public void allWorkflowViewKeys_areCatalogedInCmsUiTmx() throws Exception {
    assertNamespaceParity(WORKFLOW_VIEW_PREFIX);
  }

  @Test
  public void allWorkflowStepsViewKeys_areCatalogedInCmsUiTmx() throws Exception {
    assertNamespaceParity(WORKFLOW_STEPS_VIEW_PREFIX);
  }

  @Test
  public void allRoleViewKeys_areCatalogedInCmsUiTmx() throws Exception {
    assertNamespaceParity(ROLE_VIEW_PREFIX);
  }

  @Test
  public void allWorkflowKeys_areCatalogedInCmsUiTmx() throws Exception {
    assertNamespaceParity(WORKFLOW_PREFIX);
  }

  @Test
  public void allCategoriesKeys_areCatalogedInCmsUiTmx() throws Exception {
    assertNamespaceParity(CATEGORIES_PREFIX);
  }

  /**
   * Listed-namespace entries are cataloged at most once; duplicate {@code tuid}s resolve
   * last-wins at runtime and are order-fragile (see {@code PSTmxCatalogIntegrityTest}).
   */
  @Test
  public void listedNamespaceCatalogEntries_haveNoDuplicateTuids() throws Exception {
    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");

    Map<String, Integer> counts = new LinkedHashMap<>();
    NodeList tus = parse(cmsUi).getElementsByTagName("tu");
    for (int i = 0; i < tus.getLength(); i++) {
      String tuid = ((Element) tus.item(i)).getAttribute("tuid");
      if (isListedKey(tuid)) {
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
    assertFalse(counts.isEmpty(), "Expected listed-namespace entries in CmsUi.tmx");
    assertTrue(
        duplicates.isEmpty(), "CmsUi.tmx has duplicate listed-namespace tuids: " + duplicates);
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
        "PSAdminWorkflowUsersMessagesTmxParityTest: %d referenced %s* keys; missing=%d,"
            + " mismatched=%d%n",
        tsKeys.size(), prefix, missing.size(), mismatched.size());
    assertTrue(missing.isEmpty(), "CmsUi.tmx missing " + prefix + "* keys: " + missing);
    assertTrue(
        mismatched.isEmpty(),
        "CmsUi.tmx en-us segments differ from WebUI key suffixes: " + mismatched);
  }

  private static Map<String, List<String>> loadEnSegments(Document doc, String prefix) {
    Map<String, List<String>> enSegsByTuid = new LinkedHashMap<>();
    NodeList tus = doc.getElementsByTagName("tu");
    for (int i = 0; i < tus.getLength(); i++) {
      Element tu = (Element) tus.item(i);
      String tuid = tu.getAttribute("tuid");
      if (!tuid.startsWith(prefix)) {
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

  private static boolean isListedKey(String key) {
    if (key == null) {
      return false;
    }
    for (String prefix : LISTED_PREFIXES) {
      if (key.startsWith(prefix) && key.length() > prefix.length()) {
        return true;
      }
    }
    return false;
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
   * Decode the JavaScript string escapes used inside {@code perc.ui.*} literals, so both sides
   * are compared after unescaping (the XML parser decodes {@code tuid} values).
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
    URL url = PSAdminWorkflowUsersMessagesTmxParityTest.class.getResource("/i18n/CmsUi.tmx");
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
