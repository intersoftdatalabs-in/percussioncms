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

import com.percussion.security.xml.PSSecureXMLUtils;
import com.percussion.security.xml.PSXmlSecurityOptions;
import com.percussion.server.PSServer;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Properties;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.xml.parsers.DocumentBuilder;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.w3c.dom.NodeList;

/**
 * Read-only masked config-domain discovery (#9122, Slice of #9029): parses the live {@code
 * log4j2.xml} (Jetty perc-logging) and {@code perc-datasources} (.properties/.xml) files plus the
 * CMS Jetty runtime files (#9236: {@code perc-ds.properties}/{@code perc-ds.xml}, {@code
 * installation.properties}, {@code perc-ssl.xml}, {@code start.d/jvm.ini}, {@code start.d/perc.ini}
 * and {@code start.d/shutdown.ini}) into catalog {@link ConfigurationCatalog.Definition} rows
 * flagged {@code readOnly=true}, plus their internal raw values.
 *
 * <p>The outbound security &amp; publishing domains (#9237, Slice of #9029) extend the same
 * discovery to {@code allowedUrls.properties} / {@code blockedUrls.properties} (SSRF URL glob
 * lists under {@code rxconfig/Server}), {@code proxy-config.xml} (outbound proxy routing under
 * {@code rxconfig/Proxy}), and {@code delivery-servers.xml} (publishing delivery targets under
 * {@code rxconfig/DeliveryServer}). Proxy/delivery usernames and passwords are carried
 * internally only as secret raw values and masked by {@link ConfigurationCatalog#toEntry};
 * URL patterns and delivery connection URLs have any authority userinfo stripped before they
 * become catalog values.
 *
 * <p>Security contract:
 *
 * <ul>
 *   <li>XML is parsed only through {@link PSSecureXMLUtils}' secured factory (XXE-hardened) via
 *       {@link Path} input streams. A malformed or entity-bearing file yields <em>no</em>
 *       entries for that file (logged at debug) — never an exception into the catalog read and
 *       never expanded entities. The CMS Jetty XMLs tolerate the shipped Jetty {@code
 *       <!DOCTYPE>} declaration while still never fetching an external DTD or resolving
 *       entities.
 *   <li>Datasource usernames/passwords, TLS keystore/truststore/key-manager passwords, the
 *       Jetty shutdown key, and credential-bearing JVM system properties are carried internally
 *       only as secret raw values; {@link ConfigurationCatalog#toEntry} masks them (their keys
 *       are also credential-like where possible, so defense-in-depth covers a lost flag).
 *   <li>JDBC URLs (and data-source server strings that embed credentials) are never carried
 *       raw: only a credential-free summary is stored, with userinfo, credential parameters,
 *       and connection properties stripped. See {@link #summarizeJdbcUrl(String)}.
 * </ul>
 *
 * <p>Missing files yield an empty discovery (the static Server/JVM catalog is unaffected), so
 * unit/embedded contexts without a deployed logging/datasource layout simply show no read-only
 * domain entries. All path resolution uses {@link Path} joins (Windows/Linux/macOS safe).
 */
final class ReadOnlyConfigDomains {

  private static final Logger log = LogManager.getLogger(ReadOnlyConfigDomains.class);

  static final String SOURCE_LOG4J2 = "log4j2.xml";
  static final String SOURCE_DATASOURCES_PROPERTIES = "perc-datasources.properties";
  static final String SOURCE_DATASOURCES_XML = "perc-datasources.xml";
  static final String SOURCE_ALLOWED_URLS = "allowedUrls.properties";
  static final String SOURCE_BLOCKED_URLS = "blockedUrls.properties";
  static final String SOURCE_PROXY_CONFIG = "proxy-config.xml";
  static final String SOURCE_DELIVERY_SERVERS = "delivery-servers.xml";
  static final String SOURCE_PERC_DS_PROPERTIES = "perc-ds.properties";
  static final String SOURCE_PERC_DS_XML = "perc-ds.xml";
  static final String SOURCE_INSTALLATION_PROPERTIES = "installation.properties";
  static final String SOURCE_PERC_SSL_XML = "perc-ssl.xml";
  static final String SOURCE_JVM_INI = "jvm.ini";
  static final String SOURCE_PERC_INI = "perc.ini";
  static final String SOURCE_SHUTDOWN_INI = "shutdown.ini";

  static final String CATEGORY_LOGGING = "Logging";
  static final String CATEGORY_DATASOURCES = "Datasources";
  static final String CATEGORY_HTTP_TLS = "HTTP/TLS";
  static final String CATEGORY_JVM = "JVM";
  static final String CATEGORY_SHUTDOWN = "Shutdown";
  static final String CATEGORY_OUTBOUND = "Outbound";
  static final String CATEGORY_PUBLISHING = "Publishing";

  /** CMS Jetty {@code perc.ds.<index>.<field>} datasource property name. */
  private static final Pattern PERC_DS_KEY = Pattern.compile("^perc\\.ds\\.(\\d+)\\.(.+)$");

  /**
   * Credential-bearing key names (case-insensitive) for generic Jetty/TLS/JVM/ini properties:
   * passwords/secrets/tokens, api/access/private/signing key spellings (including camelCase), or
   * a bare {@code .key} suffix (shutdown key). Paths such as {@code keyStorePath} are not masked.
   */
  private static final Pattern SECRET_KEY_NAME =
      Pattern.compile(
          "(?i)(password|passwd|pwd|secret|credential|token|passphrase"
              + "|api[-_]?key|access[-_]?key|private[-_]?key|signing[-_]?key)");

  /**
   * DTD-tolerant but XXE-safe parser options: allows the shipped Jetty {@code <!DOCTYPE>}
   * declarations (perc-ssl.xml / legacy perc-ds.xml) while never fetching the external DTD and
   * hard-disabling entities (PSSecureXMLUtils always disables external entities).
   */
  private static final PSXmlSecurityOptions DTD_SAFE_OPTIONS =
      new PSXmlSecurityOptions(false, true, false, true, false, false);

  /** Human display names for known CMS Jetty / TLS / JVM / shutdown keys. */
  private static final Map<String, String> JETTY_DISPLAY_NAMES =
      Map.ofEntries(
          Map.entry("jetty.ssl.port", "Jetty HTTPS port"),
          Map.entry("jetty.http.port", "Jetty HTTP port"),
          Map.entry("jetty.http.host", "Jetty HTTP host"),
          Map.entry("jetty.ssl.host", "Jetty HTTPS host"),
          Map.entry("jetty.sslContext.keyStorePath", "TLS keystore path"),
          Map.entry("jetty.sslContext.keyStorePassword", "TLS keystore password"),
          Map.entry("jetty.sslContext.trustStorePath", "TLS truststore path"),
          Map.entry("jetty.sslContext.trustStorePassword", "TLS truststore password"),
          Map.entry("jetty.sslContext.keyManagerPassword", "TLS key manager password"),
          Map.entry("jetty.sslContext.keystoreType", "TLS keystore type"),
          Map.entry("perc.ssl.protocols", "TLS protocols"),
          Map.entry("perc.ssl.includeCiphers", "TLS include cipher suites"),
          Map.entry("perc-ssl.includeCipherSuites", "TLS include cipher suites"),
          Map.entry("perc-ssl.includeProtocols", "TLS include protocols"),
          Map.entry("jetty.httpConfig.sendServerVersion", "Send server version header"),
          Map.entry("jetty.shutdown.host", "Jetty shutdown host"),
          Map.entry("jetty.shutdown.port", "Jetty shutdown port"),
          Map.entry("jetty.shutdown.key", "Jetty shutdown key"),
          Map.entry("jetty.shutdown.exit", "Jetty shutdown stops JVM"),
          Map.entry("jvm.xms", "JVM initial heap (-Xms)"),
          Map.entry("jvm.xmx", "JVM maximum heap (-Xmx)"));

  private static final String[] LOGGER_TAGS = {"Logger", "AsyncLogger", "Root", "AsyncRoot"};

  /**
   * Credential-bearing query/property parameters in a JDBC URL (case-insensitive), including
   * quoted, braced (delimited with internal {@code ;}), and simple unquoted values. An unquoted
   * value is consumed until a real delimiter ({@code &}, {@code #}, whitespace, or end) — a
   * literal {@code ;} inside a query-style credential value (e.g.
   * {@code ?password=alpha;bravo&x=1}) must not terminate the redaction and leak the suffix.
   * SQL Server property lists use {@code ;} as a separator, so the {@code databaseName} property
   * is extracted before redaction (see {@link #summarizeJdbcUrl(String)}); consuming a
   * credential through following {@code ;} properties over-redacts the intermediate string,
   * never the summary.
   */
  private static final Pattern CREDENTIAL_PARAM =
      Pattern.compile(
          "(?i)(password|passwd|pwd|user|username|token|secret|access[-_]?key|api[-_]?key"
              // Bare key/sig/signature names (Codex P2, #9267 round 2): the lookbehind requires a
              // non-letter boundary so substrings inside longer names (monkey, keyboard, signal,
              // design, keyStorePath) never match, while ?key=, &_sig=, ;X-Amz-Signature= do.
              + "|(?<![A-Za-z])x[-_]?amz[-_]?signature|(?<![A-Za-z])signature"
              + "|(?<![A-Za-z])key|(?<![A-Za-z])sig)"
              + "\\s*[:=](?:\"[^\"]*\"|'[^']*'|\\{[^}]*\\}|[^&#\\s]*)");

  /** Secret parameter names only (used to disambiguate a parameter list from URL userinfo). */
  private static final Pattern SECRET_PARAM_NAME =
      Pattern.compile(
          "(?i)(password|passwd|pwd|secret|token|access[-_]?key|api[-_]?key"
              + "|(?<![A-Za-z])x[-_]?amz[-_]?signature|(?<![A-Za-z])signature"
              + "|(?<![A-Za-z])key|(?<![A-Za-z])sig)\\s*[:=]");

  /**
   * Authority userinfo ({@code scheme://user[:pass]@host}) — dropped from summaries/patterns.
   * Positional and name-agnostic (any pre-{@code @} authority segment is stripped), so
   * credential names such as {@code key}/{@code sig} need no special handling here.
   */
  private static final Pattern AUTHORITY_USERINFO = Pattern.compile("(://)[^/@\\s]+@");

  /** {@code jdbc:<sub>://<host>[:<port>][/<db>...]} authority form (MySQL/MariaDB/PostgreSQL…). */
  private static final Pattern JDBC_AUTHORITY_URL =
      Pattern.compile(
          "^jdbc:([a-z0-9]+)://([^/\\s?;]+)(?:/([^\\s?;]*))?.*",
          Pattern.CASE_INSENSITIVE | Pattern.DOTALL);

  /** Oracle thin forms: {@code jdbc:oracle:thin:@host:port:sid} / {@code @//host:port/service}. */
  private static final Pattern ORACLE_THIN_URL =
      Pattern.compile(
          "^(jdbc:oracle:thin:@(?://)?[^:\\s/;?]+(?::\\d+)?)(?:[:/]([^\\s/;?]+))?.*",
          Pattern.CASE_INSENSITIVE | Pattern.DOTALL);

