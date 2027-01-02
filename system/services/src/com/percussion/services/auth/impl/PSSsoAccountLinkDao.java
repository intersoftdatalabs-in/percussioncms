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

import com.percussion.services.auth.data.PSSsoAccountLink;
import com.percussion.services.auth.data.PSSsoAccountLinkImport;
import com.percussion.services.auth.sso.IPSSsoAccountLinkService;
import com.percussion.services.auth.sso.IPSSsoStateStore;
import com.percussion.services.auth.sso.PSSsoLinkedIdentity;
import com.percussion.system.utils.PSBaseBean;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import java.util.ArrayList;
import java.util.Date;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Pattern;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Database-backed {@link IPSSsoAccountLinkService} (#9706) over {@code PSX_SSO_ACCOUNT_LINK};
 * the shared store every cluster node uses in production, replacing the node-local {@code
 * rxconfig/SsoIdp/account-links.json} registry of the legacy file implementation.
 *
 * <p>Uniqueness is enforced by the {@code LINK_KEY} primary key (SHA-256 of the normalized
 * provider id and the subject) plus a unique schema index on {@code (PROVIDER_ID_NORM,
 * SUBJECT_HASH)}: an external identity can be linked to at most one CMS user on every node, and
 * a concurrent link on another node that loses the primary-key race is re-read and reported as
 * the existing link (same user) or the already-linked conflict (different user) — never as a
 * second row. Provider and user-name matching stays case-insensitive and subject matching stays
 * constant-time, exactly as the legacy registry behaved; a CMS user may still hold several
 * subjects for one provider (the per-user lookup is a non-unique index, not a constraint).
 *
 * <p>Failures propagate as {@link RuntimeException} so callers fail closed instead of silently
 * falling back to per-node state. Single-node/test deployments without the database bean keep
 * the legacy JSON registry in {@code SsoAccountLinkService}.
 */
@PSBaseBean("sys_ssoAccountLinkStore")
public class PSSsoAccountLinkDao implements IPSSsoAccountLinkService {

  private static final Logger log = LogManager.getLogger(PSSsoAccountLinkDao.class);

  /** Marker key recording the one-time legacy JSON import (#9706). */
  static final String LEGACY_IMPORT_KEY = "legacy-json-v1";

  private static final Pattern PROVIDER_ID = Pattern.compile("[A-Za-z][A-Za-z0-9_.-]{0,63}");
  private static final Pattern USER_NAME = Pattern.compile("[A-Za-z0-9._@+|~-]{1,128}");
  private static final int MAX_SUBJECT_LENGTH = 512;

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
  public boolean isDatabaseBacked() {
    return true;
  }

  @Override
  public Optional<PSSsoLinkedIdentity> findLink(String providerId, String subject) {
    String provider = cleanProviderId(providerId);
    String subj = cleanSubject(subject);
    if (provider == null || subj == null) {
      return Optional.empty();
    }
    requireReady();
    String providerNorm = normalize(provider);
    String subjectHash = IPSSsoStateStore.sha256Hex(subj);
    return readTransactionTemplate.execute(
        status -> {
          List<PSSsoAccountLink> rows =
              entityManager
                  .createQuery(
                      "SELECT l FROM PSSsoAccountLink l WHERE l.providerIdNorm = :provider"
                          + " AND l.subjectHash = :subjectHash",
                      PSSsoAccountLink.class)
                  .setParameter("provider", providerNorm)
                  .setParameter("subjectHash", subjectHash)
                  .getResultList();
          for (PSSsoAccountLink row : rows) {
            // constant-time re-verification of the raw subject (hash-collision guard)
            if (IPSSsoStateStore.constantTimeEquals(row.getSubject(), subj)) {
              return Optional.of(toIdentity(row));
            }
          }
          return Optional.empty();
        });
  }

  @Override
  public List<PSSsoLinkedIdentity> linksForUser(String userName) {
    String user = cleanUserName(userName);
    if (user == null) {
      return List.of();
    }
    requireReady();
    return readTransactionTemplate.execute(
        status -> {
          List<PSSsoAccountLink> rows =
              entityManager
                  .createQuery(
                      "SELECT l FROM PSSsoAccountLink l WHERE l.userNameNorm = :user"
                          + " ORDER BY l.linkedAt ASC, l.providerIdNorm ASC, l.subjectHash ASC",
                      PSSsoAccountLink.class)
                  .setParameter("user", normalize(user))
                  .getResultList();
          List<PSSsoLinkedIdentity> out = new ArrayList<>();
          for (PSSsoAccountLink row : rows) {
            out.add(toIdentity(row));
          }
          return out;
        });
  }

  @Override
  public PSSsoLinkedIdentity link(
      String providerId, String providerType, String subject, String userName) {
    String provider = requireProviderId(providerId);
    String type = requireProviderType(providerType);
    String subj = requireSubject(subject);
    String user = requireUserName(userName);
    requireReady();
    String linkKey = linkKey(provider, subj);
    long nowMs = System.currentTimeMillis();
    try {
      PSSsoLinkedIdentity stored =
          writeTransactionTemplate.execute(
              status -> {
                PSSsoAccountLink existing = entityManager.find(PSSsoAccountLink.class, linkKey);
                if (existing != null
                    && IPSSsoStateStore.constantTimeEquals(existing.getSubject(), subj)) {
                  if (!normalize(existing.getUserName()).equals(normalize(user))) {
                    throw new IllegalStateException(ALREADY_LINKED_TO_OTHER);
                  }
                  return toIdentity(existing);
                }
                PSSsoAccountLink row = toRow(provider, type, subj, user, nowMs);
                entityManager.persist(row);
                entityManager.flush();
                return toIdentity(row);
              });
      return Objects.requireNonNull(stored, "stored link");
    } catch (IllegalStateException e) {
      throw e;
    } catch (RuntimeException e) {
      if (!isConstraintViolation(e)) {
        throw e;
      }
      // Lost the primary-key race: another node recorded this identity first. Re-read in a fresh
      // transaction and surface the winner as this call's result (or the conflict), never a
      // duplicate row and never the raw subject in a log line.
      log.debug("SSO account-link insert lost a uniqueness race: {}", e.getMessage());
      Optional<PSSsoLinkedIdentity> winner = findLink(provider, subj);
      if (winner.isPresent()) {
        if (!normalize(winner.get().userName()).equals(normalize(user))) {
          throw new IllegalStateException(ALREADY_LINKED_TO_OTHER);
        }
        return winner.get();
      }
      throw e;
    }
  }

  @Override
  public boolean unlink(String userName, String providerId, String subject) {
    String user = cleanUserName(userName);
    String provider = cleanProviderId(providerId);
    String subj = cleanSubject(subject);
    if (user == null || provider == null || subj == null) {
      return false;
    }
    requireReady();
    String subjectHash = IPSSsoStateStore.sha256Hex(subj);
    Boolean removed =
        writeTransactionTemplate.execute(
            status -> {
              List<PSSsoAccountLink> rows =
                  entityManager
                      .createQuery(
                          "SELECT l FROM PSSsoAccountLink l WHERE l.userNameNorm = :user"
                              + " AND l.providerIdNorm = :provider AND l.subjectHash = :subjectHash",
                          PSSsoAccountLink.class)
                      .setParameter("user", normalize(user))
                      .setParameter("provider", normalize(provider))
                      .setParameter("subjectHash", subjectHash)
                      .getResultList();
              boolean any = false;
              for (PSSsoAccountLink row : rows) {
                if (IPSSsoStateStore.constantTimeEquals(row.getSubject(), subj)) {
                  entityManager.remove(row);
                  any = true;
                }
              }
              if (any) {
                entityManager.flush();
              }
              return any;
            });
    return Boolean.TRUE.equals(removed);
  }

  @Override
  public int linkCount() {
    requireReady();
    Long count =
        readTransactionTemplate.execute(
            status ->
                entityManager
                    .createQuery("SELECT COUNT(l) FROM PSSsoAccountLink l", Long.class)
                    .getSingleResult());
    return count == null ? 0 : count.intValue();
  }

  @Override
  public boolean isLegacyImportRecorded() {
    requireReady();
    return readTransactionTemplate.execute(
        status -> entityManager.find(PSSsoAccountLinkImport.class, LEGACY_IMPORT_KEY) != null);
  }

  @Override
  public boolean importLegacyLinksIfNeeded(List<PSSsoLinkedIdentity> links) {
    requireReady();
    try {
      Boolean imported =
          writeTransactionTemplate.execute(
              status -> {
                if (entityManager.find(PSSsoAccountLinkImport.class, LEGACY_IMPORT_KEY) != null) {
                  return false;
                }
                List<PSSsoLinkedIdentity> valid = validLinks(links);
                Long count =
                    entityManager
                        .createQuery("SELECT COUNT(l) FROM PSSsoAccountLink l", Long.class)
                        .getSingleResult();
                if (count != null && count > 0L) {
                  // Links already exist (created in the database before any node imported):
                  // record the marker so the legacy file is never resurrected over them. This
                  // also holds when the legacy payload has no valid links: there is nothing
                  // left to import, and leaving the marker unrecorded would keep
                  // SSO_ACCOUNT_LINKS stuck at pending-import WARN indefinitely (#9966).
                  recordMarker();
                  return true;
                }
                if (valid.isEmpty()) {
                  // No legacy links on this node: leave no marker so a node still holding the
                  // legacy registry can perform the import later.
                  return false;
                }
                insertLegacyLinks(valid);
                recordMarker();
                entityManager.flush();
                return true;
              });
      return Boolean.TRUE.equals(imported);
    } catch (RuntimeException e) {
      if (!isConstraintViolation(e)) {
        throw e;
      }
      // Another node won the import race; its transaction recorded the marker row.
      log.debug("Legacy SSO account-link import lost a uniqueness race: {}", e.getMessage());
      return false;
    }
  }

  // ---------------------------------------------------------------- internals

  /** Persists deduped legacy links in payload order; the first entry per identity wins. */
  private void insertLegacyLinks(List<PSSsoLinkedIdentity> valid) {
    Set<String> seen = new LinkedHashSet<>();
    for (PSSsoLinkedIdentity link : valid) {
      String key = linkKey(link.providerId(), link.subject());
      if (!seen.add(key) || entityManager.find(PSSsoAccountLink.class, key) != null) {
        continue;
      }
      long linkedAt =
          link.linkedAtEpochMs() > 0L ? link.linkedAtEpochMs() : System.currentTimeMillis();
      entityManager.persist(
          toRow(
              link.providerId().trim(),
              link.providerType().trim().toUpperCase(Locale.ROOT),
              link.subject().trim(),
              link.userName().trim(),
              linkedAt));
    }
  }

  private void recordMarker() {
    PSSsoAccountLinkImport marker = new PSSsoAccountLinkImport();
    marker.setImportKey(LEGACY_IMPORT_KEY);
    marker.setImportedAt(new Date());
    entityManager.persist(marker);
  }

  /** Keeps only well-formed links, preserving payload order (first duplicate wins later). */
  private static List<PSSsoLinkedIdentity> validLinks(List<PSSsoLinkedIdentity> links) {
    if (links == null || links.isEmpty()) {
      return List.of();
    }
    List<PSSsoLinkedIdentity> out = new ArrayList<>();
    for (PSSsoLinkedIdentity link : links) {
      if (link == null) {
        continue;
      }
      try {
        out.add(
            new PSSsoLinkedIdentity(
                requireProviderId(link.providerId()),
                requireProviderType(link.providerType()),
                requireSubject(link.subject()),
                requireUserName(link.userName()),
                link.linkedAtEpochMs()));
      } catch (IllegalArgumentException e) {
        // Skip malformed legacy entries instead of failing the whole import (the legacy JSON
        // parser already drops them; this guards direct callers too).
        continue;
      }
    }
    return out;
  }

  private static PSSsoAccountLink toRow(
      String provider, String type, String subject, String user, long linkedAtMs) {
    PSSsoAccountLink row = new PSSsoAccountLink();
    row.setLinkKey(linkKey(provider, subject));
    row.setProviderId(provider);
    row.setProviderIdNorm(normalize(provider));
    row.setProviderType(type);
    row.setSubject(subject);
    row.setSubjectHash(IPSSsoStateStore.sha256Hex(subject));
    row.setUserName(user);
    row.setUserNameNorm(normalize(user));
    row.setLinkedAt(new Date(linkedAtMs));
    return row;
  }

  private static PSSsoLinkedIdentity toIdentity(PSSsoAccountLink row) {
    long linkedAt = row.getLinkedAt() == null ? 0L : row.getLinkedAt().getTime();
    return new PSSsoLinkedIdentity(
        row.getProviderId(), row.getProviderType(), row.getSubject(), row.getUserName(), linkedAt);
  }

  /** SHA-256 of normalized provider + NUL + subject: the cross-node uniqueness key. */
  private static String linkKey(String providerId, String subject) {
    return IPSSsoStateStore.sha256Hex(normalize(providerId) + "\u0000" + subject);
  }

  static String normalize(String value) {
    return value.trim().toLowerCase(Locale.ROOT);
  }

  static String cleanProviderId(String providerId) {
    String value = StringUtils.trimToNull(providerId);
    return value != null && PROVIDER_ID.matcher(value).matches() ? value : null;
  }

  static String cleanSubject(String subject) {
    String value = StringUtils.trimToNull(subject);
    return value != null && value.length() <= MAX_SUBJECT_LENGTH ? value : null;
  }

  static String cleanUserName(String userName) {
    String value = StringUtils.trimToNull(userName);
    return value != null && USER_NAME.matcher(value).matches() ? value : null;
  }

  private static String requireProviderId(String providerId) {
    String value = cleanProviderId(providerId);
    if (value == null) {
      throw new IllegalArgumentException("Invalid identity provider id");
    }
    return value;
  }

  private static String requireProviderType(String providerType) {
    String value = StringUtils.trimToEmpty(providerType).toUpperCase(Locale.ROOT);
    if (!"OIDC".equals(value) && !"SAML".equals(value)) {
      throw new IllegalArgumentException("Invalid identity provider type");
    }
    return value;
  }

  private static String requireSubject(String subject) {
    String value = cleanSubject(subject);
    if (value == null) {
      throw new IllegalArgumentException("Identity subject is required");
    }
    return value;
  }

  private static String requireUserName(String userName) {
    String value = cleanUserName(userName);
    if (value == null) {
      throw new IllegalArgumentException("Invalid CMS user name");
    }
    return value;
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
