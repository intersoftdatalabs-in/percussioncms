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

import com.intsof.percussioncms.auditlog.AuditContext;
import com.intsof.percussioncms.auditlog.AuditOutcome;
import com.intsof.percussioncms.auditlog.codes.DesignErrorCodes;
import com.percussion.services.assembly.IPSAssemblyTemplate;
import com.percussion.services.assembly.data.PSAssemblyTemplate;
import com.percussion.services.assembly.data.PSTemplateVersion;
import com.percussion.services.audit.PSSystemAuditLogger;
import com.percussion.webservices.PSWebserviceUtils;
import java.time.Instant;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * Save/delete hook for assembly-template versioning (#7546, #7569).
 *
 * <p>Every template save captures a {@link PSTemplateVersion} snapshot, persists it to the durable
 * version store ({@code PSX_TEMPLATE_VERSIONS} via {@link PSTemplateVersionStore}, canonical
 * gap-free per-template revisions assigned max + 1), and emits a durable design-lifecycle audit
 * row (DESN-2901 create / DESN-2902 update / DESN-2903 delete) carrying the actor, template
 * identity, and revision — the "who did what to each template version" audit trail, queryable
 * through the existing audit-log REST surface and the template-version REST surface (#7569).
 * Restore and compare endpoints plus the UI history panel build on the store.
 *
 * <p>Recording is strictly best-effort: any failure is swallowed (debug-logged) so template saves
 * — including package-install saves outside a request — never fail because versioning did. Store
 * writes run in their own transaction ({@code PROPAGATION_REQUIRED}) and audit rows
 * are emitted after the save transaction commits, so a store failure can never poison the save and a rolled-back save leaves neither a version row nor an audit row
 * (Codex P2 on PR #7568). Without an active transaction (unit tests, tooling) both happen
 * immediately. When the store is unavailable (no Spring wiring) the snapshot still returns with
 * the optimistic-lock mirror revision and the audit row carries that number.
 */
final class PSTemplateVersionRecorder {

  static final String TEMPLATE_TYPE = "TEMPLATE";

  private static final Logger log = LogManager.getLogger(PSTemplateVersionRecorder.class);

  private PSTemplateVersionRecorder() {}

  /**
   * Capture a version snapshot for a just-saved template; the durable-store write and the
   * create/update audit row happen after commit when a transaction is active, immediately
   * otherwise.
   *
   * @param template saved template, may be {@code null} (no-op)
   * @param savedVersion optimistic-lock version read back after flush; {@code null} or {@code < 1}
   *     records revision {@code 1} when the store is unavailable
   * @param isNew {@code true} when the save created the template row (drives DESN-2901 vs
   *     DESN-2902)
   * @return captured snapshot (store-assigned canonical revision once the commit callback runs),
   *     or {@code null} when recording was skipped or failed
   */
  static PSTemplateVersion recordSave(
      IPSAssemblyTemplate template, Integer savedVersion, boolean isNew) {
    if (template == null) {
      return null;
    }
    try {
      int versionNumber =
          (savedVersion == null || savedVersion < 1) ? 1 : savedVersion.intValue();
      String actor = resolveActor();
      var code = isNew ? DesignErrorCodes.CREATE : DesignErrorCodes.UPDATE;
      String name = template.getName();
      String guid = guidString(template);
      PSTemplateVersion snapshot = null;
      if (template instanceof PSAssemblyTemplate concrete) {
        snapshot = PSTemplateVersion.capture(concrete, versionNumber, actor, Instant.now());
      }
      scheduleSaveAndAudit(code, actor, name, guid, snapshot, versionNumber);
      return snapshot;
    } catch (Exception e) {
      log.debug("Template version recording skipped for save", e);
      return null;
    }
  }

  /**
   * Emit the delete audit row for a removed template (after commit when a transaction is active).
   *
   * @param templateName template name when known, may be {@code null}
   * @param templateGuid GUID string when known, may be {@code null}
   */
  static void recordDelete(String templateName, String templateGuid) {
    try {
      scheduleSaveAndAudit(
          DesignErrorCodes.DELETE, resolveActor(), templateName, templateGuid, null, null);
    } catch (Exception e) {
      log.debug("Template version recording skipped for delete", e);
    }
  }

  /**
   * Best-effort current operator: thread-bound request user when a request is active (template
   * editor saves), {@code null} otherwise (package install, background jobs). Callers map blank to
   * {@code "unknown"}.
   *
   * @return user name, or {@code null} when no request user is bound
   */
  static String resolveActor() {
    try {
      return PSWebserviceUtils.getUserName();
    } catch (Exception e) {
      return null;
    }
  }

  /**
   * Persist the snapshot and emit the lifecycle audit row: after commit when a transaction is
   * active, immediately otherwise. The store write runs in its own transaction (see {@code
   * PSTemplateVersionStore}) so a store failure can never mark the save transaction
   * rollback-only — recording stays best-effort.
   *
   * @param mirrorRevision fallback revision for the audit row when no snapshot was captured
   *     (non-template saves) or the store is unavailable; may be {@code null} (deletes carry no
   *     revision)
   */
  private static void scheduleSaveAndAudit(
      DesignErrorCodes code,
      String actor,
      String name,
      String guid,
      PSTemplateVersion snapshot,
      Integer mirrorRevision) {
    if (!TransactionSynchronizationManager.isSynchronizationActive()) {
      persistAndAudit(code, actor, name, guid, snapshot, mirrorRevision);
      return;
    }
    TransactionSynchronizationManager.registerSynchronization(
        new TransactionSynchronization() {
          @Override
          public void afterCommit() {
            try {
              persistAndAudit(code, actor, name, guid, snapshot, mirrorRevision);
            } catch (Exception e) {
              log.debug("Template version save/audit skipped after commit", e);
            }
          }
        });
  }

  /**
   * Persist the snapshot to the durable store (canonical revision when available, mirror
   * otherwise) and emit the lifecycle audit row with that revision. Never throws.
   */
  private static void persistAndAudit(
      DesignErrorCodes code,
      String actor,
      String name,
      String guid,
      PSTemplateVersion snapshot,
      Integer mirrorRevision) {
    Integer revision = mirrorRevision;
    if (snapshot != null) {
      PSTemplateVersion canonical = persistSnapshot(snapshot);
      if (canonical != null) {
        revision = canonical.getVersionNumber();
      }
    }
    try {
      emitLifecycleRow(code, actor, name, guid, revision);
    } catch (Exception e) {
      log.debug("Template version audit emission skipped", e);
    }
  }

  /**
   * Persist a snapshot to the durable store, assigning the canonical gap-free revision.
   * Best-effort: returns the original snapshot untouched when the store is unavailable or the
   * write fails.
   */
  private static PSTemplateVersion persistSnapshot(PSTemplateVersion snapshot) {
    PSTemplateVersionStore store = PSTemplateVersionStore.current();
    if (store == null) {
      return snapshot;
    }
    try {
      return store.save(snapshot);
    } catch (Exception e) {
      log.debug("Durable template version store save skipped", e);
      return snapshot;
    }
  }

  private static void emitLifecycleRow(
      DesignErrorCodes code,
      String actor,
      String name,
      String guid,
      Integer versionNumber) {
    String actorName = (actor == null || actor.isBlank()) ? "unknown" : actor.trim();
    String type = TEMPLATE_TYPE;
    String templateName = name == null ? "" : name;
    String guidString = guid == null ? "" : guid;
    var context =
        AuditContext.builder()
            .actor(actorName)
            .target(guidString.isEmpty() ? type : guidString)
            .attribute("type", type)
            .attribute("name", templateName);
    if (versionNumber != null) {
      context.attribute("version", String.valueOf(versionNumber));
    }
    PSSystemAuditLogger.log(
        code, context.build(), AuditOutcome.SUCCESS, type, templateName, guidString);
  }

  private static String guidString(IPSAssemblyTemplate template) {
    try {
      var guid = template.getGUID();
      return guid == null ? "" : guid.toString();
    } catch (RuntimeException e) {
      return "";
    }
  }
}