  /** SQL Server {@code ;databaseName=<db>} property (credential properties are dropped). */
  private static final Pattern SQLSERVER_DATABASE =
      Pattern.compile("(?i);\\s*databaseName=([^;?\\s]+)");

  /** Spring-style {@code ${key}} property placeholders in perc-datasources.xml bean values. */
  private static final Pattern PLACEHOLDER = Pattern.compile("\\$\\{([^}]+)}");

  private ReadOnlyConfigDomains() {}

  /**
   * One discovery pass: the read-only definitions plus their internal raw values keyed by
   * catalog key. Raw values are for {@link ConfigurationCatalog#toEntry} masking only and must
   * never be serialized directly (the JDBC URL raw value is already the credential-free summary).
   */
  record Discovery(List<ConfigurationCatalog.Definition> definitions, Map<String, String> rawValues) {

    static Discovery empty() {
      return new Discovery(List.of(), Map.of());
    }
  }

  /**
   * Resolved CMS Jetty configuration files (any component may be {@code null}/absent). The
   * {@code start.d} ini files are lists because Jetty merges the shipped {@code jetty/defaults}
   * files with {@code jetty/base} overrides; base entries win over defaults. Tests supply single
   * fixture paths through {@link #of}.
   */
  record JettyConfigFiles(
      Path percDsProperties,
      Path percDsXml,
      Path installationProperties,
      Path percSslXml,
      List<Path> jvmIniSources,
      List<Path> percIniSources,
      List<Path> shutdownIniSources) {

    JettyConfigFiles {
      jvmIniSources = jvmIniSources == null ? List.of() : List.copyOf(jvmIniSources);
      percIniSources = percIniSources == null ? List.of() : List.copyOf(percIniSources);
      shutdownIniSources = shutdownIniSources == null ? List.of() : List.copyOf(shutdownIniSources);
    }

    static JettyConfigFiles of(
        Path percDsProperties,
        Path percDsXml,
        Path installationProperties,
        Path percSslXml,
        Path jvmIni,
        Path percIni,
        Path shutdownIni) {
      return new JettyConfigFiles(
          percDsProperties,
          percDsXml,
          installationProperties,
          percSslXml,
          pathList(jvmIni),
          pathList(percIni),
          pathList(shutdownIni));
    }

    private static List<Path> pathList(Path path) {
      return path == null ? List.of() : List.of(path);
    }

    Path jvmIni() {
      return firstOrNull(jvmIniSources);
    }

    Path percIni() {
      return firstOrNull(percIniSources);
    }

    Path shutdownIni() {
      return firstOrNull(shutdownIniSources);
    }

    private static Path firstOrNull(List<Path> paths) {
      return paths.isEmpty() ? null : paths.get(0);
    }

    static JettyConfigFiles none() {
      return of(null, null, null, null, null, null, null);
    }

    /** Resolve the seven CMS Jetty files under one Jetty base directory (portable Path joins). */
    static JettyConfigFiles under(Path jettyBase) {
      Path etc = jettyBase.resolve("etc");
      Path startD = jettyBase.resolve("start.d");
      return of(
          etc.resolve(SOURCE_PERC_DS_PROPERTIES),
          etc.resolve(SOURCE_PERC_DS_XML),
          etc.resolve(SOURCE_INSTALLATION_PROPERTIES),
          etc.resolve(SOURCE_PERC_SSL_XML),
          startD.resolve(SOURCE_JVM_INI),
          startD.resolve(SOURCE_PERC_INI),
          startD.resolve(SOURCE_SHUTDOWN_INI));
    }
  }

  /** Mutable accumulator used while parsing one discovery pass (first definition per key wins). */
  private static final class Accumulator {
    final Map<String, ConfigurationCatalog.Definition> definitionsByKey = new LinkedHashMap<>();
    final Map<String, String> rawValues = new LinkedHashMap<>();

    void add(ConfigurationCatalog.Definition definition, String rawValue) {
      if (definitionsByKey.putIfAbsent(definition.key(), definition) == null) {
        rawValues.put(definition.key(), rawValue);
      }
    }

    Discovery toDiscovery() {
      return new Discovery(
          List.copyOf(definitionsByKey.values()), Map.copyOf(rawValues));
    }
  }

  /** Production discovery: resolve the deployed files portably, then parse whichever exist. */
  static Discovery discover() {
    return discover(
        firstExistingFile(log4j2Candidates()),
        firstExistingFile(datasourcePropertiesCandidates()),
        firstExistingFile(datasourceXmlCandidates()),
        jettyConfigFiles(),
        firstExistingFile(outboundCandidates("Server", SOURCE_ALLOWED_URLS)),
        firstExistingFile(outboundCandidates("Server", SOURCE_BLOCKED_URLS)),
        firstExistingFile(outboundCandidates("Proxy", SOURCE_PROXY_CONFIG)),
        firstExistingFile(outboundCandidates("DeliveryServer", SOURCE_DELIVERY_SERVERS)));
  }

  /**
   * Parse the given DTS files (any may be {@code null}/absent). Properties win over the XML bean
   * file for duplicate datasource keys; no CMS Jetty or outbound files are inspected.
   */
  static Discovery discover(Path log4j2Path, Path datasourcesPropertiesPath, Path datasourcesXmlPath) {
    return discover(
        log4j2Path, datasourcesPropertiesPath, datasourcesXmlPath, JettyConfigFiles.none(), null,
        null, null, null);
  }

  /**
   * Parse the given files (any may be {@code null}/absent), including the CMS Jetty files
   * (#9236). Properties win over the XML files for duplicate keys; absent files contribute no
   * entries.
   */
  static Discovery discover(
      Path log4j2Path,
      Path datasourcesPropertiesPath,
      Path datasourcesXmlPath,
      JettyConfigFiles jetty) {
    return discover(log4j2Path, datasourcesPropertiesPath, datasourcesXmlPath, jetty, null, null, null,
        null);
  }

  /**
   * Parse the given files (any may be {@code null}/absent), including the outbound security
   * &amp; publishing files (#9237). Missing files contribute no entries.
   */
  static Discovery discover(
      Path log4j2Path,
      Path datasourcesPropertiesPath,
      Path datasourcesXmlPath,
      Path allowedUrlsPath,
      Path blockedUrlsPath,
      Path proxyConfigPath,
      Path deliveryServersPath) {
    return discover(
        log4j2Path, datasourcesPropertiesPath, datasourcesXmlPath, JettyConfigFiles.none(),
        allowedUrlsPath, blockedUrlsPath, proxyConfigPath, deliveryServersPath);
  }

  /**
   * Canonical parse: logging/datasources plus whichever CMS Jetty (#9236) and outbound (#9237)
   * files are supplied. Properties win over the XML files for duplicate keys; absent files
   * contribute no entries.
   */
  static Discovery discover(
      Path log4j2Path,
      Path datasourcesPropertiesPath,
      Path datasourcesXmlPath,
      JettyConfigFiles jetty,
      Path allowedUrlsPath,
      Path blockedUrlsPath,
      Path proxyConfigPath,
      Path deliveryServersPath) {
    Accumulator acc = new Accumulator();
    if (log4j2Path != null && Files.isRegularFile(log4j2Path)) {
      parseLog4j2(log4j2Path, acc);
    }
    Map<String, String> datasourceProps = Map.of();
    if (datasourcesPropertiesPath != null && Files.isRegularFile(datasourcesPropertiesPath)) {
      datasourceProps = parsePropertiesFile(datasourcesPropertiesPath);
      addDatasourceValues(datasourceProps, SOURCE_DATASOURCES_PROPERTIES, acc);
    }
    if (datasourcesXmlPath != null && Files.isRegularFile(datasourcesXmlPath)) {
      Map<String, String> beanValues = parseDatasourcesXml(datasourcesXmlPath, datasourceProps);
      addDatasourceValues(beanValues, SOURCE_DATASOURCES_XML, acc);
    }
    if (jetty != null) {
      discoverCmsJetty(jetty, acc);
    }
    if (allowedUrlsPath != null && Files.isRegularFile(allowedUrlsPath)) {
      addUrlListPatterns(allowedUrlsPath, SOURCE_ALLOWED_URLS, "allowedUrls", acc);
    }
    if (blockedUrlsPath != null && Files.isRegularFile(blockedUrlsPath)) {
      addUrlListPatterns(blockedUrlsPath, SOURCE_BLOCKED_URLS, "blockedUrls", acc);
    }
    if (proxyConfigPath != null && Files.isRegularFile(proxyConfigPath)) {
      parseProxyConfig(proxyConfigPath, acc);
    }
    if (deliveryServersPath != null && Files.isRegularFile(deliveryServersPath)) {
      parseDeliveryServers(deliveryServersPath, acc);
    }
    return acc.toDiscovery();
  }

  /**
   * Production CMS Jetty file resolution: first existing candidate for single-file configs and
   * all existing {@code start.d} ini candidates (defaults + base, lowest precedence first so base
   * overrides win when merged).
   */
  static JettyConfigFiles jettyConfigFiles() {
    return new JettyConfigFiles(
        firstExistingFile(jettyCandidates(SOURCE_PERC_DS_PROPERTIES, "etc")),
        firstExistingFile(jettyCandidates(SOURCE_PERC_DS_XML, "etc")),
        firstExistingFile(jettyCandidates(SOURCE_INSTALLATION_PROPERTIES, "etc")),
        firstExistingFile(jettyCandidates(SOURCE_PERC_SSL_XML, "etc")),
        existingIniCandidates(SOURCE_JVM_INI, "start.d"),
        existingIniCandidates(SOURCE_PERC_INI, "start.d"),
        existingIniCandidates(SOURCE_SHUTDOWN_INI, "start.d"));
  }

  /**
   * All existing ini candidates in low-to-high precedence order (defaults before base) so a
   * partial {@code jetty/base/start.d} override inherits the {@code jetty/defaults} settings it
   * does not restate.
   */
  private static List<Path> existingIniCandidates(String fileName, String dir) {
    List<Path> bases = new ArrayList<>(jettyBaseCandidates());
    Collections.reverse(bases);
    Set<Path> seen = new LinkedHashSet<>();
    List<Path> existing = new ArrayList<>();
    for (Path base : bases) {
      Path candidate = base.resolve(dir).resolve(fileName);
      if (seen.add(candidate) && Files.isRegularFile(candidate)) {
        existing.add(candidate);
      }
    }
    return existing;
  }

