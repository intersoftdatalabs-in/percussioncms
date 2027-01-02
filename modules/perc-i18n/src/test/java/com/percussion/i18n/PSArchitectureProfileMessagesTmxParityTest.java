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
 * 21-locale ship-matrix parity guard for the {@code perc.ui.architecture.modern@*} and {@code
 * perc.ui.profile.modern@*} namespaces in {@code CmsUi.tmx} (issue #8893, parent #4530).
 *
 * <p>On {@code main} prior to #8893, 74 architecture and 73 profile translation units carried no
 * non-English segment at all. This test pins that backfill: every {@code .modern} TU in scope must
 * ship a non-blank segment for {@code en-us} and for each of the 21 ship-matrix non-en locales
 * (same contract as {@code PSAssemblyAuthMessagesTmxParityTest}), with message placeholders ({@code
 * {0}}) preserved exactly, with embedded identity literals ({@code NavTree}, {@code ACL}, {@code
 * CSS}, {@code Explorer}, {@code Face ID}, {@code Touch ID}, {@code Windows Hello}, {@code
 * WebAuthn}, {@code MFA}, {@code .txt}) kept byte-identical in every backfilled locale, with a
 * handful of product senses pinned against machine-translation drift (blog post / passkey /
 * authenticator app), and with the shipped backfilled segments agreeing with the checked-in {@code
 * scripts/cache/i18n_translate.json} (cache key {@code sha256(target + "\0" + source)}, same as
 * {@code i18n_translate.cache_key}).
 */
public class PSArchitectureProfileMessagesTmxParityTest {

  private static final String ARCHITECTURE_PREFIX = "perc.ui.architecture.modern@";
  private static final String PROFILE_PREFIX = "perc.ui.profile.modern@";

  private static final List<String> REQUIRED_NON_EN_LOCALES =
      List.of(
          "ar", "bn", "de", "es", "fr", "he", "hi", "it", "ja-jp", "lou", "nb", "nl", "pl", "pt",
          "ru", "sv", "te", "tr", "uk", "zh-cn", "zh-tw");

  private static final Pattern PLACEHOLDER = Pattern.compile("\\{[^{}]*\\}");

  /**
   * Embedded identity literals translation must never rewrite (sibling #8832/#8833 precedent):
   * product tokens and brand/key names that surrounding prose translates around. The {@code Escape}
   * key name is intentionally absent: locales such as fr/it correctly localize it.
   */
  private static final List<String> EMBEDDED_IDENTIFIERS =
      List.of(
          "NavTree",
          "ACL",
          "CSS",
          "Explorer",
          "Face ID",
          "Touch ID",
          "Windows Hello",
          "WebAuthn",
          "MFA",
          ".txt");

  /** The 147 TUs backfilled by #8893 (74 architecture + 73 profile), pinned for cache scoping. */
  private static final Set<String> BACKFILLED_TUIDS =
      Set.of(
          "perc.ui.architecture.modern@A site can exist without a NavTree. Add a navigation tree at the site root in Explorer, then refresh, or choose another site.",
          "perc.ui.architecture.modern@A site copy is already in progress. Wait for it to finish before copying or deleting a site.",
          "perc.ui.architecture.modern@Add or remove users and roles on this section folder. Save the ACL list here. Section properties save still sends the current folder ACL so it is not dropped.",
          "perc.ui.architecture.modern@Allow access to (group names)",
          "perc.ui.architecture.modern@Blog index template",
          "perc.ui.architecture.modern@Blog post template",
          "perc.ui.architecture.modern@Blog posts",
          "perc.ui.architecture.modern@Blog section properties",
          "perc.ui.architecture.modern@Blog sections are first-class here: create one with a blog index and post template, edit its properties, and list or create posts.",
          "perc.ui.architecture.modern@CSS classes",
          "perc.ui.architecture.modern@CSS classes are too long (max 255 characters)",
          "perc.ui.architecture.modern@CSS classes may only contain letters, numbers, dash, underscore, and spaces",
          "perc.ui.architecture.modern@Choose a blog index template (contains the Blog List widget) and a blog post template (contains the Blog Post widget).",
          "perc.ui.architecture.modern@Choose a blog index template.",
          "perc.ui.architecture.modern@Choose a blog post template.",
          "perc.ui.architecture.modern@Close",
          "perc.ui.architecture.modern@Copy Site",
          "perc.ui.architecture.modern@Copy Site panel",
          "perc.ui.architecture.modern@Could not copy the site.",
          "perc.ui.architecture.modern@Could not create the blog post.",
          "perc.ui.architecture.modern@Could not delete the site.",
          "perc.ui.architecture.modern@Could not load blog posts.",
          "perc.ui.architecture.modern@Could not load blog properties.",
          "perc.ui.architecture.modern@Could not load folder ACL.",
          "perc.ui.architecture.modern@Could not load section properties.",
          "perc.ui.architecture.modern@Could not resolve the section folder for ACL editing.",
          "perc.ui.architecture.modern@Create blog index and blog post base templates in Design before creating a blog section.",
          "perc.ui.architecture.modern@Create blog section",
          "perc.ui.architecture.modern@Create post",
          "perc.ui.architecture.modern@Created post {0}.",
          "perc.ui.architecture.modern@Creating post…",
          "perc.ui.architecture.modern@Delete Site",
          "perc.ui.architecture.modern@Delete site \"{0}\"? This removes the site and cannot be undone.",
          "perc.ui.architecture.modern@Description",
          "perc.ui.architecture.modern@Description is too long (max 4000 characters)",
          "perc.ui.architecture.modern@Drop a page from Explorer onto a regular section to replace its landing page. Folders, assets, and Escape cancel without saving.",
          "perc.ui.architecture.modern@Edit the blog title, description, and blog post template binding. The landing page path is shown for reference.",
          "perc.ui.architecture.modern@Edit the selected section title, folder name, target window, CSS classes, and login settings. Folder ACL principals are edited with Folder ACL (saved separately so this save does not drop the ACL).",
          "perc.ui.architecture.modern@File name",
          "perc.ui.architecture.modern@File name is required",
          "perc.ui.architecture.modern@File name is too long (max 255 characters)",
          "perc.ui.architecture.modern@File name must be a file name, not a path",
          "perc.ui.architecture.modern@Folder ACL",
          "perc.ui.architecture.modern@Folder name",
          "perc.ui.architecture.modern@Landing page path",
          "perc.ui.architecture.modern@Loading blog post templates…",
          "perc.ui.architecture.modern@Loading blog posts…",
          "perc.ui.architecture.modern@Loading blog properties…",
          "perc.ui.architecture.modern@Loading blog templates…",
          "perc.ui.architecture.modern@Loading section properties…",
          "perc.ui.architecture.modern@Login is inherited from an ancestor section or the site is not secure.",
          "perc.ui.architecture.modern@New Site",
          "perc.ui.architecture.modern@New Site panel",
          "perc.ui.architecture.modern@New blog post",
          "perc.ui.architecture.modern@No blog index templates are eligible on this site.",
          "perc.ui.architecture.modern@No blog post templates are eligible on this site.",
          "perc.ui.architecture.modern@No eligible blog post templates are available for this site.",
          "perc.ui.architecture.modern@No navigation tree",
          "perc.ui.architecture.modern@No posts in this blog yet.",
          "perc.ui.architecture.modern@Open Design blog base templates",
          "perc.ui.architecture.modern@Post title",
          "perc.ui.architecture.modern@Posts in this blog section. Create a new post with the bound blog post template.",
          "perc.ui.architecture.modern@Properties",
          "perc.ui.architecture.modern@Resolving section folder…",
          "perc.ui.architecture.modern@Section properties",
          "perc.ui.architecture.modern@Select a section, then use structure actions: create, convert to folder, create from folder, rename, properties, folder ACL, move, delete, landing page, or link editors.",
          "perc.ui.architecture.modern@Select a site before copying.",
          "perc.ui.architecture.modern@Select a site before deleting.",
          "perc.ui.architecture.modern@Site {0} was copied, but the site list could not be refreshed.",
          "perc.ui.architecture.modern@Site {0} was deleted, but the site list could not be refreshed.",
          "perc.ui.architecture.modern@The post was created, but the editor could not be opened.",
          "perc.ui.architecture.modern@The site root folder name cannot be changed here.",
          "perc.ui.architecture.modern@This site is still being imported and cannot be deleted.",
          "perc.ui.architecture.modern@Use a comma to separate each group name.",
          "perc.ui.profile.modern@6-digit verification code",
          "perc.ui.profile.modern@A valid email address is required.",
          "perc.ui.profile.modern@Add passkey",
          "perc.ui.profile.modern@Authenticator app has been disabled.",
          "perc.ui.profile.modern@Authenticator app is now active.",
          "perc.ui.profile.modern@Authenticator app: Active",
          "perc.ui.profile.modern@Authenticator app: Not configured",
          "perc.ui.profile.modern@Cancel",
          "perc.ui.profile.modern@Cancel setup",
          "perc.ui.profile.modern@Choose a community from the list.",
          "perc.ui.profile.modern@Confirm",
          "perc.ui.profile.modern@Confirm your identity to continue",
          "perc.ui.profile.modern@Copied",
          "perc.ui.profile.modern@Copy key",
          "perc.ui.profile.modern@Copy recovery codes",
          "perc.ui.profile.modern@Could not save the remember-last community preference.",
          "perc.ui.profile.modern@Default community",
          "perc.ui.profile.modern@Disable authenticator app",
          "perc.ui.profile.modern@Done",
          "perc.ui.profile.modern@Download (.txt)",
          "perc.ui.profile.modern@Each code works once if you lose access to your authenticator app.",
          "perc.ui.profile.modern@Enter a 6-digit code from your authenticator app before completing this security change.",
          "perc.ui.profile.modern@Enter a verification code.",
          "perc.ui.profile.modern@Enter one of your single-use recovery codes before completing this security change.",
          "perc.ui.profile.modern@Follow browser prompt…",
          "perc.ui.profile.modern@Loading two-step verification status…",
          "perc.ui.profile.modern@Manual setup key",
          "perc.ui.profile.modern@No communities are assigned to your account.",
          "perc.ui.profile.modern@No passkeys enrolled yet.",
          "perc.ui.profile.modern@Passkey ceremony was cancelled or failed. Try again.",
          "perc.ui.profile.modern@Passkey name (e.g. Work Laptop)",
          "perc.ui.profile.modern@Passkey registered.",
          "perc.ui.profile.modern@Passkey removed.",
          "perc.ui.profile.modern@Passkey renamed.",
          "perc.ui.profile.modern@Passkeys",
          "perc.ui.profile.modern@Password must be at most {0} characters.",
          "perc.ui.profile.modern@Protect your account with an authenticator app and single-use recovery codes.",
          "perc.ui.profile.modern@Regenerate recovery codes",
          "perc.ui.profile.modern@Registered passkeys: {0}",
          "perc.ui.profile.modern@Remember last community on next login",
          "perc.ui.profile.modern@Remember-last community preference saved.",
          "perc.ui.profile.modern@Remove",
          "perc.ui.profile.modern@Rename",
          "perc.ui.profile.modern@Resend verification email",
          "perc.ui.profile.modern@Retry MFA check",
          "perc.ui.profile.modern@Save",
          "perc.ui.profile.modern@Save default community",
          "perc.ui.profile.modern@Save these single-use recovery codes",
          "perc.ui.profile.modern@Sending verification…",
          "perc.ui.profile.modern@Set up authenticator app",
          "perc.ui.profile.modern@Sign in with a device passkey (Face ID, Touch ID, Windows Hello) or security key.",
          "perc.ui.profile.modern@Synced",
          "perc.ui.profile.modern@This browser does not support WebAuthn passkeys.",
          "perc.ui.profile.modern@Two-step verification (MFA)",
          "perc.ui.profile.modern@Two-step verification is required for your account. Add an authenticator app or another passkey before removing your last passkey.",
          "perc.ui.profile.modern@Two-step verification is required for your account. Add another factor before removing your authenticator app.",
          "perc.ui.profile.modern@Two-step verification settings are currently unavailable.",
          "perc.ui.profile.modern@Unable to save your default community. Choose a community you can access.",
          "perc.ui.profile.modern@Unable to send verification email right now.",
          "perc.ui.profile.modern@Unused recovery codes: {0}",
          "perc.ui.profile.modern@Unverified",
          "perc.ui.profile.modern@Use a recovery code",
          "perc.ui.profile.modern@Use an authenticator code",
          "perc.ui.profile.modern@Used at the next sign-in when Remember last community is not selected. Only communities you can access are listed.",
          "perc.ui.profile.modern@Verification email sent to {0}. Open the link to confirm.",
          "perc.ui.profile.modern@Verification email sent. Open the confirmation link to verify your address.",
          "perc.ui.profile.modern@Verification failed. Check your code and try again.",
          "perc.ui.profile.modern@Verification pending for {0}. Your current email stays active until confirmed.",
          "perc.ui.profile.modern@Verified",
          "perc.ui.profile.modern@Verify and enable",
          "perc.ui.profile.modern@Verify with passkey",
          "perc.ui.profile.modern@When enabled, the next sign-in selects the last community you switched to if you still have access. Otherwise your default community is used.",
          "perc.ui.profile.modern@Your default community was saved.");

  @Test
  public void architectureProfileKeys_haveExpectedCounts() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSegsByTuid();
    long architectureCount =
        segsByTuid.keySet().stream().filter(t -> t.startsWith(ARCHITECTURE_PREFIX)).count();
    long profileCount =
        segsByTuid.keySet().stream().filter(t -> t.startsWith(PROFILE_PREFIX)).count();
    assertEquals(
        197,
        architectureCount,
        "perc.ui.architecture.modern@* TU count changed (#8893; 196 -> 197 with #9203"
            + " external-link URL placeholder)");
    assertEquals(
        201,
        profileCount,
        "perc.ui.profile.modern@* TU count changed (#8893; 160 -> 170 with #9092 SSO"
            + " account-linking keys; 170 -> 171 with #9203 MFA code placeholder; 171 -> 172"
            + " with #9278 step-up recovery-code placeholder; 172 -> 183 with #9320 MFA"
            + " trusted-device keys; 183 -> 187 with #9319 passkey authenticator-metadata"
            + " keys; 187 -> 197 with #9909 self-service active SSO sessions keys;"
            + " 197 -> 201 with #9951 single-session SSO revocation keys)");
    assertEquals(147, BACKFILLED_TUIDS.size(), "Backfilled TU pin changed (#8893)");
    for (String tuid : BACKFILLED_TUIDS) {
      assertTrue(segsByTuid.containsKey(tuid), "Backfilled TU missing from CmsUi.tmx: " + tuid);
    }
  }

  @Test
  public void architectureProfileKeys_haveNonBlankTranslationsForShipMatrix() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSegsByTuid();
    assertFalse(segsByTuid.isEmpty(), "Expected architecture/profile entries in CmsUi.tmx");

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
        "CmsUi.tmx architecture/profile keys lack ship-matrix translations (#8893): " + offenders);
  }

  @Test
  public void architectureProfileKeys_preservePlaceholdersInEveryLocale() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSegsByTuid();
    assertFalse(segsByTuid.isEmpty(), "Expected architecture/profile entries in CmsUi.tmx");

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
        "CmsUi.tmx architecture/profile translations drop or invent placeholders (#8893): "
            + offenders);
  }

  /**
   * Embedded-identifier guard over the 147 backfilled TUs: every protected literal that appears
   * in the en-us source must appear byte-identically, cleanly bounded (not glued to identifier
   * characters), in every ship-matrix locale segment.
   */
  @Test
  public void backfilledKeys_preserveEmbeddedIdentifiersInEveryLocale() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSegsByTuid();
    assertFalse(segsByTuid.isEmpty(), "Expected architecture/profile entries in CmsUi.tmx");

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
                    + "' (no cleanly bounded occurrence) in: "
                    + seg);
          }
        }
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "CmsUi.tmx architecture/profile translations rewrote embedded identifiers (#8893): "
            + offenders);
  }

  /**
   * Mutation proof for the boundary-aware guard: glued shapes must be rejected and the same tokens
   * with a separating space (or punctuation/edge boundary) must be accepted.
   */
  @Test
  public void embeddedIdentifierBoundary_rejectsGluedFlanksAndAcceptsCleanBoundaries() {
    assertTrue(hasCleanlyBoundedOccurrence("keep the ACL list", "ACL"));
    assertTrue(hasCleanlyBoundedOccurrence("(Face ID)", "Face ID"));
    assertTrue(hasCleanlyBoundedOccurrence("Download (.txt)", ".txt"));
    assertFalse(hasCleanlyBoundedOccurrence("the ACLx list", "ACL"));
    assertFalse(hasCleanlyBoundedOccurrence("xACL list", "ACL"));
    assertFalse(hasCleanlyBoundedOccurrence("nothing here", "ACL"));
    assertTrue(hasCleanlyBoundedOccurrence("xACL and ACL.", "ACL"));
  }

  /**
   * Product-sense pins (#8893 audit): blog {@code post} is a blog article (never a mail/postal or
   * job-position sense), {@code passkey} keeps the shipped per-locale forms (de loanword, fr
   * {@code clé d'accès}, ja katakana), and the authenticator app is the shipped {@code
   * Authentifizierungs-App} in de. The remember-last-community hint keeps its enabled-state
   * sense in de (selected when the option is enabled and access remains, otherwise the default
   * community — never the inverted "not selected" sense borrowed from the neighbouring TU). A
   * future MT re-run that drifts these senses fails here.
   */
  @Test
  public void architectureProfileKeys_usePinnedProductSenses() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSegsByTuid();
    assertPinnedSense(segsByTuid, "perc.ui.architecture.modern@Create post", "de", "Beitrag erstellen");
    assertPinnedSense(segsByTuid, "perc.ui.architecture.modern@Create post", "fr", "Créer un article");
    assertPinnedSense(segsByTuid, "perc.ui.architecture.modern@Create post", "zh-cn", "创建文章");
    assertPinnedSense(
        segsByTuid, "perc.ui.profile.modern@Add passkey", "fr", "Ajouter une clé d'accès");
    assertPinnedSense(segsByTuid, "perc.ui.profile.modern@Add passkey", "ja-jp", "パスキーを追加");
    assertPinnedSense(
        segsByTuid,
        "perc.ui.profile.modern@Disable authenticator app",
        "de",
        "Authentifizierungs-App deaktivieren");
    assertPinnedSense(
        segsByTuid, "perc.ui.architecture.modern@No navigation tree", "de", "Kein Navigationsbaum");
    assertPinnedSense(
        segsByTuid,
        "perc.ui.profile.modern@When enabled, the next sign-in selects the last community you "
            + "switched to if you still have access. Otherwise your default community is used.",
        "de",
        "Wenn diese Option aktiviert ist, wählt die nächste Anmeldung die Community aus, zu der "
            + "Sie zuletzt gewechselt sind, sofern Sie weiterhin darauf zugreifen können. "
            + "Andernfalls wird Ihre Standard-Community verwendet.");
  }

  private static void assertPinnedSense(
      Map<String, Map<String, String>> segsByTuid, String tuid, String lang, String expected) {
    Map<String, String> segs = segsByTuid.get(tuid);
    assertNotNull(segs, "Pinned TU missing from CmsUi.tmx: " + tuid);
    assertEquals(
        expected,
        segs.get(lang),
        "Pinned product sense drifted for " + tuid + " [" + lang + "] (#8893)");
  }

  /**
   * Cache-agreement guard scoped to the 147 backfilled TUs: a re-run of the translate pipeline
   * must never write a stale cached segment back over the shipped TMX. Missing cache keys are
   * fine (uncached); disagreements fail.
   */
  @Test
  public void backfilledCache_agreesWithShippedTmx() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSegsByTuid();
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
        "i18n_translate.json cache disagrees with shipped CmsUi.tmx (#8893): " + offenders);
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

  private static Map<String, Map<String, String>> loadSegsByTuid() throws Exception {
    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");

    Map<String, Map<String, String>> segsByTuid = new LinkedHashMap<>();
    Document doc = parse(cmsUi);
    NodeList tus = doc.getElementsByTagName("tu");
    for (int i = 0; i < tus.getLength(); i++) {
      Element tu = (Element) tus.item(i);
      String tuid = tu.getAttribute("tuid");
      if (!tuid.startsWith(ARCHITECTURE_PREFIX) && !tuid.startsWith(PROFILE_PREFIX)) {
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
    URL url = PSArchitectureProfileMessagesTmxParityTest.class.getResource("/i18n/CmsUi.tmx");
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
