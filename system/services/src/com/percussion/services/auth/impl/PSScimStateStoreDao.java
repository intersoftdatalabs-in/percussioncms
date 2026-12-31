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

import com.percussion.services.auth.data.PSScimConfig;
import com.percussion.services.auth.data.PSScimDeactivatedUser;
import com.percussion.services.auth.data.PSScimLegacyImport;
import com.percussion.services.auth.data.PSScimResourceMetadata;
import com.percussion.services.auth.data.PSScimToken;
import com.percussion.services.auth.scim.IPSScimStateStore;
import com.percussion.services.auth.scim.PSScimConfigState;
import com.percussion.services.auth.scim.PSScimEnterprise;
import com.percussion.services.auth.scim.PSScimMetadataEntry;
import com.percussion.services.auth.scim.PSScimMetadataSnapshot;
import com.percussion.services.auth.scim.PSScimTokenRecord;
import com.percussion.system.utils.PSBaseBean;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Database-backed {@link IPSScimStateStore} (#9705) over {@code PSX_SCIM_CONFIG}, {@code
 * PSX_SCIM_TOKEN}, {@code PSX_SCIM_DEACTIVATED_USER}, {@code PSX_SCIM_RESOURCE_METADATA}, and
 * {@code PSX_SCIM_LEGACY_IMPORT}; the production default shared by every cluster node.
 *
 * <p>The configuration document is versioned: {@link #saveConfigIfVersion} issues a conditional
 * {@code UPDATE ... WHERE VERSION = :expected} so a concurrent token create/revoke/last-used update
 * from another node surfaces as {@code false} and the caller re-reads and retries instead of
 * silently losing a mutation. Deactivation and metadata mutations are per-row inserts, updates, or
 * deletes and need no document-level lock; an insert that loses a primary-key race (another node
 * recorded the same row first) is treated as the intended no-op. Only token hashes are persisted —
 * plaintext bearer tokens never reach this store and are never logged.
 */
@PSBaseBean("sys_scimStateStore")
public class PSScimStateStoreDao implements IPSScimStateStore {

  private static final Logger log = LogManager.getLogger(PSScimStateStoreDao.class);

  /** Marker key recording the one-time legacy JSON import (#9705). */
  static final String LEGACY_IMPORT_KEY = "legacy-json-v1";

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

  // ---------------------------------------------------------------- config

  @Override
  public PSScimConfigState loadConfig() {
    requireReady();
    return readTransactionTemplate.execute(
        status -> {
          PSScimConfig row = entityManager.find(PSScimConfig.class, PSScimConfig.SINGLETON_ID);
          boolean enabled = row != null && row.isEnabledFlag();
          long version = row == null ? 0L : row.getVersion();
          List<PSScimToken> tokenRows =
              entityManager
                  .createQuery(
                      "SELECT t FROM PSScimToken t ORDER BY t.sortOrder ASC, t.tokenId ASC",
                      PSScimToken.class)
                  .getResultList();
          List<PSScimTokenRecord> tokens = new ArrayList<>();
          for (PSScimToken tokenRow : tokenRows) {
            tokens.add(toRecord(tokenRow));
          }
          return new PSScimConfigState(enabled, tokens, version);
        });
  }

  @Override
  public boolean saveConfigIfVersion(
      long expectedVersion, boolean enabled, List<PSScimTokenRecord> tokens) {
    requireReady();
    List<PSScimTokenRecord> safeTokens = tokens == null ? List.of() : tokens;
    try {
      Boolean saved =
          writeTransactionTemplate.execute(
              status -> {
                if (expectedVersion == 0L) {
                  if (entityManager.find(PSScimConfig.class, PSScimConfig.SINGLETON_ID) != null) {
                    return false;
                  }
                  PSScimConfig row = new PSScimConfig();
                  row.setConfigId(PSScimConfig.SINGLETON_ID);
                  row.setEnabledFlag(enabled);
                  row.setVersion(1L);
                  entityManager.persist(row);
                } else {
                  int updated =
                      entityManager
                          .createQuery(
                              "UPDATE PSScimConfig c SET c.enabled = :enabled,"
                                  + " c.version = :next WHERE c.configId = :id"
                                  + " AND c.version = :expected")
                          .setParameter("enabled", enabled ? "Y" : "N")
                          .setParameter("next", expectedVersion + 1L)
                          .setParameter("id", PSScimConfig.SINGLETON_ID)
                          .setParameter("expected", expectedVersion)
                          .executeUpdate();
                  if (updated != 1) {
                    return false;
                  }
                }
                replaceTokens(safeTokens);
                entityManager.flush();
                return true;
              });
      return Boolean.TRUE.equals(saved);
    } catch (RuntimeException e) {
      if (isConstraintViolation(e)) {
        // Lost a race creating the initial row: another node's document won; caller retries.
        return false;
      }
      throw e;
    }
  }

  @Override
  public void saveConfig(boolean enabled, List<PSScimTokenRecord> tokens) {
    requireReady();
    List<PSScimTokenRecord> safeTokens = tokens == null ? List.of() : tokens;
    writeTransactionTemplate.executeWithoutResult(
        status -> {
          PSScimConfig row = entityManager.find(PSScimConfig.class, PSScimConfig.SINGLETON_ID);
          if (row == null) {
            row = new PSScimConfig();
            row.setConfigId(PSScimConfig.SINGLETON_ID);
            row.setEnabledFlag(enabled);
            row.setVersion(1L);
            entityManager.persist(row);
          } else {
            row.setEnabledFlag(enabled);
            row.setVersion(row.getVersion() + 1L);
            entityManager.merge(row);
          }
          replaceTokens(safeTokens);
          entityManager.flush();
        });
  }

  private void replaceTokens(List<PSScimTokenRecord> tokens) {
    entityManager
        .createQuery("DELETE FROM PSScimToken t")
        .executeUpdate();
    int order = 0;
    for (PSScimTokenRecord token : tokens) {
      if (token == null || token.id() == null || token.id().isBlank()) {
        continue;
      }
      PSScimToken row = new PSScimToken();
      row.setTokenId(token.id());
      row.setTokenName(token.name() != null ? token.name() : token.id());
      row.setScopes(String.join(",", token.scopes()));
      row.setTokenHash(token.hashHex());
      row.setCreatedAt(token.createdAt());
      row.setExpiresAt(token.expiresAt());
      row.setLastUsedAt(token.lastUsedAt());
      row.setSortOrder(order++);
      entityManager.persist(row);
    }
  }

  private static PSScimTokenRecord toRecord(PSScimToken row) {
    List<String> scopes = new ArrayList<>();
    if (row.getScopes() != null && !row.getScopes().isBlank()) {
      for (String scope : row.getScopes().split(",")) {
        String trimmed = scope.trim();
        if (!trimmed.isEmpty()) {
          scopes.add(trimmed);
        }
      }
    }
    String name = row.getTokenName() != null ? row.getTokenName() : row.getTokenId();
    return new PSScimTokenRecord(
        row.getTokenId(),
        name,
        scopes,
        row.getTokenHash(),
        row.getCreatedAt(),
        row.getExpiresAt(),
        row.getLastUsedAt());
  }

  // ---------------------------------------------------------------- deactivations

  @Override
  public Set<String> deactivatedUserNames() {
    requireReady();
    Set<String> names =
        readTransactionTemplate.execute(
            status -> {
              List<PSScimDeactivatedUser> rows =
                  entityManager
                      .createQuery(
                          "SELECT u FROM PSScimDeactivatedUser u", PSScimDeactivatedUser.class)
                      .getResultList();
              Set<String> out = new LinkedHashSet<>();
              for (PSScimDeactivatedUser row : rows) {
                String key = normalizeName(row.getUserName());
                if (key != null) {
                  out.add(key);
                }
              }
              return out;
            });
    return names == null ? new LinkedHashSet<>() : names;
  }

  @Override
  public void markDeactivated(String userName) {
    String key = normalizeName(userName);
    if (key == null) {
      return;
    }
    requireReady();
    try {
      writeTransactionTemplate.executeWithoutResult(
          status -> {
            if (entityManager.find(PSScimDeactivatedUser.class, key) == null) {
              PSScimDeactivatedUser row = new PSScimDeactivatedUser();
              row.setUserName(key);
              row.setDeactivatedAt(new Date());
              entityManager.persist(row);
              entityManager.flush();
            }
          });
    } catch (RuntimeException e) {
      if (!isConstraintViolation(e)) {
        throw e;
      }
      // Another node deactivated the same user first: the intended postcondition holds.
    }
  }

  @Override
  public boolean clearDeactivated(String userName) {
    String key = normalizeName(userName);
    if (key == null) {
      return false;
    }
    requireReady();
    Integer removed =
        writeTransactionTemplate.execute(
            status ->
                entityManager
                    .createQuery(
                        "DELETE FROM PSScimDeactivatedUser u WHERE u.userName = :name")
                    .setParameter("name", key)
                    .executeUpdate());
    return removed != null && removed > 0;
  }

  // ---------------------------------------------------------------- metadata

  @Override
  public PSScimMetadataSnapshot loadMetadata() {
    requireReady();
    PSScimMetadataSnapshot snapshot =
        readTransactionTemplate.execute(
            status -> {
              List<PSScimResourceMetadata> rows =
                  entityManager
                      .createQuery(
                          "SELECT m FROM PSScimResourceMetadata m", PSScimResourceMetadata.class)
                      .getResultList();
              Map<String, PSScimMetadataEntry> users = new LinkedHashMap<>();
              Map<String, PSScimMetadataEntry> groups = new LinkedHashMap<>();
              for (PSScimResourceMetadata row : rows) {
                String key = normalizeName(row.getResourceName());
                if (key == null) {
                  continue;
                }
                PSScimMetadataEntry entry = toEntry(row);
                if (RESOURCE_USER.equals(row.getResourceType())) {
                  users.put(key, entry);
                } else if (RESOURCE_GROUP.equals(row.getResourceType())) {
                  groups.put(key, entry);
                }
              }
              return new PSScimMetadataSnapshot(users, groups);
            });
    return snapshot == null ? new PSScimMetadataSnapshot(Map.of(), Map.of()) : snapshot;
  }

  @Override
  public void putMetadata(
      String resourceType, String resourceName, PSScimMetadataEntry entry) {
    String type = normalizeType(resourceType);
    String key = normalizeName(resourceName);
    if (type == null || key == null) {
      return;
    }
    requireReady();
    writeTransactionTemplate.executeWithoutResult(
        status -> {
          PSScimResourceMetadata row =
              entityManager.find(PSScimResourceMetadata.class, new PSScimResourceMetadata.PK(type, key));
          if (row == null) {
            row = new PSScimResourceMetadata();
            row.setResourceType(type);
            row.setResourceName(key);
            applyEntry(row, entry);
            entityManager.persist(row);
          } else {
            applyEntry(row, entry);
            entityManager.merge(row);
          }
          entityManager.flush();
        });
  }

  @Override
  public void touchMetadata(
      String resourceType, Collection<String> resourceNames, java.time.Instant lastModified) {
    String type = normalizeType(resourceType);
    if (type == null || resourceNames == null || resourceNames.isEmpty()) {
      return;
    }
    Set<String> keys = new LinkedHashSet<>();
    for (String name : resourceNames) {
      String key = normalizeName(name);
      if (key != null) {
        keys.add(key);
      }
    }
    if (keys.isEmpty()) {
      return;
    }
    requireReady();
    Date modified = lastModified == null ? null : Date.from(lastModified);
    writeTransactionTemplate.executeWithoutResult(
        status -> {
          for (String key : keys) {
            PSScimResourceMetadata row =
                entityManager.find(
                    PSScimResourceMetadata.class, new PSScimResourceMetadata.PK(type, key));
            if (row == null) {
              row = new PSScimResourceMetadata();
              row.setResourceType(type);
              row.setResourceName(key);
              row.setLastModified(modified);
              entityManager.persist(row);
            } else {
              // Preserve externalId and Enterprise User values; refresh lastModified only.
              row.setLastModified(modified);
              entityManager.merge(row);
            }
          }
          entityManager.flush();
        });
  }

  @Override
  public void removeMetadata(String resourceType, String resourceName) {
    String type = normalizeType(resourceType);
    String key = normalizeName(resourceName);
    if (type == null || key == null) {
      return;
    }
    requireReady();
    writeTransactionTemplate.executeWithoutResult(
        status ->
            entityManager
                .createQuery(
                    "DELETE FROM PSScimResourceMetadata m WHERE m.resourceType = :type"
                        + " AND m.resourceName = :name")
                .setParameter("type", type)
                .setParameter("name", key)
                .executeUpdate());
  }

  private static PSScimMetadataEntry toEntry(PSScimResourceMetadata row) {
    PSScimEnterprise enterprise =
        new PSScimEnterprise(
            row.getEmployeeNumber(),
            row.getCostCenter(),
            row.getOrganization(),
            row.getDivision(),
            row.getDepartment(),
            row.getManagerValue(),
            row.getManagerRef(),
            row.getManagerDisplayName());
    return new PSScimMetadataEntry(
        row.getExternalId(),
        row.getLastModified() == null ? null : row.getLastModified().toInstant(),
        enterprise.isEmpty() ? null : enterprise);
  }

  private static void applyEntry(PSScimResourceMetadata row, PSScimMetadataEntry entry) {
    if (entry == null) {
      row.setExternalId(null);
      row.setLastModified(null);
      row.setEmployeeNumber(null);
      row.setCostCenter(null);
      row.setOrganization(null);
      row.setDivision(null);
      row.setDepartment(null);
      row.setManagerValue(null);
      row.setManagerRef(null);
      row.setManagerDisplayName(null);
      return;
    }
    row.setExternalId(entry.externalId());
    row.setLastModified(
        entry.lastModified() == null ? null : Date.from(entry.lastModified()));
    PSScimEnterprise enterprise = entry.enterprise();
    if (enterprise == null) {
      row.setEmployeeNumber(null);
      row.setCostCenter(null);
      row.setOrganization(null);
      row.setDivision(null);
      row.setDepartment(null);
      row.setManagerValue(null);
      row.setManagerRef(null);
      row.setManagerDisplayName(null);
    } else {
      row.setEmployeeNumber(enterprise.employeeNumber());
      row.setCostCenter(enterprise.costCenter());
      row.setOrganization(enterprise.organization());
      row.setDivision(enterprise.division());
      row.setDepartment(enterprise.department());
      row.setManagerValue(enterprise.managerValue());
      row.setManagerRef(enterprise.managerRef());
      row.setManagerDisplayName(enterprise.managerDisplayName());
    }
  }

  // ---------------------------------------------------------------- legacy import

  @Override
  public boolean isLegacyImportRecorded() {
    requireReady();
    Boolean recorded =
        readTransactionTemplate.execute(
            status ->
                entityManager.find(PSScimLegacyImport.class, LEGACY_IMPORT_KEY) != null);
    return Boolean.TRUE.equals(recorded);
  }

  @Override
  public boolean importLegacyIfNeeded(PSScimLegacyData data) {
    requireReady();
    PSScimLegacyData payload =
        data != null ? data : new PSScimLegacyData(null, null, null, null);
    try {
      Boolean imported =
          writeTransactionTemplate.execute(
              status -> {
                if (entityManager.find(PSScimLegacyImport.class, LEGACY_IMPORT_KEY) != null) {
                  return false;
                }
                if (payload.config() != null) {
                  PSScimConfig configRow =
                      entityManager.find(PSScimConfig.class, PSScimConfig.SINGLETON_ID);
                  Long tokenCount =
                      entityManager
                          .createQuery("SELECT COUNT(t) FROM PSScimToken t", Long.class)
                          .getSingleResult();
                  if (configRow == null && (tokenCount == null || tokenCount == 0L)) {
                    PSScimConfig row = new PSScimConfig();
                    row.setConfigId(PSScimConfig.SINGLETON_ID);
                    row.setEnabledFlag(payload.config().enabled());
                    row.setVersion(1L);
                    entityManager.persist(row);
                    replaceTokens(payload.config().tokens());
                  }
                }
                importDeactivatedIfEmpty(payload.deactivatedUserNames());
                importMetadataIfEmpty(payload.userMetadata(), payload.groupMetadata());
                PSScimLegacyImport marker = new PSScimLegacyImport();
                marker.setImportKey(LEGACY_IMPORT_KEY);
                marker.setImportedAt(new Date());
                entityManager.persist(marker);
                entityManager.flush();
                return true;
              });
      return Boolean.TRUE.equals(imported);
    } catch (RuntimeException e) {
      if (isConstraintViolation(e)) {
        // Another node won the import race; its transaction recorded the marker row.
        return false;
      }
      throw e;
    }
  }

  private void importDeactivatedIfEmpty(Set<String> names) {
    if (names == null || names.isEmpty()) {
      return;
    }
    Long count =
        entityManager
            .createQuery("SELECT COUNT(u) FROM PSScimDeactivatedUser u", Long.class)
            .getSingleResult();
    if (count != null && count > 0L) {
      return;
    }
    for (String name : names) {
      String key = normalizeName(name);
      if (key != null && entityManager.find(PSScimDeactivatedUser.class, key) == null) {
        PSScimDeactivatedUser row = new PSScimDeactivatedUser();
        row.setUserName(key);
        entityManager.persist(row);
      }
    }
  }

  private void importMetadataIfEmpty(
      Map<String, PSScimMetadataEntry> userMetadata,
      Map<String, PSScimMetadataEntry> groupMetadata) {
    boolean hasUsers = userMetadata != null && !userMetadata.isEmpty();
    boolean hasGroups = groupMetadata != null && !groupMetadata.isEmpty();
    if (!hasUsers && !hasGroups) {
      return;
    }
    Long count =
        entityManager
            .createQuery("SELECT COUNT(m) FROM PSScimResourceMetadata m", Long.class)
            .getSingleResult();
    if (count != null && count > 0L) {
      return;
    }
    importMetadataSection(RESOURCE_USER, userMetadata);
    importMetadataSection(RESOURCE_GROUP, groupMetadata);
  }

  private void importMetadataSection(
      String resourceType, Map<String, PSScimMetadataEntry> entries) {
    if (entries == null || entries.isEmpty()) {
      return;
    }
    for (Map.Entry<String, PSScimMetadataEntry> entry : entries.entrySet()) {
      String key = normalizeName(entry.getKey());
      if (key == null) {
        continue;
      }
      // Two legacy keys that collide after normalization must not fail the whole import on the
      // composite primary key; the first entry wins, matching first-write semantics elsewhere.
      if (entityManager.find(PSScimResourceMetadata.class, new PSScimResourceMetadata.PK(resourceType, key))
          != null) {
        continue;
      }
      PSScimResourceMetadata row = new PSScimResourceMetadata();
      row.setResourceType(resourceType);
      row.setResourceName(key);
      applyEntry(row, entry.getValue());
      entityManager.persist(row);
    }
  }

  // ---------------------------------------------------------------- internals

  /** Trim, lowercase, and blank-to-null a resource/user name (case-insensitive lookup key). */
  static String normalizeName(String name) {
    if (name == null) {
      return null;
    }
    String trimmed = name.trim();
    return trimmed.isEmpty() ? null : trimmed.toLowerCase(Locale.ROOT);
  }

  private static String normalizeType(String resourceType) {
    if (resourceType == null) {
      return null;
    }
    String trimmed = resourceType.trim();
    if (RESOURCE_USER.equalsIgnoreCase(trimmed)) {
      return RESOURCE_USER;
    }
    if (RESOURCE_GROUP.equalsIgnoreCase(trimmed)) {
      return RESOURCE_GROUP;
    }
    return null;
  }

  /** True when the failure chain is a unique/primary-key constraint violation (lost race). */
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