  /**
   * Parse whichever CMS Jetty files exist; absent files are silently skipped. Explicit
   * properties/ini files are processed before XML fallback defaults ({@code perc-ds.xml},
   * {@code perc-ssl.xml}) so an operator override wins over a shipped default.
   */
  private static void discoverCmsJetty(JettyConfigFiles jetty, Accumulator acc) {
    if (isRegular(jetty.percDsProperties())) {
      addPercDsValues(
          parseOrderedProperties(jetty.percDsProperties()), SOURCE_PERC_DS_PROPERTIES, acc);
    }
    if (isRegular(jetty.installationProperties())) {
      addFlatProperties(
          parseOrderedProperties(jetty.installationProperties()),
          SOURCE_INSTALLATION_PROPERTIES,
          CATEGORY_HTTP_TLS,
          acc);
    }
    if (!jetty.percIniSources().isEmpty()) {
      addIniFile(jetty.percIniSources(), SOURCE_PERC_INI, CATEGORY_HTTP_TLS, acc);
    }
    if (!jetty.shutdownIniSources().isEmpty()) {
      addIniFile(jetty.shutdownIniSources(), SOURCE_SHUTDOWN_INI, CATEGORY_SHUTDOWN, acc);
    }
    if (isRegular(jetty.percDsXml())) {
      addPercDsXml(jetty.percDsXml(), acc);
    }
    if (isRegular(jetty.percSslXml())) {
      addPercSslXml(jetty.percSslXml(), acc);
    }
    if (!jetty.jvmIniSources().isEmpty()) {
      addJvmIni(jetty.jvmIniSources(), acc);
    }
  }

  private static boolean isRegular(Path path) {
    return path != null && Files.isRegularFile(path);
  }

  // ---------------------------------------------------------------------------------------------
  // log4j2.xml
  // ---------------------------------------------------------------------------------------------

  private static void parseLog4j2(Path path, Accumulator acc) {
    Document doc = parseXmlQuietly(path, SOURCE_LOG4J2);
    if (doc == null) {
      return;
    }
    addLoggerLevelEntries(doc, acc);
    addAppenderEntries(doc, acc);
  }

  private static void addLoggerLevelEntries(Document doc, Accumulator acc) {
    for (String tag : LOGGER_TAGS) {
      NodeList loggers = doc.getElementsByTagName(tag);
      for (int i = 0; i < loggers.getLength(); i++) {
        if (!(loggers.item(i) instanceof Element logger)) {
          continue;
        }
        String level = StringUtils.trimToNull(logger.getAttribute("level"));
        if (level == null) {
          continue; // No explicit level: the logger inherits; nothing to discover.
        }
        String name = StringUtils.trimToNull(logger.getAttribute("name"));
        boolean root = tag.equals("Root") || tag.equals("AsyncRoot");
        String keyName = name != null ? name : (root ? "root" : null);
        if (keyName == null) {
          continue;
        }
        String key = "log4j2.logger." + keyName + ".level";
        String display = root && name == null ? "Root logger level" : "Logger level: " + keyName;
        acc.add(
            readOnlyDef(
                key,
                display,
                "Level configured for logger '"
                    + keyName
                    + "' in log4j2.xml (read-only; edit log4j2.xml and restart to change).",
                CATEGORY_LOGGING,
                SOURCE_LOG4J2,
                "string",
                false,
                true,
                ConfigurationCatalog.VISIBILITY_DEVELOPER),
            level);
      }
    }
  }

  private static void addAppenderEntries(Document doc, Accumulator acc) {
    NodeList appenders = doc.getElementsByTagName("Appenders");
    if (appenders.getLength() > 0 && appenders.item(0) instanceof Element appendersElement) {
      NodeList children = appendersElement.getChildNodes();
      for (int i = 0; i < children.getLength(); i++) {
        if (!(children.item(i) instanceof Element appender)) {
          continue;
        }
        String appenderName = StringUtils.trimToNull(appender.getAttribute("name"));
        if (appenderName == null) {
          continue;
        }
        addAppenderPath(
            acc, appenderName, "fileName", appender.getAttribute("fileName"),
            "Log file written by appender '" + appenderName + "' in log4j2.xml (read-only).");
        addAppenderPath(
            acc, appenderName, "filePattern", appender.getAttribute("filePattern"),
            "Rolled log file pattern for appender '" + appenderName + "' in log4j2.xml"
                + " (read-only).");
      }
    }
  }

  private static void addAppenderPath(
      Accumulator acc, String appenderName, String attribute, String value, String description) {
    String path = StringUtils.trimToNull(value);
    if (path == null) {
      return;
    }
    acc.add(
        readOnlyDef(
            "log4j2.appender." + appenderName + "." + attribute,
            "Appender " + attribute + ": " + appenderName,
            description,
            CATEGORY_LOGGING,
            SOURCE_LOG4J2,
            "string",
            false,
            true,
            ConfigurationCatalog.VISIBILITY_DEVELOPER),
        path);
  }

  // ---------------------------------------------------------------------------------------------
  // perc-datasources (.properties + Spring-bean .xml)
  // ---------------------------------------------------------------------------------------------

  private static Map<String, String> parsePropertiesFile(Path path) {
    Properties properties = new Properties();
    try (InputStream in = Files.newInputStream(path)) {
      properties.load(in);
    } catch (IOException | RuntimeException e) {
      log.debug("Unable to parse {} for catalog values: {}", path.getFileName(), e.getMessage());
      return Map.of();
    }
    Map<String, String> values = new LinkedHashMap<>();
    for (String name : properties.stringPropertyNames()) {
      values.put(name, properties.getProperty(name));
    }
    return values;
  }

  /**
   * Collect Spring bean {@code <property name=… value=…/>} and {@code <prop key=…>} values from
   * {@code perc-datasources.xml}, resolving {@code ${key}} placeholders against the sibling
   * properties map (single level). First value per name wins (the hikariConfig bean precedes
   * downstream beans in the shipped files).
   */
  private static Map<String, String> parseDatasourcesXml(Path path, Map<String, String> props) {
    Document doc = parseXmlQuietly(path, SOURCE_DATASOURCES_XML);
    if (doc == null) {
      return Map.of();
    }
    Map<String, String> values = new LinkedHashMap<>();
    NodeList properties = doc.getElementsByTagName("property");
    for (int i = 0; i < properties.getLength(); i++) {
      if (properties.item(i) instanceof Element property) {
        String name = StringUtils.trimToNull(property.getAttribute("name"));
        String value = StringUtils.trimToNull(property.getAttribute("value"));
        if (name != null && value != null) {
          values.putIfAbsent(name, resolvePlaceholders(value, props));
        }
      }
    }
    NodeList propsElements = doc.getElementsByTagName("prop");
    for (int i = 0; i < propsElements.getLength(); i++) {
      if (propsElements.item(i) instanceof Element prop) {
        String key = StringUtils.trimToNull(prop.getAttribute("key"));
        String text = StringUtils.trimToNull(prop.getTextContent());
        if (key != null && text != null) {
          values.putIfAbsent(key, resolvePlaceholders(text, props));
        }
      }
    }
    return values;
  }

  private static String resolvePlaceholders(String value, Map<String, String> props) {
    Matcher matcher = PLACEHOLDER.matcher(value);
    StringBuilder out = new StringBuilder();
    while (matcher.find()) {
      String replacement = props.get(matcher.group(1).trim());
      matcher.appendReplacement(
          out, Matcher.quoteReplacement(replacement != null ? replacement : matcher.group(0)));
    }
    matcher.appendTail(out);
    return out.toString();
  }

  /**
   * Map raw datasource name/value pairs (properties keys or bean property names) onto catalog
   * entries. Only the known metadata surface is exposed: driver, summarized JDBC URL, username
   * and password (secret/masked), pool size, and the datasource/JNDI bean name.
   */
  private static void addDatasourceValues(
      Map<String, String> values, String sourceFile, Accumulator acc) {
    String driver =
        firstNonBlank(
            values.get("jdbcDriver"), values.get("driver"), values.get("driverClassName"));
    if (driver != null) {
      acc.add(
          datasourceDef(
              "datasources.jdbcDriver",
              "JDBC driver class",
              "JDBC driver class configured in " + sourceFile + " (read-only).",
              sourceFile,
              "string",
              false),
          driver);
    }
    String jdbcUrl = firstNonBlank(values.get("jdbcUrl"), values.get("url"));
    if (jdbcUrl != null) {
      acc.add(
          datasourceDef(
              "datasources.jdbcUrl",
              "JDBC URL (host summary)",
              "Credential-free JDBC URL summary (host/database only; credentials and connection"
                  + " properties stripped) from "
                  + sourceFile
                  + " (read-only).",
              sourceFile,
              "string",
              false),
          summarizeJdbcUrl(jdbcUrl));
    }
    String username =
        firstNonBlank(values.get("db.username"), values.get("username"), values.get("user"));
    if (username != null) {
      acc.add(
          datasourceDef(
              "datasources.username",
              "Datasource username",
              "Database username configured in " + sourceFile
                  + ". Always masked; never returned raw (read-only).",
              sourceFile,
              "string",
              true),
          username);
    }
    String password = firstNonBlank(values.get("db.password"), values.get("password"));
    if (password != null) {
      acc.add(
          datasourceDef(
              "datasources.password",
              "Datasource password",
              "Database password configured in " + sourceFile
                  + ". Always masked; never returned raw (read-only).",
              sourceFile,
              "string",
              true),
          password);
    }
    String poolSize = firstNonBlank(values.get("maximumPoolSize"), values.get("maxPoolSize"));
    if (poolSize != null) {
      String type = poolSize.matches("[0-9]+") ? "integer" : "string";
      acc.add(
          datasourceDef(
              "datasources.maximumPoolSize",
              "Maximum pool size",
              "Maximum connection pool size configured in " + sourceFile + " (read-only).",
              sourceFile,
              type,
              false),
          poolSize);
    }
    String datasourceName = firstNonBlank(values.get("datasource"), values.get("jndiName"));
    if (datasourceName != null) {
      acc.add(
          datasourceDef(
              "datasources.datasource",
              "Datasource bean/JNDI name",
              "Datasource bean (JNDI) name configured in " + sourceFile + " (read-only).",
              sourceFile,
              "string",
              false),
          datasourceName);
    }
  }

  private static ConfigurationCatalog.Definition datasourceDef(
      String key,
      String displayName,
      String description,
      String sourceFile,
      String dataType,
      boolean secret) {
    return readOnlyDef(
        key,
        displayName,
        description,
        CATEGORY_DATASOURCES,
        sourceFile,
        dataType,
        secret,
        true,
        ConfigurationCatalog.VISIBILITY_ADMIN);
  }

