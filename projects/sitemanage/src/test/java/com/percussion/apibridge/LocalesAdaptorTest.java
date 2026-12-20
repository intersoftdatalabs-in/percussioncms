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

package com.percussion.apibridge;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.percussion.i18n.PSLocale;
import com.percussion.i18n.PSLocaleFormat;
import com.percussion.rest.locales.LocaleDetail;
import com.percussion.rest.locales.LocaleFormatSummary;
import com.percussion.rest.locales.LocaleSummary;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.webservices.content.IPSContentDesignWs;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

@Tag("UnitTest")
class LocalesAdaptorTest {

  @Test
  void mapSummaries_mapsBaseFlagStatusAndFormatPresence() {
    PSLocale en = mock(PSLocale.class);
    when(en.getLocaleId()).thenReturn(1);
    when(en.getGUID()).thenReturn(new PSGuid(PSTypeEnum.LOCALE, 1L));
    when(en.getLanguageString()).thenReturn("en-us");
    when(en.getDisplayName()).thenReturn("English");
    when(en.getDescription()).thenReturn("US English");
    when(en.getStatus()).thenReturn(PSLocale.STATUS_ACTIVE);
    when(en.isBaseLocale()).thenReturn(false);
    when(en.isContentUsable()).thenReturn(true);

    PSLocale ar = mock(PSLocale.class);
    when(ar.getLocaleId()).thenReturn(2);
    when(ar.getGUID()).thenReturn(new PSGuid(PSTypeEnum.LOCALE, 2L));
    when(ar.getLanguageString()).thenReturn("ar");
    when(ar.getDisplayName()).thenReturn("Arabic");
    when(ar.getDescription()).thenReturn(null);
    when(ar.getStatus()).thenReturn(PSLocale.STATUS_ACTIVE);
    when(ar.isBaseLocale()).thenReturn(true);
    when(ar.isContentUsable()).thenReturn(false);

    List<LocaleSummary> out = LocalesAdaptor.mapSummaries(List.of(en, ar), Set.of("en-us"));
    assertEquals(2, out.size());
    assertNotNull(out.get(0).getGuid(), "summary must expose canonical LOCALE guid for Object ACL");
    assertEquals(
        new PSGuid(PSTypeEnum.LOCALE, 2L).toString(), out.get(0).getGuid().getStringValue());
    assertNotNull(out.get(1).getGuid());
    assertEquals(
        new PSGuid(PSTypeEnum.LOCALE, 1L).toString(), out.get(1).getGuid().getStringValue());
    assertEquals(Boolean.FALSE, out.get(0).getContentUsable());
    assertEquals(Boolean.TRUE, out.get(1).getContentUsable());
    assertEquals("ar", out.get(0).getLanguageString());
    assertEquals(Boolean.TRUE, out.get(0).getBaseLocale());
    assertEquals(Boolean.FALSE, out.get(0).getHasFormatProfile());
    assertEquals("en-us", out.get(1).getLanguageString());
    assertEquals(Boolean.TRUE, out.get(1).getHasFormatProfile());
    assertEquals("active", out.get(1).getStatus());
  }

  @Test
  void toDetail_includesFormatAndDesignGaps() {
    PSLocale en = mock(PSLocale.class);
    when(en.getLocaleId()).thenReturn(1);
    when(en.getGUID()).thenReturn(new PSGuid(PSTypeEnum.LOCALE, 1L));
    when(en.getLanguageString()).thenReturn("en-us");
    when(en.getDisplayName()).thenReturn("English");
    when(en.getDescription()).thenReturn("desc");
    when(en.getStatus()).thenReturn(PSLocale.STATUS_ACTIVE);
    when(en.isBaseLocale()).thenReturn(false);
    when(en.isContentUsable()).thenReturn(false);

    PSLocaleFormat fmt = mock(PSLocaleFormat.class);
    when(fmt.getLanguageString()).thenReturn("en-us");
    when(fmt.getTextDir()).thenReturn(PSLocaleFormat.TEXT_DIR_LTR);
    when(fmt.getDatePattern()).thenReturn("MM/dd/yyyy");
    when(fmt.getCurrencyCode()).thenReturn("USD");

    LocaleDetail d = LocalesAdaptor.toDetail(en, fmt);
    assertEquals("en-us", d.getLanguageString());
    assertNotNull(d.getGuid(), "detail must expose canonical LOCALE guid for Object ACL");
    assertEquals(new PSGuid(PSTypeEnum.LOCALE, 1L).toString(), d.getGuid().getStringValue());
    assertEquals(Boolean.FALSE, d.getContentUsable());
    assertEquals(Boolean.TRUE, d.getHasFormatProfile());
    assertNotNull(d.getFormat());
    assertEquals("ltr", d.getFormat().getTextDir());
    assertEquals("MM/dd/yyyy", d.getFormat().getDatePattern());
    assertNotNull(d.getDesignGaps());
    assertFalse(d.getDesignGaps().isEmpty());
    assertEquals("LOC_FORMAT_CHAIN_RUNTIME_ONLY", d.getDesignGaps().get(0).getCode());
    assertFalse(
        d.getDesignGaps().stream()
            .anyMatch(g -> g.getMessage().contains("RXLOCALEFORMAT create")));
  }

