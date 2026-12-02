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
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.intsof.percussioncms.auditlog.DefaultAuditLogService;
import com.intsof.percussioncms.auditlog.spi.ConcurrentMemoryAuditLogRepository;
import com.percussion.services.assembly.IPSAssemblyTemplate;
import com.percussion.services.assembly.data.PSAssemblyTemplate;
import com.percussion.services.assembly.data.PSTemplateVersion;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.data.PSGuid;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * Unit coverage for the template versioning save/delete hook (#7546): snapshots are captured,
 * durable DESN lifecycle rows carry actor + revision, recording never throws, and the save-path
 * version helpers read the managed copy first.
 */
class PSTemplateVersionRecorderTest {

  @BeforeEach
  void setUp() {
    ConcurrentMemoryAuditLogRepository.INSTANCE.clear();
    DefaultAuditLogService.Holder.resetToDefault();
  }

  @AfterEach
  void tearDown() {
    ConcurrentMemoryAuditLogRepository.INSTANCE.clear();
    DefaultAuditLogService.Holder.resetToDefault();
  }

  @Test
  void recordSave_updateEmitsDesn2902WithVersionAndSnapshot() {
    PSAssemblyTemplate template = template("page-template");
    template.setVersion(5);

    var snapshot = PSTemplateVersionRecorder.recordSave(template, 6, false);

    assertTrue(snapshot != null);
    assertEquals(6, snapshot.getVersionNumber());
    assertEquals("unknown", snapshot.getActor());
    assertEquals(1, ConcurrentMemoryAuditLogRepository.INSTANCE.size());
    var rec = ConcurrentMemoryAuditLogRepository.INSTANCE.findAll().get(0);
    assertEquals(2902, rec.code().numericCode());
    assertEquals("DESN", rec.code().module().code());
    assertEquals("unknown", rec.actor().orElse(""));
    assertEquals("6", rec.attributes().get("version"));
    assertEquals("page-template", rec.attributes().get("name"));
    assertEquals("TEMPLATE", rec.attributes().get("type"));
  }

  @Test
  void recordSave_createEmitsDesn2901AndDefaultsRevisionToOne() {
    PSAssemblyTemplate template = template("new-template");

    var snapshot = PSTemplateVersionRecorder.recordSave(template, null, true);

    assertTrue(snapshot != null);
    assertEquals(1, snapshot.getVersionNumber());
    assertEquals(1, ConcurrentMemoryAuditLogRepository.INSTANCE.size());
    assertEquals(
        2901,
        ConcurrentMemoryAuditLogRepository.INSTANCE.findAll().get(0).code().numericCode());
  }

  @Test
  void recordSave_nullTemplateIsNoOp() {
    assertNull(PSTemplateVersionRecorder.recordSave(null, 1, false));
    assertEquals(0, ConcurrentMemoryAuditLogRepository.INSTANCE.size());
  }

  @Test
  void recordDelete_emitsDesn2903() {
    PSTemplateVersionRecorder.recordDelete("gone-template", "TEMPLATE-42-0");

    assertEquals(1, ConcurrentMemoryAuditLogRepository.INSTANCE.size());
    var rec = ConcurrentMemoryAuditLogRepository.INSTANCE.findAll().get(0);
    assertEquals(2903, rec.code().numericCode());
    assertEquals("gone-template", rec.attributes().get("name"));
  }

  @Test
  void resolveActor_fallsBackToNullOutsideRequest() {
    // No request bound on a unit-test thread: recorder maps this to "unknown", never throws.
    assertNull(PSTemplateVersionRecorder.resolveActor());
  }

  @Test
  void isNewTemplate_readsOptimisticLockVersion() {
    PSAssemblyTemplate fresh = template("fresh");
    PSAssemblyTemplate existing = template("existing");
    existing.setVersion(4);

    assertTrue(PSAssemblyService.isNewTemplate(fresh));
    assertFalse(PSAssemblyService.isNewTemplate(existing));
    assertFalse(
        PSAssemblyService.isNewTemplate(Mockito.mock(IPSAssemblyTemplate.class)));
  }

  @Test
  void savedVersion_prefersManagedCopy() {
    PSAssemblyTemplate preSave = template("t");
    preSave.setVersion(5);
    PSAssemblyTemplate managed = template("t");
    managed.setVersion(6);
    PSAssemblyTemplate unversioned = template("t");

    assertEquals(6, PSAssemblyService.savedVersion(managed, preSave));
    assertEquals(5, PSAssemblyService.savedVersion(unversioned, preSave));
    assertNull(PSAssemblyService.savedVersion(unversioned, unversioned));
  }

  @Test
  void recordSave_persistsAndAuditsCanonicalRevision() {
    PSTemplateVersionStore store = Mockito.mock(PSTemplateVersionStore.class);
    PSTemplateVersion canonical =
        new PSTemplateVersion(
            1003L,
            "page-template",
            4,
            "admin",
            "2026-12-02T00:00:00Z",
            "<assembly-template/>",
            "label",
            "velocity",
            "HTML",
            0,
            0,
            0);
    Mockito.when(store.save(Mockito.any(PSTemplateVersion.class))).thenReturn(canonical);
    PSTemplateVersionStore.Holder.set(store);
    try {
      PSAssemblyTemplate template = template("page-template");

      var snapshot = PSTemplateVersionRecorder.recordSave(template, 6, false);

      // The returned snapshot keeps the optimistic-lock mirror revision; the durable write and
      // the audit row (emitted immediately — no TX on a unit-test thread) use the canonical one.
      assertTrue(snapshot != null);
      assertEquals(6, snapshot.getVersionNumber());
      Mockito.verify(store).save(Mockito.any(PSTemplateVersion.class));
      assertEquals(1, ConcurrentMemoryAuditLogRepository.INSTANCE.size());
      assertEquals(
          "4",
          ConcurrentMemoryAuditLogRepository.INSTANCE.findAll().get(0).attributes().get("version"));
    } finally {
      PSTemplateVersionStore.Holder.clear();
    }
  }

  @Test
  void recordSave_storeFailureFallsBackToMirrorRevision() {
    PSTemplateVersionStore store = Mockito.mock(PSTemplateVersionStore.class);
    Mockito.when(store.save(Mockito.any(PSTemplateVersion.class)))
        .thenThrow(new RuntimeException("store down"));
    PSTemplateVersionStore.Holder.set(store);
    try {
      PSAssemblyTemplate template = template("page-template");

      var snapshot = PSTemplateVersionRecorder.recordSave(template, 6, false);

      assertTrue(snapshot != null);
      assertEquals(6, snapshot.getVersionNumber());
      assertEquals(1, ConcurrentMemoryAuditLogRepository.INSTANCE.size());
      assertEquals(
          "6",
          ConcurrentMemoryAuditLogRepository.INSTANCE.findAll().get(0).attributes().get("version"));
    } finally {
      PSTemplateVersionStore.Holder.clear();
    }
  }

  @Test
  void recordSave_defersPersistenceAndAuditUntilCommitWhenSynchronized() {
    PSTemplateVersionStore store = Mockito.mock(PSTemplateVersionStore.class);
    PSTemplateVersion canonical =
        new PSTemplateVersion(
            1003L,
            "page-template",
            4,
            "admin",
            "2026-12-02T00:00:00Z",
            "<assembly-template/>",
            "label",
            "velocity",
            "HTML",
            0,
            0,
            0);
    Mockito.when(store.save(Mockito.any(PSTemplateVersion.class))).thenReturn(canonical);
    PSTemplateVersionStore.Holder.set(store);
    TransactionSynchronizationManager.initSynchronization();
    try {
      PSAssemblyTemplate template = template("page-template");

      var snapshot = PSTemplateVersionRecorder.recordSave(template, 6, false);

      assertTrue(snapshot != null);
      assertEquals(6, snapshot.getVersionNumber());
      // Rolled-back-save safety: nothing persisted or emitted until the transaction commits.
      Mockito.verify(store, Mockito.never()).save(Mockito.any(PSTemplateVersion.class));
      assertEquals(0, ConcurrentMemoryAuditLogRepository.INSTANCE.size());
      for (var synchronization : TransactionSynchronizationManager.getSynchronizations()) {
        synchronization.afterCommit();
      }
      Mockito.verify(store).save(Mockito.any(PSTemplateVersion.class));
      assertEquals(1, ConcurrentMemoryAuditLogRepository.INSTANCE.size());
      assertEquals(
          "4",
          ConcurrentMemoryAuditLogRepository.INSTANCE.findAll().get(0).attributes().get("version"));
    } finally {
      TransactionSynchronizationManager.clearSynchronization();
      PSTemplateVersionStore.Holder.clear();
    }
  }

  @Test
  void recordSave_storeFailureAfterCommitIsIsolated() {
    PSTemplateVersionStore store = Mockito.mock(PSTemplateVersionStore.class);
    Mockito.when(store.save(Mockito.any(PSTemplateVersion.class)))
        .thenThrow(new RuntimeException("store down"));
    PSTemplateVersionStore.Holder.set(store);
    TransactionSynchronizationManager.initSynchronization();
    try {
      PSAssemblyTemplate template = template("page-template");
      PSTemplateVersionRecorder.recordSave(template, 6, false);

      // The after-commit callback must swallow store failures: no throw, and the lifecycle
      // audit row still lands with the mirror revision.
      for (var synchronization : TransactionSynchronizationManager.getSynchronizations()) {
        synchronization.afterCommit();
      }
      assertEquals(1, ConcurrentMemoryAuditLogRepository.INSTANCE.size());
      assertEquals(
          "6",
          ConcurrentMemoryAuditLogRepository.INSTANCE.findAll().get(0).attributes().get("version"));
    } finally {
      TransactionSynchronizationManager.clearSynchronization();
      PSTemplateVersionStore.Holder.clear();
    }
  }

  @Test
  void recordDelete_defersAuditUntilCommitWhenSynchronized() {
    TransactionSynchronizationManager.initSynchronization();
    try {
      PSTemplateVersionRecorder.recordDelete("gone-template", "TEMPLATE-42-0");

      assertEquals(0, ConcurrentMemoryAuditLogRepository.INSTANCE.size());
      for (var synchronization : TransactionSynchronizationManager.getSynchronizations()) {
        synchronization.afterCommit();
      }
      assertEquals(1, ConcurrentMemoryAuditLogRepository.INSTANCE.size());
      assertEquals(
          2903,
          ConcurrentMemoryAuditLogRepository.INSTANCE.findAll().get(0).code().numericCode());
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