  /**
   * Reduce a JDBC URL to a credential-free summary: subprotocol + host (+ port + database).
   * Userinfo ({@code user:pass@}), credential parameters ({@code password=…}, {@code user=…},
   * …), and all remaining connection properties are stripped, so the result is safe to display
   * to Admin/Designer callers. Unrecognized shapes fall back to the credential-redacted,
   * userinfo-free URL truncated to a bounded length.
   */
  static String summarizeJdbcUrl(String rawUrl) {
    if (rawUrl == null) {
      return null;
    }
    String value = rawUrl.trim();
    if (value.isEmpty()) {
      return value;
    }
    // Userinfo first: quoted/delimited/oracle credentials must be removed whole before the
    // credential-parameter pattern runs (the pattern must never see — and swallow — the
    // authority), then `user=…&password=…` params redact.
    String redacted = sanitizeOracleJdbcCredentials(value);
    redacted = stripJdbcAuthorityUserInfo(redacted);
    // Extract the SQL Server database before credential redaction: an unquoted credential
    // value is consumed through any following ';' properties (fail-closed, round-1 ';' fix),
    // which would otherwise swallow a trailing `;databaseName=…`.
    Matcher sqlServerDatabase = SQLSERVER_DATABASE.matcher(redacted);
    String sqlServerDatabaseName = sqlServerDatabase.find() ? sqlServerDatabase.group(1) : null;
    redacted = CREDENTIAL_PARAM.matcher(redacted).replaceAll("$1=********");

    Matcher authority = JDBC_AUTHORITY_URL.matcher(redacted);
    if (authority.matches()) {
      String subprotocol = authority.group(1).toLowerCase(Locale.ROOT);
      String hostPort = authority.group(2);
      String database = authority.group(3);
      StringBuilder summary = new StringBuilder("jdbc:").append(subprotocol).append("://").append(hostPort);
      if (StringUtils.isNotBlank(database)) {
        String db = database.split("/")[0];
        if (!db.isEmpty()) {
          summary.append("/").append(db);
        }
      }
      if ("sqlserver".equals(subprotocol) && StringUtils.isNotBlank(sqlServerDatabaseName)) {
        summary.append("/").append(sqlServerDatabaseName);
      }
      return summary.toString();
    }

    Matcher oracle = ORACLE_THIN_URL.matcher(redacted);
    if (oracle.matches()) {
      StringBuilder summary = new StringBuilder(oracle.group(1));
      if (StringUtils.isNotBlank(oracle.group(2))) {
        summary.append(":").append(oracle.group(2));
      }
      return summary.toString();
    }

    // Embedded forms (jdbc:h2:file:<path>;PARAMS, jdbc:h2:mem:<name>;PARAMS, jdbc:derby://… is
    // handled by the authority branch above): keep everything before the first ';' parameter
    // separator or '?' query — connection properties can carry credentials/settings.
    int cut = redacted.length();
    int semicolon = redacted.indexOf(';');
    if (semicolon >= 0) {
      cut = Math.min(cut, semicolon);
    }
    int query = redacted.indexOf('?');
    if (query >= 0) {
      cut = Math.min(cut, query);
    }
    String summary = redacted.substring(0, cut);
    return summary.length() > 200 ? summary.substring(0, 200) : summary;
  }

  // ---------------------------------------------------------------------------------------------
  // CMS Jetty datasources (etc/perc-ds.properties + etc/perc-ds.xml, #9236)
  // ---------------------------------------------------------------------------------------------

  /** Load a properties file into a deterministic (key-sorted) ordered map. */
  private static Map<String, String> parseOrderedProperties(Path path) {
    Properties properties = new Properties();
    try (InputStream in = Files.newInputStream(path)) {
      properties.load(in);
    } catch (IOException | RuntimeException e) {
      log.debug("Unable to parse {} for catalog values: {}", path.getFileName(), e.getMessage());
      return Map.of();
    }
    List<String> names = new ArrayList<>(properties.stringPropertyNames());
    Collections.sort(names);
    Map<String, String> values = new LinkedHashMap<>();
    for (String name : names) {
      values.put(name, properties.getProperty(name));
    }
    return values;
  }

  /**
   * Map CMS Jetty {@code perc.ds.<index>.<field>} datasource properties onto read-only Admin
   * entries. Usernames and passwords are secret (masked); the server/URL value is reduced to a
   * credential-free summary.
   */
  private static void addPercDsValues(
      Map<String, String> values, String sourceFile, Accumulator acc) {
    List<String> keys = new ArrayList<>(values.keySet());
    Collections.sort(keys, ReadOnlyConfigDomains::comparePercDsKeys);
    for (String key : keys) {
      Matcher matcher = PERC_DS_KEY.matcher(key);
      if (!matcher.matches()) {
        continue;
      }
      String index = matcher.group(1);
      String field = matcher.group(2);
      String rawValue = values.get(key);
      boolean secret = isPercDsSecretField(field);
      String value = "server".equals(field) ? sanitizeConnectionValue(rawValue) : rawValue;
      acc.add(
          readOnlyDef(
              key,
              percDsDisplayName(index, field),
              "CMS Jetty datasource setting '"
                  + key
                  + "' from "
                  + sourceFile
                  + " (read-only; edit "
                  + sourceFile
                  + " and restart to change).",
              CATEGORY_DATASOURCES,
              sourceFile,
              dataTypeFor(rawValue),
              secret,
              true,
              ConfigurationCatalog.VISIBILITY_ADMIN),
          value);
    }
  }

  /** Deterministic order: datasource index numerically, then a stable field rank. */
  private static int comparePercDsKeys(String left, String right) {
    Matcher l = PERC_DS_KEY.matcher(left);
    Matcher r = PERC_DS_KEY.matcher(right);
    if (!l.matches() || !r.matches()) {
      return left.compareTo(right);
    }
    int byIndex = Integer.compare(Integer.parseInt(l.group(1)), Integer.parseInt(r.group(1)));
    if (byIndex != 0) {
      return byIndex;
    }
    int byRank = Integer.compare(percDsFieldRank(l.group(2)), percDsFieldRank(r.group(2)));
    return byRank != 0 ? byRank : l.group(2).compareTo(r.group(2));
  }

  private static int percDsFieldRank(String field) {
    return switch (field) {
      case "name" -> 0;
      case "driver.name" -> 1;
      case "driver.class" -> 2;
      case "connectiontest" -> 3;
      case "server" -> 4;
      case "uid" -> 5;
      case "pwd" -> 6;
      case "pwd.encrypted" -> 7;
      case "connections.min" -> 8;
      case "connections.max" -> 9;
      case "idle.ms" -> 10;
      default -> 50;
    };
  }

  private static String percDsDisplayName(String index, String field) {
    return switch (field) {
      case "name" -> "Datasource " + index + " name";
      case "driver.name" -> "Datasource " + index + " driver name";
      case "driver.class" -> "Datasource " + index + " driver class";
      case "connectiontest" -> "Datasource " + index + " connection test query";
      case "server" -> "Datasource " + index + " server";
      case "uid" -> "Datasource " + index + " username";
      case "pwd" -> "Datasource " + index + " password";
      case "pwd.encrypted" -> "Datasource " + index + " password encrypted flag";
      case "connections.min" -> "Datasource " + index + " minimum connections";
      case "connections.max" -> "Datasource " + index + " maximum connections";
      case "idle.ms" -> "Datasource " + index + " idle timeout (ms)";
      default -> "Datasource " + index + " " + field;
    };
  }

  /** DB username/password (and any credential-bearing field) are secret; the encrypted flag is not. */
  private static boolean isPercDsSecretField(String field) {
    String normalized = field.toLowerCase(Locale.ROOT);
    if (normalized.equals("uid") || normalized.equals("pwd")) {
      return true;
    }
    if (normalized.equals("pwd.encrypted") || normalized.endsWith(".encrypted")) {
      return false;
    }
    return SECRET_KEY_NAME.matcher(normalized).find();
  }

  /**
   * Reduce a CMS Jetty datasource server/JDBC value to a credential-free form: JDBC URLs get the
   * full credential-free summary (see {@link #summarizeJdbcUrl(String)}); other server strings
   * have authority/credential userinfo removed (including Oracle {@code user/password@host}
   * fragments, quoted credentials resolved by the last {@code @}), credential parameters masked,
   * and connection properties (from the first {@code ;} or {@code ?}) stripped.
   */
  static String sanitizeConnectionValue(String rawValue) {
    if (rawValue == null) {
      return null;
    }
    String value = rawValue.trim();
    if (value.isEmpty()) {
      return value;
    }
    if (value.toLowerCase(Locale.ROOT).startsWith("jdbc:")) {
      return summarizeJdbcUrl(value);
    }
    int propertyCut = firstPropertyDelimiter(value);
    String authorityPart = value.substring(0, propertyCut);
    String suffix = value.substring(propertyCut);
    String redacted = stripServerUserInfo(authorityPart) + suffix;
    redacted = CREDENTIAL_PARAM.matcher(redacted).replaceAll("$1=********");
    String summary = cutConnectionProperties(redacted);
    return summary.length() > 200 ? summary.substring(0, 200) : summary;
  }

  /** Remove inline credentials from an Oracle thin JDBC URL using the last {@code @} delimiter. */
  private static String sanitizeOracleJdbcCredentials(String value) {
    String prefix = "jdbc:oracle:thin:";
    if (!value.regionMatches(true, 0, prefix, 0, prefix.length())) {
      return value;
    }
    String rest = value.substring(prefix.length());
    int at = rest.substring(0, firstPropertyDelimiter(rest)).lastIndexOf('@');
    if (at < 0) {
      return value;
    }
    return value.substring(0, prefix.length()) + "@" + rest.substring(at + 1);
  }

  /** Index of the first {@code ;} or {@code ?} property delimiter (or length when absent). */
  private static int firstPropertyDelimiter(String value) {
    return firstUnquotedDelimiter(value, 0, ";?");
  }

  /**
   * First delimiter character outside single/double quotes and brace-delimited values (so a
   * quoted credential containing {@code ;}/{@code ?}/{@code @} is not split early).
   */
  private static int firstUnquotedDelimiter(String value, int from, String delimiters) {
    char quote = 0;
    int braceDepth = 0;
    for (int i = from; i < value.length(); i++) {
      char c = value.charAt(i);
      if (quote != 0) {
        if (c == quote) {
          quote = 0;
        }
        continue;
      }
      if (c == '"' || c == '\'') {
        quote = c;
      } else if (c == '{') {
        braceDepth++;
      } else if (c == '}') {
        if (braceDepth > 0) {
          braceDepth--;
        }
      } else if (braceDepth == 0 && delimiters.indexOf(c) >= 0) {
        return i;
      }
    }
    return value.length();
  }

  /**
   * Drop authority userinfo from a {@code scheme://user[:pass]@host} URL. The {@code @} boundary
   * is resolved before connection-property delimiters so an unquoted {@code ;} or quoted
   * delimiters inside userinfo cannot split it early; a semicolon-delimited parameter list
   * containing a secret parameter is never mistaken for userinfo.
   */
  private static String stripJdbcAuthorityUserInfo(String value) {
    int scheme = value.indexOf("://");
    if (scheme < 0) {
      return value;
    }
    int authStart = scheme + 3;
    int pathEnd = value.length();
    int slash = firstUnquotedDelimiter(value, authStart, "/");
    if (slash < pathEnd) {
      pathEnd = slash;
    }
    int query = firstUnquotedDelimiter(value, authStart, "?");
    if (query < pathEnd) {
      pathEnd = query;
    }
    int at = value.lastIndexOf('@', pathEnd - 1);
    if (at < authStart) {
      return value;
    }
    String candidate = value.substring(authStart, at);
    if (SECRET_PARAM_NAME.matcher(candidate).find()) {
      return value;
    }
    return value.substring(0, authStart) + value.substring(at + 1);
  }

