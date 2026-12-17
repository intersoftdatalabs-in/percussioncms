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
package com.percussion.rx.publisher.impl;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.rx.publisher.IPSEditionTask;
import com.percussion.rx.publisher.IPSEditionTaskStatusCallback;
import com.percussion.rx.publisher.IPSPublisherItemStatus;
import com.percussion.rx.publisher.IPSPublisherJobStatus.ItemState;
import com.percussion.rx.publisher.IPSRxPublisherServiceInternal;
import com.percussion.services.jms.IPSQueueSender;
import com.percussion.services.publisher.IPSEdition;
import com.percussion.services.publisher.IPSEditionTaskDef;
import com.percussion.services.publisher.IPSEditionTaskLog;
import com.percussion.services.publisher.IPSPublisherService;
import com.percussion.services.publisher.PSPublisherServiceLocator;
import com.percussion.services.sitemgr.IPSSite;
import com.percussion.utils.guid.IPSGuid;
import java.lang.reflect.Field;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.util.Collections;
import java.util.Date;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;

/**
 * Edition task phase filtering and failure handling for {@link PSPublishingJob}
 * (#8376): extracted from the former monolith {@code runEditionTasks}.
 */
class PSPublishingJobEditionTasksTest {

  private static final long JOB_ID = 903L;

  @Test
  void preEditionPhaseRunsOnlyNegativeSequenceTasks() throws Exception {
    IPSPublisherService psvc = mock(IPSPublisherService.class);
    IPSEditionTaskLog taskLog = mock(IPSEditionTaskLog.class);
    when(psvc.createEditionTaskLog()).thenReturn(taskLog);
    IPSEdition edition = edition();
    IPSSite site = mock(IPSSite.class);

    IPSEditionTaskDef preTask = task("preExt", -1, false);
    IPSEditionTaskDef postTask = task("postExt", 0, false);
    Map<String, String> params = Collections.emptyMap();
    when(preTask.getParams()).thenReturn(params);
    when(psvc.loadEditionTasks(edition.getGUID())).thenReturn(List.of(preTask, postTask));
    IPSEditionTask ext = mock(IPSEditionTask.class);

    PSPublishingJob job = newJob();
    // A failed item must not flip pre-edition task success: it is always true.
    failedItem(job, 1L);

    Date start = new Date(1000L);
    Date end = new Date(2000L);
    try (MockedStatic<PSPublisherServiceLocator> locator =
            mockStatic(PSPublisherServiceLocator.class);
        MockedStatic<PSPublishingJob> jobStatics = mockStatic(PSPublishingJob.class)) {
      locator.when(PSPublisherServiceLocator::getPublisherService).thenReturn(psvc);
      jobStatics.when(() -> PSPublishingJob.getTask("preExt")).thenReturn(ext);

      invokeRunEditionTasks(job, edition, site, start, end, -1L);
    }

    verify(ext).perform(edition, site, start, end, JOB_ID, -1L, true, params, null);
    verify(taskLog).setStatus(false);
    verify(taskLog).setStatus(true);
    verify(taskLog).setJobId(JOB_ID);
    verify(psvc, times(1)).createEditionTaskLog();
    verify(psvc, times(1)).saveEditionTaskLog(taskLog);
  }

  @Test
  void postEditionPhasePassesSuccessFalseWhenItemsFailed() throws Exception {
    IPSPublisherService psvc = mock(IPSPublisherService.class);
    IPSEditionTaskLog taskLog = mock(IPSEditionTaskLog.class);
    when(psvc.createEditionTaskLog()).thenReturn(taskLog);
    IPSEdition edition = edition();
    IPSSite site = mock(IPSSite.class);
    IPSEditionTaskStatusCallback callback = mock(IPSEditionTaskStatusCallback.class);

    IPSEditionTaskDef preTask = task("preExt", -1, false);
    IPSEditionTaskDef postTask = task("postExt", 0, false);
    Map<String, String> params = Collections.emptyMap();
    when(postTask.getParams()).thenReturn(params);
    when(psvc.loadEditionTasks(edition.getGUID())).thenReturn(List.of(preTask, postTask));
    IPSEditionTask ext = mock(IPSEditionTask.class);

    PSPublishingJob job = newJob();
    setField(job, "m_statusCallback", callback);
    failedItem(job, 2L);

    Date start = new Date(1000L);
    Date end = new Date(2500L);
    try (MockedStatic<PSPublisherServiceLocator> locator =
            mockStatic(PSPublisherServiceLocator.class);
        MockedStatic<PSPublishingJob> jobStatics = mockStatic(PSPublishingJob.class)) {
      locator.when(PSPublisherServiceLocator::getPublisherService).thenReturn(psvc);
      jobStatics.when(() -> PSPublishingJob.getTask("postExt")).thenReturn(ext);

      invokeRunEditionTasks(job, edition, site, start, end, 1500L);
    }

    verify(ext).perform(edition, site, start, end, JOB_ID, 1500L, false, params, callback);
    verify(taskLog).setStatus(true);
    verify(psvc, times(1)).createEditionTaskLog();
    verify(psvc, times(1)).saveEditionTaskLog(taskLog);
  }

