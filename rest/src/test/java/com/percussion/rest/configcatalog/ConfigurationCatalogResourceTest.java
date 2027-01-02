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

package com.percussion.rest.configcatalog;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.MultivaluedHashMap;
import jakarta.ws.rs.core.MultivaluedMap;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.core.UriInfo;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/** HTTP mapping for the configuration catalog resource (#9029 Slice 1). */
@Tag("UnitTest")
public class ConfigurationCatalogResourceTest {

  private IConfigurationCatalogAdaptor adaptor;
  private ConfigurationCatalogResource resource;

  @BeforeEach
  public void setUp() {
    adaptor = mock(IConfigurationCatalogAdaptor.class);
    resource = new ConfigurationCatalogResource(adaptor);
  }

  private static ConfigurationCatalogEntry entry(String key) {
    ConfigurationCatalogEntry e = new ConfigurationCatalogEntry();
    e.setKey(key);
    e.setCategory("Server");
    e.setSourceFile("server.properties");
    e.setSecret(false);
    return e;
  }

  @Test
  public void listDelegatesQueryCategoryAndSourceFile() {
    when(adaptor.listEntries(
            "bind", "Server", "server.properties", null, null, null, null, null, null, null))
        .thenReturn(List.of(entry("bindPort")));
    List<ConfigurationCatalogEntry> out =
        resource.listEntries(
            "bind", "Server", "server.properties", null, null, null, null, null, null, null, null);
    assertEquals(1, out.size());
    assertEquals("bindPort", out.get(0).getKey());
    verify(adaptor)
        .listEntries("bind", "Server", "server.properties", null, null, null, null, null, null, null);
  }

  @Test
  public void listNullFromAdaptorBecomesEmpty() {
    when(adaptor.listEntries(null, null, null, null, null, null, null, null, null, null)).thenReturn(null);
    assertTrue(resource.listEntries(null, null, null, null, null, null, null, null, null, null, null).isEmpty());
  }

  @Test
  public void listForbiddenPassesThrough() {
    when(adaptor.listEntries(null, null, null, null, null, null, null, null, null, null))
        .thenThrow(new WebApplicationException("Admin or Designer required", 403));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.listEntries(null, null, null, null, null, null, null, null, null, null, null));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void getEntryReturnsEntry() {
    ConfigurationCatalogEntry expected = entry("auth.mail.password");
    expected.setSecret(true);
    expected.setCurrentValue(ConfigurationCatalogEntry.MASKED_VALUE);
    when(adaptor.findEntryByKey("auth.mail.password")).thenReturn(expected);
    ConfigurationCatalogEntry out = resource.getEntry("auth.mail.password");
    assertEquals("********", out.getCurrentValue());
    assertTrue(out.getSecret());
  }

