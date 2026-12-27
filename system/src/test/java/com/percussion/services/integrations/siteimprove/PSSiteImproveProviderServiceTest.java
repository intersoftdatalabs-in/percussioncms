/*
 * Copyright 1999-2025 Percussion Software, Inc.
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

package com.percussion.services.integrations.siteimprove;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.integrations.IPSIntegrationProviderService.IntegrationProviderException;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Hermetic unit tests for {@link PSSiteImproveProviderService}. Covers credential validation and
 * input validation without making network calls to SiteImprove.
 */
public class PSSiteImproveProviderServiceTest {

  private static final String TOKEN = "token";
  private static final String SITE_NAME = "sitename";

  private PSSiteImproveProviderService providerService;
  private Map<String, String> credentials;

  @BeforeEach
  public void setUp() {
    providerService = new PSSiteImproveProviderService();
    credentials = new HashMap<>();
    credentials.put(TOKEN, "test-token");
    credentials.put(SITE_NAME, "https://www.example.com/");
  }

  @Test
  public void validateCredentialsTest() throws Exception {
    assertTrue(providerService.validateCredentials(credentials));
    // Defaults are filled in for optional parameters.
    assertEquals("http", credentials.get("siteProtocol"));
    assertEquals("index.html", credentials.get("defaultDocument"));
    assertEquals("pages", credentials.get("canonicalDist"));
  }

  @Test
  public void validateCredentialsPreservesExplicitOptionals() throws Exception {
    credentials.put("siteProtocol", "https");
    credentials.put("defaultDocument", "home.html");
    credentials.put("canonicalDist", "content");

    assertTrue(providerService.validateCredentials(credentials));
    assertEquals("https", credentials.get("siteProtocol"));
    assertEquals("home.html", credentials.get("defaultDocument"));
    assertEquals("content", credentials.get("canonicalDist"));
  }

  @Test
  public void validateInvalidCredentialsTest() throws Exception {
    Map<String, String> missingToken = new HashMap<>(credentials);
    missingToken.remove(TOKEN);
    assertFalse(providerService.validateCredentials(missingToken));

    Map<String, String> blankToken = new HashMap<>(credentials);
    blankToken.put(TOKEN, "   ");
    assertFalse(providerService.validateCredentials(blankToken));

    Map<String, String> missingSite = new HashMap<>(credentials);
    missingSite.remove(SITE_NAME);
    assertFalse(providerService.validateCredentials(missingSite));

    Map<String, String> blankSite = new HashMap<>(credentials);
    blankSite.put(SITE_NAME, " ");
    assertFalse(providerService.validateCredentials(blankSite));

    assertFalse(providerService.validateCredentials(new HashMap<>()));

    assertThrows(
        NullPointerException.class, () -> providerService.validateCredentials(null));
  }

  @Test
  public void retrieveSiteInfoIsNotImplemented() {
    IntegrationProviderException ex =
        assertThrows(
            IntegrationProviderException.class,
            () -> providerService.retrieveSiteInfo("https://www.example.com/", credentials));
    assertTrue(ex.getMessage().contains("not implemented"));
  }

  @Test
  public void retrievePageInfoIsNotImplemented() {
    IntegrationProviderException ex =
        assertThrows(
            IntegrationProviderException.class,
            () ->
                providerService.retrievePageInfo(
                    "https://www.example.com/", "https://www.example.com/products/", credentials));
    assertTrue(ex.getMessage().contains("not implemented"));
  }

  @Test
  public void updateSiteInfoValidatesInputs() {
    assertThrows(
        IntegrationProviderException.class, () -> providerService.updateSiteInfo(null, credentials));
    assertThrows(
        IntegrationProviderException.class, () -> providerService.updateSiteInfo("  ", credentials));
    assertThrows(
        NullPointerException.class, () -> providerService.updateSiteInfo("site", null));

    Map<String, String> missingToken = new HashMap<>(credentials);
    missingToken.remove(TOKEN);
    assertThrows(
        IntegrationProviderException.class,
        () -> providerService.updateSiteInfo("site", missingToken));

    Map<String, String> blankToken = new HashMap<>(credentials);
    blankToken.put(TOKEN, " ");
    assertThrows(
        IntegrationProviderException.class,
        () -> providerService.updateSiteInfo("site", blankToken));
  }

  @Test
  public void updatePageInfoValidatesInputs() {
    assertThrows(
        IntegrationProviderException.class,
        () -> providerService.updatePageInfo("site", null, credentials));
    assertThrows(
        IntegrationProviderException.class,
        () -> providerService.updatePageInfo("site", "  ", credentials));
    assertThrows(
        IntegrationProviderException.class,
        () -> providerService.updatePageInfo(null, "https://www.example.com/products/", credentials));
    assertThrows(
        NullPointerException.class,
        () -> providerService.updatePageInfo("site", "https://www.example.com/products/", null));

    Map<String, String> missingToken = new HashMap<>(credentials);
    missingToken.remove(TOKEN);
    assertThrows(
        IntegrationProviderException.class,
        () ->
            providerService.updatePageInfo(
                "site", "https://www.example.com/products/", missingToken));
  }
}
