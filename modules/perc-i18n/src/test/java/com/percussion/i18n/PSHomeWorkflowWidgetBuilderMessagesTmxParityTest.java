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

import java.net.URISyntaxException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.xml.parsers.DocumentBuilderFactory;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;
import org.xml.sax.InputSource;

/**
 * 21-locale ship-matrix parity guard for the Home, Workflow, Workflow Admin, Workflow Actions
 * and Widget Builder namespaces in {@code CmsUi.tmx} (issue #8894, parent #4530).
 *
 * <p>On {@code main} prior to #8894, 115 translation units across {@code perc.ui.home@*}, {@code
 * perc.ui.home.modern@*}, {@code perc.ui.workflow@*}, {@code perc.ui.workflow.view@*}, {@code
 * perc.ui.workflow.steps.view@*}, {@code perc.ui.workflowadmin.*@*}, {@code
 * perc.ui.workflowactions.*@*}, {@code perc.ui.workflowAdmin@*}, and {@code
 * perc.ui.widgetbuilder*@*} carried at least one missing or blank ship-matrix segment (84 missing
 * all 21 locales and 31 partial; {@code perc.ui.home@Click on Site} was present only in {@code
 * lou} and is included to complete the namespace). This test pins that backfill: every TU in the
 * 214-TU namespace set (213 at #8894, +1 from #8950) must ship a non-blank segment for {@code en-us} and for each of the 21
 * ship-matrix non-en locales (same contract as {@code PSEditorAMMessagesTmxParityTest}), with
 * message placeholders preserved exactly, with {@code HTML}/{@code JS}/{@code CSS} identifiers in
 * the backfilled segments kept byte-identical and cleanly bounded, with the non-translatable
 * identity keys ({@code #} table header and the {@code //Sites/MySite/folder} path example)
 * locale-invariant, with corrected product senses pinned (Fields, Responsive, Move Up/Down,
 * Author, Loading..., Widget HTML, Recent, Workflow), and with the shipped backfilled segments
 * agreeing with the checked-in {@code scripts/cache/i18n_translate.json} (cache key {@code
 * sha256(target + "\0" + source)}, same as {@code i18n_translate.cache_key}).
 */
public class PSHomeWorkflowWidgetBuilderMessagesTmxParityTest {

  private static final List<String> REQUIRED_NON_EN_LOCALES =
      List.of(
          "ar", "bn", "de", "es", "fr", "he", "hi", "it", "ja-jp", "lou", "nb", "nl", "pl", "pt",
          "ru", "sv", "te", "tr", "uk", "zh-cn", "zh-tw");

  private static final Pattern PLACEHOLDER = Pattern.compile("\\{[^{}]*\\}");

  /** Product tokens that surrounding prose translates around but must never rewrite. */
  private static final List<String> EMBEDDED_IDENTIFIERS = List.of("HTML", "JS", "CSS");

  /** Non-translatable keys whose segment must be identical in every locale. */
  private static final List<String> IDENTITY_TUIDS =
      List.of("perc.ui.workflow@#", "perc.ui.workflow.view@//Sites/MySite/folder");

