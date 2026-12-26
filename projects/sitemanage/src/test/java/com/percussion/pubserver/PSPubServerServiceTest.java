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
package com.percussion.pubserver;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.percussion.pubserver.IPSPubServerService.PSPubServerServiceException;
import com.percussion.pubserver.data.PSPublishServerInfo;
import com.percussion.pubserver.impl.PSPubServerService;
import com.percussion.rx.publisher.IPSRxPublisherService;
import com.percussion.security.PSEncryptor;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.contentchange.IPSContentChangeService;
import com.percussion.services.guidmgr.IPSGuidManager;
import com.percussion.services.publisher.IPSPublisherService;
import com.percussion.services.pubserver.IPSDatabasePubServerFilesService;
import com.percussion.services.pubserver.IPSPubServerDao;
import com.percussion.services.pubserver.data.PSPubServer;
import com.percussion.services.sitemgr.IPSSite;
import com.percussion.services.sitemgr.IPSSiteManager;
import com.percussion.sitemanage.dao.IPSSitePublishDao;
import com.percussion.sitemanage.service.IPSSiteDataService;
import com.percussion.sitemanage.service.IPSSitePublishStatusService;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.utils.io.PathUtils;
import com.percussion.utils.service.IPSUtilityService;
import java.nio.file.Path;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.MockedStatic;

/**
 * Adjudication (#9202): this file was a class-disabled migration placeholder with no assertions.
 * The SUT ({@link PSPubServerService}) is live in this module and already has deep partial-update
 * suites under {@code pubserver/impl}; this restoration covers the entry-point guards and
 * invalid-site/server lookup failures of {@code getPubServer} / {@code getPubServerList} /
 * {@code createPubServer} / {@code updatePubServer}, which no sibling suite pins. Construction
 * follows the sibling pattern: {@link PathUtils} and {@link PSEncryptor} statics mocked so the
 * secure-key listener registration touches no installation directory.
 */
class PSPubServerServiceTest {

  @TempDir Path tempDir;

  private IPSPubServerDao pubServerDao;
  private IPSSiteManager siteMgr;
  private IPSGuidManager guidMgr;
  private IPSGuid siteGuid;
  private IPSGuid serverGuid;

  @BeforeEach
  void setUp() {
    pubServerDao = mock(IPSPubServerDao.class);
    siteMgr = mock(IPSSiteManager.class);
    guidMgr = mock(IPSGuidManager.class);
    siteGuid = mock(IPSGuid.class);
    serverGuid = mock(IPSGuid.class);
    when(guidMgr.makeGuid("101", PSTypeEnum.SITE)).thenReturn(siteGuid);
    when(guidMgr.makeGuid("999", PSTypeEnum.SITE)).thenReturn(siteGuid);
    when(guidMgr.makeGuid("9", PSTypeEnum.PUBLISHING_SERVER)).thenReturn(serverGuid);
  }

  @Test
  void getPubServerRejectsBlankSiteIdBeforeAnyLookup() throws Exception {
    PSPubServerService service = newService();

    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> service.getPubServer(" ", "9"));

