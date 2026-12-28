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
package com.percussion.sitemanage.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.itemmanagement.service.IPSWorkflowHelper;
import com.percussion.licensemanagement.service.IPSLicenseService;
import com.percussion.monitor.process.PSPublishingProcessMonitor;
import com.percussion.pagemanagement.service.IPSPageService;
import com.percussion.pubserver.IPSPubServerService;
import com.percussion.pubserver.data.PSPublishServerInfo;
import com.percussion.rx.publisher.IPSPublisherJobStatus;
import com.percussion.rx.publisher.IPSPublisherJobStatus.State;
import com.percussion.rx.publisher.IPSPublishingJobStatusCallback;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.contentchange.IPSContentChangeService;
import com.percussion.services.error.PSNotFoundException;
import com.percussion.services.guidmgr.PSGuidUtils;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.legacy.IPSCmsObjectMgr;
import com.percussion.services.publisher.IPSEdition;
import com.percussion.services.pubserver.PSPubServicePubJobStatusHandler;
import com.percussion.services.pubserver.data.PSPubServer;
import com.percussion.services.sitemgr.IPSSite;
import com.percussion.share.data.PSDataItemSummary;
import com.percussion.share.service.IPSDataItemSummaryService;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.sitemanage.dao.IPSiteDao;
import com.percussion.sitemanage.dao.IPSSitePublishDao;
import com.percussion.sitemanage.data.PSPublishingAction;
import com.percussion.sitemanage.data.PSSitePublishResponse;
import com.percussion.sitemanage.data.PSSiteSummary;
import com.percussion.sitemanage.service.IPSSitePublishService.PubType;
import com.percussion.sitemanage.service.impl.PSSitePublishService;
import com.percussion.sitemanage.service.impl.PSSitePublishServiceHelper;
import com.percussion.ui.service.IPSListViewHelper;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.webservices.content.IPSContentWs;
import com.percussion.webservices.publishing.IPSPublishingWs;
import com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.MockedConstruction;
import org.mockito.MockedStatic;

/**
 * Hermetic tests for {@link PSSitePublishService}. Replaces the legacy Cactus/live-CMS tests: all
 * collaborators are Mockito mocks, and the full publish path stubs the publisher webservice,
 * edition lookup and publishing job status instead of running a real publish.
 */
class PSSitePublishServiceTest {

  private static final String SITE_NAME = "TestSite";
  private static final String SERVER_NAME = "srv";

  private IPSPublishingWs pubWs;
  private IPSIdMapper idMapper;
  private IPSContentWs contentWs;
  private IPSWidgetAssetRelationshipService widgetAssetRelationshipService;
  private IPSItemWorkflowService itemWorkflowService;
  private IPSDataItemSummaryService itemSummaryService;
  private IPSiteDao siteDao;
  private IPSPubServerService pubServerService;
  private IPSLicenseService licenseService;
  private com.percussion.itemmanagement.service.IPSItemService itemService;
  private IPSCmsObjectMgr cmsObjectMgr;
  private IPSContentChangeService contentChangeService;
  private IPSListViewHelper listViewHelper;
  private IPSWorkflowHelper workflowHelper;
  private IPSPageService pageService;
  private IPSSitePublishDao sitePublishDao;
  private PSSitePublishServiceHelper sitePublishServiceHelper;
  private PSSitePublishService service;

