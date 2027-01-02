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

package com.percussion.apibridge;

import com.percussion.rest.configcatalog.ConfigurationCatalogAuditEntry;
import com.percussion.rest.configcatalog.ConfigurationCatalogAuditPage;
import com.percussion.rest.configcatalog.ConfigurationCatalogAuditStats;
import com.percussion.rest.configcatalog.ConfigurationCatalogBackupCompare;
import com.percussion.rest.configcatalog.ConfigurationCatalogBackupCompareRow;
import com.percussion.rest.configcatalog.ConfigurationCatalogBackupExport;
import com.percussion.rest.configcatalog.ConfigurationCatalogBulkResetRequest;
import com.percussion.rest.configcatalog.ConfigurationCatalogBulkResetResult;
import com.percussion.rest.configcatalog.ConfigurationCatalogBulkResetRow;
import com.percussion.rest.configcatalog.ConfigurationCatalogEntry;
import com.percussion.rest.configcatalog.ConfigurationCatalogExport;
import com.percussion.rest.configcatalog.ConfigurationCatalogFacets;
import com.percussion.rest.configcatalog.ConfigurationCatalogHistoryEntry;
import com.percussion.rest.configcatalog.ConfigurationCatalogImportRequest;
import com.percussion.rest.configcatalog.ConfigurationCatalogImportResult;
import com.percussion.rest.configcatalog.ConfigurationCatalogImportRow;
import com.percussion.rest.configcatalog.ConfigurationCatalogPendingRestartClearRequest;
import com.percussion.rest.configcatalog.ConfigurationCatalogPendingRestartClearResult;
import com.percussion.rest.configcatalog.ConfigurationCatalogPendingRestartEntry;
import com.percussion.rest.configcatalog.ConfigurationCatalogCsvParser;
import com.percussion.rest.configcatalog.ConfigurationCatalogPropertiesParser;
import com.percussion.rest.configcatalog.ConfigurationCatalogRollbackDiff;
import com.percussion.rest.configcatalog.ConfigurationCatalogRollbackDiffRow;
import com.percussion.rest.configcatalog.IConfigurationCatalogAdaptor;
import com.percussion.security.xml.PSSecureXMLUtils;
import com.percussion.security.xml.PSXmlSecurityOptions;
import com.percussion.server.PSServer;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.system.utils.PSSiteManageBean;
import com.percussion.user.data.PSCurrentUser;
import com.percussion.user.service.IPSUserService;
import com.percussion.util.PSProperties;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.lang.management.ManagementFactory;
import java.net.InetAddress;
import java.nio.file.Files;
import java.nio.file.NoSuchFileException;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeMap;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.locks.ReentrantLock;
import java.util.function.BiConsumer;
import java.util.function.BooleanSupplier;
import java.util.function.Consumer;
import java.util.function.Function;
import java.util.function.Supplier;
import javax.xml.parsers.DocumentBuilder;
import javax.xml.transform.OutputKeys;
import javax.xml.transform.Transformer;
import javax.xml.transform.dom.DOMSource;
import javax.xml.transform.stream.StreamResult;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;

/**
 * Configuration catalog adaptor (#9029 Slice 1 read, Slice 2 typed writes). Live {@code
 * server.properties} values come from {@link PSServer#getProperty(String)}; {@code config.xml}
 * values are parsed (XXE-hardened) from {@code rxconfig/Server/config.xml} when present. Raw
 * secret values are masked inside {@link ConfigurationCatalog#toEntry} and never returned.
 * Discovered read-only domains (#9122 — {@code log4j2.xml} logger levels/appender paths and
 * {@code perc-datasources} driver/URL-host/credential-masked metadata, via {@link
 * ReadOnlyConfigDomains}) are merged into reads/exports with {@code readOnly=true}; writes,
 * rollbacks, and import changes against them are rejected (405 / INVALID import row) without
 * touching disk. The promoted exceptions are the CMS {@code log4j2.xml} logger levels (#9836)
 * and the allowlisted {@code startupProcessManager.properties} flags (#9906): typed writable
 * entries written back to their own files through the same lock/backup/audit/rollback/
 * concurrency machinery as {@code server.properties} and {@code config.xml} (catalog keys
 * persist under their raw property names).
 *
 * <p>Read RBAC: Admin or Designer (Developer) — checked before any lookup so non-privileged
 * callers get 403 without an existence oracle for keys. Visibility (#9067): Designer-only
 * (non-Admin) callers see only {@code DEVELOPER} entries — {@code ADMIN} entries are filtered out
 * of list responses and single-key lookups return {@code null} (404 at the resource, exactly like
 * an unknown key, so Admin keys cannot be probed). Admin callers see both visibilities. Write
 * RBAC (#9062) is stricter — Admin only, because these files are server-global (the {@code
 * ServerConfigAdaptor} peer gates its file-body PUT the same way).
 *
 * <p>Writes validate against the catalog type/rules before any file write, back up the prior file,
 * replace it atomically (restoring the backup on failure), update the live in-memory value, mark
 * restart-required keys pending-restart, and audit the masked diff (actor, key, old/new, time).
 * Secret writes are write-only: blank/mask input keeps the stored secret and writes nothing.
 * Mutating writes are serialized per canonical source file (#9702) so concurrent Admin writes to
 * one file cannot interleave read → backup → atomic-write; rollback is file-wide — every catalog
 * key in the restored file whose value actually changes is live-refreshed, marked
 * pending-restart when required, and audit-logged — with {@link #rollbackDiff} previewing the
 * masked affected keys before the UI confirms.
 *
 * <p>Durable audit history (#9190): every accepted update, import apply, rollback, and
 * reset-to-default (#9481, action {@code RESET}) appends a
 * secret-masked record to {@link ConfigurationCatalogAuditStore}
 * ({@code rxconfig/Server/configuration-catalog-audit.jsonl}) as well as the log line, readable
 * through {@link #auditEntries} (Admin only) with key/actor/sourceFile/date filters and
 * offset/limit pagination. Dry-run imports and rejected/no-op writes are never audited.
 *
 * <p>Pending-restart state is durable (#9189): restart-required edits record key/actor/instant/
 * boot/node metadata in a sidecar beside {@code server.properties} ({@link
 * ConfigurationCatalogPendingRestartStore}) — never any configuration value — so the banner
 * survives adaptor re-instantiation, restarts prior to a newer boot, and is visible across cluster
 * nodes sharing the rxconfig directory. A node booting strictly after an edit made on that node
 * auto-clears its stale records; entries from other nodes are kept until their own node restarts.
 * Entries expose the metadata as {@code pendingRestart}/{@code changedBy}/{@code changedAt}/
 * {@code restartRequiredSince} on the wire DTO. Cluster inspection (#9704) lists the durable
 * records with their owning {@code nodeId} ({@link #pendingRestarts()}) and lets Admins clear
 * selected records by key or by owning node ({@link #clearPendingRestarts}, audited as {@code
 * CLEAR}) without touching any configuration value.
 */
@PSSiteManageBean
@Lazy
public class ConfigurationCatalogAdaptor implements IConfigurationCatalogAdaptor {

  private static final Logger log = LogManager.getLogger(ConfigurationCatalogAdaptor.class);

  static final String READ_REQUIRED =
      "Admin or Developer (Designer) role required to view the configuration catalog";

  static final String WRITE_REQUIRED = "Admin role required to change server configuration";

  static final String ACTION_UPDATE = "UPDATE";
  static final String ACTION_ROLLBACK = "ROLLBACK";
  static final String ACTION_IMPORT = "IMPORT";
  static final String ACTION_RESET = "RESET";
  static final String ACTION_CLEAR = "CLEAR";

  /** Explicit secret removal audit action (#9797); distinct from the pending-restart {@code CLEAR}. */
  static final String ACTION_CLEAR_SECRET = "CLEAR_SECRET";

  /** Audit page defaults (#9190): server clamps pagination like the system audit log peer. */
  static final int AUDIT_DEFAULT_LIMIT = 50;

  static final int AUDIT_MAX_LIMIT = 200;

  /** Audit retention keys (#9839), registered in {@link ConfigurationCatalog} and read live. */
  static final String AUDIT_MAX_ENTRIES_KEY = "configCatalog.audit.maxEntries";

  static final String AUDIT_MAX_AGE_DAYS_KEY = "configCatalog.audit.maxAgeDays";

  static final String AUDIT_ROTATED_MAX_ENTRIES_KEY = "configCatalog.audit.rotatedMaxEntries";

  /** Audit record for one catalog change. Old/new values are ALWAYS masked for secrets. */
  record ConfigurationChangeAudit(
      String actor,
      String key,
      String sourceFile,
      String action,
      String oldValueMasked,
      String newValueMasked,
      String timestamp,
      boolean restartRequired,
      String backupFileName) {}

  /** Planned import row: the wire row plus the normalized value to write (null unless CHANGED). */
  private record ImportPlan(
      ConfigurationCatalog.Definition definition,
      ConfigurationCatalogImportRow row,
      String normalizedValue,
      String oldRaw) {}

  /**
   * Planned bulk reset row (#9655): the wire row plus the shipped default to write (null = remove
   * the key) and the raw prior value used only for the masked audit record.
   */
  private record ResetPlan(
      ConfigurationCatalog.Definition definition,
      ConfigurationCatalogBulkResetRow row,
      String resetValue,
      String oldRaw) {}

  /** One staged source-file rewrite for an import apply (bytes computed before any write). */
  private record PendingWrite(
      String sourceFile, Path target, Path backup, byte[] priorBytes, byte[] newBytes) {}

  /** Status tallies and apply partitions derived from the planned import rows. */
  private record ImportSummary(
      int changed,
      int unchanged,
      int invalid,
      int skipped,
      int excluded,
      int selected,
      List<String> restartRequiredKeys,
      List<ImportPlan> applicable,
      List<String> blockingKeys) {}

  /** Outcome of the apply gate: backup file names (empty on dry-run) and applied row count. */
  private record ImportApplyOutcome(List<String> backupFileNames, int appliedCount) {}

  /**
   * One catalog key a file-wide rollback would revert (#9702): its definition plus the raw live
   * value before the restore and the raw snapshot value being restored. Raw values stay inside
   * the adaptor; wire rows and audit records only ever carry masked forms.
   */
  private record RollbackChange(
      ConfigurationCatalog.Definition definition, String oldRaw, String restoredRaw) {}

  /**
   * One key's live value snapshot used for an optimistic-concurrency expectation check (#9905).
   * {@code oldRaw} is the raw live value read under the per-file write lock; it is only ever
   * surfaced to callers through {@link #maskedForAudit} in the 409 message.
   */
  private record ExpectationTarget(
      ConfigurationCatalog.Definition definition, String oldRaw) {}

  /**
   * Per-source-file write locks (#9702): one {@link ReentrantLock} per canonical source-file path,
   * shared across adaptor instances in this JVM (production is a singleton, but tests and embedded
   * contexts may instantiate several). Mutating operations hold the lock(s) for every file they
   * read-modify-write from first read to final audit, so concurrent Admin writes to the same file
   * cannot interleave read → backup → atomic-write and clobber each other, while writes to
   * different files still proceed in parallel. Multi-file operations acquire locks in canonical
   * path order (see {@link #withFileWriteLocks}) to stay deadlock-free.
   */
  private static final ConcurrentHashMap<String, ReentrantLock> FILE_WRITE_LOCKS =
      new ConcurrentHashMap<>();

  private final BooleanSupplier readChecker;
  private final BooleanSupplier adminChecker;
  private final Function<String, String> propertyLookup;
  private final Supplier<Map<String, String>> configXmlLookup;
  private final Supplier<Path> serverPropertiesPath;
  private final Supplier<Path> configXmlPath;
  private final BiConsumer<String, String> liveValueUpdater;
  private final Consumer<ConfigurationChangeAudit> auditSink;
  private final Supplier<String> actorSupplier;
  private final Clock clock;
  private final Supplier<ReadOnlyConfigDomains.Discovery> readOnlyDiscovery;
  // Write target for the promoted CMS log4j2.xml logger levels (#9836); defaults to the
  // production discovery layout resolver.
  private final Supplier<Path> log4j2XmlPath;
  // Write target for the promoted startupProcessManager.properties keys (#9906); defaults to
  // the production discovery layout resolver and is overridden only by the dedicated test seam
  // constructor below (hence non-final, like userService).
  private Supplier<Path> startupProcessManagerPropertiesPath =
      ReadOnlyConfigDomains::resolveStartupProcessManagerPropertiesPath;
  // Durable audit history (#9190, merged in #9215).
  private final ConfigurationCatalogAuditStore auditStore;

  // Durable pending-restart state (#9189): the sidecar store below supersedes the former
  // in-memory-only pendingRestartKeys set (see ConfigurationCatalogPendingRestartStore), so
  // that set is intentionally not retained alongside the durable records.
  private final Supplier<Path> pendingRestartPath;
  private final Supplier<Instant> bootTimestampSupplier;
  private final Supplier<String> bootIdSupplier;
  private final Supplier<String> nodeIdSupplier;

  /**
   * JVM-stable boot identity (#9189): every adaptor instance in one JVM shares the runtime MXBean
   * start instant/name, so a re-instantiated adaptor in the same run sees edits made before it as
   * still pending, while a real restart (new JVM) starts later than those edits and auto-clears
   * them. Computed once, defensively — never throws during class init.
   */
  private static final Instant JVM_BOOT_TIMESTAMP = jvmBootTimestamp();

  private static final String JVM_BOOT_ID = jvmBootId();

  private static final String JVM_NODE_ID = jvmNodeId();

  /** Fallback pending-restart records when no sidecar path is resolvable (unit/embedded contexts). */
  private final Map<String, ConfigurationCatalogPendingRestartStore.PendingRestart>
      inMemoryPendingRestarts = new ConcurrentHashMap<>();

  /** Serializes sidecar load/merge/save so one JVM never loses a disjoint concurrent edit (#9189). */
  private final Object pendingRestartLock = new Object();

  /** Injected by Spring in production; unused when checkers are overridden in tests. */
  @Autowired(required = false)
  private IPSUserService userService;

  public ConfigurationCatalogAdaptor() {
    this(null, null, null, null, null, null, null, null, null, null, null, null);
  }

  /** Package-visible for read tests with explicit RBAC gate and value lookups (Slice 1 shape). */
  ConfigurationCatalogAdaptor(
      BooleanSupplier readChecker,
      Function<String, String> propertyLookup,
      Supplier<Map<String, String>> configXmlLookup) {
    this(
        readChecker, null, propertyLookup, configXmlLookup, null, null, null, null, null, null,
        null, null);
  }

  /**
   * Full seam for write tests: explicit RBAC gates, value lookups, backing-file paths (temp dirs),
   * live-value updater, audit sink, actor, and clock. {@code null} arguments fall back to
   * production defaults.
   */
  ConfigurationCatalogAdaptor(
      BooleanSupplier readChecker,
      BooleanSupplier adminChecker,
      Function<String, String> propertyLookup,
      Supplier<Map<String, String>> configXmlLookup,
      Supplier<Path> serverPropertiesPath,
      Supplier<Path> configXmlPath,
      BiConsumer<String, String> liveValueUpdater,
      Consumer<ConfigurationChangeAudit> auditSink,
      Supplier<String> actorSupplier,
      Clock clock) {
    this(
        readChecker, adminChecker, propertyLookup, configXmlLookup, serverPropertiesPath,
        configXmlPath, liveValueUpdater, auditSink, actorSupplier, clock, null, null);
  }

  /**
   * Full seam including the read-only domain discovery supplier (#9122: log4j2.xml +
   * perc-datasources). {@code null} falls back to production file discovery
   * ({@link ReadOnlyConfigDomains#discover()}).
   */
  ConfigurationCatalogAdaptor(
      BooleanSupplier readChecker,
      BooleanSupplier adminChecker,
      Function<String, String> propertyLookup,
      Supplier<Map<String, String>> configXmlLookup,
      Supplier<Path> serverPropertiesPath,
      Supplier<Path> configXmlPath,
      BiConsumer<String, String> liveValueUpdater,
      Consumer<ConfigurationChangeAudit> auditSink,
      Supplier<String> actorSupplier,
      Clock clock,
      Supplier<ReadOnlyConfigDomains.Discovery> readOnlyDiscovery) {
    this(
        readChecker, adminChecker, propertyLookup, configXmlLookup, serverPropertiesPath,
        configXmlPath, liveValueUpdater, auditSink, actorSupplier, clock, readOnlyDiscovery, null);
  }

  /**
   * Full seam including the durable audit log file supplier (#9190, preserved from merged
   * #9215). {@code auditLogPath == null} resolves
   * {@code rxconfig/Server/configuration-catalog-audit.jsonl} lazily at audit time; when
   * {@code auditSink} is {@code null} the default sink both logs the masked audit line and
   * appends the durable audit record. Pending-restart arguments default to the JVM-stable
   * boot identity via the canonical constructor below.
   */
  ConfigurationCatalogAdaptor(
      BooleanSupplier readChecker,
      BooleanSupplier adminChecker,
      Function<String, String> propertyLookup,
      Supplier<Map<String, String>> configXmlLookup,
      Supplier<Path> serverPropertiesPath,
      Supplier<Path> configXmlPath,
      BiConsumer<String, String> liveValueUpdater,
      Consumer<ConfigurationChangeAudit> auditSink,
      Supplier<String> actorSupplier,
      Clock clock,
      Supplier<ReadOnlyConfigDomains.Discovery> readOnlyDiscovery,
      Supplier<Path> auditLogPath) {
    this(
        readChecker,
        adminChecker,
        propertyLookup,
        configXmlLookup,
        serverPropertiesPath,
        configXmlPath,
        liveValueUpdater,
        auditSink,
        actorSupplier,
        clock,
        readOnlyDiscovery,
        auditLogPath,
        null,
        null,
        null,
        null,
        null);
  }

  /**
   * Full seam including pending-restart durability (#9189): explicit sidecar path and boot
   * identity suppliers so tests can simulate a same-boot re-instantiation (state persists) and a
   * newer-boot restart on the same node (stale entries auto-clear). {@code null} arguments fall
   * back to the sidecar beside {@code server.properties} and the JVM-stable boot identity.
   * The audit log path defaults (null) via the canonical constructor below.
   */
  ConfigurationCatalogAdaptor(
      BooleanSupplier readChecker,
      BooleanSupplier adminChecker,
      Function<String, String> propertyLookup,
      Supplier<Map<String, String>> configXmlLookup,
      Supplier<Path> serverPropertiesPath,
      Supplier<Path> configXmlPath,
      BiConsumer<String, String> liveValueUpdater,
      Consumer<ConfigurationChangeAudit> auditSink,
      Supplier<String> actorSupplier,
      Clock clock,
      Supplier<ReadOnlyConfigDomains.Discovery> readOnlyDiscovery,
      Supplier<Path> pendingRestartPath,
      Supplier<Instant> bootTimestampSupplier,
      Supplier<String> bootIdSupplier,
      Supplier<String> nodeIdSupplier) {
    this(
        readChecker,
        adminChecker,
        propertyLookup,
        configXmlLookup,
        serverPropertiesPath,
        configXmlPath,
        liveValueUpdater,
        auditSink,
        actorSupplier,
        clock,
        readOnlyDiscovery,
        null,
        pendingRestartPath,
        bootTimestampSupplier,
        bootIdSupplier,
        nodeIdSupplier,
        null);
  }

  /**
   * Full seam including the CMS {@code log4j2.xml} write target (#9836): pending-restart
   * durability arguments exactly as in the overload above, plus the logger-level backing file
   * (temp dirs in tests). {@code null} falls back to production discovery-layout resolution
   * ({@link ReadOnlyConfigDomains#resolveLog4j2XmlPath()}).
   */
  ConfigurationCatalogAdaptor(
      BooleanSupplier readChecker,
      BooleanSupplier adminChecker,
      Function<String, String> propertyLookup,
      Supplier<Map<String, String>> configXmlLookup,
      Supplier<Path> serverPropertiesPath,
      Supplier<Path> configXmlPath,
      BiConsumer<String, String> liveValueUpdater,
      Consumer<ConfigurationChangeAudit> auditSink,
      Supplier<String> actorSupplier,
      Clock clock,
      Supplier<ReadOnlyConfigDomains.Discovery> readOnlyDiscovery,
      Supplier<Path> pendingRestartPath,
      Supplier<Instant> bootTimestampSupplier,
      Supplier<String> bootIdSupplier,
      Supplier<String> nodeIdSupplier,
      Supplier<Path> log4j2XmlPath) {
    this(
        readChecker,
        adminChecker,
        propertyLookup,
        configXmlLookup,
        serverPropertiesPath,
        configXmlPath,
        liveValueUpdater,
        auditSink,
        actorSupplier,
        clock,
        readOnlyDiscovery,
        null,
        pendingRestartPath,
        bootTimestampSupplier,
        bootIdSupplier,
        nodeIdSupplier,
        log4j2XmlPath);
  }

  /**
   * Test seam for the promoted startup-process write target (#9906): overrides the production
   * discovery-layout resolver with a fixture path. Production code never calls this; the field
   * initializer already defaults to {@link ReadOnlyConfigDomains#resolveStartupProcessManagerPropertiesPath()}.
   * A setter (rather than another constructor overload) avoids an erasure clash with the
   * existing Supplier-typed seam overloads.
   */
  void setStartupProcessManagerPropertiesPath(Supplier<Path> startupPathSupplier) {
    if (startupPathSupplier != null) {
      this.startupProcessManagerPropertiesPath = startupPathSupplier;
    }
  }