  /** The 115 TUs backfilled by #8894, pinned for cache scoping. */
  private static final Set<String> BACKFILLED_TUIDS =
      Set.of(
          "perc.ui.home.modern@All",
          "perc.ui.home.modern@Cancel",
          "perc.ui.home.modern@Cannot bookmark item without id",
          "perc.ui.home.modern@Cannot copy item without id",
          "perc.ui.home.modern@Cannot delete item without path",
          "perc.ui.home.modern@Choose a blog, then enter a title for the new post.",
          "perc.ui.home.modern@Choose a content type and folder. The editor opens so you can finish and save.",
          "perc.ui.home.modern@Choose a type and folder. The asset editor opens so you can finish and save.",
          "perc.ui.home.modern@Content Type",
          "perc.ui.home.modern@Copy",
          "perc.ui.home.modern@Copy created",
          "perc.ui.home.modern@Create Content Item",
          "perc.ui.home.modern@Delete",
          "perc.ui.home.modern@Delete this item?",
          "perc.ui.home.modern@Filters",
          "perc.ui.home.modern@Item deleted",
          "perc.ui.home.modern@Library path",
          "perc.ui.home.modern@No asset types available",
          "perc.ui.home.modern@No blogs are configured. Create a blog section on a site first.",
          "perc.ui.home.modern@No content types available",
          "perc.ui.home.modern@Pages you saved as favorites. Remove a bookmark anytime, or add from Recent, Search, or Library.",
          "perc.ui.home.modern@Preview",
          "perc.ui.home.modern@Recent",
          "perc.ui.home.modern@Recent vs All",
          "perc.ui.home.modern@Recently opened pages. Bookmark pages you want to keep handy.",
          "perc.ui.home.modern@Retry",
          "perc.ui.home.modern@Search by full words from the title or body. Open or bookmark results.",
          "perc.ui.home.modern@Search pages and assets",
          "perc.ui.home.modern@Search result count",
          "perc.ui.home.modern@Select",
          "perc.ui.home.modern@State",
          "perc.ui.home.modern@The page was created but the editor could not open.",
          "perc.ui.home.modern@This folder is empty",
          "perc.ui.home.modern@Up",
          "perc.ui.home.modern@Workflow",
          "perc.ui.home@Click on Site",
          "perc.ui.widgetbuilder.editor.field.author@Author",
          "perc.ui.widgetbuilder.editor.field.description@Description",
          "perc.ui.widgetbuilder.editor.field.name@Field Name",
          "perc.ui.widgetbuilder.editor.field.publisherUrl@Publisher URL",
          "perc.ui.widgetbuilder.editor.field.widgetHtml@Widget HTML",
          "perc.ui.widgetbuilder.editor.legend@Fields",
          "perc.ui.widgetbuilder.list@Actions",
          "perc.ui.widgetbuilder.modern@Actions",
          "perc.ui.widgetbuilder.modern@Author",
          "perc.ui.widgetbuilder.modern@CSS resources (one per line)",
          "perc.ui.widgetbuilder.modern@Deployed Status",
          "perc.ui.widgetbuilder.modern@Description",
          "perc.ui.widgetbuilder.modern@Field label",
          "perc.ui.widgetbuilder.modern@Field name",
          "perc.ui.widgetbuilder.modern@Field type",
          "perc.ui.widgetbuilder.modern@Fields",
          "perc.ui.widgetbuilder.modern@JS resources (one per line)",
          "perc.ui.widgetbuilder.modern@Label",
          "perc.ui.widgetbuilder.modern@Move Down",
          "perc.ui.widgetbuilder.modern@Move Up",
          "perc.ui.widgetbuilder.modern@Not deployed",
          "perc.ui.widgetbuilder.modern@Prefix",
          "perc.ui.widgetbuilder.modern@Publisher URL",
          "perc.ui.widgetbuilder.modern@Remove Field",
          "perc.ui.widgetbuilder.modern@Responsive",
          "perc.ui.widgetbuilder.modern@Tooltip Message",
          "perc.ui.widgetbuilder.modern@Unknown",
          "perc.ui.widgetbuilder.modern@Version",
          "perc.ui.widgetbuilder.modern@Widget HTML",
          "perc.ui.widgetbuilder.modern@Widget Tray Icon Path",
          "perc.ui.widgetbuilder.status@Deployed",
          "perc.ui.widgetbuilder@Label",
          "perc.ui.widgetbuilder@Prefix",
          "perc.ui.widgetbuilder@Version",
          "perc.ui.workflow.steps.view@Add Step",
          "perc.ui.workflow.steps.view@Assigned Roles",
          "perc.ui.workflow.steps.view@Cancel",
          "perc.ui.workflow.steps.view@Delete",
          "perc.ui.workflow.steps.view@Edit",
          "perc.ui.workflow.steps.view@Edit Step",
          "perc.ui.workflow.steps.view@No steps defined. Click \"Add New Step\" to create one.",
          "perc.ui.workflow.steps.view@Step Name",
          "perc.ui.workflow.steps.view@Workflow Steps",
          "perc.ui.workflow.view@//Sites/MySite/folder",
          "perc.ui.workflow.view@An error occurred while processing your request.",
          "perc.ui.workflow.view@Are you sure you want to delete workflow \"{0}\"?",
          "perc.ui.workflow.view@Assign Workflow to Site or Folder",
          "perc.ui.workflow.view@Assign to Site/Folder",
          "perc.ui.workflow.view@Assignment job in progress...",
          "perc.ui.workflow.view@Cannot delete the system default workflow.",
          "perc.ui.workflow.view@Failed to delete workflow.",
          "perc.ui.workflow.view@Failed to save workflow.",
          "perc.ui.workflow.view@Loading...",
          "perc.ui.workflow.view@No workflows found.",
          "perc.ui.workflow.view@Select a target site or folder to assign this workflow:",
          "perc.ui.workflow.view@Start Assignment",
          "perc.ui.workflow.view@Workflow assigned successfully!",
          "perc.ui.workflow.view@Workflow assignment job failed.",
          "perc.ui.workflow.view@Workflow name is required.",
          "perc.ui.workflow@#",
          "perc.ui.workflow@Actions",
          "perc.ui.workflow@None",
          "perc.ui.workflow@Staging Role",
          "perc.ui.workflow@Workflow",
          "perc.ui.workflowAdmin@Workflow & Administration",
          "perc.ui.workflowactions.adhocsearch.placeholder@Search users to add...",
          "perc.ui.workflowactions.panel.available_actions_label@AVAILABLE ACTIONS",
          "perc.ui.workflowactions.panel.current_state_label@CURRENT STATE",
          "perc.ui.workflowactions.panel.loading@Loading workflow status...",
          "perc.ui.workflowactions.panel.no_transitions@No transitions available.",
          "perc.ui.workflowadmin.categories.empty@No categories available.",
          "perc.ui.workflowadmin.categories.hierarchy_tree@Hierarchy Tree",
          "perc.ui.workflowadmin.categories.system_lock_title@System Category (Read-Only)",
          "perc.ui.workflowadmin.role.description@Description",
          "perc.ui.workflowadmin.role.no_available_users@No available users",
          "perc.ui.workflowadmin.role.no_users_assigned@No users assigned",
          "perc.ui.workflowadmin.steps.move_down@Move Down",
          "perc.ui.workflowadmin.steps.move_up@Move Up",
          "perc.ui.workflowadmin.workflow.siteassign.site_label@Site");

