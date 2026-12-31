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
 * 21-locale ship-matrix parity guard for the Editor N-Z slice of {@code perc.ui.editor@} keys in
 * {@code CmsUi.tmx} (issue #8889, parent #4530).
 *
 * <p>On {@code main} prior to #8889, 312 of the 357 {@code perc.ui.editor@} translation units
 * whose key after {@code @} starts with {@code N}-{@code Z} carried no non-English segment at
 * all, and 3 more ({@code Page Summary}, {@code SEO}, {@code Tags And Categories}, lou-only) were partial. This test pins the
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
public class PSEditorNZMessagesTmxParityTest {

  /** Prefix pinned by issue #8889: Content Editor messages in {@code CmsUi.tmx}. */
  private static final String EDITOR_PREFIX = "perc.ui.editor@";

  /**
   * Total {@code perc.ui.editor@} N-Z translation units on {@code main} at #8889 scope,
   * raised 357 -> 358 by the #9266 ship-matrix backfill of the #9212 schedule-refresh key.
   */
  private static final int EXPECTED_NZ_COUNT = 358;

  /** Non-en ship-matrix locales every in-scope {@code <tu>} must cover (issue #8889). */
  private static final List<String> REQUIRED_NON_EN_LOCALES =
      List.of(
          "ar", "bn", "de", "es", "fr", "he", "hi", "it", "ja-jp", "lou", "nb", "nl", "pl", "pt",
          "ru", "sv", "te", "tr", "uk", "zh-cn", "zh-tw");

  /** Message placeholders such as {@code {0}} or {@code {attached}} that must survive. */
  private static final Pattern PLACEHOLDER = Pattern.compile("\\{[^{}]*\\}");

  /**
   * Executable/markup literal embedded in an in-scope source string (the {@code That HTML ...} strings) that
   * translation must never rewrite: surrounded prose translates, {@code HTML} stays
   * byte-identical in every locale.
   */
  private static final List<String> EMBEDDED_IDENTIFIERS = List.of("HTML");

  /**
   * TUs backfilled by #8889 (incomplete on {@code main}: 312 missing all 21 locales,
   * plus partial {@code Page Summary} / {@code SEO} / {@code Tags And Categories}). The cache-agreement and
   * embedded-identifier guards are scoped to this set: the 42 N-Z TUs that were already
   * complete on {@code main} ship authored segments that predate the checked-in cache
   * (e.g. {@code Apply} zh-cn), so a whole-slice cache agreement assertion would fail on
   * pre-existing rows unrelated to this backfill. Completeness and placeholder guards
   * above still cover all 358 N-Z TUs. Issue #9266 adds the #9212 schedule-refresh key
   * backfilled across the ship matrix (with cache entries in lockstep) so it is guarded
   * here too.
   */
  private static final java.util.Set<String> BACKFILLED_TUIDS =
      java.util.Set.of(
          "perc.ui.editor@Name (optional)", "perc.ui.editor@New copy", "perc.ui.editor@New item",
          "perc.ui.editor@New related item", "perc.ui.editor@Newer value", "perc.ui.editor@Next change",
          "perc.ui.editor@No", "perc.ui.editor@No Templates Found",
          "perc.ui.editor@No embargo or expiry dates are scheduled for this item.",
          "perc.ui.editor@No file attached", "perc.ui.editor@No image attached",
          "perc.ui.editor@No pages or assets in this folder.",
          "perc.ui.editor@No prior revisions are available to restore.",
          "perc.ui.editor@No related content for this item.",
          "perc.ui.editor@No revisions are available to promote.", "perc.ui.editor@No selectable categories.",
          "perc.ui.editor@No snippet templates are available for the selected item.",
          "perc.ui.editor@No unsaved changes.", "perc.ui.editor@No workflow comments are recorded for this item.",
          "perc.ui.editor@No workflow transitions are available.", "perc.ui.editor@Nobody is assigned to this item.",
          "perc.ui.editor@Nothing else links to this page.", "perc.ui.editor@Older value",
          "perc.ui.editor@Only a page or asset can be approved onto the incremental queue.",
          "perc.ui.editor@Only a page or asset can be removed from the incremental queue.",
          "perc.ui.editor@Only a page or asset can be unapproved on the incremental queue.", "perc.ui.editor@Open",
          "perc.ui.editor@Open an item from Explorer or Home, or create one from Home → Create.",
          "perc.ui.editor@Open folder", "perc.ui.editor@Opening folder…", "perc.ui.editor@Opening preview…",
          "perc.ui.editor@Optional comment stored with this check-in. Leave blank to check in without a comment.",
          "perc.ui.editor@Override Post Date", "perc.ui.editor@Page Name", "perc.ui.editor@Page Summary",
          "perc.ui.editor@Page Will Appear Published", "perc.ui.editor@Page template", "perc.ui.editor@Pages",
          "perc.ui.editor@Pages that link to this item:", "perc.ui.editor@Pick from folder",
          "perc.ui.editor@Pick one or more pages or assets. Each is attached to the selected slot and the report names every outcome.",
          "perc.ui.editor@Pick two different revisions to compare.", "perc.ui.editor@Preview",
          "perc.ui.editor@Preview is only available for pages and assets.", "perc.ui.editor@Preview opened.",
          "perc.ui.editor@Preview snippet", "perc.ui.editor@Preview template",
          "perc.ui.editor@Preview the last saved revision? Unsaved edits are not included.",
          "perc.ui.editor@Previous change", "perc.ui.editor@Prior revision restored.",
          "perc.ui.editor@Promotable version", "perc.ui.editor@Promote", "perc.ui.editor@Promote revision",
          "perc.ui.editor@Publish", "perc.ui.editor@Publish now",
          "perc.ui.editor@Publish now is only available for pages and assets.",
          "perc.ui.editor@Publish schedule cleared.", "perc.ui.editor@Publish started.",
          "perc.ui.editor@Publish this item now?", "perc.ui.editor@Publishing history", "perc.ui.editor@Publishing…",
          "perc.ui.editor@Recycle", "perc.ui.editor@Recycle is only available while editing an item.",
          "perc.ui.editor@Recycling…", "perc.ui.editor@Reject", "perc.ui.editor@Reject this item",
          "perc.ui.editor@Rejecting…", "perc.ui.editor@Related content",
          "perc.ui.editor@Related item moved to the slot.", "perc.ui.editor@Reload latest and retry save",
          "perc.ui.editor@Remove",
          "perc.ui.editor@Remove approval from this page or asset on the incremental publish queue?",
          "perc.ui.editor@Remove assignee", "perc.ui.editor@Remove from incremental",
          "perc.ui.editor@Remove from staging",
          "perc.ui.editor@Remove from staging is only available for saved pages and assets.",
          "perc.ui.editor@Remove from the incremental queue", "perc.ui.editor@Remove this item from staging?",
          "perc.ui.editor@Remove this page or asset from the incremental publish queue?",
          "perc.ui.editor@Remove was blocked. The item stays on the queue.",
          "perc.ui.editor@Removed from the incremental queue", "perc.ui.editor@Removing from staging…",
          "perc.ui.editor@Removing…", "perc.ui.editor@Rename",
          "perc.ui.editor@Rename is only available while editing an item.", "perc.ui.editor@Renamed",
          "perc.ui.editor@Renaming…", "perc.ui.editor@Restore",
          "perc.ui.editor@Restore a prior revision as the current version. The item is checked in first if you have it checked out.",
          "perc.ui.editor@Restore draft", "perc.ui.editor@Restore prior revision",
          "perc.ui.editor@Restore the selected revision as the current version? Unsaved edits will be lost.",
          "perc.ui.editor@Restoring a field value is only available while editing an item.",
          "perc.ui.editor@Restoring a prior revision is only available while editing an item.",
          "perc.ui.editor@Restoring…", "perc.ui.editor@Retry", "perc.ui.editor@Revert changes",
          "perc.ui.editor@Revert {0}", "perc.ui.editor@Reverted {0}. {1} changed fields remaining.",
          "perc.ui.editor@Review changes", "perc.ui.editor@Review unsaved changes",
          "perc.ui.editor@Reviewing {0} changed fields.", "perc.ui.editor@Revision",
          "perc.ui.editor@Revision comment", "perc.ui.editor@Revision compare controls",
          "perc.ui.editor@Revision history could not be loaded, so compare is unavailable.",
          "perc.ui.editor@Revision promoted.", "perc.ui.editor@Run transition", "perc.ui.editor@Running transition…",
          "perc.ui.editor@SEO", "perc.ui.editor@Save", "perc.ui.editor@Save & close",
          "perc.ui.editor@Save assignees", "perc.ui.editor@Save workflow", "perc.ui.editor@Saved",
          "perc.ui.editor@Saved, but the latest values could not be reloaded. Retry the load to see the current values.",
          "perc.ui.editor@Saving assignees…", "perc.ui.editor@Saving schedule…", "perc.ui.editor@Saving…",
          "perc.ui.editor@Schedule", "perc.ui.editor@Schedule saved.", "perc.ui.editor@Scheduled transitions",
          "perc.ui.editor@Select a choice", "perc.ui.editor@Select a community", "perc.ui.editor@Select a keyword",
          "perc.ui.editor@Select a workflow.", "perc.ui.editor@Select yes or no",
          "perc.ui.editor@Selected for attach", "perc.ui.editor@Set schedule",
          "perc.ui.editor@Show changed fields only", "perc.ui.editor@Show delegation", "perc.ui.editor@Show less",
          "perc.ui.editor@Show revisions", "perc.ui.editor@Show scheduled transitions",
          "perc.ui.editor@Show site impact", "perc.ui.editor@Show word-level changes",
          "perc.ui.editor@Show workflow history", "perc.ui.editor@Show {0} unchanged words", "perc.ui.editor@Site",
          "perc.ui.editor@Site Impact", "perc.ui.editor@Skipped (already picked)", "perc.ui.editor@Slot",
          "perc.ui.editor@Snippet template", "perc.ui.editor@Snippet template updated.", "perc.ui.editor@Stage",
          "perc.ui.editor@Stage is only available for saved pages and assets.", "perc.ui.editor@Stage this item?",
          "perc.ui.editor@Staged file \"{0}\"", "perc.ui.editor@Staging…", "perc.ui.editor@State",
          "perc.ui.editor@Status", "perc.ui.editor@Tags And Categories", "perc.ui.editor@Take down",
          "perc.ui.editor@Take down (unpublish) this item from its site?",
          "perc.ui.editor@Take down is only available for saved pages and assets.", "perc.ui.editor@Taking down…",
          "perc.ui.editor@Template Name", "perc.ui.editor@Templates",
          "perc.ui.editor@That HTML contains a character that cannot be saved.",
          "perc.ui.editor@That HTML contains script or event markup that cannot be saved.",
          "perc.ui.editor@That HTML could not be saved.",
          "perc.ui.editor@That assignee name contains a character that cannot be saved.",
          "perc.ui.editor@That check-in comment contains a character that cannot be saved.",
          "perc.ui.editor@That choice contains a character that cannot be saved.",
          "perc.ui.editor@That choice could not be saved.",
          "perc.ui.editor@That community contains a character that cannot be saved.",
          "perc.ui.editor@That community could not be saved.",
          "perc.ui.editor@That date and time contains a character that cannot be saved.",
          "perc.ui.editor@That date contains a character that cannot be saved.",
          "perc.ui.editor@That date could not be saved.", "perc.ui.editor@That field could not be cleared.",
          "perc.ui.editor@That file could not be uploaded.", "perc.ui.editor@That file is too large to upload.",
          "perc.ui.editor@That file name contains a character that cannot be saved.",
          "perc.ui.editor@That file was not replaced.",
          "perc.ui.editor@That folder already has an item with this name, or the destination is not a folder.",
          "perc.ui.editor@That folder already holds an item with this name.",
          "perc.ui.editor@That folder or content type was not found.",
          "perc.ui.editor@That folder path contains a character that cannot be saved.",
          "perc.ui.editor@That image could not be uploaded.", "perc.ui.editor@That image is too large to upload.",
          "perc.ui.editor@That image name contains a character that cannot be saved.",
          "perc.ui.editor@That image was not replaced.", "perc.ui.editor@That item is already in this slot.",
          "perc.ui.editor@That item is already on this workflow.", "perc.ui.editor@That item or slot was not found.",
          "perc.ui.editor@That keyword contains a character that cannot be saved.",
          "perc.ui.editor@That keyword could not be saved.",
          "perc.ui.editor@That link contains a character that cannot be saved.",
          "perc.ui.editor@That link could not be saved.", "perc.ui.editor@That link target was not found.",
          "perc.ui.editor@That listing name contains a character that cannot be saved.",
          "perc.ui.editor@That long text contains a character that cannot be saved.",
          "perc.ui.editor@That long text could not be saved.",
          "perc.ui.editor@That move is not allowed for this slot.",
          "perc.ui.editor@That name contains a character that cannot be saved.",
          "perc.ui.editor@That number contains a character that cannot be saved.",
          "perc.ui.editor@That number could not be saved.",
          "perc.ui.editor@That number is outside the allowed range.",
          "perc.ui.editor@That related item could not be created. Check the content type, folder, and name.",
          "perc.ui.editor@That related item could not be inserted. Check the item id and slot.",
          "perc.ui.editor@That related item has no snippet template to move.",
          "perc.ui.editor@That related item or template was not found.",
          "perc.ui.editor@That related item was not found.", "perc.ui.editor@That slot is not on this page.",
          "perc.ui.editor@That snippet template is not allowed for this slot.",
          "perc.ui.editor@That table cell contains a character that cannot be saved.",
          "perc.ui.editor@That text contains a character that cannot be saved.",
          "perc.ui.editor@That text could not be saved.",
          "perc.ui.editor@That transition comment contains a character that cannot be saved.",
          "perc.ui.editor@That workflow is not allowed for this item.",
          "perc.ui.editor@That workflow transition could not run because the item state rejected it.",
          "perc.ui.editor@That workflow transition is not allowed for this item.",
          "perc.ui.editor@That workflow transition was rejected.",
          "perc.ui.editor@That yes-no value contains a character that cannot be saved.",
          "perc.ui.editor@That yes-no value could not be saved.",
          "perc.ui.editor@The create request was not valid for this type or folder.",
          "perc.ui.editor@The destination folder was not valid.",
          "perc.ui.editor@The item was created but could not be attached as related.",
          "perc.ui.editor@The publish request was rejected. The item was not published.",
          "perc.ui.editor@The publish schedule still has dates. It was not cleared.",
          "perc.ui.editor@The publish schedule was not cleared.",
          "perc.ui.editor@The schedule was saved, but the workflow and check-out state could not be refreshed. Your changes are preserved; retry the refresh before saving.",
          "perc.ui.editor@These revisions have no field differences.",
          "perc.ui.editor@This content type has no editable text fields.",
          "perc.ui.editor@This field has no file to download.", "perc.ui.editor@This field is required.",
          "perc.ui.editor@This field was not found.",
          "perc.ui.editor@This item cannot be delegated from its current state.",
          "perc.ui.editor@This item cannot be published right now. It was not published.",
          "perc.ui.editor@This item cannot be recycled because it is in use or checked out.",
          "perc.ui.editor@This item could not be queued for incremental publish.",
          "perc.ui.editor@This item could not be removed from the incremental queue.",
          "perc.ui.editor@This item could not be unapproved on the incremental queue.",
          "perc.ui.editor@This item has no scheduled dates.",
          "perc.ui.editor@This item is checked out to another user.",
          "perc.ui.editor@This item is not checked out to you.",
          "perc.ui.editor@This item is not checked out to you. Reorder was not saved.",
          "perc.ui.editor@This item is not checked out, so it cannot be force checked in.",
          "perc.ui.editor@This item is not in a folder, so Explorer was not opened.",
          "perc.ui.editor@This item is not in a folder, so it cannot be renamed here.",
          "perc.ui.editor@This item or revision was not found for compare.",
          "perc.ui.editor@This item or revision was not found.",
          "perc.ui.editor@This item or the destination folder was not found.",
          "perc.ui.editor@This item was not found.",
          "perc.ui.editor@This item was not found. Explorer was not opened.",
          "perc.ui.editor@This item was saved with a newer revision. Reload and try again.",
          "perc.ui.editor@This runs the {0} workflow transition on the open item.",
          "perc.ui.editor@This transition needs ad-hoc assignees. Confirm to run it with the people you chose.",
          "perc.ui.editor@Those assignees were rejected.",
          "perc.ui.editor@Those publish dates are not valid. Correct them and try again.",
          "perc.ui.editor@Those publish dates could not be cleared.", "perc.ui.editor@To revision",
          "perc.ui.editor@Transition", "perc.ui.editor@Transition comment", "perc.ui.editor@Type",
          "perc.ui.editor@Unapprove", "perc.ui.editor@Unapprove from incremental",
          "perc.ui.editor@Unapprove from the incremental queue",
          "perc.ui.editor@Unapprove was blocked. The item stays approved.",
          "perc.ui.editor@Unapproved from the incremental queue", "perc.ui.editor@Unapproving…",
          "perc.ui.editor@Unchanged", "perc.ui.editor@Unsaved changes",
          "perc.ui.editor@Unsaved draft discarded. The form keeps the saved values.",
          "perc.ui.editor@Use newer value", "perc.ui.editor@Use older value", "perc.ui.editor@Use this item",
          "perc.ui.editor@User", "perc.ui.editor@View", "perc.ui.editor@Workflow",
          "perc.ui.editor@Workflow changed.", "perc.ui.editor@Workflow history",
          "perc.ui.editor@Workflow transition completed.", "perc.ui.editor@Yes", "perc.ui.editor@Yes, discard draft",
          "perc.ui.editor@You are not allowed to approve this item onto the incremental queue.",
          "perc.ui.editor@You are not allowed to change the publish schedule.",
          "perc.ui.editor@You are not allowed to change this snippet template.",
          "perc.ui.editor@You are not allowed to check in this item.",
          "perc.ui.editor@You are not allowed to check out this item.",
          "perc.ui.editor@You are not allowed to clear the publish schedule.",
          "perc.ui.editor@You are not allowed to clear this field.",
          "perc.ui.editor@You are not allowed to compare revisions of this item.",
          "perc.ui.editor@You are not allowed to copy this item.",
          "perc.ui.editor@You are not allowed to create an item here.",
          "perc.ui.editor@You are not allowed to download this field.",
          "perc.ui.editor@You are not allowed to force check-in this item.",
          "perc.ui.editor@You are not allowed to insert related content on this item.",
          "perc.ui.editor@You are not allowed to list related content for this item.",
          "perc.ui.editor@You are not allowed to list that folder.",
          "perc.ui.editor@You are not allowed to move this item.",
          "perc.ui.editor@You are not allowed to move this related item.",
          "perc.ui.editor@You are not allowed to open this item's folder.",
          "perc.ui.editor@You are not allowed to publish this item.",
          "perc.ui.editor@You are not allowed to recycle this item.",
          "perc.ui.editor@You are not allowed to remove related content from this item.",
          "perc.ui.editor@You are not allowed to remove this item from the incremental queue.",
          "perc.ui.editor@You are not allowed to rename this item.",
          "perc.ui.editor@You are not allowed to reorder related content on this item.",
          "perc.ui.editor@You are not allowed to restore a revision of this item.",
          "perc.ui.editor@You are not allowed to save that HTML.",
          "perc.ui.editor@You are not allowed to save that choice.",
          "perc.ui.editor@You are not allowed to save that community.",
          "perc.ui.editor@You are not allowed to save that date.",
          "perc.ui.editor@You are not allowed to save that keyword.",
          "perc.ui.editor@You are not allowed to save that long text.",
          "perc.ui.editor@You are not allowed to save that number.",
          "perc.ui.editor@You are not allowed to save that text.",
          "perc.ui.editor@You are not allowed to save that yes-no value.",
          "perc.ui.editor@You are not allowed to unapprove this item on the incremental queue.",
          "perc.ui.editor@You are not allowed to upload a file for this item.",
          "perc.ui.editor@You are not allowed to upload an image for this item.",
          "perc.ui.editor@You are not allowed to use that link target.",
          "perc.ui.editor@You do not have assignee or admin rights to delegate this item.",
          "perc.ui.editor@You have unsaved edits. Save them before leaving?");

  /**
   * Exact product-sense pins for the unapprove-failure TU corrected by #8993 (mirrors the
   * {@code perc.ui.publish.modern} approval-revocation fix in PR #8987): every locale must
   * convey that approval could not be revoked — never the opposite approve operation
   * ({@code te} pre-fix), and never rejection ({@code hi} pre-fix). The already-correct
   * {@code sv} segment is pinned as a guard so it cannot regress to the removal sense.
   *
   * <p>Also pins the zh segments for {@code perc.ui.editor@That community contains a
   * character that cannot be saved.} corrected by #9028 (residual of #9017/#9022): "character"
   * is a text character, so zh-cn uses 字符 and zh-tw uses 字元 (consistent with the #9022
   * "That choice" fix), never 角色 (role/persona) or 拯救 (rescue for "cannot be saved").
   *
   * <p>#9049 (residual of #9028) extends the same pin to ar/bn/hi/ja-jp/te on that TU,
   * aligning each to the text-character/save sense of the sibling {@code That text ...}
   * key: ar حرف not شخصية, bn অক্ষর not চরিত্র, hi वर्ण/सहेजा not चरित्र/बचाया, ja-jp
   * 保存できない文字 not 救えないキャラクター, te అక్షరం not పాత్రను.
   */
  private static final Map<String, Map<String, String>> PINNED_SENSE =
      Map.ofEntries(
          Map.entry(
              "perc.ui.editor@This item could not be unapproved on the incremental queue.",
              Map.ofEntries(
                  Map.entry("ar", "لا يمكن إلغاء الموافقة على هذا العنصر في قائمة الانتظار المتزايدة."),
                  Map.entry("bn", "এই আইটেমটি ক্রমবর্ধমান সারিতে অননুমোদিত হতে পারে না৷"),
                  Map.entry("de", "Die Genehmigung dieses Elements in der inkrementellen Warteschlange konnte nicht aufgehoben werden."),
                  Map.entry("es", "Este elemento no se pudo desaprobar en la cola incremental."),
                  Map.entry("fr", "Cet élément n'a pas pu être désapprouvé dans la file d'attente incrémentielle."),
                  Map.entry("he", "לא ניתן היה לבטל את אישור הפריט בתור ההדרגתי."),
                  Map.entry("hi", "इस आइटम का वृद्धिशील कतार में अनुमोदन रद्द नहीं किया जा सका."),
                  Map.entry("it", "L'approvazione di questo elemento nella coda incrementale non è potuta essere annullata."),
                  Map.entry("ja-jp", "このアイテムは増分キューで承認を解除できませんでした。"),
                  Map.entry("lou", "Sa-a item could pa été unapproved asou la incremental queue."),
                  Map.entry("nb", "Godkjenningen av dette elementet i den inkrementelle køen kunne ikke oppheves."),
                  Map.entry("nl", "De goedkeuring van dit item in de incrementele wachtrij kon niet worden opgeheven."),
                  Map.entry("pl", "Nie można było cofnąć zatwierdzenia tego elementu w kolejce przyrostowej."),
                  Map.entry("pt", "Este item não pôde ter a aprovação removida na fila incremental."),
                  Map.entry("ru", "Не удалось снять утверждение с этого элемента в инкрементной очереди."),
                  Map.entry("sv", "Godkännandet av det här objektet i den inkrementella kön kunde inte ångras."),
                  Map.entry("te", "పెరుగుతున్న క్యూలో ఈ అంశం నుండి ఆమోదాన్ని తీసివేయడం సాధ్యపడలేదు."),
                  Map.entry("tr", "Bu öğenin artımlı kuyruktaki onayı geri çekilemedi."),
                  Map.entry("uk", "Не вдалося скасувати затвердження цього елемента в інкрементній черзі."),
                  Map.entry("zh-cn", "无法在增量队列上取消批准该项目。"),
                  Map.entry("zh-tw", "無法在增量隊列上取消批准該項目。"))),
          Map.entry(
              "perc.ui.editor@That community contains a character that cannot be saved.",
              Map.ofEntries(
                  Map.entry("ar", "يحتوي هذا المجتمع على حرف لا يمكن حفظه."),
                  Map.entry("bn", "সেই সম্প্রদায়টিতে একটি অক্ষর রয়েছে যা সংরক্ষণ করা যাবে না।"),
                  Map.entry("hi", "उस समुदाय में एक ऐसा वर्ण है जिसे सहेजा नहीं जा सकता."),
                  Map.entry("ja-jp", "そのコミュニティには保存できない文字が含まれています。"),
                  Map.entry("te", "ఆ సంఘంలో సేవ్ చేయలేని అక్షరం ఉంది."),
                  Map.entry("zh-cn", "该社区包含无法保存的字符。"),
                  Map.entry("zh-tw", "該社區包含無法保存的字元。"))));

  @Test
  public void editorNZKeys_haveExpectedCount() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSegsByTuid();
    assertEquals(
        EXPECTED_NZ_COUNT,
        segsByTuid.size(),
        "perc.ui.editor@ N-Z TU count changed (#8889 scope)");
  }

  @Test
  public void editorNZKeys_haveNonBlankTranslationsForShipMatrix() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSegsByTuid();
    assertFalse(segsByTuid.isEmpty(), "Expected perc.ui.editor@ N-Z entries in CmsUi.tmx");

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
        "CmsUi.tmx perc.ui.editor@ N-Z keys lack ship-matrix translations (#8889): " + offenders);
  }

  @Test
  public void editorNZKeys_preservePlaceholdersInEveryLocale() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSegsByTuid();
    assertFalse(segsByTuid.isEmpty(), "Expected perc.ui.editor@ N-Z entries in CmsUi.tmx");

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
        "CmsUi.tmx perc.ui.editor@ N-Z translations drop or invent placeholders (#8889): "
            + offenders);
  }

  /**
   * Embedded-identifier guard: the {@code HTML} literal in the {@code That HTML ...} strings must appear
   * byte-identically with a clean boundary (not glued to surrounding letters/marks) in every
   * ship-matrix locale segment.
   */
  @Test
  public void editorNZKeys_preserveEmbeddedIdentifiersInEveryLocale() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSegsByTuid();
    assertFalse(segsByTuid.isEmpty(), "Expected perc.ui.editor@ N-Z entries in CmsUi.tmx");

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
        "CmsUi.tmx perc.ui.editor@ N-Z translations rewrote embedded identifiers (#8889): "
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
  public void editorNZCache_agreesWithShippedTmx() throws Exception {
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
        "i18n_translate.json cache disagrees with shipped CmsUi.tmx (#8889): " + offenders);
  }

  /** Exact product-sense pins for reviewed domain terms (mutation must fail, #8993). */
  @Test
  public void editorNZKeys_usePinnedProductSenses() throws Exception {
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
        "CmsUi.tmx perc.ui.editor product-sense pins failed (#8993, #9028, #9049): "
            + offenders);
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
    return !after.isEmpty() && after.charAt(0) >= 'N' && after.charAt(0) <= 'Z';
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
    URL url = PSEditorNZMessagesTmxParityTest.class.getResource("/i18n/CmsUi.tmx");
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