  @Test
  void validateFormat_rejectsInvalidDatePattern() {
    com.percussion.rest.locales.LocaleFormatSummary src =
        new com.percussion.rest.locales.LocaleFormatSummary();
    src.setDatePattern("'unclosed");
    IllegalArgumentException ex =
        org.junit.jupiter.api.Assertions.assertThrows(
            IllegalArgumentException.class, () -> LocalesAdaptor.validateFormat(src));
    assertTrue(ex.getMessage().contains("datePattern"));
  }

  @Test
  void validateFormat_rejectsInvalidTimePattern() {
    com.percussion.rest.locales.LocaleFormatSummary src =
        new com.percussion.rest.locales.LocaleFormatSummary();
    src.setTimePattern("'unclosed");
    IllegalArgumentException ex =
        org.junit.jupiter.api.Assertions.assertThrows(
            IllegalArgumentException.class, () -> LocalesAdaptor.validateFormat(src));
    assertTrue(ex.getMessage().contains("timePattern"));
  }

  @Test
  void validateFormat_rejectsInvalidDateTimePattern() {
    com.percussion.rest.locales.LocaleFormatSummary src =
        new com.percussion.rest.locales.LocaleFormatSummary();
    src.setDateTimePattern("'unclosed");
    IllegalArgumentException ex =
        org.junit.jupiter.api.Assertions.assertThrows(
            IllegalArgumentException.class, () -> LocalesAdaptor.validateFormat(src));
    assertTrue(ex.getMessage().contains("dateTimePattern"));
  }

  @Test
  void validateFormat_rejectsLongDecimalSep() {
    com.percussion.rest.locales.LocaleFormatSummary src =
        new com.percussion.rest.locales.LocaleFormatSummary();
    src.setDecimalSep(".....");
    IllegalArgumentException ex =
        org.junit.jupiter.api.Assertions.assertThrows(
            IllegalArgumentException.class, () -> LocalesAdaptor.validateFormat(src));
    assertTrue(ex.getMessage().contains("decimalSep"));
  }

  @Test
  void validateFormat_rejectsLongGroupingSep() {
    com.percussion.rest.locales.LocaleFormatSummary src =
        new com.percussion.rest.locales.LocaleFormatSummary();
    src.setGroupingSep(".....");
    IllegalArgumentException ex =
        org.junit.jupiter.api.Assertions.assertThrows(
            IllegalArgumentException.class, () -> LocalesAdaptor.validateFormat(src));
    assertTrue(ex.getMessage().contains("groupingSep"));
  }

  @Test
  void validateFormat_rejectsInvalidCurrencyCode() {
    com.percussion.rest.locales.LocaleFormatSummary src =
        new com.percussion.rest.locales.LocaleFormatSummary();
    src.setCurrencyCode("USDD");
    IllegalArgumentException ex =
        org.junit.jupiter.api.Assertions.assertThrows(
            IllegalArgumentException.class, () -> LocalesAdaptor.validateFormat(src));
    assertTrue(ex.getMessage().contains("currencyCode"));
  }