  /**
   * Drop leading credential userinfo from a non-JDBC datasource server fragment. Handles {@code
   * //user:pass@host}, {@code thin:user/password@host}, {@code user/password@host}, and quoted
   * credentials containing {@code @} (the final {@code @} delimits the host).
   */
  private static String stripServerUserInfo(String value) {
    if (value.startsWith("//")) {
      int at = value.lastIndexOf('@');
      return at >= 0 ? "//" + value.substring(at + 1) : value;
    }
    if (value.regionMatches(true, 0, "thin:", 0, 5)) {
      int at = value.lastIndexOf('@');
      return at >= 0 ? "thin:@" + value.substring(at + 1) : value;
    }
    if (!value.startsWith("@")) {
      int at = value.lastIndexOf('@');
      if (at >= 0) {
        return value.substring(at + 1);
      }
    }
    return value;
  }

  /** Strip connection properties/query parameters from the first {@code ;} or {@code ?}. */
  private static String cutConnectionProperties(String value) {
    return value.substring(0, firstPropertyDelimiter(value)).trim();
  }

  /**
   * Parse Spring/Jetty XML {@code <Property name="perc.ds.<n>.<field>" default="…"/>} elements
   * from {@code perc-ds.xml} as discovery fallback when {@code perc-ds.properties} lacks a key
   * (properties entries are added first and win).
   */
  private static void addPercDsXml(Path path, Accumulator acc) {
    Document doc = parseXmlQuietly(path, SOURCE_PERC_DS_XML, DTD_SAFE_OPTIONS);
    if (doc == null) {
      return;
    }
    Map<String, String> values = new LinkedHashMap<>();
    NodeList properties = doc.getElementsByTagName("Property");
    for (int i = 0; i < properties.getLength(); i++) {
      if (!(properties.item(i) instanceof Element property)) {
        continue;
      }
      String name = StringUtils.trimToNull(property.getAttribute("name"));
      if (name == null || !PERC_DS_KEY.matcher(name).matches()) {
        continue;
      }
      if (!property.hasAttribute("default") && !property.hasAttribute("value")) {
        continue;
      }
      String raw =
          property.hasAttribute("default")
              ? property.getAttribute("default")
              : property.getAttribute("value");
      values.putIfAbsent(name, raw == null ? "" : raw);
    }
    addPercDsValues(values, SOURCE_PERC_DS_XML, acc);
  }

  // ---------------------------------------------------------------------------------------------
  // CMS Jetty HTTP/TLS (etc/installation.properties + etc/perc-ssl.xml, #9236)
  // ---------------------------------------------------------------------------------------------

  /** Add one read-only Admin CMS Jetty setting entry (shared description/visibility contract). */
  private static void addJettySetting(
      Accumulator acc,
      String key,
      String displayName,
      String category,
      String sourceFile,
      String dataType,
      boolean secret,
      String rawValue) {
    acc.add(
        readOnlyDef(
            key,
            displayName,
            "CMS Jetty setting '"
                + key
                + "' from "
                + sourceFile
                + " (read-only; edit "
                + sourceFile
                + " and restart to change).",
            category,
            sourceFile,
            dataType,
            secret || valueLooksCredentialBearing(rawValue),
            true,
            ConfigurationCatalog.VISIBILITY_ADMIN),
        rawValue);
  }

  /** Map a flat key=value properties file onto read-only Admin entries (raw Jetty keys). */
  private static void addFlatProperties(
      Map<String, String> values, String sourceFile, String category, Accumulator acc) {
    for (Map.Entry<String, String> entry : values.entrySet()) {
      String key = StringUtils.trimToNull(entry.getKey());
      if (key == null) {
        continue;
      }
      String rawValue = entry.getValue() == null ? "" : entry.getValue();
      addJettySetting(
          acc,
          key,
          JETTY_DISPLAY_NAMES.getOrDefault(key, key),
          category,
          sourceFile,
          dataTypeFor(rawValue),
          looksSecretKey(key),
          rawValue);
    }
  }

  /**
   * Credential-bearing Jetty/JVM/ini key heuristic: password/passwd/pwd/secret/credential/token/
   * passphrase anywhere in the name, or a bare {@code .key} suffix (shutdown key). Paths such as
   * {@code keyStorePath} are not masked.
   */
  private static boolean looksSecretKey(String key) {
    if (key == null) {
      return false;
    }
    String trimmed = key.trim();
    if (trimmed.isEmpty()) {
      return false;
    }
    String lower = trimmed.toLowerCase(Locale.ROOT);
    return SECRET_KEY_NAME.matcher(trimmed).find()
        || lower.equals("key")
        || lower.endsWith(".key");
  }

  /**
   * True when a value itself embeds credentials (credential parameter such as {@code password=…},
   * URL authority userinfo {@code scheme://user@host}, or Oracle thin inline credentials) so
   * the whole entry must be masked even when its key name looks benign.
   */
  private static boolean valueLooksCredentialBearing(String value) {
    if (StringUtils.isBlank(value)) {
      return false;
    }
    if (CREDENTIAL_PARAM.matcher(value).find()) {
      return true;
    }
    if (URL_USERINFO.matcher(value).find()) {
      return true;
    }
    String prefix = "jdbc:oracle:thin:";
    if (value.regionMatches(true, 0, prefix, 0, prefix.length())) {
      String rest = value.substring(prefix.length());
      return !rest.startsWith("@") && rest.contains("@");
    }
    return false;
  }

  /** Scheme URL with authority userinfo ({@code scheme://user[:pass]@host}). */
  private static final Pattern URL_USERINFO =
      Pattern.compile("(?i)[a-z][a-z0-9+.-]*://[^/\\s@]+@");

  /**
   * Extract TLS protocol/cipher lists and Jetty properties from {@code perc-ssl.xml}: {@code
   * <Set name="IncludeCipherSuites"><Array><Item>…}} becomes {@code perc-ssl.includeCipherSuites}
   * (comma-joined list), direct-text {@code <Set>} values become {@code perc-ssl.<setName>}, and
   * nested {@code <Property name=… default=…/>} values keep their Jetty property name.
   */
  private static void addPercSslXml(Path path, Accumulator acc) {
    Document doc = parseXmlQuietly(path, SOURCE_PERC_SSL_XML, DTD_SAFE_OPTIONS);
    if (doc == null) {
      return;
    }
    NodeList sets = doc.getElementsByTagName("Set");
    for (int i = 0; i < sets.getLength(); i++) {
      if (sets.item(i) instanceof Element set) {
        addPercSslSet(set, acc);
      }
    }
    NodeList properties = doc.getElementsByTagName("Property");
    for (int i = 0; i < properties.getLength(); i++) {
      if (properties.item(i) instanceof Element property) {
        addPercSslProperty(property, acc);
      }
    }
  }

  private static void addPercSslSet(Element set, Accumulator acc) {
    String name = StringUtils.trimToNull(set.getAttribute("name"));
    if (name == null) {
      return;
    }
    List<String> items = arrayItems(set);
    if (!items.isEmpty()) {
      String key = "perc-ssl." + lowerFirst(name);
      addJettySetting(
          acc,
          key,
          JETTY_DISPLAY_NAMES.getOrDefault(key, name),
          CATEGORY_HTTP_TLS,
          SOURCE_PERC_SSL_XML,
          "list",
          looksSecretKey(name),
          String.join(",", items));
      return;
    }
    if (hasElementChild(set)) {
      return; // Nested <Property> values are handled by addPercSslProperty.
    }
    String text = StringUtils.trimToNull(set.getTextContent());
    if (text != null) {
      String key = "perc-ssl." + lowerFirst(name);
      addJettySetting(
          acc,
          key,
          JETTY_DISPLAY_NAMES.getOrDefault(key, name),
          CATEGORY_HTTP_TLS,
          SOURCE_PERC_SSL_XML,
          dataTypeFor(text),
          looksSecretKey(name),
          text);
    }
  }

  private static void addPercSslProperty(Element property, Accumulator acc) {
    String name = StringUtils.trimToNull(property.getAttribute("name"));
    if (name == null) {
      return;
    }
    String value;
    if (property.hasAttribute("default")) {
      value = property.getAttribute("default");
    } else if (property.hasAttribute("value")) {
      value = property.getAttribute("value");
    } else {
      value = StringUtils.trimToNull(property.getTextContent());
    }
    if (value == null) {
      return;
    }
    addJettySetting(
        acc,
        name,
        JETTY_DISPLAY_NAMES.getOrDefault(name, name),
        CATEGORY_HTTP_TLS,
        SOURCE_PERC_SSL_XML,
        dataTypeFor(value),
        looksSecretKey(name),
        value);
  }

  private static List<String> arrayItems(Element set) {
    List<String> items = new ArrayList<>();
    for (Node node = set.getFirstChild(); node != null; node = node.getNextSibling()) {
      if (!(node instanceof Element child) || !"Array".equals(child.getTagName())) {
        continue;
      }
      NodeList itemNodes = child.getElementsByTagName("Item");
      for (int i = 0; i < itemNodes.getLength(); i++) {
        String text = StringUtils.trimToNull(itemNodes.item(i).getTextContent());
        if (text != null) {
          items.add(text);
        }
      }
    }
    return items;
  }

  private static boolean hasElementChild(Element element) {
    for (Node node = element.getFirstChild(); node != null; node = node.getNextSibling()) {
      if (node instanceof Element) {
        return true;
      }
    }
    return false;
  }

  private static String lowerFirst(String value) {
    if (value == null || value.isEmpty()) {
      return value;
    }
    return Character.toLowerCase(value.charAt(0)) + value.substring(1);
  }

  // ---------------------------------------------------------------------------------------------
  // CMS Jetty start.d ini files (jvm.ini / perc.ini / shutdown.ini, #9236)
  // ---------------------------------------------------------------------------------------------

  /**
   * Parse {@code start.d/jvm.ini}: {@code -Xms}/{@code -Xmx} heap sizes, {@code -Dname=value}
   * system properties ({@code jvm.system.<name>}; credential-looking names masked), and other
   * JVM flags ({@code jvm.flag.<n>} in file order). {@code --module}/{@code --exec} directives
   * and comments are ignored.
   */
  private static void addJvmIni(List<Path> paths, Accumulator acc) {
    Map<String, ConfigurationCatalog.Definition> defs = new LinkedHashMap<>();
    Map<String, String> values = new LinkedHashMap<>();
    int flagIndex = 0;
    for (Path path : paths) {
      if (!isRegular(path)) {
        continue;
      }
      for (String line : readIniLines(path)) {
        if (line.startsWith("-Xms") && line.length() > 4) {
          putJvmEntry(defs, values, "jvm.xms", line.substring(4).trim(), "string", false);
        } else if (line.startsWith("-Xmx") && line.length() > 4) {
          putJvmEntry(defs, values, "jvm.xmx", line.substring(4).trim(), "string", false);
        } else if (line.startsWith("-D")) {
          addJvmSystemProperty(defs, values, line);
        } else if (line.startsWith("-")) {
          flagIndex++;
          addJvmFlag(defs, values, flagIndex, line);
        }
      }
    }
    for (Map.Entry<String, ConfigurationCatalog.Definition> entry : defs.entrySet()) {
      acc.add(entry.getValue(), values.get(entry.getKey()));
    }
  }

