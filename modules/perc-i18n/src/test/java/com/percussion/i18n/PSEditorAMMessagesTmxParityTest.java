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
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.xml.parsers.DocumentBuilderFactory;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;
import org.xml.sax.InputSource;

/**
 * 21-locale ship-matrix parity guard for the Editor A-M slice of {@code perc.ui.editor@} keys in
 * {@code CmsUi.tmx} (issue #8888, parent #4530).
 *
 * <p>On {@code main} prior to #8888, 220 of the 295 {@code perc.ui.editor@} translation units
 * whose key after {@code @} starts with {@code A}-{@code M} carried no non-English segment at
 * all, and 2 more ({@code Additional Code}, {@code Calendar}) were partial. This test pins the
 * backfill: every in-scope TU must ship a non-blank segment for {@code en-us} and for each of
 * the 21 ship-matrix non-en locales (same {@code REQUIRED_NON_EN_LOCALES} contract as {@code
 * PSAssemblyAuthMessagesTmxParityTest}), with message placeholders ({@code {0}}, {@code {1}},
 * {@code {attached}} ...) preserved exactly, with the embedded {@code HTML} literal kept
 * byte-identical and cleanly bounded in every locale, and with the shipped segments agreeing
 * with any surviving entry in the checked-in {@code scripts/cache/i18n_translate.json} (cache
 * key {@code sha256(target + "\0" + source)}, same as {@code i18n_translate.cache_key}).
 * {@code zh-tw} segments derive from {@code zh-cn} via OpenCC {@code s2tw} (script-only, per
 * {@code PSZhTwTraditionalTmxTest}); {@code lou} segments come from the offline {@code
 * i18n_lou_draft} seed.
 */
public class PSEditorAMMessagesTmxParityTest {

  /** Prefix pinned by issue #8888: Content Editor messages in {@code CmsUi.tmx}. */
  private static final String EDITOR_PREFIX = "perc.ui.editor@";

  /** Total {@code perc.ui.editor@} A-M translation units on {@code main} at #8888 scope. */
  private static final int EXPECTED_AM_COUNT = 295;

  /** Non-en ship-matrix locales every in-scope {@code <tu>} must cover (issue #8888). */
  private static final List<String> REQUIRED_NON_EN_LOCALES =
      List.of(
          "ar", "bn", "de", "es", "fr", "he", "hi", "it", "ja-jp", "lou", "nb", "nl", "pl", "pt",
          "ru", "sv", "te", "tr", "uk", "zh-cn", "zh-tw");

  /** Message placeholders such as {@code {0}} or {@code {attached}} that must survive. */
  private static final Pattern PLACEHOLDER = Pattern.compile("\\{[^{}]*\\}");

  /**
   * Executable/markup literal embedded in an in-scope source string ({@code Clear HTML}) that
   * translation must never rewrite: surrounded prose translates, {@code HTML} stays
   * byte-identical in every locale.
   */
  private static final List<String> EMBEDDED_IDENTIFIERS = List.of("HTML");

