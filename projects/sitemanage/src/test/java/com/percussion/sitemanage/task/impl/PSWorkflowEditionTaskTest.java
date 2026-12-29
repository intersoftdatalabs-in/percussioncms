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

package com.percussion.sitemanage.task.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

import com.percussion.rx.publisher.IPSEditionTask;
import com.percussion.services.legacy.IPSCmsObjectMgr;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.Mock;
import org.mockito.MockitoAnnotations;

/**
 * Hermetic restoration of the {@code Disabled} stub (#9282 Batch E): {@link
 * PSWorkflowEditionTask} identity and post-edition date routing. Published ids get post date set
 * and start date cleared; unpublished ids get expiry cleared; empty buckets must not touch the
 * CMS object manager. Concurrency demotion is pinned by {@code
 * PSWorkflowEditionTaskConcurrencyTest}.
 */
@Tag("UnitTest")
class PSWorkflowEditionTaskTest {

  @Mock private IPSCmsObjectMgr cmsObjectManager;

  private PSWorkflowEditionTask task;

  @BeforeEach
  void setUp() {
    MockitoAnnotations.openMocks(this);
    task = new PSWorkflowEditionTask();
    task.setCmsObjectManager(cmsObjectManager);
  }

  @Test
  void taskRunsAsPostEditionTask() {
    assertEquals(IPSEditionTask.TaskType.POSTEDITION, task.getType());
  }

  @Test
  void publishedIdsSetPostDateAndClearStartDateUnpublishedIdsClearExpiry() throws Exception {
    task.updateContentDatesAfterWorkflow(7L, Set.of(101, 102), Set.of(201));

    verify(cmsObjectManager).setPostDate(Set.of(101, 102));
    verify(cmsObjectManager).clearStartDate(Set.of(101, 102));
    verify(cmsObjectManager).clearExpiryDate(Set.of(201));
  }

  @Test
  void emptyBucketsNeverTouchCmsObjectManager() throws Exception {
    task.updateContentDatesAfterWorkflow(8L, Set.of(), Set.of());

    verify(cmsObjectManager, never()).setPostDate(org.mockito.ArgumentMatchers.anyCollection());
    verify(cmsObjectManager, never()).clearStartDate(org.mockito.ArgumentMatchers.anyCollection());
    verify(cmsObjectManager, never()).clearExpiryDate(org.mockito.ArgumentMatchers.anyCollection());
  }

  @Test
  void onlyPublishedBucketSkipsExpiryClear() throws Exception {
    task.updateContentDatesAfterWorkflow(9L, Set.of(301), Set.of());

    verify(cmsObjectManager).setPostDate(Set.of(301));
    verify(cmsObjectManager).clearStartDate(Set.of(301));
    verify(cmsObjectManager, never()).clearExpiryDate(org.mockito.ArgumentMatchers.anyCollection());
  }

  @Test
  void onlyUnpublishedBucketSkipsPostAndStartUpdates() throws Exception {
    task.updateContentDatesAfterWorkflow(10L, Set.of(), Set.of(401));

    verify(cmsObjectManager, never()).setPostDate(org.mockito.ArgumentMatchers.anyCollection());
    verify(cmsObjectManager, never()).clearStartDate(org.mockito.ArgumentMatchers.anyCollection());
    verify(cmsObjectManager).clearExpiryDate(Set.of(401));
  }
}