  @Test
  void preEditionTaskFailureWithoutContinueAbortsEdition() throws Exception {
    IPSPublisherService psvc = mock(IPSPublisherService.class);
    IPSEditionTaskLog taskLog = mock(IPSEditionTaskLog.class);
    when(psvc.createEditionTaskLog()).thenReturn(taskLog);
    IPSEdition edition = edition();
    IPSSite site = mock(IPSSite.class);

    IPSEditionTaskDef failingTask = task("preExt", -1, false);
    IPSEditionTaskDef laterTask = task("laterExt", -2, false);
    Map<String, String> params = Collections.emptyMap();
    when(failingTask.getParams()).thenReturn(params);
    when(psvc.loadEditionTasks(edition.getGUID())).thenReturn(List.of(failingTask, laterTask));
    IPSEditionTask ext = mock(IPSEditionTask.class);
    doThrow(new IllegalStateException("copy failed"))
        .when(ext)
        .perform(
            eq(edition),
            eq(site),
            any(Date.class),
            isNull(),
            eq(JOB_ID),
            eq(-1L),
            eq(true),
            eq(params),
            isNull());

    PSPublishingJob job = newJob();
    Date start = new Date(1000L);
    String expectedMessage =
        "Failure running edition task name=preExt. The underlying error is: copy failed,"
            + " terminating edition";

    try (MockedStatic<PSPublisherServiceLocator> locator =
            mockStatic(PSPublisherServiceLocator.class);
        MockedStatic<PSPublishingJob> jobStatics = mockStatic(PSPublishingJob.class)) {
      locator.when(PSPublisherServiceLocator::getPublisherService).thenReturn(psvc);
      jobStatics.when(() -> PSPublishingJob.getTask("preExt")).thenReturn(ext);

      RuntimeException thrown =
          assertThrows(
              RuntimeException.class,
              () -> invokeRunEditionTasks(job, edition, site, start, null, -1L));

      assertEquals("copy failed", thrown.getCause().getMessage());
    }

    verify(taskLog).setStatus(false);
    verify(taskLog).setMessage(expectedMessage);
    verify(taskLog, never()).setStatus(true);
    verify(psvc, times(1)).saveEditionTaskLog(taskLog);
    verify(psvc).recordPublishingFailureMessage(JOB_ID, expectedMessage);
    verify(psvc, times(1)).createEditionTaskLog();
    assertTrue((Boolean) getField(job, "m_hasTaskError"));
  }

  @Test
  void postEditionTaskFailureContinuesToNextTask() throws Exception {
    IPSPublisherService psvc = mock(IPSPublisherService.class);
    IPSEditionTaskLog taskLog = mock(IPSEditionTaskLog.class);
    when(psvc.createEditionTaskLog()).thenReturn(taskLog);
    IPSEdition edition = edition();
    IPSSite site = mock(IPSSite.class);
    IPSEditionTaskStatusCallback callback = mock(IPSEditionTaskStatusCallback.class);

    IPSEditionTaskDef failingTask = task("postExt", 1, false);
    IPSEditionTaskDef nextTask = task("nextExt", 2, false);
    Map<String, String> params = Collections.emptyMap();
    when(failingTask.getParams()).thenReturn(params);
    when(nextTask.getParams()).thenReturn(params);
    when(psvc.loadEditionTasks(edition.getGUID())).thenReturn(List.of(failingTask, nextTask));
    IPSEditionTask failingExt = mock(IPSEditionTask.class);
    IPSEditionTask nextExt = mock(IPSEditionTask.class);
    doThrow(new IllegalStateException("post failed"))
        .when(failingExt)
        .perform(
            eq(edition),
            eq(site),
            any(Date.class),
            any(Date.class),
            eq(JOB_ID),
            eq(2500L),
            eq(true),
            eq(params),
            eq(callback));

    PSPublishingJob job = newJob();
    setField(job, "m_statusCallback", callback);
    Date start = new Date(1000L);
    Date end = new Date(3500L);
    String expectedMessage =
        "Failure running edition task name=postExt. The underlying error is: post failed,"
            + " terminating task processing";

    try (MockedStatic<PSPublisherServiceLocator> locator =
            mockStatic(PSPublisherServiceLocator.class);
        MockedStatic<PSPublishingJob> jobStatics = mockStatic(PSPublishingJob.class)) {
      locator.when(PSPublisherServiceLocator::getPublisherService).thenReturn(psvc);
      jobStatics.when(() -> PSPublishingJob.getTask("postExt")).thenReturn(failingExt);
      jobStatics.when(() -> PSPublishingJob.getTask("nextExt")).thenReturn(nextExt);

      assertDoesNotThrow(() -> invokeRunEditionTasks(job, edition, site, start, end, 2500L));
    }

    verify(taskLog).setMessage(expectedMessage);
    verify(psvc).recordPublishingFailureMessage(JOB_ID, expectedMessage);
    verify(nextExt)
        .perform(edition, site, start, end, JOB_ID, 2500L, true, params, callback);
    verify(psvc, times(2)).createEditionTaskLog();
    verify(psvc, times(2)).saveEditionTaskLog(taskLog);
    assertTrue((Boolean) getField(job, "m_hasTaskError"));
  }

