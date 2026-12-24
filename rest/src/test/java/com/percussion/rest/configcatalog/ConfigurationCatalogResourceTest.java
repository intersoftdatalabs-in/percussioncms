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
import jakarta.ws.rs.core.Response;
import java.util.List;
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
    when(adaptor.listEntries("bind", "Server", "server.properties"))
        .thenReturn(List.of(entry("bindPort")));
    List<ConfigurationCatalogEntry> out =
        resource.listEntries("bind", "Server", "server.properties");
    assertEquals(1, out.size());
    assertEquals("bindPort", out.get(0).getKey());
    verify(adaptor).listEntries("bind", "Server", "server.properties");
  }

  @Test
  public void listNullFromAdaptorBecomesEmpty() {
    when(adaptor.listEntries(null, null, null)).thenReturn(null);
    assertTrue(resource.listEntries(null, null, null).isEmpty());
  }

  @Test
  public void listForbiddenPassesThrough() {
    when(adaptor.listEntries(null, null, null))
        .thenThrow(new WebApplicationException("Admin or Designer required", 403));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.listEntries(null, null, null));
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
    when(adaptor.listEntries(null, null, null)).thenThrow(new IllegalStateException("boom"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.listEntries(null, null, null));
    assertEquals(500, ex.getResponse().getStatus());
    assertNull(ex.getResponse().getEntity());
  }

  @Test
  public void withoutAdaptorIs503() {
    ConfigurationCatalogResource unconfigured = new ConfigurationCatalogResource();
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> unconfigured.listEntries(null, null, null));
    assertEquals(503, ex.getResponse().getStatus());
    assertEquals(503, Response.Status.SERVICE_UNAVAILABLE.getStatusCode());
  }
}