  /**
   * Canonical seam combining the durable audit log (#9190/#9215) and durable pending-restart
   * (#9189/#9216) suppliers. Both preserved overloads above delegate here so neither merged
   * behavior is lost and existing test call sites on both sides keep compiling unchanged.
   */
  private ConfigurationCatalogAdaptor(
      BooleanSupplier readChecker,
      BooleanSupplier adminChecker,
      Function<String, String> propertyLookup,
      Supplier<Map<String, String>> configXmlLookup,
      Supplier<Path> serverPropertiesPath,
      Supplier<Path> configXmlPath,
      BiConsumer<String, String> liveValueUpdater,
      Consumer<ConfigurationChangeAudit> auditSink,
      Supplier<String> actorSupplier,
      Clock clock,
      Supplier<ReadOnlyConfigDomains.Discovery> readOnlyDiscovery,
      Supplier<Path> auditLogPath,
      Supplier<Path> pendingRestartPath,
      Supplier<Instant> bootTimestampSupplier,
      Supplier<String> bootIdSupplier,
      Supplier<String> nodeIdSupplier,
      Supplier<Path> log4j2XmlPath) {
    this.log4j2XmlPath =
        log4j2XmlPath != null ? log4j2XmlPath : ReadOnlyConfigDomains::resolveLog4j2XmlPath;
    this.pendingRestartPath = pendingRestartPath;
    this.bootTimestampSupplier =
        bootTimestampSupplier != null ? bootTimestampSupplier : () -> JVM_BOOT_TIMESTAMP;
    this.bootIdSupplier = bootIdSupplier != null ? bootIdSupplier : () -> JVM_BOOT_ID;
    this.nodeIdSupplier = nodeIdSupplier != null ? nodeIdSupplier : () -> JVM_NODE_ID;
    this.readChecker = readChecker != null ? readChecker : this::isCurrentUserAdminOrDesigner;
    this.adminChecker = adminChecker != null ? adminChecker : this::isCurrentUserAdmin;
    this.propertyLookup =
        propertyLookup != null ? propertyLookup : ConfigurationCatalogAdaptor::serverProperty;
    this.configXmlLookup =
        configXmlLookup != null ? configXmlLookup : ConfigurationCatalogAdaptor::loadConfigXmlValues;
    this.serverPropertiesPath =
        serverPropertiesPath != null
            ? serverPropertiesPath
            : () -> rxConfigPath(ConfigurationCatalog.SOURCE_SERVER_PROPERTIES);
    this.configXmlPath =
        configXmlPath != null
            ? configXmlPath
            : () -> rxConfigPath(ConfigurationCatalog.SOURCE_CONFIG_XML);
    this.liveValueUpdater =
        liveValueUpdater != null ? liveValueUpdater : ConfigurationCatalogAdaptor::updateLiveServerProperty;
    Supplier<Path> resolvedAuditPath =
        auditLogPath != null
            ? auditLogPath
            : () -> rxConfigPath(ConfigurationCatalogAuditStore.AUDIT_FILE_NAME);
    // Retention is read live through propertyLookup on every append/stats call (#9839), so
    // catalog edits to the retention keys apply without a restart. The method reference only
    // dereferences fields assigned below/above once the adaptor is fully constructed.
    this.auditStore =
        new ConfigurationCatalogAuditStore(
            resolvedAuditPath, this::currentAuditRetention, Instant::now);
    this.auditSink = auditSink != null ? auditSink : this::recordAudit;
    this.actorSupplier = actorSupplier != null ? actorSupplier : this::currentUserName;
    this.clock = clock != null ? clock : Clock.systemUTC();
    this.readOnlyDiscovery =
        readOnlyDiscovery != null ? readOnlyDiscovery : ReadOnlyConfigDomains::discoverAll;
  }

  /** One read-only discovery pass; any failure degrades to no read-only entries (never throws). */
  private ReadOnlyConfigDomains.Discovery discovery() {
    try {
      ReadOnlyConfigDomains.Discovery discovery = readOnlyDiscovery.get();
      return discovery != null ? discovery : ReadOnlyConfigDomains.Discovery.empty();
    } catch (RuntimeException e) {
      log.debug("Read-only config-domain discovery failed; catalog shows static entries only: {}", e.getMessage());
      return ReadOnlyConfigDomains.Discovery.empty();
    }
  }

  /** Static Server/JVM definitions followed by the discovered read-only definitions (#9122). */
  private static List<ConfigurationCatalog.Definition> combinedDefinitions(
      ReadOnlyConfigDomains.Discovery discovery) {
    if (discovery == null || discovery.definitions() == null || discovery.definitions().isEmpty()) {
      return ConfigurationCatalog.DEFINITIONS;
    }
    List<ConfigurationCatalog.Definition> combined =
        new ArrayList<>(ConfigurationCatalog.DEFINITIONS.size() + discovery.definitions().size());
    combined.addAll(ConfigurationCatalog.DEFINITIONS);
    combined.addAll(discovery.definitions());
    return combined;
  }

  /** 405 for any write/rollback attempt against a discovered read-only entry (#9122). */
  private static WebApplicationException readOnlyRejection(ConfigurationCatalog.Definition definition) {
    return new WebApplicationException(
        "Configuration key '"
            + definition.key()
            + "' is read-only ("
            + definition.sourceFile()
            + ") and cannot be modified or rolled back",
        Response.Status.METHOD_NOT_ALLOWED);
  }

  @Override
  public List<ConfigurationCatalogEntry> listEntries(
      String query,
      String category,
      String sourceFile,
      Boolean modifiedOnly,
      Boolean pendingRestart,
      Boolean readOnly,
      String visibility) {
    return listEntries(
        query,
        category,
        sourceFile,
        modifiedOnly,
        pendingRestart,
        readOnly,
        visibility,
        null,
        null,
        null);
  }

  @Override
  public List<ConfigurationCatalogEntry> listEntries(
      String query,
      String category,
      String sourceFile,
      Boolean modifiedOnly,
      Boolean pendingRestart,
      Boolean readOnly,
      String visibility,
      Boolean secret,
      Boolean restartRequired,
      String type) {
    requireReadAccess();
    boolean admin = canSeeAdminEntries();
    Map<String, String> xmlValues = configXmlLookup.get();
    ReadOnlyConfigDomains.Discovery discovery = discovery();
    List<ConfigurationCatalog.Definition> filtered =
        ConfigurationCatalog.filter(
                combinedDefinitions(discovery),
                query,
                category,
                sourceFile,
                visibility,
                readOnly)
            .stream()
            .filter(d -> isVisibleToCaller(d, admin))
            .toList();
    List<ConfigurationCatalogEntry> entries = toEnrichedEntries(filtered, xmlValues, discovery);
    return entries.stream()
        .filter(
            entry ->
                matchesEntryFilters(
                    entry, modifiedOnly, pendingRestart, secret, restartRequired, type))
        .toList();
  }

  /**
   * Server-driven facets (#9482): distinct visible categories and source files plus summary
   * counts over the full visible catalog. RBAC and visibility apply exactly as on {@link
   * #listEntries(String, String, String, Boolean, Boolean, Boolean, String)} — a Designer-only
   * caller's facets are derived solely from DEVELOPER entries. {@code canEdit} reflects the same
   * fail-closed Admin check used for writes ({@code true} for Admin, {@code false} for read-only
   * Designer callers, #9653).
   */
  @Override
  public ConfigurationCatalogFacets facets() {
    requireReadAccess();
    boolean admin = canSeeAdminEntries();
    Map<String, String> xmlValues = configXmlLookup.get();
    ReadOnlyConfigDomains.Discovery discovery = discovery();
    List<ConfigurationCatalog.Definition> visible =
        combinedDefinitions(discovery).stream()
            .filter(d -> isVisibleToCaller(d, admin))
            .toList();
    List<ConfigurationCatalogEntry> entries = toEnrichedEntries(visible, xmlValues, discovery);
    ConfigurationCatalogFacets facets = new ConfigurationCatalogFacets();
    facets.setCategories(
        visible.stream()
            .map(ConfigurationCatalog.Definition::category)
            .filter(StringUtils::isNotBlank)
            .distinct()
            .sorted(String.CASE_INSENSITIVE_ORDER)
            .toList());
    facets.setSourceFiles(
        visible.stream()
            .map(ConfigurationCatalog.Definition::sourceFile)
            .filter(StringUtils::isNotBlank)
            .distinct()
            .sorted(String.CASE_INSENSITIVE_ORDER)
            .toList());
    int readOnlyCount = (int) entries.stream().filter(e -> Boolean.TRUE.equals(e.getReadOnly())).count();
    facets.setTotal(entries.size());
    facets.setModifiedCount(
        (int) entries.stream().filter(e -> Boolean.TRUE.equals(e.getModifiedFromDefault())).count());
    facets.setPendingRestartCount(
        (int) entries.stream().filter(e -> Boolean.TRUE.equals(e.getPendingRestart())).count());
    facets.setReadOnlyCount(readOnlyCount);
    facets.setWritableCount(entries.size() - readOnlyCount);
    // Live-vs-on-disk drift count (#9838) for the Drifted only toggle; entries without drift
    // detection (config.xml / read-only domains / unreadable file) are never counted.
    facets.setInMemoryDriftCount(
        (int) entries.stream().filter(e -> Boolean.TRUE.equals(e.getInMemoryDrift())).count());
    // Facet filters (#9908): secret / restart-required counts over the visible entries plus the
    // distinct data types present (from the enriched entries, so Designer facets never leak
    // types that exist only on ADMIN-visibility entries).
    facets.setSecretCount(
        (int) entries.stream().filter(e -> Boolean.TRUE.equals(e.getSecret())).count());
    facets.setRestartRequiredCount(
        (int) entries.stream().filter(e -> Boolean.TRUE.equals(e.getRestartRequired())).count());
    facets.setTypes(
        entries.stream()
            .map(ConfigurationCatalogEntry::getDataType)
            .filter(StringUtils::isNotBlank)
            .map(String::trim)
            .collect(
                java.util.stream.Collectors.toCollection(
                    () -> new java.util.TreeSet<>(String.CASE_INSENSITIVE_ORDER)))
            .stream()
            .toList());
    // Caller write capability (#9653): same fail-closed Admin check as requireWriteAccess, so the
    // UI renders the read-only state for Designer callers before any write is attempted.
    facets.setCanEdit(admin);
    return facets;
  }

  /** Build masked wire entries for the given definitions and stamp pending-restart metadata. */
  private List<ConfigurationCatalogEntry> toEnrichedEntries(
      List<ConfigurationCatalog.Definition> definitions,
      Map<String, String> xmlValues,
      ReadOnlyConfigDomains.Discovery discovery) {
    List<ConfigurationCatalogEntry> entries = new ArrayList<>(definitions.size());
    // One on-disk server.properties snapshot for the whole list (#9838): live in-memory values
    // are compared against the file as it is right now, never re-read per row. Null when the
    // file cannot be resolved/read — entries then omit drift fields (no false positives).
    Map<String, String> onDiskServerProperties = loadServerPropertiesOnDisk();
    for (ConfigurationCatalog.Definition definition : definitions) {
      String rawLive = rawValue(definition, xmlValues, discovery.rawValues());
      ConfigurationCatalogEntry entry = ConfigurationCatalog.toEntry(definition, rawLive);
      stampDrift(entry, definition, rawLive, onDiskServerProperties);
      entries.add(entry);
    }
    // One pending-restart snapshot for the whole list (#9189): a single sidecar load (with
    // boot-stale auto-clear) instead of a load per row.
    Map<String, ConfigurationCatalogPendingRestartStore.PendingRestart> pending =
        effectivePendingRestarts();
    // One audit snapshot for the whole list (#9797): the newest value-changing record per key
    // stamps lastModifiedAt/lastModifiedBy even on entries that are not pending restart.
    Map<String, ConfigurationCatalogAuditEntry> lastModifiedByKey = latestValueChangeByKey();
    entries.forEach(entry -> enrich(entry, pending, lastModifiedByKey));
    return entries;
  }

  /**
   * Entry-level server-side browse filters (#9482): {@code modifiedOnly=true} keeps entries whose
   * live value differs from the shipped default; {@code pendingRestart} is tri-state ({@code
   * true} = only pending restart, {@code false} = only not pending, {@code null} = all).
   */
  private static boolean matchesEntryFilters(
      ConfigurationCatalogEntry entry,
      Boolean modifiedOnly,
      Boolean pendingRestart,
      Boolean secret,
      Boolean restartRequired,
      String type) {
    if (Boolean.TRUE.equals(modifiedOnly)
        && !Boolean.TRUE.equals(entry.getModifiedFromDefault())) {
      return false;
    }
    if (pendingRestart != null
        && !pendingRestart.equals(Boolean.TRUE.equals(entry.getPendingRestart()))) {
      return false;
    }
    // Facet filters (#9908): secret/restartRequired are tri-state on the entry flags (absent
    // counts as false); type is an exact case-insensitive data-type match (blank = all).
    if (secret != null && !secret.equals(Boolean.TRUE.equals(entry.getSecret()))) {
      return false;
    }
    if (restartRequired != null
        && !restartRequired.equals(Boolean.TRUE.equals(entry.getRestartRequired()))) {
      return false;
    }
    if (type != null
        && !type.isBlank()
        && (entry.getDataType() == null || !entry.getDataType().equalsIgnoreCase(type.trim()))) {
      return false;
    }
    return true;
  }

  /**
   * Pending-restart cluster inspection (#9704): durable records with owning node id, actor, and
   * change instant — metadata only. Read RBAC and visibility apply exactly as on {@link
   * #listEntries}: a Designer-only caller never receives records for ADMIN-visibility keys; an
   * Admin caller also sees orphaned records whose key is no longer in the catalog (so they can be
   * inspected and cleared).
   */
  @Override
  public List<ConfigurationCatalogPendingRestartEntry> pendingRestarts() {
    requireReadAccess();
    boolean admin = canSeeAdminEntries();
    Map<String, ConfigurationCatalogPendingRestartStore.PendingRestart> pending =
        effectivePendingRestarts();
    List<ConfigurationCatalogPendingRestartEntry> entries = new ArrayList<>();
    for (ConfigurationCatalogPendingRestartStore.PendingRestart record :
        new TreeMap<>(pending).values()) {
      if (record == null || StringUtils.isBlank(record.key())) {
        continue;
      }
      ConfigurationCatalog.Definition definition = ConfigurationCatalog.findByKey(record.key());
      if (definition != null) {
        if (!isVisibleToCaller(definition, admin)) {
          continue;
        }
      } else if (!admin) {
        // Unknown key (orphaned record): visibility is unknown, so only Admins see it.
        continue;
      }
      entries.add(toPendingRestartEntry(record));
    }
    return entries;
  }

  /**
   * Clear pending-restart records (#9704): Admin-only, fail-closed before the payload is
   * inspected. Exactly one selector (explicit keys or owning nodeId) is accepted; the sidecar is
   * rewritten atomically and each actually cleared record is audited with action {@code CLEAR}.
   * Configuration values are never read, written, or audited here — metadata only.
   */
  @Override
  public ConfigurationCatalogPendingRestartClearResult clearPendingRestarts(
      ConfigurationCatalogPendingRestartClearRequest request) {
    requireWriteAccess();
    PendingRestartClearSelector selector = parsePendingRestartClearRequest(request);
    synchronized (pendingRestartLock) {
      Map<String, ConfigurationCatalogPendingRestartStore.PendingRestart> current =
          new LinkedHashMap<>(effectivePendingRestarts());
      Map<String, ConfigurationCatalogPendingRestartStore.PendingRestart> remaining =
          new LinkedHashMap<>(current);
      List<ConfigurationCatalogPendingRestartStore.PendingRestart> cleared = new ArrayList<>();
      if (selector.nodeId() != null) {
        for (ConfigurationCatalogPendingRestartStore.PendingRestart record : current.values()) {
          if (record != null
              && selector.nodeId().equals(StringUtils.trimToEmpty(record.nodeId()))) {
            remaining.remove(record.key());
            cleared.add(record);
          }
        }
      } else {
        for (String key : selector.keys()) {
          ConfigurationCatalogPendingRestartStore.PendingRestart record = remaining.remove(key);
          if (record != null) {
            cleared.add(record);
          }
        }
      }
      if (!cleared.isEmpty()) {
        persistClearedPendingRestarts(remaining);
        auditClearedPendingRestarts(cleared);
      }
      cleared.sort(
          Comparator.comparing(ConfigurationCatalogPendingRestartStore.PendingRestart::key));
      List<String> clearedKeys = cleared.stream().map(record -> record.key()).toList();
      List<ConfigurationCatalogPendingRestartEntry> clearedEntries =
          cleared.stream()
              .map(ConfigurationCatalogAdaptor::toPendingRestartEntry)
              .toList();
      return new ConfigurationCatalogPendingRestartClearResult(
          clearedKeys, clearedEntries, cleared.size(), remaining.size());
    }
  }

  /** Validated clear selector (#9704): either a non-empty key list or a non-blank nodeId. */
  private record PendingRestartClearSelector(List<String> keys, String nodeId) {}

  /**
   * Validate the clear request (#9704): exactly one of keys/nodeId, non-blank keys matching the
   * catalog key alphabet, no duplicate keys. Raises {@link IllegalArgumentException} (400).
   */
  private static PendingRestartClearSelector parsePendingRestartClearRequest(
      ConfigurationCatalogPendingRestartClearRequest request) {
    if (request == null) {
      throw new IllegalArgumentException("Clear request payload is required");
    }
    List<String> keys = new ArrayList<>();
    if (request.getKeys() != null) {
      for (String raw : request.getKeys()) {
        if (StringUtils.isBlank(raw)) {
          throw new IllegalArgumentException("keys must not contain blank entries");
        }
        String trimmed = raw.trim();
        if (!trimmed.matches("[A-Za-z0-9._-]+")) {
          throw new IllegalArgumentException(
              "Invalid configuration key '" + raw + "' in clear request");
        }
        if (!keys.contains(trimmed)) {
          keys.add(trimmed);
        }
      }
    }
    String nodeId = StringUtils.trimToNull(request.getNodeId());
    if (request.getNodeId() != null && nodeId == null) {
      throw new IllegalArgumentException("nodeId must not be blank");
    }
    boolean hasKeys = !keys.isEmpty();
    boolean hasNode = nodeId != null;
    if (hasKeys && hasNode) {
      throw new IllegalArgumentException("Provide either keys or nodeId, not both");
    }
    if (!hasKeys && !hasNode) {
      throw new IllegalArgumentException("Provide keys or nodeId to clear");
    }
    return new PendingRestartClearSelector(keys, nodeId);
  }

  private static ConfigurationCatalogPendingRestartEntry toPendingRestartEntry(
      ConfigurationCatalogPendingRestartStore.PendingRestart record) {
    return new ConfigurationCatalogPendingRestartEntry(
        record.key(),
        StringUtils.trimToNull(record.nodeId()),
        StringUtils.trimToNull(record.changedBy()),
        record.changedAt() != null ? record.changedAt().toString() : null);
  }

  /**
   * Persist the post-clear pending-restart state (#9704). A sidecar write failure aborts the clear
   * (500 at the resource) before any CLEAR audit record is written, so the audit trail never
   * claims a clear that did not become durable.
   */
  private void persistClearedPendingRestarts(
      Map<String, ConfigurationCatalogPendingRestartStore.PendingRestart> remaining) {
    Path sidecar = resolvePendingRestartPath();
    if (sidecar != null) {
      try {
        ConfigurationCatalogPendingRestartStore.save(sidecar, remaining);
      } catch (IOException | RuntimeException e) {
        throw new IllegalStateException(
            "Unable to persist cleared pending-restart state: " + e.getMessage(), e);
      }
    }
    inMemoryPendingRestarts.clear();
    inMemoryPendingRestarts.putAll(remaining);
  }

  /** Audit one metadata-only CLEAR record per actually cleared pending-restart key (#9704). */
  private void auditClearedPendingRestarts(
      List<ConfigurationCatalogPendingRestartStore.PendingRestart> cleared) {
    String clearedBy = actor();
    String timestamp = Instant.now(clock).toString();
    for (ConfigurationCatalogPendingRestartStore.PendingRestart record : cleared) {
      if (record == null || StringUtils.isBlank(record.key())) {
        continue;
      }
      ConfigurationCatalog.Definition definition = ConfigurationCatalog.findByKey(record.key());
      audit(
          new ConfigurationChangeAudit(
              clearedBy,
              record.key(),
              definition != null ? definition.sourceFile() : "pending-restart",
              ACTION_CLEAR,
              null,
              null,
              timestamp,
              definition == null || definition.restartRequired(),
              null));
    }
  }

  @Override
  public ConfigurationCatalogExport exportEntries(
      String query,
      String category,
      String sourceFile,
      Boolean modifiedOnly,
      Boolean pendingRestart,
      Boolean readOnly,
      String visibility) {
    return exportEntries(
        query,
        category,
        sourceFile,
        modifiedOnly,
        pendingRestart,
        readOnly,
        visibility,
        null,
        null,
        null);
  }

  @Override
  public ConfigurationCatalogExport exportEntries(
      String query,
      String category,
      String sourceFile,
      Boolean modifiedOnly,
      Boolean pendingRestart,
      Boolean readOnly,
      String visibility,
      Boolean secret,
      Boolean restartRequired,
      String type) {
    // Delegate to the browse-filtered listEntries so export inherits read RBAC (403 before any
    // lookup), the #9067 visibility filter (Designer-only callers never receive ADMIN entries),
    // the #9482 browse filters (modifiedOnly/pendingRestart/readOnly/visibility identically to
    // GET /configcatalog, #9558), the #9908 facet filters (secret/restartRequired/type), and the
    // toEntries secret masking verbatim — an export can never diverge from the list path.
    List<ConfigurationCatalogEntry> entries =
        listEntries(
            query,
            category,
            sourceFile,
            modifiedOnly,
            pendingRestart,
            readOnly,
            visibility,
            secret,
            restartRequired,
            type);
    return new ConfigurationCatalogExport(
        ConfigurationCatalogExport.SCHEMA_VERSION,
        Instant.now(clock).toString(),
        entries == null ? List.of() : List.copyOf(entries));
  }

