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

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.rx.publisher.IPSPublisherItemStatus;
import com.percussion.rx.publisher.IPSPublisherJobStatus;
import com.percussion.rx.publisher.IPSPublisherJobStatus.State;
import com.percussion.rx.publisher.IPSPublishingJobStatusCallback;
import com.percussion.rx.publisher.IPSRxPublisherServiceInternal;
import com.percussion.rx.publisher.data.PSPublisherJobStatus;
import com.percussion.services.jms.IPSQueueSender;
import com.percussion.services.publisher.IPSPubStatus.EndingState;
import com.percussion.services.publisher.IPSPublisherService;
import com.percussion.util.PSStopwatch;
import java.io.Serializable;
import java.util.Date;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;

/** Cancel/abort and failure-reason behavior for stuck or failed publish jobs (#8310). */
class PSPublishingJobFailureTest {

  @Test
  void cancelSignalFailureReturnsReasonInsteadOfThrowing() {
    IPSQueueSender sender = mock(IPSQueueSender.class);
    doThrow(new IllegalStateException("broker down"))
        .when(sender)
        .sendMessage(any(Serializable.class), anyInt());

    String failure = PSPublishingJobFailureSupport.sendCancelSignal(sender, 77L);

    assertNotNull(failure);
    assertEquals(State.ABORTED, PSPublishingJobFailureSupport.cancelState(false));
    assertEquals(State.CANCELLED, PSPublishingJobFailureSupport.cancelState(true));
  }

  @Test
  void cancelSignalWithWorkingQueueReturnsNull() {
    IPSQueueSender sender = mock(IPSQueueSender.class);

    assertNull(PSPublishingJobFailureSupport.sendCancelSignal(sender, 79L));
  }

  @Test
  void cancelSignalWithMissingSenderDoesNotThrow() {
    assertNull(PSPublishingJobFailureSupport.sendCancelSignal(null, 80L));
  }

  @Test
  void cancelMarksTerminalStateAndCapturesSendFailureMessage() {
    IPSQueueSender sender = mock(IPSQueueSender.class);
    doThrow(new IllegalStateException("broker down"))
        .when(sender)
        .sendMessage(any(Serializable.class), anyInt());
    PSPublishingJob job =
        new PSPublishingJob(77L, sender, mock(IPSRxPublisherServiceInternal.class), null);

    job.cancel(false);

    assertEquals(State.ABORTED, job.getState());
    assertTrue(job.isCanceled());
    assertTrue(job.isFinished());
    String message = ((PSPublisherJobStatus) job.getStatus()).getMessage();
    assertNotNull(message);
    assertTrue(message.contains("broker down"));
  }

  @Test
  void cancelByUserMarksCancelledEvenWhenQueueSendFails() {
    IPSQueueSender sender = mock(IPSQueueSender.class);
    doThrow(new RuntimeException("queue unavailable"))
        .when(sender)
        .sendMessage(any(Serializable.class), anyInt());
    PSPublishingJob job =
        new PSPublishingJob(78L, sender, mock(IPSRxPublisherServiceInternal.class), null);

    job.cancel(true);

    assertEquals(State.CANCELLED, job.getState());
    assertTrue(job.getState().isTerminal());
  }

