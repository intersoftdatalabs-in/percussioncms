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
 * 21-locale ship-matrix parity guard for the Publish sub-namespace slice of {@code CmsUi.tmx}
 * (issue #8891, parent #4530): {@code perc.ui.publish.design.editions@},
 * {@code perc.ui.publish.sections.site@}, {@code perc.ui.publish.design.contentLists@},
 * {@code perc.ui.publish.design.contexts@}, {@code perc.ui.publish.design.site@},
 * {@code perc.ui.publish.sections.logs@}, {@code perc.ui.publish.server.editor@},
 * {@code perc.ui.publish.logs.details@}, {@code perc.ui.publish.sections.design@},
 * {@code perc.ui.publishing.history@}, {@code perc.ui.publish.design.deliveryTypes@},
 * {@code perc.ui.publish.title@}, {@code perc.ui.publish.design.siteRoot@},
 * {@code perc.ui.publish.drivers.file@} and {@code perc.ui.publish.view@} keys.
 *
 * <p>On {@code main} at the #8891 baseline, 141 of the 219 in-scope translation units (all
 * 141 missing all 21 ship-matrix locales) carried no non-English segment. (The issue counts
 * {@code perc.ui.publish.sections.site} as 19 incomplete and {@code perc.ui.publish.sections.logs}
 * as 5; baseline and current {@code main} both audit to 18 + 6, netting the same 141.) This
 * test pins the backfill: every in-scope TU must ship a non-blank segment for {@code en-us}
 * and for each of the 21 ship-matrix non-en locales, with message placeholders preserved
 * exactly, with shipped segments agreeing with any entry in the checked-in {@code
 * scripts/cache/i18n_translate.json} (cache key {@code sha256(target + "\0" + source)}, same
 * as {@code i18n_translate.cache_key}), with {@code BackendColumn} kept byte-identical in
 * every locale (it is the server-sent parameter-type literal, not prose), and with the
 * reviewed product-sense pins below. {@code zh-tw} segments derive from {@code zh-cn} via
 * OpenCC {@code s2tw} (catalog normalization); {@code lou} segments come from the offline
 * {@code i18n_lou_draft} seed, reusing shipped {@code lou} segments where the draft leaves
 * English untouched.
 *
 * <p>Product-sense pins lock the reviewed domain terms: Staging is the publish staging
 * workflow (never theatre staging, per the #8890 pins), Legacy is the content-list type
 * label paired with Modern (never the heritage/estate sense), Associate is the verb
 * "link this content list" (never a partner/associate person), and My items uses the
 * catalog item/element sense (never merchandise/articles).
 */
public class PSPublishSubNamespacesMessagesTmxParityTest {

  /** Key prefixes (text before {@code @}) pinned by issue #8891. */
  private static final Set<String> PREFIXES =
      Set.of(
          "perc.ui.publish.design.editions",
          "perc.ui.publish.sections.site",
          "perc.ui.publish.design.contentLists",
          "perc.ui.publish.design.contexts",
          "perc.ui.publish.design.site",
          "perc.ui.publish.sections.logs",
          "perc.ui.publish.server.editor",
          "perc.ui.publish.logs.details",
          "perc.ui.publish.sections.design",
          "perc.ui.publishing.history",
          "perc.ui.publish.design.deliveryTypes",
          "perc.ui.publish.title",
          "perc.ui.publish.design.siteRoot",
          "perc.ui.publish.drivers.file",
          "perc.ui.publish.view");

  /**
   * Total in-scope TUs at #8891 scope (219), plus 35 added by #8950 and 58 added by #9097 JSX
   * externalization.
   */
  private static final int EXPECTED_TOTAL_COUNT = 312;

  /** TUs backfilled by #8891 (incomplete on {@code main}). */
  private static final int EXPECTED_BACKFILL_COUNT = 141;

  /** Non-en ship-matrix locales every in-scope {@code <tu>} must cover (issue #8891). */
  private static final List<String> REQUIRED_NON_EN_LOCALES =
      List.of(
          "ar", "bn", "de", "es", "fr", "he", "hi", "it", "ja-jp", "lou", "nb", "nl", "pl", "pt",
          "ru", "sv", "te", "tr", "uk", "zh-cn", "zh-tw");

  /** Message placeholders such as {@code {0}} that must survive. */
  private static final Pattern PLACEHOLDER = Pattern.compile("\\{[^{}]*\\}");

  /** Server-sent parameter-type literal that must never be transliterated. */
  private static final String BACKEND_COLUMN_TUID = "perc.ui.publish.design.contexts@BackendColumn";

  /**
   * TUs backfilled by #8891 (incomplete on {@code main}). The cache-agreement guard is scoped
   * to this set: the 78 in-scope TUs that were already complete on {@code main} ship authored
   * segments that predate parts of the checked-in cache, so a whole-namespace cache agreement
   * assertion would fail on pre-existing rows unrelated to this backfill. Completeness and
   * placeholder guards still cover all 219.
   */
  private static final Set<String> BACKFILLED_TUIDS =
      Set.of(
          "perc.ui.publish.design.contentLists@Add parameter",
          "perc.ui.publish.design.contentLists@Description",
          "perc.ui.publish.design.contentLists@Edition type",
          "perc.ui.publish.design.contentLists@Expander",
          "perc.ui.publish.design.contentLists@Expander parameters",
          "perc.ui.publish.design.contentLists@Generator",
          "perc.ui.publish.design.contentLists@Generator parameters",
          "perc.ui.publish.design.contentLists@Incremental",
          "perc.ui.publish.design.contentLists@Legacy",
          "perc.ui.publish.design.contentLists@Modern",
          "perc.ui.publish.design.contentLists@Normal",
          "perc.ui.publish.design.contentLists@Parameter name",
          "perc.ui.publish.design.contentLists@Parameter value",
          "perc.ui.publish.design.contentLists@Processing type",
          "perc.ui.publish.design.contentLists@Publish",
          "perc.ui.publish.design.contentLists@Remove parameter",
          "perc.ui.publish.design.contentLists@Type",
          "perc.ui.publish.design.contentLists@Unpublish Then Publish",
          "perc.ui.publish.design.contexts@BackendColumn",
          "perc.ui.publish.design.contexts@Content type id",
          "perc.ui.publish.design.contexts@Context",
          "perc.ui.publish.design.contexts@Description",
          "perc.ui.publish.design.contexts@Location schemes",
          "perc.ui.publish.design.contexts@No publishing contexts",
          "perc.ui.publish.design.contexts@No schemes for this context",
          "perc.ui.publish.design.contexts@Parameter Name",
          "perc.ui.publish.design.contexts@Parameter Value",
          "perc.ui.publish.design.contexts@Publishing context",
          "perc.ui.publish.design.contexts@Scheme Description",
          "perc.ui.publish.design.contexts@Template id",
          "perc.ui.publish.design.contexts@name",
          "perc.ui.publish.design.contexts@value",
          "perc.ui.publish.design.deliveryTypes@Description",
          "perc.ui.publish.design.deliveryTypes@No delivery types",
          "perc.ui.publish.design.editions@Add parameter",
          "perc.ui.publish.design.editions@Add task",
          "perc.ui.publish.design.editions@After edition",
          "perc.ui.publish.design.editions@All editions",
          "perc.ui.publish.design.editions@Assembly context",
          "perc.ui.publish.design.editions@Associate",
          "perc.ui.publish.design.editions@Associated content lists",
          "perc.ui.publish.design.editions@Automatic",
          "perc.ui.publish.design.editions@Before edition",
          "perc.ui.publish.design.editions@Comment",
          "perc.ui.publish.design.editions@Content list is already associated with this edition",
          "perc.ui.publish.design.editions@Content list to associate",
          "perc.ui.publish.design.editions@Continue on failure",
          "perc.ui.publish.design.editions@Copy to site",
          "perc.ui.publish.design.editions@Could not associate the content list",
          "perc.ui.publish.design.editions@Could not change the content list order",
          "perc.ui.publish.design.editions@Could not remove the content list from the edition",
          "perc.ui.publish.design.editions@Could not reorder the edition",
          "perc.ui.publish.design.editions@Could not save the edition task",
          "perc.ui.publish.design.editions@Delivery context",
          "perc.ui.publish.design.editions@Edit task",
          "perc.ui.publish.design.editions@Edition publish server",
          "perc.ui.publish.design.editions@Edition type",
          "perc.ui.publish.design.editions@Extension",
          "perc.ui.publish.design.editions@Extension name",
          "perc.ui.publish.design.editions@Extension name is required",
          "perc.ui.publish.design.editions@Filter editions by schedule",
          "perc.ui.publish.design.editions@Move down",
          "perc.ui.publish.design.editions@Move edition down",
          "perc.ui.publish.design.editions@Move edition up",
          "perc.ui.publish.design.editions@Move this content list down in the edition?",
          "perc.ui.publish.design.editions@Move this content list up in the edition?",
          "perc.ui.publish.design.editions@Move this edition down? Its priority drops by one.",
          "perc.ui.publish.design.editions@Move this edition up? Its priority rises by one.",
          "perc.ui.publish.design.editions@Move up",
          "perc.ui.publish.design.editions@No editions match this search or filter. Clear the search or filter to see the full list.",
          "perc.ui.publish.design.editions@None",
          "perc.ui.publish.design.editions@Normal",
          "perc.ui.publish.design.editions@Parameter name",
          "perc.ui.publish.design.editions@Parameter value",
          "perc.ui.publish.design.editions@Parameters",
          "perc.ui.publish.design.editions@Phase",
          "perc.ui.publish.design.editions@Post-edition tasks",
          "perc.ui.publish.design.editions@Pre-edition tasks",
          "perc.ui.publish.design.editions@Publish server",
          "perc.ui.publish.design.editions@Remove",
          "perc.ui.publish.design.editions@Remove parameter",
          "perc.ui.publish.design.editions@Remove this content list from the edition? The content list itself is not deleted.",
          "perc.ui.publish.design.editions@Remove this edition task? The edition itself is not deleted.",
          "perc.ui.publish.design.editions@Save task",
          "perc.ui.publish.design.editions@Scheduled",
          "perc.ui.publish.design.editions@Search editions",
          "perc.ui.publish.design.editions@Select assembly context (optional)",
          "perc.ui.publish.design.editions@Select content list",
          "perc.ui.publish.design.editions@Select content list and delivery context",
          "perc.ui.publish.design.editions@Select delivery context",
          "perc.ui.publish.design.editions@Site default server",
          "perc.ui.publish.design.editions@Target site",
          "perc.ui.publish.design.editions@Unscheduled",
          "perc.ui.publish.design.site@Context",
          "perc.ui.publish.design.site@Context variables",
          "perc.ui.publish.design.site@Design site",
          "perc.ui.publish.design.site@Property Name",
          "perc.ui.publish.design.site@Property Value",
          "perc.ui.publish.design.site@Property context",
          "perc.ui.publish.design.siteRoot@Empty folder or path not found",
          "perc.ui.publish.drivers.file@Select",
          "perc.ui.publish.logs.details@Elapsed",
          "perc.ui.publish.logs.details@Revision",
          "perc.ui.publish.logs.details@Template",
          "perc.ui.publish.sections.design@Design site",
          "perc.ui.publish.sections.design@No content lists",
          "perc.ui.publish.sections.design@No editions for this site",
          "perc.ui.publish.sections.logs@Confirm purge of {0} log(s)?",
          "perc.ui.publish.sections.logs@Days",
          "perc.ui.publish.sections.logs@Server id",
          "perc.ui.publish.sections.logs@Site id",
          "perc.ui.publish.sections.logs@Site, server, job, status",
          "perc.ui.publish.sections.logs@select log {0}",
          "perc.ui.publish.sections.site@All items",
          "perc.ui.publish.sections.site@All presets",
          "perc.ui.publish.sections.site@Approve related {0}",
          "perc.ui.publish.sections.site@Approved only",
          "perc.ui.publish.sections.site@Failed only",
          "perc.ui.publish.sections.site@Filter queue by approval status",
          "perc.ui.publish.sections.site@Filter queue by preset: my items, failed, or scheduled",
          "perc.ui.publish.sections.site@Id",
          "perc.ui.publish.sections.site@Item",
          "perc.ui.publish.sections.site@My items",
          "perc.ui.publish.sections.site@No queued items match this filter. Show all items to see the full queue.",
          "perc.ui.publish.sections.site@Pending",
          "perc.ui.publish.sections.site@Pending only",
          "perc.ui.publish.sections.site@Scheduled only",
          "perc.ui.publish.sections.site@Select all related items",
          "perc.ui.publish.sections.site@Showing {0} of {1} queued items",
          "perc.ui.publish.sections.site@Your preset choice is remembered on this browser",
          "perc.ui.publish.sections.site@Your sign-in name is unavailable, so My items is empty. Choose another preset to see the queue.",
          "perc.ui.publish.server.editor@Database",
          "perc.ui.publish.server.editor@File",
          "perc.ui.publish.server.editor@Production",
          "perc.ui.publish.server.editor@Server Type",
          "perc.ui.publish.server.editor@Staging",
          "perc.ui.publish.title@Publish Now",
          "perc.ui.publish.title@Stage / Remove From Staging",
          "perc.ui.publish.view@Production",
          "perc.ui.publishing.history@No Publishing History For this item",
          "perc.ui.publishing.history@View History");

  /** Reviewed product-sense pins for the domain terms corrected by #8891. */
  private static final Map<String, Map<String, String>> PINNED_SENSE =
      Map.ofEntries(
      Map.entry(
          "perc.ui.publish.server.editor@Staging",
          Map.ofEntries(
              Map.entry("ar", "التدريج"),
              Map.entry("bn", "স্টেজিং"),
              Map.entry("de", "Staging"),
              Map.entry("es", "Staging"),
              Map.entry("fr", "Staging"),
              Map.entry("he", "Staging"),
              Map.entry("hi", "स्टेजिंग"),
              Map.entry("it", "Staging"),
              Map.entry("ja-jp", "ステージング"),
              Map.entry("lou", "Staging"),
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
          "perc.ui.publish.design.contentLists@Legacy",
          Map.ofEntries(
              Map.entry("ar", "ليغاسي"),
              Map.entry("bn", "লিগ্যাসি"),
              Map.entry("de", "Legacy"),
              Map.entry("es", "Legacy"),
              Map.entry("fr", "Legacy"),
              Map.entry("he", "לגאסי"),
              Map.entry("hi", "लेगेसी"),
              Map.entry("it", "Legacy"),
              Map.entry("ja-jp", "レガシー"),
              Map.entry("lou", "Legacy"),
              Map.entry("nb", "Legacy"),
              Map.entry("nl", "Legacy"),
              Map.entry("pl", "Legacy"),
              Map.entry("pt", "Legacy"),
              Map.entry("ru", "Легаси"),
              Map.entry("sv", "Legacy"),
              Map.entry("te", "లెగసీ"),
              Map.entry("tr", "Legacy"),
              Map.entry("uk", "Легасі"),
              Map.entry("zh-cn", "遗留"),
              Map.entry("zh-tw", "遺留"))),
      Map.entry(
          "perc.ui.publish.title@Stage / Remove From Staging",
          Map.ofEntries(
              Map.entry("ar", "التدريج / إزالة من التدريج"),
              Map.entry("bn", "স্টেজিং / স্টেজিং থেকে সরান"),
              Map.entry("de", "Bereitstellen / Aus der Bereitstellung entfernen"),
              Map.entry("es", "Staging / Quitar del staging"),
              Map.entry("fr", "Staging / Retirer du staging"),
              Map.entry("he", "Staging / הסר מ-Staging"),
              Map.entry("hi", "स्टेजिंग करें / स्टेजिंग से हटाएँ"),
              Map.entry("it", "Staging / Rimuovi dallo staging"),
              Map.entry("ja-jp", "ステージング / ステージングから削除"),
              Map.entry("lou", "Stage / Wété Dépi Staging"),
              Map.entry("nb", "Staging / Fjern fra staging"),
              Map.entry("nl", "Staging / Verwijderen uit staging"),
              Map.entry("pl", "Staging / Usuń ze staging"),
              Map.entry("pt", "Staging / Remover do staging"),
              Map.entry("ru", "Staging / Удалить из staging"),
              Map.entry("sv", "Staging / Ta bort från staging"),
              Map.entry("te", "స్టేజింగ్ / స్టేజింగ్ నుండి తీసివేయండి"),
              Map.entry("tr", "Staging / Staging'den kaldır"),
              Map.entry("uk", "Staging / Видалити зі staging"),
              Map.entry("zh-cn", "暂存 / 从暂存中删除"),
              Map.entry("zh-tw", "暫存 / 從暫存中刪除"))),
      Map.entry(
          "perc.ui.publish.design.editions@Associate",
          Map.ofEntries(
              Map.entry("ar", "اربط"),
              Map.entry("bn", "সংযুক্ত করুন"),
              Map.entry("de", "Assoziieren"),
              Map.entry("es", "Asociar"),
              Map.entry("fr", "Associer"),
              Map.entry("he", "שייך"),
              Map.entry("hi", "संबंद्ध करना"),
              Map.entry("it", "Associa"),
              Map.entry("ja-jp", "関連付け"),
              Map.entry("lou", "Associate"),
              Map.entry("nb", "Knytt til"),
              Map.entry("nl", "Associëren"),
              Map.entry("pl", "Powiąż"),
              Map.entry("pt", "Associar"),
              Map.entry("ru", "Связать"),
              Map.entry("sv", "Associera"),
              Map.entry("te", "అనుబంధించు"),
              Map.entry("tr", "İlişkilendir"),
              Map.entry("uk", "Пов'язати"),
              Map.entry("zh-cn", "关联"),
              Map.entry("zh-tw", "關聯"))),
      Map.entry(
          "perc.ui.publish.sections.site@My items",
          Map.ofEntries(
              Map.entry("ar", "العناصر الخاصة بي"),
              Map.entry("bn", "আমার আইটেম"),
              Map.entry("de", "Meine Elemente"),
              Map.entry("es", "Mis elementos"),
              Map.entry("fr", "Mes éléments"),
              Map.entry("he", "הפריטים שלי"),
              Map.entry("hi", "मेरे आइटम"),
              Map.entry("it", "I miei elementi"),
              Map.entry("ja-jp", "私のアイテム"),
              Map.entry("lou", "Mo items"),
              Map.entry("nb", "Mine elementer"),
              Map.entry("nl", "Mijn items"),
              Map.entry("pl", "Moje elementy"),
              Map.entry("pt", "Meus itens"),
              Map.entry("ru", "Мои элементы"),
              Map.entry("sv", "Mina objekt"),
              Map.entry("te", "నా అంశాలు"),
              Map.entry("tr", "Öğelerim"),
              Map.entry("uk", "Мої елементи"),
              Map.entry("zh-cn", "我的项目"),
              Map.entry("zh-tw", "我的項目"))),
      Map.entry(
          "perc.ui.publish.design.editions@Extension name",
          Map.ofEntries(
              Map.entry("ar", "اسم الامتداد"),
              Map.entry("bn", "এক্সটেনশন নাম"),
              Map.entry("de", "Erweiterungsname"),
              Map.entry("es", "Nombre de la extensión"),
              Map.entry("fr", "Nom de l'extension"),
              Map.entry("he", "שם הרחבה"),
              Map.entry("hi", "एक्सटेंशन नाम"),
              Map.entry("it", "Nome dell'estensione"),
              Map.entry("ja-jp", "拡張機能名"),
              Map.entry("lou", "Extension non"),
              Map.entry("nb", "Navn på utvidelse"),
              Map.entry("nl", "Naam van extensie"),
              Map.entry("pl", "Nazwa rozszerzenia"),
              Map.entry("pt", "Nome da extensão"),
              Map.entry("ru", "Имя расширения"),
              Map.entry("sv", "Tilläggets namn"),
              Map.entry("te", "పొడిగింపు పేరు"),
              Map.entry("tr", "Uzantı adı"),
              Map.entry("uk", "Назва розширення"),
              Map.entry("zh-cn", "扩展名称"),
              Map.entry("zh-tw", "擴展名稱"))),
      Map.entry(
          "perc.ui.publish.design.editions@Could not reorder the edition",
          Map.ofEntries(
              Map.entry("ar", "تعذر إعادة ترتيب الإصدار"),
              Map.entry("bn", "সংস্করণটি পুনর্বিন্যাস করা যায়নি"),
              Map.entry("de", "Die Reihenfolge der Edition konnte nicht geändert werden"),
              Map.entry("es", "No se pudo reordenar la edición."),
              Map.entry("fr", "Impossible de réorganiser l'édition"),
              Map.entry("he", "לא ניתן היה לסדר מחדש את המהדורה"),
              Map.entry("hi", "संस्करण को पुनः व्यवस्थित नहीं किया जा सका"),
              Map.entry("it", "Impossibile riordinare l'edizione"),
              Map.entry("ja-jp", "エディションを並べ替えることができませんでした"),
              Map.entry("lou", "Could pa reorder la edition"),
              Map.entry("nb", "Kunne ikke omorganisere utgaven"),
              Map.entry("nl", "Kan de editie niet opnieuw ordenen"),
              Map.entry("pl", "Nie można zmienić kolejności wydania"),
              Map.entry("pt", "Não foi possível reordenar a edição"),
              Map.entry("ru", "Не удалось изменить порядок издания"),
              Map.entry("sv", "Det gick inte att ändra ordning på utgåvan"),
              Map.entry("te", "ఎడిషన్‌ను మళ్లీ క్రమం చేయలేకపోయింది"),
              Map.entry("tr", "Sürüm yeniden sıralanamadı"),
              Map.entry("uk", "Не вдалося змінити порядок видання"),
              Map.entry("zh-cn", "无法重新排序此版本"),
              Map.entry("zh-tw", "無法重新排序此版本"))),
      Map.entry(
          "perc.ui.publish.design.site@Property context",
          Map.ofEntries(
              Map.entry("ar", "سياق الخاصية"),
              Map.entry("bn", "প্রপার্টি প্রসঙ্গ"),
              Map.entry("de", "Eigenschaftskontext"),
              Map.entry("es", "Contexto de propiedad"),
              Map.entry("fr", "Contexte de la propriété"),
              Map.entry("he", "הקשר המאפיין"),
              Map.entry("hi", "प्रॉपर्टी प्रसंग"),
              Map.entry("it", "Contesto proprietà"),
              Map.entry("ja-jp", "プロパティコンテキスト"),
              Map.entry("lou", "Property context"),
              Map.entry("nb", "Egenskapskontekst"),
              Map.entry("nl", "Eigenschapscontext"),
              Map.entry("pl", "Kontekst właściwości"),
              Map.entry("pt", "Contexto de propriedade"),
              Map.entry("ru", "Контекст свойства"),
              Map.entry("sv", "Egenskapssammanhang"),
              Map.entry("te", "ప్రాపర్టీ సందర్భం"),
              Map.entry("tr", "Özellik bağlamı"),
              Map.entry("uk", "Контекст властивості"),
              Map.entry("zh-cn", "属性上下文"),
              Map.entry("zh-tw", "屬性上下文"))),
      Map.entry(
          "perc.ui.publish.design.site@Property Value",
          Map.ofEntries(
              Map.entry("ar", "قيمة الخاصية"),
              Map.entry("bn", "প্রপার্টির মান"),
              Map.entry("de", "Eigenschaftswert"),
              Map.entry("es", "Valor de la propiedad"),
              Map.entry("fr", "Valeur de la propriété"),
              Map.entry("he", "ערך המאפיין"),
              Map.entry("hi", "प्रॉपर्टी का मान"),
              Map.entry("it", "Valore proprietà"),
              Map.entry("ja-jp", "プロパティ値"),
              Map.entry("lou", "Property Value"),
              Map.entry("nb", "Egenskapsverdi"),
              Map.entry("nl", "Eigenschapswaarde"),
              Map.entry("pl", "Wartość właściwości"),
              Map.entry("pt", "Valor da propriedade"),
              Map.entry("ru", "Значение свойства"),
              Map.entry("sv", "Egenskapsvärde"),
              Map.entry("te", "ప్రాపర్టీ విలువ"),
              Map.entry("tr", "Özellik değeri"),
              Map.entry("uk", "Значення властивості"),
              Map.entry("zh-cn", "属性值"),
              Map.entry("zh-tw", "屬性值"))),
      Map.entry(
          "perc.ui.publish.design.editions@Assembly context",
          Map.ofEntries(
              Map.entry("ar", "سياق التجميع"),
              Map.entry("bn", "অ্যাসেম্বলি প্রসঙ্গ"),
              Map.entry("de", "Assembly-Kontext"),
              Map.entry("es", "Contexto de montaje"),
              Map.entry("fr", "Contexte de l'assemblage"),
              Map.entry("he", "הקשר להרכבה"),
              Map.entry("hi", "असेंबली प्रसंग"),
              Map.entry("it", "Contesto dell'assieme"),
              Map.entry("ja-jp", "アセンブリコンテキスト"),
              Map.entry("lou", "Assembly context"),
              Map.entry("nb", "Monteringskontekst"),
              Map.entry("nl", "Montagecontext"),
              Map.entry("pl", "Kontekst montażu"),
              Map.entry("pt", "Contexto de montagem"),
              Map.entry("ru", "Контекст сборки"),
              Map.entry("sv", "Monteringssammanhang"),
              Map.entry("te", "అసెంబ్లీ సందర్భం"),
              Map.entry("tr", "Montaj bağlamı"),
              Map.entry("uk", "Контекст складання"),
              Map.entry("zh-cn", "装配上下文"),
              Map.entry("zh-tw", "裝配上下文"))),
      Map.entry(
          "perc.ui.publish.design.editions@Select assembly context (optional)",
          Map.ofEntries(
              Map.entry("ar", "حدد سياق التجميع (اختياري)"),
              Map.entry("bn", "অ্যাসেম্বলি প্রসঙ্গ নির্বাচন করুন (ঐচ্ছিক)"),
              Map.entry("de", "Assembly-Kontext auswählen (optional)"),
              Map.entry("es", "Seleccionar contexto de ensamblaje (opcional)"),
              Map.entry("fr", "Sélectionner le contexte d'assemblage (facultatif)"),
              Map.entry("he", "בחר הקשר הרכבה (אופציונלי)"),
              Map.entry("hi", "असेंबली संदर्भ चुनें (वैकल्पिक)"),
              Map.entry("it", "Seleziona il contesto dell'assieme (facoltativo)"),
              Map.entry("ja-jp", "アセンブリコンテキストの選択 (オプション)"),
              Map.entry("lou", "Chwazi assembly context (optional)"),
              Map.entry("nb", "Velg monteringskontekst (valgfritt)"),
              Map.entry("nl", "Selecteer montagecontext (optioneel)"),
              Map.entry("pl", "Wybierz kontekst złożenia (opcjonalnie)"),
              Map.entry("pt", "Selecione o contexto da montagem (opcional)"),
              Map.entry("ru", "Выберите контекст сборки (необязательно)"),
              Map.entry("sv", "Välj monteringskontext (valfritt)"),
              Map.entry("te", "అసెంబ్లీ సందర్భాన్ని ఎంచుకోండి (ఐచ్ఛికం)"),
              Map.entry("tr", "Montaj bağlamı seç (isteğe bağlı)"),
              Map.entry("uk", "Вибрати контекст складання (необов'язково)"),
              Map.entry("zh-cn", "选择装配上下文(可选)"),
              Map.entry("zh-tw", "選擇裝配上下文(可選)"))),
      Map.entry(
          "perc.ui.publish.design.contexts@value",
          Map.ofEntries(
              Map.entry("ar", "قيمة"),
              Map.entry("bn", "মান"),
              Map.entry("de", "Wert"),
              Map.entry("es", "valor"),
              Map.entry("fr", "valeur"),
              Map.entry("he", "עֵרֶך"),
              Map.entry("hi", "मान"),
              Map.entry("it", "valore"),
              Map.entry("ja-jp", "値"),
              Map.entry("lou", "value"),
              Map.entry("nb", "verdi"),
              Map.entry("nl", "waarde"),
              Map.entry("pl", "wartość"),
              Map.entry("pt", "valor"),
              Map.entry("ru", "значение"),
              Map.entry("sv", "värde"),
              Map.entry("te", "విలువ"),
              Map.entry("tr", "değer"),
              Map.entry("uk", "значення"),
              Map.entry("zh-cn", "值"),
              Map.entry("zh-tw", "值"))),
      Map.entry(
          "perc.ui.publish.design.editions@Continue on failure",
          Map.ofEntries(
              Map.entry("ar", "المتابعة عند الفشل"),
              Map.entry("bn", "ব্যর্থ হলে চালিয়ে যান"),
              Map.entry("de", "Bei Fehler fortfahren"),
              Map.entry("es", "Continuar en caso de fallo"),
              Map.entry("fr", "Continuer en cas d'échec"),
              Map.entry("he", "המשך במקרה של כישלון"),
              Map.entry("hi", "विफलता पर जारी रखें"),
              Map.entry("it", "Continua in caso di fallimento"),
              Map.entry("ja-jp", "失敗しても続行"),
              Map.entry("lou", "Kontiné asou échèk"),
              Map.entry("nb", "Fortsett på feil"),
              Map.entry("nl", "Doorgaan bij een fout"),
              Map.entry("pl", "Kontynuuj w przypadku niepowodzenia"),
              Map.entry("pt", "Continuar em caso de falha"),
              Map.entry("ru", "Продолжить в случае неудачи"),
              Map.entry("sv", "Fortsätt vid misslyckande"),
              Map.entry("te", "వైఫల్యంలో కొనసాగించు"),
              Map.entry("tr", "Başarısızlıkta devam et"),
              Map.entry("uk", "Продовжити у разі невдачі"),
              Map.entry("zh-cn", "失败后继续"),
              Map.entry("zh-tw", "失敗後繼續"))),
      Map.entry(
          "perc.ui.publish.server.editor@File",
          Map.ofEntries(
              Map.entry("ar", "ملف"),
              Map.entry("bn", "ফাইল"),
              Map.entry("de", "Datei"),
              Map.entry("es", "Archivo"),
              Map.entry("fr", "Fichier"),
              Map.entry("he", "קוֹבֶץ"),
              Map.entry("hi", "फ़ाइल"),
              Map.entry("it", "File"),
              Map.entry("ja-jp", "ファイル"),
              Map.entry("lou", "Fiché"),
              Map.entry("nb", "Fil"),
              Map.entry("nl", "Bestand"),
              Map.entry("pl", "Plik"),
              Map.entry("pt", "Arquivo"),
              Map.entry("ru", "Файл"),
              Map.entry("sv", "Fil"),
              Map.entry("te", "ఫైల్"),
              Map.entry("tr", "Dosya"),
              Map.entry("uk", "Файл"),
              Map.entry("zh-cn", "文件"),
              Map.entry("zh-tw", "文件"))));

  @Test
  public void publishSubNamespaceKeys_haveExpectedCount() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSegsByTuid();
    assertEquals(
        EXPECTED_TOTAL_COUNT, segsByTuid.size(), "Publish sub-namespace TU count changed (#8891 scope)");
  }

  @Test
  public void publishSubNamespaceBackfill_pinsIncompleteScope() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSegsByTuid();
    assertEquals(
        EXPECTED_BACKFILL_COUNT, BACKFILLED_TUIDS.size(), "#8891 backfilled TU count pin drifted");
    List<String> missing = new ArrayList<>();
    for (String tuid : BACKFILLED_TUIDS) {
      if (!segsByTuid.containsKey(tuid)) {
        missing.add(tuid);
      }
    }
    assertTrue(missing.isEmpty(), "Pinned #8891 backfilled TUs missing from CmsUi.tmx: " + missing);
  }

  @Test
  public void publishSubNamespaceKeys_haveNonBlankTranslationsForShipMatrix() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSegsByTuid();
    assertFalse(segsByTuid.isEmpty(), "Expected Publish sub-namespace entries in CmsUi.tmx");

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
        "CmsUi.tmx Publish sub-namespace keys lack ship-matrix translations (#8891): " + offenders);
  }

  @Test
  public void publishSubNamespaceKeys_preservePlaceholdersInEveryLocale() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSegsByTuid();
    assertFalse(segsByTuid.isEmpty(), "Expected Publish sub-namespace entries in CmsUi.tmx");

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
        "CmsUi.tmx Publish sub-namespace translations drop or invent placeholders (#8891): "
            + offenders);
  }

  /** {@code BackendColumn} is a server-sent type literal; every locale keeps it identical. */
  @Test
  public void backendColumnLiteral_isIdenticalInEveryLocale() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSegsByTuid();
    Map<String, String> segs = segsByTuid.get(BACKEND_COLUMN_TUID);
    assertNotNull(segs, BACKEND_COLUMN_TUID + " not found in CmsUi.tmx");
    List<String> offenders = new ArrayList<>();
    for (String lang : REQUIRED_NON_EN_LOCALES) {
      if (!"BackendColumn".equals(segs.get(lang))) {
        offenders.add(lang + ": " + segs.get(lang));
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "CmsUi.tmx BackendColumn literal was rewritten in some locale (#8891): " + offenders);
  }

  /** Exact product-sense pins for reviewed domain terms (mutation must fail). */
  @Test
  public void publishSubNamespaceKeys_usePinnedProductSenses() throws Exception {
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
    assertTrue(
        offenders.isEmpty(),
        "CmsUi.tmx Publish sub-namespace product-sense pins failed (#8891): " + offenders);
  }

  /**
   * Cache-agreement guard: a re-run of {@code i18n_translate.py} must never write a stale cached
   * segment back over the shipped TMX. Missing cache keys are fine (uncached); disagreements
   * fail.
   */
  @Test
  public void publishSubNamespaceCache_agreesWithShippedTmx() throws Exception {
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
        "i18n_translate.json cache disagrees with shipped CmsUi.tmx (#8891): " + offenders);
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
    int at = tuid.indexOf('@');
    if (at < 0) {
      return false;
    }
    return PREFIXES.contains(tuid.substring(0, at));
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

  /** Parse a flat JSON {{@code {"key": "value", ...}} object (the checked-in string cache). */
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
        && (raw.charAt(pos[0]) == ' ' || raw.charAt(pos[0]) == '\n' || raw.charAt(pos[0]) == '\r'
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
          throw new IllegalArgumentException("Bad escape in cache JSON"); // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #8891, #8890 precedent) — backslash is JSON-escape in test helper message, not OS path; real paths use Paths.get joins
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
    URL url = PSPublishSubNamespacesMessagesTmxParityTest.class.getResource("/i18n/CmsUi.tmx");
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