  @Override
  public ConfigurationCatalogImportResult importEntries(
      ConfigurationCatalogImportRequest request) {
    // Serialize planning + apply per touched source file (#9702): concurrent writes to the same
    // file cannot interleave between the diff planning reads and the atomic apply. The locked
    // body re-runs the fail-closed Admin check first, so RBAC still precedes payload inspection
    // beyond reading entry keys for lock resolution (unknown/read-only keys lock nothing).
    requireWriteAccess();
    List<Path> targets =
        writableTargetsForKeys(
            request == null || request.getEntries() == null
                ? List.of()
                : request.getEntries().stream()
                    .map(e -> e == null ? null : e.getKey())
                    .toList());
    return withFileWriteLocks(targets, () -> importEntriesLocked(request));
  }

  private ConfigurationCatalogImportResult importEntriesLocked(
      ConfigurationCatalogImportRequest request) {
    // Admin-only, fail-closed: RBAC runs before the payload is inspected so a non-Admin caller
    // always gets 403 and cannot probe payload shape or key existence.
    requireWriteAccess();
    if (request == null) {
      throw new IllegalArgumentException("Import payload is required");
    }
    String schemaVersion = requireImportSchemaVersion(request);
    List<ConfigurationCatalogEntry> entries = request.getEntries();
    if (entries == null) {
      throw new IllegalArgumentException("Import payload must include entries");
    }
    boolean dryRun = request.isDryRunEnabled();
    Set<String> selectedKeys = normalizeImportSelectedKeys(request.getSelectedKeys(), entries);
    List<ImportPlan> plans = planImportEntries(entries, configXmlLookup.get(), selectedKeys);
    ImportSummary summary = summarizeImportPlans(plans, selectedKeys);
    // Optimistic concurrency (#9905): every selected known row (CHANGED or UNCHANGED) is a
    // verification target; unselected rows never block a selective apply. The oldRaw values were
    // read under the per-file write lock by planImportRow, so a stale preview is rejected with
    // 409 before any backup, write, or audit.
    List<ExpectationTarget> expectationTargets =
        plans.stream()
            .filter(plan -> isImportSelected(plan, selectedKeys))
            .filter(plan -> plan.definition() != null)
            .map(plan -> new ExpectationTarget(plan.definition(), plan.oldRaw()))
            .toList();
    ImportApplyOutcome outcome =
        applyImportIfAllowed(dryRun, summary, expectationTargets, request.getExpectedTokens());

    ConfigurationCatalogImportResult result = new ConfigurationCatalogImportResult();
    result.setDryRun(dryRun);
    result.setSchemaVersion(schemaVersion);
    result.setApplied(!dryRun);
    result.setChangedCount(summary.changed());
    result.setUnchangedCount(summary.unchanged());
    result.setInvalidCount(summary.invalid());
    result.setSkippedCount(summary.skipped());
    result.setExcludedCount(summary.excluded());
    result.setSelectedCount(summary.selected());
    result.setAppliedCount(outcome.appliedCount());
    result.setRestartRequiredKeys(summary.restartRequiredKeys());
    result.setBackupFileNames(outcome.backupFileNames());
    result.setRows(plans.stream().map(ImportPlan::row).toList());
    return result;
  }

  /**
   * {@code .properties} import (#9561): Admin-only and fail-closed like {@link #importEntries} —
   * the RBAC check runs before the text is parsed, so a non-Admin caller always gets 403 and can
   * never probe payload shape. The parsed entries (see {@link
   * ConfigurationCatalogPropertiesParser}, which rejects NUL/control injection, duplicate keys,
   * malformed escapes, and oversized payloads) then flow through the exact JSON pipeline:
   * unknown keys and read-only-key changes become typed diff rows, masked secrets are skipped,
   * and an apply backs up, writes atomically, audits masked changes, and marks pending restart.
   */
  @Override
  public ConfigurationCatalogImportResult importProperties(String propertiesText, Boolean dryRun) {
    return importProperties(propertiesText, dryRun, null, null);
  }

  /**
   * Selective {@code .properties} import (#9703): same fail-closed RBAC-before-parse contract as
   * {@link #importProperties(String, Boolean)}; the parsed request additionally carries {@code
   * selectedKeys} ({@code null} = legacy all-or-nothing, non-null = apply only those keys with
   * cross-key validation over the combined post-import state, exactly as the JSON path).
   */
  @Override
  public ConfigurationCatalogImportResult importProperties(
      String propertiesText, Boolean dryRun, List<String> selectedKeys) {
    return importProperties(propertiesText, dryRun, selectedKeys, null);
  }

  /**
   * Selective {@code .properties} import with optional optimistic-concurrency expectations
   * (#9905): same fail-closed RBAC-before-parse contract; {@code expectedTokens} rides onto the
   * parsed request so a stale preview is rejected with HTTP 409 before any write or audit.
   */
  @Override
  public ConfigurationCatalogImportResult importProperties(
      String propertiesText,
      Boolean dryRun,
      List<String> selectedKeys,
      Map<String, String> expectedTokens) {
    requireWriteAccess();
    return importEntries(
        ConfigurationCatalogPropertiesParser.toImportRequest(
            propertiesText, dryRun, selectedKeys, expectedTokens));
  }

  /**
   * {@code text/csv} import (#9907): Admin-only and fail-closed like {@link #importEntries} — the
   * RBAC check runs before the text is parsed, so a non-Admin caller always gets 403 and can never
   * probe payload shape. The parsed entries (see {@link ConfigurationCatalogCsvParser}, which
   * rejects NUL/control injection, duplicate keys, malformed quoting, wrong field counts, and
   * oversized payloads) then flow through the exact JSON pipeline: unknown keys and read-only-key
   * changes become typed diff rows, masked secrets are skipped, and an apply backs up, writes
   * atomically, audits masked changes, and marks pending restart. Routing CSV through {@link
   * #importEntries} (rather than a parallel pipeline) is what keeps its conflict behavior composed
   * with the JSON/{@code .properties} paths when sibling slices extend that pipeline.
   */
  @Override
  public ConfigurationCatalogImportResult importCsv(String csvText, Boolean dryRun) {
    return importCsv(csvText, dryRun, null);
  }

  /**
   * Selective CSV import (#9907): same fail-closed RBAC-before-parse contract as {@link
   * #importCsv(String, Boolean)}; the parsed request additionally carries {@code selectedKeys}
   * ({@code null} = legacy all-or-nothing, non-null = apply only those keys with cross-key
   * validation over the combined post-import state, exactly as the JSON path).
   */
  @Override
  public ConfigurationCatalogImportResult importCsv(
      String csvText, Boolean dryRun, List<String> selectedKeys) {
    return importCsv(csvText, dryRun, selectedKeys, null);
  }

  /**
   * Selective CSV import with optional optimistic-concurrency expectations (#9907, #9905): same
   * fail-closed RBAC-before-parse contract; {@code expectedTokens} rides onto the parsed request
   * so a stale preview is rejected with HTTP 409 before any write or audit.
   */
  @Override
  public ConfigurationCatalogImportResult importCsv(
      String csvText,
      Boolean dryRun,
      List<String> selectedKeys,
      Map<String, String> expectedTokens) {
    requireWriteAccess();
    return importEntries(
        ConfigurationCatalogCsvParser.toImportRequest(
            csvText, dryRun, selectedKeys, expectedTokens));
  }

  /** Default a blank schema version and reject any unsupported published schema. */
  private static String requireImportSchemaVersion(ConfigurationCatalogImportRequest request) {
    String schemaVersion =
        StringUtils.isBlank(request.getSchemaVersion())
            ? ConfigurationCatalogExport.SCHEMA_VERSION
            : request.getSchemaVersion().trim();
    if (!ConfigurationCatalogExport.SCHEMA_VERSION.equals(schemaVersion)) {
      throw new IllegalArgumentException(
          "Unsupported schemaVersion '"
              + schemaVersion
              + "': expected "
              + ConfigurationCatalogExport.SCHEMA_VERSION);
    }
    return schemaVersion;
  }

  /**
   * Normalize the optional selective-apply filter (#9703). {@code null} input stays {@code null}
   * (legacy all-or-nothing). A non-null list is trimmed and validated fail-fast (400 via {@link
   * IllegalArgumentException}): blank entries, duplicates, and keys absent from the payload are
   * rejected before any row is planned, so a typo can never silently apply a different set than
   * the operator selected. An empty list is a valid explicit selection of nothing (applies zero
   * keys). Payload keys are collected trimmed; a missing payload key is left for {@link
   * #planImportEntries} to reject with its established message.
   */
  private static Set<String> normalizeImportSelectedKeys(
      List<String> selectedKeys, List<ConfigurationCatalogEntry> entries) {
    if (selectedKeys == null) {
      return null;
    }
    Set<String> payloadKeys = new HashSet<>();
    for (ConfigurationCatalogEntry entry : entries) {
      String key = entry != null ? StringUtils.trimToNull(entry.getKey()) : null;
      if (key != null) {
        payloadKeys.add(key);
      }
    }
    Set<String> selected = new LinkedHashSet<>();
    for (String raw : selectedKeys) {
      String key = StringUtils.trimToNull(raw);
      if (key == null) {
        throw new IllegalArgumentException("selectedKeys must not contain blank keys");
      }
      if (!selected.add(key)) {
        throw new IllegalArgumentException(
            "Duplicate key in selectedKeys import filter: '" + key + "'");
      }
      if (!payloadKeys.contains(key)) {
        throw new IllegalArgumentException(
            "selectedKeys contains key not in import payload: '" + key + "'");
      }
    }
    return selected;
  }

  /** True when a plan participates in a selective apply (always true in legacy mode). */
  private static boolean isImportSelected(ImportPlan plan, Set<String> selectedKeys) {
    return selectedKeys == null
        || (plan.row().getKey() != null && selectedKeys.contains(plan.row().getKey()));
  }

  /** Plan every imported entry, rejecting missing and duplicate keys before any row is built. */
  private List<ImportPlan> planImportEntries(
      List<ConfigurationCatalogEntry> entries,
      Map<String, String> xmlValues,
      Set<String> selectedKeys) {
    // Read-only masked domains (#9122): plan against the combined static + discovered
    // definitions so read-only rows restating their discovered value are UNCHANGED and
    // differing values are INVALID (see planImportRow); discovery never throws.
    ReadOnlyConfigDomains.Discovery discovery = discovery();
    List<ConfigurationCatalog.Definition> allDefinitions = combinedDefinitions(discovery);
    List<ImportPlan> plans = new ArrayList<>(entries.size());
    Set<String> seenKeys = new HashSet<>();
    for (ConfigurationCatalogEntry entry : entries) {
      String key = entry != null ? StringUtils.trimToNull(entry.getKey()) : null;
      if (key == null) {
        throw new IllegalArgumentException("Import entry is missing a key");
      }
      if (!seenKeys.add(key)) {
        throw new IllegalArgumentException(
            "Duplicate configuration key in import payload: '" + key + "'");
      }
      ImportPlan plan =
          planImportRow(key, entry.getCurrentValue(), xmlValues, allDefinitions, discovery.rawValues());
      if (selectedKeys != null) {
        plan.row().setSelected(selectedKeys.contains(key));
      }
      plans.add(plan);
    }
    return applyCorsCredentialsPairRule(
        applyCacheStoragePairRule(plans, xmlValues, selectedKeys), selectedKeys);
  }

  /**
   * Cross-key import guard for the cache byte limits: when the combined current+proposed values
   * would set both {@code maxMemory} and {@code maxDiskSpace} to {@code 0} (rejected by
   * {@code PSServerCacheSettings.fromXml}), mark the changed cache row(s) INVALID so a dry-run
   * reports it and an apply blocks without touching disk. Selective applies (#9703) contribute
   * only selected rows to the effective state and only selected rows can be marked INVALID here;
   * an unselected cache row keeps its current value in the combined post-import state.
   */
  private static List<ImportPlan> applyCacheStoragePairRule(
      List<ImportPlan> plans, Map<String, String> xmlValues, Set<String> selectedKeys) {
    Map<String, String> effective = new HashMap<>();
    if (xmlValues != null) {
      effective.putAll(xmlValues);
    }
    for (String cacheKey :
        List.of(
            ConfigurationCatalog.CACHE_MAX_MEMORY_KEY,
            ConfigurationCatalog.CACHE_MAX_DISK_KEY)) {
      if (!effective.containsKey(cacheKey)) {
        ConfigurationCatalog.Definition cacheDef = ConfigurationCatalog.findByKey(cacheKey);
        if (cacheDef != null && cacheDef.defaultValue() != null) {
          effective.put(cacheKey, cacheDef.defaultValue());
        }
      }
    }
    boolean changesCacheLimit = false;
    for (ImportPlan plan : plans) {
      if (plan.definition() != null
          && ConfigurationCatalog.isCacheStorageLimitKey(plan.definition().key())
          && plan.normalizedValue() != null
          && isImportSelected(plan, selectedKeys)) {
        effective.put(plan.definition().key(), plan.normalizedValue());
        changesCacheLimit = true;
      }
    }
    if (!changesCacheLimit
        || !ConfigurationCatalog.isZeroCacheLimit(
            effective.get(ConfigurationCatalog.CACHE_MAX_MEMORY_KEY))
        || !ConfigurationCatalog.isZeroCacheLimit(
            effective.get(ConfigurationCatalog.CACHE_MAX_DISK_KEY))) {
      return plans;
    }
    List<ImportPlan> adjusted = new ArrayList<>(plans.size());
    for (ImportPlan plan : plans) {
      if (plan.definition() != null
          && ConfigurationCatalog.isCacheStorageLimitKey(plan.definition().key())
          && plan.normalizedValue() != null
          && isImportSelected(plan, selectedKeys)) {
        plan.row()
            .setStatus(ConfigurationCatalogImportRow.STATUS_INVALID);
        plan.row()
            .setValidationError(
                "Invalid value for '"
                    + plan.definition().key()
                    + "': maxMemory and maxDiskSpace cannot both be 0");
        adjusted.add(new ImportPlan(plan.definition(), plan.row(), null, plan.oldRaw()));
      } else {
        adjusted.add(plan);
      }
    }
    return adjusted;
  }

  /**
   * Cross-key import guard for CORS credentials (#9268): when the combined effective values
   * (current server.properties values/defaults plus proposed normalized rows) pair
   * {@code allowCredentials=true} with an {@code allowedOrigins} wildcard ({@code *}), mark the
   * changed pair row(s) INVALID so a dry-run reports them and an apply blocks before any write.
   * Selective applies (#9703) contribute only selected rows to the effective state and only
   * selected rows can be marked INVALID here.
   */
  private List<ImportPlan> applyCorsCredentialsPairRule(
      List<ImportPlan> plans, Set<String> selectedKeys) {
    Map<String, String> effective = currentCorsValues();
    boolean changesCorsPair = false;
    for (ImportPlan plan : plans) {
      if (plan.definition() != null
          && ConfigurationCatalog.isCorsCredentialsKey(plan.definition().key())
          && plan.normalizedValue() != null
          && isImportSelected(plan, selectedKeys)) {
        effective.put(plan.definition().key(), plan.normalizedValue());
        changesCorsPair = true;
      }
    }
    if (!changesCorsPair
        || !ConfigurationCatalog.isEnabledBoolean(
            effective.get(ConfigurationCatalog.ALLOW_CREDENTIALS_KEY))
        || !ConfigurationCatalog.isWildcardAllowedOrigins(
            effective.get(ConfigurationCatalog.ALLOWED_ORIGINS_KEY))) {
      return plans;
    }
    List<ImportPlan> adjusted = new ArrayList<>(plans.size());
    for (ImportPlan plan : plans) {
      if (plan.definition() != null
          && ConfigurationCatalog.isCorsCredentialsKey(plan.definition().key())
          && plan.normalizedValue() != null
          && isImportSelected(plan, selectedKeys)) {
        String key = plan.definition().key();
        plan.row().setStatus(ConfigurationCatalogImportRow.STATUS_INVALID);
        plan.row()
            .setValidationError(
                "Invalid value for '"
                    + key
                    + "': "
                    + ConfigurationCatalog.corsCredentialsPairMessage(key));
        adjusted.add(new ImportPlan(plan.definition(), plan.row(), null, plan.oldRaw()));
      } else {
        adjusted.add(plan);
      }
    }
    return adjusted;
  }

  /**
   * Tally planned rows by status and partition rows from apply-blocking rows. Status tallies
   * always cover every planned row (the full diff), while the applicable/blocking partitions are
   * selection-aware (#9703): in selective mode only selected {@code CHANGED} rows are applicable
   * (and forecast restart-required) and only selected {@code INVALID}/{@code UNKNOWN_KEY} rows
   * block — unselected rows are counted in {@code excluded} and otherwise ignored by the apply.
   */
  private static ImportSummary summarizeImportPlans(
      List<ImportPlan> plans, Set<String> selectedKeys) {
    int changed = 0;
    int unchanged = 0;
    int invalid = 0;
    int skipped = 0;
    int excluded = 0;
    int selected = 0;
    List<String> restartRequiredKeys = new ArrayList<>();
    List<ImportPlan> applicable = new ArrayList<>();
    List<String> blockingKeys = new ArrayList<>();
    for (ImportPlan plan : plans) {
      boolean isSelected = isImportSelected(plan, selectedKeys);
      if (isSelected) {
        selected++;
      } else {
        excluded++;
      }
      String status = plan.row().getStatus();
      if (ConfigurationCatalogImportRow.STATUS_CHANGED.equals(status)) {
        changed++;
        if (isSelected) {
          applicable.add(plan);
          if (Boolean.TRUE.equals(plan.row().getRestartRequired())) {
            restartRequiredKeys.add(plan.row().getKey());
          }
        }
      } else if (ConfigurationCatalogImportRow.STATUS_UNCHANGED.equals(status)) {
        unchanged++;
      } else if (ConfigurationCatalogImportRow.STATUS_SKIPPED_SECRET.equals(status)) {
        skipped++;
      } else {
        // INVALID or UNKNOWN_KEY — blocks a (selected) apply; never written.
        invalid++;
        if (isSelected) {
          blockingKeys.add(plan.row().getKey());
        }
      }
    }
    return new ImportSummary(
        changed,
        unchanged,
        invalid,
        skipped,
        excluded,
        selected,
        restartRequiredKeys,
        applicable,
        blockingKeys);
  }

  /**
   * Apply gate: a dry-run writes nothing, and any blocking row rejects the payload (nothing
   * written) before the applicable rows are staged. Legacy mode blocks on every invalid/unknown
   * row (all-or-nothing); selective mode (#9703) blocks only on selected ones, so unselected
   * invalid/unknown rows no longer prevent applying the selected valid rows.
   */
  private ImportApplyOutcome applyImportIfAllowed(
      boolean dryRun,
      ImportSummary summary,
      List<ExpectationTarget> expectationTargets,
      Map<String, String> expectedTokens) {
    if (dryRun) {
      return new ImportApplyOutcome(List.of(), 0);
    }
    if (!summary.blockingKeys().isEmpty()) {
      throw new IllegalArgumentException(
          "Import rejected: invalid entries for " + String.join(", ", summary.blockingKeys()));
    }
    // Optimistic concurrency (#9905): reject a stale preview with 409 BEFORE any backup, write,
    // or audit record; omitting expectedTokens keeps the legacy unconditional apply.
    requireFreshExpectations(expectationTargets, expectedTokens, "re-preview before applying");
    return new ImportApplyOutcome(
        applyImport(summary.applicable()), summary.applicable().size());
  }

  /** Validate one imported key and build its diff/validation row (never leaks raw secrets). */
  private ImportPlan planImportRow(
      String key,
      String proposedRaw,
      Map<String, String> xmlValues,
      List<ConfigurationCatalog.Definition> allDefinitions,
      Map<String, String> readOnlyRawValues) {
    ConfigurationCatalog.Definition definition = ConfigurationCatalog.findByKey(allDefinitions, key);
    ConfigurationCatalogImportRow row = new ConfigurationCatalogImportRow();
    row.setKey(key);
    if (definition == null) {
      row.setStatus(ConfigurationCatalogImportRow.STATUS_UNKNOWN_KEY);
      row.setRestartRequired(false);
      row.setValidationError("Unknown configuration key '" + key + "'");
      return new ImportPlan(null, row, null, null);
    }
    boolean secret = ConfigurationCatalog.isSecret(definition);
    // Read under the per-file write lock (#9836/#9905): a log4j2 level is re-read from disk so
    // the preview token and the apply comparison use the live value, not a stale discovery
    // snapshot.
    String oldRaw = rawValueLocked(definition, xmlValues, readOnlyRawValues);
    row.setSourceFile(definition.sourceFile());
    row.setRestartRequired(definition.restartRequired());
    row.setCurrentValue(ConfigurationCatalog.maskValue(oldRaw, secret));
    // Opaque optimistic-concurrency token for the preview (#9905): echo it as expectedTokens on
    // apply to get 409-on-stale instead of silently overwriting a concurrent change.
    row.setConcurrencyToken(ConfigurationCatalog.concurrencyToken(definition, oldRaw));
    // Secret sentinel guardrail: blank or the mask keeps the stored secret — the mask string
    // is never persisted as a real secret and the row never echoes the raw value.
    if (secret
        && (proposedRaw == null
            || proposedRaw.isBlank()
            || ConfigurationCatalogEntry.MASKED_VALUE.equals(proposedRaw.trim()))) {
      row.setStatus(ConfigurationCatalogImportRow.STATUS_SKIPPED_SECRET);
      row.setProposedValue(ConfigurationCatalogEntry.MASKED_VALUE);
      return new ImportPlan(definition, row, null, oldRaw);
    }
    // Read-only domains (#9122): an export round-trip row that restates the discovered value is
    // UNCHANGED; any differing proposed value is INVALID (blocks apply, nothing written) — the
    // backing log4j2.xml / perc-datasources file is never touched by an import.
    if (definition.readOnly()) {
      String proposedTrimmed = proposedRaw == null ? "" : proposedRaw.trim();
      String currentTrimmed = oldRaw == null ? "" : oldRaw.trim();
      row.setProposedValue(secret ? ConfigurationCatalogEntry.MASKED_VALUE : proposedTrimmed);
      if (currentTrimmed.equals(proposedTrimmed)) {
        row.setStatus(ConfigurationCatalogImportRow.STATUS_UNCHANGED);
      } else {
        row.setStatus(ConfigurationCatalogImportRow.STATUS_INVALID);
        row.setValidationError(
            "Configuration key '"
                + key
                + "' is read-only ("
                + definition.sourceFile()
                + ") and cannot be changed by import");
      }
      return new ImportPlan(definition, row, null, oldRaw);
    }
    String normalized;
    try {
      normalized = ConfigurationCatalog.validateAndNormalize(definition, proposedRaw);
    } catch (IllegalArgumentException e) {
      row.setStatus(ConfigurationCatalogImportRow.STATUS_INVALID);
      row.setProposedValue(
          secret
              ? ConfigurationCatalogEntry.MASKED_VALUE
              : (proposedRaw == null ? "" : proposedRaw.trim()));
      row.setValidationError(e.getMessage());
      return new ImportPlan(definition, row, null, oldRaw);
    }
    row.setProposedValue(ConfigurationCatalog.maskValue(normalized, secret));
    // Secrets are persisted verbatim (see ConfigurationCatalog.validateAndNormalize), so compare
    // the stored secret as-is instead of trimmed.
    String currentNormalized = oldRaw == null ? "" : (secret ? oldRaw : oldRaw.trim());
    if (currentNormalized.equals(normalized)) {
      row.setStatus(ConfigurationCatalogImportRow.STATUS_UNCHANGED);
      return new ImportPlan(definition, row, null, oldRaw);
    }
    row.setStatus(ConfigurationCatalogImportRow.STATUS_CHANGED);
    return new ImportPlan(definition, row, normalized, oldRaw);
  }

