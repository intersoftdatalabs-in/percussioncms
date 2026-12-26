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
package com.percussion.sitemanage.importer;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.sitemanage.importer.IPSSiteImportLogger.PSLogEntryType;
import com.percussion.sitemanage.importer.IPSSiteImportLogger.PSLogObjectType;
import org.junit.jupiter.api.Test;

/**
 * Hermetic unit tests for {@link PSSiteImportLogger} (issue #9200).
 *
 * <p>This file was previously a a disabled migration stub placeholder with an
 * empty test body. The logger is pure in-memory state, so every behavior is restored here without
 * any external dependency.
 */
class PSSiteImportLoggerTest {

  @Test
  void appendLogMessageFormatsTypeCategoryAndMessage() {
    var logger = new PSSiteImportLogger(PSLogObjectType.SITE);

    logger.appendLogMessage(PSLogEntryType.STATUS, "Site Importer", "started");
    logger.appendLogMessage(PSLogEntryType.ERROR, "Site Importer", "failed");

    assertEquals(
        "STATUS: Site Importer: started\nERROR: Site Importer: failed\n", logger.getLog());
  }

  @Test
  void getTypeReturnsConstructorObjectType() {
    assertEquals(
        PSLogObjectType.TEMPLATE, new PSSiteImportLogger(PSLogObjectType.TEMPLATE).getType());
    assertEquals(PSLogObjectType.PAGE, new PSSiteImportLogger(PSLogObjectType.PAGE).getType());
  }

  @Test
  void constructorRejectsNullObjectType() {
    assertThrows(NullPointerException.class, () -> new PSSiteImportLogger(null));
  }

  @Test
  void appendLogMessageRejectsNullArguments() {
    var logger = new PSSiteImportLogger(PSLogObjectType.SITE);

    assertThrows(
        NullPointerException.class,
        () -> logger.appendLogMessage(null, "category", "message"));
    assertThrows(
        NullPointerException.class,
        () -> logger.appendLogMessage(PSLogEntryType.STATUS, null, "message"));
    assertThrows(
        NullPointerException.class,
        () -> logger.appendLogMessage(PSLogEntryType.STATUS, "category", null));
  }

  @Test
  void errorsAreNullUntilLogErrorsIsCalled() {
    var logger = new PSSiteImportLogger(PSLogObjectType.SITE);
    logger.appendLogMessage(PSLogEntryType.ERROR, "cat", "boom");

    assertNull(logger.getErrors(PSLogObjectType.SITE_ERROR, "7", "desc"));
  }

  @Test
  void logErrorsCollectsOnlyErrorEntries() {
    var logger = new PSSiteImportLogger(PSLogObjectType.SITE);
    logger.logErrors();
    logger.appendLogMessage(PSLogEntryType.STATUS, "cat", "ok");
    logger.appendLogMessage(PSLogEntryType.ERROR, "catA", "first failure");
    logger.appendLogMessage(PSLogEntryType.ERROR, "catB", "second failure");

    var errors = logger.getErrors(PSLogObjectType.SITE_ERROR, "42", "import desc");

    assertEquals(2, errors.size());
    assertEquals("42", errors.get(0).getObjectId());
    assertEquals(PSLogObjectType.SITE_ERROR.name(), errors.get(0).getType());
    assertEquals("import desc", errors.get(0).getDescription());
    assertEquals("catA", errors.get(0).getCategory());
    assertEquals("first failure", errors.get(0).getLogData());
    assertEquals("catB", errors.get(1).getCategory());
    assertEquals("second failure", errors.get(1).getLogData());
  }

  @Test
  void getErrorsRejectsNullArguments() {
    var logger = new PSSiteImportLogger(PSLogObjectType.SITE);
    logger.logErrors();

    assertThrows(NullPointerException.class, () -> logger.getErrors(null, "1", "d"));
    assertThrows(
        NullPointerException.class, () -> logger.getErrors(PSLogObjectType.SITE_ERROR, null, "d"));
    assertThrows(
        NullPointerException.class, () -> logger.getErrors(PSLogObjectType.SITE_ERROR, "1", null));
  }

  @Test
  void waitCountCoordinatesWorkerThreads() {
    var logger = new PSSiteImportLogger(PSLogObjectType.SITE);
    logger.setWaitCount(2);

    // A second setWaitCount on the same instance is a programming error.
    assertThrows(IllegalStateException.class, () -> logger.setWaitCount(1));

    logger.removeFromWaitCount();
    logger.removeFromWaitCount();
    // Latch is now at zero, so waiting returns promptly instead of timing out.
    logger.waitForThreads(5);
  }

  @Test
  void waitForThreadsWithoutWaitCountReturnsImmediately() {
    var logger = new PSSiteImportLogger(PSLogObjectType.SITE);

    logger.removeFromWaitCount();
    logger.waitForThreads(5);
    assertTrue(logger.getLog().isEmpty());
  }
}