  private static void putJvmEntry(
      Map<String, ConfigurationCatalog.Definition> defs,
      Map<String, String> values,
      String key,
      String value,
      String dataType,
      boolean secret) {
    String display = JETTY_DISPLAY_NAMES.getOrDefault(key, "JVM setting '" + key + "'");
    defs.put(
        key,
        readOnlyDef(
            key,
            display,
            "JVM setting '"
                + key
                + "' from "
                + SOURCE_JVM_INI
                + " (read-only; edit "
                + SOURCE_JVM_INI
                + " and restart to change).",
            CATEGORY_JVM,
            SOURCE_JVM_INI,
            dataType,
            secret,
            true,
            ConfigurationCatalog.VISIBILITY_ADMIN));
    values.put(key, value);
  }

  private static void addJvmSystemProperty(
      Map<String, ConfigurationCatalog.Definition> defs,
      Map<String, String> values,
      String line) {
    String rest = line.substring(2);
    int eq = rest.indexOf('=');
    String propName = (eq >= 0 ? rest.substring(0, eq) : rest).trim();
    if (propName.isEmpty()) {
      return;
    }
    String propValue = eq >= 0 ? rest.substring(eq + 1).trim() : "";
    String key = "jvm.system." + propName;
    defs.put(
        key,
        readOnlyDef(
            key,
            JETTY_DISPLAY_NAMES.getOrDefault(key, "JVM system property: " + propName),
            "JVM system property '"
                + propName
                + "' from "
                + SOURCE_JVM_INI
                + " (read-only; edit "
                + SOURCE_JVM_INI
                + " and restart to change).",
            CATEGORY_JVM,
            SOURCE_JVM_INI,
            dataTypeFor(propValue),
            looksSecretKey(propName) || valueLooksCredentialBearing(propValue),
            true,
            ConfigurationCatalog.VISIBILITY_ADMIN));
    values.put(key, propValue);
  }

  private static void addJvmFlag(
      Map<String, ConfigurationCatalog.Definition> defs,
      Map<String, String> values,
      int flagIndex,
      String line) {
    String key = "jvm.flag." + flagIndex;
    String token = flagToken(line);
    defs.put(
        key,
        readOnlyDef(
            key,
            "JVM option " + flagIndex + " (" + token + ")",
            "JVM option '"
                + token
                + "' from "
                + SOURCE_JVM_INI
                + " (read-only; edit "
                + SOURCE_JVM_INI
                + " and restart to change).",
            CATEGORY_JVM,
            SOURCE_JVM_INI,
            "string",
            SECRET_KEY_NAME.matcher(line).find() || valueLooksCredentialBearing(line),
            true,
            ConfigurationCatalog.VISIBILITY_ADMIN));
    values.put(key, line);
  }

  /** Best-effort flag token for a display label (text before any '=' or ':'). */
  private static String flagToken(String flag) {
    String token = flag;
    int eq = token.indexOf('=');
    if (eq > 0) {
      token = token.substring(0, eq);
    }
    return token.length() > 60 ? token.substring(0, 60) : token;
  }

  /**
   * Parse a simple {@code start.d/*.ini} key=value file (perc.ini, shutdown.ini): comments and
   * {@code --} directives are ignored, duplicate keys within the file use Jetty's last-value
   * precedence, and each property becomes a read-only Admin entry with its Jetty property name as
   * the catalog key.
   */
  private static void addIniFile(
      List<Path> paths, String sourceFile, String category, Accumulator acc) {
    Map<String, String> values = new LinkedHashMap<>();
    for (Path path : paths) {
      if (!isRegular(path)) {
        continue;
      }
      for (String line : readIniLines(path)) {
        int eq = line.indexOf('=');
        if (eq <= 0) {
          continue;
        }
        String key = line.substring(0, eq).trim();
        if (!key.isEmpty()) {
          values.put(key, line.substring(eq + 1).trim());
        }
      }
    }
    for (Map.Entry<String, String> entry : values.entrySet()) {
      String key = entry.getKey();
      String value = entry.getValue();
      addJettySetting(
          acc,
          key,
          JETTY_DISPLAY_NAMES.getOrDefault(key, key),
          category,
          sourceFile,
          dataTypeFor(value),
          looksSecretKey(key),
          value);
    }
  }

  /**
   * Read a start.d ini file: skip blank lines, {@code #} comment lines, and {@code --} module
   * directives. Hash characters inside a value (URLs/fragments, paths) are preserved verbatim.
   */
  private static List<String> readIniLines(Path path) {
    try {
      List<String> lines = new ArrayList<>();
      for (String raw : Files.readAllLines(path, StandardCharsets.UTF_8)) {
        String line = raw.trim();
        if (line.isEmpty() || line.startsWith("#") || line.startsWith("--")) {
          continue;
        }
        lines.add(line);
      }
      return lines;
    } catch (IOException | RuntimeException e) {
      log.debug("Unable to read {} for read-only catalog discovery: {}", path.getFileName(), e.getMessage());
      return List.of();
    }
  }

  /** Infer a catalog data type from a raw value (boolean/integer/string). */
  private static String dataTypeFor(String rawValue) {
    if (rawValue == null) {
      return "string";
    }
    String value = rawValue.trim();
    if (value.matches("-?\\d+")) {
      return "integer";
    }
    if (value.equalsIgnoreCase("true") || value.equalsIgnoreCase("false")) {
      return "boolean";
    }
    return "string";
  }

  // ---------------------------------------------------------------------------------------------
  // Outbound security & publishing domains (#9237): allowed/blocked URL globs, proxy, delivery
  // ---------------------------------------------------------------------------------------------

  /**
   * Discover active patterns from one SSRF URL list file, mirroring {@code URLListFileLoader}
   * semantics: blank lines, {@code #} comments, and a lone {@code *} are ignored. Each active
   * pattern becomes one indexed read-only entry with any authority userinfo stripped.
   */
  private static void addUrlListPatterns(
      Path path, String sourceFile, String keyPrefix, Accumulator acc) {
    List<String> patterns = new ArrayList<>();
    try (BufferedReader reader = Files.newBufferedReader(path, StandardCharsets.UTF_8)) {
      String line;
      while ((line = reader.readLine()) != null) {
        String trimmed = line.trim();
        if (trimmed.isEmpty() || trimmed.startsWith("#") || "*".equals(trimmed)) {
          continue;
        }
        patterns.add(sanitizeUrlPattern(trimmed));
      }
    } catch (IOException e) {
      log.debug("Unable to parse {} for catalog values: {}", sourceFile, e.getMessage());
      return;
    }
    String kind = "allowedUrls".equals(keyPrefix) ? "allowed" : "blocked";
    for (int i = 0; i < patterns.size(); i++) {
      acc.add(
          readOnlyDef(
              "outbound." + keyPrefix + ".pattern." + i,
              (kind.equals("allowed") ? "Allowed" : "Blocked")
                  + " outbound URL pattern "
                  + (i + 1),
              "Outbound URL glob #"
                  + (i + 1)
                  + " in "
                  + sourceFile
                  + " ("
                  + kind
                  + " outbound URLs are matched against this pattern; read-only — edit "
                  + sourceFile
                  + " and restart the server to change).",
              CATEGORY_OUTBOUND,
              sourceFile,
              "string",
              false,
              true,
              ConfigurationCatalog.VISIBILITY_ADMIN),
          patterns.get(i));
    }
  }

  /**
   * One parameter occurrence at a query boundary ({@code ?}, {@code &}, or {@code ;}):
   * boundary + complete parameter name (any run without whitespace/query separators or {@code
   * =}, so bracketed names such as {@code credentials[password]} and {@code token[]} are
   * captured whole) + separator. The value is scanned separately (see {@link
   * #sanitizeUrlPattern}) because credential values must be consumed whole while
   * non-credential values must stop at a nested {@code ?} so nested parameters are rescanned.
   */
  private static final Pattern URL_PARAM =
      Pattern.compile("([?;&])\\s*([^\\s?;&=]+)\\s*[:=]\\s*");

  /**
   * Strong credential parameter names (case-insensitive) redacted by {@link #sanitizeUrlPattern}:
   * a substring match is deliberate for these long, unambiguous words (so {@code _token}, {@code
   * 1password}, and {@code credentials[password]} stay classified). The shorter {@code key}/
   * {@code sig}/{@code X-Amz-Signature} names are NOT added here — substring matching them would
   * over-match unrelated parameters ({@code monkey}, {@code keyboard}, {@code signal}); they are
   * classified by exact token/compact-name matching in {@link #isCredentialParamName(String)}.
   */
  private static final Pattern CREDENTIAL_PARAM_NAME =
      Pattern.compile(
          "(?i)(password|passwd|pwd|user|username|token|secret|access[-_]?key|api[-_]?key|authorization)");

  /** Compact (alphanumeric-only, lowercased) exact credential names beyond the strong words. */
  private static final Set<String> EXACT_CREDENTIAL_COMPACT_NAMES =
      Set.of(
          "key",
          "sig",
          "signature",
          "apikey",
          "accesskey",
          "privatekey",
          "signingkey",
          "xamzsignature");

  /**
   * Classify a percent-decoded parameter name as credential-bearing. Strong names match as
   * substrings (see {@link #CREDENTIAL_PARAM_NAME}); {@code key}/{@code sig}/{@code signature}
   * match only as a whole token (split on non-alphanumeric separators, so {@code _key}, {@code
   * api-key}, {@code key[]}, and {@code X-Amz-Signature} qualify but {@code monkey}, {@code
   * keyboard}, {@code signal}, and {@code keyStore} do not) or as a whole compact name (so
   * {@code apiKey}, {@code accessKey}, and {@code XAmzSignature} qualify). Leading digits are
   * ignored ({@code 1key}), mirroring the digit-led handling for strong names. Case-insensitive;
   * callers percent-decode first, so {@code %6bey}/{@code %73ig} qualify too.
   */
  private static boolean isCredentialParamName(String decodedName) {
    if (CREDENTIAL_PARAM_NAME.matcher(decodedName).find()) {
      return true;
    }
    String lower = decodedName.toLowerCase(Locale.ROOT);
    StringBuilder compact = new StringBuilder(lower.length());
    for (int i = 0; i < lower.length(); i++) {
      char c = lower.charAt(i);
      if (Character.isLetterOrDigit(c)) {
        compact.append(c);
      }
    }
    if (EXACT_CREDENTIAL_COMPACT_NAMES.contains(stripLeadingDigits(compact.toString()))) {
      return true;
    }
    for (String token : lower.split("[^a-z0-9]+")) {
      String stripped = stripLeadingDigits(token);
      if (stripped.equals("key") || stripped.equals("sig") || stripped.equals("signature")) {
        return true;
      }
    }
    return false;
  }