  /**
   * Apply all CHANGED import rows: stage every touched source file (compute bytes first), take a
   * timestamped backup of each before writing, atomic-write each with best-effort restore of
   * already-written files on failure, then update live values, pending-restart keys, and the
   * masked audit log. Returns the backup file names (never absolute paths).
   */
  private List<String> applyImport(List<ImportPlan> applicable) {
    if (applicable.isEmpty()) {
      return List.of();
    }
    try {
      Map<String, List<ImportPlan>> bySource = new LinkedHashMap<>();
      for (ImportPlan plan : applicable) {
        bySource
            .computeIfAbsent(plan.definition().sourceFile(), k -> new ArrayList<>())
            .add(plan);
      }
      List<PendingWrite> staged = new ArrayList<>();
      for (Map.Entry<String, List<ImportPlan>> group : bySource.entrySet()) {
        List<ImportPlan> filePlans = group.getValue();
        Path target = targetPathFor(filePlans.get(0).definition());
        byte[] priorBytes = Files.isRegularFile(target) ? Files.readAllBytes(target) : null;
        byte[] newBytes = buildImportedFileBytes(target, filePlans);
        staged.add(new PendingWrite(group.getKey(), target, null, priorBytes, newBytes));
      }
      List<PendingWrite> writes = new ArrayList<>();
      for (PendingWrite pending : staged) {
        Path backup = ConfigurationCatalogFileStore.backup(pending.target(), clock);
        writes.add(
            new PendingWrite(
                pending.sourceFile(),
                pending.target(),
                backup,
                pending.priorBytes(),
                pending.newBytes()));
      }
      List<PendingWrite> written = new ArrayList<>();
      try {
        for (PendingWrite write : writes) {
          ConfigurationCatalogFileStore.atomicWrite(
              write.target(), write.newBytes(), write.backup());
          written.add(write);
        }
      } catch (IOException | RuntimeException e) {
        restoreWritten(written);
        throw e;
      }
      Map<String, String> backupNameBySource = new HashMap<>();
      List<String> backupFileNames = new ArrayList<>();
      for (PendingWrite write : writes) {
        if (write.backup() != null) {
          String name = write.backup().getFileName().toString();
          backupFileNames.add(name);
          backupNameBySource.put(write.sourceFile(), name);
        }
      }
      // Apply every live value before emitting any audit record (#9839 review): audit appends
      // read the live retention policy, so an import that changes several retention settings
      // must never prune under a transient intermediate policy (e.g. maxEntries lowered in
      // an earlier row while rotatedMaxEntries is still disabled) and discard history.
      for (ImportPlan plan : applicable) {
        applyLiveValue(plan.row().getKey(), plan.normalizedValue());
        if (plan.definition().restartRequired()) {
          markPendingRestart(plan.row().getKey());
        }
      }
      for (ImportPlan plan : applicable) {
        String changedKey = plan.row().getKey();
        boolean secret = ConfigurationCatalog.isSecret(plan.definition());
        audit(
            new ConfigurationChangeAudit(
                actor(),
                changedKey,
                plan.definition().sourceFile(),
                ACTION_IMPORT,
                maskedForAudit(plan.oldRaw(), secret),
                maskedForAudit(plan.normalizedValue(), secret),
                Instant.now(clock).toString(),
                plan.definition().restartRequired(),
                backupNameBySource.get(plan.definition().sourceFile())));
      }
      return backupFileNames;
    } catch (IOException e) {
      log.error("Failed to apply configuration import: {}", e.getMessage());
      throw new WebApplicationException(
          "Failed to apply configuration import: " + e.getMessage(),
          e,
          Response.Status.INTERNAL_SERVER_ERROR);
    }
  }

  /**
   * Build the new bytes for one source file from all of its CHANGED import plans (pure; no file
   * is written here so a parse/serialize failure cannot leave a partial apply).
   */
  private byte[] buildImportedFileBytes(Path target, List<ImportPlan> plans) throws IOException {
    if (isWritableLog4j2Level(plans.get(0).definition())) {
      if (!Files.isRegularFile(target)) {
        throw new IOException("log4j2.xml not found at " + target.getFileName());
      }
      Document doc = parseXml(target);
      for (ImportPlan plan : plans) {
        applyLog4j2Level(doc, plan.definition(), plan.normalizedValue());
      }
      return documentToBytes(doc);
    }
    if (ConfigurationCatalog.SOURCE_CONFIG_XML.equals(plans.get(0).definition().sourceFile())) {
      if (!Files.isRegularFile(target)) {
        throw new IOException("config.xml not found at " + target.getFileName());
      }
      Document doc = parseXml(target);
      for (ImportPlan plan : plans) {
        applyToXml(doc, plan.definition(), plan.normalizedValue());
      }
      return documentToBytes(doc);
    }
    PSProperties properties =
        Files.isRegularFile(target) ? new PSProperties(target.toString()) : new PSProperties();
    for (ImportPlan plan : plans) {
      properties.setProperty(
          ConfigurationCatalog.rawPropertyKey(plan.definition()), plan.normalizedValue());
    }
    return ConfigurationCatalogFileStore.toBytes(properties);
  }

  /** Best-effort restore of files already written when a later file write fails mid-import. */
  private void restoreWritten(List<PendingWrite> written) {
    for (PendingWrite write : written) {
      try {
        if (write.priorBytes() == null) {
          Files.deleteIfExists(write.target());
        } else {
          ConfigurationCatalogFileStore.atomicWrite(write.target(), write.priorBytes(), null);
        }
      } catch (IOException restoreFailure) {
        log.error(
            "Failed to restore {} after an import failure: {}",
            write.target().getFileName(),
            restoreFailure.getMessage());
      }
    }
  }

  @Override
  public ConfigurationCatalogEntry findEntryByKey(String key) {
    requireReadAccess();
    ReadOnlyConfigDomains.Discovery discovery = discovery();
    ConfigurationCatalog.Definition definition =
        ConfigurationCatalog.findByKey(combinedDefinitions(discovery), key);
    if (definition == null) {
      return null;
    }
    // #9067: non-Admin Designer callers get the same null (404) as an unknown key, so an
    // ADMIN key's existence cannot be probed through this endpoint.
    if (!isVisibleToCaller(definition, canSeeAdminEntries())) {
      return null;
    }
    return entryForLiveValue(
        definition, rawValue(definition, configXmlLookup.get(), discovery.rawValues()));
  }

  /** Fail-closed Admin check for visibility: any checker failure hides ADMIN entries. */
  private boolean canSeeAdminEntries() {
    try {
      return adminChecker.getAsBoolean();
    } catch (RuntimeException e) {
      log.debug("Configuration catalog visibility check failed; hiding ADMIN entries: {}", e.getMessage());
      return false;
    }
  }

  private static boolean isVisibleToCaller(ConfigurationCatalog.Definition definition, boolean admin) {
    return admin || !ConfigurationCatalog.VISIBILITY_ADMIN.equals(definition.visibility());
  }

  @Override
  public ConfigurationCatalogEntry updateValue(String key, String newValue) {
    // Legacy unconditional update (#9794): a null expectation skips the concurrency check.
    return updateValue(key, newValue, null);
  }

  @Override
  public ConfigurationCatalogEntry updateValue(
      String key, String newValue, String expectedCurrentValue) {
    requireWriteAccess();
    ReadOnlyConfigDomains.Discovery discovery = discovery();
    ConfigurationCatalog.Definition definition =
        ConfigurationCatalog.findByKey(combinedDefinitions(discovery), key);
    if (definition == null) {
      return null;
    }
    // Read-only domains (#9122): reject before any lookup/write so the backing file is never
    // touched (405 at the resource). Runs before the secret-keep path: even a blank "keep"
    // submission against a read-only key is not a writable entry.
    if (definition.readOnly()) {
      throw readOnlyRejection(definition);
    }
    // Serialize the whole read-modify-write (value read above is re-read under the lock by the
    // locked body) per canonical source file (#9702).
    Path target = targetPathFor(definition);
    return withFileWriteLocks(
        List.of(target),
        () -> updateValueLocked(key, newValue, expectedCurrentValue, definition, discovery));
  }

  private ConfigurationCatalogEntry updateValueLocked(
      String key,
      String newValue,
      String expectedCurrentValue,
      ConfigurationCatalog.Definition definition,
      ReadOnlyConfigDomains.Discovery discovery) {
    boolean secret = ConfigurationCatalog.isSecret(definition);
    Map<String, String> xmlValues = configXmlLookup.get();
    String oldRaw = rawValueLocked(definition, xmlValues, discovery.rawValues());

    // Optimistic concurrency (#9794): a supplied expectation that no longer matches the live
    // value (re-read here, under the per-file write lock) is a stale read-then-write — reject
    // with 409 BEFORE validation, the secret-keep shortcut, any backup/file write, or audit,
    // so a lost update can never silently overwrite another administrator's edit. The message
    // carries only the masked current server state (secrets stay ********) so the caller can
    // reload/overwrite deliberately. A null expectation is the legacy unconditional update.
    requireFreshExpectation(definition, oldRaw, expectedCurrentValue, "before saving again");

    // Secret rotate guardrail: blank / masked input keeps the stored secret — no file
    // write, no backup, no audit row (nothing changed), and the mask is never persisted.
    if (secret
        && (newValue == null
            || newValue.isBlank()
            || ConfigurationCatalogEntry.MASKED_VALUE.equals(newValue.trim()))) {
      return entryForLiveValue(definition, oldRaw);
    }

    // Validation is pure and runs before any file is touched (400 at the resource).
    String normalized = ConfigurationCatalog.validateAndNormalize(definition, newValue);
    ConfigurationCatalog.validateCacheStoragePair(key, normalized, xmlValues);
    ConfigurationCatalog.validateCorsCredentialsPair(key, normalized, currentCorsValues());

    Path target = targetPathFor(definition);
    Path backup;
    try {
      backup = persistValue(definition, target, normalized);
    } catch (IOException e) {
      log.error("Failed to write configuration key {}: {}", key, e.getMessage());
      throw new WebApplicationException(
          "Failed to write configuration: " + e.getMessage(),
          e,
          Response.Status.INTERNAL_SERVER_ERROR);
    }
    applyLiveValue(key, normalized);
    if (definition.restartRequired()) {
      markPendingRestart(key);
    }
    audit(
        new ConfigurationChangeAudit(
            actor(),
            key,
            definition.sourceFile(),
            ACTION_UPDATE,
            maskedForAudit(oldRaw, secret),
            maskedForAudit(normalized, secret),
            Instant.now(clock).toString(),
            definition.restartRequired(),
            backup != null ? backup.getFileName().toString() : null));
    return entryForLiveValue(definition, normalized);
  }

  @Override
  public List<ConfigurationCatalogHistoryEntry> history(String key) {
    // Admin-only (#9121): stricter than reads because backup snapshots can reveal past
    // non-secret values. The check runs before any lookup (no existence oracle).
    requireWriteAccess();
    ReadOnlyConfigDomains.Discovery discovery = discovery();
    ConfigurationCatalog.Definition definition =
        ConfigurationCatalog.findByKey(combinedDefinitions(discovery), key);
    if (definition == null) {
      return null;
    }
    // Read-only domains (#9122) are never written through the catalog, so they have no
    // managed backups: an empty history, not a 405 (history is a read, not a write attempt).
    if (definition.readOnly()) {
      return List.of();
    }
    boolean secret = ConfigurationCatalog.isSecret(definition);
    Path target = targetPathFor(definition);
    List<Path> backups;
    try {
      backups = ConfigurationCatalogFileStore.listBackups(target);
    } catch (IOException e) {
      log.error("Failed to list configuration backups for key {}: {}", key, e.getMessage());
      throw new WebApplicationException(
          "Failed to list configuration history: " + e.getMessage(),
          e,
          Response.Status.INTERNAL_SERVER_ERROR);
    }
    String currentRaw = rawValue(definition, configXmlLookup.get(), discovery.rawValues());
    List<ConfigurationCatalogHistoryEntry> history = new ArrayList<>(backups.size());
    for (Path backup : backups) {
      String backupRaw;
      try {
        backupRaw = extractValue(definition, ConfigurationCatalogFileStore.readAll(backup));
      } catch (IOException | RuntimeException e) {
        // One unreadable/corrupt snapshot must not hide the rest of the history.
        log.warn(
            "Skipping unreadable configuration backup {} for key {}: {}",
            backup.getFileName(),
            key,
            e.getMessage());
        continue;
      }
      ConfigurationCatalogHistoryEntry entry = new ConfigurationCatalogHistoryEntry();
      entry.setKey(definition.key());
      entry.setSourceFile(definition.sourceFile());
      entry.setBackupId(ConfigurationCatalogFileStore.backupId(backup));
      Instant takenAt = ConfigurationCatalogFileStore.backupTimestamp(backup);
      entry.setTimestamp(takenAt != null ? takenAt.toString() : null);
      // Masking happens here, at the only place raw snapshot values are touched — secrets
      // cross the wire as ******** (or null when unset), exactly like catalog entries. The
      // changed flag compares raw values internally and leaks only equality, like
      // modifiedFromDefault.
      entry.setCurrentValue(ConfigurationCatalog.maskValue(currentRaw, secret));
      entry.setBackupValue(ConfigurationCatalog.maskValue(backupRaw, secret));
      entry.setChanged(!Objects.equals(currentRaw, backupRaw));
      entry.setSecret(secret);
      entry.setRestartRequired(definition.restartRequired());
      history.add(entry);
    }
    return history;
  }

  @Override
  public ConfigurationCatalogAuditPage auditEntries(
      String key,
      String actor,
      String sourceFile,
      String action,
      String since,
      String until,
      int offset,
      int limit) {
    // Admin-only (#9190): stricter than catalog reads because audit records name actors and
    // carry past (masked) values. Fail-closed before any date parsing or history read, so a
    // non-Admin caller never learns whether the audit store exists.
    requireWriteAccess();
    List<ConfigurationCatalogAuditEntry> matched =
        filteredAuditEntries(key, actor, sourceFile, action, since, until);
    int safeOffset = Math.max(0, offset);
    int safeLimit = clampAuditLimit(limit);
    int total = matched.size();
    if (safeOffset >= total) {
      return new ConfigurationCatalogAuditPage(List.of(), total, safeOffset, safeLimit);
    }
    int end = (int) Math.min((long) total, (long) safeOffset + safeLimit);
    return new ConfigurationCatalogAuditPage(
        new ArrayList<>(matched.subList(safeOffset, end)), total, safeOffset, safeLimit);
  }

  @Override
  public ConfigurationCatalogAuditStats auditStats() {
    // Admin-only (#9839), fail-closed exactly like the audit list: RBAC runs before any store
    // read, so a non-Admin caller always receives 403 and no retention metadata.
    requireWriteAccess();
    ConfigurationCatalogAuditStore.AuditStats stats = auditStore.stats();
    return new ConfigurationCatalogAuditStats(
        stats.retainedCount(),
        stats.maxEntries(),
        stats.maxAgeDays(),
        stats.rotatedMaxEntries(),
        stats.rotatedCount(),
        stats.prunedCount(),
        stats.pruningOccurred(),
        stats.oldestTimestamp(),
        stats.newestTimestamp());
  }

  @Override
  public List<ConfigurationCatalogAuditEntry> exportAuditEntries(
      String key, String actor, String sourceFile, String action, String since, String until) {
    // Admin-only (#9269), fail-closed exactly like the audit list: RBAC runs before action/date
    // validation or any store read, so a non-Admin caller always receives 403 and no export.
    requireWriteAccess();
    return filteredAuditEntries(key, actor, sourceFile, action, since, until);
  }

  /**
   * Shared filtered audit query for the list and export paths (#9269): validates the optional
   * action, parses the instants, walks the store newest-first, and returns re-masked copies so
   * the list and the export can never diverge on redaction. Callers must run the Admin check
   * first.
   */
  private List<ConfigurationCatalogAuditEntry> filteredAuditEntries(
      String key, String actor, String sourceFile, String action, String since, String until) {
    String actionFilter = normalizeAuditAction(action);
    Instant sinceInstant = parseAuditInstant(since, "since");
    Instant untilInstant = parseAuditInstant(until, "until");
    String keyFilter = StringUtils.trimToNull(key);
    String actorFilter = StringUtils.trimToNull(actor);
    String sourceFilter = StringUtils.trimToNull(sourceFile);
    List<ConfigurationCatalogAuditEntry> stored = auditStore.readAll();
    List<ConfigurationCatalogAuditEntry> matched = new ArrayList<>();
    // Stored oldest-first (append order); walk backwards so the newest change is listed first.
    for (int i = stored.size() - 1; i >= 0; i--) {
      ConfigurationCatalogAuditEntry entry = stored.get(i);
      if (entry == null
          || !matchesAuditFilters(
              entry,
              keyFilter,
              actorFilter,
              sourceFilter,
              actionFilter,
              sinceInstant,
              untilInstant)) {
        continue;
      }
      matched.add(remaskAuditEntryForExport(entry));
    }
    return matched;
  }

  /**
   * Normalize the optional action filter (#9269): blank is unbounded ({@code null}); a value is
   * accepted case-insensitively only when it is {@code UPDATE}, {@code IMPORT}, {@code
   * ROLLBACK}, or {@code RESET} (#9481); anything else is a 400. Runs after the Admin check at
   * every call site.
   */
  private static String normalizeAuditAction(String action) {
    String trimmed = StringUtils.trimToNull(action);
    if (trimmed == null) {
      return null;
    }
    String normalized = trimmed.toUpperCase(Locale.ROOT);
    if (ACTION_UPDATE.equals(normalized)
        || ACTION_IMPORT.equals(normalized)
        || ACTION_ROLLBACK.equals(normalized)
        || ACTION_RESET.equals(normalized)
        || ACTION_CLEAR.equals(normalized)
        || ACTION_CLEAR_SECRET.equals(normalized)) {
      return normalized;
    }
    throw new IllegalArgumentException(
        "Invalid action '"
            + trimmed
            + "': expected UPDATE, IMPORT, ROLLBACK, RESET, CLEAR, or CLEAR_SECRET");
  }

  /**
   * Defense-in-depth copy of a stored audit entry with secret values re-masked (#9269). Records
   * are written already masked via {@link #maskedForAudit}, but the export must never emit a raw
   * credential even if a store line was written by a buggy or older build or tampered with: for
   * a secret catalog key (definition flag or credential-looking key name) any present old/new
   * value that is not already {@code ********} or {@code <unset>} is replaced with {@code
   * ********}. Non-secret values pass through byte-identical.
   */
  private static ConfigurationCatalogAuditEntry remaskAuditEntryForExport(
      ConfigurationCatalogAuditEntry entry) {
    ConfigurationCatalogAuditEntry copy = new ConfigurationCatalogAuditEntry();
    copy.setKey(entry.getKey());
    copy.setAction(entry.getAction());
    copy.setActor(entry.getActor());
    copy.setTimestamp(entry.getTimestamp());
    copy.setSourceFile(entry.getSourceFile());
    boolean secret = isSecretAuditKey(entry.getKey());
    copy.setOldValueMasked(remaskAuditValue(entry.getOldValueMasked(), secret));
    copy.setNewValueMasked(remaskAuditValue(entry.getNewValueMasked(), secret));
    copy.setRestartRequired(entry.getRestartRequired());
    copy.setBackupFileName(entry.getBackupFileName());
    return copy;
  }

  private static boolean isSecretAuditKey(String key) {
    ConfigurationCatalog.Definition definition = ConfigurationCatalog.findByKey(key);
    return definition != null
        ? ConfigurationCatalog.isSecret(definition)
        : ConfigurationCatalog.isSecretKey(key);
  }

  private static String remaskAuditValue(String value, boolean secret) {
    if (!secret || value == null || value.isBlank()) {
      return value;
    }
    if (ConfigurationCatalogEntry.MASKED_VALUE.equals(value) || "<unset>".equals(value)) {
      return value;
    }
    return ConfigurationCatalogEntry.MASKED_VALUE;
  }

