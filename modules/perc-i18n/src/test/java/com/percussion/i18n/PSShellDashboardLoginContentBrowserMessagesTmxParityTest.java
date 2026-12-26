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
 * distributed under the License is distributed on an "IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package com.percussion.i18n;

import static org.junit.jupiter.api.Assertions.assertEquals;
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
 * Parity guard between Shell / Dashboard / Login / ContentBrowser TypeScript message keys and
 * their English catalog entries in {@code CmsUi.tmx} (issue #8729, parent #4530), modeled after
 * {@code PSAdminWorkflowUsersMessagesTmxParityTest} and {@code
 * PSAuthProfileHomeMessagesTmxParityTest}.
 *
 * <p>Asserts every literal key in the listed namespaces ({@code perc.ui.dashboard.modern@*},
 * {@code perc.ui.login.modern@*}, {@code perc.ui.contentBrowser@*}, {@code
 * perc.ui.contentbrowser@*}, the {@code perc.ui.widgetbuilder@*} tails, {@code
 * perc.ui.contentexplorer.copyconfirm@*}, {@code perc.ui.contentexplorer.sitecopy@*}, {@code
 * perc.ui.contentexplorer.relationships@*}, {@code perc.ui.roles@*}, {@code
 * perc.ui.roles.view@*}, {@code perc.ui.workflowadmin.*@*}, {@code
 * perc.ui.workflowactions.*@*}, {@code perc.ui.workflowAdmin@*}, {@code perc.ui.app.shell@*} and
 * {@code perc.ui.home@*}) referenced under {@code WebUI/src/main/ts} is cataloged in {@code
 * CmsUi.tmx} exactly once with a single non-blank {@code en-us} segment. For keys cataloged by
 * #8729 the segment is the text after {@code @} (the WebUI fallback label); two pre-existing
 * {@code perc.ui.home@*} entries ship fuller copy than their compact key suffix and are pinned
 * verbatim in {@link #PINNED_DIVERGENT_SEGMENTS}. New #8729 entries also carry a scoped {@code
 * lou} draft segment generated with {@code i18n_lou_draft.py} (mirroring #8779), but this guard
 * stays English-only like its siblings because some pre-existing keys in these namespaces are
 * {@code en-us} only; non-en locales back-fill later via {@code i18n_translate.py}. Scoped
 * exception (issue #9130, parent #4530): the three SSO/break-glass {@code perc.ui.login.modern@*}
 * keys that were {@code en-us} + {@code lou} only are pinned at full ship-matrix (21 non-en
 * locales incl. {@code lou}) non-blank parity by {@code ssoBreakGlassKeys_coverShipMatrix},
 * mirroring the #9070 passkey guard in {@code PSLoginPasskeyMessagesTmxParityTest} (no overlap
 * with the #9070 passkey keys).
 *
 * <p>Ownership adjudication against the sibling catalog issues: bare {@code perc.ui.home@*} is
 * not {@code perc.ui.home.modern@*} (#8676); {@code perc.ui.workflowadmin.*@*}, {@code
 * perc.ui.workflowactions.*@*} and {@code perc.ui.workflowAdmin@*} are not {@code
 * perc.ui.workflow@*}, {@code perc.ui.workflow.view@*} or {@code
 * perc.ui.workflow.steps.view@*} (#8677); {@code perc.ui.roles@*}/{@code
 * perc.ui.roles.view@*} (plural) are not {@code perc.ui.role.view@*} (singular, #8677); {@code
 * perc.ui.workflowadmin.categories.*@*} are not {@code perc.ui.categories@*} (#8677); {@code
 * perc.ui.widgetbuilder.modern@*} is already cataloged and is intentionally not listed here.
 */
public class PSShellDashboardLoginContentBrowserMessagesTmxParityTest {

  private static final String DASHBOARD_MODERN_PREFIX = "perc.ui.dashboard.modern@";
  private static final String LOGIN_MODERN_PREFIX = "perc.ui.login.modern@";
  private static final String CONTENT_BROWSER_PREFIX = "perc.ui.contentBrowser@";
  private static final String CONTENTBROWSER_LOWER_PREFIX = "perc.ui.contentbrowser@";
  private static final String APP_SHELL_PREFIX = "perc.ui.app.shell@";
  private static final String HOME_PREFIX = "perc.ui.home@";
  private static final String WIDGETBUILDER_PREFIX = "perc.ui.widgetbuilder@";
  private static final String WIDGETBUILDER_LIST_PREFIX = "perc.ui.widgetbuilder.list@";
  private static final String WIDGETBUILDER_EDITOR_FIELD_AUTHOR_PREFIX =
      "perc.ui.widgetbuilder.editor.field.author@";
  private static final String WIDGETBUILDER_EDITOR_FIELD_DESCRIPTION_PREFIX =
      "perc.ui.widgetbuilder.editor.field.description@";
  private static final String WIDGETBUILDER_EDITOR_FIELD_NAME_PREFIX =
      "perc.ui.widgetbuilder.editor.field.name@";
  private static final String WIDGETBUILDER_EDITOR_FIELD_PUBLISHER_URL_PREFIX =
      "perc.ui.widgetbuilder.editor.field.publisherUrl@";
  private static final String WIDGETBUILDER_EDITOR_FIELD_WIDGET_HTML_PREFIX =
      "perc.ui.widgetbuilder.editor.field.widgetHtml@";
  private static final String WIDGETBUILDER_EDITOR_LEGEND_PREFIX =
      "perc.ui.widgetbuilder.editor.legend@";
  private static final String CONTENTEXPLORER_COPYCONFIRM_PREFIX =
      "perc.ui.contentexplorer.copyconfirm@";
  private static final String CONTENTEXPLORER_SITE_COPY_PREFIX =
      "perc.ui.contentexplorer.sitecopy@";
  private static final String CONTENTEXPLORER_RELATIONSHIPS_PREFIX =
      "perc.ui.contentexplorer.relationships@";
  private static final String ROLES_PREFIX = "perc.ui.roles@";
  private static final String ROLES_VIEW_PREFIX = "perc.ui.roles.view@";
  private static final String WORKFLOW_ADMIN_CAMEL_PREFIX = "perc.ui.workflowAdmin@";
  private static final String WORKFLOWADMIN_CATEGORIES_EMPTY_PREFIX =
      "perc.ui.workflowadmin.categories.empty@";
  private static final String WORKFLOWADMIN_CATEGORIES_HIERARCHY_TREE_PREFIX =
      "perc.ui.workflowadmin.categories.hierarchy_tree@";
  private static final String WORKFLOWADMIN_CATEGORIES_SYSTEM_LOCK_TITLE_PREFIX =
      "perc.ui.workflowadmin.categories.system_lock_title@";
  private static final String WORKFLOWADMIN_ROLE_DESCRIPTION_PREFIX =
      "perc.ui.workflowadmin.role.description@";
  private static final String WORKFLOWADMIN_ROLE_NO_AVAILABLE_USERS_PREFIX =
      "perc.ui.workflowadmin.role.no_available_users@";
  private static final String WORKFLOWADMIN_ROLE_NO_USERS_ASSIGNED_PREFIX =
      "perc.ui.workflowadmin.role.no_users_assigned@";
  private static final String WORKFLOWADMIN_STEPS_MOVE_DOWN_PREFIX =
      "perc.ui.workflowadmin.steps.move_down@";
  private static final String WORKFLOWADMIN_STEPS_MOVE_UP_PREFIX =
      "perc.ui.workflowadmin.steps.move_up@";
  private static final String WORKFLOWADMIN_SITE_LABEL_PREFIX =
      "perc.ui.workflowadmin.workflow.siteassign.site_label@";
  private static final String WORKFLOWACTIONS_ADHOC_PLACEHOLDER_PREFIX =
      "perc.ui.workflowactions.adhocsearch.placeholder@";
  private static final String WORKFLOWACTIONS_PANEL_AVAILABLE_ACTIONS_LABEL_PREFIX =
      "perc.ui.workflowactions.panel.available_actions_label@";
  private static final String WORKFLOWACTIONS_PANEL_CURRENT_STATE_LABEL_PREFIX =
      "perc.ui.workflowactions.panel.current_state_label@";
  private static final String WORKFLOWACTIONS_PANEL_LOADING_PREFIX =
      "perc.ui.workflowactions.panel.loading@";
  private static final String WORKFLOWACTIONS_PANEL_NO_TRANSITIONS_PREFIX =
      "perc.ui.workflowactions.panel.no_transitions@";

  private static final String[] DASHBOARD_MODERN_PREFIXES = {DASHBOARD_MODERN_PREFIX};
  private static final String[] LOGIN_MODERN_PREFIXES = {LOGIN_MODERN_PREFIX};
  private static final String[] CONTENT_BROWSER_PREFIXES = {
    CONTENT_BROWSER_PREFIX, CONTENTBROWSER_LOWER_PREFIX
  };
  private static final String[] WIDGETBUILDER_TAIL_PREFIXES = {
    WIDGETBUILDER_PREFIX,
    WIDGETBUILDER_LIST_PREFIX,
    WIDGETBUILDER_EDITOR_FIELD_AUTHOR_PREFIX,
    WIDGETBUILDER_EDITOR_FIELD_DESCRIPTION_PREFIX,
    WIDGETBUILDER_EDITOR_FIELD_NAME_PREFIX,
    WIDGETBUILDER_EDITOR_FIELD_PUBLISHER_URL_PREFIX,
    WIDGETBUILDER_EDITOR_FIELD_WIDGET_HTML_PREFIX,
    WIDGETBUILDER_EDITOR_LEGEND_PREFIX
  };
  private static final String[] CONTENTEXPLORER_TAIL_PREFIXES = {
    CONTENTEXPLORER_COPYCONFIRM_PREFIX,
    CONTENTEXPLORER_SITE_COPY_PREFIX,
    CONTENTEXPLORER_RELATIONSHIPS_PREFIX
  };
  private static final String[] ROLES_TAIL_PREFIXES = {ROLES_PREFIX, ROLES_VIEW_PREFIX};
  private static final String[] WORKFLOW_ADMIN_TAIL_PREFIXES = {
    WORKFLOW_ADMIN_CAMEL_PREFIX,
    WORKFLOWADMIN_CATEGORIES_EMPTY_PREFIX,
    WORKFLOWADMIN_CATEGORIES_HIERARCHY_TREE_PREFIX,
    WORKFLOWADMIN_CATEGORIES_SYSTEM_LOCK_TITLE_PREFIX,
    WORKFLOWADMIN_ROLE_DESCRIPTION_PREFIX,
    WORKFLOWADMIN_ROLE_NO_AVAILABLE_USERS_PREFIX,
    WORKFLOWADMIN_ROLE_NO_USERS_ASSIGNED_PREFIX,
    WORKFLOWADMIN_STEPS_MOVE_DOWN_PREFIX,
    WORKFLOWADMIN_STEPS_MOVE_UP_PREFIX,
    WORKFLOWADMIN_SITE_LABEL_PREFIX,
    WORKFLOWACTIONS_ADHOC_PLACEHOLDER_PREFIX,
    WORKFLOWACTIONS_PANEL_AVAILABLE_ACTIONS_LABEL_PREFIX,
    WORKFLOWACTIONS_PANEL_CURRENT_STATE_LABEL_PREFIX,
    WORKFLOWACTIONS_PANEL_LOADING_PREFIX,
    WORKFLOWACTIONS_PANEL_NO_TRANSITIONS_PREFIX
  };
  private static final String[] APP_SHELL_AND_HOME_PREFIXES = {APP_SHELL_PREFIX, HOME_PREFIX};

  private static final String[] LISTED_PREFIXES = {
    DASHBOARD_MODERN_PREFIX,
    LOGIN_MODERN_PREFIX,
    CONTENT_BROWSER_PREFIX,
    CONTENTBROWSER_LOWER_PREFIX,
    APP_SHELL_PREFIX,
    HOME_PREFIX,
    WIDGETBUILDER_PREFIX,
    WIDGETBUILDER_LIST_PREFIX,
    WIDGETBUILDER_EDITOR_FIELD_AUTHOR_PREFIX,
    WIDGETBUILDER_EDITOR_FIELD_DESCRIPTION_PREFIX,
    WIDGETBUILDER_EDITOR_FIELD_NAME_PREFIX,
    WIDGETBUILDER_EDITOR_FIELD_PUBLISHER_URL_PREFIX,
    WIDGETBUILDER_EDITOR_FIELD_WIDGET_HTML_PREFIX,
    WIDGETBUILDER_EDITOR_LEGEND_PREFIX,
    CONTENTEXPLORER_COPYCONFIRM_PREFIX,
    CONTENTEXPLORER_SITE_COPY_PREFIX,
    CONTENTEXPLORER_RELATIONSHIPS_PREFIX,
    ROLES_PREFIX,
    ROLES_VIEW_PREFIX,
    WORKFLOW_ADMIN_CAMEL_PREFIX,
    WORKFLOWADMIN_CATEGORIES_EMPTY_PREFIX,
    WORKFLOWADMIN_CATEGORIES_HIERARCHY_TREE_PREFIX,
    WORKFLOWADMIN_CATEGORIES_SYSTEM_LOCK_TITLE_PREFIX,
    WORKFLOWADMIN_ROLE_DESCRIPTION_PREFIX,
    WORKFLOWADMIN_ROLE_NO_AVAILABLE_USERS_PREFIX,
    WORKFLOWADMIN_ROLE_NO_USERS_ASSIGNED_PREFIX,
    WORKFLOWADMIN_STEPS_MOVE_DOWN_PREFIX,
    WORKFLOWADMIN_STEPS_MOVE_UP_PREFIX,
    WORKFLOWADMIN_SITE_LABEL_PREFIX,
    WORKFLOWACTIONS_ADHOC_PLACEHOLDER_PREFIX,
    WORKFLOWACTIONS_PANEL_AVAILABLE_ACTIONS_LABEL_PREFIX,
    WORKFLOWACTIONS_PANEL_CURRENT_STATE_LABEL_PREFIX,
    WORKFLOWACTIONS_PANEL_LOADING_PREFIX,
    WORKFLOWACTIONS_PANEL_NO_TRANSITIONS_PREFIX
  };

  /**
   * Pre-existing catalog entries whose shipped {@code en-us} segment intentionally differs
   * from the compact key suffix after {@code @}. Pin the shipped segment verbatim: changing
   * either the suffix expectation or the catalog copy must update this map.
   */
  private static final Map<String, String> PINNED_DIVERGENT_SEGMENTS =
      Map.ofEntries(
          Map.entry(
              HOME_PREFIX + "Click Create Site",
              "Click the Create Site button to create a site, or click a folder in the Assets"
                  + " node to work on Assets."),
          Map.entry(
              HOME_PREFIX + "No Site Exists",
              "No site exists. Contact your administrator and ask them to create a site."));

  /** SSO/break-glass {@code perc.ui.login.modern@*} keys back-filled by #9130. */
  private static final Set<String> SSO_BREAK_GLASS_TUIDS =
      Set.of(
          "perc.ui.login.modern@This system uses single sign-on. Use one of the sign-in options"
              + " above.",
          "perc.ui.login.modern@Local administrator sign-in (break-glass)",
          "perc.ui.login.modern@For administrators only, when single sign-on is unavailable.");

  /** 21 non-en ship-matrix locales every #9130 TU must cover ({@code lou} pre-existing). */
  private static final List<String> SHIP_MATRIX_NON_EN_LOCALES =
      List.of(
          "ar",
          "bn",
          "de",
          "es",
          "fr",
          "he",
          "hi",
          "it",
          "ja-jp",
          "lou",
          "nb",
          "nl",
          "pl",
          "pt",
          "ru",
          "sv",
          "te",
          "tr",
          "uk",
          "zh-cn",
          "zh-tw");

  /**
   * Expected Traditional-script {@code zh-tw} segments for the #9130 keys (OpenCC {@code s2tw}
   * repair of the fresh Simplified copies; identical-to-{@code zh-cn} Simplified script is
   * rejected by {@code PSZhTwTraditionalTmxTest}).
   */
  private static final Map<String, String> SSO_BREAK_GLASS_ZH_TW_SEGMENTS =
      Map.ofEntries(
          Map.entry(
              "perc.ui.login.modern@This system uses single sign-on. Use one of the sign-in"
                  + " options above.",
              "該系統使用單點登錄。使用上面的登錄選項之一。"),
          Map.entry(
              "perc.ui.login.modern@Local administrator sign-in (break-glass)",
              "本地管理員登錄（break-glass）"),
          Map.entry(
              "perc.ui.login.modern@For administrators only, when single sign-on is unavailable.",
              "僅適用於管理員（當單點登錄不可用時）。"));

  private static final Pattern DOUBLE_QUOTED_LITERAL =
      Pattern.compile("\"(?:[^\"\\\\\\r\\n]|\\\\.)*\"");
  private static final Pattern SINGLE_QUOTED_LITERAL =
      Pattern.compile("'(?:[^'\\\\\\r\\n]|\\\\.)*'");
  private static final Pattern BACKTICK_LITERAL = Pattern.compile("`(?:[^`\\\\]|\\\\.)*`");

  @Test
  public void allDashboardModernKeys_areCatalogedInCmsUiTmx() throws Exception {
    assertNamespaceParity("dashboard.modern", DASHBOARD_MODERN_PREFIXES);
  }

  @Test
  public void allLoginModernKeys_areCatalogedInCmsUiTmx() throws Exception {
    assertNamespaceParity("login.modern", LOGIN_MODERN_PREFIXES);
  }

  @Test
  public void allContentBrowserKeys_areCatalogedInCmsUiTmx() throws Exception {
    assertNamespaceParity("contentBrowser", CONTENT_BROWSER_PREFIXES);
  }

  @Test
  public void allWidgetbuilderTailKeys_areCatalogedInCmsUiTmx() throws Exception {
    assertNamespaceParity("widgetbuilder tails", WIDGETBUILDER_TAIL_PREFIXES);
  }

  @Test
  public void allContentExplorerTailKeys_areCatalogedInCmsUiTmx() throws Exception {
    assertNamespaceParity("contentexplorer tails", CONTENTEXPLORER_TAIL_PREFIXES);
  }

  @Test
  public void allRolesTailKeys_areCatalogedInCmsUiTmx() throws Exception {
    assertNamespaceParity("roles tails", ROLES_TAIL_PREFIXES);
  }

  @Test
  public void allWorkflowAdminTailKeys_areCatalogedInCmsUiTmx() throws Exception {
    assertNamespaceParity("workflowadmin/workflowactions tails", WORKFLOW_ADMIN_TAIL_PREFIXES);
  }

  @Test
  public void allAppShellAndHomeKeys_areCatalogedInCmsUiTmx() throws Exception {
    assertNamespaceParity("app.shell/home", APP_SHELL_AND_HOME_PREFIXES);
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

  /**
   * #9130: the three SSO/break-glass keys ship non-blank segments in {@code en-us} plus all 21
   * non-en ship-matrix locales (20 back-filled locales + pre-existing {@code lou}).
   */
  @Test
  public void ssoBreakGlassKeys_coverShipMatrix() throws Exception {
    Map<String, Map<String, String>> cms = loadSegmentsByTuid(SSO_BREAK_GLASS_TUIDS);
    assertEquals(
        SSO_BREAK_GLASS_TUIDS.size(),
        cms.size(),
        "Backfilled #9130 CmsUi.tmx TU set drifted: update the pin deliberately");
    List<String> gaps = new ArrayList<>();
    for (String tuid : SSO_BREAK_GLASS_TUIDS) {
      Map<String, String> segs = cms.get(tuid);
      if (segs == null || segs.get("en-us") == null || segs.get("en-us").isBlank()) {
        gaps.add(tuid + " [en-us]");
        continue;
      }
      for (String lang : SHIP_MATRIX_NON_EN_LOCALES) {
        String seg = segs.get(lang);
        if (seg == null || seg.isBlank()) {
          gaps.add(tuid + " [" + lang + "]");
        }
      }
    }
    assertTrue(gaps.isEmpty(), "CmsUi.tmx SSO/break-glass TUs missing ship-matrix segments (#9130): " + gaps);
  }

  /**
   * #9130 repairs hold: {@code zh-tw} carries the Traditional-script segment (not the fresh
   * Simplified copy of {@code zh-cn}) and no {@code te} segment carries the literal ASCII {@code
   * u200c} escape artifact (a real U+200C ZWNJ is shipped instead).
   */
  @Test
  public void ssoBreakGlassKeys_zhTwTraditionalAndTeNoEscapeArtifact() throws Exception {
    Map<String, Map<String, String>> cms = loadSegmentsByTuid(SSO_BREAK_GLASS_TUIDS);
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, String> pin : SSO_BREAK_GLASS_ZH_TW_SEGMENTS.entrySet()) {
      Map<String, String> segs = cms.get(pin.getKey());
      if (segs == null) {
        offenders.add(pin.getKey() + " missing");
        continue;
      }
      if (!pin.getValue().equals(segs.get("zh-tw"))) {
        offenders.add(
            pin.getKey() + " [zh-tw] expected=" + pin.getValue() + " actual=" + segs.get("zh-tw"));
      }
      String te = segs.get("te");
      if (te == null || te.contains("u200c") || te.contains("u200b")) {
        offenders.add(pin.getKey() + " [te] missing or contains ASCII escape artifact: " + te);
      }
    }
    assertTrue(
        offenders.isEmpty(), "SSO/break-glass zh-tw/te repairs regressed (#9130): " + offenders);
  }

  private static Map<String, Map<String, String>> loadSegmentsByTuid(Set<String> onlyTuids)
      throws Exception {
    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");
    Map<String, Map<String, String>> segsByTuid = new LinkedHashMap<>();
    NodeList tus = parse(cmsUi).getElementsByTagName("tu");
    for (int i = 0; i < tus.getLength(); i++) {
      Element tu = (Element) tus.item(i);
      String tuid = tu.getAttribute("tuid");
      if (!onlyTuids.contains(tuid)) {
        continue;
      }
      Map<String, String> segsByLang =
          segsByTuid.computeIfAbsent(tuid, k -> new LinkedHashMap<>());
      NodeList tuvs = tu.getElementsByTagName("tuv");
      for (int j = 0; j < tuvs.getLength(); j++) {
        Element tuv = (Element) tuvs.item(j);
        String lang = tuv.getAttribute("xml:lang");
        if (lang == null || lang.isBlank()) {
          lang = tuv.getAttribute("lang");
        }
        if (lang == null || lang.isBlank()) {
          continue;
        }
        String normalized = lang.trim().toLowerCase(java.util.Locale.ROOT).replace('_', '-');
        NodeList segNodes = tuv.getElementsByTagName("seg");
        if (segNodes.getLength() > 0) {
          segsByLang.putIfAbsent(normalized, segNodes.item(0).getTextContent());
        }
      }
    }
    return segsByTuid;
  }

  private static void assertNamespaceParity(String groupLabel, String[] prefixes)
      throws Exception {
    Path tsRoot = resolveWebUiTsRoot();
    assertNotNull(tsRoot, "WebUI/src/main/ts directory not found");

    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");

    Set<String> tsKeys = extractKeys(tsRoot, prefixes);
    assertFalse(
        tsKeys.isEmpty(),
        "Expected listed keys for " + groupLabel + " under WebUI/src/main/ts");

    Map<String, List<String>> enSegsByTuid = loadEnSegments(parse(cmsUi), prefixes);
    List<String> missing = new ArrayList<>();
    List<String> mismatched = new ArrayList<>();
    for (String tuid : tsKeys) {
      collectKeyMismatch(tuid, enSegsByTuid.get(tuid), missing, mismatched);
    }
    System.out.printf(
        "PSShellDashboardLoginContentBrowserMessagesTmxParityTest: %d referenced %s keys;"
            + " missing=%d, mismatched=%d%n",
        tsKeys.size(), groupLabel, missing.size(), mismatched.size());
    assertTrue(missing.isEmpty(), "CmsUi.tmx missing " + groupLabel + " keys: " + missing);
    assertTrue(
        mismatched.isEmpty(),
        "CmsUi.tmx en-us segments differ from WebUI key suffixes: " + mismatched);
  }

  private static Map<String, List<String>> loadEnSegments(Document doc, String[] prefixes) {
    Map<String, List<String>> enSegsByTuid = new LinkedHashMap<>();
    NodeList tus = doc.getElementsByTagName("tu");
    for (int i = 0; i < tus.getLength(); i++) {
      Element tu = (Element) tus.item(i);
      String tuid = tu.getAttribute("tuid");
      if (!startsWithAny(tuid, prefixes)) {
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
    return startsWithAny(key, LISTED_PREFIXES);
  }

  private static boolean startsWithAny(String key, String[] prefixes) {
    if (key == null) {
      return false;
    }
    for (String prefix : prefixes) {
      if (key.startsWith(prefix) && key.length() > prefix.length()) {
        return true;
      }
    }
    return false;
  }

  private static Set<String> extractKeys(Path tsRoot, String[] prefixes) throws IOException {
    Set<String> keys = new LinkedHashSet<>();
    try (Stream<Path> paths = Files.walk(tsRoot)) {
      for (Path file : paths.filter(Files::isRegularFile).sorted().toList()) {
        String name = file.getFileName().toString();
        if (!name.endsWith(".ts") && !name.endsWith(".tsx")) {
          continue;
        }
        String source = Files.readString(file, StandardCharsets.UTF_8);
        if (!containsAny(source, prefixes)) {
          continue;
        }
        collectKeys(source, DOUBLE_QUOTED_LITERAL, prefixes, keys);
        collectKeys(source, SINGLE_QUOTED_LITERAL, prefixes, keys);
        collectTemplateKeys(source, prefixes, keys);
      }
    }
    return keys;
  }

  private static boolean containsAny(String source, String[] prefixes) {
    for (String prefix : prefixes) {
      if (source.contains(prefix)) {
        return true;
      }
    }
    return false;
  }

  private static void collectKeys(
      String source, Pattern literalPattern, String[] prefixes, Set<String> keys) {
    Matcher matcher = literalPattern.matcher(source);
    while (matcher.find()) {
      String literal = matcher.group();
      if (!containsAny(literal, prefixes)) {
        continue;
      }
      String decoded = unescapeJsString(literal.substring(1, literal.length() - 1));
      if (startsWithAny(decoded, prefixes)) {
        keys.add(decoded);
      }
    }
  }

  private static void collectTemplateKeys(String source, String[] prefixes, Set<String> keys) {
    Matcher matcher = BACKTICK_LITERAL.matcher(source);
    while (matcher.find()) {
      String literal = matcher.group();
      if (!containsAny(literal, prefixes) || literal.contains("${")) {
        continue;
      }
      String decoded = unescapeJsString(literal.substring(1, literal.length() - 1));
      if (startsWithAny(decoded, prefixes)) {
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
    URL url =
        PSShellDashboardLoginContentBrowserMessagesTmxParityTest.class.getResource(
            "/i18n/CmsUi.tmx");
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