  /** Drop leading digits so digit-led names ({@code 1password}, {@code 1key}) classify whole. */
  private static String stripLeadingDigits(String value) {
    int i = 0;
    while (i < value.length() && Character.isDigit(value.charAt(i))) {
      i++;
    }
    return value.substring(i);
  }

  /**
   * Strip authority userinfo ({@code scheme://user[:pass]@host}) and redact credential
   * parameters from an outbound URL pattern or delivery connection URL, so a pattern can never
   * carry raw credentials into the catalog. Parameter names are percent-decoded before
   * classification, so encoded ({@code %74oken}), underscore/digit-led ({@code _token}), and
   * bracketed ({@code credentials[password]}) names cannot smuggle a value through ({@code
   * #9237} Codex P2 rounds 1–4). Credential values are consumed whole (glob/query characters
   * included) until a real delimiter — {@code &}, {@code #} (fragment start), whitespace, or
   * end — never at a literal {@code ;} or {@code ?} inside the value, so {@code
   * ?password=alpha;bravo&x=1} redacts to {@code ?password=********&x=1} instead of leaking
   * {@code ;bravo} (Codex P2, round 5). A {@code Bearer}/{@code Basic} scheme prefix on a
   * credential value likewise consumes the following token, whose characters may themselves
   * contain {@code ;}. Non-credential values stop at {@code ;} (so a following {@code
   * ;password=…} is rescanned and redacted), at a nested {@code ?} (nested parameters are
   * rescanned), and at {@code #}. All other text passes through unchanged. Bare {@code key}/
   * {@code sig}/{@code X-Amz-Signature} parameters are credential names too (Codex P2, #9267
   * round 6), classified by exact token/compact-name matching — see {@link
   * #isCredentialParamName(String)} — so {@code monkey}/{@code keyboard}/{@code signal} pass
   * through verbatim.
   */
  static String sanitizeUrlPattern(String raw) {
    if (raw == null) {
      return null;
    }
    String value = AUTHORITY_USERINFO.matcher(raw.trim()).replaceAll("$1");
    Matcher params = URL_PARAM.matcher(value);
    StringBuilder out = new StringBuilder();
    int copiedUntil = 0;
    while (params.find()) {
      String decodedName = percentDecode(params.group(2));
      boolean credential = isCredentialParamName(decodedName);
      int valueStart = params.end();
      // A Bearer/Basic scheme prefix puts the actual credential after whitespace ("Bearer
      // <token>"); whitespace there must not terminate the redaction before the token.
      int valueEnd = credential ? skipAuthScheme(value, valueStart) : valueStart;
      while (valueEnd < value.length()) {
        char c = value.charAt(valueEnd);
        // Real delimiters for every value: '&' starts the next parameter and '#' starts the
        // fragment (preserved verbatim after the redacted/passed-through value).
        if (c == '&' || c == '#' || Character.isWhitespace(c)) {
          break;
        }
        // ';' is a parameter separator only between parameters: a non-credential value stops
        // there so `;password=…` is rescanned, but inside a credential value a literal ';'
        // (valid in a query value) must be consumed whole — stopping there leaked the
        // credential suffix (`?password=alpha;bravo&x=1` -> `?password=********;bravo&x=1`).
        if (c == ';' && !credential) {
          break;
        }
        if (c == '?' && !credential) {
          break; // Nested query: stop so the nested parameter is rescanned next iteration.
        }
        valueEnd++;
      }
      out.append(value, copiedUntil, params.start());
      if (credential) {
        out.append(params.group(1)).append(decodedName).append('=').append("********");
      } else {
        // Non-credential parameters (and their original separator/spacing) pass through verbatim.
        out.append(value, params.start(), valueEnd);
      }
      copiedUntil = valueEnd;
      // Resume after the consumed value; a nested '?' that stopped a non-credential value
      // remains available as the next parameter boundary.
      params.region(Math.max(valueEnd, params.end()), value.length());
    }
    out.append(value.substring(copiedUntil));
    return out.toString();
  }

  /**
   * If a credential value starts with a {@code Bearer}/{@code Basic} auth scheme followed by
   * whitespace, return the index of the token after the scheme; otherwise return {@code start}
   * unchanged. The scheme word itself is part of the consumed credential value, so callers
   * replace from {@code start} regardless — this only extends consumption past the scheme's
   * separating whitespace.
   */
  private static int skipAuthScheme(String value, int start) {
    for (String scheme : new String[] {"Bearer", "Basic"}) {
      if (value.regionMatches(true, start, scheme, 0, scheme.length())) {
        int afterScheme = start + scheme.length();
        if (afterScheme < value.length() && Character.isWhitespace(value.charAt(afterScheme))) {
          int tokenStart = afterScheme;
          while (tokenStart < value.length()
              && Character.isWhitespace(value.charAt(tokenStart))) {
            tokenStart++;
          }
          return tokenStart;
        }
      }
    }
    return start;
  }

  /** Decode {@code %XX} escapes in a parameter name (invalid escapes are left as-is). */
  private static String percentDecode(String name) {
    StringBuilder out = new StringBuilder(name.length());
    for (int i = 0; i < name.length(); i++) {
      char c = name.charAt(i);
      if (c == '%' && i + 2 < name.length()) {
        int hi = Character.digit(name.charAt(i + 1), 16);
        int lo = Character.digit(name.charAt(i + 2), 16);
        if (hi >= 0 && lo >= 0) {
          out.append((char) ((hi << 4) + lo));
          i += 2;
          continue;
        }
      }
      out.append(c);
    }
    return out.toString();
  }

  private static void parseProxyConfig(Path path, Accumulator acc) {
    Document doc = parseXmlQuietly(path, SOURCE_PROXY_CONFIG);
    if (doc == null) {
      return;
    }
    NodeList configs = doc.getElementsByTagName("ProxyConfig");
    for (int i = 0; i < configs.getLength(); i++) {
      if (!(configs.item(i) instanceof Element config)) {
        continue;
      }
      String prefix = "proxy.config." + i;
      String label = "Proxy configuration " + (i + 1);
      addOutboundField(
          acc,
          prefix + ".host",
          label + " host",
          "Outbound proxy host in proxy-config.xml (read-only — edit proxy-config.xml and"
              + " restart the server to change).",
          SOURCE_PROXY_CONFIG,
          "string",
          false,
          childText(config, "host"));
      String port = childText(config, "port");
      addOutboundField(
          acc,
          prefix + ".port",
          label + " port",
          "Outbound proxy port in proxy-config.xml (read-only).",
          SOURCE_PROXY_CONFIG,
          port != null && port.matches("[0-9]+") ? "integer" : "string",
          false,
          port);
      addOutboundField(
          acc,
          prefix + ".user",
          label + " user",
          "Username for the outbound proxy in proxy-config.xml. Always masked; never returned"
              + " raw (read-only).",
          SOURCE_PROXY_CONFIG,
          "string",
          true,
          childText(config, "user"));
      addOutboundField(
          acc,
          prefix + ".password",
          label + " password",
          "Password for the outbound proxy in proxy-config.xml. Always masked; never returned"
              + " raw (read-only).",
          SOURCE_PROXY_CONFIG,
          "string",
          true,
          childText(config, "password"));
      List<String> protocols = descendantTextList(config, "protocol");
      if (!protocols.isEmpty()) {
        addOutboundField(
            acc,
            prefix + ".protocols",
            label + " protocols",
            "Schemes routed through this outbound proxy in proxy-config.xml (read-only).",
            SOURCE_PROXY_CONFIG,
            "string",
            false,
            String.join(", ", protocols));
      }
    }
  }

  private static void parseDeliveryServers(Path path, Accumulator acc) {
    Document doc = parseXmlQuietly(path, SOURCE_DELIVERY_SERVERS);
    if (doc == null) {
      return;
    }
    NodeList servers = doc.getElementsByTagName("DeliveryServer");
    for (int i = 0; i < servers.getLength(); i++) {
      if (!(servers.item(i) instanceof Element server)) {
        continue;
      }
      String type = childText(server, "server-type");
      String prefix = "delivery.server." + i;
      String label =
          type != null ? "Delivery server (" + type + ")" : "Delivery server " + (i + 1);
      addOutboundField(
          acc,
          prefix + ".serverType",
          label + " type",
          "Type of this delivery server in delivery-servers.xml (production, staging, "
              + "license, …; read-only).",
          SOURCE_DELIVERY_SERVERS,
          "string",
          false,
          type,
          CATEGORY_PUBLISHING);
      String connectionUrl = childText(server, "connection-url");
      addOutboundField(
          acc,
          prefix + ".connectionUrl",
          label + " connection URL",
          "Connection URL for this delivery server in delivery-servers.xml (any authority "
              + "userinfo is stripped; read-only).",
          SOURCE_DELIVERY_SERVERS,
          "string",
          false,
          connectionUrl,
          CATEGORY_PUBLISHING,
          true);
      String adminUrl = childText(server, "admin-connection-url");
      addOutboundField(
          acc,
          prefix + ".adminConnectionUrl",
          label + " admin connection URL",
          "Admin connection URL for this delivery server in delivery-servers.xml (any authority "
              + "userinfo is stripped; read-only).",
          SOURCE_DELIVERY_SERVERS,
          "string",
          false,
          adminUrl,
          CATEGORY_PUBLISHING,
          true);
      addOutboundField(
          acc,
          prefix + ".user",
          label + " user",
          "Username for this delivery server in delivery-servers.xml. Always masked; never"
              + " returned raw (read-only).",
          SOURCE_DELIVERY_SERVERS,
          "string",
          true,
          childText(server, "user"),
          CATEGORY_PUBLISHING);
      addOutboundField(
          acc,
          prefix + ".password",
          label + " password",
          "Password for this delivery server in delivery-servers.xml. Always masked; never"
              + " returned raw (read-only).",
          SOURCE_DELIVERY_SERVERS,
          "string",
          true,
          childText(server, "password"),
          CATEGORY_PUBLISHING);
      String selfSigned = childText(server, "allow-self-signed-certificate");
      addOutboundField(
          acc,
          prefix + ".allowSelfSignedCertificate",
          label + " allow self-signed certificate",
          "Whether delivery to this server may use a self-signed TLS certificate"
              + " (delivery-servers.xml; read-only).",
          SOURCE_DELIVERY_SERVERS,
          "boolean",
          false,
          selfSigned,
          CATEGORY_PUBLISHING);
      List<String> services = descendantTextList(server, "service");
      if (!services.isEmpty()) {
        addOutboundField(
            acc,
            prefix + ".availableServices",
            label + " available services",
            "Services available on this delivery server in delivery-servers.xml (read-only).",
            SOURCE_DELIVERY_SERVERS,
            "string",
            false,
            String.join(", ", services),
            CATEGORY_PUBLISHING);
      }
    }
  }