  @BeforeEach
  void setUp() {
    pubWs = mock(IPSPublishingWs.class);
    idMapper = mock(IPSIdMapper.class);
    contentWs = mock(IPSContentWs.class);
    widgetAssetRelationshipService = mock(IPSWidgetAssetRelationshipService.class);
    itemWorkflowService = mock(IPSItemWorkflowService.class);
    itemSummaryService = mock(IPSDataItemSummaryService.class);
    siteDao = mock(IPSiteDao.class);
    pubServerService = mock(IPSPubServerService.class);
    licenseService = mock(IPSLicenseService.class);
    itemService = mock(com.percussion.itemmanagement.service.IPSItemService.class);
    cmsObjectMgr = mock(IPSCmsObjectMgr.class);
    contentChangeService = mock(IPSContentChangeService.class);
    listViewHelper = mock(IPSListViewHelper.class);
    workflowHelper = mock(IPSWorkflowHelper.class);
    pageService = mock(IPSPageService.class);
    sitePublishDao = mock(IPSSitePublishDao.class);
    sitePublishServiceHelper = mock(PSSitePublishServiceHelper.class);
    service =
        new PSSitePublishService(
            pubWs,
            idMapper,
            contentWs,
            widgetAssetRelationshipService,
            itemWorkflowService,
            itemSummaryService,
            siteDao,
            pubServerService,
            licenseService,
            itemService,
            cmsObjectMgr,
            contentChangeService,
            listViewHelper,
            workflowHelper,
            pageService,
            sitePublishDao,
            sitePublishServiceHelper);
  }

  /** Restored from the previously disabled publish test. */
  @Test
  void testPublish_incrementalInvalidUntilFullPublish() throws Exception {
    var site = site(10L);
    when(pubWs.findSite(SITE_NAME)).thenReturn(site);
    var serverInfo = serverInfo(SERVER_NAME, 77L, true, true);
    when(pubServerService.getPubServerList("10")).thenReturn(List.of(serverInfo));

    PSSitePublishResponse response =
        service.publish(SITE_NAME, PubType.INCREMENTAL, null, false, SERVER_NAME);

    assertEquals(State.INVALID.toString(), response.getStatus());
    assertEquals("0", response.getDelivered());
    assertEquals("0", response.getFailures());
    assertEquals(SITE_NAME, response.getSiteName().orElseThrow());
    assertEquals(State.INVALID.getDisplayName(), response.getWarningMessage().orElseThrow());
    verify(pubWs, never()).startPublishingJob(any(), any());
  }

  /** Restored from the previously disabled publish test. */
  @Test
  @SuppressWarnings("try")
  void testPublish_fullPublishCompletesWithoutBlocking() throws Exception {
    var site = site(10L);
    when(pubWs.findSite(SITE_NAME)).thenReturn(site);
    var serverInfo = serverInfo(SERVER_NAME, 77L, true, false);
    when(pubServerService.getPubServerList("10")).thenReturn(List.of(serverInfo));
    when(pubServerService.checkPubServerConfig(serverInfo, site)).thenReturn(true);

    var edition = mock(IPSEdition.class);
    var editionGuid = mock(IPSGuid.class);
    when(edition.getGUID()).thenReturn(editionGuid);
    when(sitePublishDao.findEdition(editionGuid, PubType.FULL)).thenReturn(edition);

    var jobStatus = mock(IPSPublisherJobStatus.class);
    when(jobStatus.getState()).thenReturn(State.COMPLETED);
    when(jobStatus.countItemsDelivered()).thenReturn(3);
    when(jobStatus.countFailedItems()).thenReturn(0);
    when(pubWs.startPublishingJob(eq(editionGuid), any())).thenReturn(42L);
    when(pubWs.getPublishingJobStatus(42L)).thenReturn(jobStatus);
    var callback = mock(IPSPublishingJobStatusCallback.class);

    try (MockedStatic<PSGuidUtils> guids = mockStatic(PSGuidUtils.class);
        MockedStatic<PSPublishingProcessMonitor> monitor =
            mockStatic(PSPublishingProcessMonitor.class);
        MockedConstruction<PSPubServicePubJobStatusHandler> ignored =
            mockConstruction(PSPubServicePubJobStatusHandler.class)) {
      guids
          .when(() -> PSGuidUtils.makeGuid(77L, PSTypeEnum.PUBLISHING_SERVER))
          .thenReturn(editionGuid);
      monitor
          .when(PSPublishingProcessMonitor::getPublishingJobStatusCallback)
          .thenReturn(callback);

      PSSitePublishResponse response =
          service.publish(SITE_NAME, null, null, false, SERVER_NAME);

      assertEquals(State.COMPLETED.getDisplayName(), response.getStatus());
      assertEquals("3", response.getDelivered());
      assertEquals("0", response.getFailures());
      assertEquals(42L, response.getJobid());
      assertEquals(SITE_NAME, response.getSiteName().orElseThrow());
      monitor.verify(() -> PSPublishingProcessMonitor.startPublishingJob(42L));
    }
    verify(pubWs).startPublishingJob(eq(editionGuid), any());
  }