  @Test
  public void getUnknownKeyIs404() {
    when(adaptor.findEntryByKey("no.such.key")).thenReturn(null);
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getEntry("no.such.key"));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void getForbiddenIs403Not404() {
    // RBAC runs in the adaptor before lookup, so a non-privileged caller must
    // not learn whether a key exists (no existence oracle).
    when(adaptor.findEntryByKey("bindPort"))
        .thenThrow(new WebApplicationException("Admin or Designer required", 403));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getEntry("bindPort"));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void unexpectedFailureIs500() {
    when(adaptor.listEntries(null, null, null, null, null, null, null, null, null, null))
        .thenThrow(new IllegalStateException("boom"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.listEntries(null, null, null, null, null, null, null, null, null, null, null));
    assertEquals(500, ex.getResponse().getStatus());
    assertNull(ex.getResponse().getEntity());
  }

  @Test
  public void updateDelegatesAndReturnsPendingRestartEntry() {
    ConfigurationCatalogEntry expected = entry("bindPort");
    expected.setRestartRequired(true);
    expected.setPendingRestart(true);
    expected.setCurrentValue("8080");
    when(adaptor.updateValue("bindPort", "8080", null)).thenReturn(expected);
    ConfigurationCatalogEntry out =
        resource.updateEntry("bindPort", new ConfigurationValueUpdate("8080"));
    assertEquals("8080", out.getCurrentValue());
    assertEquals(Boolean.TRUE, out.getPendingRestart());
    verify(adaptor).updateValue("bindPort", "8080", null);
  }

  @Test
  public void pendingRestartMetadataPassesThroughUnchanged() {
    // Durable pending-restart metadata (#9189): the resource must not drop or alter the
    // adaptor-stamped actor/timestamp fields on list or update responses.
    ConfigurationCatalogEntry expected = entry("bindPort");
    expected.setRestartRequired(true);
    expected.setPendingRestart(true);
    expected.setChangedBy("adminUser");
    expected.setChangedAt("2026-01-01T10:00:00Z");
    expected.setRestartRequiredSince("2026-01-01T10:00:00Z");
    when(adaptor.listEntries(null, null, null, null, null, null, null, null, null, null))
        .thenReturn(List.of(expected));
    when(adaptor.updateValue("bindPort", "8080", null)).thenReturn(expected);

    ConfigurationCatalogEntry listed =
        resource.listEntries(null, null, null, null, null, null, null, null, null, null, null).get(0);
    assertEquals("adminUser", listed.getChangedBy());
    assertEquals("2026-01-01T10:00:00Z", listed.getChangedAt());
    assertEquals("2026-01-01T10:00:00Z", listed.getRestartRequiredSince());

    ConfigurationCatalogEntry updated =
        resource.updateEntry("bindPort", new ConfigurationValueUpdate("8080"));
    assertEquals("adminUser", updated.getChangedBy());
    assertEquals("2026-01-01T10:00:00Z", updated.getChangedAt());
    assertEquals("2026-01-01T10:00:00Z", updated.getRestartRequiredSince());
  }

  @Test
  public void constraintMetadataPassesThroughUnchanged() {
    // #9397: the resource must not drop or alter constraint metadata on list/detail responses.
    ConfigurationCatalogEntry expected = entry("bindPort");
    expected.setAllowedValues(List.of("1"));
    expected.setAllowEmpty(false);
    expected.setMinValue(1L);
    expected.setMaxValue(65535L);
    when(adaptor.findEntryByKey("bindPort")).thenReturn(expected);
    when(adaptor.listEntries(null, null, null, null, null, null, null, null, null, null))
        .thenReturn(List.of(expected));

    ConfigurationCatalogEntry detail = resource.getEntry("bindPort");
    assertEquals(List.of("1"), detail.getAllowedValues());
    assertEquals(Boolean.FALSE, detail.getAllowEmpty());
    assertEquals(1L, detail.getMinValue());
    assertEquals(65535L, detail.getMaxValue());

    ConfigurationCatalogEntry listed =
        resource.listEntries(null, null, null, null, null, null, null, null, null, null, null).get(0);
    assertEquals(Boolean.FALSE, listed.getAllowEmpty());
    assertEquals(1L, listed.getMinValue());
    assertEquals(65535L, listed.getMaxValue());
  }

  @Test
  public void updateNullBodyIs400() {
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.updateEntry("bindPort", null));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void updateUnknownKeyIs404() {
    when(adaptor.updateValue("no.such.key", "x", null)).thenReturn(null);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.updateEntry("no.such.key", new ConfigurationValueUpdate("x")));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void updateInvalidTypedValueIs400() {
    when(adaptor.updateValue("bindPort", "not-a-port", null))
        .thenThrow(new IllegalArgumentException("Invalid value for 'bindPort': must be an integer"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.updateEntry("bindPort", new ConfigurationValueUpdate("not-a-port")));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void updateForbiddenIs403() {
    when(adaptor.updateValue("bindPort", "8080", null))
        .thenThrow(new WebApplicationException("Admin role required", 403));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.updateEntry("bindPort", new ConfigurationValueUpdate("8080")));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void updateDelegatesExpectedCurrentValue() {
    // #9794: the optimistic-concurrency expectation rides through verbatim, and the updated
    // entry's fresh concurrency token passes through unchanged.
    ConfigurationCatalogEntry expected = entry("bindPort");
    expected.setCurrentValue("8080");
    expected.setConcurrencyToken("v1.fresh-token");
    when(adaptor.updateValue("bindPort", "8080", "v1.read-token")).thenReturn(expected);
    ConfigurationCatalogEntry out =
        resource.updateEntry("bindPort", new ConfigurationValueUpdate("8080", "v1.read-token"));
    assertEquals("8080", out.getCurrentValue());
    assertEquals("v1.fresh-token", out.getConcurrencyToken());
    verify(adaptor).updateValue("bindPort", "8080", "v1.read-token");
  }

  @Test
  public void updateStaleExpectationIs409() {
    // #9794: a stale expectation surfaces as 409 (adaptor WebApplicationException, verbatim).
    when(adaptor.updateValue("bindPort", "8080", "v1.stale-token"))
        .thenThrow(
            new WebApplicationException(
                "Configuration value for 'bindPort' changed since it was read (current: 9992)."
                    + " Reload the latest value before saving again.",
                409));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () ->
                resource.updateEntry(
                    "bindPort", new ConfigurationValueUpdate("8080", "v1.stale-token")));
    assertEquals(409, ex.getResponse().getStatus());
    assertTrue(ex.getMessage() != null && ex.getMessage().contains("9992"));
  }

  @Test
  public void updateValueUpdateTokenAccessors() {
    // #9794 DTO round-trip: omitted token stays null (legacy), supplied token is preserved.
    assertNull(new ConfigurationValueUpdate("8080").getExpectedCurrentValue());
    ConfigurationValueUpdate update = new ConfigurationValueUpdate();
    update.setValue("8080");
    update.setExpectedCurrentValue("v1.token");
    assertEquals("8080", update.getValue());
    assertEquals("v1.token", update.getExpectedCurrentValue());
  }

  @Test
  public void rollbackDelegatesAndReturnsEntry() {
    ConfigurationCatalogEntry expected = entry("bindPort");
    expected.setCurrentValue("9992");
    when(adaptor.rollback("bindPort", null, null)).thenReturn(expected);
    ConfigurationCatalogEntry out = resource.rollbackEntry("bindPort", null, null);
    assertEquals("9992", out.getCurrentValue());
    verify(adaptor).rollback("bindPort", null, null);
  }

  @Test
  public void rollbackUnknownKeyIs404() {
    when(adaptor.rollback("no.such.key", null, null)).thenReturn(null);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.rollbackEntry("no.such.key", null, null));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void rollbackWithoutBackupIs404() {
    when(adaptor.rollback("bindPort", null, null))
        .thenThrow(new WebApplicationException("No backup available", 404));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.rollbackEntry("bindPort", null, null));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void rollbackWithQueryBackupIdDelegatesTargetedRestore() {
    ConfigurationCatalogEntry expected = entry("bindPort");
    expected.setCurrentValue("9992");
    when(adaptor.rollback("bindPort", "server.properties.bak.20260101000000000", null))
        .thenReturn(expected);
    ConfigurationCatalogEntry out =
        resource.rollbackEntry("bindPort", "server.properties.bak.20260101000000000", null);
    assertEquals("9992", out.getCurrentValue());
    verify(adaptor).rollback("bindPort", "server.properties.bak.20260101000000000", null);
  }

  @Test
  public void rollbackBlankBackupIdDelegatesToLatest() {
    // A blank backupId keeps the #9062 latest-backup behavior in the adaptor.
    ConfigurationCatalogEntry expected = entry("bindPort");
    when(adaptor.rollback("bindPort", "  ", null)).thenReturn(expected);
    resource.rollbackEntry("bindPort", "  ", null);
    verify(adaptor).rollback("bindPort", "  ", null);
  }

  @Test
  public void rollbackInvalidBackupIdIs400() {
    when(adaptor.rollback("bindPort", "../server.properties.bak.1", null))
        .thenThrow(new IllegalArgumentException("Invalid backupId '../server.properties.bak.1'"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.rollbackEntry("bindPort", "../server.properties.bak.1", null));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void rollbackUnknownBackupIdIs404() {
    when(adaptor.rollback("bindPort", "server.properties.bak.999", null))
        .thenThrow(new WebApplicationException("Backup not found", 404));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.rollbackEntry("bindPort", "server.properties.bak.999", null));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void resetDelegatesAndReturnsDefaultEntry9481() {
    ConfigurationCatalogEntry expected = entry("bindPort");
    expected.setCurrentValue("9992");
    expected.setDefaultValue("9992");
    expected.setModifiedFromDefault(false);
    expected.setPendingRestart(true);
    expected.setRestartRequired(true);
    when(adaptor.resetToDefault("bindPort", null)).thenReturn(expected);
    ConfigurationCatalogEntry out = resource.resetEntry("bindPort", null);
    assertEquals("9992", out.getCurrentValue());
    assertEquals(Boolean.TRUE, out.getPendingRestart());
    verify(adaptor).resetToDefault("bindPort", null);
  }

  @Test
  public void resetUnknownKeyIs4049481() {
    when(adaptor.resetToDefault("no.such.key", null)).thenReturn(null);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.resetEntry("no.such.key", null));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void resetReadOnlyKeyIs4059481() {
    when(adaptor.resetToDefault("log4j2.logger.com.percussion.level", null))
        .thenThrow(new WebApplicationException("read-only", 405));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.resetEntry("log4j2.logger.com.percussion.level", null));
    assertEquals(405, ex.getResponse().getStatus());
  }

  @Test
  public void resetForbiddenIs403Not4049481() {
    // RBAC runs in the adaptor before lookup, so a non-admin caller must not learn
    // whether a key exists (no existence oracle) — same contract as update/rollback.
    when(adaptor.resetToDefault("bindPort", null))
        .thenThrow(new WebApplicationException("Admin role required", 403));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.resetEntry("bindPort", null));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void resetCrossKeyViolationIs4009481() {
    when(adaptor.resetToDefault("allowedOrigins", null))
        .thenThrow(new IllegalArgumentException("Invalid value for 'allowedOrigins'"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.resetEntry("allowedOrigins", null));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void historyDelegatesAndReturnsMaskedSnapshots() {
    ConfigurationCatalogHistoryEntry snapshot = new ConfigurationCatalogHistoryEntry();
    snapshot.setKey("auth.mail.password");
    snapshot.setSourceFile("server.properties");
    snapshot.setBackupId("server.properties.bak.20260101000000000");
    snapshot.setTimestamp("2026-01-01T00:00:00Z");
    snapshot.setCurrentValue("********");
    snapshot.setBackupValue("********");
    snapshot.setChanged(true);
    snapshot.setSecret(true);
    when(adaptor.history("auth.mail.password")).thenReturn(List.of(snapshot));
    List<ConfigurationCatalogHistoryEntry> out = resource.getHistory("auth.mail.password");
    assertEquals(1, out.size());
    assertEquals("server.properties.bak.20260101000000000", out.get(0).getBackupId());
    assertEquals("********", out.get(0).getBackupValue());
    assertEquals(Boolean.TRUE, out.get(0).getChanged());
    verify(adaptor).history("auth.mail.password");
  }

  @Test
  public void historyUnknownKeyIs404() {
    when(adaptor.history("no.such.key")).thenReturn(null);
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getHistory("no.such.key"));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void historyEmptyListPassesThrough() {
    when(adaptor.history("bindPort")).thenReturn(List.of());
    assertTrue(resource.getHistory("bindPort").isEmpty());
  }

  @Test
  public void historyForbiddenPassesThrough403() {
    // Admin-only history: the adaptor rejects non-Admins before any lookup.
    when(adaptor.history("bindPort"))
        .thenThrow(new WebApplicationException("Admin role required", 403));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getHistory("bindPort"));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void rollbackDiffDelegatesAndReturnsMaskedRows() {
    ConfigurationCatalogRollbackDiffRow port = new ConfigurationCatalogRollbackDiffRow();
    port.setKey("bindPort");
    port.setSourceFile("server.properties");
    port.setCurrentValue("8080");
    port.setBackupValue("9992");
    port.setSecret(false);
    port.setRestartRequired(true);
    ConfigurationCatalogRollbackDiffRow secret = new ConfigurationCatalogRollbackDiffRow();
    secret.setKey("auth.mail.password");
    secret.setSourceFile("server.properties");
    secret.setCurrentValue("********");
    secret.setBackupValue("********");
    secret.setSecret(true);
    secret.setRestartRequired(true);
    ConfigurationCatalogRollbackDiff expected =
        new ConfigurationCatalogRollbackDiff(
            "bindPort",
            "server.properties",
            "server.properties.bak.20260101000000000",
            "2026-01-01T00:00:00Z",
            List.of(port, secret));
    when(adaptor.rollbackDiff("bindPort", "server.properties.bak.20260101000000000"))
        .thenReturn(expected);
    ConfigurationCatalogRollbackDiff out =
        resource.getRollbackDiff("bindPort", "server.properties.bak.20260101000000000");
    assertEquals("server.properties.bak.20260101000000000", out.getBackupId());
    assertEquals(2, out.getChangedCount());
    assertEquals(1, out.getSiblingChangedCount());
    assertEquals("********", out.getRows().get(1).getBackupValue());
    verify(adaptor).rollbackDiff("bindPort", "server.properties.bak.20260101000000000");
  }

  @Test
  public void rollbackDiffBlankBackupIdDelegatesToLatest() {
    when(adaptor.rollbackDiff("bindPort", null))
        .thenReturn(
            new ConfigurationCatalogRollbackDiff(
                "bindPort", "server.properties", "server.properties.bak.1", null, List.of()));
    ConfigurationCatalogRollbackDiff out = resource.getRollbackDiff("bindPort", null);
    assertEquals(0, out.getChangedCount());
    assertEquals(0, out.getSiblingChangedCount());
    verify(adaptor).rollbackDiff("bindPort", null);
  }

  @Test
  public void rollbackDiffUnknownKeyIs404() {
    when(adaptor.rollbackDiff("no.such.key", null)).thenReturn(null);
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getRollbackDiff("no.such.key", null));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void rollbackDiffInvalidBackupIdIs400() {
    when(adaptor.rollbackDiff("bindPort", "../server.properties.bak.1"))
        .thenThrow(new IllegalArgumentException("Invalid backupId '../server.properties.bak.1'"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.getRollbackDiff("bindPort", "../server.properties.bak.1"));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void rollbackDiffForbiddenAndReadOnlyPassThrough() {
    // Admin-only preview (#9702): adaptor 403/405 pass through unchanged.
    when(adaptor.rollbackDiff("bindPort", null))
        .thenThrow(new WebApplicationException("Admin role required", 403));
    WebApplicationException forbidden =
        assertThrows(WebApplicationException.class, () -> resource.getRollbackDiff("bindPort", null));
    assertEquals(403, forbidden.getResponse().getStatus());

    when(adaptor.rollbackDiff("log4j2.logger.example.level", null))
        .thenThrow(new WebApplicationException("is read-only", 405));
    WebApplicationException readOnly =
        assertThrows(
            WebApplicationException.class,
            () -> resource.getRollbackDiff("log4j2.logger.example.level", null));
    assertEquals(405, readOnly.getResponse().getStatus());
  }

  @Test
  public void backupCompareDelegatesAndReturnsMaskedRows() {
    ConfigurationCatalogBackupCompareRow port = new ConfigurationCatalogBackupCompareRow();
    port.setKey("bindPort");
    port.setSourceFile("server.properties");
    port.setFromValue("9992");
    port.setToValue("8080");
    port.setSecret(false);
    port.setRestartRequired(true);
    ConfigurationCatalogBackupCompareRow secret = new ConfigurationCatalogBackupCompareRow();
    secret.setKey("auth.mail.password");
    secret.setSourceFile("server.properties");
    secret.setFromValue("********");
    secret.setToValue("********");
    secret.setSecret(true);
    secret.setRestartRequired(true);
    ConfigurationCatalogBackupCompare expected =
        new ConfigurationCatalogBackupCompare(
            "bindPort",
            "server.properties",
            "server.properties.bak.20260101000000000",
            "server.properties.bak.20260102000000000",
            "2026-01-01T00:00:00Z",
            "2026-01-02T00:00:00Z",
            List.of(port, secret));
    when(adaptor.compareBackups(
            "bindPort",
            "server.properties.bak.20260101000000000",
            "server.properties.bak.20260102000000000"))
        .thenReturn(expected);
    ConfigurationCatalogBackupCompare out =
        resource.compareBackups(
            "bindPort",
            "server.properties.bak.20260101000000000",
            "server.properties.bak.20260102000000000");
    assertEquals("server.properties.bak.20260101000000000", out.getFromBackupId());
    assertEquals("server.properties.bak.20260102000000000", out.getToBackupId());
    assertEquals(2, out.getChangedCount());
    assertEquals("********", out.getRows().get(1).getToValue());
    verify(adaptor)
        .compareBackups(
            "bindPort",
            "server.properties.bak.20260101000000000",
            "server.properties.bak.20260102000000000");
  }

  @Test
  public void backupCompareUnknownKeyIs404AndNullCountsNormalize() {
    when(adaptor.compareBackups("no.such.key", "a.bak.1", "a.bak.2")).thenReturn(null);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.compareBackups("no.such.key", "a.bak.1", "a.bak.2"));
    assertEquals(404, ex.getResponse().getStatus());

    ConfigurationCatalogBackupCompare bare = new ConfigurationCatalogBackupCompare();
    when(adaptor.compareBackups("bindPort", "a.bak.1", "a.bak.2")).thenReturn(bare);
    ConfigurationCatalogBackupCompare out = resource.compareBackups("bindPort", "a.bak.1", "a.bak.2");
    assertEquals(0, out.getChangedCount());
    assertTrue(out.getRows().isEmpty());
  }

  @Test
  public void backupCompareInvalidForbiddenAndReadOnlyPassThrough() {
    // Blank/traversal backupIds are 400 from the adaptor; Admin-only 403 and read-only 405 pass
    // through unchanged (#9796).
    when(adaptor.compareBackups("bindPort", null, "server.properties.bak.20260102000000000"))
        .thenThrow(new IllegalArgumentException("fromBackupId is required"));
    WebApplicationException invalid =
        assertThrows(
            WebApplicationException.class,
            () -> resource.compareBackups("bindPort", null, "server.properties.bak.20260102000000000"));
    assertEquals(400, invalid.getResponse().getStatus());

    when(adaptor.compareBackups("bindPort", "../server.properties.bak.1", "server.properties.bak.2"))
        .thenThrow(new IllegalArgumentException("Invalid backupId '../server.properties.bak.1'"));
    WebApplicationException traversal =
        assertThrows(
            WebApplicationException.class,
            () ->
                resource.compareBackups(
                    "bindPort", "../server.properties.bak.1", "server.properties.bak.2"));
    assertEquals(400, traversal.getResponse().getStatus());

    when(adaptor.compareBackups("bindPort", "a.bak.1", "a.bak.2"))
        .thenThrow(new WebApplicationException("Admin role required", 403));
    WebApplicationException forbidden =
        assertThrows(
            WebApplicationException.class,
            () -> resource.compareBackups("bindPort", "a.bak.1", "a.bak.2"));
    assertEquals(403, forbidden.getResponse().getStatus());

    when(adaptor.compareBackups("log4j2.logger.example.level", "a.bak.1", "a.bak.2"))
        .thenThrow(new WebApplicationException("is read-only", 405));
    WebApplicationException readOnly =
        assertThrows(
            WebApplicationException.class,
            () -> resource.compareBackups("log4j2.logger.example.level", "a.bak.1", "a.bak.2"));
    assertEquals(405, readOnly.getResponse().getStatus());
  }

  private ConfigurationCatalogBackupExport backupExportFixture() {
    ConfigurationCatalogEntry port = entry("bindPort");
    port.setCurrentValue("9992");
    ConfigurationCatalogEntry secret = entry("auth.mail.password");
    secret.setSecret(true);
    secret.setCurrentValue("********");
    secret.setDisplayName("Auth mail password");
    return new ConfigurationCatalogBackupExport(
        ConfigurationCatalogExport.SCHEMA_VERSION,
        "2026-01-03T00:00:00Z",
        "bindPort",
        "server.properties",
        "server.properties.bak.20260101000000000",
        "2026-01-01T00:00:00Z",
        List.of(port, secret));
  }

  @Test
  public void backupExportJsonReturnsEnvelopeWithDownloadHeaders() {
    ConfigurationCatalogBackupExport expected = backupExportFixture();
    when(adaptor.exportBackup("bindPort", "server.properties.bak.20260101000000000"))
        .thenReturn(expected);
    Response response =
        resource.exportBackup("bindPort", "server.properties.bak.20260101000000000", null);
    assertEquals(200, response.getStatus());
    assertEquals(
        "attachment; filename=\"configuration-catalog-backup-"
            + "server.properties.bak.20260101000000000.json\"",
        response.getHeaderString("Content-Disposition"));
    assertEquals("no-store", response.getHeaderString("Cache-Control"));
    assertEquals(expected, response.getEntity());
    verify(adaptor).exportBackup("bindPort", "server.properties.bak.20260101000000000");
  }

  @Test
  public void backupExportPropertiesAndCsvRenderRedactedText() {
    ConfigurationCatalogBackupExport expected = backupExportFixture();
    when(adaptor.exportBackup("bindPort", "server.properties.bak.20260101000000000"))
        .thenReturn(expected);

    Response properties =
        resource.exportBackup("bindPort", "server.properties.bak.20260101000000000", "properties");
    assertEquals(200, properties.getStatus());
    assertEquals("text/plain", properties.getMediaType().toString());
    assertEquals(
        "attachment; filename=\"configuration-catalog-backup-"
            + "server.properties.bak.20260101000000000.properties\"",
        properties.getHeaderString("Content-Disposition"));
    String propertiesBody = (String) properties.getEntity();
    assertTrue(propertiesBody.contains("bindPort=9992"), propertiesBody);
    assertTrue(propertiesBody.contains("auth.mail.password=********"), propertiesBody);

    Response csv =
        resource.exportBackup("bindPort", "server.properties.bak.20260101000000000", "csv");
    assertEquals(200, csv.getStatus());
    assertEquals("text/csv", csv.getMediaType().toString());
    String csvBody = (String) csv.getEntity();
    assertTrue(csvBody.startsWith("key,displayName,description,category,sourceFile"), csvBody);
    assertTrue(csvBody.contains("********"), csvBody);
  }

  @Test
  public void backupExportGatesUnknownInvalidForbiddenAndBadFormat() {
    when(adaptor.exportBackup("no.such.key", "server.properties.bak.20260101000000000"))
        .thenReturn(null);
    WebApplicationException unknown =
        assertThrows(
            WebApplicationException.class,
            () ->
                resource.exportBackup(
                    "no.such.key", "server.properties.bak.20260101000000000", null));
    assertEquals(404, unknown.getResponse().getStatus());

    when(adaptor.exportBackup("bindPort", "../server.properties.bak.1"))
        .thenThrow(new IllegalArgumentException("Invalid backupId '../server.properties.bak.1'"));
    WebApplicationException traversal =
        assertThrows(
            WebApplicationException.class,
            () -> resource.exportBackup("bindPort", "../server.properties.bak.1", null));
    assertEquals(400, traversal.getResponse().getStatus());

    when(adaptor.exportBackup("bindPort", "server.properties.bak.20260101000000000"))
        .thenThrow(new WebApplicationException("Admin role required", 403));
    WebApplicationException forbidden =
        assertThrows(
            WebApplicationException.class,
            () ->
                resource.exportBackup(
                    "bindPort", "server.properties.bak.20260101000000000", "xml"));
    assertEquals(403, forbidden.getResponse().getStatus());

    // Invalid format is 400 only after the adaptor (RBAC) ran. A distinct backupId avoids
    // re-stubbing over the preceding thenThrow stub (the stubbing invocation would rethrow).
    when(adaptor.exportBackup("bindPort", "server.properties.bak.20260102000000000"))
        .thenReturn(backupExportFixture());
    WebApplicationException badFormat =
        assertThrows(
            WebApplicationException.class,
            () ->
                resource.exportBackup(
                    "bindPort", "server.properties.bak.20260102000000000", "xml"));
    assertEquals(400, badFormat.getResponse().getStatus());
  }

  @Test
  public void auditDelegatesFiltersPaginationAndReturnsPage() {
    ConfigurationCatalogAuditEntry entry = new ConfigurationCatalogAuditEntry();
    entry.setKey("auth.mail.password");
    entry.setAction("UPDATE");
    entry.setActor("adminUser");
    entry.setTimestamp("2026-01-01T00:00:00Z");
    entry.setSourceFile("server.properties");
    entry.setOldValueMasked("********");
    entry.setNewValueMasked("********");
    entry.setRestartRequired(true);
    entry.setBackupFileName("server.properties.bak.20260101000000000");
    ConfigurationCatalogAuditPage expected =
        new ConfigurationCatalogAuditPage(List.of(entry), 3, 1, 25);
    when(adaptor.auditEntries(
            "auth.mail.password",
            "adminUser",
            "server.properties", "UPDATE",
            "2026-01-01T00:00:00Z",
            "2026-01-02T00:00:00Z",
            1,
            25))
        .thenReturn(expected);

    ConfigurationCatalogAuditPage out =
        resource.getAudit(
            "auth.mail.password",
            "adminUser",
            "server.properties", "UPDATE",
            "2026-01-01T00:00:00Z",
            "2026-01-02T00:00:00Z",
            1,
            25);

    assertEquals(3, out.getTotal());
    assertEquals(1, out.getOffset());
    assertEquals(25, out.getLimit());
    assertEquals(1, out.getEntries().size());
    assertEquals("auth.mail.password", out.getEntries().get(0).getKey());
    assertEquals("UPDATE", out.getEntries().get(0).getAction());
    assertEquals("********", out.getEntries().get(0).getOldValueMasked());
    assertEquals("********", out.getEntries().get(0).getNewValueMasked());
    verify(adaptor)
        .auditEntries(
            "auth.mail.password",
            "adminUser",
            "server.properties", "UPDATE",
            "2026-01-01T00:00:00Z",
            "2026-01-02T00:00:00Z",
            1,
            25);
  }

  @Test
  public void auditNullPageFromAdaptorBecomesEmptyPage() {
    when(adaptor.auditEntries(null, null, null, null, null, null, 0, 50)).thenReturn(null);
    ConfigurationCatalogAuditPage out = resource.getAudit(null, null, null, null, null, null, 0, 50);
    assertTrue(out.getEntries().isEmpty());
    assertEquals(0, out.getTotal());
    assertEquals(0, out.getOffset());
    assertEquals(50, out.getLimit());
  }

  @Test
  public void auditNullEntriesBecomeEmptyList() {
    ConfigurationCatalogAuditPage expected =
        new ConfigurationCatalogAuditPage(null, 0, -5, 0);
    // The resource clamps offset/limit before delegating (#9269): the adaptor sees (0, 50).
    when(adaptor.auditEntries(null, null, null, null, null, null, 0, 50)).thenReturn(expected);
    ConfigurationCatalogAuditPage out = resource.getAudit(null, null, null, null, null, null, -5, 0);
    assertTrue(out.getEntries().isEmpty());
    assertEquals(0, out.getOffset());
    assertEquals(50, out.getLimit());
  }

  @Test
  public void auditInvalidInstantIs400() {
    when(adaptor.auditEntries(null, null, null, null, "not-a-date", null, 0, 50))
        .thenThrow(new IllegalArgumentException("Invalid since timestamp"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.getAudit(null, null, null, null, "not-a-date", null, 0, 50));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void auditForbiddenPassesThrough403() {
    // Admin-only audit history: the adaptor rejects non-Admins before any read.
    when(adaptor.auditEntries(null, null, null, null, null, null, 0, 50))
        .thenThrow(new WebApplicationException("Admin role required", 403));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.getAudit(null, null, null, null, null, null, 0, 50));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void auditUnexpectedFailureIs500() {
    when(adaptor.auditEntries(null, null, null, null, null, null, 0, 50))
        .thenThrow(new IllegalStateException("boom"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.getAudit(null, null, null, null, null, null, 0, 50));
    assertEquals(500, ex.getResponse().getStatus());
  }

  @Test
  public void auditPassesSafeOffsetAndLimitToAdaptor() {
    // #9269 regression: the raw offset/limit must never reach the adaptor — negative offsets
    // clamp to 0 and non-positive limits to the default (50) before delegation.
    ConfigurationCatalogAuditPage expected =
        new ConfigurationCatalogAuditPage(List.of(), 0, 0, 50);
    when(adaptor.auditEntries(null, null, null, "rollback", null, null, 0, 50))
        .thenReturn(expected);
    ConfigurationCatalogAuditPage out =
        resource.getAudit(null, null, null, "rollback", null, null, -5, 0);
    assertEquals(0, out.getOffset());
    assertEquals(50, out.getLimit());
    verify(adaptor).auditEntries(null, null, null, "rollback", null, null, 0, 50);
  }

  @Test
  public void auditUnknownActionIs400() {
    when(adaptor.auditEntries(null, null, null, "DELETE", null, null, 0, 50))
        .thenThrow(new IllegalArgumentException("Invalid action 'DELETE'"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.getAudit(null, null, null, "DELETE", null, null, 0, 50));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void auditStatsDelegatesToAdaptor() {
    ConfigurationCatalogAuditStats expected =
        new ConfigurationCatalogAuditStats(
            2, 1, 30, 10, 1, 1, true, "2026-02-01T00:01:00Z", "2026-02-01T00:01:00Z");
    when(adaptor.auditStats()).thenReturn(expected);

    ConfigurationCatalogAuditStats out = resource.getAuditStats();

    assertEquals(2, out.getRetainedCount());
    assertEquals(1, out.getMaxEntries());
    assertEquals(30, out.getMaxAgeDays());
    assertEquals(10, out.getRotatedMaxEntries());
    assertEquals(1, out.getRotatedCount());
    assertEquals(1, out.getPrunedCount());
    assertTrue(out.isPruningOccurred());
    assertEquals("2026-02-01T00:01:00Z", out.getOldestTimestamp());
    verify(adaptor).auditStats();
  }

  @Test
  public void auditStatsNullFromAdaptorBecomesEmptySnapshot() {
    when(adaptor.auditStats()).thenReturn(null);
    ConfigurationCatalogAuditStats out = resource.getAuditStats();
    assertEquals(0, out.getRetainedCount());
    assertEquals(0, out.getPrunedCount());
    assertTrue(!out.isPruningOccurred());
    assertNull(out.getOldestTimestamp());
  }

  private static ConfigurationCatalogAuditEntry auditEntryForExport() {
    ConfigurationCatalogAuditEntry entry = new ConfigurationCatalogAuditEntry();
    entry.setKey("auth.mail.password");
    entry.setAction("UPDATE");
    entry.setActor("=cmd|' /C calc'!A0");
    entry.setTimestamp("2026-01-01T00:00:00Z");
    entry.setSourceFile("server.properties");
    entry.setOldValueMasked("********");
    entry.setNewValueMasked("********");
    entry.setRestartRequired(true);
    entry.setBackupFileName("server.properties.bak.20260101000000000");
    return entry;
  }

  @Test
  public void auditExportCsvDelegatesFiltersFormulaSafelyAndSetsDownloadHeaders() {
    when(adaptor.exportAuditEntries(
            "auth.mail.password", "adminUser", "server.properties", "UPDATE", null, null))
        .thenReturn(List.of(auditEntryForExport()));
    Response response =
        resource.exportAudit(
            "auth.mail.password", "adminUser", "server.properties", "UPDATE", null, null, "csv");
    assertEquals(200, response.getStatus());
    assertEquals("text/csv", response.getMediaType().toString());
    assertEquals(
        "attachment; filename=\"configuration-catalog-audit-export.csv\"",
        response.getHeaderString("Content-Disposition"));
    assertEquals("no-store", response.getHeaderString("Cache-Control"));
    String body = (String) response.getEntity();
    assertTrue(body.startsWith("timestamp,key,action,actor,sourceFile,"));
    // Formula-injection neutralization: the hostile actor is prefixed with a text marker.
    assertTrue(body.contains("'=cmd|"), body);
    assertTrue(body.contains("********"));
    verify(adaptor)
        .exportAuditEntries(
            "auth.mail.password", "adminUser", "server.properties", "UPDATE", null, null);
  }

  @Test
  public void auditExportJsonIsDefaultAndRendersEntries() {
    ConfigurationCatalogAuditEntry entry = auditEntryForExport();
    entry.setActor("adminUser");
    when(adaptor.exportAuditEntries(null, null, null, null, null, null)).thenReturn(List.of(entry));
    Response response = resource.exportAudit(null, null, null, null, null, null, null);
    assertEquals(200, response.getStatus());
    assertEquals("application/json", response.getMediaType().toString());
    assertEquals(
        "attachment; filename=\"configuration-catalog-audit-export.json\"",
        response.getHeaderString("Content-Disposition"));
    assertEquals("no-store", response.getHeaderString("Cache-Control"));
    String body = (String) response.getEntity();
    assertTrue(body.startsWith("["));
    assertTrue(body.contains("\"key\":\"auth.mail.password\""), body);
    assertTrue(body.contains("\"action\":\"UPDATE\""), body);
    assertTrue(body.contains("\"restartRequired\":true"), body);
    assertTrue(body.contains("\"oldValueMasked\":\"********\""), body);
  }

  @Test
  public void auditExportUnknownFormatIs400() {
    when(adaptor.exportAuditEntries(null, null, null, null, null, null)).thenReturn(List.of());
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.exportAudit(null, null, null, null, null, null, "xml"));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void auditExportUnknownActionIs400() {
    when(adaptor.exportAuditEntries(null, null, null, "DELETE", null, null))
        .thenThrow(new IllegalArgumentException("Invalid action 'DELETE'"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.exportAudit(null, null, null, "DELETE", null, null, "csv"));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void auditExportForbiddenPassesThrough403() {
    // Admin-only export: the adaptor rejects non-Admins before any formatting.
    when(adaptor.exportAuditEntries(null, null, null, null, null, null))
        .thenThrow(new WebApplicationException("Admin role required", 403));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.exportAudit(null, null, null, null, null, null, "csv"));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void auditExportNullFromAdaptorBecomesHeaderOnlyCsv() {
    when(adaptor.exportAuditEntries(null, null, null, null, null, null)).thenReturn(null);
    Response response = resource.exportAudit(null, null, null, null, null, null, "csv");
    assertEquals(200, response.getStatus());
    String body = (String) response.getEntity();
    assertTrue(body.startsWith("timestamp,key,action,actor,sourceFile,"));
    assertTrue(body.endsWith("\r\n"), body);
  }

  @Test
  public void auditExportWithoutAdaptorIs503() {
    ConfigurationCatalogResource unconfigured = new ConfigurationCatalogResource();
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> unconfigured.exportAudit(null, null, null, null, null, null, "json"));
    assertEquals(503, ex.getResponse().getStatus());
  }

  @Test
  public void exportDelegatesFiltersAndSetsDownloadHeaders() {
    ConfigurationCatalogEntry entry = entry("bindPort");
    ConfigurationCatalogExport expected =
        new ConfigurationCatalogExport(
            ConfigurationCatalogExport.SCHEMA_VERSION, "2026-01-01T00:00:00Z", List.of(entry));
    when(adaptor.exportEntries("bind", "Server", "server.properties", null, null, null, null, null, null, null)).thenReturn(expected);
    Response response =
        resource.exportEntries("bind", "Server", "server.properties", null, null, null, null, null, null, null, null, null);
    assertEquals(200, response.getStatus());
    assertEquals(
        "attachment; filename=\"configuration-catalog-export.json\"",
        response.getHeaderString("Content-Disposition"));
    assertEquals("no-store", response.getHeaderString("Cache-Control"));
    ConfigurationCatalogExport out = (ConfigurationCatalogExport) response.getEntity();
    assertEquals(ConfigurationCatalogExport.SCHEMA_VERSION, out.getSchemaVersion());
    assertEquals("2026-01-01T00:00:00Z", out.getExportedAt());
    assertEquals(1, out.getEntries().size());
    assertEquals("bindPort", out.getEntries().get(0).getKey());
    verify(adaptor)
        .exportEntries("bind", "Server", "server.properties", null, null, null, null, null, null, null);
  }

  @Test
  public void exportNullFromAdaptorBecomesEmptyEnvelopeWithHeaders() {
    when(adaptor.exportEntries(null, null, null, null, null, null, null, null, null, null)).thenReturn(null);
    Response response = resource.exportEntries(null, null, null, null, null, null, null, null, null, null, null, null);
    assertEquals(200, response.getStatus());
    assertEquals("no-store", response.getHeaderString("Cache-Control"));
    ConfigurationCatalogExport out = (ConfigurationCatalogExport) response.getEntity();
    assertEquals(ConfigurationCatalogExport.SCHEMA_VERSION, out.getSchemaVersion());
    assertTrue(out.getExportedAt() != null && !out.getExportedAt().isBlank());
    assertTrue(out.getEntries().isEmpty());
  }

  @Test
  public void exportNullEntriesBecomeEmptyList() {
    ConfigurationCatalogExport expected =
        new ConfigurationCatalogExport(ConfigurationCatalogExport.SCHEMA_VERSION, "t", null);
    when(adaptor.exportEntries(null, null, null, null, null, null, null, null, null, null)).thenReturn(expected);
    Response response = resource.exportEntries(null, null, null, null, null, null, null, null, null, null, null, null);
    ConfigurationCatalogExport out = (ConfigurationCatalogExport) response.getEntity();
    assertTrue(out.getEntries().isEmpty());
  }

  @Test
  public void exportForbiddenPassesThrough403() {
    // RBAC runs in the adaptor, so a non-privileged caller gets 403 before any envelope exists.
    when(adaptor.exportEntries(null, null, null, null, null, null, null, null, null, null))
        .thenThrow(new WebApplicationException("Admin or Designer required", 403));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.exportEntries(null, null, null, null, null, null, null, null, null, null, null, null));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void exportUnexpectedFailureIs500() {
    when(adaptor.exportEntries(null, null, null, null, null, null, null, null, null, null)).thenThrow(new IllegalStateException("boom"));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.exportEntries(null, null, null, null, null, null, null, null, null, null, null, null));
    assertEquals(500, ex.getResponse().getStatus());
    assertNull(ex.getResponse().getEntity());
  }

  @Test
  public void exportDelegatesBrowseFiltersIdenticallyToList() {
    // #9558 AC1: every browse filter the list endpoint accepts must reach the adaptor export.
    ConfigurationCatalogExport expected =
        new ConfigurationCatalogExport(
            ConfigurationCatalogExport.SCHEMA_VERSION, "2026-01-01T00:00:00Z", List.of());
    when(adaptor.exportEntries(
            "bind", "Server", "server.properties", true, false, true, "ADMIN", null, null, null))
        .thenReturn(expected);
    Response response =
        resource.exportEntries(
            "bind", "Server", "server.properties", "true", "false", "true", "ADMIN", null, null, null, null, "json");
    assertEquals(200, response.getStatus());
    assertEquals("no-store", response.getHeaderString("Cache-Control"));
    verify(adaptor)
        .exportEntries("bind", "Server", "server.properties", true, false, true, "ADMIN", null, null, null);
  }

  @Test
  public void exportCsvFormatReturnsCsvDownloadWithMaskedSecret() {
    ConfigurationCatalogEntry secret = entry("auth.mail.password");
    secret.setSecret(true);
    secret.setCurrentValue("********");
    secret.setDisplayName("=cmd|' /C calc'!A0");
    ConfigurationCatalogExport expected =
        new ConfigurationCatalogExport(
            ConfigurationCatalogExport.SCHEMA_VERSION,
            "2026-01-01T00:00:00Z",
            List.of(entry("bindPort"), secret));
    when(adaptor.exportEntries(null, null, null, null, null, null, null, null, null, null)).thenReturn(expected);
    Response response =
        resource.exportEntries(null, null, null, null, null, null, null, null, null, null, null, "csv");
    assertEquals(200, response.getStatus());
    assertEquals("text/csv", response.getMediaType().toString());
    assertEquals(
        "attachment; filename=\"configuration-catalog-export.csv\"",
        response.getHeaderString("Content-Disposition"));
    assertEquals("no-store", response.getHeaderString("Cache-Control"));
    String body = (String) response.getEntity();
    assertTrue(body.startsWith("key,displayName,description,category,sourceFile"), body);
    // Formula trigger neutralized and the masked secret is the only secret cell.
    assertTrue(body.contains("'=cmd"), body);
    assertTrue(body.contains("auth.mail.password"), body);
    assertTrue(body.contains("********"), body);
  }

  @Test
  public void exportPropertiesFormatReturnsPropertiesDownload() {
    ConfigurationCatalogEntry port = entry("bindPort");
    port.setCurrentValue("9992");
    ConfigurationCatalogExport expected =
        new ConfigurationCatalogExport(
            ConfigurationCatalogExport.SCHEMA_VERSION, "2026-01-01T00:00:00Z", List.of(port));
    when(adaptor.exportEntries(null, null, null, null, null, null, null, null, null, null)).thenReturn(expected);
    Response response =
        resource.exportEntries(null, null, null, null, null, null, null, null, null, null, null, "properties");
    assertEquals(200, response.getStatus());
    assertEquals("text/plain", response.getMediaType().toString());
    assertEquals(
        "attachment; filename=\"configuration-catalog-export.properties\"",
        response.getHeaderString("Content-Disposition"));
    assertEquals("no-store", response.getHeaderString("Cache-Control"));
    String body = (String) response.getEntity();
    assertTrue(body.contains("bindPort=9992"), body);
    assertTrue(body.contains("# exportedAt: 2026-01-01T00:00:00Z"), body);
  }

  @Test
  public void exportInvalidFormatIs400AfterAdaptorRuns() {
    when(adaptor.exportEntries(null, null, null, null, null, null, null, null, null, null))
        .thenReturn(
            new ConfigurationCatalogExport(
                ConfigurationCatalogExport.SCHEMA_VERSION, "t", List.of()));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.exportEntries(null, null, null, null, null, null, null, null, null, null, null, "xml"));
    assertEquals(400, ex.getResponse().getStatus());
    // RBAC ran first (audit-export pattern): a forbidden caller never sees the 400.
    when(adaptor.exportEntries(null, null, null, null, null, null, null, null, null, null))
        .thenThrow(new WebApplicationException("Admin or Designer required", 403));
    WebApplicationException forbidden =
        assertThrows(
            WebApplicationException.class,
            () -> resource.exportEntries(null, null, null, null, null, null, null, null, null, null, null, "xml"));
    assertEquals(403, forbidden.getResponse().getStatus());
  }

  @Test
  public void exportInvalidBooleanIs400AndInvalidVisibilityIs400() {
    WebApplicationException boolEx =
        assertThrows(
            WebApplicationException.class,
            () ->
                resource.exportEntries(
                    null, null, null, "yes", null, null, null, null, null, null, null, null));
    assertEquals(400, boolEx.getResponse().getStatus());
    when(adaptor.exportEntries(null, null, null, null, null, null, "ROOT", null, null, null))
        .thenThrow(new IllegalArgumentException("Invalid visibility 'ROOT'"));
    WebApplicationException visEx =
        assertThrows(
            WebApplicationException.class,
            () -> resource.exportEntries(null, null, null, null, null, null, "ROOT", null, null, null, null, "csv"));
    assertEquals(400, visEx.getResponse().getStatus());
  }

  @Test
  public void importDelegatesPayloadAndReturnsDiffRows() {
    ConfigurationCatalogImportRequest request =
        new ConfigurationCatalogImportRequest(
            ConfigurationCatalogExport.SCHEMA_VERSION,
            "2026-01-01T00:00:00Z",
            Boolean.TRUE,
            List.of(entry("bindPort")));
    ConfigurationCatalogImportRow row = new ConfigurationCatalogImportRow();
    row.setKey("bindPort");
    row.setSourceFile("server.properties");
    row.setCurrentValue("9992");
    row.setProposedValue("8080");
    row.setStatus(ConfigurationCatalogImportRow.STATUS_CHANGED);
    row.setRestartRequired(true);
    ConfigurationCatalogImportResult expected = new ConfigurationCatalogImportResult();
    expected.setDryRun(true);
    expected.setSchemaVersion(ConfigurationCatalogExport.SCHEMA_VERSION);
    expected.setApplied(false);
    expected.setChangedCount(1);
    expected.setRows(List.of(row));
    when(adaptor.importEntries(request)).thenReturn(expected);

    ConfigurationCatalogImportResult out = resource.importCatalog(request);

    assertEquals(Boolean.TRUE, out.getDryRun());
    assertEquals(Boolean.FALSE, out.getApplied());
    assertEquals(1, out.getRows().size());
    assertEquals("bindPort", out.getRows().get(0).getKey());
    assertEquals("8080", out.getRows().get(0).getProposedValue());
    assertEquals(ConfigurationCatalogImportRow.STATUS_CHANGED, out.getRows().get(0).getStatus());
    verify(adaptor).importEntries(request);
  }

  @Test
  public void importNormalizesNullCollections() {
    ConfigurationCatalogImportResult expected = new ConfigurationCatalogImportResult();
    expected.setDryRun(true);
    when(adaptor.importEntries(null)).thenReturn(expected);
    ConfigurationCatalogImportResult out = resource.importCatalog(null);
    assertTrue(out.getRows().isEmpty());
    assertTrue(out.getRestartRequiredKeys().isEmpty());
    assertTrue(out.getBackupFileNames().isEmpty());
    assertEquals(0, out.getExcludedCount());
    assertEquals(0, out.getSelectedCount());
  }

  @Test
  public void importNullResultIs500() {
    when(adaptor.importEntries(null)).thenReturn(null);
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.importCatalog(null));
    assertEquals(500, ex.getResponse().getStatus());
  }

  @Test
  public void importInvalidPayloadIs400() {
    when(adaptor.importEntries(null))
        .thenThrow(new IllegalArgumentException("Import payload is required"));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.importCatalog(null));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void importRejectedInvalidEntriesIs400() {
    ConfigurationCatalogImportRequest request =
        new ConfigurationCatalogImportRequest(
            ConfigurationCatalogExport.SCHEMA_VERSION, null, Boolean.FALSE, List.of());
    when(adaptor.importEntries(request))
        .thenThrow(new IllegalArgumentException("Import rejected: invalid entries for bindPort"));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.importCatalog(request));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void importForbiddenPassesThrough403() {
    // The adaptor runs the Admin check before parsing the payload, so non-Admins get 403.
    when(adaptor.importEntries(null))
        .thenThrow(new WebApplicationException("Admin role required", 403));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.importCatalog(null));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void importUnexpectedFailureIs500() {
    when(adaptor.importEntries(null)).thenThrow(new IllegalStateException("boom"));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.importCatalog(null));
    assertEquals(500, ex.getResponse().getStatus());
  }

  @Test
  public void importPropertiesDelegatesTextAndDryRunAndReturnsDiffRows() {
    ConfigurationCatalogImportRow row = new ConfigurationCatalogImportRow();
    row.setKey("bindPort");
    row.setSourceFile("server.properties");
    row.setCurrentValue("9992");
    row.setProposedValue("8080");
    row.setStatus(ConfigurationCatalogImportRow.STATUS_CHANGED);
    row.setRestartRequired(true);
    ConfigurationCatalogImportResult expected = new ConfigurationCatalogImportResult();
    expected.setDryRun(true);
    expected.setSchemaVersion(ConfigurationCatalogExport.SCHEMA_VERSION);
    expected.setApplied(false);
    expected.setChangedCount(1);
    expected.setRows(List.of(row));
    String text = "# sourceFile: server.properties\nbindPort=8080\n";
    when(adaptor.importProperties(text, Boolean.TRUE, null, null)).thenReturn(expected);

    ConfigurationCatalogImportResult out =
        resource.importCatalogProperties("true", null, null, text);

    assertEquals(Boolean.TRUE, out.getDryRun());
    assertEquals(1, out.getRows().size());
    assertEquals("8080", out.getRows().get(0).getProposedValue());
    assertTrue(out.getRestartRequiredKeys().isEmpty(), "null collections normalize to empty");
    assertTrue(out.getBackupFileNames().isEmpty(), "null collections normalize to empty");
    assertEquals(0, out.getExcludedCount());
    assertEquals(1, out.getSelectedCount());
    verify(adaptor).importProperties(text, Boolean.TRUE, null, null);
  }

  @Test
  public void importPropertiesFlattensSelectedKeysQueryValues() {
    // #9703: repeated ?selectedKeys= parameters and comma-separated values flatten into one
    // ordered list handed to the adaptor; absent parameter stays null (legacy all-or-nothing).
    ConfigurationCatalogImportResult expected = new ConfigurationCatalogImportResult();
    expected.setDryRun(false);
    expected.setRows(List.of());
    String text = "bindPort=8080\nresponseCloseDelay=25\n";
    when(adaptor.importProperties(
            text,
            Boolean.FALSE,
            List.of("bindPort", "responseCloseDelay", "requireHTTPS"),
            null))
        .thenReturn(expected);

    ConfigurationCatalogImportResult out =
        resource.importCatalogProperties(
            "false", List.of("bindPort", "responseCloseDelay,requireHTTPS"), null, text);

    assertEquals(Boolean.FALSE, out.getDryRun());
    verify(adaptor)
        .importProperties(
            text,
            Boolean.FALSE,
            List.of("bindPort", "responseCloseDelay", "requireHTTPS"),
            null);
  }

  @Test
  public void importPropertiesAbsentSelectedKeysStaysNullDespiteEmptyListInjection() {
    // #9703 agy review: CXF injects an EMPTY list (not null) for an absent @QueryParam
    // collection. Presence is decided from UriInfo, so a legacy .properties apply with no
    // ?selectedKeys= at all still reaches the adaptor as null (all-or-nothing), never as an
    // explicit empty selection that would silently write nothing.
    ConfigurationCatalogImportResult expected = new ConfigurationCatalogImportResult();
    expected.setDryRun(false);
    expected.setRows(List.of());
    String text = "bindPort=8080\n";
    UriInfo uriInfo = mock(UriInfo.class);
    MultivaluedMap<String, String> query = new MultivaluedHashMap<>();
    when(uriInfo.getQueryParameters()).thenReturn(query);
    when(adaptor.importProperties(text, Boolean.FALSE, null, null)).thenReturn(expected);

    resource.importCatalogProperties("false", List.of(), uriInfo, text);

    verify(adaptor).importProperties(text, Boolean.FALSE, null, null);
  }

  @Test
  public void importPropertiesPresentEmptySelectedKeysStaysExplicitSelection() {
    // Counterpart (#9941): ?selectedKeys= present with a single blank value is the client's
    // encoding of an explicit empty selection (selectedKeys=[]), so the adaptor receives an
    // empty (non-null) list and applies zero keys - it must never be widened into a legacy
    // all-or-nothing apply (null) or rejected as a blank key token.
    ConfigurationCatalogImportResult expected = new ConfigurationCatalogImportResult();
    expected.setDryRun(false);
    expected.setRows(List.of());
    String text = "bindPort=8080\n";
    UriInfo uriInfo = mock(UriInfo.class);
    MultivaluedMap<String, String> query = new MultivaluedHashMap<>();
    query.add("selectedKeys", "");
    when(uriInfo.getQueryParameters()).thenReturn(query);
    when(adaptor.importProperties(text, Boolean.FALSE, List.of(), null)).thenReturn(expected);

    resource.importCatalogProperties("false", List.of(""), uriInfo, text);

    verify(adaptor).importProperties(text, Boolean.FALSE, List.of(), null);
  }

  @Test
  public void importPropertiesNullResultIs500() {
    when(adaptor.importProperties("bindPort=8080\n", null, null, null)).thenReturn(null);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.importCatalogProperties(null, null, null, "bindPort=8080\n"));
    assertEquals(500, ex.getResponse().getStatus());
  }

  @Test
  public void importPropertiesMalformedPayloadIs400() {
    when(adaptor.importProperties("bindPort=8080\nbindPort=9092\n", Boolean.TRUE, null, null))
        .thenThrow(
            new IllegalArgumentException(
                "Duplicate configuration key in import payload: 'bindPort'"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () ->
                resource.importCatalogProperties("true", null, null, "bindPort=8080\nbindPort=9092\n"));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void importPropertiesForbiddenPassesThrough403BeforeParsing() {
    // The sitemanage adaptor runs RBAC before parsing, so non-Admins get 403 even for
    // malformed properties text (never a 400 oracle).
    when(adaptor.importProperties("not even properties", Boolean.TRUE, null, null))
        .thenThrow(new WebApplicationException("Admin role required", 403));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () ->
                resource.importCatalogProperties("true", null, null, "not even properties"));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void importPropertiesMalformedDryRunIs400AndAdaptorNeverCalled() {
    // #9561 review (codex P1): ?dryRun=tru must never coerce to false (apply); it is a 400 and
    // the adaptor — hence any write — is never reached.
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.importCatalogProperties("tru", null, null, "bindPort=8080\n"));
    assertEquals(400, ex.getResponse().getStatus());
    org.mockito.Mockito.verifyNoInteractions(adaptor);
  }

  @Test
  public void importPropertiesWithoutAdaptorIs503() {
    ConfigurationCatalogResource unconfigured = new ConfigurationCatalogResource();
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () ->
                unconfigured.importCatalogProperties("true", null, null, "bindPort=8080\n"));
    assertEquals(503, ex.getResponse().getStatus());
  }

  @Test
  public void importCsvDelegatesTextAndDryRunAndReturnsDiffRows() {
    // #9907: text/csv mode mirrors the .properties mode — raw body plus strict ?dryRun=.
    ConfigurationCatalogImportRow row = new ConfigurationCatalogImportRow();
    row.setKey("bindPort");
    row.setSourceFile("server.properties");
    row.setCurrentValue("9992");
    row.setProposedValue("8080");
    row.setStatus(ConfigurationCatalogImportRow.STATUS_CHANGED);
    row.setRestartRequired(true);
    ConfigurationCatalogImportResult expected = new ConfigurationCatalogImportResult();
    expected.setDryRun(true);
    expected.setSchemaVersion(ConfigurationCatalogExport.SCHEMA_VERSION);
    expected.setApplied(false);
    expected.setChangedCount(1);
    expected.setRows(List.of(row));
    String text = "key,currentValue\nbindPort,8080\n";
    when(adaptor.importCsv(text, Boolean.TRUE, null)).thenReturn(expected);

    ConfigurationCatalogImportResult out = resource.importCatalogCsv("true", null, null, text);

    assertEquals(Boolean.TRUE, out.getDryRun());
    assertEquals(1, out.getRows().size());
    assertEquals("8080", out.getRows().get(0).getProposedValue());
    assertTrue(out.getRestartRequiredKeys().isEmpty(), "null collections normalize to empty");
    assertTrue(out.getBackupFileNames().isEmpty(), "null collections normalize to empty");
    assertEquals(0, out.getExcludedCount());
    assertEquals(1, out.getSelectedCount());
    verify(adaptor).importCsv(text, Boolean.TRUE, null);
  }

  @Test
  public void importCsvFlattensSelectedKeysQueryValues() {
    ConfigurationCatalogImportResult expected = new ConfigurationCatalogImportResult();
    expected.setDryRun(false);
    expected.setRows(List.of());
    String text = "key,currentValue\nbindPort,8080\nresponseCloseDelay,25\n";
    when(adaptor.importCsv(text, Boolean.FALSE, List.of("bindPort", "responseCloseDelay")))
        .thenReturn(expected);

    ConfigurationCatalogImportResult out =
        resource.importCatalogCsv("false", List.of("bindPort,responseCloseDelay"), null, text);

    assertEquals(Boolean.FALSE, out.getDryRun());
    verify(adaptor).importCsv(text, Boolean.FALSE, List.of("bindPort", "responseCloseDelay"));
  }

  @Test
  public void importCsvAbsentSelectedKeysStaysNullDespiteEmptyListInjection() {
    // Same CXF empty-list trap as the .properties mode (#9703): UriInfo presence decides.
    ConfigurationCatalogImportResult expected = new ConfigurationCatalogImportResult();
    expected.setDryRun(false);
    expected.setRows(List.of());
    String text = "key,currentValue\nbindPort,8080\n";
    UriInfo uriInfo = mock(UriInfo.class);
    MultivaluedMap<String, String> query = new MultivaluedHashMap<>();
    when(uriInfo.getQueryParameters()).thenReturn(query);
    when(adaptor.importCsv(text, Boolean.FALSE, null)).thenReturn(expected);

    resource.importCatalogCsv("false", List.of(), uriInfo, text);

    verify(adaptor).importCsv(text, Boolean.FALSE, null);
  }

  @Test
  public void importCsvPresentEmptySelectedKeysBecomesExplicitEmptySelection() {
    // #9941: the WebUI encodes selectedKeys=[] as a single blank ?selectedKeys= (repeated
    // parameters cannot encode an empty list). The resource must decode that sentinel to an
    // empty (non-null) list so the adaptor applies nothing - never null (legacy all-keys),
    // distinguishable from the absent-parameter case above.
    ConfigurationCatalogImportResult expected = new ConfigurationCatalogImportResult();
    expected.setDryRun(false);
    expected.setRows(List.of());
    String text = "key,currentValue\nbindPort,8080\n";
    UriInfo uriInfo = mock(UriInfo.class);
    MultivaluedMap<String, String> query = new MultivaluedHashMap<>();
    query.add("selectedKeys", "");
    when(uriInfo.getQueryParameters()).thenReturn(query);
    when(adaptor.importCsv(text, Boolean.FALSE, List.of())).thenReturn(expected);

    resource.importCatalogCsv("false", List.of(""), uriInfo, text);

    verify(adaptor).importCsv(text, Boolean.FALSE, List.of());
  }

  @Test
  public void importCatalogCsvJsonDelegatesBodyFieldsIncludingExpectedTokens() {
    // #9907/#9905 follow-up: the JSON-body CSV endpoint forwards csvText/dryRun/selectedKeys and
    // the expectedTokens map verbatim to the 4-arg adaptor freshness-check overload.
    ConfigurationCatalogImportResult expected = new ConfigurationCatalogImportResult();
    expected.setDryRun(false);
    expected.setRows(List.of());
    String text = "key,currentValue\nbindPort,8080\n";
    Map<String, String> tokens = Map.of("bindPort", "v1.dGVzdA");
    when(adaptor.importCsv(text, Boolean.FALSE, List.of("bindPort"), tokens)).thenReturn(expected);
    ConfigurationCatalogCsvImportRequest request = new ConfigurationCatalogCsvImportRequest();
    request.setCsvText(text);
    request.setDryRun(Boolean.FALSE);
    request.setSelectedKeys(List.of("bindPort"));
    request.setExpectedTokens(tokens);

    ConfigurationCatalogImportResult out = resource.importCatalogCsvJson(request);

    assertEquals(Boolean.FALSE, out.getDryRun());
    verify(adaptor).importCsv(text, Boolean.FALSE, List.of("bindPort"), tokens);
  }

  @Test
  public void importCatalogCsvJsonNullBodyDelegatesNulls() {
    // Mirrors /import-properties: a null body delegates nulls so the adaptor rejects 400 after
    // its fail-closed Admin check (never a resource-level NPE/500).
    ConfigurationCatalogImportResult expected = new ConfigurationCatalogImportResult();
    expected.setRows(List.of());
    when(adaptor.importCsv(null, null, null, null)).thenReturn(expected);

    resource.importCatalogCsvJson(null);

    verify(adaptor).importCsv(null, null, null, null);
  }

  @Test
  public void importCsvMalformedPayloadIs400() {
    when(adaptor.importCsv("key,currentValue\nbindPort,8080\nbindPort,9092\n", Boolean.TRUE, null))
        .thenThrow(
            new IllegalArgumentException(
                "Duplicate configuration key in import payload: 'bindPort'"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () ->
                resource.importCatalogCsv(
                    "true", null, null, "key,currentValue\nbindPort,8080\nbindPort,9092\n"));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void importCsvForbiddenPassesThrough403BeforeParsing() {
    // The sitemanage adaptor runs RBAC before parsing, so non-Admins get 403 even for
    // malformed CSV text (never a 400 oracle).
    when(adaptor.importCsv("not even csv", Boolean.TRUE, null))
        .thenThrow(new WebApplicationException("Admin role required", 403));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.importCatalogCsv("true", null, null, "not even csv"));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void importCsvMalformedDryRunIs400AndAdaptorNeverCalled() {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.importCatalogCsv("tru", null, null, "key,currentValue\nbindPort,8080\n"));
    assertEquals(400, ex.getResponse().getStatus());
    org.mockito.Mockito.verifyNoInteractions(adaptor);
  }

  @Test
  public void importCsvNullResultIs500() {
    when(adaptor.importCsv("key,currentValue\nbindPort,8080\n", null, null)).thenReturn(null);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.importCatalogCsv(null, null, null, "key,currentValue\nbindPort,8080\n"));
    assertEquals(500, ex.getResponse().getStatus());
  }

  @Test
  public void importCsvWithoutAdaptorIs503() {
    ConfigurationCatalogResource unconfigured = new ConfigurationCatalogResource();
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () ->
                unconfigured.importCatalogCsv(
                    "true", null, null, "key,currentValue\nbindPort,8080\n"));
    assertEquals(503, ex.getResponse().getStatus());
  }

  @Test
  public void withoutAdaptorIs503() {
    ConfigurationCatalogResource unconfigured = new ConfigurationCatalogResource();
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> unconfigured.listEntries(null, null, null, null, null, null, null, null, null, null, null));
    assertEquals(503, ex.getResponse().getStatus());
    assertEquals(503, Response.Status.SERVICE_UNAVAILABLE.getStatusCode());
    WebApplicationException exportEx =
        assertThrows(
            WebApplicationException.class,
            () ->
                unconfigured.exportEntries(null, null, null, null, null, null, null, null, null, null, null, null));
    assertEquals(503, exportEx.getResponse().getStatus());
    WebApplicationException importEx =
        assertThrows(
            WebApplicationException.class, () -> unconfigured.importCatalog(null));
    assertEquals(503, importEx.getResponse().getStatus());
    WebApplicationException historyEx =
        assertThrows(
            WebApplicationException.class, () -> unconfigured.getHistory("bindPort"));
    assertEquals(503, historyEx.getResponse().getStatus());
    WebApplicationException rollbackEx =
        assertThrows(
            WebApplicationException.class,
            () -> unconfigured.rollbackEntry("bindPort", null, null));
    assertEquals(503, rollbackEx.getResponse().getStatus());
    WebApplicationException resetEx =
        assertThrows(
            WebApplicationException.class, () -> unconfigured.resetEntry("bindPort", null));
    assertEquals(503, resetEx.getResponse().getStatus());
    WebApplicationException auditEx =
        assertThrows(
            WebApplicationException.class,
            () -> unconfigured.getAudit(null, null, null, null, null, null, 0, 50));
    assertEquals(503, auditEx.getResponse().getStatus());
  }

  @Test
  public void listDelegatesBrowseFiltersToAdaptor() {
    when(adaptor.listEntries("bind", "Server", "server.properties", true, true, false, "ADMIN", null, null, null))
        .thenReturn(List.of(entry("bindPort")));
    List<ConfigurationCatalogEntry> out =
        resource.listEntries(
            "bind", "Server", "server.properties", "true", "true", "false", "ADMIN", null, null, null, null);
    assertEquals(1, out.size());
    verify(adaptor)
        .listEntries("bind", "Server", "server.properties", true, true, false, "ADMIN", null, null, null);
  }

  @Test
  public void listInvalidBooleanQueryParamIs400() {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () ->
                resource.listEntries(
                    null, null, null, "maybe", null, null, null, null, null, null, null));
    assertEquals(400, ex.getResponse().getStatus());
    WebApplicationException ex2 =
        assertThrows(
            WebApplicationException.class,
            () ->
                resource.listEntries(
                    null, null, null, null, "yes", null, null, null, null, null, null));
    assertEquals(400, ex2.getResponse().getStatus());
    WebApplicationException ex3 =
        assertThrows(
            WebApplicationException.class,
            () -> resource.listEntries(null, null, null, null, null, "1", null, null, null, null, null));
    assertEquals(400, ex3.getResponse().getStatus());
  }

  @Test
  public void listInvalidVisibilityFromAdaptorIs400() {
    when(adaptor.listEntries(null, null, null, null, null, null, "public", null, null, null))
        .thenThrow(new IllegalArgumentException("Invalid visibility 'public': expected ADMIN or DEVELOPER"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.listEntries(null, null, null, null, null, null, "public", null, null, null, null));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void facetsReturnsAdaptorFacets() {
    ConfigurationCatalogFacets expected = new ConfigurationCatalogFacets();
    expected.setCategories(List.of("Logging", "Server"));
    expected.setSourceFiles(List.of("log4j2.xml", "server.properties"));
    expected.setTotal(3);
    expected.setModifiedCount(1);
    expected.setPendingRestartCount(0);
    expected.setReadOnlyCount(1);
    expected.setWritableCount(2);
    expected.setCanEdit(true);
    when(adaptor.facets()).thenReturn(expected);
    ConfigurationCatalogFacets out = resource.getFacets();
    assertEquals(List.of("Logging", "Server"), out.getCategories());
    assertEquals(List.of("log4j2.xml", "server.properties"), out.getSourceFiles());
    assertEquals(3, out.getTotal());
    assertEquals(1, out.getModifiedCount());
    assertEquals(0, out.getPendingRestartCount());
    assertEquals(1, out.getReadOnlyCount());
    assertEquals(2, out.getWritableCount());
    assertEquals(Boolean.TRUE, out.getCanEdit());
  }

  @Test
  public void facetsReturnsCanEditFalseForReadOnlyDesignerCaller() {
    ConfigurationCatalogFacets expected = new ConfigurationCatalogFacets();
    expected.setCategories(List.of("Server"));
    expected.setSourceFiles(List.of("server.properties"));
    expected.setTotal(1);
    expected.setWritableCount(1);
    expected.setCanEdit(false);
    when(adaptor.facets()).thenReturn(expected);
    ConfigurationCatalogFacets out = resource.getFacets();
    assertEquals(Boolean.FALSE, out.getCanEdit());
    assertEquals(1, out.getTotal());
  }

  @Test
  public void facetsNullFromAdaptorBecomesEmpty() {
    when(adaptor.facets()).thenReturn(null);
    ConfigurationCatalogFacets out = resource.getFacets();
    assertTrue(out.getCategories().isEmpty());
    assertTrue(out.getSourceFiles().isEmpty());
    assertEquals(0, out.getTotal());
    assertNull(out.getCanEdit());
  }

  @Test
  public void facetsForbiddenPassesThrough403() {
    when(adaptor.facets())
        .thenThrow(new WebApplicationException("Admin or Designer required", 403));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getFacets());
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void facetsUnexpectedFailureIs500() {
    when(adaptor.facets()).thenThrow(new IllegalStateException("boom"));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getFacets());
    assertEquals(500, ex.getResponse().getStatus());
  }

  @Test
  public void facetsWithoutAdaptorIs503() {
    ConfigurationCatalogResource unconfigured = new ConfigurationCatalogResource();
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> unconfigured.getFacets());
    assertEquals(503, ex.getResponse().getStatus());
  }

  @Test
  public void resetBulkDelegatesRequestAndNormalizesNullCollections() {
    ConfigurationCatalogBulkResetRequest request =
        new ConfigurationCatalogBulkResetRequest(List.of("bindPort", "responseCloseDelay"), true);
    ConfigurationCatalogBulkResetResult stub = new ConfigurationCatalogBulkResetResult();
    stub.setDryRun(true);
    stub.setApplied(false);
    stub.setRows(null);
    stub.setRestartRequiredKeys(null);
    stub.setBackupFileNames(null);
    when(adaptor.resetEntries(request)).thenReturn(stub);

    ConfigurationCatalogBulkResetResult out = resource.resetBulkEntries(request);

    assertTrue(out.getRows().isEmpty());
    assertTrue(out.getRestartRequiredKeys().isEmpty());
    assertTrue(out.getBackupFileNames().isEmpty());
    verify(adaptor).resetEntries(request);
  }

  @Test
  public void resetBulkInvalidRequestIs400() {
    ConfigurationCatalogBulkResetRequest request =
        new ConfigurationCatalogBulkResetRequest(List.of(), true);
    when(adaptor.resetEntries(request))
        .thenThrow(new IllegalArgumentException("At least one configuration key is required"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.resetBulkEntries(request));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void resetBulkForbiddenIs403() {
    ConfigurationCatalogBulkResetRequest request =
        new ConfigurationCatalogBulkResetRequest(List.of("bindPort"), true);
    when(adaptor.resetEntries(request))
        .thenThrow(new WebApplicationException("Admin role required", 403));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.resetBulkEntries(request));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void resetBulkNullResultIs500() {
    ConfigurationCatalogBulkResetRequest request =
        new ConfigurationCatalogBulkResetRequest(List.of("bindPort"), true);
    when(adaptor.resetEntries(request)).thenReturn(null);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.resetBulkEntries(request));
    assertEquals(500, ex.getResponse().getStatus());
  }

  @Test
  public void resetBulkUnexpectedFailureIs500() {
    ConfigurationCatalogBulkResetRequest request =
        new ConfigurationCatalogBulkResetRequest(List.of("bindPort"), true);
    when(adaptor.resetEntries(request)).thenThrow(new IllegalStateException("boom"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.resetBulkEntries(request));
    assertEquals(500, ex.getResponse().getStatus());
  }

  @Test
  public void resetBulkWithoutAdaptorIs503() {
    ConfigurationCatalogResource unconfigured = new ConfigurationCatalogResource();
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () ->
                unconfigured.resetBulkEntries(
                    new ConfigurationCatalogBulkResetRequest(List.of("bindPort"), true)));
    assertEquals(503, ex.getResponse().getStatus());
  }

  @Test
  public void pendingRestartsDelegatesAndReturnsMetadataOnlyEntries() {
    ConfigurationCatalogPendingRestartEntry pending =
        new ConfigurationCatalogPendingRestartEntry(
            "bindPort", "node-a", "adminUser", "2026-01-01T10:00:00Z");
    when(adaptor.pendingRestarts()).thenReturn(List.of(pending));

    List<ConfigurationCatalogPendingRestartEntry> out = resource.getPendingRestarts();

    assertEquals(1, out.size());
    assertEquals("bindPort", out.get(0).getKey());
    assertEquals("node-a", out.get(0).getNodeId());
    assertEquals("adminUser", out.get(0).getChangedBy());
    assertEquals("2026-01-01T10:00:00Z", out.get(0).getChangedAt());
    verify(adaptor).pendingRestarts();
  }

  @Test
  public void pendingRestartsNullFromAdaptorBecomesEmpty() {
    when(adaptor.pendingRestarts()).thenReturn(null);
    assertTrue(resource.getPendingRestarts().isEmpty());
  }

  @Test
  public void pendingRestartsForbiddenPassesThrough403() {
    when(adaptor.pendingRestarts())
        .thenThrow(new WebApplicationException("Admin or Designer role required", 403));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getPendingRestarts());
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void clearPendingRestartsDelegatesKeysAndNormalizesNullCollections() {
    ConfigurationCatalogPendingRestartClearRequest request =
        new ConfigurationCatalogPendingRestartClearRequest(List.of("bindPort"), null);
    ConfigurationCatalogPendingRestartClearResult stub =
        new ConfigurationCatalogPendingRestartClearResult();
    stub.setClearedCount(1);
    stub.setRemainingCount(0);
    when(adaptor.clearPendingRestarts(request)).thenReturn(stub);

    ConfigurationCatalogPendingRestartClearResult out = resource.clearPendingRestarts(request);

    assertTrue(out.getClearedKeys().isEmpty());
    assertTrue(out.getClearedEntries().isEmpty());
    assertEquals(1, out.getClearedCount());
    verify(adaptor).clearPendingRestarts(request);
  }

  @Test
  public void clearPendingRestartsInvalidRequestIs400() {
    ConfigurationCatalogPendingRestartClearRequest request =
        new ConfigurationCatalogPendingRestartClearRequest(List.of(), null);
    when(adaptor.clearPendingRestarts(request))
        .thenThrow(new IllegalArgumentException("Provide keys or nodeId to clear"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.clearPendingRestarts(request));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void clearPendingRestartsDesignerCallerIs403() {
    ConfigurationCatalogPendingRestartClearRequest request =
        new ConfigurationCatalogPendingRestartClearRequest(List.of("bindPort"), null);
    when(adaptor.clearPendingRestarts(request))
        .thenThrow(new WebApplicationException("Admin role required", 403));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.clearPendingRestarts(request));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void clearPendingRestartsNullResultIs500() {
    ConfigurationCatalogPendingRestartClearRequest request =
        new ConfigurationCatalogPendingRestartClearRequest(List.of("bindPort"), null);
    when(adaptor.clearPendingRestarts(request)).thenReturn(null);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.clearPendingRestarts(request));
    assertEquals(500, ex.getResponse().getStatus());
  }

  @Test
  public void clearPendingRestartsUnexpectedFailureIs500() {
    ConfigurationCatalogPendingRestartClearRequest request =
        new ConfigurationCatalogPendingRestartClearRequest(List.of("bindPort"), null);
    when(adaptor.clearPendingRestarts(request)).thenThrow(new IllegalStateException("boom"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.clearPendingRestarts(request));
    assertEquals(500, ex.getResponse().getStatus());
  }

  @Test
  public void listDriftedOnlyKeepsOnlyEntriesFlaggedInMemoryDrift() {
    ConfigurationCatalogEntry drifted = entry("bindPort");
    drifted.setInMemoryDrift(true);
    drifted.setOnDiskValue("9999");
    ConfigurationCatalogEntry synced = entry("auth.mail.host");
    synced.setInMemoryDrift(false);
    synced.setOnDiskValue("smtp.example.com");
    ConfigurationCatalogEntry configXml = entry("requestRoot");
    configXml.setSourceFile("config.xml");
    when(adaptor.listEntries(null, null, null, null, null, null, null, null, null, null))
        .thenReturn(List.of(drifted, synced, configXml));

    List<ConfigurationCatalogEntry> filtered =
        resource.listEntries(null, null, null, null, null, null, null, "true", null, null, null);

    assertEquals(1, filtered.size());
    assertEquals("bindPort", filtered.get(0).getKey());
    assertEquals("9999", filtered.get(0).getOnDiskValue());
  }

  @Test
  public void listDriftedOnlyAbsentOrFalseReturnsUnfilteredList() {
    ConfigurationCatalogEntry synced = entry("auth.mail.host");
    synced.setInMemoryDrift(false);
    ConfigurationCatalogEntry drifted = entry("bindPort");
    drifted.setInMemoryDrift(true);
    when(adaptor.listEntries(null, null, null, null, null, null, null, null, null, null))
        .thenReturn(List.of(synced, drifted));

    assertEquals(2, resource.listEntries(null, null, null, null, null, null, null, null, null, null, null).size());
    assertEquals(2, resource.listEntries(null, null, null, null, null, null, null, "false", null, null, null).size());
  }

  @Test
  public void listDriftedOnlyInvalidBooleanIs400BeforeAdaptorCall() {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.listEntries(null, null, null, null, null, null, null, "maybe", null, null, null));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void exportDriftedOnlyFiltersExportedEntries() {
    ConfigurationCatalogEntry drifted = entry("bindPort");
    drifted.setInMemoryDrift(true);
    drifted.setOnDiskValue("9999");
    ConfigurationCatalogEntry synced = entry("auth.mail.host");
    synced.setInMemoryDrift(false);
    when(adaptor.exportEntries(null, null, null, null, null, null, null, null, null, null))
        .thenReturn(
            new ConfigurationCatalogExport(
                ConfigurationCatalogExport.SCHEMA_VERSION,
                "2026-01-01T00:00:00Z",
                List.of(drifted, synced)));

    Response response =
        resource.exportEntries(null, null, null, null, null, null, null, "true", null, null, null, "json");

    assertEquals(200, response.getStatus());
    ConfigurationCatalogExport exported = (ConfigurationCatalogExport) response.getEntity();
    assertEquals(1, exported.getEntries().size());
    assertEquals("bindPort", exported.getEntries().get(0).getKey());
  }

  @Test
  public void exportDriftedOnlyInvalidBooleanIs400() {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () ->
                resource.exportEntries(
                    null, null, null, null, null, null, null, "nope", null, null, null, "json"));
    assertEquals(400, ex.getResponse().getStatus());
  }

  // --- Optimistic concurrency on write paths (#9905) ---

  @Test
  public void rollbackForwardsExpectedCurrentValueAnd409PassesThrough() {
    ConfigurationCatalogEntry expected = entry("bindPort");
    expected.setCurrentValue("9992");
    when(adaptor.rollback("bindPort", null, "v1.read-token")).thenReturn(expected);
    ConfigurationCatalogEntry out = resource.rollbackEntry("bindPort", null, "v1.read-token");
    assertEquals("9992", out.getCurrentValue());
    verify(adaptor).rollback("bindPort", null, "v1.read-token");

    when(adaptor.rollback("bindPort", null, "v1.stale-token"))
        .thenThrow(
            new WebApplicationException(
                "Configuration value for 'bindPort' changed since it was read (current: 8081)."
                    + " Reload the latest value before rolling back.",
                409));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.rollbackEntry("bindPort", null, "v1.stale-token"));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  public void resetForwardsExpectedCurrentValueAnd409PassesThrough() {
    ConfigurationCatalogEntry expected = entry("bindPort");
    expected.setCurrentValue("9992");
    when(adaptor.resetToDefault("bindPort", "v1.read-token")).thenReturn(expected);
    ConfigurationCatalogEntry out = resource.resetEntry("bindPort", "v1.read-token");
    assertEquals("9992", out.getCurrentValue());
    verify(adaptor).resetToDefault("bindPort", "v1.read-token");

    when(adaptor.resetToDefault("bindPort", "v1.stale-token"))
        .thenThrow(
            new WebApplicationException(
                "Configuration value for 'bindPort' changed since it was read (current: 8081)."
                    + " Reload the latest value before resetting.",
                409));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.resetEntry("bindPort", "v1.stale-token"));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  public void resetBulkForwardsExpectedTokensAnd409PassesThrough() {
    ConfigurationCatalogBulkResetRequest request =
        new ConfigurationCatalogBulkResetRequest(List.of("bindPort"), Boolean.FALSE);
    request.setExpectedTokens(Map.of("bindPort", "v1.read-token"));
    ConfigurationCatalogBulkResetResult expected = new ConfigurationCatalogBulkResetResult();
    expected.setDryRun(false);
    expected.setApplied(true);
    when(adaptor.resetEntries(request)).thenReturn(expected);

    ConfigurationCatalogBulkResetResult out = resource.resetBulkEntries(request);

    assertEquals(Boolean.TRUE, out.getApplied());
    verify(adaptor).resetEntries(request);
    assertEquals("v1.read-token", request.getExpectedTokens().get("bindPort"));

    ConfigurationCatalogBulkResetRequest stale =
        new ConfigurationCatalogBulkResetRequest(List.of("bindPort"), Boolean.FALSE);
    stale.setExpectedTokens(Map.of("bindPort", "v1.stale-token"));
    when(adaptor.resetEntries(stale))
        .thenThrow(
            new WebApplicationException(
                "Configuration changed since the preview for: bindPort (current: 8081)."
                    + " Reload the latest values and re-preview before applying.",
                409));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.resetBulkEntries(stale));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  public void importForwardsExpectedTokensAnd409PassesThrough() {
    ConfigurationCatalogImportRequest request =
        new ConfigurationCatalogImportRequest(
            ConfigurationCatalogExport.SCHEMA_VERSION,
            null,
            Boolean.FALSE,
            List.of(entry("bindPort")));
    request.setExpectedTokens(Map.of("bindPort", "v1.read-token"));
    ConfigurationCatalogImportResult expected = new ConfigurationCatalogImportResult();
    expected.setDryRun(false);
    expected.setApplied(true);
    when(adaptor.importEntries(request)).thenReturn(expected);

    ConfigurationCatalogImportResult out = resource.importCatalog(request);

    assertEquals(Boolean.TRUE, out.getApplied());
    verify(adaptor).importEntries(request);
    assertEquals("v1.read-token", request.getExpectedTokens().get("bindPort"));

    when(adaptor.importEntries(null))
        .thenThrow(
            new WebApplicationException(
                "Configuration changed since the preview for: bindPort (current: 8081)."
                    + " Reload the latest values and re-preview before applying.",
                409));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.importCatalog(null));
    assertEquals(409, ex.getResponse().getStatus());
  }

  // --- #9905 follow-up: expectedTokens in the JSON body, never the URL (431 + colon keys) ---

  @Test
  public void importPropertiesJsonForwardsBodyTokensForSixtyKeysAndColonKey() {
    // 60-key bulk apply plus a colon-containing (dynamic logger) key: the whole map must reach
    // the adaptor verbatim as a JSON body field — the old ?expectedTokens=key:token query form
    // needed ~8.2KB of URL (Jetty 431) and split the colon key at the first ':'.
    ConfigurationCatalogImportResult expected = new ConfigurationCatalogImportResult();
    expected.setDryRun(false);
    expected.setApplied(true);
    expected.setAppliedCount(61);
    expected.setRows(List.of());
    StringBuilder text = new StringBuilder();
    Map<String, String> tokens = new java.util.LinkedHashMap<>();
    for (int i = 0; i < 60; i++) {
      String key = "bulk.key." + i;
      text.append(key).append("=v").append(i).append("\n");
      tokens.put(key, "v1.token-" + i + "-0123456789abcdef0123456789abcdef");
    }
    String colonKey = "log4j2.logger.com.example:extra.level";
    text.append("log4j2.logger.com.example\\:extra.level=DEBUG\n");
    tokens.put(colonKey, "v1.colon-token");
    String payload = text.toString();
    List<String> selected = new java.util.ArrayList<>(tokens.keySet());
    when(adaptor.importProperties(payload, Boolean.FALSE, selected, tokens)).thenReturn(expected);

    ConfigurationCatalogPropertiesImportRequest request =
        new ConfigurationCatalogPropertiesImportRequest();
    request.setPropertiesText(payload);
    request.setDryRun(Boolean.FALSE);
    request.setSelectedKeys(selected);
    request.setExpectedTokens(tokens);

    ConfigurationCatalogImportResult out = resource.importCatalogPropertiesJson(request);

    assertTrue(out.getApplied(), "matching body tokens must apply (stubbed adaptor)");
    verify(adaptor).importProperties(payload, Boolean.FALSE, selected, tokens);
  }

  @Test
  public void importPropertiesJsonStaleColonKeyTokenIs409() {
    // The colon key must survive transport intact so the adaptor's per-key check can reject a
    // stale expectation for that exact key with 409 (not silently skip/misparse it).
    String colonKey = "log4j2.logger.com.example:extra.level";
    Map<String, String> tokens = Map.of(colonKey, "v1.stale-token");
    String payload = "log4j2.logger.com.example\\:extra.level=DEBUG\n";
    when(adaptor.importProperties(payload, Boolean.FALSE, null, tokens))
        .thenThrow(
            new WebApplicationException(
                "Configuration changed since the preview for: " + colonKey + " (current: INFO)."
                    + " Reload the latest values and re-preview before applying.",
                409));

    ConfigurationCatalogPropertiesImportRequest request =
        new ConfigurationCatalogPropertiesImportRequest();
    request.setPropertiesText(payload);
    request.setDryRun(Boolean.FALSE);
    request.setExpectedTokens(tokens);

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.importCatalogPropertiesJson(request));
    assertEquals(409, ex.getResponse().getStatus());
    verify(adaptor).importProperties(payload, Boolean.FALSE, null, tokens);
  }

  @Test
  public void importPropertiesJsonAbsentTokensAndNullBodyDelegateNullsToAdaptor() {
    // No expectedTokens map = legacy unconditional apply (null forwarded); a null body delegates
    // a null text so the adaptor's RBAC-first 400 applies (resource never parses payloads).
    ConfigurationCatalogImportResult expected = new ConfigurationCatalogImportResult();
    expected.setDryRun(false);
    expected.setRows(List.of());
    when(adaptor.importProperties("bindPort=8080\n", Boolean.FALSE, null, null))
        .thenReturn(expected);
    ConfigurationCatalogPropertiesImportRequest request =
        new ConfigurationCatalogPropertiesImportRequest("bindPort=8080\n", Boolean.FALSE);
    assertEquals(Boolean.FALSE, resource.importCatalogPropertiesJson(request).getDryRun());
    verify(adaptor).importProperties("bindPort=8080\n", Boolean.FALSE, null, null);

    when(adaptor.importProperties(null, null, null, null))
        .thenThrow(new IllegalArgumentException("Properties import payload is required"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.importCatalogPropertiesJson(null));
    assertEquals(400, ex.getResponse().getStatus());
    verify(adaptor).importProperties(null, null, null, null);
  }

  @Test
  public void importPropertiesLegacyTextModeForwardsNullTokens() {
    // The legacy text/plain mode no longer accepts ?expectedTokens= (ignored if sent); it must
    // forward null expectations so the apply stays unconditional exactly as before the removal.
    ConfigurationCatalogImportResult expected = new ConfigurationCatalogImportResult();
    expected.setDryRun(false);
    expected.setRows(List.of());
    String text = "bindPort=8080\n";
    when(adaptor.importProperties(text, Boolean.FALSE, null, null)).thenReturn(expected);

    resource.importCatalogProperties("false", null, null, text);

    verify(adaptor).importProperties(text, Boolean.FALSE, null, null);
  }

  @Test
  public void concurrencyTokenDtoAccessorsRoundTrip() {
    // #9905: preview row tokens and expectedTokens maps round-trip through the wire DTOs.
    ConfigurationCatalogImportRow importRow = new ConfigurationCatalogImportRow();
    importRow.setConcurrencyToken("v1.import");
    assertEquals("v1.import", importRow.getConcurrencyToken());

    ConfigurationCatalogBulkResetRow resetRow = new ConfigurationCatalogBulkResetRow();
    resetRow.setConcurrencyToken("v1.reset");
    assertEquals("v1.reset", resetRow.getConcurrencyToken());

    ConfigurationCatalogImportRequest importRequest =
        new ConfigurationCatalogImportRequest();
    importRequest.setExpectedTokens(Map.of("bindPort", "v1.a"));
    assertEquals("v1.a", importRequest.getExpectedTokens().get("bindPort"));

    ConfigurationCatalogBulkResetRequest resetRequest =
        new ConfigurationCatalogBulkResetRequest();
    resetRequest.setExpectedTokens(Map.of("bindPort", "v1.b"));
    assertEquals("v1.b", resetRequest.getExpectedTokens().get("bindPort"));

    // #9905 follow-up: the .properties JSON-body DTO carries tokens keyed by the exact catalog
    // key, including a colon-containing logger key (no separator parsing anywhere).
    ConfigurationCatalogPropertiesImportRequest propertiesRequest =
        new ConfigurationCatalogPropertiesImportRequest("bindPort=8080\n", Boolean.FALSE);
    propertiesRequest.setExpectedTokens(
        Map.of("log4j2.logger.com.example:extra.level", "v1.colon"));
    assertEquals(
        "v1.colon", propertiesRequest.getExpectedTokens().get("log4j2.logger.com.example:extra.level"));
    assertEquals("bindPort=8080\n", propertiesRequest.getPropertiesText());
    assertEquals(Boolean.FALSE, propertiesRequest.getDryRun());
  }

  // Facet filters (#9908): secret / restartRequired / type delegate to the adaptor overloads on
  // both list and export; invalid booleans are 400 before the adaptor runs.

  @Test
  public void listDelegatesFacetFiltersToAdaptor() {
    when(adaptor.listEntries(
            "bind", "Server", "server.properties", null, null, null, null, true, false, "integer"))
        .thenReturn(List.of(entry("bindPort")));
    List<ConfigurationCatalogEntry> out =
        resource.listEntries(
            "bind", "Server", "server.properties", null, null, null, null, null, "true", "false", "integer");
    assertEquals(1, out.size());
    verify(adaptor)
        .listEntries(
            "bind", "Server", "server.properties", null, null, null, null, true, false, "integer");
  }

  @Test
  public void listInvalidFacetBooleanIs400() {
    WebApplicationException secretEx =
        assertThrows(
            WebApplicationException.class,
            () ->
                resource.listEntries(
                    null, null, null, null, null, null, null, null, "maybe", null, null));
    assertEquals(400, secretEx.getResponse().getStatus());
    WebApplicationException restartEx =
        assertThrows(
            WebApplicationException.class,
            () ->
                resource.listEntries(
                    null, null, null, null, null, null, null, null, null, "yes", null));
    assertEquals(400, restartEx.getResponse().getStatus());
  }

  @Test
  public void exportDelegatesFacetFiltersIdenticallyToList() {
    ConfigurationCatalogExport expected =
        new ConfigurationCatalogExport(
            ConfigurationCatalogExport.SCHEMA_VERSION, "2026-01-01T00:00:00Z", List.of(entry("bindPort")));
    when(adaptor.exportEntries(
            null, null, null, null, null, null, null, false, true, "boolean"))
        .thenReturn(expected);
    Response response =
        resource.exportEntries(
            null, null, null, null, null, null, null, null, "false", "true", "boolean", "json");
    assertEquals(200, response.getStatus());
    verify(adaptor)
        .exportEntries(null, null, null, null, null, null, null, false, true, "boolean");
  }

  @Test
  public void exportInvalidFacetBooleanIs400() {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () ->
                resource.exportEntries(
                    null, null, null, null, null, null, null, null, "nope", null, null, "json"));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void facetsNullTypesBecomeEmptyList() {
    ConfigurationCatalogFacets facets = new ConfigurationCatalogFacets();
    facets.setTypes(null);
    when(adaptor.facets()).thenReturn(facets);
    ConfigurationCatalogFacets out = resource.getFacets();
    assertTrue(out.getTypes().isEmpty());
    assertEquals(0, out.getSecretCount());
    assertEquals(0, out.getRestartRequiredCount());
  }
}
