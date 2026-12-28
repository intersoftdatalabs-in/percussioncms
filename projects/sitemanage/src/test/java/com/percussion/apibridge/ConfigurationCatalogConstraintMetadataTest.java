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
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.configcatalog.ConfigurationCatalogEntry;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Schema-driven constraint metadata pinned against the authoritative validation rules (#9397).
 *
 * <p>{@code allowedValues}, {@code allowEmpty}, {@code minValue}, and {@code maxValue} are
 * derived from the same tables/rule helpers {@code validateAndNormalize} uses, so the editor
 * controls and server-side 400 validation cannot drift. These tests assert the exact metadata
 * for representative enum, boolean, numeric, path, and list keys plus exhaustive parity across
 * every static catalog definition.
 */
@Tag("UnitTest")
class ConfigurationCatalogConstraintMetadataTest {

  private static ConfigurationCatalog.Definition def(String key) {
    ConfigurationCatalog.Definition definition = ConfigurationCatalog.findByKey(key);
    assertNotNull(definition, "catalog definition for " + key);
    return definition;
  }

  private static ConfigurationCatalogEntry entry(String key) {
    return ConfigurationCatalog.toEntry(def(key), null);
  }

  private static String validate(ConfigurationCatalog.Definition definition, String value) {
    return ConfigurationCatalog.validateAndNormalize(definition, value);
  }

  @Test
  void enumKeysExposeSortedAllowedValuesAndAllowEmpty() {
    ConfigurationCatalogEntry logTo = entry("logTo");
    assertEquals(List.of("DBMS", "FILE"), logTo.getAllowedValues());
    assertEquals(Boolean.FALSE, logTo.getAllowEmpty());
    assertNull(logTo.getMinValue());
    assertNull(logTo.getMaxValue());

    // Empty is the shipped unset state when no fronting proxy is used.
    ConfigurationCatalogEntry proxyProtocol = entry("proxyProtocol");
    assertEquals(List.of("http", "https"), proxyProtocol.getAllowedValues());
    assertEquals(Boolean.TRUE, proxyProtocol.getAllowEmpty());

    ConfigurationCatalogEntry sameSite = entry("sameSiteCookieMode");
    assertEquals(List.of("Lax", "None", "Strict"), sameSite.getAllowedValues());
    assertEquals(Boolean.FALSE, sameSite.getAllowEmpty());

    // Exact-case enum rule: every literal is exposed and empty is rejected.
    ConfigurationCatalogEntry acl = entry("psxAcl.multiMembershipBehavior");
    assertEquals(
        List.of(
            "mergeMaximumAccess",
            "mergeMinimumAccess",
            "useMaximumAccess",
            "useMinimumAccess"),
        acl.getAllowedValues());
    assertEquals(Boolean.FALSE, acl.getAllowEmpty());

    // Blank defers to the consumer default (actionPanel).
    ConfigurationCatalogEntry notification = entry("notificationUrlTarget");
    assertEquals(List.of("actionPanel", "activeAssembly"), notification.getAllowedValues());
    assertEquals(Boolean.TRUE, notification.getAllowEmpty());
  }

  @Test
  void vocabularyRestrictedBooleansExposeClosedAllowedValues() {
    ConfigurationCatalogEntry yesNo = entry("psxLogger.logErrors");
    assertEquals(List.of("yes", "no"), yesNo.getAllowedValues());
    assertEquals(Boolean.FALSE, yesNo.getAllowEmpty());

    ConfigurationCatalogEntry yN = entry("disableSandboxSecurity");
    assertEquals(List.of("y", "n"), yN.getAllowedValues());
    assertEquals(Boolean.FALSE, yN.getAllowEmpty());

    ConfigurationCatalogEntry trueFalseOnly = entry("allowCredentials");
    assertEquals(List.of("true", "false"), trueFalseOnly.getAllowedValues());
    assertEquals(Boolean.FALSE, trueFalseOnly.getAllowEmpty());

    // Tri-state break-glass override: empty defers to the per-provider flags.
    ConfigurationCatalogEntry breakGlass = entry("auth.sso.breakGlassLocalAdminEnabled");
    assertEquals(List.of("true", "false"), breakGlass.getAllowedValues());
    assertEquals(Boolean.TRUE, breakGlass.getAllowEmpty());

    // Generic booleans accept all four tokens; they keep the curated UI vocabulary and carry
    // no closed allowedValues list (empty still rejected).
    ConfigurationCatalogEntry generic = entry("caseSensitiveUrl");
    assertNull(generic.getAllowedValues());
    assertEquals(Boolean.FALSE, generic.getAllowEmpty());
  }

  @Test
  void boundedNumericKeysExposeInclusiveMinAndMax() {
    ConfigurationCatalogEntry port = entry("bindPort");
    assertEquals(1L, port.getMinValue());
    assertEquals(65535L, port.getMaxValue());
    assertEquals(Boolean.FALSE, port.getAllowEmpty());
    assertNull(port.getAllowedValues());

    ConfigurationCatalogEntry delay = entry("responseCloseDelay");
    assertEquals(10L, delay.getMinValue());
    assertNull(delay.getMaxValue());

    ConfigurationCatalogEntry minLength = entry("auth.password.minLength");
    assertEquals(1L, minLength.getMinValue());
    assertEquals(128L, minLength.getMaxValue());

    ConfigurationCatalogEntry remember = entry("auth.mfa.rememberDeviceDays");
    assertEquals(0L, remember.getMinValue());
    assertEquals(90L, remember.getMaxValue());

    ConfigurationCatalogEntry userThreadMin = entry("userThreadMin");
    assertEquals(0L, userThreadMin.getMinValue());
    assertNull(userThreadMin.getMaxValue());

    ConfigurationCatalogEntry mode = entry("defaultActiveAssemblyMode");
    assertEquals(0L, mode.getMinValue());
    assertEquals(1L, mode.getMaxValue());

    ConfigurationCatalogEntry cacheMemory = entry("psxServerCacheSettings.maxMemory");
    assertEquals(-1L, cacheMemory.getMinValue());
    assertNull(cacheMemory.getMaxValue());

    // Valid values are -1 (unlimited) or positive; 0 is rejected by validation while the
    // metadata still carries the inclusive lower bound of -1.
    ConfigurationCatalogEntry cachePage = entry("psxServerCacheSettings.maxPageSize");
    assertEquals(-1L, cachePage.getMinValue());
    assertNull(cachePage.getMaxValue());
  }

  @Test
  void freeFormListAndPathKeysCarryOnlyAllowEmpty() {
    ConfigurationCatalogEntry freeForm = entry("domain");
    assertNull(freeForm.getAllowedValues());
    assertNull(freeForm.getMinValue());
    assertNull(freeForm.getMaxValue());
    assertEquals(Boolean.TRUE, freeForm.getAllowEmpty());

    ConfigurationCatalogEntry list = entry("allowedOrigins");
    assertNull(list.getAllowedValues());
    assertNull(list.getMinValue());
    assertNull(list.getMaxValue());
    assertEquals(Boolean.TRUE, list.getAllowEmpty());

    ConfigurationCatalogEntry path = entry("psxSearchConfig.indexRootDir");
    assertNull(path.getAllowedValues());
    assertNull(path.getMinValue());
    assertNull(path.getMaxValue());
    assertEquals(Boolean.FALSE, path.getAllowEmpty());
  }

  /**
   * Single-source-of-truth guard: for every static catalog definition the emitted {@code
   * allowEmpty} flag must match whether the write validator actually accepts an empty string.
   */
  @Test
  void allowEmptyMetadataMatchesValidationForEveryStaticDefinition() {
    for (ConfigurationCatalog.Definition definition : ConfigurationCatalog.DEFINITIONS) {
      boolean acceptsEmpty;
      try {
        validate(definition, "");
        acceptsEmpty = true;
      } catch (IllegalArgumentException e) {
        acceptsEmpty = false;
      }
      ConfigurationCatalogEntry entry =
          ConfigurationCatalog.toEntry(definition, definition.defaultValue());
      assertEquals(
          acceptsEmpty,
          entry.getAllowEmpty(),
          "allowEmpty metadata drifted from validation for key " + definition.key());
    }
  }

  /**
   * Single-source-of-truth guard: every {@code allowedValues} entry validates, unknown values
   * are rejected, enum boolean keys all validate, and numeric min/max bounds match the
   * validator's accept/reject behavior at the boundary.
   */
  @Test
  void constraintMetadataParityWithValidationAcrossCatalog() {
    Set<String> zeroExcludedLongKeys =
        Set.of("psxServerCacheSettings.maxPageSize", "psxServerCacheSettings.agingTime");
    for (ConfigurationCatalog.Definition definition : ConfigurationCatalog.DEFINITIONS) {
      ConfigurationCatalogEntry entry =
          ConfigurationCatalog.toEntry(definition, definition.defaultValue());
      List<String> allowed = entry.getAllowedValues();
      if (allowed != null) {
        assertFalse(allowed.isEmpty(), "empty allowedValues for " + definition.key());
        for (String value : allowed) {
          validate(definition, value);
        }
        assertThrows(
            IllegalArgumentException.class,
            () -> validate(definition, "zz-not-an-allowed-value"),
            "unknown value should be rejected for " + definition.key());
      }
      String type = definition.dataType();
      if ("integer".equals(type) || "long".equals(type)) {
        assertTrue(
            entry.getMinValue() != null || entry.getMaxValue() != null,
            "numeric key without bounds metadata: " + definition.key());
        if (entry.getMinValue() != null) {
          long min = entry.getMinValue();
          assertEquals(Long.toString(min), validate(definition, Long.toString(min)));
          if (!zeroExcludedLongKeys.contains(definition.key())) {
            assertThrows(
                IllegalArgumentException.class,
                () -> validate(definition, Long.toString(min - 1)),
                "min-1 should be rejected for " + definition.key());
          }
          if (zeroExcludedLongKeys.contains(definition.key())) {
            assertEquals("-1", validate(definition, "-1"));
            assertThrows(
                IllegalArgumentException.class,
                () -> validate(definition, "0"),
                "0 should be rejected for " + definition.key());
            assertEquals("1", validate(definition, "1"));
          }
        }
        if (entry.getMaxValue() != null) {
          long max = entry.getMaxValue();
          assertEquals(Long.toString(max), validate(definition, Long.toString(max)));
          assertThrows(
              IllegalArgumentException.class,
              () -> validate(definition, Long.toString(max + 1)),
              "max+1 should be rejected for " + definition.key());
        }
      } else {
        assertNull(entry.getMinValue(), "non-numeric key has minValue: " + definition.key());
        assertNull(entry.getMaxValue(), "non-numeric key has maxValue: " + definition.key());
      }
    }
  }

  @Test
  void adaptorEntriesCarryConstraintMetadata() {
    ConfigurationCatalogAdaptor adaptor =
        new ConfigurationCatalogAdaptor(
            () -> true, () -> true, k -> null, Map::of, null, null, null, null, null, null);

    ConfigurationCatalogEntry port = adaptor.findEntryByKey("bindPort");
    assertNotNull(port);
    assertEquals(1L, port.getMinValue());
    assertEquals(65535L, port.getMaxValue());
    assertEquals(Boolean.FALSE, port.getAllowEmpty());

    ConfigurationCatalogEntry logTo = adaptor.findEntryByKey("logTo");
    assertNotNull(logTo);
    assertEquals(List.of("DBMS", "FILE"), logTo.getAllowedValues());

    List<ConfigurationCatalogEntry> list = adaptor.listEntries("auth.mfa.mode", null, null);
    assertEquals(1, list.size());
    assertEquals(
        List.of("cohort", "disabled", "off", "optional", "required"),
        list.get(0).getAllowedValues());
    assertEquals(Boolean.FALSE, list.get(0).getAllowEmpty());
  }
}