  @Test
  void finishEditionNotifiesCallbackWithFinalEndTimeAndFailureReason() {
    IPSQueueSender sender = mock(IPSQueueSender.class);
    IPSRxPublisherServiceInternal rxpub = mock(IPSRxPublisherServiceInternal.class);
    IPSPublishingJobStatusCallback callback = mock(IPSPublishingJobStatusCallback.class);
    IPSPublisherService psvc = mock(IPSPublisherService.class);
    PSPublishingJob job = new PSPublishingJob(901L, sender, rxpub, callback);
    AtomicReference<State> stateAtCallback = new AtomicReference<>();
    AtomicReference<Date> endTimeAtCallback = new AtomicReference<>();
    doAnswer(
            inv -> {
              IPSPublisherJobStatus status = inv.getArgument(0);
              stateAtCallback.set(status.getState());
              endTimeAtCallback.set(job.getEndTime());
              return null;
            })
        .when(callback)
        .notifyStatus(any());

    job.cancel(false);
    PSStopwatch timer = new PSStopwatch();
    timer.start();
    job.finishEdition(timer, new Date(), null, null, psvc);

    verify(psvc).finishedPublishingStatus(eq(901L), any(Date.class), eq(EndingState.ABORTED));
    verify(psvc)
        .recordPublishingFailureMessage(
            eq(901L), contains("Publishing job was aborted before it completed."));
    verify(callback).notifyStatus(any());
    assertEquals(State.ABORTED, stateAtCallback.get());
    assertNotNull(endTimeAtCallback.get());
    assertNotNull(job.getEndTime());
    assertEquals(State.ABORTED, job.getState());
  }

  @Test
  void finishEditionFallbackRecordsFailureAndNotifiesCallback() {
    IPSQueueSender sender = mock(IPSQueueSender.class);
    IPSRxPublisherServiceInternal rxpub = mock(IPSRxPublisherServiceInternal.class);
    IPSPublishingJobStatusCallback callback = mock(IPSPublishingJobStatusCallback.class);
    IPSPublisherService psvc = mock(IPSPublisherService.class);
    when(rxpub.flushStatusToDatabase(any())).thenThrow(new RuntimeException("flush failed"));
    PSPublishingJob job = new PSPublishingJob(902L, sender, rxpub, callback);
    job.m_updates.add(mock(IPSPublisherItemStatus.class));

    job.cancel(false);
    PSStopwatch timer = new PSStopwatch();
    timer.start();
    job.finishEdition(timer, new Date(), null, null, psvc);

    verify(psvc).finishedPublishingStatus(eq(902L), any(Date.class), eq(EndingState.ABORTED));
    verify(psvc).recordPublishingFailureMessage(eq(902L), contains("flush failed"));
    verify(callback).notifyStatus(any());
    assertEquals(State.ABORTED, job.getState());
    assertNotNull(job.getEndTime());
  }

  @Test
  void recordTaskFailurePersistsSpecificReasonAndSkipsDuplicateRows() {
    IPSQueueSender sender = mock(IPSQueueSender.class);
    IPSRxPublisherServiceInternal rxpub = mock(IPSRxPublisherServiceInternal.class);
    IPSPublisherService psvc = mock(IPSPublisherService.class);
    PSPublishingJob job = new PSPublishingJob(903L, sender, rxpub, null);
    String taskFailure =
        "Failure running edition task name=perc_AntEditionTask. The underlying error is: copy failed";

    job.recordTaskFailure(psvc, "   ");
    verify(psvc, never()).recordPublishingFailureMessage(eq(903L), anyString());

    when(psvc.findPublishingFailureMessage(903L)).thenReturn(null);
    job.recordTaskFailure(psvc, taskFailure);
    verify(psvc).recordPublishingFailureMessage(903L, taskFailure);

    when(psvc.findPublishingFailureMessage(903L)).thenReturn(taskFailure);
    job.recordTaskFailure(psvc, taskFailure);
    verify(psvc, times(1)).recordPublishingFailureMessage(903L, taskFailure);
  }

