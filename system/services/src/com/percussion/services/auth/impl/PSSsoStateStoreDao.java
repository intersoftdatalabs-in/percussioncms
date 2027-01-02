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
import java.util.Collection;
import java.util.Date;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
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
 * Single-logout records (#9658) reuse the pending-login table under dedicated kinds ({@code
 * OIDC_LOGOUT_JTI} replay rows keyed by the SHA-256 of provider + {@code jti}, {@code SAML_LOGOUT}
 * pending correlations keyed by the SHA-256 of the request ID) with the same fail-closed replay
 * bound and single-use consume semantics as their legacy in-JVM counterparts.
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
  public SessionRegistrationRemovalOutcome removeSessionRegistrationByHandle(
      String userName, String registrationIdHashPrefix, long nowMs) {
    String user = StringUtils.trimToNull(userName);
    String handle = IPSSsoStateStore.normalizeRegistrationHandle(registrationIdHashPrefix);
    if (user == null || handle == null) {
      return SessionRegistrationRemovalOutcome.NOT_FOUND;
    }
    requireReady();
    Date now = new Date(nowMs);
    SessionRegistrationRemovalOutcome outcome =
        writeTransactionTemplate.execute(
            status -> {
              // Expired rows are dead registrations, not live sessions: prune first so the
              // lookup never selects (or counts) a row the caller can no longer see.
              deleteExpiredSessionRegistrations(now);
              // Handle is validated hex, so a plain LIKE prefix cannot carry SQL wildcards; the
              // cap at two rows is enough to distinguish REMOVED from AMBIGUOUS.
              List<PSSsoSessionRegistration> rows =
                  entityManager
                      .createQuery(
                          "SELECT r FROM PSSsoSessionRegistration r WHERE LOWER(r.userName) = :user"
                              + " AND r.expiresAt > :now"
                              + " AND r.registrationIdHash LIKE :prefix",
                          PSSsoSessionRegistration.class)
                      .setParameter("user", user.toLowerCase(Locale.ROOT))
                      .setParameter("now", now)
                      .setParameter("prefix", handle + "%")
                      .setMaxResults(2)
                      .getResultList();
              if (rows.isEmpty()) {
                return SessionRegistrationRemovalOutcome.NOT_FOUND;
              }
              if (rows.size() > 1) {
                return SessionRegistrationRemovalOutcome.AMBIGUOUS;
              }
              entityManager.remove(rows.get(0));
              entityManager.flush();
              return SessionRegistrationRemovalOutcome.REMOVED;
            });
    return outcome == null ? SessionRegistrationRemovalOutcome.NOT_FOUND : outcome;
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
  public List<SessionRegistrationSummary> findSessionRegistrationsByUser(String userName, long nowMs) {
    String user = StringUtils.trimToNull(userName);
    if (user == null) {
      return new ArrayList<>();
    }
    requireReady();
    return readTransactionTemplate.execute(
        status -> {
          List<PSSsoSessionRegistration> rows =
              entityManager
                  .createQuery(
                      "SELECT r FROM PSSsoSessionRegistration r WHERE LOWER(r.userName) = :user"
                          + " AND r.expiresAt > :now ORDER BY r.createdAt ASC",
                      PSSsoSessionRegistration.class)
                  .setParameter("user", user.toLowerCase(Locale.ROOT))
                  .setParameter("now", new Date(nowMs))
                  .getResultList();
          List<SessionRegistrationSummary> matches = new ArrayList<>();
          for (PSSsoSessionRegistration row : rows) {
            matches.add(
                new SessionRegistrationSummary(
                    SessionProtocol.valueOf(row.getProtocol()),
                    row.getProviderId(),
                    IPSSsoStateStore.registrationIdHashPrefix(row.getRegistrationIdHash()),
                    row.getCreatedAt() == null ? 0L : row.getCreatedAt().getTime(),
                    row.getExpiresAt() == null ? 0L : row.getExpiresAt().getTime()));
          }
          return matches;
        });
  }

  @Override
  public int removeSessionRegistrationsByUser(String userName, long nowMs) {
    String user = StringUtils.trimToNull(userName);
    if (user == null) {
      return 0;
    }
    requireReady();
    Date now = new Date(nowMs);
    Integer removed =
        writeTransactionTemplate.execute(
            status -> {
              // Expired rows are dead registrations, not removals: prune so the returned count
              // reflects live rows cleared by the forced sign-out (mirrors the in-memory store).
              deleteExpiredSessionRegistrations(now);
              List<PSSsoSessionRegistration> rows =
                  entityManager
                      .createQuery(
                          "SELECT r FROM PSSsoSessionRegistration r WHERE LOWER(r.userName) = :user",
                          PSSsoSessionRegistration.class)
                      .setParameter("user", user.toLowerCase(Locale.ROOT))
                      .getResultList();
              // Subject-only tombstone per removed row (#9657): blocks in-flight sign-ins for
              // the same subject that started before now on every node, reusing the stored
              // subject hash directly. The session-key hash is deliberately dropped so the
              // tombstone cannot match a later, unrelated session of the same subject — the
              // recordedAt predicate already limits it to pre-sign-out handshakes.
              for (PSSsoSessionRegistration row : rows) {
                if (row.getSubjectHash() != null) {
                  evictOldestSessionRevocations(row.getProtocol());
                  entityManager.persist(
                      newSessionRevocation(
                          SessionProtocol.valueOf(row.getProtocol()),
                          row.getProviderId(),
                          row.getSubjectHash(),
                          null,
                          nowMs));
                }
                entityManager.remove(row);
              }
              // Account-scoped tombstones (#9657): recorded independently of existing rows so an
              // in-flight handshake with no registration yet (first sign-in, linked identity not
              // yet registered) is revoked at callback completion on every node.
              persistAccountRevocations(user, nowMs);
              entityManager.flush();
              return rows.size();
            });
    return removed == null ? 0 : removed;
  }

  @Override
  public List<ProviderSessionSummary> findSessionRegistrationsByProvider(
      String providerId, long nowMs) {
    String provider = StringUtils.trimToNull(providerId);
    if (provider == null) {
      return new ArrayList<>();
    }
    requireReady();
    return readTransactionTemplate.execute(
        status -> {
          List<PSSsoSessionRegistration> rows =
              entityManager
                  .createQuery(
                      "SELECT r FROM PSSsoSessionRegistration r WHERE r.providerId = :provider"
                          + " AND r.expiresAt > :now ORDER BY r.createdAt ASC",
                      PSSsoSessionRegistration.class)
                  .setParameter("provider", provider)
                  .setParameter("now", new Date(nowMs))
                  .getResultList();
          List<ProviderSessionSummary> matches = new ArrayList<>();
          for (PSSsoSessionRegistration row : rows) {
            matches.add(
                new ProviderSessionSummary(
                    SessionProtocol.valueOf(row.getProtocol()),
                    row.getProviderId(),
                    row.getUserName(),
                    IPSSsoStateStore.registrationIdHashPrefix(row.getRegistrationIdHash()),
                    row.getCreatedAt() == null ? 0L : row.getCreatedAt().getTime(),
                    row.getExpiresAt() == null ? 0L : row.getExpiresAt().getTime()));
          }
          return matches;
        });
  }

  @Override
  public int removeSessionRegistrationsByProvider(String providerId, long nowMs) {
    String provider = StringUtils.trimToNull(providerId);
    if (provider == null) {
      return 0;
    }
    requireReady();
    Date now = new Date(nowMs);
    Integer removed =
        writeTransactionTemplate.execute(
            status -> {
              // Expired rows are dead registrations, not removals: prune so the returned count
              // reflects live rows cleared by the kill switch (mirrors the by-user removal).
              deleteExpiredSessionRegistrations(now);
              List<PSSsoSessionRegistration> rows =
                  entityManager
                      .createQuery(
                          "SELECT r FROM PSSsoSessionRegistration r WHERE r.providerId = :provider",
                          PSSsoSessionRegistration.class)
                      .setParameter("provider", provider)
                      .getResultList();
              // Subject-only tombstone per removed row (#9911, mirroring #9657): blocks
              // in-flight sign-ins for the same subject that started before now on every node,
              // reusing the stored subject hash directly. Other providers are untouched.
              for (PSSsoSessionRegistration row : rows) {
                if (row.getSubjectHash() != null) {
                  evictOldestSessionRevocations(row.getProtocol());
                  entityManager.persist(
                      newSessionRevocation(
                          SessionProtocol.valueOf(row.getProtocol()),
                          row.getProviderId(),
                          row.getSubjectHash(),
                          null,
                          nowMs));
                }
                entityManager.remove(row);
              }
              entityManager.flush();
              return rows.size();
            });
    return removed == null ? 0 : removed;
  }

  @Override
  public List<ProviderSessionRegistrationClaim> findSessionRegistrationClaimsByProvider(
      String providerId, long nowMs) {
    String provider = StringUtils.trimToNull(providerId);
    if (provider == null) {
      return new ArrayList<>();
    }
    requireReady();
    return readTransactionTemplate.execute(
        status -> {
          List<PSSsoSessionRegistration> rows =
              entityManager
                  .createQuery(
                      "SELECT r FROM PSSsoSessionRegistration r WHERE r.providerId = :provider"
                          + " AND r.expiresAt > :now ORDER BY r.createdAt ASC",
                      PSSsoSessionRegistration.class)
                  .setParameter("provider", provider)
                  .setParameter("now", new Date(nowMs))
                  .getResultList();
          List<ProviderSessionRegistrationClaim> matches = new ArrayList<>();
          for (PSSsoSessionRegistration row : rows) {
            // Full hash is the internal exact-claim key (#9944); it never leaves the server
            // boundary (admin inspection uses the prefix-only summary above).
            matches.add(
                new ProviderSessionRegistrationClaim(
                    SessionProtocol.valueOf(row.getProtocol()),
                    row.getProviderId(),
                    row.getUserName(),
                    row.getRegistrationIdHash(),
                    row.getCreatedAt() == null ? 0L : row.getCreatedAt().getTime(),
                    row.getExpiresAt() == null ? 0L : row.getExpiresAt().getTime()));
          }
          return matches;
        });
  }

  @Override
  public int removeClaimedSessionRegistrationsByProvider(
      String providerId, long nowMs, Collection<String> registrationIdHashes) {
    String provider = StringUtils.trimToNull(providerId);
    if (provider == null || registrationIdHashes == null || registrationIdHashes.isEmpty()) {
      return 0;
    }
    List<String> claimed = new ArrayList<>();
    Set<String> seen = new HashSet<>();
    for (String hash : registrationIdHashes) {
      String trimmed = StringUtils.trimToNull(hash);
      if (trimmed != null && seen.add(trimmed)) {
        claimed.add(trimmed);
      }
    }
    if (claimed.isEmpty()) {
      return 0;
    }
    requireReady();
    Date now = new Date(nowMs);
    Integer removed =
        writeTransactionTemplate.execute(
            status -> {
              // One transaction for the whole claim: only rows named by the caller's snapshot
              // (exact provider + full registration-id hash) are removed, so a registration
              // created concurrently after the snapshot survives instead of being silently
              // deleted by a find-then-delete race (#9944). Per-hash selects avoid an unbounded
              // IN list against provider parameter limits.
              deleteExpiredSessionRegistrations(now);
              int count = 0;
              for (String hash : claimed) {
                List<PSSsoSessionRegistration> rows =
                    entityManager
                        .createQuery(
                            "SELECT r FROM PSSsoSessionRegistration r WHERE r.providerId = :provider"
                                + " AND r.registrationIdHash = :id",
                            PSSsoSessionRegistration.class)
                        .setParameter("provider", provider)
                        .setParameter("id", hash)
                        .getResultList();
                for (PSSsoSessionRegistration row : rows) {
                  if (row.getSubjectHash() != null) {
                    evictOldestSessionRevocations(row.getProtocol());
                    entityManager.persist(
                        newSessionRevocation(
                            SessionProtocol.valueOf(row.getProtocol()),
                            row.getProviderId(),
                            row.getSubjectHash(),
                            null,
                            nowMs));
                  }
                  entityManager.remove(row);
                  count++;
                }
              }
              entityManager.flush();
              return count;
            });
    return removed == null ? 0 : removed;
  }

  @Override
  public int recordAccountSessionRevocation(
      String userName, long recordedAtEpochMs, long expiryEpochMs) {
    String key = IPSSsoStateStore.accountRevocationProviderKey(userName);
    if (key == null) {
      return 0;
    }
    requireReady();
    Date recorded = new Date(recordedAtEpochMs);
    Integer inserted =
        writeTransactionTemplate.execute(
            status -> {
              deleteExpiredSessionRevocations(recorded);
              int count = 0;
              for (SessionProtocol protocol : SessionProtocol.values()) {
                evictOldestSessionRevocations(protocol.name());
                PSSsoSessionRevocation row = new PSSsoSessionRevocation();
                row.setRevocationIdHash(IPSSsoStateStore.sha256Hex(UUID.randomUUID().toString()));
                row.setProtocol(protocol.name());
                row.setProviderId(key);
                row.setSubjectHash(null);
                row.setSessionKeyHash(null);
                row.setRecordedAt(recorded);
                row.setExpiresAt(new Date(expiryEpochMs));
                entityManager.persist(row);
                count++;
              }
              entityManager.flush();
              return count;
            });
    return inserted == null ? 0 : inserted;
  }

  @Override
  public boolean isAccountSessionRevoked(
      SessionProtocol protocol, String userName, long signInStartedAtEpochMs, long nowMs) {
    if (protocol == null) {
      return false;
    }
    String key = IPSSsoStateStore.accountRevocationProviderKey(userName);
    if (key == null) {
      return false;
    }
    requireReady();
    Boolean revoked =
        writeTransactionTemplate.execute(
            status -> {
              deleteExpiredSessionRevocations(new Date(nowMs));
              Long count =
                  entityManager
                      .createQuery(
                          "SELECT COUNT(v) FROM PSSsoSessionRevocation v WHERE v.protocol = :protocol"
                              + " AND v.providerId = :provider AND v.recordedAt >= :started"
                              + " AND v.expiresAt > :now",
                          Long.class)
                      .setParameter("protocol", protocol.name())
                      .setParameter("provider", key)
                      .setParameter("started", new Date(signInStartedAtEpochMs))
                      .setParameter("now", new Date(nowMs))
                      .getSingleResult();
              return count != null && count > 0L;
            });
    return Boolean.TRUE.equals(revoked);
  }

  /** Records one wildcard account-scoped tombstone per protocol for {@code userName} (#9657). */
  private void persistAccountRevocations(String userName, long recordedAtEpochMs) {
    String key = IPSSsoStateStore.accountRevocationProviderKey(userName);
    if (key == null) {
      return;
    }
    for (SessionProtocol protocol : SessionProtocol.values()) {
      evictOldestSessionRevocations(protocol.name());
      entityManager.persist(newSessionRevocation(protocol, key, null, null, recordedAtEpochMs));
    }
  }

  private static PSSsoSessionRevocation newSessionRevocation(
      SessionProtocol protocol,
      String providerId,
      String subjectHash,
      String sessionKeyHash,
      long recordedAtEpochMs) {
    PSSsoSessionRevocation tombstone = new PSSsoSessionRevocation();
    tombstone.setRevocationIdHash(IPSSsoStateStore.sha256Hex(UUID.randomUUID().toString()));
    tombstone.setProtocol(protocol.name());
    tombstone.setProviderId(providerId);
    tombstone.setSubjectHash(subjectHash);
    tombstone.setSessionKeyHash(sessionKeyHash);
    tombstone.setRecordedAt(new Date(recordedAtEpochMs));
    tombstone.setExpiresAt(new Date(recordedAtEpochMs + SESSION_REVOCATION_TTL_MILLIS));
    return tombstone;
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
  public LogoutJtiInsertOutcome insertLogoutJtiIfAbsent(
      String providerId, String jti, long expiryEpochMs, long nowMs, int maxEntries) {
    String provider = StringUtils.trimToNull(providerId);
    String tokenId = StringUtils.trimToNull(jti);
    if (provider == null || tokenId == null) {
      return LogoutJtiInsertOutcome.REPLAY;
    }
    requireReady();
    String key = logoutJtiHash(provider, tokenId);
    Date now = new Date(nowMs);
    int bound = maxEntries > 0 ? maxEntries : MAX_LOGOUT_JTI_REPLAY_ENTRIES;
    try {
      LogoutJtiInsertOutcome outcome =
          writeTransactionTemplate.execute(
              status -> {
                deleteExpiredPending(now);
                Optional<PSSsoPendingLogin> existing = findPending(key);
                if (existing.isPresent()) {
                  // Any live row for this composite hash is a replay sighting; fail closed also
                  // when the row somehow carries a different kind (hash-space collision guard).
                  return LogoutJtiInsertOutcome.REPLAY;
                }
                Long count =
                    entityManager
                        .createQuery(
                            "SELECT COUNT(p) FROM PSSsoPendingLogin p WHERE p.kind = :kind",
                            Long.class)
                        .setParameter("kind", PSSsoPendingLogin.KIND_OIDC_LOGOUT_JTI)
                        .getSingleResult();
                if (count != null && count >= bound) {
                  // Fail closed: never evict an unexpired jti to admit a new token.
                  return LogoutJtiInsertOutcome.AT_CAPACITY;
                }
                PSSsoPendingLogin row = new PSSsoPendingLogin();
                row.setStateKey(key);
                row.setKind(PSSsoPendingLogin.KIND_OIDC_LOGOUT_JTI);
                row.setProviderId(provider);
                row.setCreatedAt(now);
                row.setExpiresAt(new Date(expiryEpochMs));
                entityManager.persist(row);
                entityManager.flush();
                return LogoutJtiInsertOutcome.INSERTED;
              });
      return outcome == null ? LogoutJtiInsertOutcome.REPLAY : outcome;
    } catch (RuntimeException e) {
      if (!isConstraintViolation(e)) {
        // Genuine store failure: propagate so the caller answers retryably (5xx), still
        // fail-closed, instead of misclassifying every token as a replay.
        throw e;
      }
      // Lost the primary-key race: another node recorded this jti first. Never log the jti.
      log.debug("OIDC logout jti insert rejected for a recorded token id: {}", e.getMessage());
      return LogoutJtiInsertOutcome.REPLAY;
    }
  }

  @Override
  public void releaseLogoutJti(String providerId, String jti) {
    String provider = StringUtils.trimToNull(providerId);
    String tokenId = StringUtils.trimToNull(jti);
    if (provider == null || tokenId == null) {
      return;
    }
    requireReady();
    String key = logoutJtiHash(provider, tokenId);
    writeTransactionTemplate.executeWithoutResult(
        status ->
            entityManager
                .createQuery(
                    "DELETE FROM PSSsoPendingLogin p WHERE p.stateKey = :key AND p.kind = :kind")
                .setParameter("key", key)
                .setParameter("kind", PSSsoPendingLogin.KIND_OIDC_LOGOUT_JTI)
                .executeUpdate());
  }

  @Override
  public int logoutJtiReplayCount() {
    return pendingCount(PSSsoPendingLogin.KIND_OIDC_LOGOUT_JTI);
  }

  @Override
  public void storePendingLogout(
      String providerId, String requestId, long createdAtEpochMs, long expiryEpochMs) {
    String provider = StringUtils.trimToNull(providerId);
    if (provider == null) {
      throw new IllegalArgumentException("pending logout providerId is required");
    }
    String trimmedRequestId = StringUtils.trimToNull(requestId);
    if (trimmedRequestId == null) {
      throw new IllegalArgumentException("pending logout requestId is required");
    }
    requireReady();
    String key = IPSSsoStateStore.sha256Hex(trimmedRequestId);
    Date created = new Date(createdAtEpochMs);
    writeTransactionTemplate.executeWithoutResult(
        status -> {
          deleteExpiredPending(created);
          evictOldestPending(PSSsoPendingLogin.KIND_SAML_LOGOUT, key, MAX_PENDING_LOGOUTS);
          PSSsoPendingLogin row = new PSSsoPendingLogin();
          row.setStateKey(key);
          row.setKind(PSSsoPendingLogin.KIND_SAML_LOGOUT);
          row.setProviderId(provider);
          row.setCreatedAt(created);
          row.setExpiresAt(new Date(expiryEpochMs));
          entityManager.merge(row);
          entityManager.flush();
        });
  }

  @Override
  public boolean consumePendingLogout(String providerId, String requestId, long nowMs) {
    String trimmedRequestId = StringUtils.trimToNull(requestId);
    if (trimmedRequestId == null) {
      return false;
    }
    requireReady();
    String key = IPSSsoStateStore.sha256Hex(trimmedRequestId);
    Date now = new Date(nowMs);
    Boolean consumed =
        writeTransactionTemplate.execute(
            status -> {
              Optional<PSSsoPendingLogin> found = findPending(key);
              if (found.isEmpty()
                  || !PSSsoPendingLogin.KIND_SAML_LOGOUT.equals(found.get().getKind())) {
                // No pending logout for this hash (a different kind owns the key: leave it be).
                return false;
              }
              PSSsoPendingLogin row = found.get();
              // Single-use: delete before validation so mismatch/expiry also burns the record.
              entityManager.remove(row);
              entityManager.flush();
              if (row.getExpiresAt() == null || !row.getExpiresAt().after(now)) {
                return false;
              }
              return providerEquals(row.getProviderId(), providerId);
            });
    return Boolean.TRUE.equals(consumed);
  }

  @Override
  public int pendingLogoutCount() {
    return pendingCount(PSSsoPendingLogin.KIND_SAML_LOGOUT);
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

  /**
   * Evicts oldest revocation tombstones of {@code protocol} so storing one more stays in bound.
   * Full wildcards (subject and session-key hashes both absent — the provider-wide kill-switch
   * tombstone and account-scoped tombstones) are exempt from cap eviction (#9944): the cap counts
   * and evicts non-wildcard rows only (oldest first), so per-row tombstones written while clearing
   * a provider cannot evict the provider wildcard and resurrect its kill. A wildcard leaves the
   * store only by expiry ({@code deleteExpiredSessionRevocations}); there is no cap path that
   * removes one.
   */
  private void evictOldestSessionRevocations(String protocol) {
    Long count =
        entityManager
            .createQuery(
                "SELECT COUNT(v) FROM PSSsoSessionRevocation v WHERE v.protocol = :protocol"
                    + " AND (v.subjectHash IS NOT NULL OR v.sessionKeyHash IS NOT NULL)",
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
                    + " AND (v.subjectHash IS NOT NULL OR v.sessionKeyHash IS NOT NULL)"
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
    evictOldestPending(kind, incomingStateKey, MAX_PENDING_LOGINS);
  }

  /** Evicts oldest rows of {@code kind} so storing one more stays within {@code maxEntries}. */
  private void evictOldestPending(String kind, String incomingStateKey, int maxEntries) {
    Long count =
        entityManager
            .createQuery(
                "SELECT COUNT(p) FROM PSSsoPendingLogin p WHERE p.kind = :kind", Long.class)
            .setParameter("kind", kind)
            .getSingleResult();
    long excess = (count == null ? 0L : count) - maxEntries + 1L;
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

  /**
   * Composite replay key for one logout token: SHA-256 of provider and {@code jti} joined by NUL
   * (mirrors the legacy in-service map key, hashed so neither value is retained raw). Must stay in
   * lockstep with the in-memory store's identical helper.
   */
  private static String logoutJtiHash(String providerId, String jti) {
    return IPSSsoStateStore.sha256Hex(providerId + "\u0000" + jti);
  }

  /** Provider comparison with the same trim-to-null normalization used when recording. */
  private static boolean providerEquals(String storedProviderId, String presentedProviderId) {
    String presented = StringUtils.trimToNull(presentedProviderId);
    return presented != null && presented.equals(storedProviderId);
  }

  private void requireReady() {
    Objects.requireNonNull(entityManager, "entityManager");
    Objects.requireNonNull(writeTransactionTemplate, "writeTransactionTemplate");
    Objects.requireNonNull(readTransactionTemplate, "readTransactionTemplate");
  }
}
