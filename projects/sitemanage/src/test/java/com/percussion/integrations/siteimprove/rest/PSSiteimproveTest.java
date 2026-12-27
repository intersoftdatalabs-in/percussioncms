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
package com.percussion.integrations.siteimprove.rest;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.integrations.siteimprove.data.PSSiteImproveCredentials;
import com.percussion.integrations.siteimprove.data.PSSiteImproveSiteConfigurations;
import com.percussion.metadata.data.PSMetadata;
import com.percussion.metadata.service.IPSMetadataService;
import com.percussion.services.publisher.IPSEdition;
import com.percussion.services.publisher.IPSEditionTaskDef;
import com.percussion.services.publisher.IPSPublisherService;
import com.percussion.services.publisher.PSPublisherServiceLocator;
import com.percussion.services.sitemgr.IPSSite;
import com.percussion.services.sitemgr.IPSSiteManager;
import com.percussion.services.sitemgr.PSSiteManagerLocator;
import com.percussion.share.dao.IPSGenericDao;
import com.percussion.utils.guid.IPSGuid;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.util.Collection;
import java.util.List;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.MockedStatic;
import tools.jackson.databind.json.JsonMapper;

/**
 * Adjudication (#9281): restores hermetic coverage for the {@link PSSiteimprove} REST resource
 * (previously a disabled placeholder). The static site-manager locator is mocked for class
 * initialization; all persistence goes through a mocked {@link IPSMetadataService} and no external
 * Siteimprove call is made.
 */
class PSSiteimproveTest {

  private static final String CREDENTIALS_PREFIX = "perc.siteimprove.credentials.";
  private static final String CONFIG_PREFIX = "perc.siteimprove.site.";
  private static final String EXT_NAME =
      "Java/global/percussion/task/perc_PSSiteimproveEditionTask";

  private static MockedStatic<PSSiteManagerLocator> siteLocator;
  private static IPSSiteManager siteManager;

  private IPSMetadataService metadataService;
  private PSSiteimprove service;

  @BeforeAll
  static void initSiteManagerLocator() {
    siteLocator = mockStatic(PSSiteManagerLocator.class);
    siteManager = mock(IPSSiteManager.class);
    siteLocator.when(PSSiteManagerLocator::getSiteManager).thenReturn(siteManager);
  }

  @AfterAll
  static void closeSiteManagerLocator() {
    siteLocator.close();
  }

  @BeforeEach
  void setUp() {
    metadataService = mock(IPSMetadataService.class);
    service = new PSSiteimprove(metadataService);
  }

  @Test
  void retrieveAllSiteImproveTokens_listsCredentialsByPrefix() throws Exception {
    var first = new PSMetadata(CREDENTIALS_PREFIX + "Site1", "{}");
    var second = new PSMetadata(CREDENTIALS_PREFIX + "Site2", "{}");
    when(metadataService.findByPrefix(CREDENTIALS_PREFIX)).thenReturn(List.of(first, second));

    Collection<PSMetadata> result = service.retrieveAllSiteImproveTokens();

    assertEquals(2, result.size());
    verify(metadataService).findByPrefix(CREDENTIALS_PREFIX);
  }

  @Test
  void retrieveAllSiteImproveTokens_loadFailureIsWrappedInWebApplicationException()
      throws Exception {
    when(metadataService.findByPrefix(CREDENTIALS_PREFIX))
        .thenThrow(new IPSGenericDao.LoadException("boom"));

    assertThrows(WebApplicationException.class, () -> service.retrieveAllSiteImproveTokens());
  }

  @Test
  void retrieveSiteImproveTokens_usesSiteScopedKey() throws Exception {
    var stored = new PSMetadata(CREDENTIALS_PREFIX + "Site1", "{}");
    when(metadataService.find(CREDENTIALS_PREFIX + "Site1")).thenReturn(stored);

    assertEquals(stored, service.retrieveSiteImproveTokens("Site1"));
  }

  @Test
  void retrieveSiteImproveConfiguration_usesConfigScopedKey() throws Exception {
    var stored = new PSMetadata(CONFIG_PREFIX + "Site1", "{}");
    when(metadataService.find(CONFIG_PREFIX + "Site1")).thenReturn(stored);

    assertEquals(stored, service.retrieveSiteImproveConfiguration("Site1"));
  }

  @Test
  void retrieveAllSiteImproveConfiguration_listsConfigsByPrefix() throws Exception {
    var stored = new PSMetadata(CONFIG_PREFIX + "Site1", "{}");
    when(metadataService.findByPrefix(CONFIG_PREFIX)).thenReturn(List.of(stored));

    Collection<PSMetadata> result = service.retrieveAllSiteImproveConfiguration();

    assertEquals(1, result.size());
    assertTrue(result.contains(stored));
  }

