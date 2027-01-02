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
 * 21-locale ship-matrix parity guard for the Publish Modern slice of {@code
 * perc.ui.publish.modern@} keys in {@code CmsUi.tmx} (issue #8890, parent #4530).
 *
 * <p>On {@code main} at the #8890 baseline, 293 of the 537 {@code perc.ui.publish.modern@}
 * translation units (all 293 missing all 21 ship-matrix locales) carried no non-English segment.
 * (The issue title states 292; baseline and current main both audit to 293.) This test pins the
 * backfill: every in-scope TU must ship a non-blank segment for {@code en-us} and for each of the
 * 21 ship-matrix non-en locales (same {@code REQUIRED_NON_EN_LOCALES} contract as {@code
 * PSEditorNZMessagesTmxParityTest}), with message placeholders ({@code {0}}, {@code {total}},
 * {@code {saved}}, {@code {loaded}}, {@code {detail}}) preserved exactly, with embedded literals
 * ({@code itemId}, {@code http}, {@code https}) kept byte-identical and cleanly bounded, with the
 * folder-path validation string keeping its {@code /} and {@code ..} literals, and with the
 * shipped segments agreeing with any entry in the checked-in {@code scripts/cache/
 * i18n_translate.json} (cache key {@code sha256(target + "\0" + source)}, same as {@code
 * i18n_translate.cache_key}). {@code zh-tw} segments derive from {@code zh-cn} via OpenCC
 * {@code s2twp} ({@code 釋出}/{@code 專案} normalized to catalog {@code 發布}/{@code 項目});
 * {@code lou} segments come from the offline {@code i18n_lou_draft} seed.
 *
 * <p>Product-sense pins lock the reviewed domain terms: Stage/staging is the publish staging
 * workflow (never theatre stage), Take down uses the pinned #7131 glossary sense (remove from
 * the live site), Publish history is a noun phrase, and Job is the publish job (never employment
 * vacancy).
 */
public class PSPublishModernMessagesTmxParityTest {

  /** Prefix pinned by issue #8890: Publish Modern messages in {@code CmsUi.tmx}. */
  private static final String PREFIX = "perc.ui.publish.modern@";

  /**
   * Total {@code perc.ui.publish.modern@} translation units at #8890 scope (537 -> 536 after the
   * dead {@code Section Coming Soon} TU was removed by #9203).
   */
  private static final int EXPECTED_TOTAL_COUNT = 536;

  /** TUs backfilled by #8890 (incomplete on {@code main}). */
  private static final int EXPECTED_BACKFILL_COUNT = 293;

  /** Non-en ship-matrix locales every in-scope {@code <tu>} must cover (issue #8890). */
  private static final List<String> REQUIRED_NON_EN_LOCALES =
      List.of(
          "ar", "bn", "de", "es", "fr", "he", "hi", "it", "ja-jp", "lou", "nb", "nl", "pl", "pt",
          "ru", "sv", "te", "tr", "uk", "zh-cn", "zh-tw");

  /** Message placeholders such as {@code {0}} or {@code {total}} that must survive. */
  private static final Pattern PLACEHOLDER = Pattern.compile("\\{[^{}]*\\}");

  /**
   * Executable/identifier literals embedded in in-scope source strings that translation must
   * never rewrite: {@code itemId} deep-link parameter, and the {@code http}/{@code https}
   * protocol choices.
   */
  private static final List<String> EMBEDDED_IDENTIFIERS = List.of("itemId", "http", "https");

  /** Tuid whose validation message embeds the path literals {@code /} and {@code ..}. */
  private static final String FOLDER_PATH_TUID =
      "perc.ui.publish.modern@Enter a folder path that starts with / and has no . or .. segments."
          + " An invalid path is not saved";