  /** Parse an optional ISO-8601 instant bound; blank is unbounded, malformed is 400. */
  private static Instant parseAuditInstant(String raw, String name) {
    if (StringUtils.isBlank(raw)) {
      return null;
    }
    String trimmed = raw.trim();
    try {
      return Instant.parse(trimmed);
    } catch (DateTimeParseException e) {
      throw new IllegalArgumentException(
          "Invalid " + name + " timestamp '" + trimmed + "': expected an ISO-8601 instant");
    }
  }

  /** Server-clamped audit page size: non-positive defaults, above max clamped. */
  private static int clampAuditLimit(int limit) {
    if (limit <= 0) {
      return AUDIT_DEFAULT_LIMIT;
    }
    return Math.min(limit, AUDIT_MAX_LIMIT);
  }

  /**
   * Whether {@code entry} satisfies every set audit filter (#9167; formerly cognitive 21). Filters
   * are evaluated in key/actor/source/action/timestamp order with the same semantics as the former
   * inline ladder: exact key match, trimmed case-insensitive actor/source/action match, and an
   * inclusive timestamp range that an unreadable stored timestamp cannot satisfy.
   */
  private static boolean matchesAuditFilters(
      ConfigurationCatalogAuditEntry entry,
      String keyFilter,
      String actorFilter,
      String sourceFilter,
      String actionFilter,
      Instant since,
      Instant until) {
    if (!matchesExactFilter(keyFilter, entry.getKey())) {
      return false;
    }
    if (!matchesTrimmedIgnoreCaseFilter(actorFilter, entry.getActor())) {
      return false;
    }
    if (!matchesTrimmedIgnoreCaseFilter(sourceFilter, entry.getSourceFile())) {
      return false;
    }
    if (!matchesTrimmedIgnoreCaseFilter(actionFilter, entry.getAction())) {
      return false;
    }
    return matchesAuditTimestampRange(entry.getTimestamp(), since, until);
  }

  /** Exact-match filter: an unset ({@code null}) filter passes; otherwise {@code equals}. */
  private static boolean matchesExactFilter(String filter, String value) {
    return filter == null || filter.equals(value);
  }

  /**
   * Trimmed case-insensitive filter (actor/source/action): an unset filter passes; a set filter
   * never matches a {@code null} stored value. The stored value is trimmed before comparison;
   * the filter is compared as supplied (callers pre-trim it).
   */
  private static boolean matchesTrimmedIgnoreCaseFilter(String filter, String value) {
    return filter == null || (value != null && filter.equalsIgnoreCase(value.trim()));
  }

  /**
   * Timestamp-range filter: no bounds always passes; with any bound set, an unreadable stored
   * timestamp cannot satisfy the range, and {@code since}/{@code until} are inclusive bounds
   * (a timestamp exactly on a bound passes, as {@code isBefore}/{@code isAfter} are strict).
   */
  private static boolean matchesAuditTimestampRange(String timestamp, Instant since, Instant until) {
    if (since == null && until == null) {
      return true;
    }
    Instant ts = parseStoredInstant(timestamp);
    if (ts == null) {
      return false;
    }
    if (since != null && ts.isBefore(since)) {
      return false;
    }
    return until == null || !ts.isAfter(until);
  }

  private static Instant parseStoredInstant(String raw) {
    if (StringUtils.isBlank(raw)) {
      return null;
    }
    try {
      return Instant.parse(raw.trim());
    } catch (DateTimeParseException e) {
      return null;
    }
  }

  @Override
  public ConfigurationCatalogEntry rollback(String key) {
    return rollback(key, null, null);
  }

  @Override
  public ConfigurationCatalogEntry rollback(String key, String backupId) {
    return rollback(key, backupId, null);
  }

  @Override
  public ConfigurationCatalogEntry rollback(
      String key, String backupId, String expectedCurrentValue) {
    requireWriteAccess();
    ReadOnlyConfigDomains.Discovery discovery = discovery();
    ConfigurationCatalog.Definition definition =
        ConfigurationCatalog.findByKey(combinedDefinitions(discovery), key);
    if (definition == null) {
      return null;
    }
    // Read-only domains (#9122): no backup/rollback semantics — reject with 405 before any
    // file is read or written.
    if (definition.readOnly()) {
      throw readOnlyRejection(definition);
    }
    Path target = targetPathFor(definition);
    // Serialize backup resolution, snapshot read, restore, and per-key refresh/audit per
    // canonical source file (#9702), so no concurrent write can land between them.
    return withFileWriteLocks(
        List.of(target),
        () -> rollbackLocked(definition, discovery, backupId, expectedCurrentValue));
  }

  private ConfigurationCatalogEntry rollbackLocked(
      ConfigurationCatalog.Definition definition,
      ReadOnlyConfigDomains.Discovery discovery,
      String backupId,
      String expectedCurrentValue) {
    String key = definition.key();
    Path target = targetPathFor(definition);
    try {
      // Optimistic concurrency (#9905): verify the requested key's expected token against its
      // live value re-read under the lock BEFORE resolving/reading a snapshot, backing up,
      // restoring, or auditing — a stale expectation is 409 and touches nothing.
      String liveRaw = rawValueLocked(definition, configXmlLookup.get(), discovery.rawValues());
      requireFreshExpectation(definition, liveRaw, expectedCurrentValue, "before rolling back");
      Path backup = resolveBackup(target, key, backupId);
      byte[] backupBytes = ConfigurationCatalogFileStore.readAll(backup);
      // File-wide correctness (#9702): the restore reverts the entire source file, so compute
      // every catalog key in that file whose value actually changes BEFORE writing, then
      // refresh live values, pending-restart flags, and ROLLBACK audit records for exactly
      // those keys — never only the requested key.
      List<RollbackChange> changes =
          computeFileWideRollbackChanges(definition, discovery, backupBytes);
      // Back up the current file first so the rollback itself can be undone.
      Path preRollbackBackup = ConfigurationCatalogFileStore.backup(target, clock);
      ConfigurationCatalogFileStore.atomicWrite(target, backupBytes, preRollbackBackup);
      String backupFileName =
          preRollbackBackup != null
              ? preRollbackBackup.getFileName().toString()
              : backup.getFileName().toString();
      String restoredRequestedRaw = extractValue(definition, backupBytes);
      // Live values first, audit records second (#9839 review, same batch rule as import):
      // a file-wide rollback can restore several retention settings at once and must not
      // prune under a transient intermediate policy.
      for (RollbackChange change : changes) {
        applyLiveValue(change.definition().key(), change.restoredRaw());
        if (change.definition().restartRequired()) {
          markPendingRestart(change.definition().key());
        }
      }
      for (RollbackChange change : changes) {
        ConfigurationCatalog.Definition changed = change.definition();
        audit(
            new ConfigurationChangeAudit(
                actor(),
                changed.key(),
                changed.sourceFile(),
                ACTION_ROLLBACK,
                maskedForAudit(change.oldRaw(), ConfigurationCatalog.isSecret(changed)),
                maskedForAudit(
                    change.restoredRaw(), ConfigurationCatalog.isSecret(changed)),
                Instant.now(clock).toString(),
                changed.restartRequired(),
                backupFileName));
      }
      return entryForLiveValue(definition, restoredRequestedRaw);
    } catch (WebApplicationException e) {
      throw e;
    } catch (IOException e) {
      log.error("Failed to roll back configuration key {}: {}", key, e.getMessage());
      throw new WebApplicationException(
          "Failed to roll back configuration: " + e.getMessage(),
          e,
          Response.Status.INTERNAL_SERVER_ERROR);
    }
  }

  /**
   * Resolve the managed backup a rollback (or its diff preview) would restore (#9702): the latest
   * backup for a blank ID (#9062), else the strictly validated targeted snapshot (#9121 —
   * traversal shapes are {@link IllegalArgumentException}/400, unknown well-formed IDs and a
   * missing latest backup are 404).
   */
  private static Path resolveBackup(Path target, String key, String backupId) throws IOException {
    if (backupId == null || backupId.isBlank()) {
      Path backup = ConfigurationCatalogFileStore.latestBackup(target);
      if (backup == null) {
        throw new WebApplicationException(
            "No backup available to roll back '" + key + "'", Response.Status.NOT_FOUND);
      }
      return backup;
    }
    try {
      return ConfigurationCatalogFileStore.readBackup(target, backupId.trim());
    } catch (NoSuchFileException e) {
      throw new WebApplicationException(
          "Backup '" + backupId.trim() + "' not found for '" + key + "'",
          Response.Status.NOT_FOUND);
    }
  }

  /**
   * Every writable catalog definition sharing {@code requested}'s source file whose raw live
   * value differs from the raw value in {@code backupBytes} (#9702), in catalog-definition order.
   * Comparison is on raw values only; secrets are masked by callers at the wire/audit boundary.
   */
  private List<RollbackChange> computeFileWideRollbackChanges(
      ConfigurationCatalog.Definition requested,
      ReadOnlyConfigDomains.Discovery discovery,
      byte[] backupBytes)
      throws IOException {
    Map<String, String> xmlValues = configXmlLookup.get();
    List<RollbackChange> changes = new ArrayList<>();
    for (ConfigurationCatalog.Definition candidate : combinedDefinitions(discovery)) {
      if (candidate.readOnly() || !candidate.sourceFile().equals(requested.sourceFile())) {
        continue;
      }
      String oldRaw = rawValueLocked(candidate, xmlValues, discovery.rawValues());
      String restoredRaw = extractValue(candidate, backupBytes);
      if (!Objects.equals(oldRaw, restoredRaw)) {
        changes.add(new RollbackChange(candidate, oldRaw, restoredRaw));
      }
    }
    return changes;
  }

  @Override
  public ConfigurationCatalogRollbackDiff rollbackDiff(String key, String backupId) {
    // Admin-only (#9702): the preview reveals past non-secret sibling values, so it carries the
    // same fail-closed Admin gate as history/rollback, before any lookup.
    requireWriteAccess();
    ReadOnlyConfigDomains.Discovery discovery = discovery();
    ConfigurationCatalog.Definition definition =
        ConfigurationCatalog.findByKey(combinedDefinitions(discovery), key);
    if (definition == null) {
      return null;
    }
    // Read-only domains have no rollback semantics — mirror rollback's 405 so the preview can
    // never promise a restore the write would reject.
    if (definition.readOnly()) {
      throw readOnlyRejection(definition);
    }
    Path target = targetPathFor(definition);
    // Take the same per-file lock as writes so the preview is one consistent snapshot (#9702).
    return withFileWriteLocks(
        List.of(target), () -> rollbackDiffLocked(definition, discovery, backupId));
  }

  /** Locked body of {@link #rollbackDiff(String, String)}; never writes a backing file. */
  private ConfigurationCatalogRollbackDiff rollbackDiffLocked(
      ConfigurationCatalog.Definition definition,
      ReadOnlyConfigDomains.Discovery discovery,
      String backupId) {
    Path target = targetPathFor(definition);
    try {
      Path backup = resolveBackup(target, definition.key(), backupId);
      byte[] backupBytes = ConfigurationCatalogFileStore.readAll(backup);
      List<ConfigurationCatalogRollbackDiffRow> rows = new ArrayList<>();
      for (RollbackChange change :
          computeFileWideRollbackChanges(definition, discovery, backupBytes)) {
        ConfigurationCatalog.Definition changed = change.definition();
        boolean secret = ConfigurationCatalog.isSecret(changed);
        ConfigurationCatalogRollbackDiffRow row = new ConfigurationCatalogRollbackDiffRow();
        row.setKey(changed.key());
        row.setSourceFile(changed.sourceFile());
        // Masking happens here, at the only place raw snapshot/live values are touched for the
        // wire — secrets cross as ******** (or null when unset), exactly like history entries.
        row.setCurrentValue(ConfigurationCatalog.maskValue(change.oldRaw(), secret));
        row.setBackupValue(ConfigurationCatalog.maskValue(change.restoredRaw(), secret));
        row.setSecret(secret);
        row.setRestartRequired(changed.restartRequired());
        rows.add(row);
      }
      Instant takenAt = ConfigurationCatalogFileStore.backupTimestamp(backup);
      return new ConfigurationCatalogRollbackDiff(
          definition.key(),
          definition.sourceFile(),
          ConfigurationCatalogFileStore.backupId(backup),
          takenAt != null ? takenAt.toString() : null,
          rows);
    } catch (WebApplicationException e) {
      throw e;
    } catch (IOException e) {
      log.error(
          "Failed to preview configuration rollback for key {}: {}", definition.key(), e.getMessage());
      throw new WebApplicationException(
          "Failed to preview configuration rollback: " + e.getMessage(),
          e,
          Response.Status.INTERNAL_SERVER_ERROR);
    }
  }

  /**
   * Trim a required backup ID (#9796): blank/null is a caller error (400), unlike the rollback
   * preview/write paths where blank selects the latest backup.
   */
  private static String requireBackupId(String backupId, String paramName) {
    if (backupId == null || backupId.isBlank()) {
      throw new IllegalArgumentException(paramName + " is required");
    }
    return backupId.trim();
  }

  @Override
  public ConfigurationCatalogBackupCompare compareBackups(
      String key, String fromBackupId, String toBackupId) {
    // Admin-only (#9796): comparing snapshots reveals past non-secret sibling values, so it
    // carries the same fail-closed Admin gate as history/rollbackDiff, before any lookup.
    requireWriteAccess();
    ReadOnlyConfigDomains.Discovery discovery = discovery();
    ConfigurationCatalog.Definition definition =
        ConfigurationCatalog.findByKey(combinedDefinitions(discovery), key);
    if (definition == null) {
      return null;
    }
    // Read-only domains have no managed backup snapshots to compare — mirror the rollback
    // preview's 405 (targetPathFor would reject them identically).
    if (definition.readOnly()) {
      throw readOnlyRejection(definition);
    }
    String fromId = requireBackupId(fromBackupId, "fromBackupId");
    String toId = requireBackupId(toBackupId, "toBackupId");
    Path target = targetPathFor(definition);
    // Take the same per-file lock as writes so both snapshots are read consistently (#9796)
    // and retention pruning cannot drop one mid-comparison.
    return withFileWriteLocks(
        List.of(target), () -> compareBackupsLocked(definition, discovery, fromId, toId));
  }

  /** Locked body of {@link #compareBackups(String, String, String)}; never writes a file. */
  private ConfigurationCatalogBackupCompare compareBackupsLocked(
      ConfigurationCatalog.Definition definition,
      ReadOnlyConfigDomains.Discovery discovery,
      String fromBackupId,
      String toBackupId) {
    Path target = targetPathFor(definition);
    try {
      Path from = resolveBackup(target, definition.key(), fromBackupId);
      Path to = resolveBackup(target, definition.key(), toBackupId);
      byte[] fromBytes = ConfigurationCatalogFileStore.readAll(from);
      byte[] toBytes = ConfigurationCatalogFileStore.readAll(to);
      List<ConfigurationCatalogBackupCompareRow> rows = new ArrayList<>();
      for (ConfigurationCatalog.Definition candidate : combinedDefinitions(discovery)) {
        if (candidate.readOnly() || !candidate.sourceFile().equals(definition.sourceFile())) {
          continue;
        }
        String fromRaw = extractValue(candidate, fromBytes);
        String toRaw = extractValue(candidate, toBytes);
        if (Objects.equals(fromRaw, toRaw)) {
          continue;
        }
        boolean secret = ConfigurationCatalog.isSecret(candidate);
        ConfigurationCatalogBackupCompareRow row = new ConfigurationCatalogBackupCompareRow();
        row.setKey(candidate.key());
        row.setSourceFile(candidate.sourceFile());
        // Masking happens here, at the only place raw snapshot values are touched for the
        // wire — secrets cross as ******** (or null when unset), exactly like history rows.
        row.setFromValue(ConfigurationCatalog.maskValue(fromRaw, secret));
        row.setToValue(ConfigurationCatalog.maskValue(toRaw, secret));
        row.setSecret(secret);
        row.setRestartRequired(candidate.restartRequired());
        rows.add(row);
      }
      Instant fromTakenAt = ConfigurationCatalogFileStore.backupTimestamp(from);
      Instant toTakenAt = ConfigurationCatalogFileStore.backupTimestamp(to);
      return new ConfigurationCatalogBackupCompare(
          definition.key(),
          definition.sourceFile(),
          ConfigurationCatalogFileStore.backupId(from),
          ConfigurationCatalogFileStore.backupId(to),
          fromTakenAt != null ? fromTakenAt.toString() : null,
          toTakenAt != null ? toTakenAt.toString() : null,
          rows);
    } catch (WebApplicationException e) {
      throw e;
    } catch (IOException e) {
      log.error(
          "Failed to compare configuration backups for key {}: {}",
          definition.key(),
          e.getMessage());
      throw new WebApplicationException(
          "Failed to compare configuration backups: " + e.getMessage(),
          e,
          Response.Status.INTERNAL_SERVER_ERROR);
    }
  }

  @Override
  public ConfigurationCatalogBackupExport exportBackup(String key, String backupId) {
    // Admin-only (#9796): a snapshot export reveals past non-secret sibling values, so it
    // carries the same fail-closed Admin gate as history/rollbackDiff, before any lookup.
    requireWriteAccess();
    ReadOnlyConfigDomains.Discovery discovery = discovery();
    ConfigurationCatalog.Definition definition =
        ConfigurationCatalog.findByKey(combinedDefinitions(discovery), key);
    if (definition == null) {
      return null;
    }
    // Read-only domains have no managed backup snapshots to export — mirror the rollback
    // preview's 405 (targetPathFor would reject them identically).
    if (definition.readOnly()) {
      throw readOnlyRejection(definition);
    }
    String resolvedId = requireBackupId(backupId, "backupId");
    Path target = targetPathFor(definition);
    // Take the same per-file lock as writes so retention pruning cannot drop the snapshot
    // mid-export (#9796).
    return withFileWriteLocks(
        List.of(target), () -> exportBackupLocked(definition, discovery, resolvedId));
  }

  /** Locked body of {@link #exportBackup(String, String)}; never writes a backing file. */
  private ConfigurationCatalogBackupExport exportBackupLocked(
      ConfigurationCatalog.Definition definition,
      ReadOnlyConfigDomains.Discovery discovery,
      String backupId) {
    Path target = targetPathFor(definition);
    try {
      Path backup = resolveBackup(target, definition.key(), backupId);
      byte[] backupBytes = ConfigurationCatalogFileStore.readAll(backup);
      List<ConfigurationCatalogEntry> entries = new ArrayList<>();
      for (ConfigurationCatalog.Definition candidate : combinedDefinitions(discovery)) {
        if (candidate.readOnly() || !candidate.sourceFile().equals(definition.sourceFile())) {
          continue;
        }
        // toEntry masks secrets at the only place raw snapshot values are touched, and derives
        // secretConfigured/modifiedFromDefault from the snapshot value rather than the live file.
        ConfigurationCatalogEntry entry =
            ConfigurationCatalog.toEntry(candidate, extractValue(candidate, backupBytes));
        // The optimistic-concurrency token is defined over the live value (#9794); a snapshot
        // entry must never present its token as if it guarded the current file.
        entry.setConcurrencyToken(null);
        entries.add(entry);
      }
      Instant takenAt = ConfigurationCatalogFileStore.backupTimestamp(backup);
      return new ConfigurationCatalogBackupExport(
          ConfigurationCatalogExport.SCHEMA_VERSION,
          Instant.now(clock).toString(),
          definition.key(),
          definition.sourceFile(),
          ConfigurationCatalogFileStore.backupId(backup),
          takenAt != null ? takenAt.toString() : null,
          entries);
    } catch (WebApplicationException e) {
      throw e;
    } catch (IOException e) {
      log.error(
          "Failed to export configuration backup for key {}: {}",
          definition.key(),
          e.getMessage());
      throw new WebApplicationException(
          "Failed to export configuration backup: " + e.getMessage(),
          e,
          Response.Status.INTERNAL_SERVER_ERROR);
    }
  }

  /**
   * One-click reset to the shipped catalog default (#9481). Mirrors {@link #updateValue} (Admin
   * check first, read-only 405, backup-then-atomic-write, live refresh, pending-restart,
   * masked audit) with the catalog {@code defaultValue} as the write — except that the secret
   * "blank keeps stored" guardrail does not apply (a reset is an explicit instruction to
   * restore the default, which for a secret key clears it to its shipped default), and a
   * {@code null} default removes the key from the backing file instead of writing the literal
   * {@code "null"} (see {@link #persistValue}). Cross-key pair guards run against the reset
   * value before any file is touched, exactly as on a typed write.
   */
  @Override
  public ConfigurationCatalogEntry resetToDefault(String key) {
    return resetToDefault(key, null);
  }

  @Override
  public ConfigurationCatalogEntry resetToDefault(String key, String expectedCurrentValue) {
    requireWriteAccess();
    ReadOnlyConfigDomains.Discovery discovery = discovery();
    ConfigurationCatalog.Definition definition =
        ConfigurationCatalog.findByKey(combinedDefinitions(discovery), key);
    if (definition == null) {
      return null;
    }
    // Read-only domains (#9122): reject with 405 before the backing file is touched (#9481).
    if (definition.readOnly()) {
      throw readOnlyRejection(definition);
    }
    Path target = targetPathFor(definition);
    return withFileWriteLocks(
        List.of(target),
        () -> resetToDefaultLocked(key, definition, discovery, expectedCurrentValue));
  }

