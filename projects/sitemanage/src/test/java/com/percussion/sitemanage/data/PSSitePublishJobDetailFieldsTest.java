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
package com.percussion.sitemanage.data;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

class PSSitePublishJobDetailFieldsTest {

  @Test
  void failedStatusesIncludeCompletedWithFailuresAndCancelled() {
    assertTrue(PSSitePublishJobDetailFields.isFailedJobStatus("Failed"));
    assertTrue(PSSitePublishJobDetailFields.isFailedJobStatus("Completed with failures"));
    assertTrue(PSSitePublishJobDetailFields.isFailedJobStatus("Cancelled"));
    assertFalse(PSSitePublishJobDetailFields.isFailedJobStatus("Running"));
    assertFalse(PSSitePublishJobDetailFields.isFailedJobStatus(null));
    assertFalse(PSSitePublishJobDetailFields.isFailedJobStatus("  "));
  }

  @Test
  void failureReasonPrefersRecordedMessageThenClearFallback() {
    assertEquals(
        "disk full",
        PSSitePublishJobDetailFields.failureReasonForJob("Failed", " disk full ", false));
    assertEquals(
        "Publishing job was interrupted before it finished.",
        PSSitePublishJobDetailFields.failureReasonForJob("Failed", null, true));
    assertEquals(
        "Cancelled by user.",
        PSSitePublishJobDetailFields.failureReasonForJob("Cancelled", " ", false));
    assertEquals(
        "One or more items failed to publish.",
        PSSitePublishJobDetailFields.failureReasonForJob(
            "Completed with failures", null, false));
    assertEquals(
        "The publish job did not complete. Check the server log for details.",
        PSSitePublishJobDetailFields.failureReasonForJob("Failed", null, false));
    assertNull(PSSitePublishJobDetailFields.failureReasonForJob("Running", "ignored", false));
  }

  @Test
  void blankEditionNameIsOmitted() {
    assertNull(PSSitePublishJobDetailFields.editionNameOrNull(null));
    assertNull(PSSitePublishJobDetailFields.editionNameOrNull("  "));
    assertEquals("Full", PSSitePublishJobDetailFields.editionNameOrNull("Full"));
  }

  @Test
  void publishKindFromEditionName() {
    assertNull(PSSitePublishJobDetailFields.publishKindOrNull(null));
    assertNull(PSSitePublishJobDetailFields.publishKindOrNull(" "));
    assertEquals(
        "incremental",
        PSSitePublishJobDetailFields.publishKindOrNull("Production_INCREMENTAL"));
    assertEquals(
        "incremental",
        PSSitePublishJobDetailFields.publishKindOrNull("Staging_STAGING_INCREMENTAL"));
    assertEquals("full", PSSitePublishJobDetailFields.publishKindOrNull("Production_PUBLISH"));
  }

  @Test
  void errorTextOnlyWhenFailedAndMessagePresent() {
    assertEquals(
        "disk full",
        PSSitePublishJobDetailFields.errorTextForFailedJob("Failed", "disk full"));
    assertNull(PSSitePublishJobDetailFields.errorTextForFailedJob("Failed", " "));
    assertNull(PSSitePublishJobDetailFields.errorTextForFailedJob("Failed", null));
    assertNull(PSSitePublishJobDetailFields.errorTextForFailedJob("Running", "disk full"));
    assertNull(PSSitePublishJobDetailFields.errorTextForFailedJob(null, "disk full"));
  }
}