  /**
   * TUs backfilled by #8890 (incomplete on {@code main}). The cache-agreement and
   * embedded-identifier guards are scoped to this set: the 244 publish.modern TUs that were
   * already complete on {@code main} ship authored segments that predate parts of the checked-in
   * cache, so a whole-namespace cache agreement assertion would fail on pre-existing rows
   * unrelated to this backfill. Completeness and placeholder guards above still cover all 537.
   */
  private static final Set<String> BACKFILLED_TUIDS =
      Set.of(
          "perc.ui.publish.modern@A publish job for this site is already running. Wait for it to finish or stop it before starting another.",
          "perc.ui.publish.modern@A site with that name already exists",
          "perc.ui.publish.modern@Action",
          "perc.ui.publish.modern@Action not available",
          "perc.ui.publish.modern@Additional head content",
          "perc.ui.publish.modern@Additional head content saved",
          "perc.ui.publish.modern@Adjust the status or search filters to see more rows",
          "perc.ui.publish.modern@All",
          "perc.ui.publish.modern@All severities",
          "perc.ui.publish.modern@Approval removed",
          "perc.ui.publish.modern@Approve",
          "perc.ui.publish.modern@Approve this queued item for incremental publish?",
          "perc.ui.publish.modern@Approved",
          "perc.ui.publish.modern@Approved for incremental publish",
          "perc.ui.publish.modern@Asset",
          "perc.ui.publish.modern@Available publishing actions",
          "perc.ui.publish.modern@Base URL",
          "perc.ui.publish.modern@Canonical distribution",
          "perc.ui.publish.modern@Choose a workflow",
          "perc.ui.publish.modern@Choose a workflow from the catalog. An unknown workflow is not saved",
          "perc.ui.publish.modern@Choose a workflow. An empty choice is not saved",
          "perc.ui.publish.modern@Choose http or https. Any other value is not saved",
          "perc.ui.publish.modern@Choose pages or sections. Any other value is not saved",
          "perc.ui.publish.modern@Clear dates",
          "perc.ui.publish.modern@Clear queue",
          "perc.ui.publish.modern@Clear scheduled dates",
          "perc.ui.publish.modern@Clear the incremental queue for this site and server?",
          "perc.ui.publish.modern@Clear the severity filter to see every log line.",
          "perc.ui.publish.modern@Clear the start and end publish dates on these {total} items?",
          "perc.ui.publish.modern@Clear the start and end publish dates on this item?",
          "perc.ui.publish.modern@Cleared {saved} of {total}: {detail}",
          "perc.ui.publish.modern@Comments",
          "perc.ui.publish.modern@Confirm",
          "perc.ui.publish.modern@Confirm Stop Publish Job",
          "perc.ui.publish.modern@Content list name already exists",
          "perc.ui.publish.modern@Copy",
          "perc.ui.publish.modern@Copy Server",
          "perc.ui.publish.modern@Copy location",
          "perc.ui.publish.modern@Copy site",
          "perc.ui.publish.modern@Could not approve the queued item",
          "perc.ui.publish.modern@Could not clear the incremental queue",
          "perc.ui.publish.modern@Could not copy location",
          "perc.ui.publish.modern@Could not copy the site",
          "perc.ui.publish.modern@Could not create the site",
          "perc.ui.publish.modern@Could not delete the site",
          "perc.ui.publish.modern@Could not export the site publish history",
          "perc.ui.publish.modern@Could not load publish history for this site",
          "perc.ui.publish.modern@Could not open this item in the editor",
          "perc.ui.publish.modern@Could not remove approval from the queued item",
          "perc.ui.publish.modern@Could not remove the queued item",
          "perc.ui.publish.modern@Could not rename the site",
          "perc.ui.publish.modern@Could not save the additional head content",
          "perc.ui.publish.modern@Could not save the site base URL",
          "perc.ui.publish.modern@Could not save the site canonical URL replace setting",
          "perc.ui.publish.modern@Could not save the site canonical distribution",
          "perc.ui.publish.modern@Could not save the site default document",
          "perc.ui.publish.modern@Could not save the site default file extension",
          "perc.ui.publish.modern@Could not save the site default workflow",
          "perc.ui.publish.modern@Could not save the site description",
          "perc.ui.publish.modern@Could not save the site folder root",
          "perc.ui.publish.modern@Could not save the site page-based setting",
          "perc.ui.publish.modern@Could not save the site protocol",
          "perc.ui.publish.modern@Create",
          "perc.ui.publish.modern@Create a site, then return here to configure publish servers.",
          "perc.ui.publish.modern@Create site",
          "perc.ui.publish.modern@Days",
          "perc.ui.publish.modern@Default document",
          "perc.ui.publish.modern@Default file extension",
          "perc.ui.publish.modern@Default workflow",
          "perc.ui.publish.modern@Delete",
          "perc.ui.publish.modern@Delete site",
          "perc.ui.publish.modern@Delete this site? This cannot be undone.",
          "perc.ui.publish.modern@Description",
          "perc.ui.publish.modern@Dismiss",
          "perc.ui.publish.modern@Dismiss stale-assembly warning for {0}",
          "perc.ui.publish.modern@Edit additional head content",
          "perc.ui.publish.modern@Edit base URL",
          "perc.ui.publish.modern@Edit canonical URL replace",
          "perc.ui.publish.modern@Edit canonical distribution",
          "perc.ui.publish.modern@Edit default document",
          "perc.ui.publish.modern@Edit default file extension",
          "perc.ui.publish.modern@Edit default workflow",
          "perc.ui.publish.modern@Edit description",
          "perc.ui.publish.modern@Edit folder root",
          "perc.ui.publish.modern@Edit page-based",
          "perc.ui.publish.modern@Edit protocol",
          "perc.ui.publish.modern@Edition name already exists",
          "perc.ui.publish.modern@Enter a default document. An empty value is not saved",
          "perc.ui.publish.modern@Enter a default file extension. An empty value is not saved",
          "perc.ui.publish.modern@Enter a file extension of letters and digits only. An invalid extension is not saved",
          "perc.ui.publish.modern@Enter a folder path that starts with / and has no . or .. segments. An invalid path is not saved",
          "perc.ui.publish.modern@Enter a folder root. An empty path is not saved",
          "perc.ui.publish.modern@Enter a valid site name",
          "perc.ui.publish.modern@Enter an absolute http or https base URL. An empty or invalid URL is not saved",
          "perc.ui.publish.modern@Enter an item id",
          "perc.ui.publish.modern@Error fetching staged item status",
          "perc.ui.publish.modern@Export",
          "perc.ui.publish.modern@Failed",
          "perc.ui.publish.modern@Failures",
          "perc.ui.publish.modern@Failures only (server)",
          "perc.ui.publish.modern@Filter editions",
          "perc.ui.publish.modern@Filter editions by name",
          "perc.ui.publish.modern@Folder root",
          "perc.ui.publish.modern@Get, set, or clear publish and removal dates for a page or asset from this site workspace.",
          "perc.ui.publish.modern@Incremental (with approval)",
          "perc.ui.publish.modern@Incremental preview",
          "perc.ui.publish.modern@Incremental queue cleared",
          "perc.ui.publish.modern@Invalid item id",
          "perc.ui.publish.modern@Invalid schedule dates",
          "perc.ui.publish.modern@Item not found",
          "perc.ui.publish.modern@Item removed from staging.",
          "perc.ui.publish.modern@Item staged.",
          "perc.ui.publish.modern@Item type",
          "perc.ui.publish.modern@Job",
          "perc.ui.publish.modern@Latest status",
          "perc.ui.publish.modern@Load actions",
          "perc.ui.publish.modern@Load dates",
          "perc.ui.publish.modern@Loaded {loaded} of {total}: {detail}",
          "perc.ui.publish.modern@Location copied",
          "perc.ui.publish.modern@Location scheme name already exists",
          "perc.ui.publish.modern@Log lines",
          "perc.ui.publish.modern@Look up a page or asset by item id. Deep-link Status or Logs with itemId.",
          "perc.ui.publish.modern@New delivery server name",
          "perc.ui.publish.modern@No editions match this name.",
          "perc.ui.publish.modern@No history rows match the current filters",
          "perc.ui.publish.modern@No jobs match this edition filter. Clear the filter to see the full list.",
          "perc.ui.publish.modern@No linked pages.",
          "perc.ui.publish.modern@No location to copy",
          "perc.ui.publish.modern@No log lines match this severity filter",
          "perc.ui.publish.modern@No publish history for this site yet",
          "perc.ui.publish.modern@No publish status for this item",
          "perc.ui.publish.modern@No publishing actions for this item",
          "perc.ui.publish.modern@No sites match this search. Clear the filter to see the full list.",
          "perc.ui.publish.modern@No visible history rows to export for this site",
          "perc.ui.publish.modern@Open Logs",
          "perc.ui.publish.modern@Open Status",
          "perc.ui.publish.modern@Open in editor",
          "perc.ui.publish.modern@Page",
          "perc.ui.publish.modern@Page-based",
          "perc.ui.publish.modern@Protocol",
          "perc.ui.publish.modern@Publish Related Items for approval",
          "perc.ui.publish.modern@Publish a selected page or asset now from this site workspace.",
          "perc.ui.publish.modern@Publish date",
          "perc.ui.publish.modern@Publish history",
          "perc.ui.publish.modern@Publish job cannot be stopped",
          "perc.ui.publish.modern@Publish job not found",
          "perc.ui.publish.modern@Publish now started for 1 item",
          "perc.ui.publish.modern@Publish now started for all {total} items",
          "perc.ui.publish.modern@Publish now started.",
          "perc.ui.publish.modern@Publish these {total} items now?",
          "perc.ui.publish.modern@Published {saved} of {total}: {detail}",
          "perc.ui.publish.modern@Publishing context name already exists",
          "perc.ui.publish.modern@Read-only publish status and log lines for one staged item. Looking up status never stages, unstages, publishes, or edits the item.",
          "perc.ui.publish.modern@Reason",
          "perc.ui.publish.modern@Recent publish jobs for this site",
          "perc.ui.publish.modern@Reload history",
          "perc.ui.publish.modern@Removal date",
          "perc.ui.publish.modern@Remove approval from this queued item?",
          "perc.ui.publish.modern@Remove from queue",
          "perc.ui.publish.modern@Remove from staging",
          "perc.ui.publish.modern@Remove this item from staging?",
          "perc.ui.publish.modern@Remove this item from the incremental queue?",
          "perc.ui.publish.modern@Removed from incremental queue",
          "perc.ui.publish.modern@Rename site",
          "perc.ui.publish.modern@Replace rendered location with canonical URL",
          "perc.ui.publish.modern@Retry",
          "perc.ui.publish.modern@Retry failed",
          "perc.ui.publish.modern@Retry this failed publish for the same site and server?",
          "perc.ui.publish.modern@Review failed",
          "perc.ui.publish.modern@Review publish now",
          "perc.ui.publish.modern@Review stage",
          "perc.ui.publish.modern@Review take down",
          "perc.ui.publish.modern@Reviewed {loaded} of {total}: {detail}",
          "perc.ui.publish.modern@Run a publish for this site, then reload history",
          "perc.ui.publish.modern@Save dates",
          "perc.ui.publish.modern@Saved {saved} of {total}: {detail}",
          "perc.ui.publish.modern@Schedule dates loaded for 1 item",
          "perc.ui.publish.modern@Schedule dates loaded for all {total} items",
          "perc.ui.publish.modern@Schedule dates saved",
          "perc.ui.publish.modern@Schedule dates saved for 1 item",
          "perc.ui.publish.modern@Schedule dates saved for all {total} items",
          "perc.ui.publish.modern@Scheduled dates cleared",
          "perc.ui.publish.modern@Scheduled dates cleared for 1 item",
          "perc.ui.publish.modern@Scheduled dates cleared for all {total} items",
          "perc.ui.publish.modern@Search",
          "perc.ui.publish.modern@Selected for approval: {0} of {1}",
          "perc.ui.publish.modern@Separate multiple item ids with commas or spaces to publish them together",
          "perc.ui.publish.modern@Separate multiple item ids with commas or spaces to schedule them together",
          "perc.ui.publish.modern@Separate multiple item ids with commas or spaces to take them down together",
          "perc.ui.publish.modern@Server name is required",
          "perc.ui.publish.modern@Server, job, status",
          "perc.ui.publish.modern@Server-driven actions for the selected page or asset. Unavailable actions are disabled.",
          "perc.ui.publish.modern@Severity",
          "perc.ui.publish.modern@Show",
          "perc.ui.publish.modern@Showing {0} of {1} history rows",
          "perc.ui.publish.modern@Site base URL saved",
          "perc.ui.publish.modern@Site canonical URL replace saved",
          "perc.ui.publish.modern@Site canonical distribution saved",
          "perc.ui.publish.modern@Site default document saved",
          "perc.ui.publish.modern@Site default file extension saved",
          "perc.ui.publish.modern@Site default workflow saved",
          "perc.ui.publish.modern@Site description saved",
          "perc.ui.publish.modern@Site folder root saved",
          "perc.ui.publish.modern@Site name",
          "perc.ui.publish.modern@Site page-based setting saved",
          "perc.ui.publish.modern@Site protocol saved",
          "perc.ui.publish.modern@Sites & servers first — Design and Runtime available when needed.",
          "perc.ui.publish.modern@Some items are still on the incremental queue",
          "perc.ui.publish.modern@Someone else is editing this item",
          "perc.ui.publish.modern@Stage",
          "perc.ui.publish.modern@Stage item",
          "perc.ui.publish.modern@Stage or remove from staging a page or asset from this site workspace.",
          "perc.ui.publish.modern@Stage this item for publish?",
          "perc.ui.publish.modern@Staged item status",
          "perc.ui.publish.modern@Status",
          "perc.ui.publish.modern@Status conflict for this item",
          "perc.ui.publish.modern@Success",
          "perc.ui.publish.modern@Successes",
          "perc.ui.publish.modern@Take down",
          "perc.ui.publish.modern@Take down (unpublish) a page or asset from this site workspace.",
          "perc.ui.publish.modern@Take down failed",
          "perc.ui.publish.modern@Take down started for 1 item",
          "perc.ui.publish.modern@Take down started for all {total} items",
          "perc.ui.publish.modern@Take down started.",
          "perc.ui.publish.modern@Take down these {total} items? Linked pages are listed per item.",
          "perc.ui.publish.modern@Taken down {saved} of {total}: {detail}",
          "perc.ui.publish.modern@Template changes pending",
          "perc.ui.publish.modern@Template {0} changed in this session — republish items to refresh their assembled output.",
          "perc.ui.publish.modern@Template {0} has unsaved changes — publishing now assembles from the last saved template.",
          "perc.ui.publish.modern@The additional head content conflicts with another change",
          "perc.ui.publish.modern@The additional head content was not accepted",
          "perc.ui.publish.modern@The item has no publish or takedown rows yet.",
          "perc.ui.publish.modern@The site base URL conflicts with another change",
          "perc.ui.publish.modern@The site base URL was not accepted",
          "perc.ui.publish.modern@The site canonical URL replace setting conflicts with another change",
          "perc.ui.publish.modern@The site canonical URL replace setting was not accepted",
          "perc.ui.publish.modern@The site canonical distribution conflicts with another change",
          "perc.ui.publish.modern@The site canonical distribution was not accepted",
          "perc.ui.publish.modern@The site default document conflicts with another change",
          "perc.ui.publish.modern@The site default document was not accepted",
          "perc.ui.publish.modern@The site default file extension conflicts with another change",
          "perc.ui.publish.modern@The site default file extension was not accepted",
          "perc.ui.publish.modern@The site default workflow conflicts with another change",
          "perc.ui.publish.modern@The site default workflow was not accepted",
          "perc.ui.publish.modern@The site description conflicts with another change",
          "perc.ui.publish.modern@The site description was not accepted",
          "perc.ui.publish.modern@The site folder root conflicts with another change",
          "perc.ui.publish.modern@The site folder root was not accepted",
          "perc.ui.publish.modern@The site or server was not found",
          "perc.ui.publish.modern@The site page-based setting conflicts with another change",
          "perc.ui.publish.modern@The site page-based setting was not accepted",
          "perc.ui.publish.modern@The site protocol conflicts with another change",
          "perc.ui.publish.modern@The site protocol was not accepted",
          "perc.ui.publish.modern@The site was created but could not be opened",
          "perc.ui.publish.modern@This item is not on the incremental queue",
          "perc.ui.publish.modern@This item was not found",
          "perc.ui.publish.modern@This log row has no content id",
          "perc.ui.publish.modern@This queued item could not be approved",
          "perc.ui.publish.modern@This queued item could not be unapproved",
          "perc.ui.publish.modern@This site could not be deleted because it is still in use",
          "perc.ui.publish.modern@This site was not found",
          "perc.ui.publish.modern@Unapprove",
          "perc.ui.publish.modern@View logs",
          "perc.ui.publish.modern@View status",
          "perc.ui.publish.modern@You are not allowed to approve this queued item",
          "perc.ui.publish.modern@You are not allowed to clear the incremental queue",
          "perc.ui.publish.modern@You are not allowed to copy this site",
          "perc.ui.publish.modern@You are not allowed to create a site",
          "perc.ui.publish.modern@You are not allowed to delete this site",
          "perc.ui.publish.modern@You are not allowed to edit additional head content",
          "perc.ui.publish.modern@You are not allowed to edit the site page-based setting",
          "perc.ui.publish.modern@You are not allowed to edit this site base URL",
          "perc.ui.publish.modern@You are not allowed to edit this site canonical URL replace setting",
          "perc.ui.publish.modern@You are not allowed to edit this site canonical distribution",
          "perc.ui.publish.modern@You are not allowed to edit this site default document",
          "perc.ui.publish.modern@You are not allowed to edit this site default file extension",
          "perc.ui.publish.modern@You are not allowed to edit this site default workflow",
          "perc.ui.publish.modern@You are not allowed to edit this site description",
          "perc.ui.publish.modern@You are not allowed to edit this site folder root",
          "perc.ui.publish.modern@You are not allowed to edit this site protocol",
          "perc.ui.publish.modern@You are not allowed to open this item",
          "perc.ui.publish.modern@You are not allowed to remove approval from this queued item",
          "perc.ui.publish.modern@You are not allowed to remove this queued item",
          "perc.ui.publish.modern@You are not allowed to rename this site",
          "perc.ui.publish.modern@cleared",
          "perc.ui.publish.modern@failures",
          "perc.ui.publish.modern@item details {0}",
          "perc.ui.publish.modern@not published",
          "perc.ui.publish.modern@not taken down",
          "perc.ui.publish.modern@publish started",
          "perc.ui.publish.modern@saved",
          "perc.ui.publish.modern@status, operation, location…",
          "perc.ui.publish.modern@taken down");