  private static void addOutboundField(
      Accumulator acc,
      String key,
      String displayName,
      String description,
      String sourceFile,
      String dataType,
      boolean secret,
      String value) {
    addOutboundField(
        acc, key, displayName, description, sourceFile, dataType, secret, value,
        CATEGORY_OUTBOUND, false);
  }

  private static void addOutboundField(
      Accumulator acc,
      String key,
      String displayName,
      String description,
      String sourceFile,
      String dataType,
      boolean secret,
      String value,
      String category) {
    addOutboundField(
        acc, key, displayName, description, sourceFile, dataType, secret, value, category, false);
  }

  private static void addOutboundField(
      Accumulator acc,
      String key,
      String displayName,
      String description,
      String sourceFile,
      String dataType,
      boolean secret,
      String value,
      String category,
      boolean sanitizeUrl) {
    String trimmed = StringUtils.trimToNull(value);
    if (trimmed == null) {
      return;
    }
    acc.add(
        readOnlyDef(
            key,
            displayName,
            description,
            category,
            sourceFile,
            dataType,
            secret,
            true,
            ConfigurationCatalog.VISIBILITY_ADMIN),
        sanitizeUrl ? sanitizeUrlPattern(trimmed) : trimmed);
  }

  /** Text of the first direct child element with the given tag, or {@code null} when absent. */
  private static String childText(Element parent, String tag) {
    NodeList children = parent.getChildNodes();
    for (int i = 0; i < children.getLength(); i++) {
      Node child = children.item(i);
      if (child instanceof Element element && tag.equals(child.getNodeName())) {
        return StringUtils.trimToNull(element.getTextContent());
      }
    }
    return null;
  }

  /** Trimmed texts of every descendant element with the given tag (document order). */
  private static List<String> descendantTextList(Element parent, String tag) {
    List<String> values = new ArrayList<>();
    NodeList nodes = parent.getElementsByTagName(tag);
    for (int i = 0; i < nodes.getLength(); i++) {
      String text = StringUtils.trimToNull(nodes.item(i).getTextContent());
      if (text != null) {
        values.add(text);
      }
    }
    return values;
  }


  // ---------------------------------------------------------------------------------------------
  // Production path resolution (portable Path joins only)
  // ---------------------------------------------------------------------------------------------

  private static List<Path> log4j2Candidates() {
    List<Path> candidates = new ArrayList<>();
    String configured = null;
    try {
      configured = System.getProperty("log4j.configurationFile");
    } catch (RuntimeException ignored) {
      // No security-manager property access in this context; fall through to layout candidates.
    }
    if (StringUtils.isNotBlank(configured)) {
      for (String token : configured.split(",")) {
        String candidate = token.trim();
        if (candidate.isEmpty()) {
          continue;
        }
        try {
          candidates.add(
              candidate.toLowerCase(Locale.ROOT).startsWith("file:")
                  ? Path.of(URI.create(candidate))
                  : Path.of(candidate));
        } catch (RuntimeException e) {
          log.debug("Ignoring unparseable log4j.configurationFile entry '{}': {}", candidate, e.getMessage());
        }
      }
    }
    addLayoutCandidates(candidates, "log4j2.xml", true);
    return candidates;
  }

  private static List<Path> datasourcePropertiesCandidates() {
    List<Path> candidates = new ArrayList<>();
    addLayoutCandidates(candidates, SOURCE_DATASOURCES_PROPERTIES, false);
    return candidates;
  }

  private static List<Path> datasourceXmlCandidates() {
    List<Path> candidates = new ArrayList<>();
    addLayoutCandidates(candidates, SOURCE_DATASOURCES_XML, false);
    return candidates;
  }

  /**
   * Append the deployed-layout candidates for one CMS Jetty file: {@code <jettyBase>/<dir>/<file>}
   * under the Jetty base candidates. Each segment is resolved separately so no OS-specific
   * separator is hardcoded.
   */
  private static List<Path> jettyCandidates(String fileName, String dir) {
    List<Path> candidates = new ArrayList<>();
    for (Path base : jettyBaseCandidates()) {
      candidates.add(base.resolve(dir).resolve(fileName));
    }
    return candidates;
  }

  /**
   * Candidate CMS Jetty base/defaults directories in override-precedence order: the {@code
   * jetty.base} system property, {@code <rxDir>/jetty/base}, the {@code jetty_perc_defaults}
   * system property (StartJetty includes the defaults dir), {@code <rxDir>/jetty/defaults}, and
   * as a last-resort layout {@code <rxDir>} itself. Base overrides win over shipped defaults.
   */
  private static List<Path> jettyBaseCandidates() {
    List<Path> bases = new ArrayList<>();
    try {
      String jettyBase = System.getProperty("jetty.base");
      if (StringUtils.isNotBlank(jettyBase)) {
        bases.add(Path.of(jettyBase));
      }
    } catch (RuntimeException ignored) {
      // Property access unavailable; the rx-dir candidates below still apply.
    }
    Path rxDir = null;
    try {
      rxDir = PSServer.getRxDir().toPath();
      bases.add(rxDir.resolve("jetty").resolve("base"));
    } catch (RuntimeException e) {
      log.debug("Unable to resolve rx deploy dir for CMS Jetty config discovery: {}", e.getMessage());
    }
    try {
      String jettyDefaults = System.getProperty("jetty_perc_defaults");
      if (StringUtils.isNotBlank(jettyDefaults)) {
        bases.add(Path.of(jettyDefaults));
      }
    } catch (RuntimeException ignored) {
      // Property access unavailable; the rx-dir defaults candidate below still applies.
    }
    if (rxDir != null) {
      bases.add(rxDir.resolve("jetty").resolve("defaults"));
      bases.add(rxDir);
    }
    return bases;
  }

  /**
   * Candidates for one outbound config file under {@code rxconfig/<subdir>/} at the install
   * root: the {@code rxdeploydir} property root (the same resolution {@code URLListFileLoader}
   * uses for the Server URL lists), the {@link PSServer} rx dir, and the Jetty base. Each
   * segment is resolved separately so no OS-specific separator is hardcoded.
   */
  private static List<Path> outboundCandidates(String subdir, String fileName) {
    List<Path> candidates = new ArrayList<>();
    for (Path root : installRoots()) {
      candidates.add(root.resolve("rxconfig").resolve(subdir).resolve(fileName));
    }
    return candidates;
  }

  private static List<Path> installRoots() {
    List<Path> roots = new ArrayList<>();
    try {
      String rxDeployDir = System.getProperty("rxdeploydir");
      if (StringUtils.isNotBlank(rxDeployDir)) {
        roots.add(Path.of(rxDeployDir.trim()));
      }
    } catch (RuntimeException ignored) {
      // Property access unavailable; the PSServer rx-dir candidate below still applies.
    }
    try {
      Path rxDir = PSServer.getRxDir().toPath();
      if (!roots.contains(rxDir)) {
        roots.add(rxDir);
      }
    } catch (RuntimeException e) {
      log.debug("Unable to resolve rx deploy dir for read-only config discovery: {}", e.getMessage());
    }
    for (Path base : baseCandidates()) {
      if (!roots.contains(base)) {
        roots.add(base);
      }
    }
    return roots;
  }


  /**
   * Append the deployed-layout candidates for one file: under the Jetty {@code jetty.base}, the
   * rx deploy dir, and {@code <rxDir>/jetty/base}. For {@code log4j2.xml} the layouts are
   * {@code resources/} (where the deployed perc-logging module actually lands on the server
   * classpath) and {@code modules/perc-logging/resources/} (the module-tree layout); for
   * datasources it is {@code conf/perc/}. Each segment is resolved separately so no OS-specific
   * separator is hardcoded.
   */
  private static void addLayoutCandidates(List<Path> candidates, String fileName, boolean loggingLayout) {
    for (Path base : baseCandidates()) {
      if (loggingLayout) {
        candidates.add(base.resolve("resources").resolve(fileName));
        candidates.add(
            base.resolve("modules").resolve("perc-logging").resolve("resources").resolve(fileName));
      } else {
        candidates.add(base.resolve("conf").resolve("perc").resolve(fileName));
      }
    }
  }

  private static List<Path> baseCandidates() {
    List<Path> bases = new ArrayList<>();
    try {
      String jettyBase = System.getProperty("jetty.base");
      if (StringUtils.isNotBlank(jettyBase)) {
        bases.add(Path.of(jettyBase));
      }
    } catch (RuntimeException ignored) {
      // Property access unavailable; the rx-dir candidates below still apply.
    }
    try {
      Path rxDir = PSServer.getRxDir().toPath();
      bases.add(rxDir);
      bases.add(rxDir.resolve("jetty").resolve("base"));
    } catch (RuntimeException e) {
      log.debug("Unable to resolve rx deploy dir for read-only config discovery: {}", e.getMessage());
    }
    return bases;
  }

  private static Path firstExistingFile(List<Path> candidates) {
    for (Path candidate : candidates) {
      if (candidate != null && Files.isRegularFile(candidate)) {
        return candidate;
      }
    }
    return null;
  }

  // ---------------------------------------------------------------------------------------------
  // XXE-safe XML parsing (shared posture with ConfigurationCatalogAdaptor.parseXml)
  // ---------------------------------------------------------------------------------------------

  /**
   * Parse one XML file with the secured builder. Returns {@code null} (and logs at debug) when
   * the file is malformed or entity-bearing — the secured factory rejects DOCTYPE/entity
   * expansion, so XXE payloads are refused rather than resolved.
   */
  private static Document parseXmlQuietly(Path path, String sourceLabel) {
    return parseXmlQuietly(path, sourceLabel, PSXmlSecurityOptions.secure());
  }

  /**
   * Parse one XML file with the secured builder using the given options. Returns {@code null}
   * (and logs at debug) when the file is malformed or the secured factory rejects it.
   */
  private static Document parseXmlQuietly(
      Path path, String sourceLabel, PSXmlSecurityOptions options) {
    try {
      DocumentBuilder builder =
          PSSecureXMLUtils.getSecuredDocumentBuilderFactory(options)
              .newDocumentBuilder();
      try (InputStream in = Files.newInputStream(path)) {
        return builder.parse(in);
      }
    } catch (Exception e) {
      log.debug(
          "Unable to parse {} for read-only catalog discovery (entries skipped): {}",
          sourceLabel,
          e.getMessage());
      return null;
    }
  }

  private static ConfigurationCatalog.Definition readOnlyDef(
      String key,
      String displayName,
      String description,
      String category,
      String sourceFile,
      String dataType,
      boolean secret,
      boolean restartRequired,
      String visibility) {
    return new ConfigurationCatalog.Definition(
        key,
        displayName,
        description,
        category,
        sourceFile,
        dataType,
        null,
        secret,
        restartRequired,
        visibility,
        true);
  }

  private static String firstNonBlank(String... values) {
    for (String value : values) {
      String trimmed = StringUtils.trimToNull(value);
      if (trimmed != null) {
        return trimmed;
      }
    }
    return null;
  }
}
