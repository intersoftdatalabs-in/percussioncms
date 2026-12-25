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

import com.percussion.rest.configcatalog.ConfigurationCatalogEntry;
import com.percussion.rest.configcatalog.ConfigurationCatalogExport;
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
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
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
  private final Set<String> pendingRestartKeys = ConcurrentHashMap.newKeySet();

  /** Injected by Spring in production; unused when checkers are overridden in tests. */
  @Autowired(required = false)
  private IPSUserService userService;

  public ConfigurationCatalogAdaptor() {
    this(null, null, null, null, null, null, null, null, null, null);
  }

  /** Package-visible for read tests with explicit RBAC gate and value lookups (Slice 1 shape). */
  ConfigurationCatalogAdaptor(
      BooleanSupplier readChecker,
      Function<String, String> propertyLookup,
      Supplier<Map<String, String>> configXmlLookup) {
    this(readChecker, null, propertyLookup, configXmlLookup, null, null, null, null, null, null);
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
    this.auditSink = auditSink != null ? auditSink : ConfigurationCatalogAdaptor::logAudit;
    this.actorSupplier = actorSupplier != null ? actorSupplier : this::currentUserName;
    this.clock = clock != null ? clock : Clock.systemUTC();
  }

  @Override
  public List<ConfigurationCatalogEntry> listEntries(
      String query, String category, String sourceFile) {
    requireReadAccess();
    boolean admin = canSeeAdminEntries();
    Map<String, String> xmlValues = configXmlLookup.get();
    List<ConfigurationCatalogEntry> entries =
        ConfigurationCatalog.toEntries(
            ConfigurationCatalog.filter(query, category, sourceFile).stream()
                .filter(d -> isVisibleToCaller(d, admin))
                .toList(),
            key -> rawValue(key, xmlValues));
    entries.forEach(this::enrich);
    return entries;
  }

  @Override
  public ConfigurationCatalogExport exportEntries(
      String query, String category, String sourceFile) {
    // Delegate to listEntries so export inherits read RBAC (403 before any lookup), the
    // #9067 visibility filter (Designer-only callers never receive ADMIN entries), and the
    // toEntries secret masking verbatim — an export can never diverge from the list path.
    List<ConfigurationCatalogEntry> entries = listEntries(query, category, sourceFile);
    return new ConfigurationCatalogExport(
        ConfigurationCatalogExport.SCHEMA_VERSION,
        Instant.now(clock).toString(),
        entries == null ? List.of() : List.copyOf(entries));
  }

  @Override
  public ConfigurationCatalogEntry findEntryByKey(String key) {
    requireReadAccess();
    ConfigurationCatalog.Definition definition = ConfigurationCatalog.findByKey(key);
    if (definition == null) {
      return null;
    }
    // #9067: non-Admin Designer callers get the same null (404) as an unknown key, so an
    // ADMIN key's existence cannot be probed through this endpoint.
    if (!isVisibleToCaller(definition, canSeeAdminEntries())) {
      return null;
    }
    return enrich(
        ConfigurationCatalog.toEntry(definition, rawValue(key, configXmlLookup.get())));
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
    requireWriteAccess();
    ConfigurationCatalog.Definition definition = ConfigurationCatalog.findByKey(key);
    if (definition == null) {
      return null;
    }
    boolean secret = ConfigurationCatalog.isSecret(definition);
    String oldRaw = rawValue(key, configXmlLookup.get());

    // Secret rotate guardrail: blank / masked input keeps the stored secret — no file
    // write, no backup, no audit row (nothing changed), and the mask is never persisted.
    if (secret
        && (newValue == null
            || newValue.isBlank()
            || ConfigurationCatalogEntry.MASKED_VALUE.equals(newValue.trim()))) {
      return enrich(ConfigurationCatalog.toEntry(definition, oldRaw));
    }

    // Validation is pure and runs before any file is touched (400 at the resource).
    String normalized = ConfigurationCatalog.validateAndNormalize(definition, newValue);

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
      pendingRestartKeys.add(key);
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
    return enrich(ConfigurationCatalog.toEntry(definition, normalized));
  }

  @Override
  public ConfigurationCatalogEntry rollback(String key) {
    requireWriteAccess();
    ConfigurationCatalog.Definition definition = ConfigurationCatalog.findByKey(key);
    if (definition == null) {
      return null;
    }
    boolean secret = ConfigurationCatalog.isSecret(definition);
    Path target = targetPathFor(definition);
    try {
      Path backup = ConfigurationCatalogFileStore.latestBackup(target);
      if (backup == null) {
        throw new WebApplicationException(
            "No backup available to roll back '" + key + "'", Response.Status.NOT_FOUND);
      }
      byte[] backupBytes = ConfigurationCatalogFileStore.readAll(backup);
      String restoredRaw = extractValue(definition, backupBytes);
      String oldRaw = rawValue(key, configXmlLookup.get());
      // Back up the current file first so the rollback itself can be undone.
      Path preRollbackBackup = ConfigurationCatalogFileStore.backup(target, clock);
      ConfigurationCatalogFileStore.atomicWrite(target, backupBytes, preRollbackBackup);
      applyLiveValue(key, restoredRaw);
      if (definition.restartRequired()) {
        pendingRestartKeys.add(key);
      }
      audit(
          new ConfigurationChangeAudit(
              actor(),
              key,
              definition.sourceFile(),
              ACTION_ROLLBACK,
              maskedForAudit(oldRaw, secret),
              maskedForAudit(restoredRaw, secret),
              Instant.now(clock).toString(),
              definition.restartRequired(),
              preRollbackBackup != null
                  ? preRollbackBackup.getFileName().toString()
                  : backup.getFileName().toString()));
      return enrich(ConfigurationCatalog.toEntry(definition, restoredRaw));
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

  /** Persist one validated value; returns the prior-file backup (nullable). */
  private Path persistValue(ConfigurationCatalog.Definition definition, Path target, String value)
      throws IOException {
    Path backup = ConfigurationCatalogFileStore.backup(target, clock);
    if (ConfigurationCatalog.SOURCE_CONFIG_XML.equals(definition.sourceFile())) {
      if (!Files.isRegularFile(target)) {
        throw new IOException("config.xml not found at " + target.getFileName());
      }
      Document doc = parseXml(target);
      applyToXml(doc, definition, value);
      ConfigurationCatalogFileStore.atomicWrite(target, documentToBytes(doc), backup);
    } else {
      PSProperties properties =
          Files.isRegularFile(target) ? new PSProperties(target.toString()) : new PSProperties();
      properties.setProperty(definition.key(), value);
      ConfigurationCatalogFileStore.atomicWrite(
          target, ConfigurationCatalogFileStore.toBytes(properties), backup);
    }
    return backup;
  }

  /** Read one key's raw value out of restored file bytes (rollback target state). */
  private String extractValue(ConfigurationCatalog.Definition definition, byte[] bytes)
      throws IOException {
    if (ConfigurationCatalog.SOURCE_CONFIG_XML.equals(definition.sourceFile())) {
      Document doc = parseXmlBytes(bytes);
      return extractFromXml(doc, definition);
    }
    PSProperties properties = new PSProperties();
    properties.load(new ByteArrayInputStream(bytes));
    return properties.getProperty(definition.key());
  }

  private String extractFromXml(Document doc, ConfigurationCatalog.Definition definition) {
    String key = definition.key();
    switch (key) {
      case "requestRoot", "defaultAppName", "userSessionTimeout", "userSessionEnabled" -> {
        NodeList nodes = doc.getElementsByTagName(key);
        if (nodes.getLength() > 0) {
          String text = nodes.item(0).getTextContent();
          return text != null && !text.isBlank() ? text.trim() : null;
        }
        return null;
      }
      case "serverType", "installType" -> {
        Element root = doc.getDocumentElement();
        return root != null && root.hasAttribute(key) ? root.getAttribute(key).trim() : null;
      }
      case "fullTextSearchEnabled", "maxSearchResult" -> {
        NodeList configs = doc.getElementsByTagName("PSXSearchConfig");
        if (configs.getLength() > 0 && configs.item(0) instanceof Element search) {
          return search.hasAttribute(key) ? search.getAttribute(key).trim() : null;
        }
        return null;
      }
      default -> {
        return null;
      }
    }
  }

  private void applyToXml(Document doc, ConfigurationCatalog.Definition definition, String value) {
    String key = definition.key();
    switch (key) {
      case "requestRoot", "defaultAppName", "userSessionTimeout", "userSessionEnabled" ->
          setElementText(doc, key, value);
      case "serverType", "installType" -> doc.getDocumentElement().setAttribute(key, value);
      case "fullTextSearchEnabled", "maxSearchResult" ->
          searchConfigElement(doc).setAttribute(key, value);
      default ->
          throw new WebApplicationException(
              "Configuration key '" + key + "' is not writable in config.xml",
              Response.Status.INTERNAL_SERVER_ERROR);
    }
  }

  private static void setElementText(Document doc, String tag, String value) {
    NodeList nodes = doc.getElementsByTagName(tag);
    Element element;
    if (nodes.getLength() > 0) {
      element = (Element) nodes.item(0);
    } else {
      element = doc.createElement(tag);
      doc.getDocumentElement().appendChild(element);
    }
    element.setTextContent(value);
  }

  private static Element searchConfigElement(Document doc) {
    NodeList configs = doc.getElementsByTagName("PSXSearchConfig");
    if (configs.getLength() > 0) {
      return (Element) configs.item(0);
    }
    Element element = doc.createElement("PSXSearchConfig");
    doc.getDocumentElement().appendChild(element);
    return element;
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

  private Path targetPathFor(ConfigurationCatalog.Definition definition) {
    Supplier<Path> supplier =
        ConfigurationCatalog.SOURCE_CONFIG_XML.equals(definition.sourceFile())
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

  private ConfigurationCatalogEntry enrich(ConfigurationCatalogEntry entry) {
    if (entry == null) {
      return null;
    }
    boolean pending =
        Boolean.TRUE.equals(entry.getRestartRequired())
            && pendingRestartKeys.contains(entry.getKey());
    entry.setPendingRestart(pending);
    return entry;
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

  private String rawValue(String key, Map<String, String> xmlValues) {
    ConfigurationCatalog.Definition definition = ConfigurationCatalog.findByKey(key);
    if (definition != null
        && ConfigurationCatalog.SOURCE_CONFIG_XML.equals(definition.sourceFile())) {
      return xmlValues != null ? xmlValues.get(key) : null;
    }
    try {
      return propertyLookup.apply(key);
    } catch (RuntimeException e) {
      // PSServer.getProperty requires initialized server props; a missing
      // singleton in a unit/embedded context must not fail the whole catalog.
      log.debug("Unable to read server property {}: {}", key, e.getMessage());
      return null;
    }
  }

  private static String serverProperty(String key) {
    return PSServer.getProperty(key);
  }

  /**
   * Parse the handful of catalogued {@code config.xml} values. Returns an empty map when the
   * file is absent/unreadable (catalog entries then report no live value, falling back to their
   * documented defaults for modified-from-default). Portable {@link Path} resolution only.
   */
  static Map<String, String> loadConfigXmlValues() {
    Map<String, String> values = new HashMap<>();
    Path configPath;
    try {
      configPath = Path.of(PSServer.getRxConfigDir()).resolve("config.xml");
    } catch (RuntimeException e) {
      log.debug("Unable to resolve rxconfig dir for config.xml catalog values: {}", e.getMessage());
      return values;
    }
    if (!Files.isRegularFile(configPath)) {
      return values;
    }
    try {
      DocumentBuilder builder =
          PSSecureXMLUtils.getSecuredDocumentBuilderFactory(PSXmlSecurityOptions.secure())
              .newDocumentBuilder();
      Document doc;
      try (var in = Files.newInputStream(configPath)) {
        doc = builder.parse(in);
      }
      Element root = doc.getDocumentElement();
      if (root == null) {
        return values;
      }
      putText(values, doc, "requestRoot", "requestRoot");
      putText(values, doc, "defaultAppName", "defaultAppName");
      putAttribute(values, root, "serverType", "serverType");
      putAttribute(values, root, "installType", "installType");
      putText(values, doc, "userSessionTimeout", "userSessionTimeout");
      putText(values, doc, "userSessionEnabled", "userSessionEnabled");
      NodeList searchConfigs = doc.getElementsByTagName("PSXSearchConfig");
      if (searchConfigs.getLength() > 0 && searchConfigs.item(0) instanceof Element search) {
        putAttribute(values, search, "fullTextSearchEnabled", "fullTextSearchEnabled");
        putAttribute(values, search, "maxSearchResult", "maxSearchResult");
      }
      return values;
    } catch (Exception e) {
      log.debug("Unable to parse config.xml for catalog values: {}", e.getMessage());
      return Map.of();
    }
  }

  private static void putText(Map<String, String> values, Document doc, String key, String tag) {
    NodeList nodes = doc.getElementsByTagName(tag);
    if (nodes.getLength() > 0) {
      String text = nodes.item(0).getTextContent();
      if (text != null && !text.isBlank()) {
        values.put(key, text.trim());
      }
    }
  }

  private static void putAttribute(
      Map<String, String> values, Element element, String key, String attribute) {
    if (element.hasAttribute(attribute)) {
      String value = element.getAttribute(attribute);
      if (value != null && !value.isBlank()) {
        values.put(key, value.trim());
      }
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