  private ConfigurationCatalogEntry resetToDefaultLocked(
      String key,
      ConfigurationCatalog.Definition definition,
      ReadOnlyConfigDomains.Discovery discovery,
      String expectedCurrentValue) {
    boolean secret = ConfigurationCatalog.isSecret(definition);
    Map<String, String> xmlValues = configXmlLookup.get();
    String oldRaw = rawValueLocked(definition, xmlValues, discovery.rawValues());
    // Optimistic concurrency (#9905): stale expectation -> 409 before any backup, write, or
    // audit; null keeps the legacy unconditional reset.
    requireFreshExpectation(definition, oldRaw, expectedCurrentValue, "before resetting");
    // The shipped default is a catalog constant, not user input, so it is persisted verbatim
    // (null = remove the key); the cross-key guards still run so a reset can never produce a
    // rejected pair (e.g. allowedOrigins=* while allowCredentials=true).
    String resetValue = definition.defaultValue();
    ConfigurationCatalog.validateCacheStoragePair(key, resetValue, xmlValues);
    ConfigurationCatalog.validateCorsCredentialsPair(key, resetValue, currentCorsValues());

    Path target = targetPathFor(definition);
    Path backup;
    try {
      backup = persistValue(definition, target, resetValue);
    } catch (WebApplicationException e) {
      throw e;
    } catch (IOException e) {
      log.error("Failed to reset configuration key {}: {}", key, e.getMessage());
      throw new WebApplicationException(
          "Failed to reset configuration: " + e.getMessage(),
          e,
          Response.Status.INTERNAL_SERVER_ERROR);
    }
    applyLiveValue(key, resetValue);
    if (definition.restartRequired()) {
      markPendingRestart(key);
    }
    audit(
        new ConfigurationChangeAudit(
            actor(),
            key,
            definition.sourceFile(),
            ACTION_RESET,
            maskedForAudit(oldRaw, secret),
            maskedForAudit(resetValue, secret),
            Instant.now(clock).toString(),
            definition.restartRequired(),
            backup != null ? backup.getFileName().toString() : null));
    return entryForLiveValue(definition, resetValue);
  }

  /**
   * Explicit secret clear (#9797): the only path that removes a stored secret. Blank/masked typed
   * writes keep the stored secret by design (see {@link #updateValueLocked}); clearing is a
   * deliberate, Admin-only, separately-confirmed action. Restricted to secret entries whose
   * validation rules accept an empty (unset) value — a non-secret key or a non-nullable secret is
   * an {@link IllegalArgumentException} (400) with nothing written, and a read-only key is 405.
   * The prior file is backed up first (undo via rollback), the key is removed from the backing
   * file (never written as a blank literal secret), the live value is refreshed, restart-required
   * keys are marked pending-restart, and the removal is audit-logged as {@code CLEAR_SECRET} with
   * secret-masked old/new values ({@code ********} → {@code <unset>}). Clearing an unconfigured
   * secret is an idempotent no-op: no write, no backup, no audit row.
   */
  @Override
  public ConfigurationCatalogEntry clearSecret(String key) {
    return clearSecret(key, null);
  }

  @Override
  public ConfigurationCatalogEntry clearSecret(String key, String expectedCurrentValue) {
    requireWriteAccess();
    ReadOnlyConfigDomains.Discovery discovery = discovery();
    ConfigurationCatalog.Definition definition =
        ConfigurationCatalog.findByKey(combinedDefinitions(discovery), key);
    if (definition == null) {
      return null;
    }
    // Read-only domains (#9122): reject with 405 before the backing file is touched (#9797).
    if (definition.readOnly()) {
      throw readOnlyRejection(definition);
    }
    Path target = targetPathFor(definition);
    return withFileWriteLocks(
        List.of(target),
        () -> clearSecretLocked(key, definition, discovery, expectedCurrentValue));
  }

  private ConfigurationCatalogEntry clearSecretLocked(
      String key,
      ConfigurationCatalog.Definition definition,
      ReadOnlyConfigDomains.Discovery discovery,
      String expectedCurrentValue) {
    boolean secret = ConfigurationCatalog.isSecret(definition);
    if (!secret) {
      throw new IllegalArgumentException(
          "Configuration key '" + key + "' is not a secret entry and cannot be cleared as one");
    }
    // Nullable check (#9797): only secrets whose server validation accepts an empty (unset)
    // value may be cleared — removing a required credential would strand the consuming
    // feature with no way to know it is broken. Mirrors the allowEmpty wire metadata (#9397).
    if (!Boolean.TRUE.equals(ConfigurationCatalog.constraintsFor(definition).allowEmpty())) {
      throw new IllegalArgumentException(
          "Configuration key '"
              + key
              + "' is a required secret (empty values are not allowed) and cannot be cleared;"
              + " rotate it to a new value instead");
    }
    Map<String, String> xmlValues = configXmlLookup.get();
    String oldRaw = rawValueLocked(definition, xmlValues, discovery.rawValues());
    // Optimistic concurrency (#9905): check before the idempotent no-op too — a caller holding a
    // token from a previously configured secret must see 409 when the secret was already
    // cleared, not a misleading success. Stale -> 409 before any backup, write, or audit.
    requireFreshExpectation(definition, oldRaw, expectedCurrentValue, "before clearing");
    if (StringUtils.isBlank(oldRaw)) {
      // Nothing configured: idempotent no-op (no write, backup, or audit row to explain).
      return entryForLiveValue(definition, oldRaw);
    }
    // Cross-key pair guards run against the cleared (unset) value exactly as on a typed write.
    ConfigurationCatalog.validateCacheStoragePair(key, null, xmlValues);
    ConfigurationCatalog.validateCorsCredentialsPair(key, null, currentCorsValues());

    Path target = targetPathFor(definition);
    Path backup;
    try {
      backup = persistValue(definition, target, null);
    } catch (WebApplicationException e) {
      throw e;
    } catch (IOException e) {
      log.error("Failed to clear configuration secret {}: {}", key, e.getMessage());
      throw new WebApplicationException(
          "Failed to clear configuration secret: " + e.getMessage(),
          e,
          Response.Status.INTERNAL_SERVER_ERROR);
    }
    applyLiveValue(key, null);
    if (definition.restartRequired()) {
      markPendingRestart(key);
    }
    audit(
        new ConfigurationChangeAudit(
            actor(),
            key,
            definition.sourceFile(),
            ACTION_CLEAR_SECRET,
            maskedForAudit(oldRaw, true),
            maskedForAudit(null, true),
            Instant.now(clock).toString(),
            definition.restartRequired(),
            backup != null ? backup.getFileName().toString() : null));
    return entryForLiveValue(definition, null);
  }

  /**
   * Bulk reset-to-default (#9655): Admin-only, fail-closed before the payload is inspected. A
   * dry-run previews exact current-to-default diffs without touching any file; an apply rejects
   * the whole batch when any row is unknown, read-only, or cross-key invalid (nothing written),
   * otherwise backs up each touched source file, writes all defaults atomically (restoring prior
   * bytes on failure), refreshes live values, marks restart-required keys pending-restart, and
   * audit-logs one {@code RESET} record per key with masked old/new values. A null shipped
   * default removes the key from its source file. Cross-key rules (cache byte-limit pair and CORS
   * credentials/origins pair) are evaluated over the combined post-reset state so a batch can
   * never produce a rejected pair.
   */
  @Override
  public ConfigurationCatalogBulkResetResult resetEntries(
      ConfigurationCatalogBulkResetRequest request) {
    // Serialize planning + apply per touched source file (#9702), exactly like importEntries.
    requireWriteAccess();
    List<Path> targets =
        writableTargetsForKeys(request == null ? List.of() : request.getKeys());
    return withFileWriteLocks(targets, () -> resetEntriesLocked(request));
  }

  private ConfigurationCatalogBulkResetResult resetEntriesLocked(
      ConfigurationCatalogBulkResetRequest request) {
    requireWriteAccess();
    if (request == null) {
      throw new IllegalArgumentException("Bulk reset request is required");
    }
    List<String> rawKeys = request.getKeys();
    if (rawKeys == null || rawKeys.isEmpty()) {
      throw new IllegalArgumentException("At least one configuration key is required");
    }
    ReadOnlyConfigDomains.Discovery discovery = discovery();
    List<ConfigurationCatalog.Definition> allDefinitions = combinedDefinitions(discovery);
    Map<String, String> xmlValues = configXmlLookup.get();
    boolean dryRun = request.isDryRunEnabled();
    Set<String> seenKeys = new HashSet<>();
    List<ResetPlan> plans = new ArrayList<>(rawKeys.size());
    for (String rawKey : rawKeys) {
      String key = rawKey == null ? null : rawKey.trim();
      if (StringUtils.isEmpty(key)) {
        throw new IllegalArgumentException("Bulk reset key must not be blank");
      }
      if (!seenKeys.add(key)) {
        throw new IllegalArgumentException("Duplicate configuration key in bulk reset: '" + key + "'");
      }
      plans.add(planResetRow(key, allDefinitions, discovery, xmlValues));
    }
    plans = applyBulkCacheStoragePairRule(plans, xmlValues);
    plans = applyBulkCorsCredentialsPairRule(plans);

    List<ConfigurationCatalogBulkResetRow> rows =
        plans.stream().map(ResetPlan::row).toList();
    int changed = 0;
    int unchanged = 0;
    int invalid = 0;
    List<String> restartRequiredKeys = new ArrayList<>();
    List<String> blockingKeys = new ArrayList<>();
    List<ResetPlan> applicable = new ArrayList<>();
    for (ResetPlan plan : plans) {
      String status = plan.row().getStatus();
      if (ConfigurationCatalogBulkResetRow.STATUS_CHANGED.equals(status)) {
        changed++;
        applicable.add(plan);
        if (Boolean.TRUE.equals(plan.row().getRestartRequired())) {
          restartRequiredKeys.add(plan.row().getKey());
        }
      } else if (ConfigurationCatalogBulkResetRow.STATUS_UNCHANGED.equals(status)) {
        unchanged++;
      } else {
        invalid++;
        blockingKeys.add(plan.row().getKey());
      }
    }

    ConfigurationCatalogBulkResetResult result = new ConfigurationCatalogBulkResetResult();
    result.setDryRun(dryRun);
    result.setApplied(!dryRun);
    result.setRequestedCount(plans.size());
    result.setChangedCount(changed);
    result.setUnchangedCount(unchanged);
    result.setInvalidCount(invalid);
    result.setRows(rows);
    result.setRestartRequiredKeys(restartRequiredKeys);
    if (dryRun) {
      result.setAppliedCount(0);
      result.setBackupFileNames(List.of());
      return result;
    }
    if (!blockingKeys.isEmpty()) {
      throw new IllegalArgumentException(
          "Bulk reset rejected: invalid, read-only, or unknown keys for "
              + String.join(", ", blockingKeys));
    }
    // Optimistic concurrency (#9905): verify every known key's previewed token against its live
    // value read under the lock BEFORE any backup, write, or audit; a stale preview is 409 with
    // nothing written. Omitting expectedTokens keeps the legacy unconditional apply.
    verifyBulkResetExpectations(plans, request.getExpectedTokens());
    result.setAppliedCount(applicable.size());
    result.setBackupFileNames(applyBulkReset(applicable));
    return result;
  }

  /**
   * Optimistic-concurrency gate for a bulk-reset apply (#9905): every known key in the batch is
   * a verification target. Stale expectations reject the whole batch with HTTP 409 before any
   * backup, file write, or audit record.
   */
  private static void verifyBulkResetExpectations(
      List<ResetPlan> plans, Map<String, String> expectedTokens) {
    requireFreshExpectations(
        plans.stream()
            .filter(plan -> plan.definition() != null)
            .map(plan -> new ExpectationTarget(plan.definition(), plan.oldRaw()))
            .toList(),
        expectedTokens,
        "re-preview before applying");
  }

  /** Build one bulk-reset row (validation-free defaults; cross-key rules run over all plans). */
  private ResetPlan planResetRow(
      String key,
      List<ConfigurationCatalog.Definition> allDefinitions,
      ReadOnlyConfigDomains.Discovery discovery,
      Map<String, String> xmlValues) {
    ConfigurationCatalog.Definition definition =
        ConfigurationCatalog.findByKey(allDefinitions, key);
    ConfigurationCatalogBulkResetRow row = new ConfigurationCatalogBulkResetRow();
    row.setKey(key);
    if (definition == null) {
      row.setStatus(ConfigurationCatalogBulkResetRow.STATUS_UNKNOWN_KEY);
      row.setRestartRequired(false);
      row.setValidationError("Unknown configuration key '" + key + "'");
      return new ResetPlan(null, row, null, null);
    }
    boolean secret = ConfigurationCatalog.isSecret(definition);
    // Read under the per-file write lock (#9836/#9905): a log4j2 level is re-read from disk so
    // the preview token and the apply comparison use the live value, not a stale discovery
    // snapshot.
    String oldRaw = rawValueLocked(definition, xmlValues, discovery.rawValues());
    String resetValue = definition.defaultValue();
    row.setSourceFile(definition.sourceFile());
    row.setRestartRequired(definition.restartRequired());
    row.setCurrentValue(ConfigurationCatalog.maskValue(oldRaw, secret));
    row.setDefaultValue(ConfigurationCatalog.maskValue(resetValue, secret));
    // Opaque optimistic-concurrency token for the preview (#9905): echo it as expectedTokens on
    // apply to get 409-on-stale instead of silently overwriting a concurrent change.
    row.setConcurrencyToken(ConfigurationCatalog.concurrencyToken(definition, oldRaw));
    if (definition.readOnly()) {
      row.setStatus(ConfigurationCatalogBulkResetRow.STATUS_READ_ONLY);
      row.setValidationError(
          "Configuration key '"
              + key
              + "' is read-only ("
              + definition.sourceFile()
              + ") and cannot be reset");
      return new ResetPlan(definition, row, null, oldRaw);
    }
    // Match the catalog's modifiedFromDefault semantics: an absent property uses the shipped
    // default, so it is already at the default (no redundant write or audit record).
    String effectiveCurrent = oldRaw != null ? oldRaw : resetValue;
    if (Objects.equals(effectiveCurrent, resetValue)) {
      row.setStatus(ConfigurationCatalogBulkResetRow.STATUS_UNCHANGED);
      return new ResetPlan(definition, row, null, oldRaw);
    }
    row.setStatus(ConfigurationCatalogBulkResetRow.STATUS_CHANGED);
    return new ResetPlan(definition, row, resetValue, oldRaw);
  }

  /**
   * Cross-key cache byte-limit guard for bulk resets (#9655): evaluate the combined post-reset
   * maxMemory/maxDiskSpace values and mark changed cache rows INVALID when both would be 0.
   */
  private static List<ResetPlan> applyBulkCacheStoragePairRule(
      List<ResetPlan> plans, Map<String, String> xmlValues) {
    Map<String, String> effective = new HashMap<>();
    if (xmlValues != null) {
      effective.putAll(xmlValues);
    }
    for (String cacheKey :
        List.of(
            ConfigurationCatalog.CACHE_MAX_MEMORY_KEY,
            ConfigurationCatalog.CACHE_MAX_DISK_KEY)) {
      if (!effective.containsKey(cacheKey)) {
        ConfigurationCatalog.Definition cacheDef = ConfigurationCatalog.findByKey(cacheKey);
        if (cacheDef != null && cacheDef.defaultValue() != null) {
          effective.put(cacheKey, cacheDef.defaultValue());
        }
      }
    }
    boolean changesCacheLimit = false;
    for (ResetPlan plan : plans) {
      if (plan.definition() != null
          && ConfigurationCatalog.isCacheStorageLimitKey(plan.definition().key())
          && ConfigurationCatalogBulkResetRow.STATUS_CHANGED.equals(plan.row().getStatus())) {
        String key = plan.definition().key();
        if (plan.resetValue() == null) {
          effective.remove(key);
        } else {
          effective.put(key, plan.resetValue());
        }
        changesCacheLimit = true;
      }
    }
    if (!changesCacheLimit
        || !ConfigurationCatalog.isZeroCacheLimit(
            effective.get(ConfigurationCatalog.CACHE_MAX_MEMORY_KEY))
        || !ConfigurationCatalog.isZeroCacheLimit(
            effective.get(ConfigurationCatalog.CACHE_MAX_DISK_KEY))) {
      return plans;
    }
    List<ResetPlan> adjusted = new ArrayList<>(plans.size());
    for (ResetPlan plan : plans) {
      if (plan.definition() != null
          && ConfigurationCatalog.isCacheStorageLimitKey(plan.definition().key())
          && ConfigurationCatalogBulkResetRow.STATUS_CHANGED.equals(plan.row().getStatus())) {
        plan.row().setStatus(ConfigurationCatalogBulkResetRow.STATUS_INVALID);
        plan.row()
            .setValidationError(
                "Invalid value for '"
                    + plan.definition().key()
                    + "': maxMemory and maxDiskSpace cannot both be 0");
        adjusted.add(new ResetPlan(plan.definition(), plan.row(), null, plan.oldRaw()));
      } else {
        adjusted.add(plan);
      }
    }
    return adjusted;
  }

  /**
   * Cross-key CORS credentials guard for bulk resets (#9655): evaluate the combined post-reset
   * allowCredentials/allowedOrigins values and mark changed CORS rows INVALID when the batch
   * would produce credentials-enabled plus a wildcard origin.
   */
  private List<ResetPlan> applyBulkCorsCredentialsPairRule(List<ResetPlan> plans) {
    Map<String, String> effective = currentCorsValues();
    boolean changesCorsPair = false;
    for (ResetPlan plan : plans) {
      if (plan.definition() != null
          && ConfigurationCatalog.isCorsCredentialsKey(plan.definition().key())
          && ConfigurationCatalogBulkResetRow.STATUS_CHANGED.equals(plan.row().getStatus())) {
        String key = plan.definition().key();
        if (plan.resetValue() == null) {
          effective.remove(key);
        } else {
          effective.put(key, plan.resetValue());
        }
        changesCorsPair = true;
      }
    }
    if (!changesCorsPair
        || !ConfigurationCatalog.isEnabledBoolean(
            effective.get(ConfigurationCatalog.ALLOW_CREDENTIALS_KEY))
        || !ConfigurationCatalog.isWildcardAllowedOrigins(
            effective.get(ConfigurationCatalog.ALLOWED_ORIGINS_KEY))) {
      return plans;
    }
    List<ResetPlan> adjusted = new ArrayList<>(plans.size());
    for (ResetPlan plan : plans) {
      if (plan.definition() != null
          && ConfigurationCatalog.isCorsCredentialsKey(plan.definition().key())
          && ConfigurationCatalogBulkResetRow.STATUS_CHANGED.equals(plan.row().getStatus())) {
        String key = plan.definition().key();
        plan.row().setStatus(ConfigurationCatalogBulkResetRow.STATUS_INVALID);
        plan.row()
            .setValidationError(
                "Invalid value for '"
                    + key
                    + "': "
                    + ConfigurationCatalog.corsCredentialsPairMessage(key));
        adjusted.add(new ResetPlan(plan.definition(), plan.row(), null, plan.oldRaw()));
      } else {
        adjusted.add(plan);
      }
    }
    return adjusted;
  }

  /**
   * Apply every CHANGED bulk-reset plan atomically: stage all touched source files, back each up
   * once, atomic-write each (restoring already-written files on failure), refresh live values,
   * mark pending restarts, and audit one RESET record per applied key.
   */
  private List<String> applyBulkReset(List<ResetPlan> applicable) {
    if (applicable.isEmpty()) {
      return List.of();
    }
    try {
      Map<String, List<ResetPlan>> bySource = new LinkedHashMap<>();
      for (ResetPlan plan : applicable) {
        bySource
            .computeIfAbsent(plan.definition().sourceFile(), k -> new ArrayList<>())
            .add(plan);
      }
      List<PendingWrite> staged = new ArrayList<>();
      for (Map.Entry<String, List<ResetPlan>> group : bySource.entrySet()) {
        List<ResetPlan> filePlans = group.getValue();
        Path target = targetPathFor(filePlans.get(0).definition());
        byte[] priorBytes = Files.isRegularFile(target) ? Files.readAllBytes(target) : null;
        byte[] newBytes = buildResetFileBytes(target, filePlans);
        staged.add(new PendingWrite(group.getKey(), target, null, priorBytes, newBytes));
      }
      List<PendingWrite> writes = new ArrayList<>();
      for (PendingWrite pending : staged) {
        Path backup = ConfigurationCatalogFileStore.backup(pending.target(), clock);
        writes.add(
            new PendingWrite(
                pending.sourceFile(),
                pending.target(),
                backup,
                pending.priorBytes(),
                pending.newBytes()));
      }
      List<PendingWrite> written = new ArrayList<>();
      try {
        for (PendingWrite write : writes) {
          ConfigurationCatalogFileStore.atomicWrite(
              write.target(), write.newBytes(), write.backup());
          written.add(write);
        }
      } catch (IOException | RuntimeException e) {
        restoreWritten(written);
        throw e;
      }
      Map<String, String> backupNameBySource = new HashMap<>();
      List<String> backupFileNames = new ArrayList<>();
      for (PendingWrite write : writes) {
        if (write.backup() != null) {
          String name = write.backup().getFileName().toString();
          backupFileNames.add(name);
          backupNameBySource.put(write.sourceFile(), name);
        }
      }
      // Live values first, audit records second (#9839 review, same batch rule as import):
      // bulk-resetting several retention keys must not prune under an intermediate policy.
      for (ResetPlan plan : applicable) {
        applyLiveValue(plan.row().getKey(), plan.resetValue());
        if (plan.definition().restartRequired()) {
          markPendingRestart(plan.row().getKey());
        }
      }
      for (ResetPlan plan : applicable) {
        String changedKey = plan.row().getKey();
        boolean secret = ConfigurationCatalog.isSecret(plan.definition());
        audit(
            new ConfigurationChangeAudit(
                actor(),
                changedKey,
                plan.definition().sourceFile(),
                ACTION_RESET,
                maskedForAudit(plan.oldRaw(), secret),
                maskedForAudit(plan.resetValue(), secret),
                Instant.now(clock).toString(),
                plan.definition().restartRequired(),
                backupNameBySource.get(plan.definition().sourceFile())));
      }
      return backupFileNames;
    } catch (IOException e) {
      log.error("Failed to apply configuration bulk reset: {}", e.getMessage());
      throw new WebApplicationException(
          "Failed to apply configuration bulk reset: " + e.getMessage(),
          e,
          Response.Status.INTERNAL_SERVER_ERROR);
    }
  }