  @Test
  void preEditionTaskFailureWithContinueOnFailureRunsNextTask() throws Exception {
    IPSPublisherService psvc = mock(IPSPublisherService.class);
    IPSEditionTaskLog taskLog = mock(IPSEditionTaskLog.class);
    when(psvc.createEditionTaskLog()).thenReturn(taskLog);
    IPSEdition edition = edition();
    IPSSite site = mock(IPSSite.class);

    IPSEditionTaskDef failingTask = task("preExt", -1, true);
    IPSEditionTaskDef nextTask = task("nextExt", -2, true);
    Map<String, String> params = Collections.emptyMap();
    when(failingTask.getParams()).thenReturn(params);
    when(nextTask.getParams()).thenReturn(params);
    when(psvc.loadEditionTasks(edition.getGUID())).thenReturn(List.of(failingTask, nextTask));
    IPSEditionTask failingExt = mock(IPSEditionTask.class);
    IPSEditionTask nextExt = mock(IPSEditionTask.class);
    doThrow(new IllegalStateException("warn only"))
        .when(failingExt)
        .perform(
            eq(edition),
            eq(site),
            any(Date.class),
            isNull(),
            eq(JOB_ID),
            eq(-1L),
            eq(true),
            eq(params),
            isNull());

    PSPublishingJob job = newJob();
    Date start = new Date(1000L);
    String expectedMessage =
        "Failure running edition task name=preExt. The underlying error is: warn only";

    try (MockedStatic<PSPublisherServiceLocator> locator =
            mockStatic(PSPublisherServiceLocator.class);
        MockedStatic<PSPublishingJob> jobStatics = mockStatic(PSPublishingJob.class)) {
      locator.when(PSPublisherServiceLocator::getPublisherService).thenReturn(psvc);
      jobStatics.when(() -> PSPublishingJob.getTask("preExt")).thenReturn(failingExt);
      jobStatics.when(() -> PSPublishingJob.getTask("nextExt")).thenReturn(nextExt);

      assertDoesNotThrow(() -> invokeRunEditionTasks(job, edition, site, start, null, -1L));
    }

    verify(taskLog).setMessage(expectedMessage);
    verify(psvc).recordPublishingFailureMessage(JOB_ID, expectedMessage);
    verify(nextExt).perform(edition, site, start, null, JOB_ID, -1L, true, params, null);
    verify(psvc, times(2)).createEditionTaskLog();
    verify(psvc, times(2)).saveEditionTaskLog(taskLog);
  }

  private static PSPublishingJob newJob() {
    return new PSPublishingJob(
        JOB_ID, mock(IPSQueueSender.class), mock(IPSRxPublisherServiceInternal.class), null);
  }

  private static IPSEdition edition() {
    IPSEdition edition = mock(IPSEdition.class);
    IPSGuid guid = mock(IPSGuid.class);
    when(edition.getGUID()).thenReturn(guid);
    when(edition.getName()).thenReturn("Edition");
    return edition;
  }

  private static IPSEditionTaskDef task(String extensionName, int sequence, boolean continueOnFailure) {
    IPSEditionTaskDef task = mock(IPSEditionTaskDef.class);
    when(task.getTaskId()).thenReturn(mock(IPSGuid.class));
    when(task.getExtensionName()).thenReturn(extensionName);
    when(task.getSequence()).thenReturn(sequence);
    when(task.getContinueOnFailure()).thenReturn(continueOnFailure);
    when(task.getParams()).thenReturn(Collections.emptyMap());
    return task;
  }

  private static void failedItem(PSPublishingJob job, long referenceId) {
    IPSPublisherItemStatus status = mock(IPSPublisherItemStatus.class);
    when(status.getReferenceId()).thenReturn(referenceId);
    when(status.getState()).thenReturn(ItemState.FAILED);
    job.updateItemState(status);
  }

  private static void invokeRunEditionTasks(
      PSPublishingJob job,
      IPSEdition edition,
      IPSSite site,
      Date start,
      Date end,
      long duration)
      throws ReflectiveOperationException {
    Method method =
        PSPublishingJob.class.getDeclaredMethod(
            "runEditionTasks",
            IPSEdition.class,
            IPSSite.class,
            Date.class,
            Date.class,
            long.class);
    method.setAccessible(true);
    try {
      method.invoke(job, edition, site, start, end, duration);
    } catch (InvocationTargetException e) {
      Throwable cause = e.getCause();
      if (cause instanceof RuntimeException runtime) {
        throw runtime;
      }
      if (cause instanceof Error error) {
        throw error;
      }
      throw e;
    }
  }

  private static Object getField(Object target, String name) throws Exception {
    Field field = target.getClass().getDeclaredField(name);
    field.setAccessible(true);
    return field.get(target);
  }

  private static void setField(Object target, String name, Object value) throws Exception {
    Field field = target.getClass().getDeclaredField(name);
    field.setAccessible(true);
    field.set(target, value);
  }
}
