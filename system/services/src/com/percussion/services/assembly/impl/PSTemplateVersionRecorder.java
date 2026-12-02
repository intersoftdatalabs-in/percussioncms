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
 * Save/delete hook for assembly-template versioning (#7546, durable store #7569).
 *
 * <p>Every template save captures a {@link PSTemplateVersion} snapshot and emits a durable
 * design-lifecycle audit row (DESN-2901 create / DESN-2902 update / DESN-2903 delete) carrying the
 * actor, template identity, and revision — the "who did what to each template version" audit trail,
 * queryable today through the existing audit-log REST surface. Restores, compare endpoints, and
 * the UI history panel are follow-on slices on #7546.
 *
 * <p>Recording is strictly best-effort: any failure is swallowed (debug-logged) so template saves
 * — including package-install saves outside a request — never fail because versioning did. The
 * revision number mirrors the entity optimistic-lock version read back after flush when
 * available, {@code 1} for brand-new templates. Hibernate seeds new rows at {@code 0} and skips
 * the increment on no-op merges, so two rows can share a number; canonical gap-free per-template
 * sequencing belongs to the durable-store follow-on slice (#7546 residuals), which must not treat
 * these numbers as unique.
 */
final class PSTemplateVersionRecorder {

  static final String TEMPLATE_TYPE = "TEMPLATE";

  private static final Logger log = LogManager.getLogger(PSTemplateVersionRecorder.class);

  private PSTemplateVersionRecorder() {}

  /**
   * Capture a version snapshot for a just-saved template and emit the create/update audit row.
   *
   * @param template saved template, may be {@code null} (no-op)
   * @param savedVersion optimistic-lock version read back after flush; {@code null} or {@code < 1}
   *     records revision {@code 1}
   * @param isNew {@code true} when the save created the template row (drives DESN-2901 vs
   *     DESN-2902)
   * @return captured snapshot, or {@code null} when recording was skipped or failed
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
      emitLifecycleRow(code, actor, template.getName(), guidString(template), versionNumber);      if (template instanceof PSAssemblyTemplate concrete) {
        return PSTemplateVersion.capture(concrete, versionNumber, actor, Instant.now());
      }
      return null;
    } catch (Exception e) {
      log.debug("Template version recording skipped for save", e);
      return null;
    }
  }

  /**
   * Emit the delete audit row for a removed template.
   *
   * @param templateName template name when known, may be {@code null}
   * @param templateGuid GUID string when known, may be {@code null}
   */
  static void recordDelete(String templateName, String templateGuid) {
    try {
      emitLifecycleRow(
          DesignErrorCodes.DELETE, resolveActor(), templateName, templateGuid, null);
    } catch (Exception e) {
      log.debug("Template version recording skipped for delete", e);
    }
  }

  /**
   * Deferred save hook (#7569): capture the snapshot and audit payload now (while the request
   * user is still bound), then persist the snapshot to {@link PSTemplateVersionStore} and emit
   * the create/update audit row only after the template transaction commits. A rolled-back save
   * therefore leaves neither a version row nor an audit row. When no transaction synchronization
   * is active (unit tests, non-transactional callers) the work runs immediately.
   *
   * @param template saved template, may be {@code null} (no-op)
   * @param savedVersion optimistic-lock version read back after flush; {@code null} or {@code < 1}
   *     records revision {@code 1}
   * @param isNew {@code true} when the save created the template row (drives DESN-2901 vs
   *     DESN-2902)
   * @param store durable version store; when {@code null} the snapshot is skipped but the audit
   *     row is still emitted (slice-1 behavior) with the optimistic-lock version
   */
  static void deferSave(
      IPSAssemblyTemplate template,
      Integer savedVersion,
      boolean isNew,
      PSTemplateVersionStore store) {
    if (template == null) {
      return;
    }
    int versionNumber = (savedVersion == null || savedVersion < 1) ? 1 : savedVersion.intValue();
    String actor = resolveActor();
    String name = nameOf(template);
    String guid = guidString(template);
    PSTemplateVersion snapshot = null;
    try {
      if (template instanceof PSAssemblyTemplate concrete) {
        snapshot = PSTemplateVersion.capture(concrete, versionNumber, actor, Instant.now());
      }
    } catch (Exception e) {
      log.debug("Template version snapshot skipped for save", e);
    }
    PSTemplateVersion captured = snapshot;
    runAfterCommit(
        () -> {
          // Persist first: the audit row must carry the canonical store revision (which
          // diverges from the optimistic-lock version whenever Hibernate skips increments),
          // so history queries can reliably identify the corresponding REST revision.
          int auditRevision = versionNumber;
          if (captured != null && store != null) {
            try {
              PSTemplateVersion stored = store.saveSnapshot(captured);
              if (stored != null) {
                auditRevision = stored.getVersionNumber();
              }
            } catch (Exception e) {
              log.debug("Durable template version persist skipped for save", e);
            }
          }
          try {
            var code = isNew ? DesignErrorCodes.CREATE : DesignErrorCodes.UPDATE;
            emitLifecycleRow(code, actor, name, guid, auditRevision);
          } catch (Exception e) {
            log.debug("Template version audit skipped for save", e);
          }
        });
  }

  /**
   * Deferred delete hook (#7569): same after-commit contract as {@link #deferSave} for the
   * DESN-2903 delete audit row (deletes persist no version snapshot, only the audit row).
   *
   * @param templateName template name when known, may be {@code null}
   * @param templateGuid GUID string when known, may be {@code null}
   */
  static void deferDelete(String templateName, String templateGuid) {
    String actor = resolveActor();
    runAfterCommit(
        () -> {
          try {
            emitLifecycleRow(DesignErrorCodes.DELETE, actor, templateName, templateGuid, null);
          } catch (Exception e) {
            log.debug("Template version recording skipped for delete", e);
          }
        });
  }

  /**
   * Run {@code commitWork} after the ambient transaction commits, or immediately when no
   * transaction synchronization is active.
   */
  private static void runAfterCommit(Runnable commitWork) {
    if (!TransactionSynchronizationManager.isSynchronizationActive()) {
      commitWork.run();
      return;
    }
    TransactionSynchronizationManager.registerSynchronization(
        new TransactionSynchronization() {
          @Override
          public void afterCommit() {
            commitWork.run();
          }
        });
  }

  private static String nameOf(IPSAssemblyTemplate template) {
    try {
      String name = template.getName();
      return name == null ? "" : name;
    } catch (RuntimeException e) {
      return "";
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
