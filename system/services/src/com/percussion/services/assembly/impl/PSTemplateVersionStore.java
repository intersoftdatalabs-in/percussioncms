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
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.Properties;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.InitializingBean;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Durable template version store (#7546, #7569).
 *
 * <p>Persists {@link PSTemplateVersion} snapshots to {@code PSX_TEMPLATE_VERSIONS} (one row per
 * template revision) so version history survives restarts independently of the audit log. Each save
 * assigns the canonical gap-free per-template revision (max + 1 in the write transaction) —
 * unlike the optimistic-lock mirror recorded by slice 1, these numbers never repeat. Writes run
 * their own transaction; the recorder persists from its after-commit callback, so a store
 * failure can never poison the save and a rolled-back save leaves neither a version row nor an
 * audit row.
 *
 * <p>Retention: every save prunes the template's history to the newest {@code
 * templateVersionRetentionMax} rows (default {@value #DEFAULT_RETENTION_MAX}, minimum 1) so the
 * table stays bounded; set to a non-positive value for unlimited history.
 *
 * <p>Static access for the save hook: {@link #current()} returns the Spring-managed store once
 * {@link #afterPropertiesSet()} runs, or {@code null} outside Spring (unit tests, tooling) so
 * {@code PSTemplateVersionRecorder} degrades to snapshot-only recording.
 */
@PSBaseBean("sys_templateVersionStore")
public class PSTemplateVersionStore implements InitializingBean {

  private static final Logger log = LogManager.getLogger(PSTemplateVersionStore.class);

  /**
   * Server property bounding per-template history length. Non-positive means unlimited.
   */
  public static final String PROP_RETENTION_MAX = "templateVersionRetentionMax";

  /** Default per-template history length. */
  public static final int DEFAULT_RETENTION_MAX = 25;

  @PersistenceContext private EntityManager entityManager;

  private TransactionTemplate writeTransactionTemplate;
  private TransactionTemplate readTransactionTemplate;

  /** When non-null, wins over {@link #resolveRetentionMax(Properties)} (tests / explicit). */
  private Integer retentionMaxOverride;

  @Autowired
  public void setTransactionManager(PlatformTransactionManager transactionManager) {
    Objects.requireNonNull(transactionManager, "transactionManager");
    this.writeTransactionTemplate = newWriteTemplate(transactionManager);
    this.readTransactionTemplate = newReadTemplate(transactionManager);
  }

  static TransactionTemplate newWriteTemplate(PlatformTransactionManager transactionManager) {
    TransactionTemplate template = new TransactionTemplate(transactionManager);
    // Independent transaction: persistence happens after the save commit (or with no ambient
    // transaction at all), and a store failure must never mark a caller's transaction
    // rollback-only.
    template.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    return template;
  }

  static TransactionTemplate newReadTemplate(PlatformTransactionManager transactionManager) {
    TransactionTemplate template = new TransactionTemplate(transactionManager);
    template.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRED);
    template.setReadOnly(true);
    return template;
  }

  /**
   * Resolves {@link #PROP_RETENTION_MAX} from server properties (or supplied props). Missing or
   * unparsable values default to {@link #DEFAULT_RETENTION_MAX}; non-positive means unlimited.
   */
  public static int resolveRetentionMax(Properties props) {
    Properties source = props != null ? props : PSServer.getServerProps();
    if (source == null) {
      return DEFAULT_RETENTION_MAX;
    }
    String raw = source.getProperty(PROP_RETENTION_MAX);
    if (raw == null || raw.isBlank()) {
      return DEFAULT_RETENTION_MAX;
    }
    try {
      return Integer.parseInt(raw.trim());
    } catch (NumberFormatException e) {
      return DEFAULT_RETENTION_MAX;
    }
  }

  /** Package-visible for unit tests. */
  void setTransactionTemplate(TransactionTemplate transactionTemplate) {
    this.writeTransactionTemplate = transactionTemplate;
    this.readTransactionTemplate = transactionTemplate;
  }

  /** Package-visible for unit tests. */
  void setEntityManager(EntityManager entityManager) {
    this.entityManager = entityManager;
  }

  /** Package-visible for unit tests / explicit wiring. */
  void setRetentionMax(int retentionMax) {
    this.retentionMaxOverride = retentionMax;
  }

  int effectiveRetentionMax() {
    if (retentionMaxOverride != null) {
      return retentionMaxOverride.intValue();
    }
    return resolveRetentionMax(null);
  }

  @Override
  public void afterPropertiesSet() {
    Objects.requireNonNull(writeTransactionTemplate, "writeTransactionTemplate");
    Objects.requireNonNull(readTransactionTemplate, "readTransactionTemplate");
    Objects.requireNonNull(entityManager, "entityManager");
    Holder.set(this);
    log.info(
        "Registered durable template version store (PSX_TEMPLATE_VERSIONS, retentionMax={})",
        effectiveRetentionMax());
  }

  /**
   * Persist a snapshot in its own transaction, assigning the canonical gap-free per-template
   * revision, and prune history beyond the retention bound.
   *
   * @param snapshot captured snapshot, never {@code null}
   * @return snapshot stamped with the canonical revision, never {@code null}
   */
  public PSTemplateVersion save(PSTemplateVersion snapshot) {
    Objects.requireNonNull(snapshot, "snapshot");
    return writeTransactionTemplate.execute(
        status -> {
          int revision = maxRevision(snapshot.getTemplateId()) + 1;
          PSTemplateVersionRecord record = PSTemplateVersionRecord.from(snapshot, revision);
          entityManager.persist(record);
          pruneBeyondRetention(snapshot.getTemplateId());
          return record.toSnapshot();
        });
  }

  /**
   * All recorded revisions for one template, oldest first.
   *
   * @return snapshots in ascending revision order, never {@code null} (may be empty)
   */
  public List<PSTemplateVersion> listVersions(long templateId) {
    return readTransactionTemplate.execute(
        status -> {
          TypedQuery<PSTemplateVersionRecord> query =
              entityManager.createQuery(
                  "SELECT r FROM PSTemplateVersionRecord r"
                      + " WHERE r.templateId = :templateId ORDER BY r.revision ASC",
                  PSTemplateVersionRecord.class);
          query.setParameter("templateId", templateId);
          List<PSTemplateVersion> out = new ArrayList<>();
          for (PSTemplateVersionRecord record : query.getResultList()) {
            out.add(record.toSnapshot());
          }
          return out;
        });
  }

  /**
   * Newest recorded revision for one template.
   *
   * @return snapshot, or empty when nothing recorded yet
   */
  public Optional<PSTemplateVersion> latestVersion(long templateId) {
    return readTransactionTemplate.execute(
        status -> {
          TypedQuery<PSTemplateVersionRecord> query =
              entityManager.createQuery(
                  "SELECT r FROM PSTemplateVersionRecord r"
                      + " WHERE r.templateId = :templateId ORDER BY r.revision DESC",
                  PSTemplateVersionRecord.class);
          query.setParameter("templateId", templateId);
          query.setMaxResults(1);
          List<PSTemplateVersionRecord> rows = query.getResultList();
          return rows.isEmpty()
              ? Optional.empty()
              : Optional.of(rows.get(0).toSnapshot());
        });
  }

  /**
   * One recorded revision.
   *
   * @return snapshot, or empty when that revision was never recorded
   */
  public Optional<PSTemplateVersion> findVersion(long templateId, int revision) {
    return readTransactionTemplate.execute(
        status -> {
          TypedQuery<PSTemplateVersionRecord> query =
              entityManager.createQuery(
                  "SELECT r FROM PSTemplateVersionRecord r"
                      + " WHERE r.templateId = :templateId AND r.revision = :revision",
                  PSTemplateVersionRecord.class);
          query.setParameter("templateId", templateId);
          query.setParameter("revision", revision);
          List<PSTemplateVersionRecord> rows = query.getResultList();
          return rows.isEmpty()
              ? Optional.empty()
              : Optional.of(rows.get(0).toSnapshot());
        });
  }

  private int maxRevision(long templateId) {
    TypedQuery<Integer> query =
        entityManager.createQuery(
            "SELECT COALESCE(MAX(r.revision), 0) FROM PSTemplateVersionRecord r"
                + " WHERE r.templateId = :templateId",
            Integer.class);
    query.setParameter("templateId", templateId);
    Integer max = query.getSingleResult();
    return max == null ? 0 : Math.max(0, max.intValue());
  }

  private void pruneBeyondRetention(long templateId) {
    int retentionMax = effectiveRetentionMax();
    if (retentionMax <= 0) {
      return;
    }
    TypedQuery<PSTemplateVersionRecord> query =
        entityManager.createQuery(
            "SELECT r FROM PSTemplateVersionRecord r"
                + " WHERE r.templateId = :templateId ORDER BY r.revision DESC",
            PSTemplateVersionRecord.class);
    query.setParameter("templateId", templateId);
    List<PSTemplateVersionRecord> rows = query.getResultList();
    for (int i = retentionMax; i < rows.size(); i++) {
      entityManager.remove(rows.get(i));
    }
  }

  /**
   * Spring-managed store for the static save hook ({@code PSTemplateVersionRecorder}). {@code
   * null} until {@link #afterPropertiesSet()} runs (or when {@link Holder#clear()} was called in
   * tests) — callers must degrade gracefully.
   */
  public static PSTemplateVersionStore current() {
    return Holder.get();
  }

  /** Static holder mirroring {@code DefaultAuditLogService.Holder} semantics. */
  public static final class Holder {

    private static volatile PSTemplateVersionStore instance;

    private Holder() {}

    public static PSTemplateVersionStore get() {
      return instance;
    }

    public static void set(PSTemplateVersionStore store) {
      instance = Objects.requireNonNull(store, "store");
    }

    /** Package-visible for unit tests that install a mock store. */
    static void clear() {
      instance = null;
    }
  }
}
