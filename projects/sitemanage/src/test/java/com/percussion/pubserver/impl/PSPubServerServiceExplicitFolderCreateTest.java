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
package com.percussion.pubserver.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.spy;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.pubserver.data.PSPublishServerInfo;
import com.percussion.pubserver.data.PSPublishServerProperty;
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
import java.io.File;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.MockedStatic;

/**
 * Creating a filesystem publish server from the Publishing shell with an explicit folder and no
 * {@code ownServer} property (issue #8200). The typed folder must be stored instead of throwing an
 * NPE from {@code normalizePath(null)}.
 */
class PSPubServerServiceExplicitFolderCreateTest {

  private static final String SITE_ID = "101";
  private static final String SITE_NAME = "Corporate_Investments";
  private static final String SERVER_NAME = "Local";

  private static final String WINDOWS_EXPLICIT_FOLDER =
      // mkd-code-review[paths.hardcoded_sep]: Windows folder typed on the Publishing shell
      // form (issue #8200; same adjudication as #5927/#5898) — input string, not an OS path join.
      "C:\\INTERSOFT\\publish-root\\Corporate_Investments";

  // mkd-code-review[paths.hardcoded_sep]: legacy ownServer property value, Windows form
  // (issue #8200; same adjudication as #5927/#5898) — input string, not an OS path join.
  private static final String WINDOWS_LEGACY_FOLDER = "C:\\legacy\\out";

  @Test
  void createWithExplicitFolderAndNullOwnServerStoresTypedFolder() throws Exception {
    Fixture fixture = new Fixture();

    PSPublishServerInfo body = shellBody();
    body.setProperties(
        List.of(
            property(IPSPubServerDao.PUBLISH_DRIVER_PROPERTY, "Local"),
            property("HTML", "true"),
            property("XML", "false"),
            property("defaultServerFlag", "false"),
            property("ownServerFlag", "false"),
            property(IPSPubServerDao.PUBLISH_FOLDER_PROPERTY, WINDOWS_EXPLICIT_FOLDER)));

    PSPublishServerInfo result = fixture.service.createPubServer(SITE_ID, SERVER_NAME, body);

    PSPubServer saved = fixture.savedServer();
    assertEquals(
        "C:/INTERSOFT/publish-root/Corporate_Investments",
        saved.getPropertyValue(IPSPubServerDao.PUBLISH_FOLDER_PROPERTY).orElse(""));
    assertEquals(
        "true",
        saved.getPropertyValue(IPSPubServerDao.PUBLISH_OWN_SERVER_PROPERTY).orElse(""));
    assertEquals(SERVER_NAME, result.getServerName());
    assertEquals("File", result.getType());
    assertEquals(
        "C:/INTERSOFT/publish-root/Corporate_Investments",
        result.findProperty(IPSPubServerDao.PUBLISH_FOLDER_PROPERTY));
  }

  @Test
  void createWithLegacyOwnServerPropertyStillUsesThatFolder() throws Exception {
    Fixture fixture = new Fixture();

    PSPublishServerInfo body = shellBody();
    body.setProperties(
        List.of(
            property(IPSPubServerDao.PUBLISH_DRIVER_PROPERTY, "Local"),
            property("HTML", "true"),
            property("XML", "false"),
            property("defaultServerFlag", "false"),
            property("ownServerFlag", "true"),
            property(IPSPubServerDao.PUBLISH_OWN_SERVER_PROPERTY, WINDOWS_LEGACY_FOLDER)));

    fixture.service.createPubServer(SITE_ID, SERVER_NAME, body);

    PSPubServer saved = fixture.savedServer();
    assertEquals(
        "C:/legacy/out",
        saved.getPropertyValue(IPSPubServerDao.PUBLISH_FOLDER_PROPERTY).orElse(""));
    assertEquals(
        "true",
        saved.getPropertyValue(IPSPubServerDao.PUBLISH_OWN_SERVER_PROPERTY).orElse(""));
  }

  private static PSPublishServerInfo shellBody() {
    PSPublishServerInfo body = new PSPublishServerInfo();
    body.setIsDefault(false);
    body.setServerName(SERVER_NAME);
    body.setType("File");
    body.setServerType("PRODUCTION");
    return body;
  }

  private static PSPublishServerProperty property(String key, String value) {
    PSPublishServerProperty property = new PSPublishServerProperty();
    property.setKey(key);
    property.setValue(value);
    return property;
  }

  private static final class Fixture {
    private final IPSPubServerDao pubServerDao = mock(IPSPubServerDao.class);
    private final PSPubServerService service;

    private Fixture() throws Exception {
      IPSSiteManager siteMgr = mock(IPSSiteManager.class);
      IPSGuidManager guidMgr = mock(IPSGuidManager.class);
      IPSGuid siteGuid = mock(IPSGuid.class);
      when(guidMgr.makeGuid(SITE_ID, PSTypeEnum.SITE)).thenReturn(siteGuid);

      IPSSite site = mock(IPSSite.class);
      when(site.getGUID()).thenReturn(siteGuid);
      when(site.getName()).thenReturn(SITE_NAME);
      when(site.isPageBased()).thenReturn(false);
      when(siteMgr.findSite(siteGuid)).thenReturn(site);
      when(siteMgr.findSite(SITE_NAME)).thenReturn(site);
      when(pubServerDao.findPubServersBySite(siteGuid)).thenReturn(new ArrayList<>());

      PSPubServer created = new PSPubServer();
      when(pubServerDao.createServer(site)).thenReturn(created);

      service =
          spyService(
              pubServerDao,
              siteMgr,
              mock(IPSSiteDataService.class),
              guidMgr,
              mock(IPSContentChangeService.class));
      doReturn(null).when(service).getDefaultPubServer(siteGuid);
    }

    private PSPubServer savedServer() {
      ArgumentCaptor<PSPubServer> saved = ArgumentCaptor.forClass(PSPubServer.class);
      verify(pubServerDao, org.mockito.Mockito.atLeastOnce()).savePubServer(saved.capture());
      return saved.getValue();
    }

    private static PSPubServerService spyService(
        IPSPubServerDao pubServerDao,
        IPSSiteManager siteMgr,
        IPSSiteDataService siteDataService,
        IPSGuidManager guidMgr,
        IPSContentChangeService contentChangeService)
        throws Exception {
      File rxDir = Path.of("tmp", "perc-explicit-folder-create-rx").toFile();
      try (MockedStatic<PathUtils> paths = mockStatic(PathUtils.class);
          MockedStatic<PSEncryptor> encryptor = mockStatic(PSEncryptor.class)) {
        paths.when(() -> PathUtils.getRxDir(null)).thenReturn(rxDir);
        PSEncryptor instance = mock(PSEncryptor.class);
        encryptor.when(() -> PSEncryptor.getInstance(eq("AES"), anyString())).thenReturn(instance);
        return spy(
            new PSPubServerService(
                pubServerDao,
                siteMgr,
                mock(IPSDatabasePubServerFilesService.class),
                siteDataService,
                mock(IPSSitePublishStatusService.class),
                guidMgr,
                mock(IPSRxPublisherService.class),
                mock(IPSSitePublishDao.class),
                mock(IPSPublisherService.class),
                contentChangeService,
                mock(IPSUtilityService.class)));
      }
    }
  }
}
