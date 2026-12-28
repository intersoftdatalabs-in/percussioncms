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
package com.percussion.workflow.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.maintenance.service.IPSMaintenanceManager;
import com.percussion.services.workflow.IPSWorkflowService;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.mockito.InOrder;

/**
 * Hermetic tests for {@link PSWorkflowCacheBuilder} (Batch G, #9327). Both collaborators are
 * Mockito mocks; the background-thread path is synchronized with latches instead of sleeps.
 */
class PSWorkflowCacheBuilderTest {

  @Test
  void processIdIsBuilderClassName() {
    var builder = new PSWorkflowCacheBuilder(mock(IPSWorkflowService.class), mock(IPSMaintenanceManager.class));
    assertEquals(PSWorkflowCacheBuilder.class.getName(), builder.getProcessId());
  }

  @Test
  void runWarmsCacheBetweenStartingAndCompleted() {
    var workflowService = mock(IPSWorkflowService.class);
    var maintenance = mock(IPSMaintenanceManager.class);
    when(workflowService.findWorkflowsByName("")).thenReturn(List.of());
    var builder = new PSWorkflowCacheBuilder(workflowService, maintenance);

    builder.run();

    InOrder order = inOrder(maintenance, workflowService);
    order.verify(maintenance).startingWork(builder);
    order.verify(workflowService).findWorkflowsByName("");
    order.verify(maintenance).workCompleted(builder);
    verify(maintenance, never()).workFailed(any());
  }

  @Test
  void runReportsFailureWhenCacheWarmThrows() {
    var workflowService = mock(IPSWorkflowService.class);
    var maintenance = mock(IPSMaintenanceManager.class);
    when(workflowService.findWorkflowsByName(""))
        .thenThrow(new RuntimeException("cache backend down"));
    var builder = new PSWorkflowCacheBuilder(workflowService, maintenance);

    builder.run();

    InOrder order = inOrder(maintenance, workflowService);
    order.verify(maintenance).startingWork(builder);
    order.verify(workflowService).findWorkflowsByName("");
    order.verify(maintenance).workFailed(builder);
    verify(maintenance, never()).workCompleted(any());
  }

  @Test
  void buildWorkflowCacheRunsAsynchronouslyAndCompletes() throws Exception {
    var workflowService = mock(IPSWorkflowService.class);
    var maintenance = mock(IPSMaintenanceManager.class);
    var completed = new CountDownLatch(1);
    when(workflowService.findWorkflowsByName("")).thenReturn(List.of());
    doAnswer(
            invocation -> {
              completed.countDown();
              return null;
            })
        .when(maintenance)
        .workCompleted(any());
    var builder = new PSWorkflowCacheBuilder(workflowService, maintenance);

    builder.buildWorkflowCache();

    assertTrue(completed.await(10, TimeUnit.SECONDS), "background cache build did not complete");
    verify(workflowService).findWorkflowsByName("");
    verify(maintenance).startingWork(builder);
  }
}
