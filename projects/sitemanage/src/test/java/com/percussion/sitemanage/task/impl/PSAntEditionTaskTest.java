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
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.percussion.services.publisher.IPSEdition;
import com.percussion.services.pubserver.IPSPubServerDao;
import com.percussion.services.pubserver.data.PSPubServer;
import com.percussion.services.pubserver.data.PSPubServerProperty;
import com.percussion.services.sitemgr.IPSSite;
import com.percussion.sitemanage.task.IPSAntService;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.utils.io.PathUtils;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Date;
import java.util.Map;
import java.util.Optional;
import org.apache.tools.ant.BuildEvent;
import org.apache.tools.ant.BuildException;
import org.apache.tools.ant.Project;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * A failed Ant delivery copy must fail the edition task (surfacing as
 * Completed-with-failures with a reason) instead of only logging while the
 * publish misleadingly completes. Live case: BadLocal file server
 * (nonexistent folder) logged "Failed to copy files" yet the job showed
 * Completed with no trace (#8310 follow-up).
 */
class PSAntEditionTaskTest {

  @TempDir Path temp;

  @Test
  void failedCopyFailsTaskWithReason() throws Exception {
    PSAntEditionTask task = wiredTask(false);

    var thrown =
        assertThrows(
            Exception.class,
            () ->
                task.perform(
                    edition(),
                    site(),
                    new Date(),
                    new Date(),
                    1011L,
                    0L,
                    true,
                    Map.of("ant_file", "dummy.xml"),
                    null));

    assertTrue(
        thrown.getMessage().contains("Failed to copy files for edition 'BADLOCAL_FULL'"),
        "task error names the edition, was: " + thrown.getMessage());
    assertTrue(
        thrown.getMessage().contains("Corporate_Investments"),
        "task error names the site, was: " + thrown.getMessage());
  }

  @Test
  void successfulCopyDoesNotThrow() throws Exception {
    PSAntEditionTask task = wiredTask(true);

    // The success path records the publish date under RxDir: redirect it at the temp dir so the
    // test never touches a real install.
    PathUtils.setRxDir(temp.toFile());
    try {
      assertDoesNotThrow(
          () ->
              task.perform(
                  edition(),
                  site(),
                  new Date(),
                  new Date(),
                  1012L,
                  0L,
                  true,
                  Map.of("ant_file", "dummy.xml"),
                  null));
    } finally {
      PathUtils.clearRxDir();
    }
  }

  private PSAntEditionTask wiredTask(boolean succeed) throws Exception {
    Files.createFile(temp.resolve("dummy.xml"));

    IPSAntService antService = mock(IPSAntService.class);
    when(antService.runAnt(any())).thenAnswer(inv -> {
      IPSAntService.AntScript script = inv.getArgument(0);
      var event = new BuildEvent(new Project());
      if (!succeed) {
        event.setException(new BuildException("copy failed: Z:\\nosuchdir\\bad"));
      }
      script.getListeners().forEach(l -> l.buildFinished(event));
      return "dummy.xml";
    });

    PSPubServerProperty folderProp = mock(PSPubServerProperty.class);
    when(folderProp.getValue()).thenReturn(temp.toString());
    PSPubServer pubServer = mock(PSPubServer.class);
    when(pubServer.getPublishType()).thenReturn("filesystem");
    when(pubServer.getProperty(IPSPubServerDao.PUBLISH_FOLDER_PROPERTY))
        .thenReturn(Optional.of(folderProp));
    when(pubServer.getPropertyValue(IPSPubServerDao.PUBLISH_OWN_SERVER_PROPERTY, "false"))
        .thenReturn("false");
    when(pubServer.getServerId()).thenReturn(102L);

    IPSPubServerDao pubServerMgr = mock(IPSPubServerDao.class);
    when(pubServerMgr.findPubServer(any())).thenReturn(Optional.of(pubServer));

    PSAntEditionTask task = new PSAntEditionTask();
    task.setAntScriptDirectory(temp.toString());
    task.setRootDirectory(temp.toString());
    task.setAntService(antService);
    task.setPubServerMgr(pubServerMgr);
    return task;
  }

  private static IPSEdition edition() {
    IPSEdition edition = mock(IPSEdition.class);
    when(edition.getPubServerId()).thenReturn(mock(IPSGuid.class));
    when(edition.getName()).thenReturn("BADLOCAL_FULL");
    return edition;
  }

  private static IPSSite site() {
    IPSSite site = mock(IPSSite.class);
    when(site.getName()).thenReturn("Corporate_Investments");
    when(site.getBaseUrl()).thenReturn("http://127.0.0.1:9992/CI_Home");
    when(site.getFolderRoot()).thenReturn("//Sites/CorporateInvestments");
    return site;
  }
}