  /**
   * TUs backfilled by #8888 (incomplete on {@code main}: 220 missing all 21 locales,
   * plus partial {@code Additional Code} / {@code Calendar}). The cache-agreement and
   * embedded-identifier guards are scoped to this set: the 73 A-M TUs that were already
   * complete on {@code main} ship authored segments that predate the checked-in cache
   * (e.g. {@code Apply} zh-cn), so a whole-slice cache agreement assertion would fail on
   * pre-existing rows unrelated to this backfill. Completeness and placeholder guards
   * above still cover all 295 A-M TUs.
   */
  private static final java.util.Set<String> BACKFILLED_TUIDS =
      java.util.Set.of(
          "perc.ui.editor@Ad-hoc assignees", "perc.ui.editor@Add assignee", "perc.ui.editor@Additional Code",
          "perc.ui.editor@All changes reverted. No unsaved changes.", "perc.ui.editor@Alternative text", "perc.ui.editor@An item with that name already exists in the folder.",
          "perc.ui.editor@An unsaved draft from before the reload is available. Restore it or discard it — restoring never overwrites the saved item until you save.", "perc.ui.editor@Approval was blocked. The item was not queued.", "perc.ui.editor@Approve",
          "perc.ui.editor@Approve for incremental", "perc.ui.editor@Approve onto the incremental queue", "perc.ui.editor@Approve this item",
          "perc.ui.editor@Approve this page or asset onto the incremental publish queue?", "perc.ui.editor@Approved onto the incremental queue", "perc.ui.editor@Approving…",
          "perc.ui.editor@Assignees", "perc.ui.editor@Assignees updated.", "perc.ui.editor@Attach existing items in bulk",
          "perc.ui.editor@Attach selected", "perc.ui.editor@Attached", "perc.ui.editor@Attached {attached}, skipped {skipped}, failed {failed}.",
          "perc.ui.editor@Attaching…", "perc.ui.editor@Browse for link target", "perc.ui.editor@Bulk attach",
          "perc.ui.editor@Calendar", "perc.ui.editor@Cancel", "perc.ui.editor@Category selections",
          "perc.ui.editor@Change snippet template", "perc.ui.editor@Change template", "perc.ui.editor@Change workflow",
          "perc.ui.editor@Change {0} of {1}: {2}", "perc.ui.editor@Changed", "perc.ui.editor@Check In",
          "perc.ui.editor@Check Out", "perc.ui.editor@Check in", "perc.ui.editor@Checked out to",
          "perc.ui.editor@Choose a content type and a folder. The new item is created and attached to the selected slot.", "perc.ui.editor@Choose a content type and destination folder, then create the item. The editor opens the new item.", "perc.ui.editor@Choose a content type and folder path before creating.",
          "perc.ui.editor@Choose a destination slot before moving.", "perc.ui.editor@Choose a different folder. This item is already there.", "perc.ui.editor@Choose a page or asset",
          "perc.ui.editor@Choose a slot…", "perc.ui.editor@Choose a snippet template before applying.", "perc.ui.editor@Choose assignees",
          "perc.ui.editor@Choose at least one assignee before running this transition.", "perc.ui.editor@Choose file", "perc.ui.editor@Choose image",
          "perc.ui.editor@Choose two different revisions. The same revision is not a diff.", "perc.ui.editor@Clear", "perc.ui.editor@Clear HTML",
          "perc.ui.editor@Clear choice", "perc.ui.editor@Clear date", "perc.ui.editor@Clear dates",
          "perc.ui.editor@Clear keyword", "perc.ui.editor@Clear link", "perc.ui.editor@Clear long text",
          "perc.ui.editor@Clear number", "perc.ui.editor@Clear schedule", "perc.ui.editor@Clear text",
          "perc.ui.editor@Clear the publish schedule", "perc.ui.editor@Clear the start and removal dates for this item?", "perc.ui.editor@Clear yes-no",
          "perc.ui.editor@Close review", "perc.ui.editor@Comment", "perc.ui.editor@Compare revisions",
          "perc.ui.editor@Comparing…", "perc.ui.editor@Content", "perc.ui.editor@Content Editor",
          "perc.ui.editor@Content type", "perc.ui.editor@Copied into the chosen folder. This editor stays on the original item.", "perc.ui.editor@Copy is only available while editing an item.",
          "perc.ui.editor@Copy to folder", "perc.ui.editor@Correct invalid dates before saving.", "perc.ui.editor@Correct the HTML fields before saving.",
          "perc.ui.editor@Correct the choice fields before saving.", "perc.ui.editor@Correct the community fields before saving.", "perc.ui.editor@Correct the date and time fields before saving.",
          "perc.ui.editor@Correct the date fields before saving.", "perc.ui.editor@Correct the fields listed below, then save again.", "perc.ui.editor@Correct the file fields before saving.",
          "perc.ui.editor@Correct the image fields before saving.", "perc.ui.editor@Correct the keyword fields before saving.", "perc.ui.editor@Correct the link fields before saving.",
          "perc.ui.editor@Correct the long text fields before saving.", "perc.ui.editor@Correct the number fields before saving.", "perc.ui.editor@Correct the table fields before saving.",
          "perc.ui.editor@Correct the text fields before saving.", "perc.ui.editor@Correct the yes-no fields before saving.", "perc.ui.editor@Could not approve this item onto the incremental queue.",
          "perc.ui.editor@Could not change the snippet template.", "perc.ui.editor@Could not change this item's workflow.", "perc.ui.editor@Could not check in this item.",
          "perc.ui.editor@Could not check out this item.", "perc.ui.editor@Could not clear the publish schedule.", "perc.ui.editor@Could not compare these revisions.",
          "perc.ui.editor@Could not create a copy of this item.", "perc.ui.editor@Could not create the item.", "perc.ui.editor@Could not create the related item.",
          "perc.ui.editor@Could not download this field.", "perc.ui.editor@Could not force check-in this item.", "perc.ui.editor@Could not insert the related item.",
          "perc.ui.editor@Could not list that folder.", "perc.ui.editor@Could not load global variables.", "perc.ui.editor@Could not load related content.",
          "perc.ui.editor@Could not load site impact.", "perc.ui.editor@Could not load templates for the selected item.", "perc.ui.editor@Could not load the category tree; editing the stored value as text.",
          "perc.ui.editor@Could not load the content types.", "perc.ui.editor@Could not load the current assignees. Retry the load to see who is assigned.", "perc.ui.editor@Could not load the publish schedule.",
          "perc.ui.editor@Could not load the revisions for this item.", "perc.ui.editor@Could not load the scheduled transitions.", "perc.ui.editor@Could not load the workflow history.",
          "perc.ui.editor@Could not load the workflow transitions. Retry the load to see the available transitions.", "perc.ui.editor@Could not load this item for editing.", "perc.ui.editor@Could not move the related item to the slot.",
          "perc.ui.editor@Could not move this item.", "perc.ui.editor@Could not open the related item.", "perc.ui.editor@Could not open the snippet preview.",
          "perc.ui.editor@Could not open this item's folder.", "perc.ui.editor@Could not preview this item.", "perc.ui.editor@Could not preview with that template.",
          "perc.ui.editor@Could not promote this revision.", "perc.ui.editor@Could not publish this item.", "perc.ui.editor@Could not recycle this item.",
          "perc.ui.editor@Could not remove the related item.", "perc.ui.editor@Could not remove this item from staging.", "perc.ui.editor@Could not remove this item from the incremental queue.",
          "perc.ui.editor@Could not rename this item.", "perc.ui.editor@Could not reorder the related item.", "perc.ui.editor@Could not restore the prior revision.",
          "perc.ui.editor@Could not run this workflow transition.", "perc.ui.editor@Could not save the item.", "perc.ui.editor@Could not save the publish schedule.",
          "perc.ui.editor@Could not stage this item.", "perc.ui.editor@Could not take down this item.", "perc.ui.editor@Could not unapprove this item on the incremental queue.",
          "perc.ui.editor@Could not update the assignees.", "perc.ui.editor@Create", "perc.ui.editor@Create a new copy of this item in the same folder?",
          "perc.ui.editor@Create a promotable version of this item in the same folder?", "perc.ui.editor@Create and attach", "perc.ui.editor@Create and attach a related item",
          "perc.ui.editor@Create is not available in this editor mode.", "perc.ui.editor@Creating copy…", "perc.ui.editor@Creating…",
          "perc.ui.editor@Current dates", "perc.ui.editor@Current template", "perc.ui.editor@Currently assigned",
          "perc.ui.editor@Date", "perc.ui.editor@Delegated to {0}.", "perc.ui.editor@Delegation",
          "perc.ui.editor@Destination slot", "perc.ui.editor@Discard changes", "perc.ui.editor@Discard draft",
          "perc.ui.editor@Discard the unsaved draft? This cannot be undone.", "perc.ui.editor@Dismiss", "perc.ui.editor@Download",
          "perc.ui.editor@Edit", "perc.ui.editor@Embargo (publish from)", "perc.ui.editor@Enter a comment before running this transition.",
          "perc.ui.editor@Enter a content id or a site path.", "perc.ui.editor@Enter a listing name that does not contain a slash.", "perc.ui.editor@Enter a valid date.",
          "perc.ui.editor@Enter a valid number.", "perc.ui.editor@Existing item id", "perc.ui.editor@Expiry (until)",
          "perc.ui.editor@Failed", "perc.ui.editor@Failed (already attached)", "perc.ui.editor@Failed (not allowed)",
          "perc.ui.editor@Failed (not found)", "perc.ui.editor@Failed (not valid)", "perc.ui.editor@Field",
          "perc.ui.editor@Field value copied into the draft. Save to keep it.", "perc.ui.editor@Fill in the required fields before checking in.", "perc.ui.editor@Fill in the required fields before saving.",
          "perc.ui.editor@Folder path", "perc.ui.editor@Folders cannot be recycled from the editor.", "perc.ui.editor@Force Check-in",
          "perc.ui.editor@Force check-in this item? Other users will lose their checkout.", "perc.ui.editor@From revision", "perc.ui.editor@Generated summary preview",
          "perc.ui.editor@Hide delegation", "perc.ui.editor@Hide revisions", "perc.ui.editor@Hide scheduled transitions",
          "perc.ui.editor@Hide site impact", "perc.ui.editor@Hide workflow history", "perc.ui.editor@Insert existing item",
          "perc.ui.editor@Inserting…", "perc.ui.editor@Item approved.", "perc.ui.editor@Item moved to the recycle bin.",
          "perc.ui.editor@Item moved. This editor is still open on the same item.", "perc.ui.editor@Item rejected.", "perc.ui.editor@Item removed from staging.",
          "perc.ui.editor@Item staged.", "perc.ui.editor@Item taken down.", "perc.ui.editor@Keep draft",
          "perc.ui.editor@Leave without saving? Unsaved edits will be discarded.", "perc.ui.editor@List folder", "perc.ui.editor@Listing name",
          "perc.ui.editor@Loading categories…", "perc.ui.editor@Loading folder…", "perc.ui.editor@Loading global variables…",
          "perc.ui.editor@Loading item fields…", "perc.ui.editor@Loading related content…", "perc.ui.editor@Loading scheduled transitions…",
          "perc.ui.editor@Loading schedule…", "perc.ui.editor@Loading site impact…", "perc.ui.editor@Loading templates…",
          "perc.ui.editor@Loading workflow history…", "perc.ui.editor@Maximum length {0}", "perc.ui.editor@Move down",
          "perc.ui.editor@Move is only available while editing an item.", "perc.ui.editor@Move row down", "perc.ui.editor@Move row up",
          "perc.ui.editor@Move this item to the recycle bin? It will leave the folder and this editor.", "perc.ui.editor@Move to another slot", "perc.ui.editor@Move to folder",
          "perc.ui.editor@Move to slot", "perc.ui.editor@Move up", "perc.ui.editor@Moving…");

