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
import jakarta.ws.rs.WebApplicationException;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Configuration catalog adaptor (#9029 Slice 1): RBAC read, search/filter, and the hard rule that
 * secret values are never returned raw — only {@code ********} plus a configured flag.
 */
@Tag("UnitTest")
class ConfigurationCatalogAdaptorTest {

  private static final String RAW_SECRET = "s3cr3t-mail-password-value";

  private static ConfigurationCatalogAdaptor adaptor(Map<String, String> props) {
    return new ConfigurationCatalogAdaptor(
        () -> true, props::get, () -> Map.of("requestRoot", "Rhythmyx", "userSessionTimeout", "900"));
  }

  private static ConfigurationCatalogEntry byKey(
      List<ConfigurationCatalogEntry> entries, String key) {
    return entries.stream()
        .filter(e -> e.getKey().equals(key))
        .findFirst()
        .orElseThrow(() -> new AssertionError("missing entry " + key));
  }

  @Test
  void catalogCoversBothSourceFiles() {
    List<ConfigurationCatalogEntry> all = adaptor(Map.of()).listEntries(null, null, null);
    assertTrue(all.stream().anyMatch(e -> "server.properties".equals(e.getSourceFile())));
    assertTrue(all.stream().anyMatch(e -> "config.xml".equals(e.getSourceFile())));
    assertTrue(all.size() >= 30, "Server/JVM catalog should be substantive, was " + all.size());
    for (ConfigurationCatalogEntry e : all) {
      assertNotNull(e.getKey());
      assertNotNull(e.getCategory());
      assertNotNull(e.getDataType());
      assertNotNull(e.getRestartRequired());
      assertNotNull(e.getVisibility());
    }
  }

  @Test
  void secretValueIsAlwaysMaskedNeverRaw() {
    ConfigurationCatalogAdaptor adaptor = adaptor(Map.of("auth.mail.password", RAW_SECRET));
    ConfigurationCatalogEntry secret = adaptor.findEntryByKey("auth.mail.password");
    assertEquals("********", secret.getCurrentValue());
    assertFalse(secret.getCurrentValue().contains(RAW_SECRET));
    assertTrue(secret.getSecret());
    assertTrue(secret.getSecretConfigured());
    // List path masks identically.
    ConfigurationCatalogEntry listed =
        byKey(adaptor.listEntries(null, null, null), "auth.mail.password");
    assertEquals("********", listed.getCurrentValue());
    // Raw secret must not appear anywhere in the serialized-ish field set.
    for (var field : ConfigurationCatalogEntry.class.getDeclaredFields()) {
      field.setAccessible(true);
      try {
        Object v = field.get(secret);
        if (v instanceof String s) {
          assertFalse(s.contains(RAW_SECRET), "raw secret leaked via field " + field.getName());
        }
      } catch (IllegalAccessException e) {
        throw new AssertionError(e);
      }
    }
  }

  @Test
  void unsetSecretIsNullValueAndNotConfigured() {
    ConfigurationCatalogEntry secret = adaptor(Map.of()).findEntryByKey("auth.mail.password");
    assertNull(secret.getCurrentValue());
    assertFalse(secret.getSecretConfigured());
  }

  @Test
  void passwordPolicyKnobIsNotMasked() {
    // auth.password.minLength mentions "password" but is a public integer policy knob.
    ConfigurationCatalogEntry entry =
        adaptor(Map.of("auth.password.minLength", "14")).findEntryByKey("auth.password.minLength");
    assertFalse(entry.getSecret());
    assertEquals("14", entry.getCurrentValue());
    assertTrue(entry.getModifiedFromDefault());
  }

  @Test
  void nonSecretLiveValueAndModifiedFromDefault() {
    ConfigurationCatalogAdaptor adaptor =
        adaptor(Map.of("bindPort", "8080", "requestTimeMax", "60"));
    ConfigurationCatalogEntry changed = adaptor.findEntryByKey("bindPort");
    assertEquals("8080", changed.getCurrentValue());
    assertEquals("9992", changed.getDefaultValue());
    assertTrue(changed.getModifiedFromDefault());
    assertTrue(changed.getRestartRequired());
    // Same-as-default live value is not "modified".
    assertFalse(adaptor.findEntryByKey("requestTimeMax").getModifiedFromDefault());
    // Absent live value falls back to default for the modified comparison.
    assertFalse(adaptor(Map.of()).findEntryByKey("bindPort").getModifiedFromDefault());
  }

  @Test
  void configXmlValuesComeFromXmlLookupNotProperties() {
    ConfigurationCatalogAdaptor adaptor = adaptor(Map.of("requestRoot", "WRONG"));
    ConfigurationCatalogEntry entry = adaptor.findEntryByKey("requestRoot");
    assertEquals("Rhythmyx", entry.getCurrentValue());
    assertEquals("config.xml", entry.getSourceFile());
    ConfigurationCatalogEntry timeout = adaptor.findEntryByKey("userSessionTimeout");
    assertEquals("900", timeout.getCurrentValue());
    assertTrue(timeout.getModifiedFromDefault());
  }

  @Test
  void searchMatchesKeyDisplayDescriptionCategoryAndSource() {
    ConfigurationCatalogAdaptor adaptor = adaptor(Map.of());
    assertEquals(1, adaptor.listEntries("bindPort", null, null).size());
    assertTrue(adaptor.listEntries("thread", null, null).stream()
        .allMatch(e -> (e.getKey() + e.getDisplayName() + e.getDescription() + e.getCategory())
            .toLowerCase().contains("thread")));
    assertTrue(adaptor.listEntries("zzz-no-match-zzz", null, null).isEmpty());
  }

  @Test
  void categoryAndSourceFileFiltersAreExactCaseInsensitive() {
    ConfigurationCatalogAdaptor adaptor = adaptor(Map.of());
    List<ConfigurationCatalogEntry> security =
        adaptor.listEntries(null, "security", null);
    assertFalse(security.isEmpty());
    assertTrue(security.stream().allMatch(e -> "Security".equals(e.getCategory())));
    List<ConfigurationCatalogEntry> xml =
        adaptor.listEntries(null, null, "CONFIG.XML");
    assertTrue(xml.stream().allMatch(e -> "config.xml".equals(e.getSourceFile())));
    assertTrue(adaptor.listEntries(null, "NoSuchCategory", null).isEmpty());
  }

  @Test
  void unknownKeyReturnsNull() {
    assertNull(adaptor(Map.of()).findEntryByKey("no.such.key"));
    assertNull(adaptor(Map.of()).findEntryByKey(null));
  }

  @Test
  void nonPrivilegedCallerIs403ForListAndDetail() {
    ConfigurationCatalogAdaptor denied =
        new ConfigurationCatalogAdaptor(() -> false, k -> "x", Map::of);
    WebApplicationException listEx = assertThrows(
        WebApplicationException.class, () -> denied.listEntries(null, null, null));
    assertEquals(403, listEx.getResponse().getStatus());
    // Detail must 403 before lookup (no existence oracle for unknown keys).
    WebApplicationException detailEx = assertThrows(
        WebApplicationException.class, () -> denied.findEntryByKey("no.such.key"));
    assertEquals(403, detailEx.getResponse().getStatus());
  }

  @Test
  void secretHeuristicMasksCredentialLikeKeysButNotTtls() {
    // Direct catalog-level pin for the defense-in-depth heuristic.
    ConfigurationCatalog.Definition credential = new ConfigurationCatalog.Definition(
        "smtpPassword", "SMTP password", "desc", "Security", "server.properties", "string", "",
        false, true, "ADMIN");
    assertTrue(ConfigurationCatalog.isSecret(credential));
    ConfigurationCatalog.Definition ttl = new ConfigurationCatalog.Definition(
        "auth.token.passwordResetTtlMinutes", "Reset TTL", "desc", "Security",
        "server.properties", "integer", "20", false, false, "ADMIN");
    assertFalse(ConfigurationCatalog.isSecret(ttl));
  }
}