  /** Product-sense pins so a future MT re-run cannot drift the corrected catalog senses. */
  private static final List<Object[]> PINNED_SENSES =
      List.of(
          pinned("perc.ui.widgetbuilder.modern@Fields", "hi", "फ़ील्ड्स"),
          pinned("perc.ui.widgetbuilder.modern@Fields", "zh-cn", "字段"),
          pinned("perc.ui.widgetbuilder.modern@Fields", "zh-tw", "欄位"),
          pinned("perc.ui.widgetbuilder.modern@Field label", "zh-tw", "欄位標籤"),
          pinned("perc.ui.widgetbuilder.editor.field.name@Field Name", "zh-tw", "欄位名稱"),
          pinned("perc.ui.widgetbuilder.modern@Responsive", "de", "Responsiv"),
          pinned("perc.ui.widgetbuilder.modern@Responsive", "fr", "Responsive"),
          pinned("perc.ui.widgetbuilder.modern@Responsive", "es", "Adaptable"),
          pinned("perc.ui.widgetbuilder.modern@Responsive", "pl", "Responsywny"),
          pinned("perc.ui.widgetbuilder.modern@Responsive", "zh-cn", "响应式"),
          pinned("perc.ui.widgetbuilder.modern@Responsive", "zh-tw", "響應式"),
          pinned("perc.ui.widgetbuilder.modern@Move Up", "pl", "Przesuń w górę"),
          pinned("perc.ui.widgetbuilder.modern@Move Up", "es", "Mover hacia arriba"),
          pinned("perc.ui.widgetbuilder.modern@Move Down", "ru", "Переместить вниз"),
          pinned("perc.ui.widgetbuilder.modern@Author", "es", "Autor"),
          pinned("perc.ui.workflow.view@Loading...", "sv", "Laddar..."),
          pinned("perc.ui.workflow.view@Loading...", "pl", "Ładowanie..."),
          pinned("perc.ui.workflow.view@Loading...", "he", "טוען..."),
          pinned("perc.ui.widgetbuilder.modern@Widget HTML", "ru", "HTML виджета"),
          pinned("perc.ui.home.modern@Select", "ja-jp", "選択…"),
          pinned("perc.ui.home.modern@Recent", "de", "Zuletzt"),
          pinned("perc.ui.home.modern@Recent", "fr", "Récents"),
          pinned("perc.ui.home.modern@Recent", "zh-cn", "最近"),
          pinned("perc.ui.workflow.view@Workflow assigned successfully!", "de", "Workflow erfolgreich zugewiesen!"),
          pinned("perc.ui.workflow.steps.view@No steps defined. Click \"Add New Step\" to create one.", "fr", "Aucune étape définie. Cliquez sur « Ajouter une nouvelle étape » pour en créer une."),
          pinned("perc.ui.workflow@Staging Role", "zh-cn", "暂存角色"),
          pinned("perc.ui.widgetbuilder.status@Deployed", "de", "Bereitgestellt"),
          pinned("perc.ui.widgetbuilder.modern@Deployed Status", "fr", "Statut de déploiement"),
          pinned("perc.ui.workflowadmin.categories.system_lock_title@System Category (Read-Only)", "de", "Systemkategorie (schreibgeschützt)"),
          pinned("perc.ui.workflowactions.panel.current_state_label@CURRENT STATE", "ru", "ТЕКУЩЕЕ СОСТОЯНИЕ"));

