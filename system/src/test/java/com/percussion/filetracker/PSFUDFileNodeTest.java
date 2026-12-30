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
package com.percussion.filetracker;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.percussion.cms.IPSConstants;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import org.apache.logging.log4j.Level;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.core.LogEvent;
import org.apache.logging.log4j.core.Logger;
import org.apache.logging.log4j.core.appender.AbstractAppender;
import org.apache.logging.log4j.core.layout.PatternLayout;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.w3c.dom.Document;
import org.w3c.dom.Element;

/**
 * Regression tests for #9643: {@link PSFUDFileNode} reports local file size and purge failures
 * through its logger (with the exception attached) instead of {@code printStackTrace()} on
 * production paths, while preserving the existing getSize()/purgeLocal() behavior.
 */
class PSFUDFileNodeTest {
  private static final String CONTENT_ID = "123";
  private static final String FILE_NAME = "sample.txt";
  private static final String REMOTE_SIZE = "999";

  private PSFUDConfig previousConfig;

  @BeforeEach
  void captureConfig() {
    previousConfig = MainFrame.ms_FUDConfig;
  }

  @AfterEach
  void restoreConfig() {
    MainFrame.ms_FUDConfig = previousConfig;
  }

  /** In-memory appender capturing WARN events from the Assembly logger. */
  private static final class WarningCaptureAppender extends AbstractAppender {
    final List<LogEvent> warnings = new CopyOnWriteArrayList<>();

    WarningCaptureAppender() {
      super("PSFUDFileNodeTestCapture", null, PatternLayout.createDefaultLayout(), true);
    }

    @Override
    public void append(LogEvent event) {
      if (event.getLevel() == Level.WARN) {
        warnings.add(event.toImmutable());
      }
    }
  }

  private static WarningCaptureAppender captureWarnings(Runnable body) {
    Logger logger = (Logger) LogManager.getLogger(IPSConstants.ASSEMBLY_LOG);
    WarningCaptureAppender appender = new WarningCaptureAppender();
    appender.start();
    Level previousLevel = logger.getLevel();
    logger.addAppender(appender);
    logger.setLevel(Level.DEBUG);
    try {
      body.run();
    } finally {
      logger.setLevel(previousLevel);
      logger.removeAppender(appender);
      appender.stop();
    }
    return appender;
  }

  private static PSFUDFileNode createNode(Path userPath, String contentId, String fileName)
      throws Exception {
    PSFUDConfig config = mock(PSFUDConfig.class);
    when(config.getUserPath()).thenReturn(userPath.toString());
    MainFrame.ms_FUDConfig = config;

    Document doc = RXFileTracker.getDocumentBuilder().newDocument();
    Element contentItem = doc.createElement(PSFUDApplication.ELEM_CONTENTITEM);
    contentItem.setAttribute(PSFUDApplication.ATTRIB_CONTENTID, contentId);
    doc.appendChild(contentItem);

    Element file = doc.createElement(PSFUDApplication.ELEM_FILE);
    file.setAttribute(PSFUDApplication.ATTRIB_NAME, fileName);
    file.setAttribute(PSFUDApplication.ATTRIB_SIZE, REMOTE_SIZE);
    file.setAttribute(PSFUDApplication.ATTRIB_MODIFIED, "11111");
    contentItem.appendChild(file);

    return new PSFUDFileNode(null, file);
  }

  private static Path localFile(Path userPath, String contentId, String fileName) {
    return userPath.resolve(contentId).resolve(fileName);
  }

  @Test
  void getSizeReturnsLocalFileLengthWhenFileExists(@TempDir Path userPath) throws Exception {
    Path file = localFile(userPath, CONTENT_ID, FILE_NAME);
    Files.createDirectories(file.getParent());
    Files.writeString(file, "hello");
    PSFUDFileNode node = createNode(userPath, CONTENT_ID, FILE_NAME);

    assertEquals("5", node.getSize());
  }

  @Test
  void getSizeFallsBackToRemoteSizeWhenLocalFileMissing(@TempDir Path userPath) throws Exception {
    PSFUDFileNode node = createNode(userPath, CONTENT_ID, FILE_NAME);

    assertEquals(REMOTE_SIZE, node.getSize());
  }

  @Test
  void purgeLocalDeletesFileClearsTimestampsAndReturnsTrue(@TempDir Path userPath)
      throws Exception {
    Path file = localFile(userPath, CONTENT_ID, FILE_NAME);
    Files.createDirectories(file.getParent());
    Files.writeString(file, "hello");
    PSFUDFileNode node = createNode(userPath, CONTENT_ID, FILE_NAME);
    node.updateTimestamp();

    Element timestamp =
        (Element)
            node.getElement().getElementsByTagName(PSFUDApplication.ELEM_TIMESTAMP).item(0);
    assertNotNull(timestamp);
    assertFalse(timestamp.getAttribute(PSFUDApplication.ATTRIB_LOCAL).isEmpty());

    assertTrue(node.purgeLocal());
    assertFalse(Files.exists(file));
    assertEquals("", timestamp.getAttribute(PSFUDApplication.ATTRIB_LOCAL));
    assertEquals("", timestamp.getAttribute(PSFUDApplication.ATTRIB_REMOTE));
  }

  @Test
  void purgeLocalLogsWarningWithCauseAndReturnsFalseWhenDeleteFails(@TempDir Path userPath)
      throws Exception {
    // A non-empty directory cannot be deleted by Files.delete on any platform; the
    // resulting IOException must be logged (with its cause) instead of printed.
    Path file = localFile(userPath, CONTENT_ID, FILE_NAME);
    Files.createDirectories(file);
    Files.writeString(file.resolve("child.txt"), "blocks delete");
    PSFUDFileNode node = createNode(userPath, CONTENT_ID, FILE_NAME);

    WarningCaptureAppender appender = captureWarnings(() -> assertFalse(node.purgeLocal()));

    assertTrue(Files.exists(file.resolve("child.txt")));
    List<LogEvent> deleteWarnings =
        appender.warnings.stream()
            .filter(
                event ->
                    event
                        .getMessage()
                        .getFormattedMessage()
                        .contains("Failed to delete local file"))
            .toList();
    assertEquals(1, deleteWarnings.size());
    assertNotNull(deleteWarnings.get(0).getThrown());
    assertTrue(deleteWarnings.get(0).getThrown() instanceof IOException);
  }
}