  /**
   * Exact product-sense pins for the unapprove-failure TU corrected by #8993 (mirrors the
   * {@code perc.ui.publish.modern} approval-revocation fix in PR #8987): every locale must
   * convey that approval could not be revoked — never object removal ({@code sv} pre-fix),
   * never the opposite approve operation ({@code te} pre-fix), and never rejection
   * ({@code hi} pre-fix).
   */
  private static final Map<String, Map<String, String>> PINNED_SENSE =
      Map.ofEntries(
          Map.entry(
              "perc.ui.editor@Could not unapprove this item on the incremental queue.",
              Map.ofEntries(
                  Map.entry("ar", "تعذر إلغاء الموافقة على هذا العنصر في قائمة الانتظار المتزايدة."),
                  Map.entry("bn", "ক্রমবর্ধমান সারিতে এই আইটেমটিকে অনুমোদন বাতিল করা যায়নি৷"),
                  Map.entry("de", "Die Genehmigung dieses Elements in der inkrementellen Warteschlange konnte nicht aufgehoben werden."),
                  Map.entry("es", "No se pudo desaprobar este elemento en la cola incremental."),
                  Map.entry("fr", "Impossible de désapprouver cet élément dans la file d'attente incrémentielle."),
                  Map.entry("he", "לא ניתן לבטל את אישור הפריט הזה בתור המצטבר."),
                  Map.entry("hi", "वृद्धिशील कतार पर इस आइटम का अनुमोदन रद्द नहीं किया जा सका."),
                  Map.entry("it", "Impossibile annullare l'approvazione di questo elemento nella coda incrementale."),
                  Map.entry("ja-jp", "増分キュー上のこのアイテムの承認を取り消すことができませんでした。"),
                  Map.entry("lou", "Could pa unapprove sa-a item asou la incremental queue."),
                  Map.entry("nb", "Kunne ikke oppheve godkjenningen av dette elementet i den inkrementelle køen."),
                  Map.entry("nl", "Kan de goedkeuring van dit item in de incrementele wachtrij niet ongedaan maken."),
                  Map.entry("pl", "Nie można cofnąć zatwierdzenia tego elementu w kolejce przyrostowej."),
                  Map.entry("pt", "Não foi possível cancelar a aprovação deste item na fila incremental."),
                  Map.entry("ru", "Не удалось отменить утверждение этого элемента в добавочной очереди."),
                  Map.entry("sv", "Det gick inte att ta bort godkännandet från det här objektet i den inkrementella kön."),
                  Map.entry("te", "పెరుగుతున్న క్యూలో ఈ అంశం నుండి ఆమోదాన్ని తీసివేయడం సాధ్యపడలేదు."),
                  Map.entry("tr", "Bu öğenin artımlı kuyruğundaki onayı iptal edilemedi."),
                  Map.entry("uk", "Не вдалося скасувати схвалення цього елемента в додатковій черзі."),
                  Map.entry("zh-cn", "无法取消批准增量队列上的此项。"),
                  Map.entry("zh-tw", "無法取消批准增量隊列上的此項。"))));