  @Test
  public void scopeKeys_haveExpectedCounts() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadScopeSegsByTuid();
    assertEquals(215, segsByTuid.size(), "Home/Workflow/WidgetBuilder scope TU count changed (#8950: +1, #9097: +1 workflowadmin dotted)");
    long home =
        segsByTuid.keySet().stream()
            .filter(t -> t.startsWith("perc.ui.home@") || t.startsWith("perc.ui.home.modern@"))
            .count();
    long workflow =
        segsByTuid.keySet().stream()
            .filter(
                t ->
                    t.startsWith("perc.ui.workflow@")
                        || t.startsWith("perc.ui.workflow.view@")
                        || t.startsWith("perc.ui.workflow.steps.view@"))
            .count();
    long workflowAdminExact = segsByTuid.keySet().stream().filter(t -> t.startsWith("perc.ui.workflowAdmin@")).count();
    long workflowAdminDotted =
        segsByTuid.keySet().stream().filter(t -> t.startsWith("perc.ui.workflowadmin.")).count();
    long workflowActions =
        segsByTuid.keySet().stream().filter(t -> t.startsWith("perc.ui.workflowactions.")).count();
    long widgetBuilder =
        segsByTuid.keySet().stream().filter(t -> t.startsWith("perc.ui.widgetbuilder")).count();
    assertEquals(73, home, "perc.ui.home* TU count changed (#8894)");
    assertEquals(74, workflow, "perc.ui.workflow* core TU count changed (#8894)");
    assertEquals(1, workflowAdminExact, "perc.ui.workflowAdmin@* TU count changed (#8894)");
    assertEquals(11, workflowAdminDotted, "perc.ui.workflowadmin.* TU count changed (#8894; +1 #8950 site-assign select; +1 #9097 Or Subfolder Path)");
    assertEquals(5, workflowActions, "perc.ui.workflowactions.* TU count changed (#8894)");
    assertEquals(51, widgetBuilder, "perc.ui.widgetbuilder* TU count changed (#8894)");
    assertEquals(115, BACKFILLED_TUIDS.size(), "Backfilled TU pin changed (#8894)");
    for (String tuid : BACKFILLED_TUIDS) {
      assertTrue(segsByTuid.containsKey(tuid), "Backfilled TU missing from CmsUi.tmx: " + tuid);
    }
  }

  @Test
  public void scopeKeys_haveNonBlankTranslationsForShipMatrix() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadScopeSegsByTuid();
    assertFalse(segsByTuid.isEmpty(), "Expected Home/Workflow/WidgetBuilder entries in CmsUi.tmx");

    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> entry : segsByTuid.entrySet()) {
      String tuid = entry.getKey();
      Map<String, String> segs = entry.getValue();
      String en = segs.get("en-us");
      if (en == null || en.isBlank()) {
        offenders.add(tuid + " (missing/blank en-us)");
        continue;
      }
      for (String lang : REQUIRED_NON_EN_LOCALES) {
        String seg = segs.get(lang);
        if (seg == null || seg.isBlank()) {
          offenders.add(tuid + " (missing/blank " + lang + ")");
        }
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "CmsUi.tmx Home/Workflow/WidgetBuilder keys lack ship-matrix translations (#8894): "
            + offenders);
  }

  @Test
  public void scopeKeys_preservePlaceholdersInEveryLocale() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadScopeSegsByTuid();
    assertFalse(segsByTuid.isEmpty(), "Expected Home/Workflow/WidgetBuilder entries in CmsUi.tmx");

    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> entry : segsByTuid.entrySet()) {
      String tuid = entry.getKey();
      Map<String, String> segs = entry.getValue();
      String en = segs.get("en-us");
      if (en == null || en.isBlank()) {
        continue;
      }
      List<String> enTokens = placeholderTokens(en);
      if (enTokens.isEmpty()) {
        continue;
      }
      for (String lang : REQUIRED_NON_EN_LOCALES) {
        String seg = segs.get(lang);
        if (seg == null || seg.isBlank()) {
          continue;
        }
        List<String> segTokens = placeholderTokens(seg);
        if (!enTokens.equals(segTokens)) {
          offenders.add(
              tuid + " [" + lang + "] en=" + enTokens + " seg=" + segTokens + " text=" + seg);
        }
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "CmsUi.tmx Home/Workflow/WidgetBuilder translations drop or invent placeholders (#8894): "
            + offenders);
  }

  /**
   * Embedded-identifier guard over the 115 backfilled TUs: every protected literal contained in
   * the en-us source must appear byte-identically, cleanly bounded, in every ship-matrix locale.
   */
  @Test
  public void backfilledKeys_preserveEmbeddedIdentifiersInEveryLocale() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadScopeSegsByTuid();
    assertFalse(segsByTuid.isEmpty(), "Expected Home/Workflow/WidgetBuilder entries in CmsUi.tmx");

    List<String> offenders = new ArrayList<>();
    for (String tuid : BACKFILLED_TUIDS) {
      Map<String, String> segs = segsByTuid.get(tuid);
      assertNotNull(segs, "Backfilled TU missing: " + tuid);
      String en = segs.get("en-us");
      if (en == null || en.isBlank()) {
        continue;
      }
      for (String token : EMBEDDED_IDENTIFIERS) {
        if (!en.contains(token)) {
          continue;
        }
        for (String lang : REQUIRED_NON_EN_LOCALES) {
          String seg = segs.get(lang);
          if (seg == null || seg.isBlank()) {
            continue;
          }
          if (!hasCleanlyBoundedOccurrence(seg, token)) {
            offenders.add(
                tuid
                    + " ["
                    + lang
                    + "] lost or glued embedded identifier '"
                    + token
                    + "' in: "
                    + seg);
          }
        }
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "CmsUi.tmx Home/Workflow/WidgetBuilder translations rewrote embedded identifiers (#8894): "
            + offenders);
  }

  /** Mutation proof for the boundary-aware guard. */
  @Test
  public void embeddedIdentifierBoundary_rejectsGluedFlanksAndAcceptsCleanBoundaries() {
    assertTrue(hasCleanlyBoundedOccurrence("Widget-HTML", "HTML"));
    assertTrue(hasCleanlyBoundedOccurrence("CSS-Ressourcen (eine pro Zeile)", "CSS"));
    assertTrue(hasCleanlyBoundedOccurrence("JS resources", "JS"));
    assertFalse(hasCleanlyBoundedOccurrence("WidgetHTMLx", "HTML"));
    assertFalse(hasCleanlyBoundedOccurrence("xHTML", "HTML"));
    assertFalse(hasCleanlyBoundedOccurrence("nothing here", "HTML"));
    assertTrue(hasCleanlyBoundedOccurrence("xHTML and HTML.", "HTML"));
  }

  /**
   * Non-translatable keys: the table {@code #} header and the {@code //Sites/MySite/folder} path
   * syntax example must stay byte-identical to en-us in every locale.
   */
  @Test
  public void identityKeys_areLocaleInvariant() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadScopeSegsByTuid();
    for (String tuid : IDENTITY_TUIDS) {
      Map<String, String> segs = segsByTuid.get(tuid);
      assertNotNull(segs, "Identity TU missing from CmsUi.tmx: " + tuid);
      String en = segs.get("en-us");
      for (String lang : REQUIRED_NON_EN_LOCALES) {
        assertEquals(en, segs.get(lang), "Identity key drifted: " + tuid + " [" + lang + "]");
      }
    }
  }

  @Test
  public void scopeKeys_usePinnedProductSenses() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadScopeSegsByTuid();
    for (Object[] pin : PINNED_SENSES) {
      String tuid = (String) pin[0];
      String lang = (String) pin[1];
      String expected = (String) pin[2];
      Map<String, String> segs = segsByTuid.get(tuid);
      assertNotNull(segs, "Pinned TU missing from CmsUi.tmx: " + tuid);
      assertEquals(
          expected, segs.get(lang), "Pinned product sense drifted for " + tuid + " [" + lang + "]");
    }
  }

  /**
   * Cache-agreement guard scoped to the 115 backfilled TUs: a re-run of the translate pipeline
   * must never write a stale cached segment back over the shipped TMX. Missing cache keys are
   * fine (uncached); disagreements fail.
   */
  @Test
  public void backfilledCache_agreesWithShippedTmx() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadScopeSegsByTuid();
    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    Map<String, String> cached = parseFlatJsonStringMap(cacheFile);

    List<String> offenders = new ArrayList<>();
    for (String tuid : BACKFILLED_TUIDS) {
      Map<String, String> segs = segsByTuid.get(tuid);
      assertNotNull(segs, "Backfilled TU missing: " + tuid);
      String en = segs.get("en-us");
      if (en == null || en.isBlank()) {
        continue;
      }
      for (String lang : REQUIRED_NON_EN_LOCALES) {
        String seg = segs.get(lang);
        if (seg == null) {
          continue;
        }
        String cachedValue = cached.get(translateCacheKey(en, lang));
        if (cachedValue != null && !cachedValue.equals(seg)) {
          offenders.add(tuid + " [" + lang + "] cache=" + cachedValue + " tmx=" + seg);
        }
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "i18n_translate.json cache disagrees with shipped CmsUi.tmx (#8894): " + offenders);
  }

  private static Object[] pinned(String tuid, String lang, String expected) {
    return new Object[] {tuid, lang, expected};
  }

  /**
   * Returns true when {@code seg} contains {@code token} at an occurrence whose immediate
   * neighbours (if any) are not identifier glue: no Unicode letter, number, combining/enclosing
   * mark, or connector punctuation (which includes {@code _}). Neighbours are read as code
   * points, not UTF-16 chars, so supplementary-plane letters are handled correctly.
   */
  static boolean hasCleanlyBoundedOccurrence(String seg, String token) {
    int idx = seg.indexOf(token);
    while (idx >= 0) {
      boolean beforeGlued = idx > 0 && isBoundaryGlueCodePoint(seg.codePointBefore(idx));
      int afterIdx = idx + token.length();
      boolean afterGlued =
          afterIdx < seg.length() && isBoundaryGlueCodePoint(seg.codePointAt(afterIdx));
      if (!beforeGlued && !afterGlued) {
        return true;
      }
      idx = seg.indexOf(token, idx + 1);
    }
    return false;
  }

  private static boolean isBoundaryGlueCodePoint(int codePoint) {
    int type = Character.getType(codePoint);
    return type == Character.UPPERCASE_LETTER
        || type == Character.LOWERCASE_LETTER
        || type == Character.TITLECASE_LETTER
        || type == Character.MODIFIER_LETTER
        || type == Character.OTHER_LETTER
        || type == Character.DECIMAL_DIGIT_NUMBER
        || type == Character.LETTER_NUMBER
        || type == Character.OTHER_NUMBER
        || type == Character.COMBINING_SPACING_MARK
        || type == Character.NON_SPACING_MARK
        || type == Character.ENCLOSING_MARK
        || type == Character.CONNECTOR_PUNCTUATION;
  }

  private static List<String> placeholderTokens(String seg) {
    List<String> tokens = new ArrayList<>();
    Matcher matcher = PLACEHOLDER.matcher(seg);
    while (matcher.find()) {
      tokens.add(matcher.group());
    }
    Collections.sort(tokens);
    return tokens;
  }

  /** Mirror of {@code i18n_translate.cache_key}: {@code sha256(target + "\0" + text)}. */
  private static String translateCacheKey(String text, String target) throws Exception {
    MessageDigest digest = MessageDigest.getInstance("SHA-256");
    digest.update(target.getBytes(StandardCharsets.UTF_8));
    digest.update((byte) 0);
    digest.update(text.getBytes(StandardCharsets.UTF_8));
    return HexFormat.of().formatHex(digest.digest());
  }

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

  /** Parse a flat JSON {@code {"key": "value", ...}} object (string keys/values only). */
  private static Map<String, String> parseFlatJsonStringMap(Path json) throws Exception {
    String raw = Files.readString(json, StandardCharsets.UTF_8).trim();
    Map<String, String> map = new LinkedHashMap<>();
    int[] pos = {0};
    skipWs(raw, pos);
    expect(raw, pos, '{');
    skipWs(raw, pos);
    if (peek(raw, pos) == '}') {
      return map;
    }
    while (true) {
      skipWs(raw, pos);
      String key = readJsonString(raw, pos);
      skipWs(raw, pos);
      expect(raw, pos, ':');
      skipWs(raw, pos);
      String value = readJsonString(raw, pos);
      map.put(key, value);
      skipWs(raw, pos);
      char c = peek(raw, pos);
      if (c == ',') {
        pos[0]++;
        continue;
      }
      if (c == '}') {
        break;
      }
      throw new IllegalArgumentException("Unexpected char '" + c + "' in cache JSON");
    }
    return map;
  }

  private static void skipWs(String raw, int[] pos) {
    while (pos[0] < raw.length()
        && (raw.charAt(pos[0]) == ' '
            || raw.charAt(pos[0]) == '\n'
            || raw.charAt(pos[0]) == '\r'
            || raw.charAt(pos[0]) == '\t')) {
      pos[0]++;
    }
  }

  private static char peek(String raw, int[] pos) {
    if (pos[0] >= raw.length()) {
      throw new IllegalArgumentException("Truncated cache JSON");
    }
    return raw.charAt(pos[0]);
  }

  private static void expect(String raw, int[] pos, char want) {
    if (peek(raw, pos) != want) {
      throw new IllegalArgumentException("Expected '" + want + "' in cache JSON");
    }
    pos[0]++;
  }

  private static String readJsonString(String raw, int[] pos) {
    expect(raw, pos, '"');
    StringBuilder sb = new StringBuilder();
    while (true) {
      char c = peek(raw, pos);
      if (c == '"') {
        pos[0]++;
        return sb.toString();
      }
      if (c != '\\') {
        sb.append(c);
        pos[0]++;
        continue;
      }
      pos[0]++;
      char e = peek(raw, pos);
      pos[0]++;
      switch (e) {
        case '"':
          sb.append('"');
          break;
        case '\\':
          sb.append('\\');
          break;
        case 'f':
          sb.append('\f');
          break;
        case 'n':
          sb.append('\n');
          break;
        case 'r':
          sb.append('\r');
          break;
        case 't':
          sb.append('\t');
          break;
        case 'b':
          sb.append('\b');
          break;
        case 'v':
          sb.append('\u000B');
          break;
        case '0':
          sb.append('\0');
          break;
        case 'u':
          if (pos[0] + 4 > raw.length()) {
            throw new IllegalArgumentException(
                "Truncated unicode escape in cache JSON"); // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #7116) — backslash is JSON-escape in test helper message, not OS path; real paths use Paths.get joins
          }
          sb.append((char) Integer.parseInt(raw.substring(pos[0], pos[0] + 4), 16));
          pos[0] += 4;
          break;
        default:
          throw new IllegalArgumentException(
              "Bad escape in cache JSON"); // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #7116) — backslash is JSON-escape in test helper message, not OS path; real paths use Paths.get joins
      }
    }
  }

  private static boolean isInScope(String tuid) {
    int at = tuid.indexOf('@');
    if (at <= 0) {
      return false;
    }
    String head = tuid.substring(0, at);
    if (head.equals("perc.ui.workflow.service") || head.equals("perc.ui.workflow.status.gadget")) {
      return false;
    }
    return head.startsWith("perc.ui.home")
        || head.startsWith("perc.ui.workflow")
        || head.startsWith("perc.ui.widgetbuilder");
  }

  private static Map<String, Map<String, String>> loadScopeSegsByTuid() throws Exception {
    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");

    Map<String, Map<String, String>> segsByTuid = new LinkedHashMap<>();
    Document doc = parse(cmsUi);
    NodeList tus = doc.getElementsByTagName("tu");
    for (int i = 0; i < tus.getLength(); i++) {
      Element tu = (Element) tus.item(i);
      String tuid = tu.getAttribute("tuid");
      if (!isInScope(tuid)) {
        continue;
      }
      Map<String, String> segs = segsByTuid.computeIfAbsent(tuid, k -> new LinkedHashMap<>());
      NodeList tuvs = tu.getElementsByTagName("tuv");
      for (int j = 0; j < tuvs.getLength(); j++) {
        Element tuv = (Element) tuvs.item(j);
        String lang = normalizeLang(readXmlLang(tuv));
        if (lang.isBlank()) {
          continue;
        }
        NodeList segNodes = tuv.getElementsByTagName("seg");
        if (segNodes.getLength() > 0) {
          segs.putIfAbsent(lang, segNodes.item(0).getTextContent());
        }
      }
    }
    return segsByTuid;
  }

  private static Path resolveCmsUiTmx() throws URISyntaxException {
    URL url =
        PSHomeWorkflowWidgetBuilderMessagesTmxParityTest.class.getResource("/i18n/CmsUi.tmx");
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

  private static Document parse(Path tmx) throws Exception {
    DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
    factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
    try (var reader = Files.newBufferedReader(tmx)) {
      return factory.newDocumentBuilder().parse(new InputSource(reader));
    }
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
}