  /** Build the new bytes for one source file from all of its CHANGED bulk-reset plans. */
  private byte[] buildResetFileBytes(Path target, List<ResetPlan> plans) throws IOException {
    if (isWritableLog4j2Level(plans.get(0).definition())) {
      if (!Files.isRegularFile(target)) {
        throw new IOException("log4j2.xml not found at " + target.getFileName());
      }
      Document doc = parseXml(target);
      for (ResetPlan plan : plans) {
        applyLog4j2Level(doc, plan.definition(), plan.resetValue());
      }
      return documentToBytes(doc);
    }
    if (ConfigurationCatalog.SOURCE_CONFIG_XML.equals(plans.get(0).definition().sourceFile())) {
      if (!Files.isRegularFile(target)) {
        throw new IOException("config.xml not found at " + target.getFileName());
      }
      Document doc = parseXml(target);
      for (ResetPlan plan : plans) {
        applyToXml(doc, plan.definition(), plan.resetValue());
      }
      return documentToBytes(doc);
    }
    PSProperties properties =
        Files.isRegularFile(target) ? new PSProperties(target.toString()) : new PSProperties();
    for (ResetPlan plan : plans) {
      if (plan.resetValue() == null) {
        properties.remove(ConfigurationCatalog.rawPropertyKey(plan.definition()));
      } else {
        properties.setProperty(
            ConfigurationCatalog.rawPropertyKey(plan.definition()), plan.resetValue());
      }
    }
    return ConfigurationCatalogFileStore.toBytes(properties);
  }

  /**
   * Persist one validated value; returns the prior-file backup (nullable). A {@code null} value
   * (reset of a key with no shipped default, #9481) removes the key: {@code PSProperties.store}
   * skips lines whose property is absent, and the XML binding writes a blank (read back as
   * unset) — the literal {@code "null"} is never persisted either way.
   */
  private Path persistValue(ConfigurationCatalog.Definition definition, Path target, String value)
      throws IOException {
    Path backup = ConfigurationCatalogFileStore.backup(target, clock);
    if (isWritableLog4j2Level(definition)) {
      if (!Files.isRegularFile(target)) {
        throw new IOException("log4j2.xml not found at " + target.getFileName());
      }
      Document doc = parseXml(target);
      applyLog4j2Level(doc, definition, value);
      ConfigurationCatalogFileStore.atomicWrite(target, documentToBytes(doc), backup);
    } else if (ConfigurationCatalog.SOURCE_CONFIG_XML.equals(definition.sourceFile())) {
      if (!Files.isRegularFile(target)) {
        throw new IOException("config.xml not found at " + target.getFileName());
      }
      Document doc = parseXml(target);
      applyToXml(doc, definition, value);
      ConfigurationCatalogFileStore.atomicWrite(target, documentToBytes(doc), backup);
    } else {
      PSProperties properties =
          Files.isRegularFile(target) ? new PSProperties(target.toString()) : new PSProperties();
      if (value == null) {
        properties.remove(ConfigurationCatalog.rawPropertyKey(definition));
      } else {
        properties.setProperty(ConfigurationCatalog.rawPropertyKey(definition), value);
      }
      ConfigurationCatalogFileStore.atomicWrite(
          target, ConfigurationCatalogFileStore.toBytes(properties), backup);
    }
    return backup;
  }

  /** Read one key's raw value out of restored file bytes (rollback target state). */
  private String extractValue(ConfigurationCatalog.Definition definition, byte[] bytes)
      throws IOException {
    if (isWritableLog4j2Level(definition)) {
      return extractLog4j2Level(parseXmlBytes(bytes), definition);
    }
    if (ConfigurationCatalog.SOURCE_CONFIG_XML.equals(definition.sourceFile())) {
      Document doc = parseXmlBytes(bytes);
      return extractFromXml(doc, definition);
    }
    PSProperties properties = new PSProperties();
    properties.load(new ByteArrayInputStream(bytes));
    return properties.getProperty(ConfigurationCatalog.rawPropertyKey(definition));
  }

  private String extractFromXml(Document doc, ConfigurationCatalog.Definition definition) {
    return ConfigurationCatalogXmlBinding.extract(doc, definition.key());
  }

  private void applyToXml(Document doc, ConfigurationCatalog.Definition definition, String value) {
    if (!ConfigurationCatalogXmlBinding.apply(doc, definition.key(), value)) {
      throw new WebApplicationException(
          "Configuration key '" + definition.key() + "' is not writable in config.xml",
          Response.Status.INTERNAL_SERVER_ERROR);
    }
  }

  /**
   * True for a promoted CMS {@code log4j2.xml} logger-level definition (#9836): writable, sourced
   * from {@code log4j2.xml}, and keyed {@code log4j2.logger.<name>.level}. Appender paths (same
   * source file, still read-only) and all DTS/Tomcat log4j2 entries never match.
   */
  private static boolean isWritableLog4j2Level(ConfigurationCatalog.Definition definition) {
    return definition != null
        && !definition.readOnly()
        && ReadOnlyConfigDomains.SOURCE_LOG4J2.equals(definition.sourceFile())
        && ConfigurationCatalog.isCmsLog4j2LoggerLevelKey(definition.key());
  }

  /** Logger element tags in the CMS {@code log4j2.xml}, in discovery order (mirrors the parser). */
  private static final String[] LOG4J2_LOGGER_TAGS = {"Logger", "AsyncLogger", "Root", "AsyncRoot"};

  /**
   * The {@code <Logger>}/{@code <AsyncLogger>} element named by a level key, or the unnamed
   * {@code <Root>}/{@code <AsyncRoot>} element for the {@code root} key — first match in
   * discovery tag order, exactly how the entry was discovered. Null when no such element exists.
   */
  private static Element findLog4j2LoggerElement(Document doc, String key) {
    String loggerName = ConfigurationCatalog.log4j2LoggerName(key);
    if (loggerName == null) {
      return null;
    }
    boolean rootKey = "root".equals(loggerName);
    for (String tag : LOG4J2_LOGGER_TAGS) {
      NodeList loggers = doc.getElementsByTagName(tag);
      for (int i = 0; i < loggers.getLength(); i++) {
        if (!(loggers.item(i) instanceof Element logger)) {
          continue;
        }
        String name = StringUtils.trimToNull(logger.getAttribute("name"));
        boolean rootTag = tag.equals("Root") || tag.equals("AsyncRoot");
        if (rootKey && name == null && rootTag) {
          return logger;
        }
        if (name != null && name.equals(loggerName)) {
          return logger;
        }
      }
    }
    return null;
  }

  /**
   * Rewrite one logger's {@code level} attribute in the parsed {@code log4j2.xml} (#9836). A
   * {@code null} value (reset-to-default) removes the attribute so the logger inherits again;
   * discovery still retains the writable definition for the (now level-less) logger element, so
   * the reset stays rollback-able and re-settable through the catalog. Only that attribute
   * changes — appenders, sibling loggers, comments, and every other node are carried through
   * the DOM untouched (the same secured round-trip {@code config.xml} writes use).
   */
  private static void applyLog4j2Level(
      Document doc, ConfigurationCatalog.Definition definition, String value) throws IOException {
    Element logger = findLog4j2LoggerElement(doc, definition.key());
    if (logger == null) {
      throw new IOException(
          "Logger '"
              + ConfigurationCatalog.log4j2LoggerName(definition.key())
              + "' not found in log4j2.xml");
    }
    if (value == null) {
      logger.removeAttribute("level");
    } else {
      logger.setAttribute("level", value);
    }
  }

  /** Raw level for a writable log4j2 key inside restored backup bytes (#9836), canonicalized. */
  private static String extractLog4j2Level(
      Document doc, ConfigurationCatalog.Definition definition) {
    Element logger = findLog4j2LoggerElement(doc, definition.key());
    if (logger == null) {
      return null;
    }
    String level = StringUtils.trimToNull(logger.getAttribute("level"));
    return level == null ? null : ConfigurationCatalog.normalizeLog4j2Level(level);
  }

  private static Document parseXml(Path path) throws IOException {
    try {
      DocumentBuilder builder =
          PSSecureXMLUtils.getSecuredDocumentBuilderFactory(PSXmlSecurityOptions.secure())
              .newDocumentBuilder();
      try (var in = Files.newInputStream(path)) {
        return builder.parse(in);
      }
    } catch (IOException e) {
      throw e;
    } catch (Exception e) {
      throw new IOException("Unable to parse config.xml: " + e.getMessage(), e);
    }
  }

  private static Document parseXmlBytes(byte[] bytes) throws IOException {
    try {
      DocumentBuilder builder =
          PSSecureXMLUtils.getSecuredDocumentBuilderFactory(PSXmlSecurityOptions.secure())
              .newDocumentBuilder();
      return builder.parse(new ByteArrayInputStream(bytes));
    } catch (Exception e) {
      throw new IOException("Unable to parse config.xml backup: " + e.getMessage(), e);
    }
  }

  private static byte[] documentToBytes(Document doc) throws IOException {
    try {
      // Secured factory pins the JDK implementation — a bare newInstance() can resolve the
      // legacy Saxon factory on this classpath, which lacks setFeature.
      Transformer transformer = PSSecureXMLUtils.getSecuredTransformerFactory().newTransformer();
      transformer.setOutputProperty(OutputKeys.ENCODING, "UTF-8");
      transformer.setOutputProperty(OutputKeys.INDENT, "yes");
      ByteArrayOutputStream out = new ByteArrayOutputStream();
      transformer.transform(new DOMSource(doc), new StreamResult(out));
      return out.toByteArray();
    } catch (Exception e) {
      throw new IOException("Unable to serialize config.xml: " + e.getMessage(), e);
    }
  }

  /**
   * Canonical lock identity for one source file (#9702): the real path when the file exists
   * (resolving symlinks so two spellings of one file share a lock), else the absolute normalized
   * path. Portable {@link Path} APIs only — never string-mangled separators.
   */
  private static String canonicalFileId(Path target) {
    try {
      Path canonical =
          Files.exists(target) ? target.toRealPath() : target.toAbsolutePath().normalize();
      return canonical.toString();
    } catch (IOException | RuntimeException e) {
      return target.toAbsolutePath().normalize().toString();
    }
  }

  /**
   * Run {@code action} holding the per-file write lock of every target (#9702). Locks are
   * deduplicated by canonical path and acquired in ascending canonical order, so a single-key
   * write and a multi-file import/reset touching the same files can never deadlock. The lock is
   * reentrant, so a nested same-file operation on the same thread (e.g. a delegated import)
   * simply proceeds.
   */
  private static <T> T withFileWriteLocks(java.util.Collection<Path> targets, Supplier<T> action) {
    Map<String, ReentrantLock> byCanonicalId = new TreeMap<>();
    if (targets != null) {
      for (Path target : targets) {
        if (target != null) {
          String id = canonicalFileId(target);
          byCanonicalId.computeIfAbsent(id, k -> FILE_WRITE_LOCKS.computeIfAbsent(id, v -> new ReentrantLock()));
        }
      }
    }
    List<ReentrantLock> acquired = new ArrayList<>(byCanonicalId.values());
    acquired.forEach(ReentrantLock::lock);
    try {
      return action.get();
    } finally {
      for (int i = acquired.size() - 1; i >= 0; i--) {
        acquired.get(i).unlock();
      }
    }
  }

  /**
   * Resolve the writable source-file targets for a set of keys (#9702 pre-lock resolution for
   * multi-key operations): unknown and read-only keys contribute no target (they never write a
   * file — the operation body reports them), and any resolution failure degrades to no lock so
   * the body surfaces the authoritative error afterwards.
   */
  private List<Path> writableTargetsForKeys(Iterable<String> keys) {
    if (keys == null) {
      return List.of();
    }
    List<ConfigurationCatalog.Definition> allDefinitions = combinedDefinitions(discovery());
    Map<String, Path> bySourceFile = new LinkedHashMap<>();
    for (String key : keys) {
      if (key == null) {
        continue;
      }
      ConfigurationCatalog.Definition definition =
          ConfigurationCatalog.findByKey(allDefinitions, key.trim());
      if (definition == null || definition.readOnly()) {
        continue;
      }
      bySourceFile.computeIfAbsent(
          definition.sourceFile(),
          sourceFile -> {
            try {
              return targetPathFor(definition);
            } catch (RuntimeException e) {
              return null;
            }
          });
    }
    return bySourceFile.values().stream().filter(java.util.Objects::nonNull).distinct().toList();
  }

  private Path targetPathFor(ConfigurationCatalog.Definition definition) {
    if (definition.readOnly()) {
      throw readOnlyRejection(definition);
    }
    Supplier<Path> supplier =
        isWritableLog4j2Level(definition)
            ? log4j2XmlPath
            : ConfigurationCatalog.isWritablePromotedPropertiesKey(definition)
                ? startupProcessManagerPropertiesPath
                : ConfigurationCatalog.SOURCE_CONFIG_XML.equals(definition.sourceFile())
                    ? configXmlPath
                    : serverPropertiesPath;
    Path target;
    try {
      target = supplier.get();
    } catch (RuntimeException e) {
      throw new WebApplicationException(
          "Unable to resolve the configuration file for '" + definition.key() + "'",
          e,
          Response.Status.INTERNAL_SERVER_ERROR);
    }
    if (target == null) {
      throw new WebApplicationException(
          "Unable to resolve the configuration file for '" + definition.key() + "'",
          Response.Status.INTERNAL_SERVER_ERROR);
    }
    return target;
  }

  private void applyLiveValue(String key, String value) {
    try {
      liveValueUpdater.accept(key, value);
    } catch (RuntimeException e) {
      // The file write already succeeded; a live-refresh failure must not fail the
      // edit (restart-required keys apply on restart anyway). Log and continue.
      log.warn("Configuration key {} written but live value refresh failed: {}", key, e.getMessage());
    }
  }

  private void audit(ConfigurationChangeAudit record) {
    try {
      auditSink.accept(record);
    } catch (RuntimeException e) {
      log.warn("Configuration audit sink failed for key {}: {}", record.key(), e.getMessage());
    }
  }

  private static String maskedForAudit(String rawValue, boolean secret) {
    if (rawValue == null || rawValue.isBlank()) {
      return "<unset>";
    }
    return ConfigurationCatalog.maskValue(rawValue, secret);
  }

  /**
   * Optimistic-concurrency check shared by the single-key action paths (#9905, mirroring the
   * #9794 typed-write contract): a supplied expectation that no longer matches {@code oldRaw}
   * rejects with HTTP 409 carrying only the masked current state; {@code null} skips the check
   * (legacy unconditional behavior).
   */
  private static void requireFreshExpectation(
      ConfigurationCatalog.Definition definition,
      String oldRaw,
      String expectedCurrentValue,
      String retryHint) {
    if (expectedCurrentValue == null
        || ConfigurationCatalog.concurrencyExpectationMatches(
            definition, oldRaw, expectedCurrentValue)) {
      return;
    }
    throw new WebApplicationException(
        "Configuration value for '"
            + definition.key()
            + "' changed since it was read (current: "
            + maskedForAudit(oldRaw, ConfigurationCatalog.isSecret(definition))
            + "). Reload the latest value "
            + retryHint
            + ".",
        Response.Status.CONFLICT);
  }

  /**
   * Optimistic-concurrency check for the multi-key apply paths (#9905, import and bulk reset):
   * every target whose key carries a non-null entry in {@code expectedTokens} is compared against
   * its live raw value read under the lock. Any mismatch rejects the whole apply with HTTP 409
   * listing the stale keys and their masked current states, before any backup, file write, or
   * audit record; a null/empty map skips the check (legacy unconditional apply).
   */
  private static void requireFreshExpectations(
      List<ExpectationTarget> targets, Map<String, String> expectedTokens, String retryHint) {
    if (expectedTokens == null || expectedTokens.isEmpty()) {
      return;
    }
    List<String> conflicts = new ArrayList<>();
    for (ExpectationTarget target : targets) {
      String key = target.definition().key();
      String expected = expectedTokens.get(key);
      if (expected == null) {
        continue;
      }
      if (!ConfigurationCatalog.concurrencyExpectationMatches(
          target.definition(), target.oldRaw(), expected)) {
        conflicts.add(
            key
                + " (current: "
                + maskedForAudit(target.oldRaw(), ConfigurationCatalog.isSecret(target.definition()))
                + ")");
      }
    }
    if (conflicts.isEmpty()) {
      return;
    }
    throw new WebApplicationException(
        "Configuration changed since the preview for: "
            + String.join(", ", conflicts)
            + ". Reload the latest values and "
            + retryHint
            + ".",
        Response.Status.CONFLICT);
  }

  private ConfigurationCatalogEntry enrich(ConfigurationCatalogEntry entry) {
    return enrich(entry, effectivePendingRestarts(), latestValueChangeByKey());
  }

  /**
   * Newest value-changing audit record per key (#9797), from one {@link
   * ConfigurationCatalogAuditStore#readAll()} snapshot in append order (later rows win). Only
   * actions that actually change a configured value count (UPDATE / IMPORT / ROLLBACK / RESET /
   * CLEAR_SECRET); the metadata-only pending-restart {@code CLEAR} never bumps last-modified. An
   * unreadable store (or an unresolvable audit path in embedded/test contexts) degrades to an
   * empty map — the catalog list must never fail because its change-history sidecar cannot be
   * read; the entries simply carry no last-modified metadata.
   */
  private Map<String, ConfigurationCatalogAuditEntry> latestValueChangeByKey() {
    Map<String, ConfigurationCatalogAuditEntry> latest = new HashMap<>();
    List<ConfigurationCatalogAuditEntry> stored;
    try {
      stored = auditStore.readAll();
    } catch (RuntimeException e) {
      log.warn(
          "Configuration audit history unreadable; entries will omit last-modified metadata: {}",
          e.getMessage());
      return latest;
    }
    if (stored == null) {
      return latest;
    }
    for (ConfigurationCatalogAuditEntry record : stored) {
      if (record == null
          || StringUtils.isBlank(record.getKey())
          || !isValueChangingAuditAction(record.getAction())) {
        continue;
      }
      latest.put(record.getKey(), record);
    }
    return latest;
  }

  private static boolean isValueChangingAuditAction(String action) {
    return ACTION_UPDATE.equals(action)
        || ACTION_IMPORT.equals(action)
        || ACTION_ROLLBACK.equals(action)
        || ACTION_RESET.equals(action)
        || ACTION_CLEAR_SECRET.equals(action);
  }

  /**
   * Stamp durable pending-restart metadata (#9189) onto one entry. Only restart-required keys
   * with a live record are pending; metadata is cleared (null) otherwise so stale actor/time
   * values can never ride along on a not-pending entry. No configuration values are involved —
   * secret entries carry the same actor/timestamp metadata and their masked value only.
   */
  private ConfigurationCatalogEntry enrich(
      ConfigurationCatalogEntry entry,
      Map<String, ConfigurationCatalogPendingRestartStore.PendingRestart> pending) {
    return enrich(entry, pending, null);
  }

  private ConfigurationCatalogEntry enrich(
      ConfigurationCatalogEntry entry,
      Map<String, ConfigurationCatalogPendingRestartStore.PendingRestart> pending,
      Map<String, ConfigurationCatalogAuditEntry> lastModifiedByKey) {
    if (entry == null) {
      return null;
    }
    ConfigurationCatalogPendingRestartStore.PendingRestart record =
        Boolean.TRUE.equals(entry.getRestartRequired()) && pending != null
            ? pending.get(entry.getKey())
            : null;
    if (record == null) {
      entry.setPendingRestart(false);
      entry.setChangedBy(null);
      entry.setChangedAt(null);
      entry.setRestartRequiredSince(null);
    } else {
      entry.setPendingRestart(true);
      entry.setChangedBy(StringUtils.isNotBlank(record.changedBy()) ? record.changedBy() : null);
      String changedAt =
          record.changedAt() != null ? record.changedAt().toString() : null;
      entry.setChangedAt(changedAt);
      entry.setRestartRequiredSince(changedAt);
    }
    // Last-modified metadata (#9797): stamped from the newest value-changing audit record
    // regardless of pending-restart state, so an Admin can see when a live-reload key was last
    // edited (or a secret last rotated) after restart-required state has cleared. Metadata
    // only (actor + instant) — never a configuration value. Absent when no record exists or no
    // snapshot was supplied (the pending-only overload above).
    ConfigurationCatalogAuditEntry lastChange =
        lastModifiedByKey != null ? lastModifiedByKey.get(entry.getKey()) : null;
    if (lastChange == null) {
      entry.setLastModifiedAt(null);
      entry.setLastModifiedBy(null);
    } else {
      entry.setLastModifiedAt(StringUtils.trimToNull(lastChange.getTimestamp()));
      entry.setLastModifiedBy(StringUtils.trimToNull(lastChange.getActor()));
    }
    return entry;
  }

  /**
   * Parse the current on-disk {@code server.properties} for live-vs-disk drift detection (#9838).
   * Returns a key-to-raw-value map built through the same {@link PSProperties} loader the write
   * path re-reads its files with (portable {@link Path} resolution via the injected seam), or
   * {@code null} when the file cannot be resolved, is absent, or fails to parse — drift
   * detection is then skipped for the request (entries omit the drift fields) instead of
   * reporting phantom drift. Never throws.
   */
  private Map<String, String> loadServerPropertiesOnDisk() {
    Path path;
    try {
      path = serverPropertiesPath.get();
    } catch (RuntimeException e) {
      log.debug("Unable to resolve server.properties for drift detection: {}", e.getMessage());
      return null;
    }
    if (path == null || !Files.isRegularFile(path)) {
      return null;
    }
    try {
      PSProperties onDisk = new PSProperties(path.toString());
      Map<String, String> values = new HashMap<>();
      for (String name : onDisk.stringPropertyNames()) {
        values.put(name, onDisk.getProperty(name));
      }
      return values;
    } catch (IOException | RuntimeException e) {
      log.debug("Unable to parse server.properties for drift detection: {}", e.getMessage());
      return null;
    }
  }