  @Test
  void finishEditionKeepsSpecificTaskFailureInsteadOfGenericFallback() {
    IPSQueueSender sender = mock(IPSQueueSender.class);
    IPSRxPublisherServiceInternal rxpub = mock(IPSRxPublisherServiceInternal.class);
    IPSPublisherService psvc = mock(IPSPublisherService.class);
    PSPublishingJob job = new PSPublishingJob(904L, sender, rxpub, null);
    String taskFailure =
        "Failure running edition task name=perc_AntEditionTask. The underlying error is: copy failed";
    when(psvc.findPublishingFailureMessage(904L)).thenReturn(null).thenReturn(taskFailure);

    job.recordTaskFailure(psvc, taskFailure);
    job.acknowledgeCommit(false);
    PSStopwatch timer = new PSStopwatch();
    timer.start();
    job.finishEdition(timer, new Date(), null, null, psvc);

    verify(psvc)
        .finishedPublishingStatus(
            eq(904L), any(Date.class), eq(EndingState.COMPLETED_W_FAILURE));
    verify(psvc).recordPublishingFailureMessage(904L, taskFailure);
    verify(psvc, never())
        .recordPublishingFailureMessage(
            eq(904L), contains("One or more items failed to publish"));
    // The retained live job must also carry the specific reason, not the generic
    // fallback: Status reads getMessage() while the job is retained after finish.
    assertEquals(taskFailure, ((PSPublisherJobStatus) job.getStatus()).getMessage());
  }

  @Test
  void finishEditionLetsExplicitFailureMessageWinOverRecordedTaskFailure() {
    IPSQueueSender sender = mock(IPSQueueSender.class);
    IPSRxPublisherServiceInternal rxpub = mock(IPSRxPublisherServiceInternal.class);
    IPSPublisherService psvc = mock(IPSPublisherService.class);
    when(rxpub.flushStatusToDatabase(any())).thenThrow(new RuntimeException("flush failed"));
    when(psvc.findPublishingFailureMessage(905L)).thenReturn("recorded task failure");
    PSPublishingJob job = new PSPublishingJob(905L, sender, rxpub, null);
    job.m_updates.add(mock(IPSPublisherItemStatus.class));

    job.cancel(false);
    PSStopwatch timer = new PSStopwatch();
    timer.start();
    job.finishEdition(timer, new Date(), null, null, psvc);

    verify(psvc)
        .recordPublishingFailureMessage(eq(905L), contains("flush failed"));
  }

  @Test
  void finishEditionSkipsDuplicateRecordedFailureReason() {
    IPSQueueSender sender = mock(IPSQueueSender.class);
    IPSRxPublisherServiceInternal rxpub = mock(IPSRxPublisherServiceInternal.class);
    IPSPublisherService psvc = mock(IPSPublisherService.class);
    when(psvc.findPublishingFailureMessage(906L)).thenReturn("Cancelled by user.");
    PSPublishingJob job = new PSPublishingJob(906L, sender, rxpub, null);

    job.cancel(true);
    PSStopwatch timer = new PSStopwatch();
    timer.start();
    job.finishEdition(timer, new Date(), null, null, psvc);

    verify(psvc)
        .finishedPublishingStatus(
            eq(906L), any(Date.class), eq(EndingState.CANCELED_BY_USER));
    verify(psvc, never()).recordPublishingFailureMessage(eq(906L), anyString());
  }

  @Test
  void failureReasonForEndingUsesMessageOrClearFallback() {
    assertNull(
        PSPublishingJobFailureSupport.failureMessageForEnding(EndingState.COMPLETED, "ignored"));
    assertNull(
        PSPublishingJobFailureSupport.failureMessageForEnding(EndingState.STARTED, "ignored"));
    assertEquals(
        "disk full",
        PSPublishingJobFailureSupport.failureMessageForEnding(EndingState.ABORTED, "disk full"));
    assertEquals(
        "HQL crashed",
        PSPublishingJobFailureSupport.failureMessageForEnding(
            EndingState.CANCELED_BY_USER, "HQL crashed"));
    assertEquals(
        "Cancelled by user.",
        PSPublishingJobFailureSupport.failureMessageForEnding(EndingState.CANCELED_BY_USER, " "));
    assertEquals(
        "Publishing job was aborted before it completed.",
        PSPublishingJobFailureSupport.failureMessageForEnding(EndingState.ABORTED, null));
    assertEquals(
        "One or more items failed to publish.",
        PSPublishingJobFailureSupport.failureMessageForEnding(
            EndingState.COMPLETED_W_FAILURE, null));
  }

