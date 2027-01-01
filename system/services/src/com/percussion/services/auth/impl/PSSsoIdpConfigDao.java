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

package com.percussion.services.auth.impl;

import com.percussion.services.auth.data.PSSsoIdpConfig;
import com.percussion.services.auth.data.PSSsoIdpConfigImport;
import com.percussion.services.auth.data.PSSsoIdpConfigState;
import com.percussion.services.auth.sso.IPSSsoIdpConfigStore;
import com.percussion.services.auth.sso.PSSsoIdpConfigSnapshot;
import com.percussion.system.utils.PSBaseBean;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import jakarta.persistence.OptimisticLockException;
import jakarta.persistence.PersistenceContext;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Database-backed {@link IPSSsoIdpConfigStore} (#9798) over {@code PSX_SSO_IDP_CONFIG}; the
 * shared store every cluster node uses in production, replacing the node-local {@code
 * rxconfig/SsoIdp/idp-configs.json} registry of the legacy file implementation.
 *
 * <p>Mutations are per provider row (insert/update/delete), so concurrent saves of different
 * providers on different nodes do not clobber each other. Each row carries the serialized provider
 * document with already-encrypted secrets — this store never sees or logs plaintext secret
 * material. Failures propagate as {@link RuntimeException} so callers fail closed instead of
 * silently falling back to per-node state. Single-node/test deployments without the database bean
 * keep the legacy JSON registry in {@code SsoIdpConfigAdaptor}.
 *
 * <p>Every write transaction first takes a {@link LockModeType#PESSIMISTIC_WRITE} lock on the
 * singleton {@link PSSsoIdpConfigState} row (in that order everywhere, so writers serialize on
 * the state row before touching provider rows). {@code replaceProvidersIfVersion} therefore
 * makes its version check-and-set atomic across cluster nodes: a concurrent writer blocks on
 * the lock until the holder commits, then re-reads the bumped version and is rejected instead
 * of silently overwriting the winner's snapshot (callers surface that as HTTP 409). When the
 * state row does not exist yet there is nothing to lock; the primary-key constraint on its
 * first creation decides the race and the loser is mapped to the same rejection.
 */
@PSBaseBean("sys_ssoIdpConfigStore")
public class PSSsoIdpConfigDao implements IPSSsoIdpConfigStore {

  private static final Logger log = LogManager.getLogger(PSSsoIdpConfigDao.class);

  /** Marker key recording the one-time legacy JSON import (#9798). */
  static final String LEGACY_IMPORT_KEY = "legacy-json-v1";

  /** Provider ids are registry keys: start with a letter, then letters/digits/dash/dot. */
  private static final java.util.regex.Pattern PROVIDER_ID =
      java.util.regex.Pattern.compile("[A-Za-z][A-Za-z0-9_.-]{0,63}");

  @PersistenceContext private EntityManager entityManager;

  private TransactionTemplate writeTransactionTemplate;
  private TransactionTemplate readTransactionTemplate;

  @Autowired
  public void setTransactionManager(PlatformTransactionManager transactionManager) {
    Objects.requireNonNull(transactionManager, "transactionManager");

    TransactionTemplate write = new TransactionTemplate(transactionManager);
    write.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRED);
    this.writeTransactionTemplate = write;

    TransactionTemplate read = new TransactionTemplate(transactionManager);
    read.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRED);
    read.setReadOnly(true);
    this.readTransactionTemplate = read;
  }

  /**
   * Visible for unit tests and hermetic integration tests that construct the DAO over a shared
   * H2 entity manager factory instead of Spring field injection.
   */
  public void setEntityManager(EntityManager entityManager) {
    this.entityManager = entityManager;
  }

  /** Package-visible for unit tests. */
  void setTransactionTemplate(TransactionTemplate transactionTemplate) {
    this.writeTransactionTemplate = transactionTemplate;
    this.readTransactionTemplate = transactionTemplate;
  }

  @Override
  public PSSsoIdpConfigSnapshot loadSnapshot() {
    requireReady();
    return readTransactionTemplate.execute(
        status -> {
          PSSsoIdpConfigState state =
              entityManager.find(PSSsoIdpConfigState.class, PSSsoIdpConfigState.SINGLETON_ID);
          long version = state == null ? 0L : state.getVersion();
          List<PSSsoIdpConfig> rows =
              entityManager
                  .createQuery(
                      "SELECT c FROM PSSsoIdpConfig c ORDER BY c.providerId ASC",
                      PSSsoIdpConfig.class)
                  .getResultList();
          Map<String, String> providers = new LinkedHashMap<>();
          for (PSSsoIdpConfig row : rows) {
            if (row.getProviderId() != null && row.getConfigJson() != null) {
              providers.put(row.getProviderId(), row.getConfigJson());
            }
          }
          return new PSSsoIdpConfigSnapshot(version, providers);
        });
  }

  @Override
  public void saveProvider(String providerId, String providerJson) {
    String id = requireProviderId(providerId);
    if (providerJson == null) {
      throw new IllegalArgumentException("Provider configuration JSON is required");
    }
    requireReady();
    try {
      writeTransactionTemplate.executeWithoutResult(
          status -> {
            PSSsoIdpConfigState state = lockStateForUpdate();
            PSSsoIdpConfig existing = entityManager.find(PSSsoIdpConfig.class, id);
            if (existing != null) {
              existing.setConfigJson(providerJson);
              existing.setUpdatedAt(new Date());
              entityManager.merge(existing);
            } else {
              PSSsoIdpConfig row = new PSSsoIdpConfig();
              row.setProviderId(id);
              row.setConfigJson(providerJson);
              row.setUpdatedAt(new Date());
              entityManager.persist(row);
            }
            bumpVersion(state);
            entityManager.flush();
          });
    } catch (RuntimeException e) {
      if (!isConstraintViolation(e)) {
        throw e;
      }
      // Lost an insert race with another node: update the winner's row in a fresh transaction.
      log.debug("SSO IdP config insert lost a uniqueness race: {}", e.getMessage());
      writeTransactionTemplate.executeWithoutResult(
          status -> {
            PSSsoIdpConfigState state = lockStateForUpdate();
            PSSsoIdpConfig existing = entityManager.find(PSSsoIdpConfig.class, id);
            if (existing == null) {
              throw e;
            }
            existing.setConfigJson(providerJson);
            existing.setUpdatedAt(new Date());
            entityManager.merge(existing);
            bumpVersion(state);
            entityManager.flush();
          });
    }
  }

  @Override
  public boolean deleteProvider(String providerId) {
    String id = cleanProviderId(providerId);
    if (id == null) {
      return false;
    }
    requireReady();
    Boolean removed =
        writeTransactionTemplate.execute(
            status -> {
              PSSsoIdpConfigState state = lockStateForUpdate();
              PSSsoIdpConfig existing = entityManager.find(PSSsoIdpConfig.class, id);
              if (existing == null) {
                return false;
              }
              entityManager.remove(existing);
              bumpVersion(state);
              entityManager.flush();
              return true;
            });
    return Boolean.TRUE.equals(removed);
  }

  @Override
  public boolean replaceProvidersIfVersion(
      long expectedVersion, Map<String, String> providers) {
    requireReady();
    Map<String, String> next = validProviders(providers);
    try {
      Boolean replaced =
          writeTransactionTemplate.execute(
              status -> {
                // Atomic check-and-set: the pessimistic state-row lock serializes
                // overlapping cluster writers, so a writer that blocked here re-reads
                // the winner's bumped version after the winner commits and fails the
                // version check below instead of lost-updating the registry (#9825).
                PSSsoIdpConfigState state = lockStateForUpdate();
                long current = state == null ? 0L : state.getVersion();
                if (current != expectedVersion) {
                  return false;
                }
                List<PSSsoIdpConfig> existingRows =
                    entityManager
                        .createQuery("SELECT c FROM PSSsoIdpConfig c", PSSsoIdpConfig.class)
                        .getResultList();
                Date now = new Date();
                for (PSSsoIdpConfig row : existingRows) {
                  if (!next.containsKey(row.getProviderId())) {
                    entityManager.remove(row);
                  }
                }
                for (Map.Entry<String, String> entry : next.entrySet()) {
                  PSSsoIdpConfig row =
                      entityManager.find(PSSsoIdpConfig.class, entry.getKey());
                  if (row == null) {
                    row = new PSSsoIdpConfig();
                    row.setProviderId(entry.getKey());
                    row.setConfigJson(entry.getValue());
                    row.setUpdatedAt(now);
                    entityManager.persist(row);
                  } else if (!entry.getValue().equals(row.getConfigJson())) {
                    row.setConfigJson(entry.getValue());
                    row.setUpdatedAt(now);
                    entityManager.merge(row);
                  }
                }
                bumpVersion(state);
                entityManager.flush();
                return true;
              });
      return Boolean.TRUE.equals(replaced);
    } catch (RuntimeException e) {
      if (!isLostVersionRace(e)) {
        throw e;
      }
      // Another node created the initial state row first (or committed a competing
      // version bump), or this writer could not acquire the state-row lock because a
      // competing writer holds it (lock wait timeout / deadlock victim); the version
      // check lost either way and the caller surfaces HTTP 409.
      log.debug("SSO IdP config registry write lost a version race: {}", e.getMessage());
      return false;
    }
  }

  @Override
  public int providerCount() {
    requireReady();
    Long count =
        readTransactionTemplate.execute(
            status ->
                entityManager
                    .createQuery("SELECT COUNT(c) FROM PSSsoIdpConfig c", Long.class)
                    .getSingleResult());
    return count == null ? 0 : count.intValue();
  }

  @Override
  public boolean isLegacyImportRecorded() {
    requireReady();
    Boolean recorded =
        readTransactionTemplate.execute(
            status ->
                entityManager.find(PSSsoIdpConfigImport.class, LEGACY_IMPORT_KEY) != null);
    return Boolean.TRUE.equals(recorded);
  }

  @Override
  public boolean importLegacyIfNeeded(Map<String, String> providers) {
    requireReady();
    Map<String, String> valid = validProviders(providers);
    try {
      Boolean imported =
          writeTransactionTemplate.execute(
              status -> {
                PSSsoIdpConfigState state = lockStateForUpdate();
                if (entityManager.find(PSSsoIdpConfigImport.class, LEGACY_IMPORT_KEY) != null) {
                  return false;
                }
                Long count =
                    entityManager
                        .createQuery("SELECT COUNT(c) FROM PSSsoIdpConfig c", Long.class)
                        .getSingleResult();
                if ((count != null && count > 0L) || state != null) {
                  // The database registry has already decided its contents: providers exist
                  // (created in the database before any node imported), or the singleton state
                  // row proves a prior mutation even when every provider was since deleted.
                  // Record the marker so a stale legacy file on another node is never
                  // resurrected over database edits (or an intentionally emptied registry).
                  recordMarker();
                  bumpVersion(state);
                  entityManager.flush();
                  return true;
                }
                if (valid.isEmpty()) {
                  // The legacy registry was present (the resolver checks file existence before
                  // calling) but contained no usable provider: record the marker so the
                  // migration is complete and readiness/mutations are unblocked.
                  recordMarker();
                  bumpVersion(state);
                  entityManager.flush();
                  return true;
                }
                Date now = new Date();
                for (Map.Entry<String, String> entry : valid.entrySet()) {
                  if (entityManager.find(PSSsoIdpConfig.class, entry.getKey()) != null) {
                    continue;
                  }
                  PSSsoIdpConfig row = new PSSsoIdpConfig();
                  row.setProviderId(entry.getKey());
                  row.setConfigJson(entry.getValue());
                  row.setUpdatedAt(now);
                  entityManager.persist(row);
                }
                recordMarker();
                bumpVersion(state);
                entityManager.flush();
                return true;
              });
      return Boolean.TRUE.equals(imported);
    } catch (RuntimeException e) {
      if (!isConstraintViolation(e)) {
        throw e;
      }
      // Another node won the import race; its transaction recorded the marker row.
      log.debug("Legacy SSO IdP config import lost a uniqueness race: {}", e.getMessage());
      return false;
    }
  }

  // ---------------------------------------------------------------- internals

  private void recordMarker() {
    PSSsoIdpConfigImport marker = new PSSsoIdpConfigImport();
    marker.setImportKey(LEGACY_IMPORT_KEY);
    marker.setImportedAt(new Date());
    entityManager.persist(marker);
  }

  /**
   * Locks the singleton state row for this write transaction, or returns {@code null} when the
   * row has not been created yet (the first writer creates it; the primary key decides that
   * race). Callers must invoke this before touching provider rows so every writer acquires
   * locks in the same state-row → provider-row order.
   */
  private PSSsoIdpConfigState lockStateForUpdate() {
    return entityManager.find(
        PSSsoIdpConfigState.class,
        PSSsoIdpConfigState.SINGLETON_ID,
        LockModeType.PESSIMISTIC_WRITE);
  }

  /**
   * Bumps the single-row registry version inside the caller's write transaction (#9798). {@code
   * state} is the row already locked by {@link #lockStateForUpdate()} (managed by this
   * transaction), or {@code null} when this transaction creates the row at version 1.
   */
  private void bumpVersion(PSSsoIdpConfigState state) {
    if (state == null) {
      PSSsoIdpConfigState created = new PSSsoIdpConfigState();
      created.setStateId(PSSsoIdpConfigState.SINGLETON_ID);
      created.setVersion(1L);
      entityManager.persist(created);
    } else {
      state.setVersion(state.getVersion() + 1L);
      entityManager.merge(state);
    }
  }

  /** Keeps only well-formed provider rows, preserving payload order. */
  private static Map<String, String> validProviders(Map<String, String> providers) {
    Map<String, String> out = new LinkedHashMap<>();
    if (providers == null || providers.isEmpty()) {
      return out;
    }
    for (Map.Entry<String, String> entry : providers.entrySet()) {
      String id = cleanProviderId(entry.getKey());
      if (id == null || entry.getValue() == null) {
        continue;
      }
      out.putIfAbsent(id, entry.getValue());
    }
    return out;
  }

  private static String cleanProviderId(String providerId) {
    String value = StringUtils.trimToNull(providerId);
    return value != null
            && value.length() <= MAX_PROVIDER_ID_LENGTH
            && PROVIDER_ID.matcher(value).matches()
        ? value
        : null;
  }

  private static String requireProviderId(String providerId) {
    String value = cleanProviderId(providerId);
    if (value == null) {
      throw new IllegalArgumentException("Invalid identity provider id");
    }
    return value;
  }

  /** True when a version-guarded replace lost its race: constraint, optimistic-lock, or lock-acquisition failure. */
  private static boolean isLostVersionRace(Throwable failure) {
    return isConstraintViolation(failure)
        || isOptimisticLockFailure(failure)
        || isLockAcquisitionFailure(failure);
  }

  /**
   * True when the failure chain is a lock-acquisition failure on the state row (lock wait
   * timeout or deadlock victim while another writer holds the pessimistic lock). Only
   * contention produces this; a database outage surfaces as a connection/transaction failure
   * instead and still propagates fail-closed.
   */
  private static boolean isLockAcquisitionFailure(Throwable failure) {
    for (Throwable cause = failure; cause != null; cause = cause.getCause()) {
      if (cause instanceof jakarta.persistence.PessimisticLockException
          || cause instanceof org.springframework.dao.CannotAcquireLockException
          || cause.getClass().getSimpleName().contains("LockAcquisitionException")) {
        return true;
      }
      if (cause == cause.getCause()) {
        break;
      }
    }
    return false;
  }

  /** True when the failure chain is a JPA optimistic-lock failure (lost version race). */
  private static boolean isOptimisticLockFailure(Throwable failure) {
    for (Throwable cause = failure; cause != null; cause = cause.getCause()) {
      if (cause instanceof OptimisticLockException
          || cause instanceof org.springframework.dao.OptimisticLockingFailureException) {
        return true;
      }
      if (cause == cause.getCause()) {
        break;
      }
    }
    return false;
  }

  /** True when the failure chain is a unique/primary-key constraint violation (lost insert race). */
  private static boolean isConstraintViolation(Throwable failure) {
    for (Throwable cause = failure; cause != null; cause = cause.getCause()) {
      if (cause instanceof org.springframework.dao.DataIntegrityViolationException
          || cause instanceof java.sql.SQLIntegrityConstraintViolationException
          || cause.getClass().getSimpleName().contains("ConstraintViolation")) {
        return true;
      }
      if (cause == cause.getCause()) {
        break;
      }
    }
    return false;
  }

  private void requireReady() {
    Objects.requireNonNull(entityManager, "entityManager");
    Objects.requireNonNull(writeTransactionTemplate, "writeTransactionTemplate");
    Objects.requireNonNull(readTransactionTemplate, "readTransactionTemplate");
  }
}
