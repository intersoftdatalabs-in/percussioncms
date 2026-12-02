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
package com.percussion.services.assembly.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import org.mockito.ArgumentCaptor;
import com.intsof.percussioncms.auditlog.DefaultAuditLogService;
import com.intsof.percussioncms.auditlog.spi.ConcurrentMemoryAuditLogRepository;
import com.percussion.services.assembly.data.PSAssemblyTemplate;
import com.percussion.services.assembly.data.PSTemplateVersion;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.data.PSGuid;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * Unit coverage for the after-commit template versioning hook (#7569, parent #7546): snapshot
 * persistence plus audit emission run only after the template transaction commits (so rolled-back
 * saves leave no rows), and run immediately when no transaction synchronization is active.
 */
class PSTemplateVersionDeferTest {

  private PSTemplateVersionStore store;

  @BeforeEach
  void setUp() {
    ConcurrentMemoryAuditLogRepository.INSTANCE.clear();
    DefaultAuditLogService.Holder.resetToDefault();
    store = mock(PSTemplateVersionStore.class);
    // The store assigns the canonical revision; tests prove the audit row follows it.
    when(store.saveSnapshot(any(PSTemplateVersion.class)))
        .thenAnswer(
            invocation -> {
              PSTemplateVersion in = invocation.getArgument(0);
              return new PSTemplateVersion(
                  in.getTemplateId(),
                  in.getTemplateName(),
                  9,
                  in.getActor(),
                  in.getCapturedAt(),
                  in.getDesignXml(),
                  in.getLabel(),
                  in.getAssembler(),
                  in.getOutputFormat(),
                  in.getBindingCount(),
                  in.getSlotCount(),
                  in.getTemplateTextLength());
            });
  }

  @AfterEach
  void tearDown() {
    ConcurrentMemoryAuditLogRepository.INSTANCE.clear();
    DefaultAuditLogService.Holder.resetToDefault();
    if (TransactionSynchronizationManager.isSynchronizationActive()) {
      TransactionSynchronizationManager.clearSynchronization();
    }
  }

  @Test
  void deferSave_withoutTransaction_persistsAndAuditsImmediately() {
    PSAssemblyTemplate template = template("page-template");

    PSTemplateVersionRecorder.deferSave(template, 6, false, store);

    ArgumentCaptor<PSTemplateVersion> captor = ArgumentCaptor.forClass(PSTemplateVersion.class);
    verify(store).saveSnapshot(captor.capture());
    assertEquals(6, captor.getValue().getVersionNumber());
    assertEquals(1, ConcurrentMemoryAuditLogRepository.INSTANCE.size());
    var rec = ConcurrentMemoryAuditLogRepository.INSTANCE.findAll().get(0);
    assertEquals(2902, rec.code().numericCode());
    // Audit row carries the canonical store revision, not the optimistic-lock version.
    assertEquals("9", rec.attributes().get("version"));
  }

  @Test
  void deferSave_nullStoreStillEmitsAuditRow() {
    PSAssemblyTemplate template = template("page-template");

    PSTemplateVersionRecorder.deferSave(template, null, true, null);

    assertEquals(1, ConcurrentMemoryAuditLogRepository.INSTANCE.size());
    var rec = ConcurrentMemoryAuditLogRepository.INSTANCE.findAll().get(0);
    assertEquals(2901, rec.code().numericCode());
    assertEquals("1", rec.attributes().get("version"));
  }

  @Test
  void deferSave_withActiveSynchronization_runsOnlyAfterCommit() {
    TransactionSynchronizationManager.initSynchronization();
    try {
      PSAssemblyTemplate template = template("page-template");

      PSTemplateVersionRecorder.deferSave(template, 6, false, store);

      assertTrue(ConcurrentMemoryAuditLogRepository.INSTANCE.findAll().isEmpty());
      verify(store, never()).saveSnapshot(any(PSTemplateVersion.class));

      TransactionSynchronizationManager.getSynchronizations()
          .forEach(sync -> sync.afterCommit());

      verify(store).saveSnapshot(any(PSTemplateVersion.class));
      assertEquals(1, ConcurrentMemoryAuditLogRepository.INSTANCE.size());
      var rec = ConcurrentMemoryAuditLogRepository.INSTANCE.findAll().get(0);
      assertEquals(2902, rec.code().numericCode());
      assertEquals("9", rec.attributes().get("version"));
    } finally {
      TransactionSynchronizationManager.clearSynchronization();
    }
  }

  @Test
  void deferDelete_withoutTransaction_emitsDeleteRowImmediately() {
    PSTemplateVersionRecorder.deferDelete("page-template", "guid-1");

    assertEquals(1, ConcurrentMemoryAuditLogRepository.INSTANCE.size());
    var rec = ConcurrentMemoryAuditLogRepository.INSTANCE.findAll().get(0);
    assertEquals(2903, rec.code().numericCode());
  }

  @Test
  void deferDelete_withActiveSynchronization_runsOnlyAfterCommit() {
    TransactionSynchronizationManager.initSynchronization();
    try {
      PSTemplateVersionRecorder.deferDelete("page-template", "guid-1");

      assertTrue(ConcurrentMemoryAuditLogRepository.INSTANCE.findAll().isEmpty());

      TransactionSynchronizationManager.getSynchronizations()
          .forEach(sync -> sync.afterCommit());

      assertEquals(1, ConcurrentMemoryAuditLogRepository.INSTANCE.size());
      var rec = ConcurrentMemoryAuditLogRepository.INSTANCE.findAll().get(0);
      assertEquals(2903, rec.code().numericCode());
    } finally {
      TransactionSynchronizationManager.clearSynchronization();
    }
  }

  private static PSAssemblyTemplate template(String name) {
    PSAssemblyTemplate template = new PSAssemblyTemplate();
    template.setGUID(new PSGuid(PSTypeEnum.TEMPLATE, 1003L));
    template.setName(name);
    template.setAssembler("velocity");
    return template;
  }
}