  @Test
  public void editorAMKeys_haveExpectedCount() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSegsByTuid();
    assertEquals(
        EXPECTED_AM_COUNT,
        segsByTuid.size(),
        "perc.ui.editor@ A-M TU count changed (#8888 scope)");
  }

  @Test
  public void editorAMKeys_haveNonBlankTranslationsForShipMatrix() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSegsByTuid();
    assertFalse(segsByTuid.isEmpty(), "Expected perc.ui.editor@ A-M entries in CmsUi.tmx");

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
        "CmsUi.tmx perc.ui.editor@ A-M keys lack ship-matrix translations (#8888): " + offenders);
  }

  @Test
  public void editorAMKeys_preservePlaceholdersInEveryLocale() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSegsByTuid();
    assertFalse(segsByTuid.isEmpty(), "Expected perc.ui.editor@ A-M entries in CmsUi.tmx");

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
              tuid
                  + " ["
                  + lang
                  + "] en="
                  + enTokens
                  + " seg="
                  + segTokens
                  + " text="
                  + seg);
        }
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "CmsUi.tmx perc.ui.editor@ A-M translations drop or invent placeholders (#8888): "
            + offenders);
  }

  /**
   * Embedded-identifier guard: the {@code HTML} literal in {@code Clear HTML} must appear
   * byte-identically with a clean boundary (not glued to surrounding letters/marks) in every
   * ship-matrix locale segment.
   */
  @Test
  public void editorAMKeys_preserveEmbeddedIdentifiersInEveryLocale() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSegsByTuid();
    assertFalse(segsByTuid.isEmpty(), "Expected perc.ui.editor@ A-M entries in CmsUi.tmx");

    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> entry : segsByTuid.entrySet()) {
      String tuid = entry.getKey();
      if (!BACKFILLED_TUIDS.contains(tuid)) {
        continue;
      }
      Map<String, String> segs = entry.getValue();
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
                    + "' (no cleanly bounded occurrence) in: "
                    + seg);
          }
        }
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "CmsUi.tmx perc.ui.editor@ A-M translations rewrote embedded identifiers (#8888): "
            + offenders);
  }

  /**
   * Mutation proof for the boundary-aware guard (sibling #8832/#8833 precedent): glued shapes
   * must be rejected and the same token with a separating space (or punctuation/edge boundary)
   * must be accepted. Codepoints: U+0648 Arabic waw, U+0C24 Telugu ta.
   */
  @Test
  public void embeddedIdentifierBoundary_rejectsGluedFlanksAndAcceptsCleanBoundaries() {
    assertTrue(hasCleanlyBoundedOccurrence("HTML löschen", "HTML"));
    assertTrue(hasCleanlyBoundedOccurrence("(HTML)", "HTML"));
    assertTrue(hasCleanlyBoundedOccurrence("HTML \u0c24\u0c4b", "HTML"));
    assertTrue(hasCleanlyBoundedOccurrence("\u0648 HTML", "HTML"));

    assertFalse(hasCleanlyBoundedOccurrence("HTML\u0c24\u0c4b", "HTML"));
    assertFalse(hasCleanlyBoundedOccurrence("HTML\u0648", "HTML"));
    assertFalse(hasCleanlyBoundedOccurrence("HTMLx", "HTML"));
    assertFalse(hasCleanlyBoundedOccurrence("xHTML", "HTML"));
    assertFalse(hasCleanlyBoundedOccurrence("_HTML", "HTML"));

    assertFalse(hasCleanlyBoundedOccurrence("nothing here", "HTML"));
    assertTrue(
        hasCleanlyBoundedOccurrence("\u0648HTML and HTML.", "HTML"));
  }

  /**
   * Cache-agreement guard (same contract as {@code PSAssemblyAuthMessagesTmxParityTest} for
   * #8833): a re-run of {@code i18n_translate.py} must never write a stale cached segment back
   * over the shipped TMX. Missing cache keys are fine (uncached); disagreements fail.
   */
  @Test
  public void editorAMCache_agreesWithShippedTmx() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSegsByTuid();
    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    Map<String, String> cached = parseFlatJsonStringMap(cacheFile);

    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> entry : segsByTuid.entrySet()) {
      String tuid = entry.getKey();
      if (!BACKFILLED_TUIDS.contains(tuid)) {
        continue;
      }
      Map<String, String> segs = entry.getValue();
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
        "i18n_translate.json cache disagrees with shipped CmsUi.tmx (#8888): " + offenders);
  }

  /** Exact product-sense pins for reviewed domain terms (mutation must fail, #8993). */
  @Test
  public void editorAMKeys_usePinnedProductSenses() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSegsByTuid();
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> pin : PINNED_SENSE.entrySet()) {
      Map<String, String> segs = segsByTuid.get(pin.getKey());
      if (segs == null) {
        offenders.add(pin.getKey() + " missing");
        continue;
      }
      for (Map.Entry<String, String> e : pin.getValue().entrySet()) {
        String actual = segs.get(e.getKey());
        if (!e.getValue().equals(actual)) {
          offenders.add(
              pin.getKey()
                  + " ["
                  + e.getKey()
                  + "] expected="
                  + e.getValue()
                  + " actual="
                  + actual);
        }
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "CmsUi.tmx perc.ui.editor unapprove product-sense pins failed (#8993): " + offenders);
  }

  /**
   * Returns true when {@code seg} contains {@code token} at an occurrence whose immediate
   * neighbours (if any) are not identifier glue: no Unicode letter, number, combining/enclosing
   * mark, or connector punctuation (which includes {@code _}).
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

  private static boolean isInScope(String tuid) {
    if (!tuid.startsWith(EDITOR_PREFIX)) {
      return false;
    }
    String after = tuid.substring(EDITOR_PREFIX.length());
    return !after.isEmpty() && after.charAt(0) >= 'A' && after.charAt(0) <= 'M';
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

  /** Parse a flat JSON {@code {"key": "value", ...}} object (the checked-in string cache). */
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
        case 'u':
          if (pos[0] + 4 > raw.length()) {
            throw new IllegalArgumentException("Truncated unicode escape in cache JSON");
          }
          sb.append((char) Integer.parseInt(raw.substring(pos[0], pos[0] + 4), 16));
          pos[0] += 4;
          break;
        default:
          throw new IllegalArgumentException("Bad escape in cache JSON"); // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #7116, #8833 precedent) — backslash is JSON-escape in test helper message, not OS path; real paths use Paths.get joins
      }
    }
  }

  private static Map<String, Map<String, String>> loadSegsByTuid() throws Exception {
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
    URL url = PSEditorAMMessagesTmxParityTest.class.getResource("/i18n/CmsUi.tmx");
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
