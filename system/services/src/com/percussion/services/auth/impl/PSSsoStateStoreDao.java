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

import com.percussion.services.auth.data.PSSsoAssertionReplay;
import com.percussion.services.auth.data.PSSsoPendingLogin;
import com.percussion.services.auth.sso.IPSSsoOidcLoginService;
import com.percussion.services.auth.sso.IPSSsoSamlLoginService;
import com.percussion.services.auth.sso.IPSSsoStateStore;
import com.percussion.services.auth.sso.PSSsoLoginState;
import com.percussion.services.auth.sso.PSSsoSamlLoginState;
import com.percussion.system.utils.PSBaseBean;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import java.util.Date;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Database-backed {@link IPSSsoStateStore} (#9533) over {@code PSX_SSO_ASSERTION_REPLAY} and
 * {@code PSX_SSO_PENDING_LOGIN}; the production default shared by every cluster node.
 *
 * <p>Assertion replay uniqueness is enforced by the {@code ASSERTION_ID_HASH} primary key: the
 * check-then-insert runs in one transaction, expired rows are pruned first, and a concurrent
 * insert on another node that loses the primary-key race surfaces as a constraint violation and is
 * reported as a replay ({@code false}) — never as an accepted assertion. At
 * {@link IPSSsoStateStore#MAX_ASSERTION_REPLAY_ENTRIES} live rows a new assertion fails closed
 * instead of evicting an unexpired record (legacy #9363 semantics). Pending-login capacity evicts
 * the oldest row(s) of the same kind after pruning expired rows, matching the legacy servlet maps.
 *
 * <p>Failures propagate as {@link RuntimeException} so callers fail closed (no session is issued);
 * this store never silently falls back to weaker in-JVM state. Single-node/test deployments that
 * cannot use the database wire {@code PSInMemorySsoStateStore} instead.
 */
@PSBaseBean("sys_ssoStateStore")
public class PSSsoStateStoreDao implements IPSSsoStateStore {

  private static final Logger log = LogManager.getLogger(PSSsoStateStoreDao.class);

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

  /** Package-visible for unit tests. */
  void setEntityManager(EntityManager entityManager) {
    this.entityManager = entityManager;
  }

  /** Package-visible for unit tests. */
  void setTransactionTemplate(TransactionTemplate transactionTemplate) {
    this.writeTransactionTemplate = transactionTemplate;
    this.readTransactionTemplate = transactionTemplate;
  }

  @Override
  public boolean insertAssertionIfAbsent(String assertionId, long expiryEpochMs, long nowMs) {
    if (StringUtils.isBlank(assertionId)) {
      return false;
    }
    requireReady();
    String hash = IPSSsoStateStore.sha256Hex(assertionId);
    Date now = new Date(nowMs);
    try {
      Boolean inserted =
          writeTransactionTemplate.execute(
              status -> {
                deleteExpiredAssertions(now);
                Long live =
                    entityManager
                        .createQuery(
                            "SELECT COUNT(r) FROM PSSsoAssertionReplay r"
                                + " WHERE r.assertionIdHash = :hash AND r.expiresAt > :now",
                            Long.class)
                        .setParameter("hash", hash)
                        .setParameter("now", now)
                        .getSingleResult();
                if (live != null && live > 0) {
                  return false;
                }
                Long count =
                    entityManager
                        .createQuery("SELECT COUNT(r) FROM PSSsoAssertionReplay r", Long.class)
                        .getSingleResult();
                if (count != null && count >= MAX_ASSERTION_REPLAY_ENTRIES) {
                  // Fail closed: never evict an unexpired ID to admit a new assertion.
                  return false;
                }
                PSSsoAssertionReplay row = new PSSsoAssertionReplay();
                row.setAssertionIdHash(hash);
                row.setExpiresAt(new Date(expiryEpochMs));
                entityManager.persist(row);
                entityManager.flush();
                return true;
              });
      return Boolean.TRUE.equals(inserted);
    } catch (RuntimeException e) {
      if (!isConstraintViolation(e)) {
        // Genuine store failure (database unavailable, schema/query error): propagate so the
        // caller reports the outage (CONFIG_ERROR) while still rejecting the login fail-closed,
        // instead of misclassifying every failure as an assertion replay.
        throw e;
      }
      // Lost a primary-key race: another node recorded this assertion first. Report a replay so
      // the caller rejects fail-closed; the assertion ID itself is never logged.
      log.debug("SSO assertion replay insert rejected for a recorded assertion ID: {}", e.getMessage());
      return false;
    }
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

  @Override
  public void storePendingSaml(PSSsoSamlLoginState state, String correlationToken) {
    Objects.requireNonNull(state, "state");
    if (StringUtils.isBlank(state.relayState())) {
      throw new IllegalArgumentException("SAML pending login relayState is required");
    }
    requireReady();
    Date created = new Date(state.createdAtEpochMs());
    writeTransactionTemplate.executeWithoutResult(
        status -> {
          deleteExpiredPending(created);
          evictOldestPending(PSSsoPendingLogin.KIND_SAML, state.relayState());
          PSSsoPendingLogin row = new PSSsoPendingLogin();
          row.setStateKey(state.relayState());
          row.setKind(PSSsoPendingLogin.KIND_SAML);
          row.setProviderId(state.providerId());
          row.setRequestId(state.requestId());
          row.setPostLoginRedirect(state.postLoginRedirect());
          row.setLocale(state.locale());
          row.setCorrelationHash(
              correlationToken == null ? null : IPSSsoStateStore.sha256Hex(correlationToken));
          row.setLinkingUserName(state.linkingUserName());
          row.setCreatedAt(created);
          row.setExpiresAt(new Date(state.createdAtEpochMs() + IPSSsoSamlLoginService.LOGIN_STATE_TTL_MILLIS));
          entityManager.merge(row);
          entityManager.flush();
        });
  }

  @Override
  public SamlConsumeResult consumePendingSaml(
      String relayState, String correlationToken, long nowMs) {
    if (StringUtils.isBlank(relayState)) {
      return new SamlConsumeResult(SamlConsumeOutcome.NOT_FOUND, null);
    }
    requireReady();
    Date now = new Date(nowMs);
    return writeTransactionTemplate.execute(
        status -> {
          Optional<PSSsoPendingLogin> found = findPending(relayState);
          if (found.isEmpty()) {
            return new SamlConsumeResult(SamlConsumeOutcome.NOT_FOUND, null);
          }
          PSSsoPendingLogin row = found.get();
          if (!PSSsoPendingLogin.KIND_SAML.equals(row.getKind())) {
            return new SamlConsumeResult(SamlConsumeOutcome.NOT_FOUND, null);
          }
          // Single-use: delete before validation so mismatch/expiry also burns the RelayState.
          entityManager.remove(row);
          entityManager.flush();
          if (!row.getExpiresAt().after(now)
              || !IPSSsoStateStore.constantTimeEquals(relayState, row.getStateKey())) {
            return new SamlConsumeResult(SamlConsumeOutcome.REJECTED, null);
          }
          String presentedHash =
              correlationToken == null ? null : IPSSsoStateStore.sha256Hex(correlationToken);
          if (!IPSSsoStateStore.constantTimeEquals(presentedHash, row.getCorrelationHash())) {
            return new SamlConsumeResult(SamlConsumeOutcome.REJECTED, null);
          }
          long createdMs = row.getCreatedAt() == null ? 0L : row.getCreatedAt().getTime();
          return new SamlConsumeResult(
              SamlConsumeOutcome.FOUND,
              new PSSsoSamlLoginState(
                  row.getProviderId(),
                  row.getRequestId(),
                  row.getStateKey(),
                  row.getPostLoginRedirect(),
                  row.getLocale(),
                  createdMs,
                  row.getLinkingUserName()));
        });
  }

  @Override
  public void storePendingOidc(PSSsoLoginState state) {
    Objects.requireNonNull(state, "state");
    if (StringUtils.isBlank(state.state())) {
      throw new IllegalArgumentException("OIDC pending login state is required");
    }
    requireReady();
    Date created = new Date(state.createdAtEpochMs());
    writeTransactionTemplate.executeWithoutResult(
        status -> {
          deleteExpiredPending(created);
          evictOldestPending(PSSsoPendingLogin.KIND_OIDC, state.state());
          PSSsoPendingLogin row = new PSSsoPendingLogin();
          row.setStateKey(state.state());
          row.setKind(PSSsoPendingLogin.KIND_OIDC);
          row.setProviderId(state.providerId());
          row.setNonce(state.nonce());
          row.setCodeVerifier(state.codeVerifier());
          row.setRedirectUri(state.redirectUri());
          row.setPostLoginRedirect(state.postLoginRedirect());
          row.setLocale(state.locale());
          row.setLinkingUserName(state.linkingUserName());
          row.setCreatedAt(created);
          row.setExpiresAt(new Date(state.createdAtEpochMs() + IPSSsoOidcLoginService.STATE_TTL_MILLIS));
          entityManager.merge(row);
          entityManager.flush();
        });
  }

  @Override
  public Optional<PSSsoLoginState> consumePendingOidc(String stateValue, long nowMs) {
    if (StringUtils.isBlank(stateValue)) {
      return Optional.empty();
    }
    requireReady();
    Date now = new Date(nowMs);
    return writeTransactionTemplate.execute(
        status -> {
          Optional<PSSsoPendingLogin> found = findPending(stateValue);
          if (found.isEmpty() || !PSSsoPendingLogin.KIND_OIDC.equals(found.get().getKind())) {
            return Optional.empty();
          }
          PSSsoPendingLogin row = found.get();
          entityManager.remove(row);
          entityManager.flush();
          if (!row.getExpiresAt().after(now)) {
            return Optional.empty();
          }
          if (!IPSSsoStateStore.constantTimeEquals(stateValue, row.getStateKey())) {
            return Optional.empty();
          }
          long createdMs = row.getCreatedAt() == null ? 0L : row.getCreatedAt().getTime();
          return Optional.of(
              new PSSsoLoginState(
                  row.getProviderId(),
                  row.getStateKey(),
                  row.getNonce(),
                  row.getCodeVerifier(),
                  row.getRedirectUri(),
                  row.getPostLoginRedirect(),
                  row.getLocale(),
                  createdMs,
                  row.getLinkingUserName()));
        });
  }

  @Override
  public void pruneExpired(long nowMs) {
    requireReady();
    Date now = new Date(nowMs);
    writeTransactionTemplate.executeWithoutResult(
        status -> {
          deleteExpiredAssertions(now);
          deleteExpiredPending(now);
        });
  }

  @Override
  public int assertionReplayCount() {
    requireReady();
    Long count =
        readTransactionTemplate.execute(
            status ->
                entityManager
                    .createQuery("SELECT COUNT(r) FROM PSSsoAssertionReplay r", Long.class)
                    .getSingleResult());
    return count == null ? 0 : count.intValue();
  }

  @Override
  public int pendingSamlCount() {
    return pendingCount(PSSsoPendingLogin.KIND_SAML);
  }

  @Override
  public int pendingOidcCount() {
    return pendingCount(PSSsoPendingLogin.KIND_OIDC);
  }

  // ---------------------------------------------------------------- internals

  private int pendingCount(String kind) {
    requireReady();
    Long count =
        readTransactionTemplate.execute(
            status ->
                entityManager
                    .createQuery(
                        "SELECT COUNT(p) FROM PSSsoPendingLogin p WHERE p.kind = :kind", Long.class)
                    .setParameter("kind", kind)
                    .getSingleResult());
    return count == null ? 0 : count.intValue();
  }

  private Optional<PSSsoPendingLogin> findPending(String stateKey) {
    List<PSSsoPendingLogin> rows =
        entityManager
            .createQuery("SELECT p FROM PSSsoPendingLogin p WHERE p.stateKey = :key", PSSsoPendingLogin.class)
            .setParameter("key", stateKey)
            .getResultList();
    return rows == null || rows.isEmpty() ? Optional.empty() : Optional.of(rows.get(0));
  }

  private void deleteExpiredAssertions(Date now) {
    entityManager
        .createQuery("DELETE FROM PSSsoAssertionReplay r WHERE r.expiresAt <= :now")
        .setParameter("now", now)
        .executeUpdate();
  }

  private void deleteExpiredPending(Date now) {
    entityManager
        .createQuery("DELETE FROM PSSsoPendingLogin p WHERE p.expiresAt <= :now")
        .setParameter("now", now)
        .executeUpdate();
  }

  /** Evicts oldest rows of {@code kind} so storing one more stays within the pending bound. */
  private void evictOldestPending(String kind, String incomingStateKey) {
    Long count =
        entityManager
            .createQuery(
                "SELECT COUNT(p) FROM PSSsoPendingLogin p WHERE p.kind = :kind", Long.class)
            .setParameter("kind", kind)
            .getSingleResult();
    long excess = (count == null ? 0L : count) - MAX_PENDING_LOGINS + 1L;
    if (excess <= 0) {
      return;
    }
    List<PSSsoPendingLogin> oldest =
        entityManager
            .createQuery(
                "SELECT p FROM PSSsoPendingLogin p WHERE p.kind = :kind ORDER BY p.createdAt ASC",
                PSSsoPendingLogin.class)
            .setParameter("kind", kind)
            .setMaxResults((int) Math.min(excess + 1, Integer.MAX_VALUE))
            .getResultList();
    long removed = 0;
    for (PSSsoPendingLogin row : oldest) {
      if (removed >= excess) {
        break;
      }
      if (row.getStateKey() != null && row.getStateKey().equals(incomingStateKey)) {
        continue;
      }
      entityManager.remove(row);
      removed++;
    }
    entityManager.flush();
  }

  private void requireReady() {
    Objects.requireNonNull(entityManager, "entityManager");
    Objects.requireNonNull(writeTransactionTemplate, "writeTransactionTemplate");
    Objects.requireNonNull(readTransactionTemplate, "readTransactionTemplate");
  }
}
