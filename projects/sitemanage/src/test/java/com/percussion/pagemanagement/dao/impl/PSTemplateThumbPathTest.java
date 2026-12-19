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
package com.percussion.pagemanagement.dao.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.verify;

import com.percussion.pagemanagement.dao.IPSWidgetItemIdGenerator;
import com.percussion.pagemanagement.data.PSTemplateSummary;
import com.percussion.server.PSServer;
import com.percussion.services.assembly.IPSAssemblyService;
import com.percussion.services.guidmgr.IPSGuidManager;
import com.percussion.services.notification.IPSNotificationService;
import com.percussion.services.notification.PSNotificationEvent;
import com.percussion.services.notification.PSNotificationServiceLocator;
import com.percussion.services.sitemgr.IPSSiteManager;
import com.percussion.share.dao.IPSContentItemDao;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.webservices.assembly.IPSAssemblyDesignWs;
import com.percussion.webservices.content.IPSContentWs;
import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.MockedStatic;

/**
 * Template thumbnail logical-path adjudication (issue #8555): the servlet-root-relative path
 * returned to clients always uses {@code /}, while the on-disk probe resolves the same logical
 * path under the CMS root with portable NIO {@link Path} APIs.
 */
class PSTemplateThumbPathTest {

  @TempDir Path tempDir;

  private File previousRxDir;

  @BeforeEach
  void setRxRoot() {
    previousRxDir = PSServer.getRxDir();
    PSServer.setRxDir(tempDir.toFile());
  }

  @AfterEach
  void restoreRxRoot() {
    if (previousRxDir != null) {
      PSServer.setRxDir(previousRxDir);
    }
  }

  @Test
  void joinTemplateImageLogicalPathJoinsSegmentsWithSlash() {
    assertEquals(
        "rx_resources/images/TemplateImages/MySite/MyTemplate",
        PSTemplateDao.joinTemplateImageLogicalPath(
            "rx_resources/images/TemplateImages", "MySite", "MyTemplate"));
    assertEquals("AnySite", PSTemplateDao.joinTemplateImageLogicalPath("AnySite"));
    assertEquals("", PSTemplateDao.joinTemplateImageLogicalPath());
    assertEquals(
        "rx_resources/images/TemplateImages/MySite",
        PSTemplateDao.joinTemplateImageLogicalPath(
            "rx_resources/images/TemplateImages", null, "", "MySite"));
  }

  @Test
  void resolveTemplateImageFileResolvesLogicalPathUnderRoot() throws IOException {
    Path image = createTemplateImage("MySite", "MyTemplate.jpg");
    Path resolved =
        PSTemplateDao.resolveTemplateImageFile(
            tempDir, "rx_resources/images/TemplateImages/MySite/MyTemplate.jpg");

    assertEquals(image, resolved);
    assertTrue(Files.exists(resolved));
  }

  @Test
  void getTemplateThumbPathFindsSiteTemplateImage() throws IOException {
    createTemplateImage("MySite", "MyTemplate.jpg");

    assertEquals(
        "/Rhythmyx/rx_resources/images/TemplateImages/MySite/MyTemplate.jpg",
        newDao().getTemplateThumbPath(summary("MyTemplate", "42"), "MySite"));
  }

  @Test
  void getTemplateThumbPathFallsBackToIdTemplateImage() throws IOException {
    createTemplateImage("MySite", "42-template.png");

    assertEquals(
        "/Rhythmyx/rx_resources/images/TemplateImages/MySite/42-template.png",
        newDao().getTemplateThumbPath(summary("MyTemplate", "42"), "MySite"));
  }

  @Test
  void getTemplateThumbPathFallsBackToAnySiteImageAndNotifies() throws IOException {
    createTemplateImage("AnySite", "MyTemplate.gif");
    IPSNotificationService notificationService = mock(IPSNotificationService.class);

    try (MockedStatic<PSNotificationServiceLocator> locator =
        mockStatic(PSNotificationServiceLocator.class)) {
      locator.when(PSNotificationServiceLocator::getNotificationService).thenReturn(notificationService);

      assertEquals(
          "/Rhythmyx/rx_resources/images/TemplateImages/AnySite/MyTemplate.gif",
          newDao().getTemplateThumbPath(summary("MyTemplate", "42"), "MySite"));
    }
    verify(notificationService).notifyEvent(any(PSNotificationEvent.class));
  }

  @Test
  void getTemplateThumbPathReturnsNullWhenNoImageExists() {
    // The AnySite lookup branch notifies via the static locator even on a miss.
    try (MockedStatic<PSNotificationServiceLocator> locator =
        mockStatic(PSNotificationServiceLocator.class)) {
      locator
          .when(PSNotificationServiceLocator::getNotificationService)
          .thenReturn(mock(IPSNotificationService.class));
      assertNull(newDao().getTemplateThumbPath(summary("MyTemplate", "42"), "MySite"));
    }
    assertNull(newDao().getTemplateThumbPath(null, "MySite"));
    assertNull(newDao().getTemplateThumbPath(summary("MyTemplate", "42"), " "));
  }

  private Path createTemplateImage(String siteDir, String fileName) throws IOException {
    Path dir =
        tempDir.resolve(
            Path.of("rx_resources", "images", "TemplateImages", siteDir));
    Files.createDirectories(dir);
    Path image = dir.resolve(fileName);
    Files.writeString(image, "thumb");
    return image;
  }

  private PSTemplateSummary summary(String name, String id) {
    PSTemplateSummary summary = new PSTemplateSummary();
    summary.setName(name);
    summary.setId(id);
    return summary;
  }

  private PSTemplateDao newDao() {
    return new PSTemplateDao(
        mock(IPSAssemblyDesignWs.class),
        mock(IPSAssemblyService.class),
        mock(IPSContentItemDao.class),
        mock(IPSIdMapper.class),
        mock(IPSWidgetItemIdGenerator.class),
        mock(IPSSiteManager.class),
        mock(IPSContentWs.class),
        mock(IPSFolderHelper.class),
        mock(IPSGuidManager.class));
  }
}
