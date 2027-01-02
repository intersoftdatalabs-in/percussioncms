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
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import jakarta.ws.rs.WebApplicationException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * HTTP mapping for the explicit clear-secret endpoint (#9797): success delegates to the adaptor,
 * unknown keys are 404, non-secret/required-secret rejections are 400, and Admin 403 pass
 * through unchanged.
 */
@Tag("UnitTest")
public class ConfigurationCatalogClearSecretResourceTest {

  private IConfigurationCatalogAdaptor adaptor;
  private ConfigurationCatalogResource resource;

  @BeforeEach
  public void setUp() {
    adaptor = mock(IConfigurationCatalogAdaptor.class);
    resource = new ConfigurationCatalogResource(adaptor);
  }

  private static ConfigurationCatalogEntry clearedSecretEntry() {
    ConfigurationCatalogEntry e = new ConfigurationCatalogEntry();
    e.setKey("auth.mail.password");
    e.setSecret(true);
    e.setSecretConfigured(false);
    e.setLastModifiedAt("2026-01-01T10:00:00Z");
    e.setLastModifiedBy("adminUser");
    return e;
  }

  @Test
  public void clearSecretDelegatesAndReturnsEntry() {
    when(adaptor.clearSecret("auth.mail.password", null)).thenReturn(clearedSecretEntry());

    ConfigurationCatalogEntry out = resource.clearSecretEntry("auth.mail.password", null);

    assertEquals("auth.mail.password", out.getKey());
    assertFalse(out.getSecretConfigured());
    assertEquals("2026-01-01T10:00:00Z", out.getLastModifiedAt());
    verify(adaptor).clearSecret("auth.mail.password", null);
  }

  @Test
  public void clearSecretUnknownKeyIs404() {
    when(adaptor.clearSecret("no.such.key", null)).thenReturn(null);

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.clearSecretEntry("no.such.key", null));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void clearSecretNonSecretOrRequiredIs400() {
    when(adaptor.clearSecret("auth.mail.host", null))
        .thenThrow(new IllegalArgumentException("not a secret entry"));
    when(adaptor.clearSecret("custom.requiredSecretPin", null))
        .thenThrow(new IllegalArgumentException("required secret cannot be cleared"));

    WebApplicationException nonSecret =
        assertThrows(
            WebApplicationException.class,
            () -> resource.clearSecretEntry("auth.mail.host", null));
    assertEquals(400, nonSecret.getResponse().getStatus());

    WebApplicationException required =
        assertThrows(
            WebApplicationException.class,
            () -> resource.clearSecretEntry("custom.requiredSecretPin", null));
    assertEquals(400, required.getResponse().getStatus());
  }

  @Test
  public void clearSecretForbiddenPassesThrough() {
    when(adaptor.clearSecret("auth.mail.password", null))
        .thenThrow(new WebApplicationException("Admin role required", 403));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.clearSecretEntry("auth.mail.password", null));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void clearSecretReadOnlyPassesThrough405() {
    when(adaptor.clearSecret("perc-datasources.db.password", null))
        .thenThrow(new WebApplicationException("read-only", 405));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.clearSecretEntry("perc-datasources.db.password", null));
    assertEquals(405, ex.getResponse().getStatus());
  }

  @Test
  public void clearSecretForwardsExpectedCurrentValueAndPassesThrough409() {
    // #9905: the expectedCurrentValue query parameter rides through verbatim to the 3-arg
    // adaptor overload; a stale expectation surfaces as 409 untouched.
    when(adaptor.clearSecret("auth.mail.password", "v1.read-token"))
        .thenReturn(clearedSecretEntry());
    ConfigurationCatalogEntry out =
        resource.clearSecretEntry("auth.mail.password", "v1.read-token");
    assertEquals("auth.mail.password", out.getKey());
    verify(adaptor).clearSecret("auth.mail.password", "v1.read-token");

    when(adaptor.clearSecret("auth.mail.password", "v1.stale-token"))
        .thenThrow(
            new WebApplicationException(
                "Configuration value for 'auth.mail.password' changed since it was read"
                    + " (current: ********). Reload the latest value before clearing.",
                409));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.clearSecretEntry("auth.mail.password", "v1.stale-token"));
    assertEquals(409, ex.getResponse().getStatus());
  }
}
