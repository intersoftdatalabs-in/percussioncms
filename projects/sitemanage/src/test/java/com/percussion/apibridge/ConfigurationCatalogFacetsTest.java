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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.configcatalog.ConfigurationCatalogEntry;
import com.percussion.rest.configcatalog.ConfigurationCatalogFacets;
import jakarta.ws.rs.WebApplicationException;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Server-driven configuration catalog facets and server-side browse filtering (#9482, child of
 * #9029): facets enumerate the visible categories/source files and summary counts; the
 * {@code modifiedOnly}/{@code pendingRestart}/{@code readOnly}/{@code visibility} filters combine
 * with the existing search filters and never bypass the Designer visibility rules.
 */
@Tag("UnitTest")
class ConfigurationCatalogFacetsTest {

  private static final Instant BOOT = Instant.parse("2026-01-01T09:00:00Z");
  private static final String READ_ONLY_KEY = "log4j2.logger.com.percussion.level";
  private static final String READ_ONLY_CATEGORY = "Logging";
  private static final String READ_ONLY_SOURCE = "log4j2.xml";

  @TempDir Path tempDir;

  private Map<String, String> props;
  private Path sidecar;
  private ReadOnlyConfigDomains.Discovery discovery;

  @BeforeEach
  void setUp() {
    props = new java.util.HashMap<>();
    props.put("bindPort", "8080");
    sidecar = tempDir.resolve(ConfigurationCatalogPendingRestartStore.FILE_NAME);
    ConfigurationCatalog.Definition readOnlyDefinition =
        new ConfigurationCatalog.Definition(
            READ_ONLY_KEY,
            "Logger level: com.percussion",
            "Log level for the com.percussion logger.",
            READ_ONLY_CATEGORY,
            READ_ONLY_SOURCE,
            "string",
            "info",
            false,
            true,
            ConfigurationCatalog.VISIBILITY_ADMIN,
            true);
    discovery =
        new ReadOnlyConfigDomains.Discovery(
            List.of(readOnlyDefinition), Map.of(READ_ONLY_KEY, "info"));
  }

  private ConfigurationCatalogAdaptor adaptor(boolean admin) {
    return adaptor(admin, discovery);
  }

  private ConfigurationCatalogAdaptor adaptor(
      boolean admin, ReadOnlyConfigDomains.Discovery configuredDiscovery) {
    return new ConfigurationCatalogAdaptor(
        () -> true,
        () -> admin,
        props::get,
        Map::of,
        () -> tempDir.resolve("server.properties"),
        () -> tempDir.resolve("config.xml"),
        null,
        change -> {},
        () -> "adminUser",
        Clock.fixed(BOOT, ZoneOffset.UTC),
        () -> configuredDiscovery,
        () -> sidecar,
        () -> BOOT,
        () -> "boot-1",
        () -> "node-a");
  }

  private void markPendingRestart(String key) throws Exception {
    ConfigurationCatalogPendingRestartStore.save(
        sidecar,
        Map.of(
            key,
            new ConfigurationCatalogPendingRestartStore.PendingRestart(
                key, "adminUser", BOOT, "boot-1", "node-a")));
  }

  @Test
  void facetsSummarizeVisibleCatalogWithDiscoveryAndCounts() throws Exception {
    markPendingRestart("bindPort");
    ConfigurationCatalogFacets facets = adaptor(true).facets();
    int expectedTotal = ConfigurationCatalog.DEFINITIONS.size() + 1;
    assertEquals(expectedTotal, facets.getTotal());
    assertEquals(1, facets.getModifiedCount());
    assertEquals(1, facets.getPendingRestartCount());
    assertEquals(1, facets.getReadOnlyCount());
    assertEquals(expectedTotal - 1, facets.getWritableCount());
    assertTrue(facets.getCategories().contains("Server"));
    assertTrue(facets.getCategories().contains(READ_ONLY_CATEGORY));
    assertEquals(
        facets.getCategories().stream().sorted(String.CASE_INSENSITIVE_ORDER).toList(),
        facets.getCategories());
    assertTrue(facets.getSourceFiles().contains("server.properties"));
    assertTrue(facets.getSourceFiles().contains(READ_ONLY_SOURCE));
    assertEquals(
        facets.getSourceFiles().stream().sorted(String.CASE_INSENSITIVE_ORDER).toList(),
        facets.getSourceFiles());
    // Admin caller can edit (#9653): canEdit true from the fail-closed Admin check.
    assertEquals(Boolean.TRUE, facets.getCanEdit());
  }

  @Test
  void facetsHonorDesignerVisibilityRules() {
    ConfigurationCatalogAdaptor designer = adaptor(false);
    ConfigurationCatalogFacets facets = designer.facets();
    long expectedDeveloperEntries =
        ConfigurationCatalog.DEFINITIONS.stream()
            .filter(
                d -> ConfigurationCatalog.VISIBILITY_DEVELOPER.equals(d.visibility()))
            .count();
    assertEquals((int) expectedDeveloperEntries, facets.getTotal());
    // The discovered read-only definition is ADMIN-visibility: Designer callers never see it.
    assertFalse(facets.getCategories().contains(READ_ONLY_CATEGORY));
    assertFalse(facets.getSourceFiles().contains(READ_ONLY_SOURCE));
    assertEquals(0, facets.getReadOnlyCount());
    assertEquals((int) expectedDeveloperEntries, facets.getWritableCount());
    // Designer-only caller is read-only (#9653): canEdit false.
    assertEquals(Boolean.FALSE, facets.getCanEdit());
  }

  @Test
  void facetsCanEditFailsClosedWhenAdminCheckThrows() {
    ConfigurationCatalogAdaptor adaptor =
        new ConfigurationCatalogAdaptor(
            () -> true,
            () -> {
              throw new IllegalStateException("role lookup unavailable");
            },
            props::get,
            Map::of,
            () -> tempDir.resolve("server.properties"),
            () -> tempDir.resolve("config.xml"),
            null,
            change -> {},
            () -> "designerUser",
            Clock.fixed(BOOT, ZoneOffset.UTC),
            () -> discovery,
            () -> sidecar,
            () -> BOOT,
            () -> "boot-1",
            () -> "node-a");
    ConfigurationCatalogFacets facets = adaptor.facets();
    assertEquals(Boolean.FALSE, facets.getCanEdit());
  }

  @Test
  void facetsRequireReadRole() {    ConfigurationCatalogAdaptor forbidden =
        new ConfigurationCatalogAdaptor(
            () -> false,
            () -> true,
            props::get,
            Map::of,
            () -> tempDir.resolve("server.properties"),
            () -> tempDir.resolve("config.xml"),
            null,
            change -> {},
            () -> "adminUser",
            Clock.fixed(BOOT, ZoneOffset.UTC),
            () -> discovery,
            () -> sidecar,
            () -> BOOT,
            () -> "boot-1",
            () -> "node-a");
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, forbidden::facets);
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  void serverSideBrowseFiltersCombineWithExistingFilters() throws Exception {
    markPendingRestart("bindPort");
    ConfigurationCatalogAdaptor admin = adaptor(true);

    List<ConfigurationCatalogEntry> modified =
        admin.listEntries(null, null, null, true, null, null, null);
    assertEquals(1, modified.size());
    assertEquals("bindPort", modified.get(0).getKey());

    List<ConfigurationCatalogEntry> pending =
        admin.listEntries(null, null, null, null, true, null, null);
    assertEquals(1, pending.size());
    assertEquals("bindPort", pending.get(0).getKey());
    List<ConfigurationCatalogEntry> notPending =
        admin.listEntries(null, null, null, null, false, null, null);
    assertTrue(notPending.stream().noneMatch(e -> "bindPort".equals(e.getKey())));
    assertEquals(ConfigurationCatalog.DEFINITIONS.size(), notPending.size());

    List<ConfigurationCatalogEntry> readOnly =
        admin.listEntries(null, null, null, null, null, true, null);
    assertEquals(1, readOnly.size());
    assertEquals(READ_ONLY_KEY, readOnly.get(0).getKey());
    assertTrue(
        admin.listEntries(null, null, null, null, null, false, null).stream()
            .noneMatch(e -> Boolean.TRUE.equals(e.getReadOnly())));

    // Combined: free text + category + sourceFile + readOnly + visibility.
    List<ConfigurationCatalogEntry> combined =
        admin.listEntries(
            "logger", READ_ONLY_CATEGORY, READ_ONLY_SOURCE, null, null, true, "admin");
    assertEquals(1, combined.size());
    assertEquals(READ_ONLY_KEY, combined.get(0).getKey());

    List<ConfigurationCatalogEntry> mismatch =
        admin.listEntries("logger", "Server", READ_ONLY_SOURCE, null, null, true, null);
    assertTrue(mismatch.isEmpty());

    List<ConfigurationCatalogEntry> developerOnly =
        admin.listEntries(null, null, null, null, null, null, "DEVELOPER");
    assertFalse(developerOnly.isEmpty());
    assertTrue(developerOnly.stream().allMatch(e -> "DEVELOPER".equals(e.getVisibility())));
  }

  @Test
  void serverSideFiltersNeverBypassDesignerVisibility() {
    ConfigurationCatalogAdaptor designer = adaptor(false);
    // Asking explicitly for ADMIN entries as a Designer must yield nothing, never ADMIN rows.
    List<ConfigurationCatalogEntry> requestedAdmin =
        designer.listEntries(null, null, null, null, null, null, "ADMIN");
    assertTrue(requestedAdmin.isEmpty());
    // The ADMIN-visibility read-only entry is hidden even with readOnly=true.
    assertTrue(designer.listEntries(null, null, null, null, null, true, null).isEmpty());
    // A Designer requesting DEVELOPER entries still only sees visible rows.
    List<ConfigurationCatalogEntry> developerRows =
        designer.listEntries(null, null, null, null, null, null, "DEVELOPER");
    assertFalse(developerRows.isEmpty());
    assertTrue(developerRows.stream().allMatch(e -> "DEVELOPER".equals(e.getVisibility())));
  }

  @Test
  void invalidVisibilityIsRejected() {
    ConfigurationCatalogAdaptor admin = adaptor(true);
    assertThrows(
        IllegalArgumentException.class,
        () -> admin.listEntries(null, null, null, null, null, null, "public"));
  }

  // Facet filters (#9908): secret / restartRequired / data-type narrowing plus the new facet
  // counts and type list, all over the caller-visible catalog only.

  @Test
  void facetsIncludeSecretRestartCountsAndSortedTypes() {
    ConfigurationCatalogFacets facets = adaptor(true).facets();
    long expectedSecrets =
        ConfigurationCatalog.DEFINITIONS.stream().filter(ConfigurationCatalog.Definition::secret).count();
    long expectedRestart =
        ConfigurationCatalog.DEFINITIONS.stream()
            .filter(ConfigurationCatalog.Definition::restartRequired)
            .count();
    // The discovered read-only definition is restart-required but not secret (ADMIN visibility).
    expectedRestart += 1;
    assertEquals((int) expectedSecrets, facets.getSecretCount());
    assertEquals((int) expectedRestart, facets.getRestartRequiredCount());
    assertTrue(facets.getTypes().contains("integer"));
    assertTrue(facets.getTypes().contains("string"));
    assertTrue(facets.getTypes().contains("boolean"));
    assertEquals(
        facets.getTypes().stream().sorted(String.CASE_INSENSITIVE_ORDER).toList(),
        facets.getTypes());
    assertEquals(
        facets.getTypes().stream().map(String::toLowerCase).distinct().count(),
        facets.getTypes().size());
  }

  @Test
  void facetCountsHonorDesignerVisibilityRules() {
    ConfigurationCatalogFacets facets = adaptor(false).facets();
    long expectedSecrets =
        ConfigurationCatalog.DEFINITIONS.stream()
            .filter(ConfigurationCatalog.Definition::secret)
            .filter(
                d -> ConfigurationCatalog.VISIBILITY_DEVELOPER.equals(d.visibility()))
            .count();
    long expectedRestart =
        ConfigurationCatalog.DEFINITIONS.stream()
            .filter(ConfigurationCatalog.Definition::restartRequired)
            .filter(
                d -> ConfigurationCatalog.VISIBILITY_DEVELOPER.equals(d.visibility()))
            .count();
    assertEquals((int) expectedSecrets, facets.getSecretCount());
    assertEquals((int) expectedRestart, facets.getRestartRequiredCount());
    // Every reported type must come from a DEVELOPER-visible definition or the (ADMIN-only,
    // hence invisible here) read-only discovery entry must not contribute.
    var developerTypes =
        ConfigurationCatalog.DEFINITIONS.stream()
            .filter(d -> ConfigurationCatalog.VISIBILITY_DEVELOPER.equals(d.visibility()))
            .map(
                d ->
                    d.dataType() == null ? "string" : d.dataType().toLowerCase(java.util.Locale.ROOT))
            .collect(java.util.stream.Collectors.toSet());
    assertTrue(
        facets.getTypes().stream()
            .allMatch(t -> developerTypes.contains(t.toLowerCase(java.util.Locale.ROOT))));
  }

  @Test
  void secretRestartRequiredAndTypeFiltersNarrowList() {
    ConfigurationCatalogAdaptor admin = adaptor(true);

    List<ConfigurationCatalogEntry> secrets =
        admin.listEntries(null, null, null, null, null, null, null, true, null, null);
    assertFalse(secrets.isEmpty());
    assertTrue(secrets.stream().allMatch(e -> Boolean.TRUE.equals(e.getSecret())));
    assertTrue(secrets.stream().anyMatch(e -> "auth.mail.password".equals(e.getKey())));
    assertEquals(admin.facets().getSecretCount(), secrets.size());

    List<ConfigurationCatalogEntry> nonSecrets =
        admin.listEntries(null, null, null, null, null, null, null, false, null, null);
    assertTrue(nonSecrets.stream().noneMatch(e -> Boolean.TRUE.equals(e.getSecret())));
    assertEquals(
        admin.facets().getTotal() - admin.facets().getSecretCount(), nonSecrets.size());

    List<ConfigurationCatalogEntry> restartRequired =
        admin.listEntries(null, null, null, null, null, null, null, null, true, null);
    assertTrue(
        restartRequired.stream().allMatch(e -> Boolean.TRUE.equals(e.getRestartRequired())));
    assertEquals(admin.facets().getRestartRequiredCount(), restartRequired.size());
    assertTrue(
        admin
            .listEntries(null, null, null, null, null, null, null, null, false, null)
            .stream()
            .noneMatch(e -> Boolean.TRUE.equals(e.getRestartRequired())));

    List<ConfigurationCatalogEntry> integers =
        admin.listEntries(null, null, null, null, null, null, null, null, null, "integer");
    assertFalse(integers.isEmpty());
    assertTrue(integers.stream().allMatch(e -> "integer".equalsIgnoreCase(e.getDataType())));
    // Type match is case-insensitive.
    assertEquals(
        integers.size(),
        admin.listEntries(null, null, null, null, null, null, null, null, null, "INTEGER").size());
    assertTrue(
        admin.listEntries(null, null, null, null, null, null, null, null, null, "STRING").stream()
            .allMatch(e -> "string".equalsIgnoreCase(e.getDataType())));
    // Unknown type matches nothing, exactly like an unknown category.
    assertTrue(
        admin.listEntries(null, null, null, null, null, null, null, null, null, "no-such-type")
            .isEmpty());
  }

  @Test
  void facetFiltersCombineAndNeverBypassDesignerVisibility() {
    ConfigurationCatalogAdaptor admin = adaptor(true);
    List<ConfigurationCatalogEntry> combined =
        admin.listEntries(null, null, null, null, null, null, null, true, null, "string");
    assertFalse(combined.isEmpty());
    assertTrue(
        combined.stream()
            .allMatch(
                e ->
                    Boolean.TRUE.equals(e.getSecret())
                        && "string".equalsIgnoreCase(e.getDataType())));

    // The discovered read-only entry is a string/restart-required ADMIN entry.
    List<ConfigurationCatalogEntry> readOnlyStrings =
        admin.listEntries(null, null, null, null, null, true, null, null, true, "string");
    assertEquals(1, readOnlyStrings.size());
    assertEquals(READ_ONLY_KEY, readOnlyStrings.get(0).getKey());

    ConfigurationCatalogAdaptor designer = adaptor(false);
    List<ConfigurationCatalogEntry> designerSecrets =
        designer.listEntries(null, null, null, null, null, null, null, true, null, null);
    assertTrue(
        designerSecrets.stream()
            .allMatch(
                e ->
                    Boolean.TRUE.equals(e.getSecret())
                        && "DEVELOPER".equals(e.getVisibility())));
    assertTrue(
        designer
            .listEntries(null, null, null, null, null, null, null, null, null, "integer")
            .stream()
            .allMatch(e -> "DEVELOPER".equals(e.getVisibility())));
  }

  @Test
  void exportFacetFiltersMatchListExactly() {
    ConfigurationCatalogAdaptor admin = adaptor(true);
    var listed =
        admin.listEntries(null, null, null, null, null, null, null, true, null, "string");
    var exported =
        admin
            .exportEntries(null, null, null, null, null, null, null, true, null, "string")
            .getEntries();
    assertEquals(
        listed.stream().map(ConfigurationCatalogEntry::getKey).toList(),
        exported.stream().map(ConfigurationCatalogEntry::getKey).toList());
    assertTrue(
        exported.stream().allMatch(e -> Boolean.TRUE.equals(e.getSecret())));
  }
}
