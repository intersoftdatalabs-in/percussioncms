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

package com.percussion.apibridge;

import com.percussion.i18n.PSLocale;
import com.percussion.i18n.PSLocaleContentUsability;
import com.percussion.i18n.PSLocaleFormat;
import com.percussion.rest.DesignGap;
import com.percussion.rest.locales.ILocalesAdaptor;
import com.percussion.rest.locales.LocaleDesignLockException;
import com.percussion.rest.locales.LocaleDetail;
import com.percussion.rest.locales.LocaleFormatSummary;
import com.percussion.rest.locales.LocaleNotFoundException;
import com.percussion.rest.locales.LocaleSummary;
import com.percussion.services.catalog.IPSCatalogSummary;
import com.percussion.services.legacy.IPSCmsObjectMgr;
import com.percussion.services.legacy.PSCmsObjectMgrLocator;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.system.utils.PSSiteManageBean;
import com.percussion.user.data.PSCurrentUser;
import com.percussion.user.service.IPSUserService;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.utils.request.PSRequestInfo;
import com.percussion.webservices.PSErrorException;
import com.percussion.webservices.PSErrorResultsException;
import com.percussion.webservices.PSErrorsException;
import com.percussion.webservices.PSLockErrorException;
import com.percussion.webservices.content.IPSContentDesignWs;
import com.percussion.webservices.content.PSContentWsLocator;
import com.percussion.utils.exceptions.PSORMException;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.net.URI;
import java.text.DecimalFormat;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.BiConsumer;
import java.util.function.BooleanSupplier;
import java.util.function.Consumer;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.function.Supplier;
import java.util.stream.Collectors;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * CMS locale catalog for Developer REST (CD-18).
 *
 * <p>Workbench parity for locale definitions: {@link IPSContentDesignWs#findLocales} / {@link
 * IPSContentDesignWs#loadLocales} / {@link IPSContentDesignWs#createLocales} / {@link
 * IPSContentDesignWs#saveLocales} / {@link IPSContentDesignWs#deleteLocales} (same design web
 * service SOAP uses). Writes acquire a design lock for the request and release it on save. Format
 * profiles ({@link PSLocaleFormat} / RXLOCALEFORMAT) have no design-WS twin — read and write go
 * through {@link IPSCmsObjectMgr} keyed by BCP-47 language string (not LOCALEID). Format writes
 * ride locale POST/PUT when {@code hasFormatProfile} or {@code format} is present so omitted
 * fields do not clear an existing row.
 *
 * <p>Admin only for create/update/delete — same {@link IPSUserService#isAdminUser} gate as other
 * design catalog writes. GET remains a catalog read.
 */
@PSSiteManageBean
public class LocalesAdaptor implements ILocalesAdaptor {

  private static final Logger log = LogManager.getLogger(LocalesAdaptor.class);

  static final String ADMIN_REQUIRED = "Admin role required to create, update, or delete locales";

  static final List<DesignGap> DESIGN_GAPS =
      List.of(
          DesignGap.of(
              "LOC_FORMAT_CHAIN_RUNTIME_ONLY",
              "Format resolution chain (regional → base → en-us defaults) is runtime-only"));

  private static final String LANGUAGE_PATTERN = "[a-z]{2,8}(-[a-z0-9]{1,8})*";

  /** Separator for the ordered fallback chain stored on RXLOCALEFORMAT.FALLBACKCHAIN. */
  static final String FALLBACK_CHAIN_SEPARATOR = ",";

  private final IPSContentDesignWs designWs;
  private final Function<String, Optional<PSLocaleFormat>> formatByLang;
  private final Supplier<Set<String>> formatLanguageIndex;
  private final BooleanSupplier adminChecker;
  private final Consumer<PSLocaleFormat> formatSaver;
  private final Consumer<String> formatDeleter;

  /** Injected by Spring in production; unused when {@link #adminChecker} is overridden in tests. */
  @Autowired(required = false)
  private IPSUserService userService;

  public LocalesAdaptor() {
    this(
        PSContentWsLocator.getContentDesignWebservice(),
        lang -> {
          IPSCmsObjectMgr mgr = PSCmsObjectMgrLocator.getObjectManager();
          return mgr.findLocaleFormatByLanguageString(lang);
        },
        () ->
            PSCmsObjectMgrLocator.getObjectManager()
                .findAllLocaleFormats()
                .map(PSLocaleFormat::getLanguageString)
                .filter(StringUtils::isNotBlank)
                .map(LocalesAdaptor::normalizeLanguageString)
                .collect(Collectors.toCollection(HashSet::new)),
        null,
        fmt -> {
          try {
            PSCmsObjectMgrLocator.getObjectManager().saveLocaleFormat(fmt);
          } catch (PSORMException e) {
            throw new IllegalStateException("Failed to save locale format", e);
          }
        },
        lang -> {
          try {
            PSCmsObjectMgrLocator.getObjectManager().deleteLocaleFormat(lang);
          } catch (PSORMException e) {
            throw new IllegalStateException("Failed to delete locale format", e);
          }
        });
  }

  /** Package-visible for unit tests. {@code null} adminChecker uses {@link #isCurrentUserAdmin()}. */
  LocalesAdaptor(
      IPSContentDesignWs designWs,
      Function<String, Optional<PSLocaleFormat>> formatByLang,
      Supplier<Set<String>> formatLanguageIndex) {
    this(designWs, formatByLang, formatLanguageIndex, null);
  }

  /** Package-visible for unit tests that inject a fake Admin gate. */
  LocalesAdaptor(
      IPSContentDesignWs designWs,
      Function<String, Optional<PSLocaleFormat>> formatByLang,
      Supplier<Set<String>> formatLanguageIndex,
      BooleanSupplier adminChecker) {
    this(designWs, formatByLang, formatLanguageIndex, adminChecker, fmt -> {}, lang -> {});
  }

  /** Package-visible for unit tests that inject format save/delete. */
  LocalesAdaptor(
      IPSContentDesignWs designWs,
      Function<String, Optional<PSLocaleFormat>> formatByLang,
      Supplier<Set<String>> formatLanguageIndex,
      BooleanSupplier adminChecker,
      Consumer<PSLocaleFormat> formatSaver,
      Consumer<String> formatDeleter) {
    this.designWs = designWs;
    this.formatByLang = formatByLang;
    this.formatLanguageIndex = formatLanguageIndex;
    this.adminChecker = adminChecker != null ? adminChecker : this::isCurrentUserAdmin;
    this.formatSaver = formatSaver != null ? formatSaver : fmt -> {};
    this.formatDeleter = formatDeleter != null ? formatDeleter : lang -> {};
  }

  @Override
  public List<LocaleSummary> listLocales(URI baseUri) {
    try {
      Set<String> formatLangs = safeFormatIndex();
      return mapSummaries(loadAllLocalesViaDesignWs(), formatLangs);
    } catch (RuntimeException e) {
      log.warn("Failed to list CMS locales via content design WS", e);
      throw e;
    }
  }

  /**
   * Translation targets: filter at the entity level (active + content-usable) before mapping
   * so pre-flag rows default to usable via {@link PSLocale#isContentUsable()}.
   */
  @Override
  public List<LocaleSummary> listContentUsableLocales(URI baseUri) {
    try {
      Set<String> formatLangs = safeFormatIndex();
      return mapSummaries(
          PSLocaleContentUsability.forTranslationTargets(loadAllLocalesViaDesignWs()),
          formatLangs);
    } catch (RuntimeException e) {
      log.warn("Failed to list content-usable CMS locales via content design WS", e);
      throw e;
    }
  }

  @Override
  public LocaleDetail getLocale(URI baseUri, String idOrLang) {
    if (!isSafeLocaleKey(idOrLang)) {
      return null;
    }
    try {
      List<PSLocale> all = loadAllLocalesViaDesignWs();
      PSLocale found = resolveLocale(all, idOrLang.trim());
      if (found == null) {
        return null;
      }
      String lang = normalizeLanguageString(found.getLanguageString());
      PSLocaleFormat format = lang == null ? null : formatByLang.apply(lang).orElse(null);
      return toDetail(found, format);
    } catch (RuntimeException e) {
      log.warn("Failed to load CMS locale via content design WS", e);
      throw e;
    }
  }

  @Override
  public LocaleDetail createLocale(URI baseUri, LocaleDetail body) {
    requireAdmin();
    requireSessionUserForWrite();
    if (body == null) {
      throw new IllegalArgumentException("body is required");
    }
    String code = normalizeLanguageString(body.getLanguageString());
    if (code == null) {
      throw new IllegalArgumentException("languageString is required");
    }
    if (!isSafeLocaleKey(code) || !isValidLanguageString(code)) {
      throw new IllegalArgumentException("invalid languageString: " + body.getLanguageString());
    }
    if (StringUtils.isBlank(body.getLabel())) {
      throw new IllegalArgumentException("label is required");
    }
    validateFormatWrite(body);
    if (carriesFallbackChain(body)) {
      validateFallbackChainLocales(body.getFormat().getFallbackChain(), code);
    }
    assertLanguageUnique(code);
    String session = currentSession();
    String user = currentUser();
    try {
      List<PSLocale> created =
          designWs.createLocales(
              Collections.singletonList(code),
              Collections.singletonList(body.getLabel().trim()),
              session,
              user);
      if (created == null || created.isEmpty() || created.get(0) == null) {
        throw new IllegalStateException("Design WS createLocales returned empty");
      }
      PSLocale loc = created.get(0);
      applyWritableFields(loc, body, false);
      designWs.saveLocales(Collections.singletonList(loc), true, session, user);
      persistFormatIfRequested(code, body);
      return reloadDetail(loc);
    } catch (WebApplicationException e) {
      throw e;
    } catch (LocaleDesignLockException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      if (isAlreadyExistsFailure(e)) {
        throw new WebApplicationException("Locale already exists: " + code, 409);
      }
      throw e;
    } catch (PSErrorsException e) {
      throw mapSaveOrDeleteFailure("create", e);
    } catch (PSErrorException e) {
      throw mapCreateFailure(code, e);
    }
  }

  @Override
  public LocaleDetail updateLocale(URI baseUri, String idOrLang, LocaleDetail body) {
    requireAdmin();
    requireSessionUserForWrite();
    if (StringUtils.isBlank(idOrLang) || !isSafeLocaleKey(idOrLang)) {
      throw new IllegalArgumentException("id is required");
    }
    if (body == null) {
      throw new IllegalArgumentException("body is required");
    }
    PSLocale existing = resolveFromCatalog(idOrLang.trim());
    if (existing == null) {
      return null;
    }
    if (StringUtils.isNotBlank(body.getLanguageString())) {
      String want = normalizeLanguageString(body.getLanguageString());
      String have = normalizeLanguageString(existing.getLanguageString());
      if (want != null && have != null && !want.equals(have)) {
        throw new IllegalArgumentException("languageString cannot be changed");
      }
    }
    validateFormatWrite(body);
    if (carriesFallbackChain(body)) {
      validateFallbackChainLocales(
          body.getFormat().getFallbackChain(), existing.getLanguageString());
    }
    IPSGuid g = existing.getGUID();
    String session = currentSession();
    String user = currentUser();
    String lang = normalizeLanguageString(existing.getLanguageString());
    try {
      List<PSLocale> loaded =
          designWs.loadLocales(Collections.singletonList(g), true, false, session, user);
      if (loaded == null || loaded.isEmpty() || loaded.get(0) == null) {
        return null;
      }
      PSLocale loc = loaded.get(0);
      applyWritableFields(loc, body, true);
      designWs.saveLocales(Collections.singletonList(loc), true, session, user);
      persistFormatIfRequested(lang, body);
      return reloadDetail(loc);
    } catch (PSErrorResultsException e) {
      if (isNotFound(e, g)) {
        return null;
      }
      if (hasLockError(e)) {
        throw mapLockConflict(e);
      }
      log.error("Failed to load locale for update via design WS: {}", idOrLang, e);
      throw new IllegalStateException("Failed to update locale", e);
    } catch (PSErrorsException e) {
      throw mapSaveOrDeleteFailure("update", e);
    }
  }

  @Override
  public void deleteLocale(URI baseUri, String idOrLang) {
    requireAdmin();
    requireSessionUserForWrite();
    if (StringUtils.isBlank(idOrLang) || !isSafeLocaleKey(idOrLang)) {
      throw new IllegalArgumentException("id is required");
    }
    PSLocale existing = resolveFromCatalog(idOrLang.trim());
    if (existing == null) {
      throw new LocaleNotFoundException("Locale not found");
    }
    IPSGuid g = existing.getGUID();
    String lang = normalizeLanguageString(existing.getLanguageString());
    String session = currentSession();
    String user = currentUser();
    try {
      designWs.deleteLocales(Collections.singletonList(g), false, session, user);
      if (lang != null) {
        formatDeleter.accept(lang);
      }
    } catch (PSErrorsException e) {
      throw mapSaveOrDeleteFailure("delete", e);
    }
  }

  private LocaleDetail reloadDetail(PSLocale saved) {
    if (saved == null || saved.getGUID() == null) {
      return toDetail(saved, null);
    }
    try {
      List<PSLocale> loaded =
          designWs.loadLocales(
              Collections.singletonList(saved.getGUID()),
              false,
              false,
              currentSession(),
              currentUser());
      if (loaded != null && !loaded.isEmpty() && loaded.get(0) != null) {
        PSLocale loc = loaded.get(0);
        String lang = normalizeLanguageString(loc.getLanguageString());
        PSLocaleFormat format = lang == null ? null : formatByLang.apply(lang).orElse(null);
        return toDetail(loc, format);
      }
    } catch (PSErrorResultsException e) {
      log.debug("Could not reload locale after write: {}", e.getMessage());
    }
    String lang = normalizeLanguageString(saved.getLanguageString());
    PSLocaleFormat format = lang == null ? null : formatByLang.apply(lang).orElse(null);
    return toDetail(saved, format);
  }

  private PSLocale resolveFromCatalog(String idOrLang) {
    return resolveLocale(loadAllLocalesViaDesignWs(), idOrLang);
  }

  private void assertLanguageUnique(String code) {
    List<IPSCatalogSummary> matches = designWs.findLocales(code, null);
    if (matches == null || matches.isEmpty()) {
      return;
    }
    for (IPSCatalogSummary existing : matches) {
      if (existing == null) {
        continue;
      }
      String name = normalizeLanguageString(existing.getName());
      if (code.equals(name)) {
        throw new WebApplicationException("Locale already exists: " + code, 409);
      }
    }
  }

  private List<PSLocale> loadAllLocalesViaDesignWs() {
    List<IPSCatalogSummary> summaries = designWs.findLocales(null, null);
    if (summaries == null || summaries.isEmpty()) {
      return List.of();
    }
    List<IPSGuid> guids = new ArrayList<>();
    for (IPSCatalogSummary sum : summaries) {
      if (sum != null && sum.getGUID() != null) {
        guids.add(sum.getGUID());
      }
    }
    if (guids.isEmpty()) {
      return List.of();
    }
    try {
      List<PSLocale> loaded =
          designWs.loadLocales(guids, false, false, currentSession(), currentUser());
      return loaded != null ? loaded : List.of();
    } catch (PSErrorResultsException e) {
      log.error("Failed to load locales via content design WS", e);
      throw new IllegalStateException("Failed to load locales", e);
    }
  }

  private Set<String> safeFormatIndex() {
    try {
      return formatLanguageIndex.get();
    } catch (RuntimeException e) {
      log.debug("Locale format index unavailable: {}", e.getMessage());
      return Set.of();
    }
  }

  private void requireAdmin() {
    boolean allowed;
    try {
      allowed = adminChecker.getAsBoolean();
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      log.debug("Admin check failed: {}", e.getMessage());
      throw new WebApplicationException(ADMIN_REQUIRED, Response.Status.FORBIDDEN);
    }
    if (!allowed) {
      throw new WebApplicationException(ADMIN_REQUIRED, Response.Status.FORBIDDEN);
    }
  }

  boolean isCurrentUserAdmin() {
    if (userService == null) {
      return false;
    }
    try {
      PSCurrentUser current = userService.getCurrentUser();
      if (current == null || StringUtils.isBlank(current.getName())) {
        return false;
      }
      return userService.isAdminUser(current.getName());
    } catch (PSDataServiceException e) {
      log.debug("Unable to resolve current user for Admin check: {}", e.getMessage());
      return false;
    }
  }

  private static void requireSessionUserForWrite() {
    if (StringUtils.isBlank(currentSession()) || StringUtils.isBlank(currentUser())) {
      throw new WebApplicationException(
          "Request session/user required for locale design write", Response.Status.FORBIDDEN);
    }
  }

  private static String currentSession() {
    return (String) PSRequestInfo.getRequestInfo(PSRequestInfo.KEY_JSESSIONID);
  }

  private static String currentUser() {
    return (String) PSRequestInfo.getRequestInfo(PSRequestInfo.KEY_USER);
  }

  /** Language strings (BCP-47 style) or numeric locale ids. Reject path separators / traversal. */
  static boolean isSafeLocaleKey(String key) {
    if (StringUtils.isBlank(key)) {
      return false;
    }
    return !key.contains("..")
        && key.indexOf('/') < 0
        && key.indexOf('\\') < 0
        && key.indexOf('\0') < 0;
  }

  static boolean isValidLanguageString(String lang) {
    return lang != null && lang.matches(LANGUAGE_PATTERN);
  }

  /** Normalize like {@link PSLocaleFormat#setLanguageString}: lower-case, {@code _} → {@code -}. */
  static String normalizeLanguageString(String lang) {
    if (lang == null) {
      return null;
    }
    String t = lang.trim().toLowerCase(Locale.ROOT).replace('_', '-');
    return t.isEmpty() ? null : t;
  }

  /**
   * Opt-in format write. Omitted {@code hasFormatProfile} and {@code format} leave the
   * RXLOCALEFORMAT row unchanged so existing locale PUT clients are safe. A date-pattern-only
   * {@code format} (omitted {@code hasFormatProfile}, other format fields null) updates
   * {@code datePattern} and leaves the rest of the row. A time-pattern-only {@code format}
   * updates {@code timePattern} the same way. A date-time-pattern-only {@code format}
   * updates {@code dateTimePattern} the same way. A decimal-separator-only {@code format}
   * updates {@code decimalSep} the same way. A grouping-separator-only {@code format}
   * updates {@code groupingSep} the same way. A currency-code-only {@code format} updates
   * {@code currencyCode} the same way. A currency-pattern-only {@code format} updates
   * {@code currencyPattern} the same way. A text-direction-only {@code format} updates
   * {@code textDir} the same way. A first-day-of-week-only {@code format} updates
   * {@code firstDayOfWeek} the same way. A measurement-system-only {@code format} updates
   * {@code measurementSystem} the same way. A default-timezone-only {@code format} updates
   * {@code defaultTz} the same way. A numbering-system-only {@code format} updates
   * {@code numberingSystem} the same way. A calendar-only {@code format} updates
   * {@code calendar} the same way. A fallback-chain-only {@code format} updates the ordered
   * per-locale {@code fallbackChain} the same way; an empty list clears the stored chain.
   */
  void persistFormatIfRequested(String language, LocaleDetail body) {
    if (body == null || language == null) {
      return;
    }
    boolean clear = Boolean.FALSE.equals(body.getHasFormatProfile());
    boolean write = Boolean.TRUE.equals(body.getHasFormatProfile()) || body.getFormat() != null;
    if (!clear && !write) {
      return;
    }
    if (clear) {
      formatDeleter.accept(language);
      return;
    }
    LocaleFormatSummary src =
        body.getFormat() != null ? body.getFormat() : new LocaleFormatSummary();
    if (persistPartialFormatWrite(language, body, src)) {
      return;
    }
    PSLocaleFormat row = formatByLang.apply(language).orElseGet(() -> new PSLocaleFormat(language));
    applyFormatFields(row, src);
    row.setLanguageString(language);
    formatSaver.accept(row);
  }

  /**
   * Single-field partial-write dispatch. Each entry pairs an {@code is*OnlyWrite} predicate with
   * its persister in the same first-match order as the historical if-chain, keeping this
   * dispatcher under the cognitive-complexity budget while preserving exact behavior.
   */
  private boolean persistPartialFormatWrite(
      String language, LocaleDetail body, LocaleFormatSummary src) {
    for (PartialFormatWrite handler : partialFormatWrites()) {
      if (handler.matches().test(body)) {
        handler.persister().accept(language, src);
        return true;
      }
    }
    return false;
  }

  private List<PartialFormatWrite> partialFormatWrites() {
    return List.of(
        new PartialFormatWrite(
            LocalesAdaptor::isDatePatternOnlyWrite, this::persistDatePatternOnly),
        new PartialFormatWrite(
            LocalesAdaptor::isTimePatternOnlyWrite, this::persistTimePatternOnly),
        new PartialFormatWrite(
            LocalesAdaptor::isDateTimePatternOnlyWrite, this::persistDateTimePatternOnly),
        new PartialFormatWrite(
            LocalesAdaptor::isDecimalSepOnlyWrite, this::persistDecimalSepOnly),
        new PartialFormatWrite(
            LocalesAdaptor::isGroupingSepOnlyWrite, this::persistGroupingSepOnly),
        new PartialFormatWrite(
            LocalesAdaptor::isCurrencyCodeOnlyWrite, this::persistCurrencyCodeOnly),
        new PartialFormatWrite(
            LocalesAdaptor::isCurrencyPatternOnlyWrite, this::persistCurrencyPatternOnly),
        new PartialFormatWrite(LocalesAdaptor::isTextDirOnlyWrite, this::persistTextDirOnly),
        new PartialFormatWrite(
            LocalesAdaptor::isFirstDayOfWeekOnlyWrite, this::persistFirstDayOfWeekOnly),
        new PartialFormatWrite(
            LocalesAdaptor::isMeasurementSystemOnlyWrite, this::persistMeasurementSystemOnly),
        new PartialFormatWrite(
            LocalesAdaptor::isDefaultTzOnlyWrite, this::persistDefaultTzOnly),
        new PartialFormatWrite(
            LocalesAdaptor::isNumberingSystemOnlyWrite, this::persistNumberingSystemOnly),
        new PartialFormatWrite(LocalesAdaptor::isCalendarOnlyWrite, this::persistCalendarOnly),
        new PartialFormatWrite(
            LocalesAdaptor::isFallbackChainOnlyWrite, this::persistFallbackChainOnly));
  }

  private record PartialFormatWrite(
      Predicate<LocaleDetail> matches, BiConsumer<String, LocaleFormatSummary> persister) {}

  private void persistDatePatternOnly(String language, LocaleFormatSummary src) {
    Optional<PSLocaleFormat> existing = formatByLang.apply(language);
    String next = src == null ? null : src.getDatePattern();
    if (existing.isEmpty() && StringUtils.isBlank(next)) {
      return;
    }
    PSLocaleFormat row = existing.orElseGet(() -> new PSLocaleFormat(language));
    row.setDatePattern(next);
    row.setLanguageString(language);
    formatSaver.accept(row);
  }

  private void persistTimePatternOnly(String language, LocaleFormatSummary src) {
    Optional<PSLocaleFormat> existing = formatByLang.apply(language);
    String next = src == null ? null : src.getTimePattern();
    if (existing.isEmpty() && StringUtils.isBlank(next)) {
      return;
    }
    PSLocaleFormat row = existing.orElseGet(() -> new PSLocaleFormat(language));
    row.setTimePattern(next);
    row.setLanguageString(language);
    formatSaver.accept(row);
  }

  private void persistDateTimePatternOnly(String language, LocaleFormatSummary src) {
    Optional<PSLocaleFormat> existing = formatByLang.apply(language);
    String next = src == null ? null : src.getDateTimePattern();
    if (existing.isEmpty() && StringUtils.isBlank(next)) {
      return;
    }
    PSLocaleFormat row = existing.orElseGet(() -> new PSLocaleFormat(language));
    row.setDateTimePattern(next);
    row.setLanguageString(language);
    formatSaver.accept(row);
  }

  private void persistDecimalSepOnly(String language, LocaleFormatSummary src) {
    Optional<PSLocaleFormat> existing = formatByLang.apply(language);
    String next = src == null ? null : src.getDecimalSep();
    if (existing.isEmpty() && StringUtils.isBlank(next)) {
      return;
    }
    PSLocaleFormat row = existing.orElseGet(() -> new PSLocaleFormat(language));
    row.setDecimalSep(next);
    row.setLanguageString(language);
    formatSaver.accept(row);
  }

  private void persistGroupingSepOnly(String language, LocaleFormatSummary src) {
    Optional<PSLocaleFormat> existing = formatByLang.apply(language);
    String next = src == null ? null : src.getGroupingSep();
    if (existing.isEmpty() && StringUtils.isBlank(next)) {
      return;
    }
    PSLocaleFormat row = existing.orElseGet(() -> new PSLocaleFormat(language));
    row.setGroupingSep(next);
    row.setLanguageString(language);
    formatSaver.accept(row);
  }

  private void persistCurrencyCodeOnly(String language, LocaleFormatSummary src) {
    Optional<PSLocaleFormat> existing = formatByLang.apply(language);
    String next = src == null ? null : src.getCurrencyCode();
    if (existing.isEmpty() && StringUtils.isBlank(next)) {
      return;
    }
    PSLocaleFormat row = existing.orElseGet(() -> new PSLocaleFormat(language));
    row.setCurrencyCode(next);
    row.setLanguageString(language);
    formatSaver.accept(row);
  }

  private void persistCurrencyPatternOnly(String language, LocaleFormatSummary src) {
    Optional<PSLocaleFormat> existing = formatByLang.apply(language);
    String next = src == null ? null : src.getCurrencyPattern();
    if (existing.isEmpty() && StringUtils.isBlank(next)) {
      return;
    }
    PSLocaleFormat row = existing.orElseGet(() -> new PSLocaleFormat(language));
    row.setCurrencyPattern(next);
    row.setLanguageString(language);
    formatSaver.accept(row);
  }

  private void persistTextDirOnly(String language, LocaleFormatSummary src) {
    Optional<PSLocaleFormat> existing = formatByLang.apply(language);
    String next = src == null ? null : src.getTextDir();
    if (existing.isEmpty() && StringUtils.isBlank(next)) {
      return;
    }
    PSLocaleFormat row = existing.orElseGet(() -> new PSLocaleFormat(language));
    row.setTextDir(next);
    row.setLanguageString(language);
    formatSaver.accept(row);
  }

  private void persistFirstDayOfWeekOnly(String language, LocaleFormatSummary src) {
    Optional<PSLocaleFormat> existing = formatByLang.apply(language);
    Integer next = clearedFirstDay(src == null ? null : src.getFirstDayOfWeek());
    if (existing.isEmpty() && next == null) {
      return;
    }
    PSLocaleFormat row = existing.orElseGet(() -> new PSLocaleFormat(language));
    row.setFirstDayOfWeek(next);
    row.setLanguageString(language);
    formatSaver.accept(row);
  }

  private void persistMeasurementSystemOnly(String language, LocaleFormatSummary src) {
    Optional<PSLocaleFormat> existing = formatByLang.apply(language);
    String next = normalizedMeasurement(src == null ? null : src.getMeasurementSystem());
    if (existing.isEmpty() && next == null) {
      return;
    }
    PSLocaleFormat row = existing.orElseGet(() -> new PSLocaleFormat(language));
    row.setMeasurementSystem(next);
    row.setLanguageString(language);
    formatSaver.accept(row);
  }

  /**
   * Persists only the default timezone. A blank value clears the stored default timezone; other
   * format fields are not sent and therefore stay.
   */
  private void persistDefaultTzOnly(String language, LocaleFormatSummary src) {
    Optional<PSLocaleFormat> existing = formatByLang.apply(language);
    String next = src == null ? null : src.getDefaultTz();
    if (existing.isEmpty() && StringUtils.isBlank(next)) {
      return;
    }
    PSLocaleFormat row = existing.orElseGet(() -> new PSLocaleFormat(language));
    row.setDefaultTz(next);
    row.setLanguageString(language);
    formatSaver.accept(row);
  }

  /**
   * Persists only the numbering system. A blank value clears the stored numbering system; other
   * format fields are not sent and therefore stay.
   */
  private void persistNumberingSystemOnly(String language, LocaleFormatSummary src) {
    Optional<PSLocaleFormat> existing = formatByLang.apply(language);
    String next = src == null ? null : src.getNumberingSystem();
    if (existing.isEmpty() && StringUtils.isBlank(next)) {
      return;
    }
    PSLocaleFormat row = existing.orElseGet(() -> new PSLocaleFormat(language));
    row.setNumberingSystem(next);
    row.setLanguageString(language);
    formatSaver.accept(row);
  }

  /**
   * Persists only the calendar. A blank value clears the stored calendar; other format fields
   * are not sent and therefore stay.
   */
  private void persistCalendarOnly(String language, LocaleFormatSummary src) {
    Optional<PSLocaleFormat> existing = formatByLang.apply(language);
    String next = src == null ? null : src.getCalendar();
    if (existing.isEmpty() && StringUtils.isBlank(next)) {
      return;
    }
    PSLocaleFormat row = existing.orElseGet(() -> new PSLocaleFormat(language));
    row.setCalendar(next);
    row.setLanguageString(language);
    formatSaver.accept(row);
  }

  /**
   * Persists only the fallback chain. An empty list clears the stored chain; other format fields
   * are not sent and therefore stay.
   */
  private void persistFallbackChainOnly(String language, LocaleFormatSummary src) {
    List<String> chain = normalizeFallbackChain(src == null ? null : src.getFallbackChain());
    Optional<PSLocaleFormat> existing = formatByLang.apply(language);
    if (existing.isEmpty() && chain.isEmpty()) {
      return;
    }
    PSLocaleFormat row = existing.orElseGet(() -> new PSLocaleFormat(language));
    row.setFallbackChain(chain.isEmpty() ? null : String.join(FALLBACK_CHAIN_SEPARATOR, chain));
    row.setLanguageString(language);
    formatSaver.accept(row);
  }

  /**
   * True when PUT {@code format} carries {@code datePattern} (including blank to clear) and omits
   * {@code hasFormatProfile} plus every other format field. Language on the format object is
   * ignored.
   */
  static boolean isDatePatternOnlyWrite(LocaleDetail body) {
    if (body == null || body.getFormat() == null || body.getHasFormatProfile() != null
        || body.getFormat().getFallbackChain() != null) {
      return false;
    }
    LocaleFormatSummary src = body.getFormat();
    if (src.getDatePattern() == null) {
      return false;
    }
    return src.getTextDir() == null
        && src.getTimePattern() == null
        && src.getDateTimePattern() == null
        && src.getDecimalSep() == null
        && src.getGroupingSep() == null
        && src.getCurrencyCode() == null
        && src.getCurrencyPattern() == null
        && src.getFirstDayOfWeek() == null
        && src.getMeasurementSystem() == null
        && src.getDefaultTz() == null
        && src.getNumberingSystem() == null
        && src.getCalendar() == null;
  }

  /**
   * True when PUT {@code format} carries {@code timePattern} (including blank to clear) and omits
   * {@code hasFormatProfile} plus every other format field. Language on the format object is
   * ignored.
   */
  static boolean isTimePatternOnlyWrite(LocaleDetail body) {
    if (body == null || body.getFormat() == null || body.getHasFormatProfile() != null
        || body.getFormat().getFallbackChain() != null) {
      return false;
    }
    LocaleFormatSummary src = body.getFormat();
    if (src.getTimePattern() == null) {
      return false;
    }
    return src.getTextDir() == null
        && src.getDatePattern() == null
        && src.getDateTimePattern() == null
        && src.getDecimalSep() == null
        && src.getGroupingSep() == null
        && src.getCurrencyCode() == null
        && src.getCurrencyPattern() == null
        && src.getFirstDayOfWeek() == null
        && src.getMeasurementSystem() == null
        && src.getDefaultTz() == null
        && src.getNumberingSystem() == null
        && src.getCalendar() == null;
  }

  /**
   * True when PUT {@code format} carries {@code dateTimePattern} (including blank to clear) and
   * omits {@code hasFormatProfile} plus every other format field. Language on the format object
   * is ignored.
   */
  static boolean isDateTimePatternOnlyWrite(LocaleDetail body) {
    if (body == null || body.getFormat() == null || body.getHasFormatProfile() != null
        || body.getFormat().getFallbackChain() != null) {
      return false;
    }
    LocaleFormatSummary src = body.getFormat();
    if (src.getDateTimePattern() == null) {
      return false;
    }
    return src.getTextDir() == null
        && src.getDatePattern() == null
        && src.getTimePattern() == null
        && src.getDecimalSep() == null
        && src.getGroupingSep() == null
        && src.getCurrencyCode() == null
        && src.getCurrencyPattern() == null
        && src.getFirstDayOfWeek() == null
        && src.getMeasurementSystem() == null
        && src.getDefaultTz() == null
        && src.getNumberingSystem() == null
        && src.getCalendar() == null;
  }

  /**
   * True when PUT {@code format} carries {@code decimalSep} (including blank to clear) and omits
   * {@code hasFormatProfile} plus every other format field. Language on the format object is
   * ignored.
   */
  static boolean isDecimalSepOnlyWrite(LocaleDetail body) {
    if (body == null || body.getFormat() == null || body.getHasFormatProfile() != null
        || body.getFormat().getFallbackChain() != null) {
      return false;
    }
    LocaleFormatSummary src = body.getFormat();
    if (src.getDecimalSep() == null) {
      return false;
    }
    return src.getTextDir() == null
        && src.getDatePattern() == null
        && src.getTimePattern() == null
        && src.getDateTimePattern() == null
        && src.getGroupingSep() == null
        && src.getCurrencyCode() == null
        && src.getCurrencyPattern() == null
        && src.getFirstDayOfWeek() == null
        && src.getMeasurementSystem() == null
        && src.getDefaultTz() == null
        && src.getNumberingSystem() == null
        && src.getCalendar() == null;
  }

  /**
   * True when PUT {@code format} carries {@code groupingSep} (including blank to clear) and omits
   * {@code hasFormatProfile} plus every other format field. Language on the format object is
   * ignored.
   */
  static boolean isGroupingSepOnlyWrite(LocaleDetail body) {
    if (body == null || body.getFormat() == null || body.getHasFormatProfile() != null
        || body.getFormat().getFallbackChain() != null) {
      return false;
    }
    LocaleFormatSummary src = body.getFormat();
    if (src.getGroupingSep() == null) {
      return false;
    }
    return src.getTextDir() == null
        && src.getDatePattern() == null
        && src.getTimePattern() == null
        && src.getDateTimePattern() == null
        && src.getDecimalSep() == null
        && src.getCurrencyCode() == null
        && src.getCurrencyPattern() == null
        && src.getFirstDayOfWeek() == null
        && src.getMeasurementSystem() == null
        && src.getDefaultTz() == null
        && src.getNumberingSystem() == null
        && src.getCalendar() == null;
  }

  /**
   * True when PUT {@code format} carries {@code currencyCode} (including blank to clear) and omits
   * {@code hasFormatProfile} plus every other format field. Language on the format object is
   * ignored.
   */
  static boolean isCurrencyCodeOnlyWrite(LocaleDetail body) {
    if (body == null || body.getFormat() == null || body.getHasFormatProfile() != null
        || body.getFormat().getFallbackChain() != null) {
      return false;
    }
    LocaleFormatSummary src = body.getFormat();
    if (src.getCurrencyCode() == null) {
      return false;
    }
    return src.getTextDir() == null
        && src.getDatePattern() == null
        && src.getTimePattern() == null
        && src.getDateTimePattern() == null
        && src.getDecimalSep() == null
        && src.getGroupingSep() == null
        && src.getCurrencyPattern() == null
        && src.getFirstDayOfWeek() == null
        && src.getMeasurementSystem() == null
        && src.getDefaultTz() == null
        && src.getNumberingSystem() == null
        && src.getCalendar() == null;
  }

  /**
   * True when PUT {@code format} carries {@code currencyPattern} (including blank to clear) and
   * omits {@code hasFormatProfile} plus every other format field. Language on the format object
   * is ignored.
   */
  static boolean isCurrencyPatternOnlyWrite(LocaleDetail body) {
    if (body == null || body.getFormat() == null || body.getHasFormatProfile() != null
        || body.getFormat().getFallbackChain() != null) {
      return false;
    }
    LocaleFormatSummary src = body.getFormat();
    if (src.getCurrencyPattern() == null) {
      return false;
    }
    return src.getTextDir() == null
        && src.getDatePattern() == null
        && src.getTimePattern() == null
        && src.getDateTimePattern() == null
        && src.getDecimalSep() == null
        && src.getGroupingSep() == null
        && src.getCurrencyCode() == null
        && src.getFirstDayOfWeek() == null
        && src.getMeasurementSystem() == null
        && src.getDefaultTz() == null
        && src.getNumberingSystem() == null
        && src.getCalendar() == null;
  }

  /**
   * True when PUT {@code format} carries {@code textDir} (including blank to clear) and omits
   * {@code hasFormatProfile} plus every other format field. Language on the format object is
   * ignored.
   */
  static boolean isTextDirOnlyWrite(LocaleDetail body) {
    if (body == null || body.getFormat() == null || body.getHasFormatProfile() != null
        || body.getFormat().getFallbackChain() != null) {
      return false;
    }
    LocaleFormatSummary src = body.getFormat();
    if (src.getTextDir() == null) {
      return false;
    }
    return src.getDatePattern() == null
        && src.getTimePattern() == null
        && src.getDateTimePattern() == null
        && src.getDecimalSep() == null
        && src.getGroupingSep() == null
        && src.getCurrencyCode() == null
        && src.getCurrencyPattern() == null
        && src.getFirstDayOfWeek() == null
        && src.getMeasurementSystem() == null
        && src.getDefaultTz() == null
        && src.getNumberingSystem() == null
        && src.getCalendar() == null;
  }

  /**
   * True when PUT {@code format} carries {@code firstDayOfWeek} (including JSON null / blank to
   * clear) and omits {@code hasFormatProfile} plus every other format field. Language on the
   * format object is ignored. Out-of-range values fail {@link #validateFirstDay} before persist.
   */
  static boolean isFirstDayOfWeekOnlyWrite(LocaleDetail body) {
    if (body == null || body.getFormat() == null || body.getHasFormatProfile() != null
        || body.getFormat().getFallbackChain() != null) {
      return false;
    }
    LocaleFormatSummary src = body.getFormat();
    if (!src.isFirstDayOfWeekPresent() && src.getFirstDayOfWeek() == null) {
      return false;
    }
    return src.getTextDir() == null
        && src.getDatePattern() == null
        && src.getTimePattern() == null
        && src.getDateTimePattern() == null
        && src.getDecimalSep() == null
        && src.getGroupingSep() == null
        && src.getCurrencyCode() == null
        && src.getCurrencyPattern() == null
        && src.getMeasurementSystem() == null
        && src.getDefaultTz() == null
        && src.getNumberingSystem() == null
        && src.getCalendar() == null;
  }

  /**
   * True when PUT {@code format} carries {@code measurementSystem} (including blank to clear) and
   * omits {@code hasFormatProfile} plus every other format field. Language on the format object
   * is ignored. Values other than {@code us}, {@code uk}, and {@code metric} fail {@link
   * #validateMeasurement} before persist.
   */
  static boolean isMeasurementSystemOnlyWrite(LocaleDetail body) {
    if (body == null || body.getFormat() == null || body.getHasFormatProfile() != null
        || body.getFormat().getFallbackChain() != null) {
      return false;
    }
    LocaleFormatSummary src = body.getFormat();
    if (src.getMeasurementSystem() == null) {
      return false;
    }
    return src.getTextDir() == null
        && src.getDatePattern() == null
        && src.getTimePattern() == null
        && src.getDateTimePattern() == null
        && src.getDecimalSep() == null
        && src.getGroupingSep() == null
        && src.getCurrencyCode() == null
        && src.getCurrencyPattern() == null
        && src.getFirstDayOfWeek() == null
        && src.getDefaultTz() == null
        && src.getNumberingSystem() == null
        && src.getCalendar() == null;
  }

  /**
   * True when PUT {@code format} carries {@code defaultTz} (including blank to clear) and omits
   * {@code hasFormatProfile} plus every other format field. Language on the format object is
   * ignored. A value longer than {@link #validateMaxLen(String, String, int)} allows fails
   * validation before persist.
   */
  static boolean isDefaultTzOnlyWrite(LocaleDetail body) {
    if (body == null || body.getFormat() == null || body.getHasFormatProfile() != null
        || body.getFormat().getFallbackChain() != null) {
      return false;
    }
    LocaleFormatSummary src = body.getFormat();
    if (src.getDefaultTz() == null) {
      return false;
    }
    return src.getTextDir() == null
        && src.getDatePattern() == null
        && src.getTimePattern() == null
        && src.getDateTimePattern() == null
        && src.getDecimalSep() == null
        && src.getGroupingSep() == null
        && src.getCurrencyCode() == null
        && src.getCurrencyPattern() == null
        && src.getFirstDayOfWeek() == null
        && src.getMeasurementSystem() == null
        && src.getNumberingSystem() == null
        && src.getCalendar() == null;
  }

  /**
   * True when PUT {@code format} carries {@code numberingSystem} (including blank to clear) and
   * omits {@code hasFormatProfile} plus every other format field. Language on the format object
   * is ignored. A value longer than {@link #validateMaxLen(String, String, int)} allows fails
   * validation before persist.
   */
  static boolean isNumberingSystemOnlyWrite(LocaleDetail body) {
    if (body == null || body.getFormat() == null || body.getHasFormatProfile() != null
        || body.getFormat().getFallbackChain() != null) {
      return false;
    }
    LocaleFormatSummary src = body.getFormat();
    if (src.getNumberingSystem() == null) {
      return false;
    }
    return src.getTextDir() == null
        && src.getDatePattern() == null
        && src.getTimePattern() == null
        && src.getDateTimePattern() == null
        && src.getDecimalSep() == null
        && src.getGroupingSep() == null
        && src.getCurrencyCode() == null
        && src.getCurrencyPattern() == null
        && src.getFirstDayOfWeek() == null
        && src.getMeasurementSystem() == null
        && src.getDefaultTz() == null
        && src.getCalendar() == null;
  }

  /**
   * True when PUT {@code format} carries {@code calendar} (including blank to clear) and omits
   * {@code hasFormatProfile} plus every other format field. Language on the format object is
   * ignored. A value longer than {@link #validateMaxLen(String, String, int)} allows fails
   * validation before persist.
   */
  static boolean isCalendarOnlyWrite(LocaleDetail body) {
    if (body == null || body.getFormat() == null || body.getHasFormatProfile() != null
        || body.getFormat().getFallbackChain() != null) {
      return false;
    }
    LocaleFormatSummary src = body.getFormat();
    if (src.getCalendar() == null) {
      return false;
    }
    return src.getTextDir() == null
        && src.getDatePattern() == null
        && src.getTimePattern() == null
        && src.getDateTimePattern() == null
        && src.getDecimalSep() == null
        && src.getGroupingSep() == null
        && src.getCurrencyCode() == null
        && src.getCurrencyPattern() == null
        && src.getFirstDayOfWeek() == null
        && src.getMeasurementSystem() == null
        && src.getDefaultTz() == null
        && src.getNumberingSystem() == null;
  }

  /**
   * True when PUT {@code format} carries {@code fallbackChain} (including an empty list to clear)
   * and omits {@code hasFormatProfile} plus every other format field. Language on the format
   * object is ignored. Entry validation (pattern, self-reference, known locale) happens in
   * {@link #validateFormat(LocaleFormatSummary)} and {@link #validateFallbackChainLocales} before
   * persist.
   */
  static boolean isFallbackChainOnlyWrite(LocaleDetail body) {
    if (body == null || body.getFormat() == null || body.getHasFormatProfile() != null) {
      return false;
    }
    LocaleFormatSummary src = body.getFormat();
    if (src.getFallbackChain() == null) {
      return false;
    }
    return src.getTextDir() == null
        && src.getDatePattern() == null
        && src.getTimePattern() == null
        && src.getDateTimePattern() == null
        && src.getDecimalSep() == null
        && src.getGroupingSep() == null
        && src.getCurrencyCode() == null
        && src.getCurrencyPattern() == null
        && (!src.isFirstDayOfWeekPresent() && src.getFirstDayOfWeek() == null)
        && src.getMeasurementSystem() == null
        && src.getDefaultTz() == null
        && src.getNumberingSystem() == null
        && src.getCalendar() == null;
  }

  /** True when the PUT body carries a fallback chain (fallback-only or full-format write). */
  static boolean carriesFallbackChain(LocaleDetail body) {
    return body != null && body.getFormat() != null && body.getFormat().getFallbackChain() != null;
  }

  /**
   * Normalized chain entries: trimmed, lower-cased, {@code _} → {@code -}, blanks dropped,
   * duplicates removed in first-seen order.
   */
  static List<String> normalizeFallbackChain(List<String> chain) {
    List<String> out = new ArrayList<>();
    if (chain == null) {
      return out;
    }
    Set<String> seen = new HashSet<>();
    for (String item : chain) {
      String code = normalizeLanguageString(item);
      if (code != null && seen.add(code)) {
        out.add(code);
      }
    }
    return out;
  }

  /** Decodes a stored comma-separated chain; blank storage decodes to null (absent). */
  static List<String> decodeFallbackChain(String stored) {
    if (stored == null || stored.trim().isEmpty()) {
      return null;
    }
    List<String> out = new ArrayList<>();
    Set<String> seen = new HashSet<>();
    for (String part : stored.split(FALLBACK_CHAIN_SEPARATOR, -1)) {
      String code = normalizeLanguageString(part);
      if (code != null && seen.add(code)) {
        out.add(code);
      }
    }
    return out.isEmpty() ? null : out;
  }

  static void validateFormatWrite(LocaleDetail body) {
    if (body == null) {
      return;
    }
    if (Boolean.FALSE.equals(body.getHasFormatProfile())) {
      return;
    }
    if (!Boolean.TRUE.equals(body.getHasFormatProfile()) && body.getFormat() == null) {
      return;
    }
    LocaleFormatSummary src =
        body.getFormat() != null ? body.getFormat() : new LocaleFormatSummary();
    validateFormat(src);
  }

  static void validateFormat(LocaleFormatSummary src) {
    if (src == null) {
      return;
    }
    validateDateTimePattern("datePattern", src.getDatePattern());
    validateDateTimePattern("timePattern", src.getTimePattern());
    validateDateTimePattern("dateTimePattern", src.getDateTimePattern());
    validateCurrencyPattern(src.getCurrencyPattern());
    validateTextDir(src.getTextDir());
    validateMeasurement(src.getMeasurementSystem());
    validateFirstDay(src.getFirstDayOfWeek());
    validateCurrencyCode(src.getCurrencyCode());
    validateSep("decimalSep", src.getDecimalSep(), 4);
    validateSep("groupingSep", src.getGroupingSep(), 4);
    validateMaxLen("defaultTz", src.getDefaultTz(), 64);
    validateMaxLen("numberingSystem", src.getNumberingSystem(), 16);
    validateMaxLen("calendar", src.getCalendar(), 32);
    validateFallbackChain(src.getFallbackChain());
    if (StringUtils.isNotBlank(src.getLanguageString())) {
      String want = normalizeLanguageString(src.getLanguageString());
      if (want != null && !isValidLanguageString(want)) {
        throw new IllegalArgumentException("invalid format languageString: " + src.getLanguageString());
      }
    }
  }

  static void applyFormatFields(PSLocaleFormat row, LocaleFormatSummary src) {
    if (row == null || src == null) {
      return;
    }
    row.setTextDir(src.getTextDir());
    row.setDatePattern(src.getDatePattern());
    row.setTimePattern(src.getTimePattern());
    row.setDateTimePattern(src.getDateTimePattern());
    row.setDecimalSep(src.getDecimalSep());
    row.setGroupingSep(src.getGroupingSep());
    row.setCurrencyCode(src.getCurrencyCode());
    row.setCurrencyPattern(src.getCurrencyPattern());
    row.setFirstDayOfWeek(clearedFirstDay(src.getFirstDayOfWeek()));
    row.setMeasurementSystem(src.getMeasurementSystem());
    row.setDefaultTz(src.getDefaultTz());
    row.setNumberingSystem(src.getNumberingSystem());
    row.setCalendar(src.getCalendar());
    // Omitted-on-full-save preservation: a null chain leaves the stored chain alone so
    // locale PUT clients that predate fallback chains never clear one. An explicit empty
    // list clears (chain-only write). See persistFallbackChainOnly.
    if (src.getFallbackChain() != null) {
      List<String> chain = normalizeFallbackChain(src.getFallbackChain());
      row.setFallbackChain(chain.isEmpty() ? null : String.join(FALLBACK_CHAIN_SEPARATOR, chain));
    }
  }

  static void validateDateTimePattern(String field, String pattern) {
    if (StringUtils.isBlank(pattern)) {
      return;
    }
    try {
      new SimpleDateFormat(pattern.trim(), Locale.ROOT);
    } catch (IllegalArgumentException e) {
      throw new IllegalArgumentException("invalid " + field + " pattern: " + pattern, e);
    }
  }

  static void validateCurrencyPattern(String pattern) {
    if (StringUtils.isBlank(pattern)) {
      return;
    }
    try {
      new DecimalFormat(pattern.trim());
    } catch (IllegalArgumentException e) {
      throw new IllegalArgumentException("invalid currencyPattern pattern: " + pattern, e);
    }
  }

  static void validateTextDir(String textDir) {
    if (StringUtils.isBlank(textDir)) {
      return;
    }
    String v = textDir.trim().toLowerCase(Locale.ROOT);
    if (!PSLocaleFormat.TEXT_DIR_LTR.equals(v) && !PSLocaleFormat.TEXT_DIR_RTL.equals(v)) {
      throw new IllegalArgumentException("invalid textDir: " + textDir);
    }
  }

  static void validateMeasurement(String measurement) {
    if (StringUtils.isBlank(measurement)) {
      return;
    }
    String v = normalizedMeasurement(measurement);
    if (!PSLocaleFormat.MEASUREMENT_US.equals(v)
        && !PSLocaleFormat.MEASUREMENT_UK.equals(v)
        && !PSLocaleFormat.MEASUREMENT_METRIC.equals(v)) {
      throw new IllegalArgumentException("invalid measurementSystem: " + measurement);
    }
  }

  /** Blank or whitespace clears. Stored values are {@code us}, {@code uk}, or {@code metric}. */
  static String normalizedMeasurement(String measurement) {
    if (StringUtils.isBlank(measurement)) {
      return null;
    }
    return measurement.trim().toLowerCase(Locale.ROOT);
  }

  static void validateFirstDay(Integer firstDay) {
    Integer day = clearedFirstDay(firstDay);
    if (day == null) {
      return;
    }
    if (day < PSLocaleFormat.FIRST_DAY_MONDAY || day > PSLocaleFormat.FIRST_DAY_SUNDAY) {
      throw new IllegalArgumentException("invalid firstDayOfWeek: " + firstDay);
    }
  }

  /** JSON null and JAXB's numeric 0 both mean "clear the stored first day of week". */
  static Integer clearedFirstDay(Integer firstDay) {
    if (firstDay == null || firstDay.intValue() == 0) {
      return null;
    }
    return firstDay;
  }

  static void validateCurrencyCode(String code) {
    if (StringUtils.isBlank(code)) {
      return;
    }
    String v = code.trim();
    if (v.length() != 3 || !v.chars().allMatch(Character::isLetter)) {
      throw new IllegalArgumentException("invalid currencyCode: " + code);
    }
  }

  static void validateSep(String field, String value, int maxLen) {
    if (StringUtils.isBlank(value)) {
      return;
    }
    if (value.trim().length() > maxLen) {
      throw new IllegalArgumentException("invalid " + field + ": too long");
    }
  }

  static void validateMaxLen(String field, String value, int maxLen) {
    if (StringUtils.isBlank(value)) {
      return;
    }
    if (value.trim().length() > maxLen) {
      throw new IllegalArgumentException("invalid " + field + ": too long");
    }
  }

  /**
   * Pattern validation for chain entries (a {@code null} chain is omitted, not a write).
   * Membership (known locale) and self-reference are checked in {@link
   * #validateFallbackChainLocales} where the locale catalog is available.
   */
  static void validateFallbackChain(List<String> chain) {
    if (chain == null) {
      return;
    }
    // Normalize first: blanks never survive the wire as list items (a blank-only
    // list is the clear encoding, see isFallbackChainOnlyWrite), so validate the
    // surviving codes.
    for (String code : normalizeFallbackChain(chain)) {
      if (!isValidLanguageString(code)) {
        throw new IllegalArgumentException("invalid fallbackChain entry: " + code);
      }
    }
  }

  /**
   * Membership validation for a chain write: every entry must be a known locale and the chain
   * must not include the locale itself. Runs before any design-WS write so a rejected chain
   * leaves the locale and every other field unchanged.
   */
  private void validateFallbackChainLocales(List<String> chain, String selfLang) {
    List<String> codes = normalizeFallbackChain(chain);
    Set<String> known = new HashSet<>();
    for (PSLocale loc : loadAllLocalesViaDesignWs()) {
      String code = loc == null ? null : normalizeLanguageString(loc.getLanguageString());
      if (code != null) {
        known.add(code);
      }
    }
    String self = normalizeLanguageString(selfLang);
    for (String code : codes) {
      if (code.equals(self)) {
        throw new IllegalArgumentException(
            "fallbackChain must not include the locale itself: " + code);
      }
      if (!known.contains(code)) {
        throw new IllegalArgumentException("unknown fallbackChain locale: " + code);
      }
    }
  }

  /**
   * Applies omitted-field-safe updates. A blank or whitespace label is not a write. Null
   * description, status, baseLocale, and contentUsable leave the stored values. A status-only body (status
   * present, label/description/format omitted) updates enabled status only. {@code allowLabel} is
   * false on create because {@code createLocales} already set the display name.
   */
  static void applyWritableFields(PSLocale loc, LocaleDetail body, boolean allowLabel) {
    if (loc == null || body == null) {
      return;
    }
    if (allowLabel && StringUtils.isNotBlank(body.getLabel())) {
      loc.setDisplayName(body.getLabel().trim());
    }
    if (body.getDescription() != null) {
      loc.setDescription(body.getDescription());
    }
    if (body.getStatus() != null) {
      loc.setStatus(parseStatus(body.getStatus()));
    }
    if (body.getBaseLocale() != null) {
      loc.setBaseLocale(body.getBaseLocale());
    }
    if (body.getContentUsable() != null) {
      loc.setContentUsable(body.getContentUsable());
    }
  }

  static int parseStatus(String status) {
    if (StringUtils.isBlank(status)) {
      throw new IllegalArgumentException("status is required");
    }
    String want = status.trim();
    for (int i = 0; i < PSLocale.STATUS_ENUM.length; i++) {
      if (PSLocale.STATUS_ENUM[i].equalsIgnoreCase(want)) {
        return i;
      }
    }
    throw new IllegalArgumentException("invalid status: " + status);
  }

  static boolean isAlreadyExistsFailure(IllegalArgumentException e) {
    if (e == null) {
      return false;
    }
    return StringUtils.containsIgnoreCase(e.getMessage(), "already exists");
  }

  /**
   * True when the design WS reported an error for the specific requested locale GUID and did not
   * return a result for that GUID.
   */
  static boolean isNotFound(PSErrorResultsException e, IPSGuid requested) {
    if (e == null || requested == null) {
      return false;
    }
    Map<IPSGuid, Object> errors = e.getErrors();
    Map<IPSGuid, Object> results = e.getResults();
    boolean errored = errors != null && errors.containsKey(requested);
    boolean hasResult = results != null && results.containsKey(requested);
    return errored && !hasResult && !hasLockError(e);
  }

  static boolean hasLockError(PSErrorResultsException e) {
    if (e == null || e.getErrors() == null) {
      return false;
    }
    for (Object err : e.getErrors().values()) {
      if (isLockErrorObject(err)) {
        return true;
      }
    }
    return false;
  }

  static boolean isNotLockedError(PSErrorsException e) {
    if (e == null || e.getErrors() == null) {
      return false;
    }
    for (Object err : e.getErrors().values()) {
      if (isLockErrorObject(err)) {
        return true;
      }
    }
    return false;
  }

  static boolean isDependencyError(PSErrorsException e) {
    if (e == null || e.getErrors() == null) {
      return false;
    }
    for (Object err : e.getErrors().values()) {
      String msg = errorMessage(err);
      if (StringUtils.containsIgnoreCase(msg, "depend")) {
        return true;
      }
    }
    return StringUtils.containsIgnoreCase(e.getMessage(), "depend");
  }

  private static boolean isLockErrorObject(Object err) {
    if (err instanceof PSLockErrorException) {
      return true;
    }
    if (err instanceof PSErrorException pe) {
      String msg = pe.getErrorMessage() != null ? pe.getErrorMessage() : pe.getMessage();
      return StringUtils.containsIgnoreCase(msg, "is not locked")
          || StringUtils.containsIgnoreCase(msg, "not locked for");
    }
    return StringUtils.containsIgnoreCase(String.valueOf(err), "is not locked");
  }

  private static String errorMessage(Object err) {
    if (err instanceof PSErrorException pe) {
      return StringUtils.defaultIfBlank(pe.getErrorMessage(), pe.getMessage());
    }
    return err != null ? String.valueOf(err) : null;
  }

  static LocaleDesignLockException mapLockConflict(Exception e) {
    String locker = firstLockLocker(e);
    if (StringUtils.isNotBlank(locker)) {
      return new LocaleDesignLockException("Could not save locale; locked by " + locker, e);
    }
    return new LocaleDesignLockException("Could not save locale; design lock required", e);
  }

  static String firstLockLocker(Exception e) {
    Map<IPSGuid, Object> errors = null;
    if (e instanceof PSErrorResultsException re && re.getErrors() != null) {
      errors = re.getErrors();
    } else if (e instanceof PSErrorsException se && se.getErrors() != null) {
      errors = se.getErrors();
    } else if (e instanceof PSLockErrorException lockErr) {
      return lockErr.getLocker();
    }
    if (errors == null) {
      return null;
    }
    for (Object err : errors.values()) {
      if (err instanceof PSLockErrorException lockErr && StringUtils.isNotBlank(lockErr.getLocker())) {
        return lockErr.getLocker();
      }
    }
    return null;
  }

  private RuntimeException mapCreateFailure(String code, PSErrorException e) {
    if (e instanceof PSLockErrorException) {
      return mapLockConflict(e);
    }
    if (isAlreadyExistsFailure(new IllegalArgumentException(errorMessage(e)))) {
      return new WebApplicationException("Locale already exists: " + code, 409);
    }
    log.error("Failed to create locale via content design WS", e);
    return new IllegalStateException("Failed to create locale", e);
  }

  private RuntimeException mapSaveOrDeleteFailure(String verb, PSErrorsException e) {
    if (isNotLockedError(e)) {
      return mapLockConflict(e);
    }
    if (isDependencyError(e)) {
      return new LocaleDesignLockException("Locale has dependents", e);
    }
    log.error("Failed to {} locale via content design WS", verb, e);
    return new IllegalStateException("Failed to " + verb + " locale", e);
  }

  /** Package-visible for unit tests. */
  static List<LocaleSummary> mapSummaries(List<PSLocale> locales, Set<String> formatLangs) {
    Set<String> formats = formatLangs != null ? formatLangs : Set.of();
    List<LocaleSummary> out = new ArrayList<>();
    if (locales == null) {
      return out;
    }
    for (PSLocale loc : locales) {
      if (loc == null) {
        continue;
      }
      try {
        out.add(toSummary(loc, formats));
      } catch (Exception e) {
        log.debug("Skipping locale {}: {}", loc.getLanguageString(), e.getMessage());
      }
    }
    out.sort(
        Comparator.comparing(
            LocaleSummary::getLanguageString, Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER)));
    return out;
  }

  static PSLocale resolveLocale(List<PSLocale> locales, String idOrLang) {
    if (locales == null || StringUtils.isBlank(idOrLang)) {
      return null;
    }
    if (StringUtils.isNumeric(idOrLang)) {
      int id = Integer.parseInt(idOrLang);
      for (PSLocale loc : locales) {
        if (loc != null && loc.getLocaleId() == id) {
          return loc;
        }
      }
      return null;
    }
    String want = normalizeLanguageString(idOrLang);
    if (want == null) {
      return null;
    }
    for (PSLocale loc : locales) {
      if (loc == null) {
        continue;
      }
      String have = normalizeLanguageString(loc.getLanguageString());
      if (want.equals(have)) {
        return loc;
      }
    }
    return null;
  }

  static LocaleSummary toSummary(PSLocale loc, Set<String> formatLangs) {
    LocaleSummary s = new LocaleSummary();
    s.setGuid(loc.getGUID() == null ? null : ApiUtils.convertGuid(loc.getGUID()));
    s.setId(loc.getLocaleId());
    s.setLanguageString(loc.getLanguageString());
    s.setLabel(loc.getDisplayName());
    s.setDescription(loc.getDescription());
    s.setStatus(mapStatus(loc.getStatus()));
    s.setBaseLocale(loc.isBaseLocale());
    s.setContentUsable(loc.isContentUsable());
    String lang = normalizeLanguageString(loc.getLanguageString());
    s.setHasFormatProfile(lang != null && formatLangs.contains(lang));
    return s;
  }

  static LocaleDetail toDetail(PSLocale loc, PSLocaleFormat format) {
    LocaleDetail d = new LocaleDetail();
    d.setGuid(loc.getGUID() == null ? null : ApiUtils.convertGuid(loc.getGUID()));
    d.setId(loc.getLocaleId());
    d.setLanguageString(loc.getLanguageString());
    d.setLabel(loc.getDisplayName());
    d.setDescription(loc.getDescription());
    d.setStatus(mapStatus(loc.getStatus()));
    d.setBaseLocale(loc.isBaseLocale());
    d.setContentUsable(loc.isContentUsable());
    d.setFormat(toFormatSummary(format));
    d.setHasFormatProfile(format != null);
    d.setDesignGaps(new ArrayList<>(DESIGN_GAPS));
    return d;
  }

  static LocaleFormatSummary toFormatSummary(PSLocaleFormat format) {
    if (format == null) {
      return null;
    }
    LocaleFormatSummary f = new LocaleFormatSummary();
    f.setLanguageString(format.getLanguageString());
    f.setTextDir(format.getTextDir());
    f.setDatePattern(format.getDatePattern());
    f.setTimePattern(format.getTimePattern());
    f.setDateTimePattern(format.getDateTimePattern());
    f.setDecimalSep(format.getDecimalSep());
    f.setGroupingSep(format.getGroupingSep());
    f.setCurrencyCode(format.getCurrencyCode());
    f.setCurrencyPattern(format.getCurrencyPattern());
    f.setFirstDayOfWeek(format.getFirstDayOfWeek());
    f.setMeasurementSystem(format.getMeasurementSystem());
    f.setDefaultTz(format.getDefaultTz());
    f.setNumberingSystem(format.getNumberingSystem());
    f.setCalendar(format.getCalendar());
    f.setFallbackChain(decodeFallbackChain(format.getFallbackChain()));
    return f;
  }

  static String mapStatus(int status) {
    if (status >= 0 && status < PSLocale.STATUS_ENUM.length) {
      return PSLocale.STATUS_ENUM[status];
    }
    return "unknown";
  }
}
