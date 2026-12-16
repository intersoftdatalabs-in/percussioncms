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

import java.util.Locale;

/**
 * Optional Status detail fields copied onto {@link PSSitePublishJob}. Missing values stay null so
 * clients render empty text instead of failing.
 */
public final class PSSitePublishJobDetailFields {

  private PSSitePublishJobDetailFields() {}

  /**
   * True when the job status text describes a failed or cancelled (equivalent) outcome,
   * including completed-with-failures.
   */
  public static boolean isFailedJobStatus(String status) {
    if (status == null || status.isBlank()) {
      return false;
    }
    String lower = status.toLowerCase(Locale.ROOT);
    return lower.contains("fail") || lower.contains("cancel");
  }

  /** Blank edition names are omitted. */
  public static String editionNameOrNull(String name) {
    if (name == null || name.isBlank()) {
      return null;
    }
    return name;
  }

  /**
   * {@code incremental} when the edition name is an incremental publish edition; {@code full}
   * otherwise. Blank names are omitted so the client can default.
   */
  public static String publishKindOrNull(String editionName) {
    if (editionName == null || editionName.isBlank()) {
      return null;
    }
    if (editionName.toUpperCase(Locale.ROOT).contains("INCREMENTAL")) {
      return "incremental";
    }
    return "full";
  }

  /**
   * Error text is exposed only for a failed job, and only when the publisher supplied a message.
   */
  public static String errorTextForFailedJob(String status, String message) {
    if (!isFailedJobStatus(status)) {
      return null;
    }
    if (message == null || message.isBlank()) {
      return null;
    }
    return message;
  }

  /**
   * Failure reason shown on Status and publish-history rows. A recorded publisher message wins;
   * otherwise failed, cancelled, or interrupted jobs get a clear fallback reason instead of a
   * blank trace (#8310).
   */
  public static String failureReasonForJob(
      String status, String message, boolean interrupted) {
    if (!isFailedJobStatus(status) && !interrupted) {
      return null;
    }
    if (message != null && !message.isBlank()) {
      return message.trim();
    }
    if (interrupted) {
      return "Publishing job was interrupted before it finished.";
    }
    String lower = status == null ? "" : status.toLowerCase(Locale.ROOT);
    if (lower.contains("cancel")) {
      return "Cancelled by user.";
    }
    if (lower.contains("completed with failures")) {
      return "One or more items failed to publish.";
    }
    return "The publish job did not complete. Check the server log for details.";
  }
}