  /** Reviewed product-sense pins for the domain terms corrected by #8890. */
  private static final Map<String, Map<String, String>> PINNED_SENSE =
      Map.ofEntries(
      Map.entry(
          "perc.ui.publish.modern@Stage",
          Map.ofEntries(
              Map.entry("ar", "التدريج"),
              Map.entry("bn", "স্টেজিং"),
              Map.entry("de", "Bereitstellen"),
              Map.entry("es", "Staging"),
              Map.entry("fr", "Staging"),
              Map.entry("he", "Staging"),
              Map.entry("hi", "स्टेजिंग करें"),
              Map.entry("it", "Staging"),
              Map.entry("ja-jp", "ステージング"),
              Map.entry("lou", "Stage"),
              Map.entry("nb", "Staging"),
              Map.entry("nl", "Staging"),
              Map.entry("pl", "Staging"),
              Map.entry("pt", "Staging"),
              Map.entry("ru", "Staging"),
              Map.entry("sv", "Staging"),
              Map.entry("te", "స్టేజింగ్"),
              Map.entry("tr", "Staging"),
              Map.entry("uk", "Staging"),
              Map.entry("zh-cn", "暂存"),
              Map.entry("zh-tw", "暫存"))),
      Map.entry(
          "perc.ui.publish.modern@Stage item",
          Map.ofEntries(
              Map.entry("ar", "نقل العنصر إلى التدريج"),
              Map.entry("bn", "আইটেম স্টেজিং করুন"),
              Map.entry("de", "Element bereitstellen"),
              Map.entry("es", "Enviar elemento a staging"),
              Map.entry("fr", "Mettre l'élément en staging"),
              Map.entry("he", "העבר פריט ל-Staging"),
              Map.entry("hi", "आइटम को स्टेजिंग में रखें"),
              Map.entry("it", "Invia elemento allo staging"),
              Map.entry("ja-jp", "アイテムをステージング"),
              Map.entry("lou", "Stage item"),
              Map.entry("nb", "Legg element i staging"),
              Map.entry("nl", "Item naar staging plaatsen"),
              Map.entry("pl", "Wyślij element do staging"),
              Map.entry("pt", "Enviar item para staging"),
              Map.entry("ru", "Поместить элемент в staging"),
              Map.entry("sv", "Skicka objekt till staging"),
              Map.entry("te", "అంశాన్ని స్టేజింగ్‌కు పంపండి"),
              Map.entry("tr", "Öğeyi staging'e gönder"),
              Map.entry("uk", "Помістити елемент у staging"),
              Map.entry("zh-cn", "暂存项目"),
              Map.entry("zh-tw", "暫存項目"))),
      Map.entry(
          "perc.ui.publish.modern@Stage this item for publish?",
          Map.ofEntries(
              Map.entry("ar", "نقل هذا العنصر إلى التدريج للنشر؟"),
              Map.entry("bn", "প্রকাশের জন্য এই আইটেমটি স্টেজিংয়ে পাঠাবেন?"),
              Map.entry("de", "Dieses Element zur Veröffentlichung bereitstellen?"),
              Map.entry("es", "¿Enviar este artículo a staging para publicarlo?"),
              Map.entry("fr", "Mettre cet élément en staging pour publication ?"),
              Map.entry("he", "להעביר פריט זה ל-Staging לפרסום?"),
              Map.entry("hi", "इस आइटम को प्रकाशन के लिए स्टेजिंग में रखें?"),
              Map.entry("it", "Inviare questo elemento in staging per la pubblicazione?"),
              Map.entry("ja-jp", "このアイテムを公開用にステージングしますか?"),
              Map.entry("lou", "Stage sa-a item pou pibliyé?"),
              Map.entry("nb", "Legge dette elementet i staging for publisering?"),
              Map.entry("nl", "Dit item naar staging plaatsen voor publicatie?"),
              Map.entry("pl", "Wysłać ten element do staging w celu publikacji?"),
              Map.entry("pt", "Enviar este item para staging para publicação?"),
              Map.entry("ru", "Поместить этот элемент в staging для публикации?"),
              Map.entry("sv", "Skicka det här objektet till staging för publicering?"),
              Map.entry("te", "ప్రచురణ కోసం ఈ అంశాన్ని స్టేజింగ్‌కు పంపాలా?"),
              Map.entry("tr", "Bu öğe yayın için staging'e gönderilsin mi?"),
              Map.entry("uk", "Помістити цей елемент у staging для публікації?"),
              Map.entry("zh-cn", "暂存此项目以供发布？"),
              Map.entry("zh-tw", "暫存此項目以供發布？"))),
      Map.entry(
          "perc.ui.publish.modern@Staged item status",
          Map.ofEntries(
              Map.entry("ar", "حالة العنصر في التدريج"),
              Map.entry("bn", "স্টেজিং করা আইটেমের স্ট্যাটাস"),
              Map.entry("de", "Status des bereitgestellten Elements"),
              Map.entry("es", "Estado del elemento en staging"),
              Map.entry("fr", "Statut de l'élément en staging"),
              Map.entry("he", "סטטוס פריט ב-Staging"),
              Map.entry("hi", "स्टेजिंग वाले आइटम की स्थिति"),
              Map.entry("it", "Stato dell'elemento in staging"),
              Map.entry("ja-jp", "ステージングされたアイテムのステータス"),
              Map.entry("lou", "Staged item status"),
              Map.entry("nb", "Status for element i staging"),
              Map.entry("nl", "Status van item in staging"),
              Map.entry("pl", "Status elementu w staging"),
              Map.entry("pt", "Status do item em staging"),
              Map.entry("ru", "Статус элемента в staging"),
              Map.entry("sv", "Status för objekt i staging"),
              Map.entry("te", "స్టేజింగ్‌లో ఉన్న అంశం స్థితి"),
              Map.entry("tr", "Staging'deki öğenin durumu"),
              Map.entry("uk", "Статус елемента у staging"),
              Map.entry("zh-cn", "暂存项目状态"),
              Map.entry("zh-tw", "暫存項目狀態"))),
      Map.entry(
          "perc.ui.publish.modern@Remove from staging",
          Map.ofEntries(
              Map.entry("ar", "إزالة من التدريج"),
              Map.entry("bn", "স্টেজিং থেকে সরান"),
              Map.entry("de", "Aus der Bereitstellung entfernen"),
              Map.entry("es", "Quitar del staging"),
              Map.entry("fr", "Retirer du staging"),
              Map.entry("he", "הסר מ-Staging"),
              Map.entry("hi", "स्टेजिंग से हटाएँ"),
              Map.entry("it", "Rimuovi dallo staging"),
              Map.entry("ja-jp", "ステージングから削除"),
              Map.entry("lou", "Wété dépi staging"),
              Map.entry("nb", "Fjern fra staging"),
              Map.entry("nl", "Verwijderen uit staging"),
              Map.entry("pl", "Usuń ze staging"),
              Map.entry("pt", "Remover do staging"),
              Map.entry("ru", "Удалить из staging"),
              Map.entry("sv", "Ta bort från staging"),
              Map.entry("te", "స్టేజింగ్ నుండి తీసివేయండి"),
              Map.entry("tr", "Staging'den kaldır"),
              Map.entry("uk", "Видалити зі staging"),
              Map.entry("zh-cn", "从暂存中删除"),
              Map.entry("zh-tw", "從暫存中刪除"))),
      Map.entry(
          "perc.ui.publish.modern@Take down",
          Map.ofEntries(
              Map.entry("ar", "إلغاء النشر"),
              Map.entry("bn", "অপ্রকাশিত করুন"),
              Map.entry("de", "Zurückziehen"),
              Map.entry("es", "Retirar"),
              Map.entry("fr", "Dépublier"),
              Map.entry("he", "לבטל פרסום"),
              Map.entry("hi", "अप्रकाशित करें"),
              Map.entry("it", "Ritirare"),
              Map.entry("ja-jp", "公開停止"),
              Map.entry("lou", "Take down"),
              Map.entry("nb", "Avpubliser"),
              Map.entry("nl", "Depubliceren"),
              Map.entry("pl", "Wycofać publikację"),
              Map.entry("pt", "Despublicar"),
              Map.entry("ru", "Снять с публикации"),
              Map.entry("sv", "Avpublicera"),
              Map.entry("te", "ప్రచురణ ఉపసంహరించండి"),
              Map.entry("tr", "Yayından kaldır"),
              Map.entry("uk", "Зняти з публікації"),
              Map.entry("zh-cn", "下线"),
              Map.entry("zh-tw", "下線"))),
      Map.entry(
          "perc.ui.publish.modern@Take down failed",
          Map.ofEntries(
              Map.entry("ar", "فشل إلغاء النشر"),
              Map.entry("bn", "অপ্রকাশিত করা ব্যর্থ হয়েছে"),
              Map.entry("de", "Zurückziehen fehlgeschlagen"),
              Map.entry("es", "Error al retirar"),
              Map.entry("fr", "Dépublication a échoué"),
              Map.entry("he", "ביטול פרסום נכשל"),
              Map.entry("hi", "अप्रकाशित करना विफल रहा"),
              Map.entry("it", "Ritiro fallito"),
              Map.entry("ja-jp", "公開停止に失敗しました"),
              Map.entry("lou", "Take down échouvé"),
              Map.entry("nb", "Avpublisering mislyktes"),
              Map.entry("nl", "Depubliceren is mislukt"),
              Map.entry("pl", "Wycofywanie publikacji nie powiodło się"),
              Map.entry("pt", "Despublicação falhou"),
              Map.entry("ru", "Снятие с публикации не удалось"),
              Map.entry("sv", "Avpublicering misslyckades"),
              Map.entry("te", "ప్రచురణ ఉపసంహరణ విఫలమైంది"),
              Map.entry("tr", "Yayından kaldırma başarısız oldu"),
              Map.entry("uk", "Зняття з публікації не вдалося"),
              Map.entry("zh-cn", "下线失败"),
              Map.entry("zh-tw", "下線失敗"))),
      Map.entry(
          "perc.ui.publish.modern@Take down started.",
          Map.ofEntries(
              Map.entry("ar", "بدأ إلغاء النشر."),
              Map.entry("bn", "অপ্রকাশিত করা শুরু হয়েছে।"),
              Map.entry("de", "Zurückziehen gestartet."),
              Map.entry("es", "Retiro iniciado."),
              Map.entry("fr", "Dépublication a commencé."),
              Map.entry("he", "החל ביטול הפרסום."),
              Map.entry("hi", "अप्रकाशित करना शुरू हुआ।"),
              Map.entry("it", "Ritiro avviato."),
              Map.entry("ja-jp", "公開停止を開始しました。"),
              Map.entry("lou", "Take down started."),
              Map.entry("nb", "Avpublisering startet."),
              Map.entry("nl", "Depubliceren gestart."),
              Map.entry("pl", "Rozpoczęto wycofywanie publikacji."),
              Map.entry("pt", "Despublicação iniciada."),
              Map.entry("ru", "Снятие с публикации началось."),
              Map.entry("sv", "Avpublicering startad."),
              Map.entry("te", "ప్రచురణ ఉపసంహరణ ప్రారంభమైంది."),
              Map.entry("tr", "Yayından kaldırma başladı."),
              Map.entry("uk", "Зняття з публікації розпочато."),
              Map.entry("zh-cn", "下线已开始。"),
              Map.entry("zh-tw", "下線已開始。"))),
      Map.entry(
          "perc.ui.publish.modern@Review take down",
          Map.ofEntries(
              Map.entry("ar", "مراجعة إلغاء النشر"),
              Map.entry("bn", "অপ্রকাশিতকরণ পর্যালোচনা করুন"),
              Map.entry("de", "Zurückziehen überprüfen"),
              Map.entry("es", "Revisar retiro"),
              Map.entry("fr", "Vérifier la dépublication"),
              Map.entry("he", "בדוק ביטול פרסום"),
              Map.entry("hi", "अप्रकाशन की समीक्षा करें"),
              Map.entry("it", "Verifica ritiro"),
              Map.entry("ja-jp", "公開停止を確認"),
              Map.entry("lou", "Review take down"),
              Map.entry("nb", "Se gjennom avpublisering"),
              Map.entry("nl", "Depubliceren controleren"),
              Map.entry("pl", "Sprawdź wycofanie publikacji"),
              Map.entry("pt", "Revisar despublicação"),
              Map.entry("ru", "Проверить снятие с публикации"),
              Map.entry("sv", "Granska avpublicering"),
              Map.entry("te", "ప్రచురణ ఉపసంహరణను సమీక్షించండి"),
              Map.entry("tr", "Yayından kaldırmayı incele"),
              Map.entry("uk", "Перевірити зняття з публікації"),
              Map.entry("zh-cn", "检查下线"),
              Map.entry("zh-tw", "檢查下線"))),
      Map.entry(
          "perc.ui.publish.modern@Review stage",
          Map.ofEntries(
              Map.entry("ar", "مراجعة التدريج"),
              Map.entry("bn", "স্টেজিং পর্যালোচনা করুন"),
              Map.entry("de", "Staging überprüfen"),
              Map.entry("es", "Revisar staging"),
              Map.entry("fr", "Vérifier le staging"),
              Map.entry("he", "בדוק Staging"),
              Map.entry("hi", "स्टेजिंग की समीक्षा करें"),
              Map.entry("it", "Verifica staging"),
              Map.entry("ja-jp", "ステージングを確認"),
              Map.entry("lou", "Review stage"),
              Map.entry("nb", "Se gjennom staging"),
              Map.entry("nl", "Staging controleren"),
              Map.entry("pl", "Sprawdź staging"),
              Map.entry("pt", "Revisar staging"),
              Map.entry("ru", "Проверить staging"),
              Map.entry("sv", "Granska staging"),
              Map.entry("te", "స్టేజింగ్‌ను సమీక్షించండి"),
              Map.entry("tr", "Staging'i incele"),
              Map.entry("uk", "Перевірити staging"),
              Map.entry("zh-cn", "检查暂存"),
              Map.entry("zh-tw", "檢查暫存"))),
      Map.entry(
          "perc.ui.publish.modern@Publish history",
          Map.ofEntries(
              Map.entry("ar", "تاريخ النشر"),
              Map.entry("bn", "প্রকাশের ইতিহাস"),
              Map.entry("de", "Veröffentlichungsverlauf"),
              Map.entry("es", "Historial de publicaciones"),
              Map.entry("fr", "Historique de publication"),
              Map.entry("he", "היסטוריית פרסום"),
              Map.entry("hi", "प्रकाशन इतिहास"),
              Map.entry("it", "Cronologia di pubblicazione"),
              Map.entry("ja-jp", "公開履歴"),
              Map.entry("lou", "Pibliyé history"),
              Map.entry("nb", "Publiseringshistorikk"),
              Map.entry("nl", "Publicatiegeschiedenis"),
              Map.entry("pl", "Historia publikacji"),
              Map.entry("pt", "Histórico de publicação"),
              Map.entry("ru", "История публикаций"),
              Map.entry("sv", "Publiceringshistorik"),
              Map.entry("te", "ప్రచురణ చరిత్ర"),
              Map.entry("tr", "Yayın geçmişi"),
              Map.entry("uk", "Історія публікацій"),
              Map.entry("zh-cn", "发布历史"),
              Map.entry("zh-tw", "發布歷史"))),
      Map.entry(
          "perc.ui.publish.modern@Job",
          Map.ofEntries(
              Map.entry("ar", "مهمة"),
              Map.entry("bn", "কাজ"),
              Map.entry("de", "Job"),
              Map.entry("es", "Trabajo"),
              Map.entry("fr", "Tâche"),
              Map.entry("he", "משימה"),
              Map.entry("hi", "कार्य"),
              Map.entry("it", "Attività"),
              Map.entry("ja-jp", "ジョブ"),
              Map.entry("lou", "Job"),
              Map.entry("nb", "Jobb"),
              Map.entry("nl", "Taak"),
              Map.entry("pl", "Zadanie"),
              Map.entry("pt", "Tarefa"),
              Map.entry("ru", "Задание"),
              Map.entry("sv", "Jobb"),
              Map.entry("te", "పని"),
              Map.entry("tr", "İş"),
              Map.entry("uk", "Завдання"),
              Map.entry("zh-cn", "作业"),
              Map.entry("zh-tw", "作業"))),
      Map.entry(
          "perc.ui.publish.modern@Clear dates",
          Map.ofEntries(
              Map.entry("ar", "مسح التواريخ"),
              Map.entry("bn", "তারিখগুলি পরিষ্কার করুন"),
              Map.entry("de", "Daten löschen"),
              Map.entry("es", "Borrar fechas"),
              Map.entry("fr", "Effacer les dates"),
              Map.entry("he", "נקה תאריכים"),
              Map.entry("hi", "तिथियाँ साफ़ करें"),
              Map.entry("it", "Cancella le date"),
              Map.entry("ja-jp", "日付をクリアする"),
              Map.entry("lou", "Netwayé dates"),
              Map.entry("nb", "Tøm datoer"),
              Map.entry("nl", "Data wissen"),
              Map.entry("pl", "Wyczyść daty"),
              Map.entry("pt", "Limpar datas"),
              Map.entry("ru", "Очистить даты"),
              Map.entry("sv", "Rensa datum"),
              Map.entry("te", "తేదీలను క్లియర్ చేయండి"),
              Map.entry("tr", "Tarihleri temizle"),
              Map.entry("uk", "Очистити дати"),
              Map.entry("zh-cn", "清除日期"),
              Map.entry("zh-tw", "清除日期"))),
      Map.entry(
          "perc.ui.publish.modern@Clear scheduled dates",
          Map.ofEntries(
              Map.entry("ar", "مسح التواريخ المجدولة"),
              Map.entry("bn", "নির্ধারিত তারিখ সাফ করুন"),
              Map.entry("de", "Geplante Daten löschen"),
              Map.entry("es", "Borrar fechas programadas"),
              Map.entry("fr", "Effacer les dates programmées"),
              Map.entry("he", "נקה תאריכים מתוכננים"),
              Map.entry("hi", "निर्धारित तिथियां साफ़ करें"),
              Map.entry("it", "Cancella date programmate"),
              Map.entry("ja-jp", "予定日をクリアする"),
              Map.entry("lou", "Netwayé scheduled dates"),
              Map.entry("nb", "Tøm planlagte datoer"),
              Map.entry("nl", "Geplande data wissen"),
              Map.entry("pl", "Wyczyść zaplanowane daty"),
              Map.entry("pt", "Limpar datas agendadas"),
              Map.entry("ru", "Очистить запланированные даты"),
              Map.entry("sv", "Rensa schemalagda datum"),
              Map.entry("te", "షెడ్యూల్ చేసిన తేదీలను క్లియర్ చేయండి"),
              Map.entry("tr", "Planlanan tarihleri temizle"),
              Map.entry("uk", "Очистити заплановані дати"),
              Map.entry("zh-cn", "清除预定日期"),
              Map.entry("zh-tw", "清除預定日期"))),
      Map.entry(
          "perc.ui.publish.modern@Dismiss stale-assembly warning for {0}",
          Map.ofEntries(
              Map.entry("ar", "تجاهل تحذير التجميع القديم لـ {0}"),
              Map.entry("bn", "{0}-এর জন্য পুরনো-অ্যাসেম্বলি সতর্কতা বাদ দিন"),
              Map.entry("de", "Warnung wegen veralteter Assembly für {0} verwerfen"),
              Map.entry("es", "Descartar advertencia de ensamblaje obsoleto para {0}"),
              Map.entry("fr", "Ignorer l'avertissement d'assemblage obsolète pour {0}"),
              Map.entry("he", "בטל את אזהרת ההרכבה המעופשת עבור {0}"),
              Map.entry("hi", "{0} के लिए बासी-असेंबली चेतावनी खारिज करें"),
              Map.entry("it", "Ignora l'avviso di assemblaggio obsoleto per {0}"),
              Map.entry("ja-jp", "{0} の古いアセンブリ警告を閉じる"),
              Map.entry("lou", "Dismiss stale-assembly avètisman pou {0}"),
              Map.entry("nb", "Avvis advarsel om utdatert montering for {0}"),
              Map.entry("nl", "Waarschuwing voor verouderde assemblage voor {0} sluiten"),
              Map.entry("pl", "Odrzuć ostrzeżenie o nieaktualnym montażu dla {0}"),
              Map.entry("pt", "Dispensar aviso de montagem obsoleta para {0}"),
              Map.entry("ru", "Отклонить предупреждение об устаревшей сборке для {0}"),
              Map.entry("sv", "Avfärda varning för inaktuell montering för {0}"),
              Map.entry("te", "{0} కోసం పాత అసెంబ్లీ హెచ్చరికను విస్మరించండి"),
              Map.entry("tr", "{0} için eski montaj uyarısını yoksaymak"),
              Map.entry("uk", "Відхилити попередження про застаріле збирання для {0}"),
              Map.entry("zh-cn", "关闭 {0} 的过时装配警告"),
              Map.entry("zh-tw", "關閉 {0} 的過時裝配警告"))),
      Map.entry(
          "perc.ui.publish.modern@Canonical distribution",
          Map.ofEntries(
              Map.entry("ar", "التوزيع الكنسي"),
              Map.entry("bn", "ক্যানোনিকাল বিতরণ"),
              Map.entry("de", "Kanonische Distribution"),
              Map.entry("es", "Distribución canónica"),
              Map.entry("fr", "Distribution canonique"),
              Map.entry("he", "הפצה קנונית"),
              Map.entry("hi", "विहित वितरण"),
              Map.entry("it", "Distribuzione canonica"),
              Map.entry("ja-jp", "正規配信"),
              Map.entry("lou", "Canonical distribution"),
              Map.entry("nb", "Kanonisk distribusjon"),
              Map.entry("nl", "Canonieke distributie"),
              Map.entry("pl", "Dystrybucja kanoniczna"),
              Map.entry("pt", "Distribuição canônica"),
              Map.entry("ru", "Каноническое распространение"),
              Map.entry("sv", "Kanonisk distribution"),
              Map.entry("te", "కానానికల్ పంపిణీ"),
              Map.entry("tr", "Kanonik dağıtım"),
              Map.entry("uk", "Канонічне розповсюдження"),
              Map.entry("zh-cn", "规范分发"),
              Map.entry("zh-tw", "規範分發"))),
      Map.entry(
          "perc.ui.publish.modern@Edit canonical distribution",
          Map.ofEntries(
              Map.entry("ar", "تحرير التوزيع الأساسي"),
              Map.entry("bn", "ক্যানোনিকাল ডিস্ট্রিবিউশন সম্পাদনা করুন"),
              Map.entry("de", "Kanonische Distribution bearbeiten"),
              Map.entry("es", "Editar distribución canónica"),
              Map.entry("fr", "Modifier la distribution canonique"),
              Map.entry("he", "ערוך הפצה קנונית"),
              Map.entry("hi", "विहित वितरण संपादित करें"),
              Map.entry("it", "Modifica la distribuzione canonica"),
              Map.entry("ja-jp", "正規配信を編集する"),
              Map.entry("lou", "Édité canonical distribution"),
              Map.entry("nb", "Rediger kanonisk distribusjon"),
              Map.entry("nl", "Bewerk canonieke distributie"),
              Map.entry("pl", "Edytuj dystrybucję kanoniczną"),
              Map.entry("pt", "Editar distribuição canônica"),
              Map.entry("ru", "Изменить каноническое распространение"),
              Map.entry("sv", "Redigera kanonisk distribution"),
              Map.entry("te", "కానానికల్ పంపిణీని సవరించండి"),
              Map.entry("tr", "Kanonik dağıtımı düzenle"),
              Map.entry("uk", "Редагувати канонічне розповсюдження"),
              Map.entry("zh-cn", "编辑规范分发"),
              Map.entry("zh-tw", "編輯規範分發"))),
      Map.entry(
          "perc.ui.publish.modern@Site canonical distribution saved",
          Map.ofEntries(
              Map.entry("ar", "تم حفظ التوزيع الأساسي للموقع"),
              Map.entry("bn", "সাইট ক্যানোনিকাল বিতরণ সংরক্ষিত"),
              Map.entry("de", "Kanonische Distribution der Site gespeichert"),
              Map.entry("es", "Distribución canónica del sitio guardada"),
              Map.entry("fr", "Distribution canonique du site enregistrée"),
              Map.entry("he", "ההפצה הקנונית של האתר נשמרה"),
              Map.entry("hi", "साइट विहित वितरण सहेजा गया"),
              Map.entry("it", "Distribuzione canonica del sito salvata"),
              Map.entry("ja-jp", "サイトの正規配信が保存されました"),
              Map.entry("lou", "Sit canonical distribution sové"),
              Map.entry("nb", "Nettstedets kanoniske distribusjon er lagret"),
              Map.entry("nl", "Canonieke distributie van de site opgeslagen"),
              Map.entry("pl", "Zapisano dystrybucję kanoniczną witryny"),
              Map.entry("pt", "Distribuição canônica do site salva"),
              Map.entry("ru", "Каноническое распространение сайта сохранено."),
              Map.entry("sv", "Webbplatsens kanoniska distribution har sparats"),
              Map.entry("te", "సైట్ కానానికల్ పంపిణీ సేవ్ చేయబడింది"),
              Map.entry("tr", "Site standart dağıtımı kaydedildi"),
              Map.entry("uk", "Канонічне розповсюдження сайту збережено"),
              Map.entry("zh-cn", "已保存站点规范分发"),
              Map.entry("zh-tw", "已儲存站點規範分發"))),
      Map.entry(
          "perc.ui.publish.modern@Export",
          Map.ofEntries(
              Map.entry("ar", "تصدير"),
              Map.entry("bn", "এক্সপোর্ট করুন"),
              Map.entry("de", "Exportieren"),
              Map.entry("es", "Exportar"),
              Map.entry("fr", "Exporter"),
              Map.entry("he", "ייצוא"),
              Map.entry("hi", "एक्सपोर्ट करें"),
              Map.entry("it", "Esporta"),
              Map.entry("ja-jp", "エクスポート"),
              Map.entry("lou", "Éksporté"),
              Map.entry("nb", "Eksporter"),
              Map.entry("nl", "Exporteren"),
              Map.entry("pl", "Eksportuj"),
              Map.entry("pt", "Exportar"),
              Map.entry("ru", "Экспорт"),
              Map.entry("sv", "Exportera"),
              Map.entry("te", "ఎక్స్‌పోర్ట్ చేయండి"),
              Map.entry("tr", "Dışa aktar"),
              Map.entry("uk", "Експорт"),
              Map.entry("zh-cn", "导出"),
              Map.entry("zh-tw", "匯出"))),
      Map.entry(
          "perc.ui.publish.modern@Status",
          Map.ofEntries(
              Map.entry("ar", "حالة"),
              Map.entry("bn", "স্ট্যাটাস"),
              Map.entry("de", "Status"),
              Map.entry("es", "Estado"),
              Map.entry("fr", "Statut"),
              Map.entry("he", "סטָטוּס"),
              Map.entry("hi", "स्थिति"),
              Map.entry("it", "Stato"),
              Map.entry("ja-jp", "状態"),
              Map.entry("lou", "Status"),
              Map.entry("nb", "Status"),
              Map.entry("nl", "Status"),
              Map.entry("pl", "Status"),
              Map.entry("pt", "Status"),
              Map.entry("ru", "Статус"),
              Map.entry("sv", "Status"),
              Map.entry("te", "స్థితి"),
              Map.entry("tr", "Durum"),
              Map.entry("uk", "Статус"),
              Map.entry("zh-cn", "状态"),
              Map.entry("zh-tw", "狀態"))),
      Map.entry(
          "perc.ui.publish.modern@Reviewed {loaded} of {total}: {detail}",
          Map.ofEntries(
              Map.entry("ar", "تمت المراجعة {loaded} من {total}: {detail}"),
              Map.entry("bn", "{total} এর {loaded} পর্যালোচনা করা হয়েছে: {detail}"),
              Map.entry("de", "Überprüft {loaded} von {total}: {detail}"),
              Map.entry("es", "Revisado {loaded} de {total}: {detail}"),
              Map.entry("fr", "Vérifié {loaded} sur {total} : {detail}"),
              Map.entry("he", "נבדק {loaded} מתוך {total}: {detail}"),
              Map.entry("hi", "{total} में से {loaded} की समीक्षा की गई: {detail}"),
              Map.entry("it", "Verificato {loaded} di {total}: {detail}"),
              Map.entry("ja-jp", "確認済み {loaded}/{total}: {detail}"),
              Map.entry("lou", "Reviewed {loaded} a {total}: {detail}"),
              Map.entry("nb", "Gjennomgått {loaded} av {total}: {detail}"),
              Map.entry("nl", "Gecontroleerd {loaded} van {total}: {detail}"),
              Map.entry("pl", "Sprawdzono {loaded} z {total}: {detail}"),
              Map.entry("pt", "Verificado {loaded} de {total}: {detail}"),
              Map.entry("ru", "Проверено {loaded} из {total}: {detail}"),
              Map.entry("sv", "Granskade {loaded} av {total}: {detail}"),
              Map.entry("te", "{total}లో {loaded} సమీక్షించబడింది: {detail}"),
              Map.entry("tr", "{total} içinden {loaded} incelendi: {detail}"),
              Map.entry("uk", "Перевірено {loaded} з {total}: {detail}"),
              Map.entry("zh-cn", "已检查 {loaded}/{total}：{detail}"),
              Map.entry("zh-tw", "已檢查 {loaded}/{total}：{detail}"))),
      Map.entry(
          "perc.ui.publish.modern@This queued item could not be unapproved",
          Map.ofEntries(
              Map.entry("ar", "لا يمكن إلغاء الموافقة على هذا العنصر الموجود في قائمة الانتظار"),
              Map.entry("bn", "এই সারিবদ্ধ আইটেমটি অননুমোদিত হতে পারে না৷"),
              Map.entry("de", "Die Genehmigung dieses in der Warteschlange befindlichen Elements konnte nicht aufgehoben werden"),
              Map.entry("es", "Este elemento en cola no se pudo desaprobar"),
              Map.entry("fr", "Cet élément en file d'attente n'a pas pu être désapprouvé"),
              Map.entry("he", "לא ניתן היה לבטל את האישור של פריט זה בתור"),
              Map.entry("hi", "इस कतारबद्ध आइटम का अनुमोदन रद्द नहीं किया जा सका"),
              Map.entry("it", "Impossibile annullare l'approvazione di questo elemento in coda"),
              Map.entry("ja-jp", "このキューに入れられたアイテムの承認を取り消せませんでした"),
              Map.entry("lou", "Sa-a queued item could pa été unapproved"),
              Map.entry("nb", "Godkjenningen av denne varen i kø kunne ikke oppheves"),
              Map.entry("nl", "De goedkeuring van dit item in de wachtrij kan niet worden ingetrokken"),
              Map.entry("pl", "Nie można cofnąć zatwierdzenia tego elementu w kolejce"),
              Map.entry("pt", "Este item na fila não pôde ter a aprovação removida"),
              Map.entry("ru", "Одобрение этого элемента в очереди не может быть отменено."),
              Map.entry("sv", "Det gick inte att ta bort godkännandet från det här köade objektet"),
              Map.entry("te", "ఈ వరుసలో ఉన్న అంశం నుండి ఆమోదాన్ని తీసివేయడం సాధ్యపడలేదు"),
              Map.entry("tr", "Sıraya alınmış bu öğenin onayı kaldırılamaz"),
              Map.entry("uk", "Схвалення цього елемента в черзі неможливо скасувати"),
              Map.entry("zh-cn", "无法取消批准此排队项目"),
              Map.entry("zh-tw", "無法取消批准此排隊項目"))),
      Map.entry(
          "perc.ui.publish.modern@Approval removed",
          Map.ofEntries(
              Map.entry("ar", "تمت إزالة الموافقة"),
              Map.entry("bn", "অনুমোদন সরানো হয়েছে"),
              Map.entry("de", "Genehmigung entfernt"),
              Map.entry("es", "Aprobación eliminada"),
              Map.entry("fr", "Approbation supprimée"),
              Map.entry("he", "האישור הוסר"),
              Map.entry("hi", "अनुमोदन हटा दिया गया"),
              Map.entry("it", "Approvazione rimossa"),
              Map.entry("ja-jp", "承認が取り消されました"),
              Map.entry("lou", "Approval removed"),
              Map.entry("nb", "Godkjenning fjernet"),
              Map.entry("nl", "Goedkeuring verwijderd"),
              Map.entry("pl", "Zatwierdzenie usunięte"),
              Map.entry("pt", "Aprovação removida"),
              Map.entry("ru", "Одобрение удалено"),
              Map.entry("sv", "Godkännandet har tagits bort"),
              Map.entry("te", "ఆమోదం తీసివేయబడింది"),
              Map.entry("tr", "Onay kaldırıldı"),
              Map.entry("uk", "Схвалення видалено"),
              Map.entry("zh-cn", "已移除批准"),
              Map.entry("zh-tw", "已移除批准"))),
      Map.entry(
          "perc.ui.publish.modern@Approved",
          Map.ofEntries(
              Map.entry("ar", "موافقة"),
              Map.entry("bn", "অনুমোদিত"),
              Map.entry("de", "Genehmigt"),
              Map.entry("es", "Aprobado"),
              Map.entry("fr", "Approuvé"),
              Map.entry("he", "מְאוּשָׁר"),
              Map.entry("hi", "अनुमत"),
              Map.entry("it", "Approvato"),
              Map.entry("ja-jp", "承認された"),
              Map.entry("lou", "Aprouvé"),
              Map.entry("nb", "Godkjent"),
              Map.entry("nl", "Goedgekeurd"),
              Map.entry("pl", "Zatwierdzone"),
              Map.entry("pt", "Aprovado"),
              Map.entry("ru", "Одобренный"),
              Map.entry("sv", "Godkänd"),
              Map.entry("te", "ఆమోదించబడింది"),
              Map.entry("tr", "Onaylandı"),
              Map.entry("uk", "Затверджено"),
              Map.entry("zh-cn", "已批准"),
              Map.entry("zh-tw", "已批准"))),
      Map.entry(
          "perc.ui.publish.modern@Show",
          Map.ofEntries(
              Map.entry("ar", "يعرض"),
              Map.entry("bn", "দেখান"),
              Map.entry("de", "Zeigen"),
              Map.entry("es", "Mostrar"),
              Map.entry("fr", "Montrer"),
              Map.entry("he", "לְהַצִיג"),
              Map.entry("hi", "दिखाओ"),
              Map.entry("it", "Mostra"),
              Map.entry("ja-jp", "見せる"),
              Map.entry("lou", "Montre"),
              Map.entry("nb", "Vise"),
              Map.entry("nl", "Show"),
              Map.entry("pl", "Pokazywać"),
              Map.entry("pt", "Mostrar"),
              Map.entry("ru", "Показывать"),
              Map.entry("sv", "Visa"),
              Map.entry("te", "చూపించు"),
              Map.entry("tr", "Göstermek"),
              Map.entry("uk", "Показати"),
              Map.entry("zh-cn", "展示"),
              Map.entry("zh-tw", "展示"))));

