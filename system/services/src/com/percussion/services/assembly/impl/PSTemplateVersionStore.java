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

import com.percussion.server.PSServer;
import com.percussion.services.assembly.data.PSTemplateVersion;
import com.percussion.services.assembly.data.PSTemplateVersionRecord;
import com.percussion.system.utils.PSBaseBean;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import jakarta.persistence.TypedQuery;
import java.util.List;
import java.util.Locale;
import java.util.NoSuchElementException;
import java.util.Objects;
import java.util.Optional;
import java.util.Properties;
import java.util.UUID;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.hibernate.Session;
import org.springframework.beans.factory.InitializingBean;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Durable version store for assembly templates (#7569, parent #7546).
 *
 * <p>Slice 1 (#7568) captured in-memory {@link PSTemplateVersion} snapshots keyed by the entity
 * optimistic-lock {@code @Version} — which Hibernate seeds at {@code 0}, skips on no-op merges,
 * and can therefore repeat across saves. This store persists one {@link
 * PSTemplateVersionRecord} row per saved revision ({@code PSX_TEMPLATE_VERSION}) and assigns the
 * canonical gap-free per-template {@code REVISION} ({@code MAX(REVISION)+1}) at save time, so
 * history survives restarts independently of the audit log and compare/restore endpoints have a
 * stable revision axis.
 *
 * <p>Writes run in {@link TransactionDefinition#PROPAGATION_REQUIRES_NEW} (same pattern as {@code
 * PSSystemAuditLogRepository}) so the store can persist from an {@code afterCommit} hook without
 * joining the committing transaction. Callers must invoke saves only after the template
 * transaction commits — persisting inside the save transaction would leave phantom rows when it
 * rolls back. Retention keeps the latest {@value #DEFAULT_RETENTION_COUNT} revisions per
 * template ({@code server.properties} {@value #PROP_RETENTION_COUNT}; {@code <= 0} keeps all).
 */
@PSBaseBean("sys_templateVersionStore")
public class PSTemplateVersionStore implements InitializingBean {

  private static final Logger log = LogManager.getLogger(PSTemplateVersionStore.class);

  /** {@code server.properties} key for per-template revision retention count. */
  public static final String PROP_RETENTION_COUNT = "templateVersionRetentionCount";

  /** Default revisions kept per template when the property is absent or unparsable. */
  public static final int DEFAULT_RETENTION_COUNT = 25;

  /** Sanity upper bound so a misconfigured huge value cannot wipe history. */
  public static final int MAX_RETENTION_COUNT = 1000;

  /** Server-side clamp for history page size. */
  public static final int MAX_PAGE_SIZE = 500;

  @PersistenceContext private EntityManager entityManager;

  private TransactionTemplate writeTransactionTemplate;
  private TransactionTemplate readTransactionTemplate;

  private int retentionCount = DEFAULT_RETENTION_COUNT;

  @Autowired
  public void setTransactionManager(PlatformTransactionManager transactionManager) {
    Objects.requireNonNull(transactionManager, "transactionManager");
    TransactionTemplate write = new TransactionTemplate(transactionManager);
    write.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    TransactionTemplate read = new TransactionTemplate(transactionManager);
    read.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRED);
    read.setReadOnly(true);
    this.writeTransactionTemplate = write;
    this.readTransactionTemplate = read;
  }

  /** Package-visible for unit tests. */
  void setEntityManager(EntityManager entityManager) {
    this.entityManager = entityManager;
  }

  /** Package-visible for unit tests / explicit wiring. */
  void setRetentionCount(int retentionCount) {
    this.retentionCount = retentionCount;
  }

  /**
   * Resolves {@link #PROP_RETENTION_COUNT} from server properties (or supplied props). Missing,
   * blank, or unparsable values fall back to {@link #DEFAULT_RETENTION_COUNT}; values above
   * {@link #MAX_RETENTION_COUNT} are capped.
   */
  public static int resolveRetentionCount(Properties props) {
    Properties source = props;
    if (source == null) {
      try {
        source = PSServer.getServerProps();
      } catch (RuntimeException e) {
        return DEFAULT_RETENTION_COUNT;
      }
    }
    if (source == null) {
      return DEFAULT_RETENTION_COUNT;
    }
    String raw = source.getProperty(PROP_RETENTION_COUNT);
    if (raw == null || raw.isBlank()) {
      return DEFAULT_RETENTION_COUNT;
    }
    try {
      int value = Integer.parseInt(raw.trim());
      if (value <= 0) {
        return value;
      }
      return Math.min(value, MAX_RETENTION_COUNT);
    } catch (NumberFormatException e) {
      return DEFAULT_RETENTION_COUNT;
    }
  }

  @Override
  public void afterPropertiesSet() {
    Objects.requireNonNull(writeTransactionTemplate, "writeTransactionTemplate");
    Objects.requireNonNull(readTransactionTemplate, "readTransactionTemplate");
    Objects.requireNonNull(entityManager, "entityManager");
    this.retentionCount = resolveRetentionCount(null);
    log.info(
        "Template version store ready (PSX_TEMPLATE_VERSION, retentionCount={})", retentionCount);
  }

  /**
   * Persist a captured snapshot, assigning the canonical per-template revision.
   *
   * <p>Retries once when the write fails: two concurrent saves can read the same
   * {@code MAX(REVISION)} and collide on the unique constraint, in which case the second attempt
   * recomputes the maximum and allocates the next free revision instead of permanently losing a
   * snapshot. The retry runs in a fresh transaction (the failed attempt always rolls back), so a
   * successful retry persists exactly one row.
   *
   * @param snapshot captured version snapshot; its {@code templateId} must be positive
   * @return snapshot view carrying the assigned canonical revision, never {@code null}
   * @throws IllegalArgumentException when the snapshot is {@code null} or has no template id
   */
  public PSTemplateVersion saveSnapshot(PSTemplateVersion snapshot) {
    Objects.requireNonNull(snapshot, "snapshot");
    if (snapshot.getTemplateId() <= 0) {
      throw new IllegalArgumentException("snapshot has no template id");
    }
    Objects.requireNonNull(writeTransactionTemplate, "writeTransactionTemplate");
    RuntimeException lastFailure = null;
    for (int attempt = 1; attempt <= 2; attempt++) {
      try {
        return writeTransactionTemplate.execute(
            status -> {
              TypedQuery<Integer> maxQuery =
                  entityManager.createQuery(
                      "SELECT COALESCE(MAX(r.revision), 0) FROM PSTemplateVersionRecord r"
                          + " WHERE r.templateId = :templateId",
                      Integer.class);
              maxQuery.setParameter("templateId", snapshot.getTemplateId());
              Integer max = maxQuery.getSingleResult();
              int revision = (max == null ? 0 : max) + 1;
              PSTemplateVersionRecord record =
                  new PSTemplateVersionRecord(UUID.randomUUID().toString(), snapshot, revision);
              entityManager.persist(record);
              entityManager.flush();
              enforceRetention(snapshot.getTemplateId(), revision);
              return record.toSnapshot();
            });
      } catch (RuntimeException e) {
        lastFailure = e;
        log.debug("Template version persist attempt {} failed, retrying once", attempt, e);
      }
    }
    throw lastFailure;
  }

  /**
   * List stored revisions for one template, newest first.
   *
   * @param templateId template row id
   * @param offset zero-based offset into the newest-first sequence (negative treated as 0)
   * @param limit page size (clamped to {@value #MAX_PAGE_SIZE}; non-positive returns empty)
   * @return snapshots newest first, never {@code null}
   */
  public List<PSTemplateVersion> listVersions(long templateId, int offset, int limit) {
    Objects.requireNonNull(readTransactionTemplate, "readTransactionTemplate");
    if (limit <= 0) {
      return List.of();
    }
    int safeOffset = Math.max(0, offset);
    int safeLimit = Math.min(limit, MAX_PAGE_SIZE);
    return readTransactionTemplate.execute(
        status -> {
          TypedQuery<PSTemplateVersionRecord> query =
              entityManager.createQuery(
                  "SELECT r FROM PSTemplateVersionRecord r WHERE r.templateId = :templateId"
                      + " ORDER BY r.revision DESC",
                  PSTemplateVersionRecord.class);
          query.setParameter("templateId", templateId);
          query.setFirstResult(safeOffset);
          query.setMaxResults(safeLimit);
          return query.getResultList().stream().map(PSTemplateVersionRecord::toSnapshot).toList();
        });
  }

  /**
   * Count stored revisions for one template.
   */
  public long countVersions(long templateId) {
    Objects.requireNonNull(readTransactionTemplate, "readTransactionTemplate");
    Long count =
        readTransactionTemplate.execute(
            status -> {
              TypedQuery<Long> query =
                  entityManager.createQuery(
                      "SELECT COUNT(r) FROM PSTemplateVersionRecord r"
                          + " WHERE r.templateId = :templateId",
                      Long.class);
              query.setParameter("templateId", templateId);
              return query.getSingleResult();
            });
    return count == null ? 0L : count;
  }

  /**
   * Load one stored revision.
   *
   * @return snapshot, or empty when that revision was never stored (or was purged by retention)
   */
  public Optional<PSTemplateVersion> findVersion(long templateId, int revision) {
    Objects.requireNonNull(readTransactionTemplate, "readTransactionTemplate");
    return readTransactionTemplate.execute(
        status -> {
          TypedQuery<PSTemplateVersionRecord> query =
              entityManager.createQuery(
                  "SELECT r FROM PSTemplateVersionRecord r"
                      + " WHERE r.templateId = :templateId AND r.revision = :revision",
                  PSTemplateVersionRecord.class);
          query.setParameter("templateId", templateId);
          query.setParameter("revision", revision);
          return query.getResultList().stream()
              .findFirst()
              .map(PSTemplateVersionRecord::toSnapshot);
        });
  }

  /**
   * Field-level change notes between two stored revisions of one template.
   *
   * @throws NoSuchElementException when either revision is not stored
   */
  public List<String> compare(long templateId, int fromRevision, int toRevision) {
    PSTemplateVersion from =
        findVersion(templateId, fromRevision)
            .orElseThrow(
                () ->
                    new NoSuchElementException(
                        "template version not stored: templateId="
                            + templateId
                            + " revision="
                            + fromRevision));
    PSTemplateVersion to =
        findVersion(templateId, toRevision)
            .orElseThrow(
                () ->
                    new NoSuchElementException(
                        "template version not stored: templateId="
                            + templateId
                            + " revision="
                            + toRevision));
    return to.summarizeChangesSince(from);
  }

  /**
   * Delete revisions older than the newest {@code keepLatest} for one template.
   *
   * @param keepLatest number of newest revisions to keep; {@code <= 0} deletes all rows
   * @return number of deleted rows
   */
  public int purgeOldVersions(long templateId, int keepLatest) {
    Objects.requireNonNull(writeTransactionTemplate, "writeTransactionTemplate");
    Integer deleted =
        writeTransactionTemplate.execute(
            status -> {
              if (keepLatest <= 0) {
                return entityManager
                    .unwrap(Session.class)
                    .createMutationQuery(
                        "DELETE FROM PSTemplateVersionRecord r WHERE r.templateId = :templateId")
                    .setParameter("templateId", templateId)
                    .executeUpdate();
              }
              TypedQuery<Integer> maxQuery =
                  entityManager.createQuery(
                      "SELECT COALESCE(MAX(r.revision), 0) FROM PSTemplateVersionRecord r"
                          + " WHERE r.templateId = :templateId",
                      Integer.class);
              maxQuery.setParameter("templateId", templateId);
              Integer max = maxQuery.getSingleResult();
              int cutoff = (max == null ? 0 : max) - keepLatest;
              if (cutoff < 1) {
                return 0;
              }
              return entityManager
                  .unwrap(Session.class)
                  .createMutationQuery(
                      "DELETE FROM PSTemplateVersionRecord r"
                          + " WHERE r.templateId = :templateId AND r.revision <= :cutoff")
                  .setParameter("templateId", templateId)
                  .setParameter("cutoff", cutoff)
                  .executeUpdate();
            });
    return deleted == null ? 0 : deleted;
  }

  private void enforceRetention(long templateId, int latestRevision) {
    if (retentionCount <= 0) {
      return;
    }
    int cutoff = latestRevision - retentionCount;
    if (cutoff < 1) {
      return;
    }
    entityManager
        .unwrap(Session.class)
        .createMutationQuery(
            "DELETE FROM PSTemplateVersionRecord r"
                + " WHERE r.templateId = :templateId AND r.revision <= :cutoff")
        .setParameter("templateId", templateId)
        .setParameter("cutoff", cutoff)
        .executeUpdate();
  }
}