  @Test
  void testPublish_connectionFailureReturnsBadConfig() throws Exception {
    var site = site(10L);
    when(pubWs.findSite(SITE_NAME)).thenReturn(site);
    var serverInfo = serverInfo(SERVER_NAME, 77L, true, false);
    when(pubServerService.getPubServerList("10")).thenReturn(List.of(serverInfo));
    when(pubServerService.checkPubServerConfig(serverInfo, site)).thenReturn(false);

    PSSitePublishResponse response =
        service.publish(SITE_NAME, PubType.FULL, null, false, SERVER_NAME);

    assertEquals(State.BADCONFIG.toString(), response.getStatus());
    verify(pubWs, never()).startPublishingJob(any(), any());
  }

  /** Restored from the previously disabled getPublishingActions tests. */
  @Test
  void testGetPublishingActions_pageAllActionsEnabledWithStaging() throws Exception {
    var itemId = "page-1";
    var summary = mock(PSDataItemSummary.class);
    when(summary.isPage()).thenReturn(true);
    when(summary.isResource()).thenReturn(false);
    when(summary.getId()).thenReturn(itemId);
    when(itemSummaryService.find(itemId)).thenReturn(summary);

    var itemGuid = mock(IPSGuid.class);
    when(idMapper.getGuid(itemId)).thenReturn(itemGuid);
    var site = site(10L);
    when(pubWs.getItemSites(itemGuid)).thenReturn(List.of(site));
    when(pubServerService.getStagingPubServer(site.getGUID()))
        .thenReturn(mock(PSPubServer.class));

    when(itemWorkflowService.isTriggerAvailable(
            itemId, IPSItemWorkflowService.TRANSITION_TRIGGER_PUBLISH))
        .thenReturn(true);
    when(itemWorkflowService.isTriggerAvailable(
            itemId, IPSItemWorkflowService.TRANSITION_TRIGGER_REMOVE))
        .thenReturn(true);
    when(itemWorkflowService.isStagingOptionAvailable(itemId)).thenReturn(true);
    when(itemWorkflowService.isRemoveFromStagingOptionAvailable(itemId)).thenReturn(false);

    List<PSPublishingAction> actions = service.getPublishingActions(itemId);

    assertEquals(5, actions.size());
    assertEquals(
        Boolean.TRUE, enabled(actions, PSPublishingAction.PUBLISHING_ACTION_PUBLISH));
    assertEquals(
        Boolean.TRUE, enabled(actions, PSPublishingAction.PUBLISHING_ACTION_SCHEDULE));
    assertEquals(
        Boolean.TRUE, enabled(actions, PSPublishingAction.PUBLISHING_ACTION_TAKEDOWN));
    assertEquals(Boolean.TRUE, enabled(actions, PSPublishingAction.PUBLISHING_ACTION_STAGE));
    assertEquals(
        Boolean.FALSE,
        enabled(actions, PSPublishingAction.PUBLISHING_ACTION_REMOVE_FROM_STAGING));
  }

