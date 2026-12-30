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
import com.percussion.services.auth.data.PSSsoSessionRegistration;
import com.percussion.services.auth.data.PSSsoSessionRevocation;
import com.percussion.services.auth.sso.IPSSsoOidcLoginService;
import com.percussion.services.auth.sso.IPSSsoSamlLoginService;
import com.percussion.services.auth.sso.IPSSsoStateStore;
import com.percussion.services.auth.sso.PSSsoLoginState;
import com.percussion.services.auth.sso.PSSsoSamlLoginState;
import com.percussion.system.utils.PSBaseBean;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Database-backed {@link IPSSsoStateStore} (#9533/#9534) over {@code PSX_SSO_ASSERTION_REPLAY},
 * {@code PSX_SSO_PENDING_LOGIN}, {@code PSX_SSO_SESSION_REGISTRATION}, and {@code
 * PSX_SSO_SESSION_REVOCATION}; the production default shared by every cluster node.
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
  public void recordSessionRegistration(
      String registrationId,
      SessionProtocol protocol,
      String providerId,
      String subject,
      String sessionKey,
      String userName,
      long createdAtEpochMs,
      long expiryEpochMs) {
    Objects.requireNonNull(protocol, "protocol");
    if (StringUtils.isBlank(registrationId)) {
      throw new IllegalArgumentException("session registration id is required");
    }
    if (StringUtils.isBlank(providerId)) {
      throw new IllegalArgumentException("session registration providerId is required");
    }
    requireReady();
    String idHash = IPSSsoStateStore.sha256Hex(registrationId);
    Date created = new Date(createdAtEpochMs);
    writeTransactionTemplate.executeWithoutResult(
        status -> {
          deleteExpiredSessionRegistrations(created);
          evictOldestSessionRegistrations(protocol.name(), idHash);
          PSSsoSessionRegistration row = new PSSsoSessionRegistration();
          row.setRegistrationIdHash(idHash);
          row.setProtocol(protocol.name());
          row.setProviderId(providerId.trim());
          row.setSubjectHash(hashOrNull(subject));
          row.setSessionKeyHash(hashOrNull(sessionKey));
          row.setUserName(StringUtils.trimToNull(userName));
          row.setCreatedAt(created);
          row.setExpiresAt(new Date(expiryEpochMs));
          entityManager.merge(row);
          entityManager.flush();
        });
  }

  @Override
  public void removeSessionRegistration(String registrationId) {
    if (StringUtils.isBlank(registrationId)) {
      return;
    }
    requireReady();
    String idHash = IPSSsoStateStore.sha256Hex(registrationId);
    writeTransactionTemplate.executeWithoutResult(
        status ->
            entityManager
                .createQuery("DELETE FROM PSSsoSessionRegistration r WHERE r.registrationIdHash = :id")
                .setParameter("id", idHash)
                .executeUpdate());
  }

  @Override
  public List<RegisteredSessionUser> findSessionRegistrations(
      SessionProtocol protocol, String providerId, String subject, String sessionKey) {
    String provider = StringUtils.trimToNull(providerId);
    String subjectCriterion = StringUtils.trimToNull(subject);
    String sessionCriterion = StringUtils.trimToNull(sessionKey);
    if (protocol == null || provider == null || (subjectCriterion == null && sessionCriterion == null)) {
      return new ArrayList<>();
    }
    requireReady();
    String subjectHash =
        subjectCriterion == null ? null : IPSSsoStateStore.sha256Hex(subjectCriterion);
    String sessionHash =
        sessionCriterion == null ? null : IPSSsoStateStore.sha256Hex(sessionCriterion);
    return readTransactionTemplate.execute(
        status -> {
          // Build only the predicates for supplied criteria (avoids null-parameter IS NULL
          // portability differences across JPA providers).
          StringBuilder jpql =
              new StringBuilder(
                  "SELECT r FROM PSSsoSessionRegistration r WHERE r.protocol = :protocol"
                      + " AND r.providerId = :provider");
          if (subjectHash != null) {
            jpql.append(" AND r.subjectHash = :subjectHash");
          }
          if (sessionHash != null) {
            jpql.append(" AND r.sessionKeyHash = :sessionHash");
          }
          var query =
              entityManager
                  .createQuery(jpql.toString(), PSSsoSessionRegistration.class)
                  .setParameter("protocol", protocol.name())
                  .setParameter("provider", provider);
          if (subjectHash != null) {
            query.setParameter("subjectHash", subjectHash);
          }
          if (sessionHash != null) {
            query.setParameter("sessionHash", sessionHash);
          }
          List<RegisteredSessionUser> matches = new ArrayList<>();
          for (PSSsoSessionRegistration row : query.getResultList()) {
            long createdMs = row.getCreatedAt() == null ? 0L : row.getCreatedAt().getTime();
            matches.add(new RegisteredSessionUser(row.getUserName(), createdMs));
          }
          return matches;
        });
  }

  @Override
  public void recordSessionRevocation(
      SessionProtocol protocol,
      String providerId,
      String subject,
      String sessionKey,
      long recordedAtEpochMs,
      long expiryEpochMs) {
    Objects.requireNonNull(protocol, "protocol");
    if (StringUtils.isBlank(providerId)) {
      throw new IllegalArgumentException("session revocation providerId is required");
    }
    requireReady();
    Date recorded = new Date(recordedAtEpochMs);
    writeTransactionTemplate.executeWithoutResult(
        status -> {
          deleteExpiredSessionRevocations(recorded);
          evictOldestSessionRevocations(protocol.name());
          PSSsoSessionRevocation row = new PSSsoSessionRevocation();
          row.setRevocationIdHash(IPSSsoStateStore.sha256Hex(UUID.randomUUID().toString()));
          row.setProtocol(protocol.name());
          row.setProviderId(providerId.trim());
          row.setSubjectHash(hashOrNull(subject));
          row.setSessionKeyHash(hashOrNull(sessionKey));
          row.setRecordedAt(recorded);
          row.setExpiresAt(new Date(expiryEpochMs));
          entityManager.persist(row);
          entityManager.flush();
        });
  }

  @Override
  public boolean isSessionRevoked(
      SessionProtocol protocol,
      String providerId,
      String subject,
      String sessionKey,
      long signInStartedAtEpochMs,
      long nowMs) {
    if (protocol == null || StringUtils.isBlank(providerId)) {
      return false;
    }
    requireReady();
    String provider = providerId.trim();
    String subjectHash = hashOrNull(subject);
    String sessionHash = hashOrNull(sessionKey);
    Boolean revoked =
        writeTransactionTemplate.execute(
            status -> {
              // Write transaction: expired tombstones are pruned on read like every other
              // store read-before-decide path in this DAO.
              deleteExpiredSessionRevocations(new Date(nowMs));
              List<PSSsoSessionRevocation> candidates =
                  entityManager
                      .createQuery(
                          "SELECT v FROM PSSsoSessionRevocation v WHERE v.protocol = :protocol"
                              + " AND v.providerId = :provider AND v.recordedAt >= :started"
                              + " AND v.expiresAt > :now",
                          PSSsoSessionRevocation.class)
                      .setParameter("protocol", protocol.name())
                      .setParameter("provider", provider)
                      .setParameter("started", new Date(signInStartedAtEpochMs))
                      .setParameter("now", new Date(nowMs))
                      .getResultList();
              for (PSSsoSessionRevocation tombstone : candidates) {
                // Same predicate as the legacy list: every supplied criterion must match.
                if (tombstone.getSubjectHash() != null
                    && !tombstone.getSubjectHash().equals(subjectHash)) {
                  continue;
                }
                if (tombstone.getSessionKeyHash() != null
                    && !tombstone.getSessionKeyHash().equals(sessionHash)) {
                  continue;
                }
                return true;
              }
              return false;
            });
    return Boolean.TRUE.equals(revoked);
  }

  @Override
  public int sessionRegistrationCount() {
    requireReady();
    Long count =
        readTransactionTemplate.execute(
            status ->
                entityManager
                    .createQuery("SELECT COUNT(r) FROM PSSsoSessionRegistration r", Long.class)
                    .getSingleResult());
    return count == null ? 0 : count.intValue();
  }

  @Override
  public int sessionRevocationCount() {
    requireReady();
    Long count =
        readTransactionTemplate.execute(
            status ->
                entityManager
                    .createQuery("SELECT COUNT(v) FROM PSSsoSessionRevocation v", Long.class)
                    .getSingleResult());
    return count == null ? 0 : count.intValue();
  }

  @Override
  public void pruneExpired(long nowMs) {
    requireReady();
    Date now = new Date(nowMs);
    writeTransactionTemplate.executeWithoutResult(
        status -> {
          deleteExpiredAssertions(now);
          deleteExpiredPending(now);
          deleteExpiredSessionRegistrations(now);
          deleteExpiredSessionRevocations(now);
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

  private void deleteExpiredSessionRegistrations(Date now) {
    entityManager
        .createQuery("DELETE FROM PSSsoSessionRegistration r WHERE r.expiresAt <= :now")
        .setParameter("now", now)
        .executeUpdate();
  }

  private void deleteExpiredSessionRevocations(Date now) {
    entityManager
        .createQuery("DELETE FROM PSSsoSessionRevocation v WHERE v.expiresAt <= :now")
        .setParameter("now", now)
        .executeUpdate();
  }

  /** Evicts oldest registration rows of {@code protocol} so storing one more stays in bound. */
  private void evictOldestSessionRegistrations(String protocol, String incomingIdHash) {
    Long count =
        entityManager
            .createQuery(
                "SELECT COUNT(r) FROM PSSsoSessionRegistration r WHERE r.protocol = :protocol",
                Long.class)
            .setParameter("protocol", protocol)
            .getSingleResult();
    long excess = (count == null ? 0L : count) - MAX_SESSION_REGISTRATIONS + 1L;
    if (excess <= 0) {
      return;
    }
    List<PSSsoSessionRegistration> oldest =
        entityManager
            .createQuery(
                "SELECT r FROM PSSsoSessionRegistration r WHERE r.protocol = :protocol"
                    + " ORDER BY r.createdAt ASC",
                PSSsoSessionRegistration.class)
            .setParameter("protocol", protocol)
            .setMaxResults((int) Math.min(excess + 1, Integer.MAX_VALUE))
            .getResultList();
    long removed = 0;
    for (PSSsoSessionRegistration row : oldest) {
      if (removed >= excess) {
        break;
      }
      if (row.getRegistrationIdHash() != null
          && row.getRegistrationIdHash().equals(incomingIdHash)) {
        continue;
      }
      entityManager.remove(row);
      removed++;
    }
    entityManager.flush();
  }

  /** Evicts oldest revocation tombstones of {@code protocol} so storing one more stays in bound. */
  private void evictOldestSessionRevocations(String protocol) {
    Long count =
        entityManager
            .createQuery(
                "SELECT COUNT(v) FROM PSSsoSessionRevocation v WHERE v.protocol = :protocol",
                Long.class)
            .setParameter("protocol", protocol)
            .getSingleResult();
    long excess = (count == null ? 0L : count) - MAX_SESSION_REVOCATIONS + 1L;
    if (excess <= 0) {
      return;
    }
    List<PSSsoSessionRevocation> oldest =
        entityManager
            .createQuery(
                "SELECT v FROM PSSsoSessionRevocation v WHERE v.protocol = :protocol"
                    + " ORDER BY v.recordedAt ASC",
                PSSsoSessionRevocation.class)
            .setParameter("protocol", protocol)
            .setMaxResults((int) Math.min(excess, Integer.MAX_VALUE))
            .getResultList();
    for (PSSsoSessionRevocation row : oldest) {
      entityManager.remove(row);
    }
    entityManager.flush();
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

  /**
   * Hashes a subject/session-key criterion exactly as lookups do: values are trimmed first and
   * blank is treated as absent ({@code null}), so record and query paths cannot drift apart on
   * whitespace.
   */
  private static String hashOrNull(String value) {
    String trimmed = StringUtils.trimToNull(value);
    return trimmed == null ? null : IPSSsoStateStore.sha256Hex(trimmed);
  }

  private void requireReady() {
    Objects.requireNonNull(entityManager, "entityManager");
    Objects.requireNonNull(writeTransactionTemplate, "writeTransactionTemplate");
    Objects.requireNonNull(readTransactionTemplate, "readTransactionTemplate");
  }
}