  @Test
  void recordTaskFailureMessagePersistsSpecificCause() {
    IPSPublisherService psvc = mock(IPSPublisherService.class);

    PSPublishingJobFailureSupport.recordTaskFailureMessage(
        psvc, 1011L, "Failure running edition task name=X. The underlying error is: copy failed");

    verify(psvc)
        .recordPublishingFailureMessage(
            eq(1011L),
            contains("Failure running edition task name=X. The underlying error is: copy failed"));
  }

  @Test
  void recordTaskFailureMessageIgnoresBlankAndNullSender() {
    IPSPublisherService psvc = mock(IPSPublisherService.class);

    assertDoesNotThrow(
        () -> {
          PSPublishingJobFailureSupport.recordTaskFailureMessage(psvc, 1012L, null);
          PSPublishingJobFailureSupport.recordTaskFailureMessage(psvc, 1012L, "  ");
          PSPublishingJobFailureSupport.recordTaskFailureMessage(null, 1012L, "boom");
        });

    verify(psvc, never())
        .recordPublishingFailureMessage(any(Long.class), any(String.class));
  }

  @Test
  void recordTaskFailureMessageNeverThrows() {
    IPSPublisherService psvc = mock(IPSPublisherService.class);
    doThrow(new RuntimeException("store down"))
        .when(psvc)
        .recordPublishingFailureMessage(any(Long.class), any(String.class));

    assertDoesNotThrow(
        () ->
            PSPublishingJobFailureSupport.recordTaskFailureMessage(
                psvc, 1013L, "Failure running edition task"));
  }

  @Test
  void finishFailureMessageKeepsSpecificTaskReasonOverGenericFallback() {
    // Generic fallback must not bury a specific task reason recorded earlier.
    assertNull(
        PSPublishingJobFailureSupport.finishFailureMessage(
            "Failure running edition task name=X. The underlying error is: copy failed",
            EndingState.COMPLETED_W_FAILURE,
            null));
    assertNull(
        PSPublishingJobFailureSupport.finishFailureMessage(
            "Failure running edition task name=X. The underlying error is: copy failed",
            EndingState.COMPLETED_W_FAILURE,
            "  "));
  }

  @Test
  void finishFailureMessagePrefersExplicitMessageAndSkipsDuplicates() {
    // Explicit job messages (cancel/abort) always win, even over a recorded task reason.
    assertEquals(
        "Cancelled by user.",
        PSPublishingJobFailureSupport.finishFailureMessage(
            "Failure running edition task name=X",
            EndingState.CANCELED_BY_USER,
            "Cancelled by user."));
    // Nothing recorded yet: the fallback is stored.
    assertEquals(
        "One or more items failed to publish.",
        PSPublishingJobFailureSupport.finishFailureMessage(
            null, EndingState.COMPLETED_W_FAILURE, null));
    // Clean endings never record.
    assertNull(
        PSPublishingJobFailureSupport.finishFailureMessage(null, EndingState.COMPLETED, "ignored"));
    // Identical message already stored: skip the duplicate row.
    assertNull(
        PSPublishingJobFailureSupport.finishFailureMessage(
            "Cancelled by user.", EndingState.CANCELED_BY_USER, "Cancelled by user."));
    // A plain user cancel carries no job message; the canonical cancel/abort reasons
    // must win over a task failure recorded earlier (only the generic
    // completed-with-failures fallback yields to the recorded task reason).
    assertEquals(
        "Cancelled by user.",
        PSPublishingJobFailureSupport.finishFailureMessage(
            "Failure running edition task name=X", EndingState.CANCELED_BY_USER, null));
    assertEquals(
        "Publishing job was aborted before it completed.",
        PSPublishingJobFailureSupport.finishFailureMessage(
            "Failure running edition task name=X", EndingState.ABORTED, " "));
  }
}