  /** Restored from the previously disabled getPublishingActions tests. */
  @Test
  void testGetPublishingActions_pageWithoutRightsOrStagingHasDisabledActions()
      throws Exception {
    var itemId = "page-2";
    var summary = mock(PSDataItemSummary.class);
    when(summary.isPage()).thenReturn(true);
    when(summary.isResource()).thenReturn(false);
    when(summary.getId()).thenReturn(itemId);
    when(itemSummaryService.find(itemId)).thenReturn(summary);

    var itemGuid = mock(IPSGuid.class);
    when(idMapper.getGuid(itemId)).thenReturn(itemGuid);
    var site = site(11L);
    when(pubWs.getItemSites(itemGuid)).thenReturn(List.of(site));
    when(pubServerService.getStagingPubServer(site.getGUID())).thenReturn(null);

    when(itemWorkflowService.isTriggerAvailable(anyString(), anyString())).thenReturn(false);
    when(itemWorkflowService.isQuickEditTriggerAvailableForPendingOrLivePage(
            anyString(), anyString(), anyString()))
        .thenReturn(false);

    List<PSPublishingAction> actions = service.getPublishingActions(itemId);

    assertEquals(3, actions.size());
    for (var action : actions) {
      assertFalse(action.isEnabled(), "Action should be disabled: " + action.getName());
    }
  }

  @Test
  void testGetPublishingActions_resourceChecksAllSiteStagingServers() throws Exception {
    var itemId = "asset-1";
    var summary = mock(PSDataItemSummary.class);
    when(summary.isPage()).thenReturn(false);
    when(summary.isResource()).thenReturn(true);
    when(summary.getId()).thenReturn(itemId);
    when(itemSummaryService.find(itemId)).thenReturn(summary);

    var siteSummary = mock(PSSiteSummary.class);
    when(siteSummary.getSiteId()).thenReturn(Optional.of(12L));
    when(siteDao.findAllSummaries()).thenReturn(List.of(siteSummary));
    when(pubServerService.getStagingPubServer(any(PSGuid.class)))
        .thenReturn(mock(PSPubServer.class));
    when(itemWorkflowService.isTriggerAvailable(anyString(), anyString())).thenReturn(false);
    when(itemWorkflowService.isQuickEditTriggerAvailableForPendingOrLivePage(
            anyString(), anyString(), anyString()))
        .thenReturn(false);

    List<PSPublishingAction> actions = service.getPublishingActions(itemId);

    assertEquals(5, actions.size());
    assertTrue(actions.stream().anyMatch(a -> a.getName().equals(PSPublishingAction.PUBLISHING_ACTION_STAGE)));
  }

  @Test
  void testGetPublishingActions_nonPageItemReturnsEmpty() throws Exception {
    var itemId = "folder-1";
    var summary = mock(PSDataItemSummary.class);
    when(summary.isPage()).thenReturn(false);
    when(summary.isResource()).thenReturn(false);
    when(summary.getId()).thenReturn(itemId);
    when(itemSummaryService.find(itemId)).thenReturn(summary);

    assertTrue(service.getPublishingActions(itemId).isEmpty());
  }

  @Test
  void testGetPublishingActions_missingItemThrows() throws Exception {
    when(itemSummaryService.find("missing")).thenReturn(null);
    assertThrows(PSNotFoundException.class, () -> service.getPublishingActions("missing"));
  }

  private static Boolean enabled(List<PSPublishingAction> actions, String name) {
    return actions.stream()
        .filter(a -> a.getName().equals(name))
        .map(PSPublishingAction::isEnabled)
        .findFirst()
        .orElseThrow(() -> new AssertionError("Missing action: " + name));
  }

  private static IPSSite site(long siteId) {
    var site = mock(IPSSite.class);
    var guid = mock(IPSGuid.class);
    when(site.getSiteId()).thenReturn(siteId);
    when(site.getName()).thenReturn(SITE_NAME);
    when(site.getGUID()).thenReturn(guid);
    return site;
  }

  private static PSPublishServerInfo serverInfo(
      String name, long serverId, boolean canIncremental, boolean fullRequired) {
    var info = new PSPublishServerInfo();
    info.setServerId(serverId);
    info.setServerName(name);
    info.setCanIncrementalPublish(canIncremental);
    info.setIsFullPublishRequired(fullRequired);
    return info;
  }
}