  @Test
  public void publishModernKeys_haveExpectedCount() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSegsByTuid();
    assertEquals(
        EXPECTED_TOTAL_COUNT,
        segsByTuid.size(),
        "perc.ui.publish.modern@ TU count changed (#8890 scope)");
  }

  @Test
  public void publishModernBackfill_pinsIncompleteScope() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSegsByTuid();
    assertEquals(
        EXPECTED_BACKFILL_COUNT,
        BACKFILLED_TUIDS.size(),
        "#8890 backfilled TU count pin drifted");
    List<String> missing = new ArrayList<>();
    for (String tuid : BACKFILLED_TUIDS) {
      if (!segsByTuid.containsKey(tuid)) {
        missing.add(tuid);
      }
    }
    assertTrue(missing.isEmpty(), "Pinned #8890 backfilled TUs missing from CmsUi.tmx: " + missing);
  }

  @Test
  public void publishModernKeys_haveNonBlankTranslationsForShipMatrix() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSegsByTuid();
    assertFalse(segsByTuid.isEmpty(), "Expected perc.ui.publish.modern@ entries in CmsUi.tmx");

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
        "CmsUi.tmx perc.ui.publish.modern@ keys lack ship-matrix translations (#8890): "
            + offenders);
  }

  @Test
  public void publishModernKeys_preservePlaceholdersInEveryLocale() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSegsByTuid();
    assertFalse(segsByTuid.isEmpty(), "Expected perc.ui.publish.modern@ entries in CmsUi.tmx");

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
        "CmsUi.tmx perc.ui.publish.modern@ translations drop or invent placeholders (#8890): "
            + offenders);
  }

  /**
   * Embedded-identifier guard: {@code itemId}, {@code http} and {@code https} must appear
   * byte-identically with a clean boundary in every backfilled ship-matrix locale segment.
   */
  @Test
  public void publishModernKeys_preserveEmbeddedIdentifiersInEveryLocale() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSegsByTuid();
    assertFalse(segsByTuid.isEmpty(), "Expected perc.ui.publish.modern@ entries in CmsUi.tmx");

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
        "CmsUi.tmx perc.ui.publish.modern@ translations rewrote embedded identifiers (#8890): "
            + offenders);
  }

  /** Folder-path validation string must keep the {@code /} and {@code ..} literals. */
  @Test
  public void publishModernKeys_preserveFolderPathLiteralsInEveryLocale() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSegsByTuid();
    Map<String, String> segs = segsByTuid.get(FOLDER_PATH_TUID);
    assertNotNull(segs, FOLDER_PATH_TUID + " not found in CmsUi.tmx");
    List<String> offenders = new ArrayList<>();
    for (String lang : REQUIRED_NON_EN_LOCALES) {
      String seg = segs.get(lang);
      if (seg == null || seg.isBlank()) {
        continue;
      }
      if (!seg.contains("/") || !seg.contains("..")) {
        offenders.add(lang + ": " + seg);
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "CmsUi.tmx folder-path validation lost '/' or '..' literals (#8890): " + offenders);
  }

  /** Mutation proof for the boundary-aware guard: glued shapes must be rejected. */
  @Test
  public void embeddedIdentifierBoundary_rejectsGluedFlanksAndAcceptsCleanBoundaries() {
    assertTrue(hasCleanlyBoundedOccurrence("http ou https", "http"));
    assertTrue(hasCleanlyBoundedOccurrence("(itemId)", "itemId"));
    assertTrue(hasCleanlyBoundedOccurrence("itemId \u0c24\u0c4b", "itemId"));
    assertTrue(hasCleanlyBoundedOccurrence("\u0648 http", "http"));

    assertFalse(hasCleanlyBoundedOccurrence("http\u0c24\u0c4b", "http"));
    assertFalse(hasCleanlyBoundedOccurrence("http\u0648", "http"));
    assertFalse(hasCleanlyBoundedOccurrence("httpsx", "https"));
    assertFalse(hasCleanlyBoundedOccurrence("xitemId", "itemId"));
    assertFalse(hasCleanlyBoundedOccurrence("_itemId", "itemId"));
    assertFalse(hasCleanlyBoundedOccurrence("nothing here", "https"));
  }

  /** Exact product-sense pins for reviewed domain terms (mutation must fail). */
  @Test
  public void publishModernKeys_usePinnedProductSenses() throws Exception {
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
              pin.getKey() + " [" + e.getKey() + "] expected=" + e.getValue() + " actual=" + actual);
        }
      }
    }
    assertTrue(offenders.isEmpty(), "CmsUi.tmx publish.modern product-sense pins failed (#8890): "
        + offenders);
  }

  /**
   * Cache-agreement guard: a re-run of {@code i18n_translate.py} must never write a stale cached
   * segment back over the shipped TMX. Missing cache keys are fine (uncached); disagreements
   * fail.
   */
  @Test
  public void publishModernCache_agreesWithShippedTmx() throws Exception {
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
        "i18n_translate.json cache disagrees with shipped CmsUi.tmx (#8890): " + offenders);
  }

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
    return tuid.startsWith(PREFIX);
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
    URL url = PSPublishModernMessagesTmxParityTest.class.getResource("/i18n/CmsUi.tmx");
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