  @Test
  void validateFormat_rejectsInvalidFirstDayOfWeek() {
    com.percussion.rest.locales.LocaleFormatSummary src =
        new com.percussion.rest.locales.LocaleFormatSummary();
    src.setFirstDayOfWeek(0);
    LocalesAdaptor.validateFormat(src);
    src.setFirstDayOfWeek(8);
    IllegalArgumentException ex =
        org.junit.jupiter.api.Assertions.assertThrows(
            IllegalArgumentException.class, () -> LocalesAdaptor.validateFormat(src));
    assertTrue(ex.getMessage().contains("firstDayOfWeek"));
  }

  @Test
  void validateFormat_rejectsInvalidMeasurementSystem() {
    com.percussion.rest.locales.LocaleFormatSummary src =
        new com.percussion.rest.locales.LocaleFormatSummary();
    src.setMeasurementSystem("imperial");
    IllegalArgumentException ex =
        org.junit.jupiter.api.Assertions.assertThrows(
            IllegalArgumentException.class, () -> LocalesAdaptor.validateFormat(src));
    assertTrue(ex.getMessage().contains("measurementSystem"));
  }

  @Test
  void validateFormat_acceptsCommonPatterns() {
    com.percussion.rest.locales.LocaleFormatSummary src =
        new com.percussion.rest.locales.LocaleFormatSummary();
    src.setDatePattern("yyyy-MM-dd");
    src.setTimePattern("HH:mm:ss");
    src.setCurrencyPattern("#,##0.00");
    src.setTextDir("ltr");
    src.setMeasurementSystem("metric");
    src.setFirstDayOfWeek(1);
    src.setCurrencyCode("USD");
    LocalesAdaptor.validateFormat(src);
  }

  @Test
  void resolveLocale_normalizesLanguageStringAndAcceptsId() {
    PSLocale en = mock(PSLocale.class);
    when(en.getLocaleId()).thenReturn(7);
    when(en.getLanguageString()).thenReturn("en-us");
    List<PSLocale> all = List.of(en);

    assertEquals(en, LocalesAdaptor.resolveLocale(all, "7"));
    assertEquals(en, LocalesAdaptor.resolveLocale(all, "EN_US"));
    assertEquals(en, LocalesAdaptor.resolveLocale(all, "en-us"));
    assertNull(LocalesAdaptor.resolveLocale(all, "fr-fr"));
  }

  @Test
  void normalizeLanguageString_matchesFormatKeying() {
    assertEquals("en-us", LocalesAdaptor.normalizeLanguageString("EN_US"));
    assertEquals("ar", LocalesAdaptor.normalizeLanguageString(" ar "));
    assertNull(LocalesAdaptor.normalizeLanguageString("  "));
  }

  @Test
  void isSafeLocaleKey_rejectsPathTraversal() {
    assertTrue(LocalesAdaptor.isSafeLocaleKey("en-us"));
    assertTrue(LocalesAdaptor.isSafeLocaleKey("1"));
    assertFalse(LocalesAdaptor.isSafeLocaleKey("../x"));
    assertFalse(LocalesAdaptor.isSafeLocaleKey("a/b"));
    assertFalse(LocalesAdaptor.isSafeLocaleKey(null));
  }

  @Test
  void applyWritableFields_statusOnlyLeavesLabelAndDescription() {
    PSLocale loc = new PSLocale("en-us", "English", "US English", PSLocale.STATUS_ACTIVE);
    LocaleDetail body = new LocaleDetail();
    body.setStatus("inactive");
    LocalesAdaptor.applyWritableFields(loc, body, true);
    assertEquals("English", loc.getDisplayName());
    assertEquals("US English", loc.getDescription());
    assertEquals(PSLocale.STATUS_INACTIVE, loc.getStatus());
  }

  @Test
  void applyWritableFields_contentUsableOnlyLeavesOtherFields() {
    PSLocale loc = new PSLocale("en-us", "English", "US English", PSLocale.STATUS_ACTIVE);
    assertTrue(loc.isContentUsable(), "precondition: new locales default to usable");
    LocaleDetail body = new LocaleDetail();
    body.setContentUsable(false);
    LocalesAdaptor.applyWritableFields(loc, body, true);
    assertFalse(loc.isContentUsable());
    assertEquals("English", loc.getDisplayName());
    assertEquals("US English", loc.getDescription());
    assertEquals(PSLocale.STATUS_ACTIVE, loc.getStatus());

    LocaleDetail nullBody = new LocaleDetail();
    LocalesAdaptor.applyWritableFields(loc, nullBody, true);
    assertFalse(loc.isContentUsable(), "null flag leaves the stored value");
  }

