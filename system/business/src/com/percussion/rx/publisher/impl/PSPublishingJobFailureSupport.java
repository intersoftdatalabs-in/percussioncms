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
package com.percussion.rx.publisher.impl;

import com.percussion.rx.publisher.IPSPublisherJobStatus.State;
import com.percussion.rx.publisher.data.PSCancelPublishingMessage;
import com.percussion.services.jms.IPSQueueSender;
import com.percussion.services.publisher.IPSPubStatus.EndingState;
import com.percussion.services.publisher.IPSPublisherService;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.exception.ExceptionUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;

/**
 * Pure failure/cancel helpers for {@link PSPublishingJob} so failed jobs always
 * reach a terminal state with a durable user-visible reason, independent of
 * JMS availability (#8310).
 */
final class PSPublishingJobFailureSupport {

  private static final Logger log = LogManager.getLogger(PSPublishingJobFailureSupport.class);

  private PSPublishingJobFailureSupport() {}

  /**
   * Sends the cancel signal; returns a failure reason when the queue rejects or
   * cannot accept the message, or {@code null} when the signal was sent.
   */
  static String sendCancelSignal(IPSQueueSender sender, long jobId) {
    try {
      if (sender != null) {
        PSCancelPublishingMessage msg = new PSCancelPublishingMessage(jobId);
        sender.sendMessage(msg, IPSQueueSender.PRIORITY_HIGHEST);
      }
      return null;
    } catch (RuntimeException e) {
      return "Cancellation could not be delivered to the publish queue: "
          + ExceptionUtils.getRootCauseMessage(e);
    }
  }

  /** Terminal state recorded for a cancel request. */
  static State cancelState(boolean canceledByUser) {
    return canceledByUser ? State.CANCELLED : State.ABORTED;
  }

  /**
   * Resolves the durable failure reason stored for a finished job. Clean
   * completions return null; failure and cancellation endings always carry a
   * non-blank reason so Status and publish history never show a blank trace.
   */
  static String failureMessageForEnding(EndingState endStatus, String jobMessage) {
    if (endStatus == null
        || endStatus == EndingState.COMPLETED
        || endStatus == EndingState.STARTED) {
      return null;
    }
    if (StringUtils.isNotBlank(jobMessage)) {
      return jobMessage.trim();
    }
    if (endStatus == EndingState.CANCELED_BY_USER) {
      return "Cancelled by user.";
    }
    if (endStatus == EndingState.COMPLETED_W_FAILURE) {
      return "One or more items failed to publish.";
    }
    if (endStatus == EndingState.RESTARTNEEDED) {
      return "Publishing server datasource changed; restart required.";
    }
    return "Publishing job was aborted before it completed.";
  }

  /**
   * Persists an edition-task failure as the job-level reason so the specific cause (bad folder,
   * dead host) reaches Status/Logs instead of only the generic finish fallback. Never throws:
   * diagnostics must not break publishing.
   */
  static void recordTaskFailureMessage(
      IPSPublisherService publisherService, long jobId, String taskMessage) {
    if (publisherService == null || StringUtils.isBlank(taskMessage)) {
      return;
    }
    try {
      publisherService.recordPublishingFailureMessage(jobId, taskMessage.trim());
    } catch (RuntimeException e) {
      log.warn("Unable to record task failure message for publishing job {}", jobId, e);
    }
  }

  /**
   * Decides which failure message (if any) to persist at finish. An explicit job message always
   * wins (cancels, aborts); the generic completed-with-failures fallback is skipped when a
   * specific task reason was recorded earlier, and a message is never duplicated. Other endings
   * (cancel/abort/restart) keep their canonical message even when a task reason was recorded
   * first — a plain user cancel carries no job message, so it must not inherit the task error.
   */
  static String finishFailureMessage(
      String recordedMessage, EndingState endStatus, String jobMessage) {
    String failureMessage = failureMessageForEnding(endStatus, jobMessage);
    if (failureMessage == null || failureMessage.equals(recordedMessage)) {
      return null;
    }
    boolean genericFallback =
        StringUtils.isBlank(jobMessage) && endStatus == EndingState.COMPLETED_W_FAILURE;
    if (genericFallback && StringUtils.isNotBlank(recordedMessage)) {
      return null;
    }
    return failureMessage;
  }
}
