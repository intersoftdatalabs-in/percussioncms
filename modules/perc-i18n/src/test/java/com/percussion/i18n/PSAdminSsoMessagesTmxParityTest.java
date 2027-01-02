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
 * 21-locale ship-matrix parity guard for the {@code perc.ui.admin.sso@*} namespace in {@code
 * CmsUi.tmx} (issue #9013, residual of #8978/#8996).
 *
 * <p>The 62 SSO Admin TUs merged by #8996 shipped {@code en-us} + {@code lou} only; the other 20
 * ship-matrix locales were absent. This test pins the #9013 backfill (plus the 7 {@code en-us} +
 * {@code lou} keys externalized after #9013 and backfilled under #9191, and the SAML metadata keys
 * backfilled under #9193 — 7 overlap #9191, net +9 — taking the pin from 74 to 90 TUs — plus the
 * 5 SP encryption keypair keys backfilled under #9272, taking the pin to 95 TUs, plus the 20
 * claim-override/dry-run-preview keys under #9241, taking the pin to 115 TUs, plus the 4 role-sync-mode
 * keys under #9316, taking the pin to 119 TUs, plus the 9 OIDC discovery auto-import keys under
 * #9273, taking the pin to 128 TUs, plus the 6 OIDC authentication-policy keys under #9318,
 * taking the pin to 134 TUs, plus the 14 SAML protocol-option/staged-keypair keys under
 * #9317, taking the pin to 148 TUs, plus the 5 SAML metadata-refresh schedule keys under
 * #9364, taking the pin to 153 TUs, plus the 3 SAML stable-attribute/transient-NameID keys
 * under #9416, taking the pin to 156 TUs, plus the 2 private_key_jwt keys under #9361, taking
 * the pin to 158 TUs, plus the 2 IdP-initiated SSO keys under #9363, taking the pin to 160 TUs, plus the 3 SAML manual-binding / primary-signing-clear keys under
 * #9485, taking the pin to 163 TUs, plus the 5 SP JWKS publication keys under #9512, taking
 * the pin to 168 TUs, plus the front-channel logout endpoint label key under #9563, taking
 * the pin to 169 TUs, plus the 3 display-order keys under #9567, taking the pin to 172 TUs,
 * plus the 2 OIDC private_key_jwt rollover keys under #9659, taking the pin to 174 TUs, plus the
 * 16 configuration bundle export/import keys under #9568, taking the pin to 190 TUs, plus the 6
 * SAML claim-mapping dry-run preview hint/result keys under #9564, taking the pin to 196 TUs,
 * plus the 6 SP keypair promotion keys under #9799, taking the pin to 202 TUs, plus the
 * extended-NameID help key under #9952):
 * every TU in scope must ship
 * a non-blank segment for {@code en-us} and for each of the 21 ship-matrix non-en locales (same
 * {@code REQUIRED_NON_EN_LOCALES} contract as the sibling admin/assembly parity guards), with
 * message placeholders ({@code {0}}) preserved exactly, with embedded executable/identity
 * literals ({@code OpenID Connect}, {@code SAML 2.0}, {@code OIDC}, {@code IdP}, {@code SP},
 * {@code SSO}, {@code CMS}, {@code JIT}, {@code SLO}, {@code Admin}, {@code break-glass},
 * {@code URL}/{@code URLs}, {@code https}, {@code http}, {@code localhost}, and the OIDC
 * {@code prompt} protocol tokens {@code none}/{@code login}/{@code consent}/{@code
 * select_account} from #9318 — client and server accept only those literal tokens, so
 * following localized guidance must yield values that pass validation) kept byte-identical
 * in every locale, with reviewed product-sense pins holding, and with the shipped segments
 * agreeing with the checked-in {@code scripts/cache/i18n_translate.json} entry (cache key
 * {@code sha256(target + "\0" + source)}, same as {@code i18n_translate.cache_key}).
 *
 * <p>{@code zh-tw} derives from {@code zh-cn} via OpenCC {@code s2tw}; {@code lou} is the
 * pre-existing #8996 mirror (identical to {@code en-us}) and is not required to carry a cache
 * entry.
 */
public class PSAdminSsoMessagesTmxParityTest {

  /** Namespace pinned by issue #9013: SSO identity-provider Admin surface in CmsUi.tmx. */
  private static final String SSO_PREFIX = "perc.ui.admin.sso@";

  /** Non-en ship-matrix locales every in-scope TU must cover (issue #9013). */
  private static final List<String> REQUIRED_NON_EN_LOCALES =
      List.of(
          "ar", "bn", "de", "es", "fr", "he", "hi", "it", "ja-jp", "lou", "nb", "nl", "pl", "pt",
          "ru", "sv", "te", "tr", "uk", "zh-cn", "zh-tw");

  /**
   * Total {@code perc.ui.admin.sso@*} translation units in {@code CmsUi.tmx} (74 at #9013, +7 at
   * #9191, +9 net-new at #9193, +5 SP encryption keypair keys at #9272, +20 claim-override and
   * dry-run-preview keys at #9241, +4 role-sync-mode keys at #9316, +9 OIDC discovery auto-import
   * keys at #9273, +6 OIDC authentication-policy keys at #9318, +14 SAML protocol-option/staged-keypair
   * keys at #9317, +5 SAML metadata-refresh schedule keys at #9364, +3 SAML
   * stable-attribute/transient-NameID keys at #9416, +2 private_key_jwt keys at #9361, plus the 2 IdP-initiated SSO keys at #9363, plus the 3 SAML
   * manual-binding/primary-signing-clear keys at #9485, plus the 5 SP JWKS publication keys at
   * #9512, plus the front-channel logout endpoint label key at #9563, plus the 3 display-order
   * keys at #9567, plus the 2 OIDC private_key_jwt rollover keys at #9659, plus the 16
   * configuration bundle export/import keys at #9568, plus the 6 SAML claim-mapping dry-run
   * preview hint/result keys at #9564, plus the 6 SP keypair promotion keys at #9799, plus the
   * 6 provider-scoped active SSO session inspection / kill-switch keys at #9911, plus the
   * extended-NameID help key at #9952; 209 total).
   */
  private static final int EXPECTED_TOTAL_COUNT = 209;

  /** Message placeholders such as {@code {0}} that must survive translation. */
  private static final Pattern PLACEHOLDER = Pattern.compile("\\{[^{}]*\\}");

  /**
   * Technical/product literals that must survive translation verbatim. The OIDC {@code prompt}
   * protocol tokens ({@code none} appears twice in the #9318 guidance string; {@code login},
   * {@code consent}, {@code select_account} once each) are executable literals: the WebUI and
   * {@code SsoIdpConfigAdaptor.cleanPrompt} accept only those exact tokens, so a locale that
   * translates them (e.g. es "ninguno, inicio de sesión, consentimiento") makes its own guidance
   * fail validation.
   */
  private static final List<String> EMBEDDED_LITERALS =
      List.of(
          "OpenID Connect", "break-glass", "localhost", "SAML 2.0", "SLO", "OIDC", "Admin",
          "https", "http", "URL", "CMS", "JIT", "IdP", "SP", "SSO", "none", "login", "consent",
          "select_account");

  /**
   * Reviewed product-sense pins (source en-us -> locale -> expected segment) for the #9013 SSO
   * backfill. Pins the reviewed sense repairs applied after the machine-translation pass
   * (security terminology, "space separated" not outer space, URL/IdP/SP grammar, and secret
   * handling verbs), so a cache/engine re-run cannot regress them.
   */
  private static final Map<String, Map<String, String>> SENSE_PINS =
      Map.ofEntries(
          Map.entry("Add Mapping", Map.ofEntries(Map.entry("de", "Zuordnung hinzufügen"))),
          Map.entry(
              "Hybrid (local passwords remain)",
              Map.ofEntries(
                  Map.entry("de", "Hybrid (lokale Passwörter bleiben erhalten)"),
                  Map.entry("es", "Híbrido (las contraseñas locales permanecen)"),
                  Map.entry("fr", "Hybride (les mots de passe locaux restent)"))),
          Map.entry(
              "Scopes (space separated)",
              Map.ofEntries(
                  Map.entry("de", "Bereiche (durch Leerzeichen getrennt)"),
                  Map.entry("es", "Ámbitos (separados por espacios)"),
                  Map.entry("fr", "Portées (séparées par des espaces)"),
                  Map.entry("hi", "स्कोप (स्पेस से अलग किए गए)"))),
          Map.entry(
              "SSO Identity Providers",
              Map.ofEntries(
                  Map.entry("de", "SSO-Identitätsanbieter"),
                  Map.entry("es", "Proveedores de identidad SSO"),
                  Map.entry("fr", "Fournisseurs d'identité SSO"))),
          Map.entry(
              "SSO Providers",
              Map.ofEntries(
                  Map.entry("de", "SSO-Anbieter"),
                  Map.entry("es", "Proveedores SSO"),
                  Map.entry("fr", "Fournisseurs SSO"))),
          Map.entry(
              "Enabled for sign-in",
              Map.ofEntries(
                  Map.entry("de", "Für die Anmeldung aktiviert"),
                  Map.entry("es", "Habilitado para iniciar sesión"),
                  Map.entry("fr", "Activé pour la connexion"))),
          Map.entry(
              "Provision new users on first SSO sign-in (JIT)",
              Map.ofEntries(
                  Map.entry("de", "Neue Benutzer bei der ersten SSO-Anmeldung bereitstellen (JIT)"),
                  Map.entry(
                      "es", "Aprovisionar nuevos usuarios en el primer inicio de sesión SSO (JIT)"),
                  Map.entry(
                      "fr",
                      "Provisionner de nouveaux utilisateurs lors de la première connexion SSO (JIT)"))),
          Map.entry(
              "Claim Role Mappings",
              Map.ofEntries(Map.entry("de", "Rollenzuordnungen von Ansprüchen"))),
          Map.entry(
              "Client Secret", Map.ofEntries(Map.entry("it", "Segreto client"))),
          Map.entry("Display Name", Map.ofEntries(Map.entry("ja-jp", "表示名"))),
          Map.entry(
              "Provider Type", Map.ofEntries(Map.entry("ru", "Тип провайдера"))),
          // #9039: repaired stray U+061C ARABIC LETTER MARK in the Telugu cell to ZWNJ
          // (U+200C), matching the other Telugu joining suffixes in this namespace.
          // #9191: review-driven repairs on the 7 backfilled keys — bn/hi transliterated the
          // embedded SP literal, hi rendered "client" as customer, and nb/sv kept the English
          // phrase verbatim; pins lock the repaired, sibling-aligned segments.
          Map.entry(
              "Download SP Metadata",
              Map.ofEntries(
                  Map.entry("bn", "SP মেটাডেটা ডাউনলোড করুন"),
                  Map.entry("hi", "SP मेटाडेटा डाउनलोड करें"))),
          Map.entry(
              "Client secret (form body)",
              Map.ofEntries(Map.entry("hi", "क्लाइंट सीक्रेट (फॉर्म बॉडी)"))),
          Map.entry(
              "Live Connectivity Test",
              Map.ofEntries(
                  Map.entry("nb", "Test av live-tilkobling"),
                  Map.entry("sv", "Liveanslutningstest"))),
          Map.entry("Test Live", Map.ofEntries(Map.entry("nb", "Live-test"))),
          Map.entry(
              "Token Endpoint Auth Method",
              Map.ofEntries(Map.entry("nb", "Autentiseringsmetode for tokenendepunkt"))),
          Map.entry(
              "Client secret is required for a new provider.",
              Map.ofEntries(
                  Map.entry(
                      "te",
                      "కొత్త ప్రొవైడర్"
                          + (char) 0x200C
                          + "కు క్లయింట్ సీక్రెట్ అవసరం."))),
          // #9272: bn/hi machine drafts transliterated the embedded SP literal; pins lock the
          // repaired segments that keep the Latin SP token (same repair pattern as #9191).
          Map.entry(
              "SP Encryption Certificate",
              Map.ofEntries(
                  Map.entry("bn", "SP এনক্রিপশন সার্টিফিকেট"),
                  Map.entry("hi", "SP एन्क्रिप्शन प्रमाणपत्र"))),
          Map.entry(
              "SP Encryption Private Key",
              Map.ofEntries(Map.entry("hi", "SP एन्क्रिप्शन निजी कुंजी"))),
          Map.entry(
              "Clear the SP encryption keypair on save",
              Map.ofEntries(
                  Map.entry("hi", "सेव करने पर SP एन्क्रिप्शन कीपेयर साफ़ करें"))),
          // #9316: machine drafts dropped/transliterated the embedded SSO/IdP literals and
          // rendered "authoritative" as authoritarian in Spanish; pins lock the repairs.
          Map.entry(
              "SSO Role Sync Mode",
              Map.ofEntries(
                  Map.entry("hi", "SSO रोल सिंक मोड"),
                  Map.entry("ru", "Режим синхронизации ролей SSO"))),
          Map.entry(
              "Authoritative (mapped roles are revoked when removed at the IdP)",
              Map.ofEntries(
                  Map.entry(
                      "es",
                      "Autoritativo (las funciones asignadas se revocan cuando se eliminan en el IdP)"))),
          // #9317: bn/hi machine drafts transliterated the embedded SP literal and pl/he
          // rendered the IdP literal in words; pins lock the repaired Latin-token segments
          // (same repair pattern as #9191/#9272).
          Map.entry(
              "Force authentication at the IdP (ForceAuthn)",
              Map.ofEntries(Map.entry("pl", "Wymuś uwierzytelnienie u IdP (ForceAuthn)"))),
          Map.entry(
              "Secondary SP Signing Certificate (rollover)",
              Map.ofEntries(Map.entry("bn", "সেকেন্ডারি SP সাইনিং সার্টিফিকেট (রোলওভার)"), Map.entry("hi", "माध्यमिक SP हस्ताक्षर प्रमाणपत्र (रोलओवर)"))),
          Map.entry(
              "Secondary SP Signing Private Key",
              Map.ofEntries(Map.entry("bn", "সেকেন্ডারি SP সাইনিং প্রাইভেট কী"), Map.entry("hi", "सेकेंडरी SP निजी कुंजी पर हस्ताक्षर कर रहे हैं"))),
          Map.entry(
              "Clear the secondary SP signing keypair on save",
              Map.ofEntries(Map.entry("hi", "सेव करने पर द्वितीयक SP साइनिंग कीपेयर साफ़ करें"))),
          Map.entry(
              "Secondary SP Encryption Certificate (rollover)",
              Map.ofEntries(Map.entry("bn", "সেকেন্ডারি SP এনক্রিপশন সার্টিফিকেট (রোলওভার)"), Map.entry("hi", "माध्यमिक SP एन्क्रिप्शन प्रमाणपत्र (रोलओवर)"))),
          Map.entry(
              "Secondary SP Encryption Private Key",
              Map.ofEntries(Map.entry("hi", "माध्यमिक SP एन्क्रिप्शन निजी कुंजी"))),
          Map.entry(
              "Clear the secondary SP encryption keypair on save",
              Map.ofEntries(Map.entry("hi", "सेव करने पर सेकेंडरी SP एन्क्रिप्शन कीपेयर साफ़ करें"))),
          Map.entry(
              "Secondary SP signing certificate and private key must be supplied together, or clear the secondary signing keypair.",
              Map.ofEntries(Map.entry("bn", "সেকেন্ডারি SP সাইনিং সার্টিফিকেট এবং প্রাইভেট কী একসাথে সরবরাহ করতে হবে অথবা সেকেন্ডারি সাইনিং কীপেয়ারটি সাফ করতে হবে।"), Map.entry("hi", "सेकेंडरी SP हस्ताक्षर प्रमाणपत्र और निजी कुंजी एक साथ प्रदान की जानी चाहिए, या सेकेंडरी साइनिंग कुंजी जोड़ी को साफ़ करना चाहिए।"))),
          Map.entry(
              "Secondary SP encryption certificate and private key must be supplied together, or clear the secondary encryption keypair.",
              Map.ofEntries(Map.entry("hi", "द्वितीयक SP एन्क्रिप्शन प्रमाणपत्र और निजी कुंजी एक साथ प्रदान की जानी चाहिए, या द्वितीयक एन्क्रिप्शन कुंजीयुग्म को साफ़ करना चाहिए।"))),
          Map.entry(
              "Secondary SP certificates are published in SP metadata as additional KeyDescriptors so the IdP can trust the new keys before rollover.",
              Map.ofEntries(Map.entry("he", "אישורי SP משניים מתפרסמים במטא נתונים של SP כתיאורי מפתח נוספים כך שה-IdP יכול לסמוך על המפתחות החדשים לפני המעבר."), Map.entry("pl", "Dodatkowe certyfikaty SP są publikowane w metadanych SP jako dodatkowe deskryptory kluczy, dzięki czemu IdP może zaufać nowym kluczom przed przeniesieniem."))),
          // #9363: machine drafts dropped/transliterated the embedded IdP/SP/SSO literals;
          // pins lock the repaired segments that keep the Latin tokens.
          Map.entry(
              "Allow IdP-initiated SSO (unsolicited SAML responses)",
              Map.ofEntries(Map.entry("ar", "السماح بتسجيل الدخول الموحد (SSO) الذي يبدأه IdP (استجابات SAML غير المرغوب فيها)"), Map.entry("fr", "Autoriser le SSO initié par l'IdP (réponses SAML non sollicitées)"), Map.entry("pl", "Zezwalaj na SSO inicjowane przez IdP (niezamówione odpowiedzi SAML)"), Map.entry("ru", "Разрешить SSO, инициированное IdP (незапрошенные ответы SAML)"), Map.entry("tr", "IdP tarafından başlatılan SSO'ya izin ver (istenmeyen SAML yanıtları)"), Map.entry("zh-tw", "允許 IdP 發起的 SSO（未經請求的 SAML 響應）"))),
          Map.entry(
              "Security warning: enabling this accepts SAML assertions sent directly by the IdP without an SP sign-in request (for example from an IdP app tile). Only enable this for a trusted IdP; every assertion is still signature-checked and replay-protected.",
              Map.ofEntries(Map.entry("ar", "تحذير الأمان: يؤدي تمكين هذا إلى قبول تأكيدات SAML المرسلة مباشرة بواسطة IdP دون طلب تسجيل دخول SP (على سبيل المثال من إطار تطبيق IdP). قم بتمكين هذا فقط لـ IdP الموثوق به؛ لا يزال كل تأكيد قيد التحقق من التوقيع ومحميًا من إعادة التشغيل."), Map.entry("bn", "নিরাপত্তা সতর্কতা: এটি সক্ষম করলে IdP দ্বারা সরাসরি SP সাইন-ইন অনুরোধ ছাড়াই পাঠানো SAML দাবী গ্রহণ করা হয় (উদাহরণস্বরূপ একটি IdP অ্যাপ টাইল থেকে)। শুধুমাত্র একটি বিশ্বস্ত IdP-এর জন্য এটি সক্ষম করুন; প্রতিটি দাবী এখনও স্বাক্ষর-চেক করা এবং রিপ্লে-সুরক্ষিত।"), Map.entry("hi", "सुरक्षा चेतावनी: इसे सक्षम करने से SP साइन-इन अनुरोध के बिना IdP द्वारा सीधे भेजे गए एसएएमएल दावे स्वीकार किए जाते हैं (उदाहरण के लिए IdP ऐप टाइल से)। इसे केवल विश्वसनीय IdP के लिए ही सक्षम करें; प्रत्येक दावे की अभी भी हस्ताक्षर-जाँच की गई है और पुनः-संरक्षित किया गया है।"), Map.entry("pl", "Ostrzeżenie dotyczące bezpieczeństwa: włączenie tej opcji akceptuje potwierdzenia SAML wysłane bezpośrednio przez IdP bez żądania logowania się przez SP (na przykład z kafelka aplikacji IdP). Włącz tę opcję tylko dla zaufanego IdP; każde twierdzenie jest nadal sprawdzane pod kątem podpisu i chronione przed ponownym odtwarzaniem."), Map.entry("ru", "Предупреждение системы безопасности: включение этого параметра позволяет принимать утверждения SAML, отправленные непосредственно IdP без запроса на вход SP (например, из плитки приложения IdP). Включайте это только для доверенного IdP; каждое утверждение по-прежнему проверяется сигнатурой и защищено от повторного воспроизведения."), Map.entry("zh-tw", "安全警告：啟用此選項接受 IdP 直接發送的 SAML 斷言，無需 SP 登錄請求（例如來自 IdP 應用程序磁貼）。僅為受信任的 IdP 啟用此功能；每個斷言仍然經過簽名檢查和重放保護。"))),
          // #9485: machine drafts transliterated or dropped the embedded IdP/SSO/SLO/SP
          // literals in the new binding/signing-clear keys; pins lock the Latin-token repairs
          // (same repair pattern as #9191/#9272/#9317).
          Map.entry(
              "IdP SSO Binding",
              Map.ofEntries(
                  Map.entry("bn", "IdP SSO বাইন্ডিং"),
                  Map.entry("hi", "IdP SSO बाइंडिंग"),
                  Map.entry("pl", "Powiązanie SSO u IdP"),
                  Map.entry("ru", "Привязка IdP SSO"),
                  Map.entry("tr", "IdP SSO Bağlaması"))),
          Map.entry(
              "IdP SLO Binding",
              Map.ofEntries(
                  Map.entry("bn", "IdP SLO বাইন্ডিং"),
                  Map.entry("hi", "IdP SLO बाइंडिंग"),
                  Map.entry("pl", "Powiązanie SLO u IdP"))),
          Map.entry(
              "Clear the SP signing keypair on save",
              Map.ofEntries(
                  Map.entry("hi", "सेव करने पर SP साइनिंग कीपेयर साफ़ करें"))));

  @Test
  public void adminSsoKeys_haveExpectedCount() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSsoSegsByTuid();
    assertEquals(
        EXPECTED_TOTAL_COUNT,
        segsByTuid.size(),
        "perc.ui.admin.sso@* TU count changed: update the #9013 parity pin deliberately");
  }

  @Test
  public void adminSsoKeys_haveNonBlankTranslationsForShipMatrix() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSsoSegsByTuid();
    assertFalse(segsByTuid.isEmpty(), "Expected perc.ui.admin.sso@* entries in CmsUi.tmx");
    List<String> gaps = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> entry : segsByTuid.entrySet()) {
      Map<String, String> segs = entry.getValue();
      if (isBlank(segs.get("en-us"))) {
        gaps.add(entry.getKey() + " [en-us]");
      }
      for (String lang : REQUIRED_NON_EN_LOCALES) {
        if (isBlank(segs.get(lang))) {
          gaps.add(entry.getKey() + " [" + lang + "]");
        }
      }
    }
    assertTrue(
        gaps.isEmpty(), "CmsUi.tmx perc.ui.admin.sso TUs missing ship-matrix segments (#9013): " + gaps);
  }

  @Test
  public void adminSsoKeys_preservePlaceholdersInEveryLocale() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSsoSegsByTuid();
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
        "CmsUi.tmx perc.ui.admin.sso translations drop or invent placeholders (#9013): " + offenders);
  }

  /**
   * #9564 SAML claim-mapping preview keys: the protocol token {@code NameID} (and {@code SAML} /
   * {@code JSON} where the source uses them) is a technical identifier administrators match
   * against IdP configuration, so machine translation must never rewrite or drop it. Counts are
   * pinned against the {@code en-us} source in every ship-matrix locale.
   */
  @Test
  public void adminSsoSamlPreviewKeys_preserveProtocolTokensInEveryLocale() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSsoSegsByTuid();
    List<String> newKeys =
        List.of(
            "perc.ui.admin.sso@Sample SAML Attributes JSON",
            "perc.ui.admin.sso@Sample NameID (optional)",
            "perc.ui.admin.sso@Enter sample SAML attributes as a JSON object (attribute name to a"
                + " string or array of strings) and an optional NameID. Preview resolves the user"
                + " name from the stable attribute when configured, otherwise the NameID, and maps"
                + " roles from the listed attributes.",
            "perc.ui.admin.sso@Sample SAML attributes must be a valid JSON object.",
            "perc.ui.admin.sso@Resolved display name",
            "perc.ui.admin.sso@No user name could be resolved from the sample NameID or stable"
                + " attribute.");
    List<String> tokens = List.of("SAML", "JSON", "NameID");
    List<String> offenders = new ArrayList<>();
    for (String tuid : newKeys) {
      Map<String, String> segs = segsByTuid.get(tuid);
      if (segs == null) {
        offenders.add(tuid + " missing");
        continue;
      }
      String en = segs.get("en-us");
      if (en == null || en.isBlank()) {
        offenders.add(tuid + " [en-us] blank");
        continue;
      }
      for (String token : tokens) {
        int expected = countOccurrences(en, token);
        if (expected == 0) {
          continue;
        }
        for (String lang : REQUIRED_NON_EN_LOCALES) {
          String seg = segs.get(lang);
          if (seg == null || seg.isBlank()) {
            continue;
          }
          if (countOccurrences(seg, token) != expected) {
            offenders.add(
                tuid + " [" + lang + "] token '" + token + "' dropped or duplicated: " + seg);
          }
        }
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "CmsUi.tmx #9564 SAML preview keys rewrite protocol tokens (#9564): " + offenders);
  }

  @Test
  public void adminSsoKeys_preserveEmbeddedLiteralsInEveryLocale() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSsoSegsByTuid();
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> entry : segsByTuid.entrySet()) {
      String tuid = entry.getKey();
      Map<String, String> segs = entry.getValue();
      String en = segs.get("en-us");
      if (en == null || en.isBlank()) {
        continue;
      }
      for (String literal : EMBEDDED_LITERALS) {
        int expected = countOccurrences(en, literal);
        if (expected == 0) {
          continue;
        }
        for (String lang : REQUIRED_NON_EN_LOCALES) {
          String seg = segs.get(lang);
          if (seg == null || seg.isBlank()) {
            continue;
          }
          int actual = countOccurrences(seg, literal);
          if (actual != expected) {
            offenders.add(
                tuid
                    + " ["
                    + lang
                    + "] literal '"
                    + literal
                    + "' expected="
                    + expected
                    + " actual="
                    + actual
                    + " text="
                    + seg);
          }
        }
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "CmsUi.tmx perc.ui.admin.sso translations rewrote embedded literals (#9013): " + offenders);
  }

  @Test
  public void adminSsoSensePins_hold() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSsoSegsByTuid();
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> pin : SENSE_PINS.entrySet()) {
      String en = pin.getKey();
      boolean matchedAnyTu = false;
      for (Map.Entry<String, Map<String, String>> entry : segsByTuid.entrySet()) {
        Map<String, String> segs = entry.getValue();
        if (!en.equals(segs.get("en-us"))) {
          continue;
        }
        matchedAnyTu = true;
        for (Map.Entry<String, String> e : pin.getValue().entrySet()) {
          String actual = segs.get(e.getKey());
          if (!e.getValue().equals(actual)) {
            offenders.add(
                entry.getKey()
                    + " ["
                    + e.getKey()
                    + "] expected="
                    + e.getValue()
                    + " actual="
                    + actual);
          }
        }
      }
      if (!matchedAnyTu) {
        offenders.add("pin source not found in SSO TUs: " + en);
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "CmsUi.tmx perc.ui.admin.sso product-sense pins failed (#9013): " + offenders);
  }

  /**
   * Regression guard for #9039: non-RTL locale segments must not carry stray bidi /
   * directional format controls (one Telugu cell had a U+061C ARABIC LETTER MARK instead of
   * the ZWNJ used by its sibling Telugu suffixes).
   */
  @Test
  public void adminSsoKeys_noStrayBidiControlsInNonRtlLocales() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSsoSegsByTuid();
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> entry : segsByTuid.entrySet()) {
      for (String lang : REQUIRED_NON_EN_LOCALES) {
        if ("ar".equals(lang) || "he".equals(lang)) {
          continue;
        }
        String seg = entry.getValue().get(lang);
        if (seg == null) {
          continue;
        }
        for (int i = 0; i < seg.length(); i++) {
          char c = seg.charAt(i);
          if (isForbiddenBidiControl(c)) {
            offenders.add(
                entry.getKey()
                    + " ["
                    + lang
                    + "] U+"
                    + String.format("%04X", (int) c)
                    + " at "
                    + i);
          }
        }
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "CmsUi.tmx perc.ui.admin.sso segments carry stray bidi controls (#9039): " + offenders);
  }

  private static boolean isForbiddenBidiControl(char c) {
    return c == 0x061C
        || c == 0x200E
        || c == 0x200F
        || (c >= 0x202A && c <= 0x202E)
        || (c >= 0x2066 && c <= 0x2069);
  }

  /**
   * Cache-agreement guard: a re-run of {@code i18n_translate.py} must never write a stale cached
   * segment back over the shipped TMX. {@code lou} is the pre-existing #8996 mirror and is not
   * required to be cached.
   */
  @Test
  public void adminSsoCache_agreesWithShippedTmx() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSsoSegsByTuid();
    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    Map<String, String> cached = parseFlatJsonStringMap(cacheFile);
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> entry : segsByTuid.entrySet()) {
      String tuid = entry.getKey();
      Map<String, String> segs = entry.getValue();
      String en = segs.get("en-us");
      if (en == null || en.isBlank()) {
        continue;
      }
      for (String lang : REQUIRED_NON_EN_LOCALES) {
        if ("lou".equals(lang)) {
          continue;
        }
        String seg = segs.get(lang);
        if (seg == null) {
          continue;
        }
        String cachedValue = cached.get(translateCacheKey(en, lang));
        if (!seg.equals(cachedValue)) {
          offenders.add(tuid + " [" + lang + "] cache=" + cachedValue + " tmx=" + seg);
        }
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "i18n_translate.json cache disagrees with shipped CmsUi.tmx (#9013): " + offenders);
  }

  private static boolean isBlank(String s) {
    return s == null || s.isBlank();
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

  private static int countOccurrences(String haystack, String needle) {
    int count = 0;
    int idx = haystack.indexOf(needle);
    while (idx >= 0) {
      count++;
      idx = haystack.indexOf(needle, idx + needle.length());
    }
    return count;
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
          throw new IllegalArgumentException("Bad escape in cache JSON");
      }
    }
  }

  private static Map<String, Map<String, String>> loadSsoSegsByTuid() throws Exception {
    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");
    Map<String, Map<String, String>> segsByTuid = new LinkedHashMap<>();
    Document doc = parse(cmsUi);
    NodeList tus = doc.getElementsByTagName("tu");
    for (int i = 0; i < tus.getLength(); i++) {
      Element tu = (Element) tus.item(i);
      String tuid = tu.getAttribute("tuid");
      if (!tuid.startsWith(SSO_PREFIX)) {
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
    URL url = PSAdminSsoMessagesTmxParityTest.class.getResource("/i18n/CmsUi.tmx");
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