  @Test
  void mapStatus_knownAndUnknown() {
    assertEquals("active", LocalesAdaptor.mapStatus(PSLocale.STATUS_ACTIVE));
    assertEquals("inactive", LocalesAdaptor.mapStatus(PSLocale.STATUS_INACTIVE));
    assertEquals("unknown", LocalesAdaptor.mapStatus(-5));
  }

  @Test
  void persistFormatIfRequested_partialWriteDispatchLeavesOtherFields() {
    PSLocaleFormat existing = new PSLocaleFormat("en-us");
    existing.setDatePattern("MM/dd/yyyy");
    existing.setTextDir("ltr");
    List<PSLocaleFormat> saved = new ArrayList<>();
    List<String> deleted = new ArrayList<>();
    LocalesAdaptor adaptor =
        new LocalesAdaptor(
            mock(IPSContentDesignWs.class),
            lang -> Optional.of(existing),
            Set::of,
            () -> true,
            saved::add,
            deleted::add);

    LocaleDetail body = new LocaleDetail();
    LocaleFormatSummary fmt = new LocaleFormatSummary();
    fmt.setCalendar("gregory");
    body.setFormat(fmt);
    adaptor.persistFormatIfRequested("en-us", body);

    assertEquals(1, saved.size());
    assertEquals("gregory", saved.get(0).getCalendar());
    assertEquals("MM/dd/yyyy", saved.get(0).getDatePattern());
    assertEquals("ltr", saved.get(0).getTextDir());
    assertTrue(deleted.isEmpty());
  }

  @Test
  void persistFormatIfRequested_fullWriteSavesAllRequestedFields() {
    List<PSLocaleFormat> saved = new ArrayList<>();
    List<String> deleted = new ArrayList<>();
    LocalesAdaptor adaptor =
        new LocalesAdaptor(
            mock(IPSContentDesignWs.class),
            lang -> Optional.empty(),
            Set::of,
            () -> true,
            saved::add,
            deleted::add);

    LocaleDetail body = new LocaleDetail();
    LocaleFormatSummary fmt = new LocaleFormatSummary();
    fmt.setDatePattern("yyyy-MM-dd");
    fmt.setTextDir("ltr");
    body.setFormat(fmt);
    adaptor.persistFormatIfRequested("en-us", body);

    assertEquals(1, saved.size());
    assertEquals("yyyy-MM-dd", saved.get(0).getDatePattern());
    assertEquals("ltr", saved.get(0).getTextDir());
    assertTrue(deleted.isEmpty());
  }

  @Test
  void persistFormatIfRequested_clearDeletesProfileWithoutSaving() {
    List<PSLocaleFormat> saved = new ArrayList<>();
    List<String> deleted = new ArrayList<>();
    LocalesAdaptor adaptor =
        new LocalesAdaptor(
            mock(IPSContentDesignWs.class),
            lang -> Optional.empty(),
            Set::of,
            () -> true,
            saved::add,
            deleted::add);

    LocaleDetail body = new LocaleDetail();
    body.setHasFormatProfile(Boolean.FALSE);
    adaptor.persistFormatIfRequested("en-us", body);

    assertEquals(List.of("en-us"), deleted);
    assertTrue(saved.isEmpty());
  }

  @Test
  void persistFormatIfRequested_noFormatRequestIsNoOp() {
    List<PSLocaleFormat> saved = new ArrayList<>();
    List<String> deleted = new ArrayList<>();
    LocalesAdaptor adaptor =
        new LocalesAdaptor(
            mock(IPSContentDesignWs.class),
            lang -> Optional.empty(),
            Set::of,
            () -> true,
            saved::add,
            deleted::add);

    adaptor.persistFormatIfRequested("en-us", new LocaleDetail());
    adaptor.persistFormatIfRequested("en-us", null);
    adaptor.persistFormatIfRequested(null, new LocaleDetail());

    assertTrue(saved.isEmpty());
    assertTrue(deleted.isEmpty());
  }
}