  /**
   * Stamp live-in-memory versus on-disk drift fields (#9838) on one entry. Applies only to
   * writable {@code server.properties} definitions when the on-disk snapshot was read: the raw
   * live and on-disk values are compared internally (the boolean cannot leak a secret) and the
   * on-disk value is transported only in its masked form ({@link
   * ConfigurationCatalog#maskValue(String, boolean)} — {@code ********} for configured secrets).
   * Non-{@code server.properties} surfaces (config.xml, discovered read-only domains) and
   * requests where the file could not be read leave both fields absent.
   */
  private static void stampDrift(
      ConfigurationCatalogEntry entry,
      ConfigurationCatalog.Definition definition,
      String rawLive,
      Map<String, String> onDiskValues) {
    if (entry == null || onDiskValues == null || definition == null || definition.readOnly()) {
      return;
    }
    if (!ConfigurationCatalog.SOURCE_SERVER_PROPERTIES.equals(definition.sourceFile())) {
      return;
    }
    String rawOnDisk = onDiskValues.get(definition.key());
    boolean secret = ConfigurationCatalog.isSecret(definition);
    entry.setInMemoryDrift(!Objects.equals(rawLive, rawOnDisk));
    entry.setOnDiskValue(ConfigurationCatalog.maskValue(rawOnDisk, secret));
  }

  /**
   * Build the enriched response entry for one definition from its raw live value, including the
   * live-vs-disk drift fields (#9838) so single-key reads and write responses carry the same
   * comparison as the list endpoint.
   */
  private ConfigurationCatalogEntry entryForLiveValue(
      ConfigurationCatalog.Definition definition, String rawLive) {
    ConfigurationCatalogEntry entry = enrich(ConfigurationCatalog.toEntry(definition, rawLive));
    stampDrift(entry, definition, rawLive, loadServerPropertiesOnDisk());
    return entry;
  }

  /**
   * Record one restart-required edit durably (#9189): merge into the current sidecar content
   * (reloaded under lock so disjoint edits from cluster peers sharing the directory are not
   * lost), stamp actor + clock instant + this node's boot/node identity, and rewrite the sidecar
   * atomically. Metadata only — never the edited value. A sidecar write failure must not fail the
   * already-applied configuration edit, so it degrades to the in-memory map and logs.
   */
  private void markPendingRestart(String key) {
    if (StringUtils.isBlank(key)) {
      return;
    }
    ConfigurationCatalogPendingRestartStore.PendingRestart record =
        new ConfigurationCatalogPendingRestartStore.PendingRestart(
            key,
            actor(),
            Instant.now(clock),
            safeSupplierValue(bootIdSupplier),
            safeSupplierValue(nodeIdSupplier));
    synchronized (pendingRestartLock) {
      Path sidecar = resolvePendingRestartPath();
      if (sidecar == null) {
        inMemoryPendingRestarts.put(key, record);
        return;
      }
      Map<String, ConfigurationCatalogPendingRestartStore.PendingRestart> current =
          new LinkedHashMap<>(ConfigurationCatalogPendingRestartStore.load(sidecar));
      // Prune stale-for-this-boot records first so a post-restart edit never resurrects them.
      current = pruneStaleForThisBoot(current);
      current.put(key, record);
      try {
        ConfigurationCatalogPendingRestartStore.save(sidecar, current);
        inMemoryPendingRestarts.clear();
        inMemoryPendingRestarts.putAll(current);
      } catch (IOException | RuntimeException e) {
        log.warn(
            "Failed to persist pending-restart state for key {} (keeping in-memory copy): {}",
            key,
            e.getMessage());
        inMemoryPendingRestarts.putAll(current);
      }
    }
  }

  /**
   * Current effective pending-restart records (#9189): sidecar content (or the in-memory fallback
   * when no path resolves), minus entries made before this node's current boot. Stale entries for
   * this node are auto-cleared and the cleared state is persisted best-effort — the restart that
   * applies the edited files is exactly the event that makes "pending restart" false. Entries
   * recorded on <em>other</em> nodes are kept: this node's boot says nothing about theirs.
   * Never throws.
   */
  private Map<String, ConfigurationCatalogPendingRestartStore.PendingRestart>
      effectivePendingRestarts() {
    synchronized (pendingRestartLock) {
      Path sidecar = resolvePendingRestartPath();
      Map<String, ConfigurationCatalogPendingRestartStore.PendingRestart> raw;
      if (sidecar == null) {
        raw = new LinkedHashMap<>(inMemoryPendingRestarts);
      } else {
        raw = new LinkedHashMap<>(ConfigurationCatalogPendingRestartStore.load(sidecar));
        if (raw.isEmpty()) {
          // An unreadable/missing sidecar in a path-resolvable context still honors edits made
          // earlier in this JVM (e.g. the sidecar directory became unwritable after the edit).
          raw.putAll(inMemoryPendingRestarts);
        }
      }
      Map<String, ConfigurationCatalogPendingRestartStore.PendingRestart> effective =
          pruneStaleForThisBoot(raw);
      if (effective.size() != raw.size()) {
        // Persist the auto-clear so it is durable across later reads/restarts (#9189).
        inMemoryPendingRestarts.clear();
        inMemoryPendingRestarts.putAll(effective);
        if (sidecar != null) {
          try {
            ConfigurationCatalogPendingRestartStore.save(sidecar, effective);
          } catch (IOException | RuntimeException e) {
            log.warn(
                "Failed to persist auto-cleared pending-restart state: {}", e.getMessage());
          }
        }
      }
      return effective;
    }
  }

  /** Drop records whose {@code changedAt} predates this node's boot on the same node (#9189). */
  private Map<String, ConfigurationCatalogPendingRestartStore.PendingRestart> pruneStaleForThisBoot(
      Map<String, ConfigurationCatalogPendingRestartStore.PendingRestart> raw) {
    Instant boot = safeBootTimestamp();
    if (boot == null || raw == null || raw.isEmpty()) {
      return raw == null ? Map.of() : new LinkedHashMap<>(raw);
    }
    String nodeId = safeSupplierValue(nodeIdSupplier);
    String bootId = safeSupplierValue(bootIdSupplier);
    Map<String, ConfigurationCatalogPendingRestartStore.PendingRestart> kept =
        new LinkedHashMap<>();
    for (ConfigurationCatalogPendingRestartStore.PendingRestart record : raw.values()) {
      if (record != null && isStaleForThisBoot(record, boot, bootId, nodeId)) {
        log.debug(
            "Auto-clearing stale pending-restart entry for key {} (changedAt {} predates this"
                + " node's boot {})",
            record.key(),
            record.changedAt(),
            boot);
        continue;
      }
      if (record != null) {
        kept.put(record.key(), record);
      }
    }
    return kept;
  }

  /**
   * A record is stale for this boot when this is a <em>newer boot</em> strictly after the edit
   * <em>and</em> the edit was made on this node. "Newer boot" is proven two ways: a different
   * {@code bootId} with a later boot timestamp (the production restart shape — a new JVM has a
   * new runtime name and a later start; requiring the bootId change keeps same-JVM edits from
   * being cleared by wall-clock skew or a fixed test clock that predates the JVM start). When
   * either bootId is blank/unknown, the boot timestamp alone decides. Unknown node ids
   * (hostname unavailable at record or read time) count as this node — both sides fell back to
   * the same sentinel. A different known node id is never cleared by this node's boot.
   */
  private boolean isStaleForThisBoot(
      ConfigurationCatalogPendingRestartStore.PendingRestart record,
      Instant boot,
      String bootId,
      String nodeId) {
    if (record.changedAt() == null || !boot.isAfter(record.changedAt())) {
      return false;
    }
    String recordBoot = StringUtils.trimToEmpty(record.bootId());
    String currentBoot = StringUtils.trimToEmpty(bootId);
    boolean sameBoot =
        !recordBoot.isEmpty()
            && !currentBoot.isEmpty()
            && (recordBoot.equals(currentBoot)
                || "unknown-boot".equals(recordBoot)
                || "unknown-boot".equals(currentBoot));
    if (sameBoot) {
      return false;
    }
    String recordNode = StringUtils.trimToEmpty(record.nodeId());
    String currentNode = StringUtils.trimToEmpty(nodeId);
    return recordNode.isEmpty()
        || currentNode.isEmpty()
        || recordNode.equals(currentNode)
        || UNKNOWN_NODE_ID.equals(recordNode)
        || UNKNOWN_NODE_ID.equals(currentNode);
  }

  /** Sidecar path: explicit seam wins; otherwise beside {@code server.properties}. Null = memory. */
  private Path resolvePendingRestartPath() {
    try {
      if (pendingRestartPath != null) {
        return pendingRestartPath.get();
      }
      Path props = serverPropertiesPath.get();
      if (props == null) {
        return null;
      }
      Path parent = props.toAbsolutePath().getParent();
      return parent != null
          ? parent.resolve(ConfigurationCatalogPendingRestartStore.FILE_NAME)
          : null;
    } catch (RuntimeException e) {
      log.debug(
          "Unable to resolve configuration pending-restart sidecar; using in-memory state: {}",
          e.getMessage());
      return null;
    }
  }

  private Instant safeBootTimestamp() {
    try {
      return bootTimestampSupplier.get();
    } catch (RuntimeException e) {
      log.debug("Unable to resolve configuration boot timestamp: {}", e.getMessage());
      return null;
    }
  }

  private static String safeSupplierValue(Supplier<String> supplier) {
    try {
      String value = supplier != null ? supplier.get() : null;
      return value != null ? value.trim() : "";
    } catch (RuntimeException e) {
      return "";
    }
  }

  private static Instant jvmBootTimestamp() {
    try {
      return Instant.ofEpochMilli(ManagementFactory.getRuntimeMXBean().getStartTime());
    } catch (RuntimeException | LinkageError e) {
      return Instant.EPOCH;
    }
  }

  private static String jvmBootId() {
    try {
      return ManagementFactory.getRuntimeMXBean().getName();
    } catch (RuntimeException | LinkageError e) {
      return "unknown-boot";
    }
  }

  private static final String UNKNOWN_NODE_ID = "unknown-node";

  private static String jvmNodeId() {
    try {
      String host = InetAddress.getLocalHost().getHostName();
      return StringUtils.isNotBlank(host) ? host.trim() : UNKNOWN_NODE_ID;
    } catch (Exception e) {
      return UNKNOWN_NODE_ID;
    }
  }

  private String actor() {
    try {
      String actor = actorSupplier.get();
      return StringUtils.isNotBlank(actor) ? actor : "unknown";
    } catch (RuntimeException e) {
      return "unknown";
    }
  }

  private String currentUserName() {
    if (userService == null) {
      return "unknown";
    }
    try {
      PSCurrentUser current = userService.getCurrentUser();
      return current != null && StringUtils.isNotBlank(current.getName())
          ? current.getName()
          : "unknown";
    } catch (Exception e) {
      return "unknown";
    }
  }

  /** Default audit sink (#9190): log the masked line, then persist the durable audit record. */
  private void recordAudit(ConfigurationChangeAudit record) {
    logAudit(record);
    auditStore.append(toAuditEntry(record));
  }

  private static ConfigurationCatalogAuditEntry toAuditEntry(ConfigurationChangeAudit record) {
    ConfigurationCatalogAuditEntry entry = new ConfigurationCatalogAuditEntry();
    entry.setAction(record.action());
    entry.setActor(record.actor());
    entry.setKey(record.key());
    entry.setSourceFile(record.sourceFile());
    entry.setOldValueMasked(record.oldValueMasked());
    entry.setNewValueMasked(record.newValueMasked());
    entry.setTimestamp(record.timestamp());
    entry.setRestartRequired(record.restartRequired());
    entry.setBackupFileName(record.backupFileName());
    return entry;
  }

  private static void logAudit(ConfigurationChangeAudit record) {
    log.info(
        "CONFIG_AUDIT action={} actor={} key={} source={} old={} new={} restartRequired={} backup={} at={}",
        record.action(),
        record.actor(),
        record.key(),
        record.sourceFile(),
        record.oldValueMasked(),
        record.newValueMasked(),
        record.restartRequired(),
        record.backupFileName(),
        record.timestamp());
  }

  private static void updateLiveServerProperty(String key, String value) {
    if (ConfigurationCatalog.isCmsLog4j2LoggerLevelKey(key)) {
      return; // CMS log4j2 levels are re-discovered from log4j2.xml on every read (#9836).
    }
    if (ConfigurationCatalog.isPromotedPropertiesCatalogKey(key)) {
      return; // Promoted startup keys are re-discovered from their file (#9906).
    }
    ConfigurationCatalog.Definition definition = ConfigurationCatalog.findByKey(key);
    if (definition != null
        && ConfigurationCatalog.SOURCE_CONFIG_XML.equals(definition.sourceFile())) {
      return; // config.xml is re-parsed from disk on every read.
    }
    java.util.Properties live = PSServer.getServerProps();
    if (live == null) {
      return;
    }
    if (value == null) {
      live.remove(key);
    } else {
      live.setProperty(key, value);
    }
  }

  private static Path rxConfigPath(String fileName) {
    return Path.of(PSServer.getRxConfigDir()).resolve(fileName);
  }

  /**
   * Raw value as seen <em>inside</em> a per-file write lock (#9836): identical to {@link
   * #rawValue} for every source except writable CMS {@code log4j2.xml} levels, whose discovery
   * snapshot was taken before the lock (a concurrent writer may have changed the level in
   * between — the optimistic-concurrency check and the audit old-value must not trust that
   * stale snapshot, or two admins with the same token both pass and the second silently
   * overwrites the first). The level is therefore re-read fresh from the backing file here,
   * exactly like the config.xml lookup and the live server.properties lookup already re-read
   * theirs under the lock. When the backing file cannot be resolved/read (broken seam in a
   * unit context) the discovery value is the fallback — the subsequent persist re-reads the
   * same file and surfaces any real I/O failure as a 500 instead of writing blind.
   */
  private String rawValueLocked(
      ConfigurationCatalog.Definition definition,
      Map<String, String> xmlValues,
      Map<String, String> readOnlyRawValues) {
    String discovered = rawValue(definition, xmlValues, readOnlyRawValues);
    boolean promotedProperties = ConfigurationCatalog.isWritablePromotedPropertiesKey(definition);
    if (!isWritableLog4j2Level(definition) && !promotedProperties) {
      return discovered;
    }
    try {
      Path target = targetPathFor(definition);
      if (target != null && Files.isRegularFile(target)) {
        if (promotedProperties) {
          // Same stale-snapshot hazard as log4j2 levels (#9906): re-read the raw property
          // from the backing file under the lock instead of trusting discovery.
          return extractValue(definition, Files.readAllBytes(target));
        }
        return extractLog4j2Level(parseXml(target), definition);
      }
    } catch (IOException | RuntimeException e) {
      log.debug(
          "Unable to re-read promoted value for {} under lock; using discovery value: {}",
          definition.key(),
          e.getMessage());
    }
    return discovered;
  }

  /**
   * Raw internal value for one definition: discovered values for read-only domains (#9122, from
   * the discovery raw map — secrets masked later in {@code toEntry}), the config.xml lookup for
   * config.xml keys, else the live server.properties lookup.
   */
  private String rawValue(
      ConfigurationCatalog.Definition definition,
      Map<String, String> xmlValues,
      Map<String, String> readOnlyRawValues) {
    if (definition.readOnly()) {
      return readOnlyRawValues != null ? readOnlyRawValues.get(definition.key()) : null;
    }
    if (isWritableLog4j2Level(definition)
        || ConfigurationCatalog.isWritablePromotedPropertiesKey(definition)) {
      // Promoted CMS logger levels (#9836) and startup properties keys (#9906) are
      // live-discovered from their own files, so their raw value comes from the discovery
      // map exactly like the read-only domains above — never from the server.properties
      // lookup. Locked write paths use {@link #rawValueLocked}, which re-reads the value
      // from disk under the lock instead of trusting this snapshot.
      return readOnlyRawValues != null ? readOnlyRawValues.get(definition.key()) : null;
    }
    if (ConfigurationCatalog.SOURCE_CONFIG_XML.equals(definition.sourceFile())) {
      return xmlValues != null ? xmlValues.get(definition.key()) : null;
    }
    try {
      return propertyLookup.apply(definition.key());
    } catch (RuntimeException e) {
      // PSServer.getProperty requires initialized server props; a missing
      // singleton in a unit/embedded context must not fail the whole catalog.
      log.debug("Unable to read server property {}: {}", definition.key(), e.getMessage());
      return null;
    }
  }

  /** Live values for the CORS credential pair; absent keys fall back to catalog defaults. */
  private Map<String, String> currentCorsValues() {
    Map<String, String> values = new HashMap<>();
    for (String key :
        List.of(
            ConfigurationCatalog.ALLOWED_ORIGINS_KEY,
            ConfigurationCatalog.ALLOW_CREDENTIALS_KEY)) {
      String value = currentPropertyValue(key);
      if (value == null) {
        ConfigurationCatalog.Definition definition = ConfigurationCatalog.findByKey(key);
        value = definition == null ? null : definition.defaultValue();
      }
      if (value != null) {
        values.put(key, value);
      }
    }
    return values;
  }

  /** Read one server.properties value without leaking lookup failures into validation. */
  private String currentPropertyValue(String key) {
    try {
      return propertyLookup.apply(key);
    } catch (RuntimeException e) {
      log.debug("Unable to read server property {}: {}", key, e.getMessage());
      return null;
    }
  }

  private static String serverProperty(String key) {
    return PSServer.getProperty(key);
  }

  /**
   * Live audit retention policy (#9839): the three {@code configCatalog.audit.*} server.properties
   * values read through the same lookup as catalog entries, so typed catalog edits (which update
   * the live property) take effect on the next append without a restart. Blank/unparseable values
   * fall back to the shipped defaults; the store sanitizes ranges as a second line of defense.
   */
  private ConfigurationCatalogAuditStore.RetentionPolicy currentAuditRetention() {
    return new ConfigurationCatalogAuditStore.RetentionPolicy(
        parseAuditRetentionInt(
            AUDIT_MAX_ENTRIES_KEY, ConfigurationCatalogAuditStore.MAX_AUDIT_ENTRIES),
        parseAuditRetentionInt(
            AUDIT_MAX_AGE_DAYS_KEY, ConfigurationCatalogAuditStore.DEFAULT_MAX_AGE_DAYS),
        parseAuditRetentionInt(
            AUDIT_ROTATED_MAX_ENTRIES_KEY,
            ConfigurationCatalogAuditStore.DEFAULT_ROTATED_MAX_ENTRIES));
  }

  private int parseAuditRetentionInt(String key, int fallback) {
    String raw = currentPropertyValue(key);
    if (raw == null || raw.isBlank()) {
      return fallback;
    }
    try {
      return Integer.parseInt(raw.trim());
    } catch (NumberFormatException e) {
      log.warn("Ignoring invalid audit retention value for {}: {}", key, e.getMessage());
      return fallback;
    }
  }

  /**
   * Parse every catalogued {@code config.xml} value through the binding table ({@link
   * ConfigurationCatalogXmlBinding}). Returns an empty map when the file is absent/unreadable
   * (catalog entries then report no live value, falling back to their documented defaults for
   * modified-from-default). Portable {@link Path} resolution only.
   */
  static Map<String, String> loadConfigXmlValues() {
    Path configPath;
    try {
      configPath = Path.of(PSServer.getRxConfigDir()).resolve("config.xml");
    } catch (RuntimeException e) {
      log.debug("Unable to resolve rxconfig dir for config.xml catalog values: {}", e.getMessage());
      return Map.of();
    }
    if (!Files.isRegularFile(configPath)) {
      return Map.of();
    }
    try {
      DocumentBuilder builder =
          PSSecureXMLUtils.getSecuredDocumentBuilderFactory(PSXmlSecurityOptions.secure())
              .newDocumentBuilder();
      Document doc;
      try (var in = Files.newInputStream(configPath)) {
        doc = builder.parse(in);
      }
      return ConfigurationCatalogXmlBinding.readAll(doc);
    } catch (Exception e) {
      log.debug("Unable to parse config.xml for catalog values: {}", e.getMessage());
      return Map.of();
    }
  }

  private void requireReadAccess() {
    boolean allowed;
    try {
      allowed = readChecker.getAsBoolean();
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      log.error("Configuration catalog read check failed unexpectedly", e);
      throw new WebApplicationException(e, Response.Status.INTERNAL_SERVER_ERROR);
    }
    if (!allowed) {
      throw new WebApplicationException(READ_REQUIRED, Response.Status.FORBIDDEN);
    }
  }

  private void requireWriteAccess() {
    boolean allowed;
    try {
      allowed = adminChecker.getAsBoolean();
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      log.error("Configuration catalog write check failed unexpectedly", e);
      throw new WebApplicationException(e, Response.Status.INTERNAL_SERVER_ERROR);
    }
    if (!allowed) {
      throw new WebApplicationException(WRITE_REQUIRED, Response.Status.FORBIDDEN);
    }
  }

  boolean isCurrentUserAdminOrDesigner() {
    if (userService == null) {
      return false;
    }
    try {
      PSCurrentUser current = userService.getCurrentUser();
      if (current == null || StringUtils.isBlank(current.getName())) {
        return false;
      }
      return userService.isAdminUser(current.getName())
          || userService.isDesignUser(current.getName());
    } catch (PSDataServiceException e) {
      log.debug("Unable to resolve current user for catalog read check: {}", e.getMessage());
      return false;
    }
  }

  boolean isCurrentUserAdmin() {
    if (userService == null) {
      return false;
    }
    try {
      PSCurrentUser current = userService.getCurrentUser();
      if (current == null || StringUtils.isBlank(current.getName())) {
        return false;
      }
      return userService.isAdminUser(current.getName());
    } catch (PSDataServiceException e) {
      log.debug("Unable to resolve current user for catalog write check: {}", e.getMessage());
      return false;
    }
  }
}