    assertEquals("Site id cannot be blank.", ex.getMessage());
    verifyNoInteractions(siteMgr, pubServerDao);
  }

  @Test
  void getPubServerRejectsBlankServerIdBeforeAnyLookup() throws Exception {
    PSPubServerService service = newService();

    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> service.getPubServer("101", ""));

    assertEquals("Server id cannot be blank.", ex.getMessage());
    verifyNoInteractions(siteMgr, pubServerDao);
  }

  @Test
  void getPubServerListRejectsBlankSiteId() throws Exception {
    PSPubServerService service = newService();

    IllegalArgumentException nullEx =
        assertThrows(IllegalArgumentException.class, () -> service.getPubServerList(null));
    IllegalArgumentException blankEx =
        assertThrows(IllegalArgumentException.class, () -> service.getPubServerList("  "));

    assertEquals("Site id cannot be blank.", nullEx.getMessage());
    assertEquals("Site id cannot be blank.", blankEx.getMessage());
    verifyNoInteractions(siteMgr, pubServerDao);
  }

  @Test
  void createPubServerRejectsBlankSiteIdBeforeDecodingBody() throws Exception {
    PSPubServerService service = newService();

    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class, () -> service.createPubServer("", "prod", null));

    assertEquals("Site id cannot be blank.", ex.getMessage());
  }

  @Test
  void updatePubServerRejectsBlankIdsBeforeLocking() throws Exception {
    PSPubServerService service = newService();
    PSPublishServerInfo body = new PSPublishServerInfo();

    IllegalArgumentException siteEx =
        assertThrows(
            IllegalArgumentException.class, () -> service.updatePubServer(null, "9", body));
    IllegalArgumentException serverEx =
        assertThrows(
            IllegalArgumentException.class, () -> service.updatePubServer("101", " ", body));

    assertEquals("Site id cannot be blank.", siteEx.getMessage());
    assertEquals("Server id cannot be blank.", serverEx.getMessage());
    verifyNoInteractions(siteMgr, pubServerDao);
  }

  @Test
  void getPubServerReportsUnknownSite() throws Exception {
    when(siteMgr.findSite(siteGuid)).thenReturn(null);
    PSPubServerService service = newService();

    PSPubServerServiceException ex =
        assertThrows(PSPubServerServiceException.class, () -> service.getPubServer("999", "9"));

    assertTrue(ex.getMessage().contains("Invalid site 999"), ex.getMessage());
  }

  @Test
  void getPubServerReportsUnknownServer() throws Exception {
    IPSSite site = mock(IPSSite.class);
    when(site.getGUID()).thenReturn(siteGuid);
    when(siteMgr.findSite(siteGuid)).thenReturn(site);
    when(pubServerDao.findPubServer(serverGuid)).thenReturn(Optional.empty());
    PSPubServerService service = newService();

    PSPubServerServiceException ex =
        assertThrows(PSPubServerServiceException.class, () -> service.getPubServer("101", "9"));

    assertTrue(ex.getMessage().contains("Invalid server 9"), ex.getMessage());
  }

  @Test
  void getPubServerReportsServerThatBelongsToAnotherSite() throws Exception {
    IPSSite site = mock(IPSSite.class);
    when(site.getGUID()).thenReturn(siteGuid);
    when(site.getName()).thenReturn("Corporate_Investments");
    when(siteMgr.findSite(siteGuid)).thenReturn(site);

    PSPubServer foreign = new PSPubServer();
    foreign.setServerId(9L);
    foreign.setName("stage");
    when(pubServerDao.findPubServer(serverGuid)).thenReturn(Optional.of(foreign));
    when(pubServerDao.findPubServersBySite(siteGuid)).thenReturn(List.of());
    PSPubServerService service = newService();

    PSPubServerServiceException ex =
        assertThrows(PSPubServerServiceException.class, () -> service.getPubServer("101", "9"));

    assertTrue(
        ex.getMessage().contains("Invalid server stage for site Corporate_Investments"),
        ex.getMessage());
  }

  private PSPubServerService newService() throws Exception {
    try (MockedStatic<PathUtils> paths = mockStatic(PathUtils.class);
        MockedStatic<PSEncryptor> encryptor = mockStatic(PSEncryptor.class)) {
      paths.when(() -> PathUtils.getRxDir(null)).thenReturn(tempDir.toFile());
      encryptor.when(() -> PSEncryptor.getInstance(eq("AES"), anyString())).thenReturn(mock(PSEncryptor.class));
      return new PSPubServerService(
          pubServerDao,
          siteMgr,
          mock(IPSDatabasePubServerFilesService.class),
          mock(IPSSiteDataService.class),
          mock(IPSSitePublishStatusService.class),
          guidMgr,
          mock(IPSRxPublisherService.class),
          mock(IPSSitePublishDao.class),
          mock(IPSPublisherService.class),
          mock(IPSContentChangeService.class),
          mock(IPSUtilityService.class));
    }
  }
}
