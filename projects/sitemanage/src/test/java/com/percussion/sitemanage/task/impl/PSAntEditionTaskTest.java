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
package com.percussion.sitemanage.task.impl;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.services.publisher.IPSEdition;
import com.percussion.services.pubserver.IPSPubServerDao;
import com.percussion.services.pubserver.data.PSPubServer;
import com.percussion.services.pubserver.data.PSPubServerProperty;
import com.percussion.services.sitemgr.IPSSite;
import com.percussion.sitemanage.service.IPSSiteDataService.PublishType;
import com.percussion.sitemanage.task.IPSAntService;
import com.percussion.sitemanage.task.IPSAntService.AntScript;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.utils.io.PathUtils;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Comparator;
import java.util.Date;
import java.util.Map;
import java.util.Optional;
import org.apache.tools.ant.BuildEvent;
import org.apache.tools.ant.BuildException;
import org.apache.tools.ant.BuildListener;
import org.apache.tools.ant.Project;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Ant copy failures must fail the edition task instead of reporting a successful copy (#8360).
 */
class PSAntEditionTaskTest {

  private Path tempRoot;
  private PSAntEditionTask task;
  private IPSAntService antService;
  private IPSEdition edition;
  private IPSSite site;

  @BeforeEach
  void setUp() throws IOException {
    tempRoot = Files.createTempDirectory("ps-ant-edition-task-test");
    Path rxDir = Files.createDirectories(tempRoot.resolve("rx"));
    Path publishRoot = Files.createDirectories(tempRoot.resolve("publish"));
    Path antDir = Files.createDirectories(tempRoot.resolve("ant"));
    Files.writeString(antDir.resolve("copy-resources.xml"), "<project/>");
    PathUtils.setThreadOnlyRxDir(rxDir.toFile());

    antService = mock(IPSAntService.class);
    IPSPubServerDao pubServerDao = mock(IPSPubServerDao.class);
    PSPubServer pubServer = mock(PSPubServer.class);
    when(pubServer.getPublishType()).thenReturn(PublishType.filesystem.name());
    PSPubServerProperty folderProperty = new PSPubServerProperty();
    folderProperty.setName(IPSPubServerDao.PUBLISH_FOLDER_PROPERTY);
    folderProperty.setValue(publishRoot.toString());
    when(pubServer.getProperty(IPSPubServerDao.PUBLISH_FOLDER_PROPERTY))
        .thenReturn(Optional.of(folderProperty));
    when(pubServer.getPropertyValue(eq(IPSPubServerDao.PUBLISH_OWN_SERVER_PROPERTY), anyString()))
        .thenReturn("true");
    when(pubServer.getPropertyValue(eq(IPSPubServerDao.PUBLISH_SECURE_SITE_CONF), anyString()))
        .thenReturn("false");

    IPSGuid pubServerId = mock(IPSGuid.class);
    when(pubServerId.getUUID()).thenReturn(1);
    edition = mock(IPSEdition.class);
    when(edition.getName()).thenReturn("BADLOCAL_FULL");
    when(edition.getPubServerId()).thenReturn(pubServerId);
    site = mock(IPSSite.class);
    when(site.getName()).thenReturn("TestSite");
    when(site.getBaseUrl()).thenReturn("http://localhost/TestSite");
    when(site.getFolderRoot()).thenReturn("/Sites/TestSite");
    when(site.getRoot()).thenReturn(publishRoot.toString());
    when(pubServerDao.findPubServer(pubServerId)).thenReturn(Optional.of(pubServer));

    task = new PSAntEditionTask();
    task.setAntService(antService);
    task.setAntScriptDirectory(antDir.toString());
    task.setRootDirectory(rxDir.toString());
    task.setPubServerMgr(pubServerDao);
  }

  @AfterEach
  void tearDown() throws IOException {
    PathUtils.unsetThreadOnlyRxDir(null);
    if (tempRoot != null) {
      try (var paths = Files.walk(tempRoot)) {
        paths
            .sorted(Comparator.reverseOrder())
            .forEach(
                path -> {
                  try {
                    Files.deleteIfExists(path);
                  } catch (IOException ignored) {
                    // best-effort cleanup of temp directory
                  }
                });
      }
    }
  }

  @Test
  void failedAntCopyFailsTheEditionTaskWithEditionContext() {
    BuildException copyError =
        new BuildException("Directory Z:\\nosuchdir\\bad\\ does not exist");
    stubAntBuild(copyError);

    IllegalStateException failure =
        assertThrows(IllegalStateException.class, () -> performTask());

    String message = failure.getMessage();
    assertNotNull(message);
    assertTrue(message.contains("BADLOCAL_FULL"), message);
    assertTrue(message.contains("TestSite"), message);
    assertTrue(message.contains("nosuchdir"), message);
    assertInstanceOf(BuildException.class, failure.getCause());
  }

  @Test
  void successfulAntCopyCompletesWithoutThrowing() {
    stubAntBuild(null);

    assertDoesNotThrow(() -> performTask());
    verify(antService).runAnt(any(AntScript.class));
  }

  private void performTask() throws Exception {
    task.perform(
        edition,
        site,
        new Date(System.currentTimeMillis() - 1000),
        new Date(),
        42L,
        1000L,
        true,
        Map.of("ant_file", "copy-resources.xml"),
        null);
  }

  private void stubAntBuild(Throwable failure) {
    doAnswer(
            invocation -> {
              AntScript script = invocation.getArgument(0);
              Project project = new Project();
              for (BuildListener listener : script.getListeners()) {
                listener.buildStarted(new BuildEvent(project));
                BuildEvent finished = new BuildEvent(project);
                if (failure != null) {
                  finished.setException(failure);
                }
                listener.buildFinished(finished);
              }
              return script.getFile();
            })
        .when(antService)
        .runAnt(any(AntScript.class));
  }
}