  @Test
  void storeSiteImproveConfiguration_validSettings_persistsJsonAndReturnsNoContent()
      throws Exception {
    var settings =
        new PSSiteImproveSiteConfigurations("Site1", true, false, true, false, true);

    Response response = service.storeSiteImproveConfiguration(settings);

    assertEquals(204, response.getStatus());
    var captor = ArgumentCaptor.forClass(PSMetadata.class);
    verify(metadataService).save(captor.capture());
    assertEquals(CONFIG_PREFIX + "Site1", captor.getValue().getKey());
    var json = JsonMapper.builder().build().readTree(captor.getValue().getData());
    assertTrue(json.get("doProduction").asBoolean());
    assertEquals(false, json.get("doStaging").asBoolean());
    assertTrue(json.get("doAssetsScanExclude").asBoolean());
    assertEquals(false, json.get("doPreview").asBoolean());
    assertTrue(json.get("isSiteImproveEnabled").asBoolean());
  }

  @Test
  void storeSiteImproveConfiguration_emptySiteName_returnsServerErrorWithoutSaving()
      throws Exception {
    var settings = new PSSiteImproveSiteConfigurations("", true, true, true, true, true);

    Response response = service.storeSiteImproveConfiguration(settings);

    assertEquals(500, response.getStatus());
    assertEquals("Failed to save Siteimprove configuration settings", response.getEntity());
    verify(metadataService, never()).save(any(PSMetadata.class));
  }

  @Test
  void storeSiteImproveConfiguration_missingFlag_returnsServerErrorWithoutSaving()
      throws Exception {
    var settings = new PSSiteImproveSiteConfigurations("Site1", true, true, true, true, true);
    settings.setDoPreview(null);

    Response response = service.storeSiteImproveConfiguration(settings);

    assertEquals(500, response.getStatus());
    verify(metadataService, never()).save(any(PSMetadata.class));
  }

  @Test
  void deleteSiteImproveConfiguration_removesMetadataAndMatchingEditionTask() throws Exception {
    IPSSite site = mock(IPSSite.class);
    IPSGuid siteGuid = mock(IPSGuid.class);
    when(site.getGUID()).thenReturn(siteGuid);
    when(siteManager.findSite("Site1")).thenReturn(site);
    IPSEdition edition = mock(IPSEdition.class);
    when(edition.getGUID()).thenReturn(siteGuid);
    IPSEditionTaskDef task = mock(IPSEditionTaskDef.class);
    when(task.getExtensionName()).thenReturn(EXT_NAME);
    IPSPublisherService publisherService = mock(IPSPublisherService.class);
    when(publisherService.findAllEditionsBySite(siteGuid)).thenReturn(List.of(edition));
    when(publisherService.loadEditionTasks(siteGuid)).thenReturn(List.of(task));

    try (MockedStatic<PSPublisherServiceLocator> publisherLocator =
        mockStatic(PSPublisherServiceLocator.class)) {
      publisherLocator
          .when(PSPublisherServiceLocator::getPublisherService)
          .thenReturn(publisherService);
      service.deleteSiteImproveConfiguration("Site1");
    }

    verify(metadataService).delete(CONFIG_PREFIX + "Site1");
    verify(metadataService).delete(CREDENTIALS_PREFIX + "Site1");
    verify(publisherService).deleteEditionTask(task);
  }

  @Test
  void deleteSiteImproveConfiguration_metadataFailureIsWrappedInWebApplicationException()
      throws Exception {
    doThrow(new IPSGenericDao.DeleteException("boom"))
        .when(metadataService)
        .delete(anyString());

    assertThrows(
        WebApplicationException.class, () -> service.deleteSiteImproveConfiguration("Site1"));
  }

  @Test
  void storeSiteImproveToken_invalidCredentials_returnsUnauthorizedWithoutSaving()
      throws Exception {
    var credentials = new PSSiteImproveCredentials();
    credentials.setSiteName("Site1");

    Response response = service.storeSiteImproveToken(credentials);

    assertEquals(401, response.getStatus());
    assertEquals(
        "Failed to validate credentials against siteImprove", response.getEntity());
    verify(metadataService, never()).save(any(PSMetadata.class));
  }

  @Test
  void storeSiteImproveToken_nullPayload_returnsServerErrorWithoutSaving() throws Exception {
    Response response = service.storeSiteImproveToken(null);

    assertEquals(500, response.getStatus());
    assertEquals("Failed to store Siteimprove credentials", response.getEntity());
    verify(metadataService, never()).save(any(PSMetadata.class));
  }
}
