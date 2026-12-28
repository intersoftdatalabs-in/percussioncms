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
import java.io.StringReader;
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
 * <p>The operational {@code system/config} domains (#9270, Slice of #9029) extend the same
 * discovery to {@code rxconfig/Server/audit-log.properties}, {@code perc-auditlog.conf},
 * {@code rxlogger.properties}, {@code objectstore.properties}, {@code authtypes.properties} and
 * the remaining read-only sections of {@code config.xml} ({@code PSXAcl/PSXAclEntry},
 * {@code JdbcDriverConfigs}, {@code SecurityProviders/PSXSecurityProviderInstance}, {@code
 * PSXSearchConfig/ResultProcessingExits}). Object store login credentials and any
 * credential-looking key or value are carried internally only as secret raw values and masked by
 * {@link ConfigurationCatalog#toEntry}.
 *
 * <p>The DTS security, Catalina, logging, and Tomcat 11 domains (#9271, Slice of #9029) extend
 * the same discovery to the co-located Delivery Tier Service under {@code Deployment/Server} (or
 * the {@code Staging/Deployment/Server} layout): {@code conf/perc/perc-catalina.properties},
 * {@code conf/perc/perc-security.properties}, the seven per-service {@code conf/perc/*-log4j2.xml}
 * files, {@code conf/catalina.properties}, {@code conf/context.xml}, {@code conf/server.xml}, and
 * {@code log4j2/conf/log4j2-tomcat.xml}. Keystore/truststore passphrases, credential-named
 * properties/attributes, and the Tomcat {@code shutdown} command are carried internally only as
 * secret raw values and masked by {@link ConfigurationCatalog#toEntry}. Missing DTS directories
 * degrade gracefully (no DTS entries, no errors). All path resolution uses {@link Path} joins
 * (Windows/Linux/macOS safe).
 *
 * <p>The repository/startup domains (#9314, Slice of #9029) extend the same discovery to {@code
 * Default/rxrepository.properties} (category {@code Datasources}: {@code PWD}/{@code UID} masked,
 * {@code DB_SERVER} stored only as its credential-free {@link #sanitizeConnectionValue(String)}
 * summary), {@code startupProcessManager.properties} (category {@code Diagnostics}), and the
 * {@code config.xml} {@code <BrowserUISettings>} attributes ({@code ContentActions/@uiType},
 * {@code SearchSettings/@useCurrentCommunity}).
 *
 * <p>The remaining operational {@code system/config} files (#9357, Slice of #9029) extend the same
 * discovery to {@code tika-config.xml} (Tika parser excludes/includes, category {@code Search}),
 * {@code featureset.xml} (feature versions), {@code stylesheetCleanupFilter.xml} (allowed
 * namespaces/elements/attributes), {@code I18n/sys_createTranslations.properties} (translation
 * relationship type and excluded locales; the shipped file's {@code //} comment lines are not
 * properties), and {@code ContentConnector/contentconnector.xml} (category {@code Import}; walks
 * connection/selectors/extractors/loaders/error handling, with the connection {@code User} and
 * {@code Password} always masked). Deployed layouts differ per file ({@code rxconfig/tika-config.xml},
 * {@code rxconfig/i18n/sys_createTranslations.properties} lowercase, {@code rxconfig/Server/...}
 * for featureset/stylesheet), so resolution tries each layout with portable {@link Path} joins.
 *
 * <p>The CMS Jetty runtime domains (#9398, Slice of #9029) extend the same discovery to the
 * remaining live Jetty files under {@code modules/perc-jetty/src/main/jetty/defaults/}:
 * {@code etc/artemis/broker.xml} (category {@code Messaging}: persistence/security toggles,
 * data directories, the in-VM acceptor, address settings, and the declared notification/
 * publishing/email queues), {@code etc/perc-mq.xml} (category {@code Messaging}: the embedded
 * broker and JNDI connection-factory/queue resources), {@code etc/jetty-rewrite.xml} (category
 * {@code HTTP/TLS}: the rewrite handler, its original-path property, and redirect/rewrite
 * rules), {@code etc/login.conf} (category {@code Auth}: JAAS application blocks, login-module
 * classes, control flags and options), and {@code start.d/perc-logging.ini} (category {@code
 * Logging}: active {@code --module} directives only, so the shipped commented-out {@code
 * console-capture} module is not reported as enabled). Credential-named XML/JAAS/ini values
 * (Set/Call/option names such as {@code password}, or credential-bearing values) are carried
 * internally only as secret raw values and masked by {@link ConfigurationCatalog#toEntry};
 * secret context propagates down the Jetty XML walk so a value nested under a credential-named
 * {@code <Set>} or {@code <Call>} is masked too.
 *
 * <p>The DTS realm/Tomcat-user and remaining {@code system/config} routing/operational domains
 * (#9399, Slice of #9029) extend the same discovery to {@code etc/dts-realm.properties} (Jetty
 * HashLoginService {@code username: password[,roles]} entries, passwords always masked) and
 * {@code etc/dts-realm.xml} under the deployed DTS {@code Deployment/Server} layout,
 * {@code conf/tomcat-users.xml} (Tomcat user passwords always masked), and the remaining
 * {@code system/config} routing/operational files: {@code addThumbnailURL.properties},
 * {@code RequestHandlers.xml} plus the seven {@code requestHandlers/*.xml} files
 * ({@code activeassembly}, {@code agentmanager}, {@code compare}, {@code globaltemplates},
 * {@code jobhandler}, {@code storedActions}, {@code webservices}), {@code mimemap.properties}
 * (summarized as a single mapping-count entry rather than hundreds of rows), the deployer
 * {@code sys_PackageConfiguration.xml}/{@code sys_DependencyMap.xml} dependency metadata,
 * {@code sys_library_loader.xml}, {@code csmaps.xml}, and the {@code rw_processes.xml}/
 * {@code sys_processes.xml} process definitions. All entries are read-only Admin entries;
 * missing files degrade gracefully and XML parses through the XXE-hardened builder.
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
  static final String SOURCE_AUDIT_LOG_PROPERTIES = "audit-log.properties";
  static final String SOURCE_PERC_AUDITLOG_CONF = "perc-auditlog.conf";
  static final String SOURCE_RXLOGGER_PROPERTIES = "rxlogger.properties";
  static final String SOURCE_OBJECTSTORE_PROPERTIES = "objectstore.properties";
  static final String SOURCE_AUTHTYPES_PROPERTIES = "authtypes.properties";
  static final String SOURCE_PERC_CATALINA_PROPERTIES = "perc-catalina.properties";
  static final String SOURCE_PERC_SECURITY_PROPERTIES = "perc-security.properties";
  static final String SOURCE_TOMCAT_CATALINA_PROPERTIES = "catalina.properties";
  static final String SOURCE_TOMCAT_CONTEXT_XML = "context.xml";
  static final String SOURCE_TOMCAT_SERVER_XML = "server.xml";
  static final String SOURCE_LOG4J2_TOMCAT = "log4j2-tomcat.xml";

  /** Per-service DTS log4j2 files shipped under DTS {@code conf/perc/} (#9271). */
  static final List<String> DTS_SERVICE_LOG4J2_FILES =
      List.of(
          "caching-log4j2.xml",
          "comments-log4j2.xml",
          "feeds-log4j2.xml",
          "forms-log4j2.xml",
          "membership-log4j2.xml",
          "metadata-log4j2.xml",
          "polls-log4j2.xml");

  static final String SOURCE_RXREPOSITORY_PROPERTIES = "rxrepository.properties";
  static final String SOURCE_STARTUP_PROCESS_MANAGER_PROPERTIES =
      "startupProcessManager.properties";
  static final String SOURCE_TIKA_CONFIG = "tika-config.xml";
  static final String SOURCE_FEATURESET = "featureset.xml";
  static final String SOURCE_STYLESHEET_CLEANUP_FILTER = "stylesheetCleanupFilter.xml";
  static final String SOURCE_SYS_CREATE_TRANSLATIONS = "sys_createTranslations.properties";
  static final String SOURCE_CONTENT_CONNECTOR = "contentconnector.xml";
  static final String SOURCE_BROKER_XML = "broker.xml";
  static final String SOURCE_PERC_MQ_XML = "perc-mq.xml";
  static final String SOURCE_JETTY_REWRITE_XML = "jetty-rewrite.xml";
  static final String SOURCE_JETTY_LOGIN_CONF = "login.conf";
  static final String SOURCE_PERC_LOGGING_INI = "perc-logging.ini";
  static final String SOURCE_DTS_REALM_PROPERTIES = "dts-realm.properties";
  static final String SOURCE_DTS_REALM_XML = "dts-realm.xml";
  static final String SOURCE_TOMCAT_USERS_XML = "tomcat-users.xml";
  static final String SOURCE_ADD_THUMBNAIL_URL_PROPERTIES = "addThumbnailURL.properties";
  static final String SOURCE_REQUEST_HANDLERS_XML = "RequestHandlers.xml";
  static final String SOURCE_MIMEMAP_PROPERTIES = "mimemap.properties";
  static final String SOURCE_SYS_PACKAGE_CONFIGURATION_XML = "sys_PackageConfiguration.xml";
  static final String SOURCE_SYS_DEPENDENCY_MAP_XML = "sys_DependencyMap.xml";
  static final String SOURCE_SYS_LIBRARY_LOADER_XML = "sys_library_loader.xml";
  static final String SOURCE_CSMAPS_XML = "csmaps.xml";
  static final String SOURCE_RW_PROCESSES_XML = "rw_processes.xml";
  static final String SOURCE_SYS_PROCESSES_XML = "sys_processes.xml";

  /** Per-handler routing config files shipped under {@code system/config/requestHandlers/} (#9399). */
  static final List<String> REQUEST_HANDLER_CONFIG_FILES =
      List.of(
          "activeassembly.xml",
          "agentmanager.xml",
          "compare.xml",
          "globaltemplates.xml",
          "jobhandler.xml",
          "storedActions.xml",
          "webservices.xml");

  static final String CATEGORY_LOGGING = "Logging";
  static final String CATEGORY_DATASOURCES = "Datasources";
  static final String CATEGORY_HTTP_TLS = "HTTP/TLS";
  static final String CATEGORY_JVM = "JVM";
  static final String CATEGORY_SHUTDOWN = "Shutdown";
  static final String CATEGORY_OUTBOUND = "Outbound";
  static final String CATEGORY_PUBLISHING = "Publishing";
  static final String CATEGORY_AUDIT = "Audit";
  static final String CATEGORY_OBJECTSTORE = "ObjectStore";
  static final String CATEGORY_AUTH = "Auth";
  static final String CATEGORY_SECURITY = "Security";
  static final String CATEGORY_SEARCH = "Search";
  static final String CATEGORY_TOMCAT = "Tomcat";
  static final String CATEGORY_DIAGNOSTICS = "Diagnostics";
  static final String CATEGORY_SERVER = "Server";
  static final String CATEGORY_IMPORT = "Import";
  static final String CATEGORY_MESSAGING = "Messaging";

  /** Object store keys whose values are credentials even though their names lack a marker. */
  private static final Set<String> OBJECTSTORE_SECRET_KEYS = Set.of("loginId", "loginPw");

  /** CMS Jetty {@code perc.ds.<index>.<field>} datasource property name. */
  private static final Pattern PERC_DS_KEY = Pattern.compile("^perc\\.ds\\.(\\d+)\\.(.+)$");

  /**
   * Credential-bearing key names (case-insensitive) for generic Jetty/TLS/JVM/ini properties:
   * passwords/secrets/tokens, api/access/private/signing key spellings (including camelCase), or
   * a bare {@code .key} suffix (shutdown key). Paths such as {@code keyStorePath} are not masked.
   * Short credential names that a substring match would over-apply ({@code pw}/{@code loginPw}/
   * {@code loginId}/{@code userId}/{@code auth}) are deliberately NOT here — they are classified
   * by exact leaf name in {@link #isExactCredentialTokenName(String)} so structural dotted
   * segments ({@code psxAcl.user.…}, {@code auditLog.login}, {@code adduser}) stay visible.
   */
  private static final Pattern SECRET_KEY_NAME =
      Pattern.compile(
          "(?i)(password|passwd|pwd|secret|credential|token|passphrase|authorization"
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
          "(?i)(password|passwd|passphrase|pwd|login[-_]?pw|login[-_]?id|login[-_]?user|userid"
              + "|user|username|token|secret|credential|authorization"
              + "|access[-_]?key|api[-_]?key|private[-_]?key|signing[-_]?key"
              // Bare key/sig/signature/pw/auth names (Codex P2, #9267 round 2): the lookbehind
              // requires a non-letter boundary so substrings inside longer names (monkey,
              // keyboard, signal, design, keyStorePath, authType) never match, while ?key=,
              // &_sig=, ;X-Amz-Signature=, ?pw=, ?auth= do. userid/loginid/loginpw are listed
              // before bare user/pw so userId=/loginPw= are consumed whole, not partially.
              + "|(?<![A-Za-z])x[-_]?amz[-_]?signature|(?<![A-Za-z])signature"
              + "|(?<![A-Za-z])key|(?<![A-Za-z])sig|(?<![A-Za-z])pw|(?<![A-Za-z])auth)"
              + "\\s*[:=](?:\"[^\"]*\"|'[^']*'|\\{[^}]*\\}|[^&#\\s]*)");

  /** Secret parameter names only (used to disambiguate a parameter list from URL userinfo). */
  private static final Pattern SECRET_PARAM_NAME =
      Pattern.compile(
          "(?i)(password|passwd|passphrase|pwd|login[-_]?pw|secret|credential|token|authorization"
              + "|access[-_]?key|api[-_]?key|private[-_]?key|signing[-_]?key"
              + "|(?<![A-Za-z])x[-_]?amz[-_]?signature|(?<![A-Za-z])signature"
              + "|(?<![A-Za-z])key|(?<![A-Za-z])sig|(?<![A-Za-z])pw)\\s*[:=]");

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

    /** Merge an already-built discovery (first definition per key wins). */
    void addAll(Discovery discovery) {
      if (discovery == null) {
        return;
      }
      for (ConfigurationCatalog.Definition definition : discovery.definitions()) {
        add(definition, discovery.rawValues().get(definition.key()));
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
    parseLog4j2(
        path, SOURCE_LOG4J2, "log4j2.", acc, ConfigurationCatalog.VISIBILITY_DEVELOPER);
  }

  /**
   * Parse one log4j2 XML file into logger level and appender path entries. The CMS {@code
   * log4j2.xml} keeps its #9122 key names ({@code log4j2.*}, DEVELOPER visibility); DTS
   * per-service and Tomcat log4j2 files (#9271) pass a {@code dts.log4j2.<service>.} key prefix
   * and ADMIN visibility.
   */
  private static void parseLog4j2(
      Path path,
      String sourceFile,
      String keyPrefix,
      Accumulator acc,
      String visibility) {
    Document doc = parseXmlQuietly(path, sourceFile);
    if (doc == null) {
      return;
    }
    addLoggerLevelEntries(doc, acc, keyPrefix, sourceFile, visibility);
    addAppenderEntries(doc, acc, keyPrefix, sourceFile, visibility);
  }

  private static void addLoggerLevelEntries(
      Document doc, Accumulator acc, String keyPrefix, String sourceFile, String visibility) {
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
        // Preserve the logger name verbatim so distinct names never collide on a lossy
        // sanitization (a/b vs a-b) and existing CMS log4j2 keys keep their identity.
        String key = keyPrefix + "logger." + keyName + ".level";
        String display = root && name == null ? "Root logger level" : "Logger level: " + keyName;
        acc.add(
            readOnlyDef(
                key,
                display,
                "Level configured for logger '"
                    + keyName
                    + "' in "
                    + sourceFile
                    + " (read-only; edit "
                    + sourceFile
                    + " and restart to change).",
                CATEGORY_LOGGING,
                sourceFile,
                "string",
                valueLooksCredentialBearing(level),
                true,
                visibility),
            level);
      }
    }
  }

  private static void addAppenderEntries(
      Document doc, Accumulator acc, String keyPrefix, String sourceFile, String visibility) {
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
            acc,
            keyPrefix,
            sourceFile,
            visibility,
            appenderName,
            "fileName",
            appender.getAttribute("fileName"),
            "Log file written by appender '" + appenderName + "' in " + sourceFile
                + " (read-only).");
        addAppenderPath(
            acc,
            keyPrefix,
            sourceFile,
            visibility,
            appenderName,
            "filePattern",
            appender.getAttribute("filePattern"),
            "Rolled log file pattern for appender '" + appenderName + "' in " + sourceFile
                + " (read-only).");
      }
    }
  }

  private static void addAppenderPath(
      Accumulator acc,
      String keyPrefix,
      String sourceFile,
      String visibility,
      String appenderName,
      String attribute,
      String value,
      String description) {
    String path = StringUtils.trimToNull(value);
    if (path == null) {
      return;
    }
    acc.add(
        readOnlyDef(
            keyPrefix + "appender." + appenderName + "." + attribute,
            "Appender " + attribute + ": " + appenderName,
            description,
            CATEGORY_LOGGING,
            sourceFile,
            "string",
            valueLooksCredentialBearing(path),
            true,
            visibility),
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
              valueLooksCredentialBearing(driver)),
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
              valueLooksCredentialBearing(poolSize)),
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
              valueLooksCredentialBearing(datasourceName)),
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
      String value = "server".equals(field) ? sanitizeConnectionValue(rawValue) : rawValue;
      // The server value is stored only as its credential-free summary and stays visible in
      // that form; every other field is stored raw, so a credential-bearing value masks it.
      boolean secret =
          isPercDsSecretField(field)
              || (!"server".equals(field) && valueLooksCredentialBearing(value));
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

  /**
   * DB username/password (and any credential-bearing field) are secret; the encrypted flag is
   * not. Beyond {@code uid}/{@code pwd} and the strong {@link #SECRET_KEY_NAME} words, the exact
   * leaf classifier applies ({@code loginPw}/{@code loginId}/{@code pw}/{@code user}/
   * {@code username}/{@code userId}/{@code auth}/{@code key}/{@code sig}/…), judged on the last
   * dotted field segment and on the whole field (so {@code user.name} is a username) — never on
   * a {@code .encrypted} suffix, which stays visible.
   */
  private static boolean isPercDsSecretField(String field) {
    String normalized = field.toLowerCase(Locale.ROOT);
    if (normalized.equals("uid") || normalized.equals("pwd")) {
      return true;
    }
    if (normalized.equals("pwd.encrypted") || normalized.endsWith(".encrypted")) {
      return false;
    }
    String leaf = field.substring(field.lastIndexOf('.') + 1);
    return SECRET_KEY_NAME.matcher(normalized).find()
        || isExactCredentialTokenName(leaf)
        || isExactCredentialTokenName(field);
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
            secret || looksSecretKey(key) || valueLooksCredentialBearing(rawValue),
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
   * passphrase/authorization anywhere in the name, or a bare {@code .key} suffix (shutdown key).
   * Paths such as {@code keyStorePath} are not masked. The leaf (last dot-separated) segment is
   * additionally classified with the exact-token half of the shared outbound credential-name
   * classifier {@link #isExactCredentialTokenName(String)} (#9237/#9267, extended for #9270
   * r3), so exact-token {@code key}/{@code sig}/{@code signature}/{@code X-Amz-Signature} and
   * exact/compound {@code pw}/{@code loginPw}/{@code loginId}/{@code user}/{@code username}/
   * {@code userId}/{@code auth} leaf names are masked in every read-only domain (including the
   * #9270 system/config domains and the {@code config.xml} security-provider subtree) while
   * substring look-alikes ({@code monkey}, {@code keyboard}, {@code signal}, {@code keyStorePath},
   * {@code authType}, {@code author}) are not. Only the leaf segment is classified for the
   * exact-token half: earlier dotted segments are structural (for example {@code psxAcl.user.…}
   * identity segments, {@code auditLog.login}, {@code authTypes.authtype.0}), not the credential
   * field name itself.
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
    String leaf = trimmed.substring(trimmed.lastIndexOf('.') + 1);
    return SECRET_KEY_NAME.matcher(trimmed).find()
        || lower.equals("key")
        || lower.endsWith(".key")
        || isExactCredentialTokenName(leaf);
  }

  /**
   * True when a value itself embeds credentials (credential parameter such as {@code password=…},
   * URL authority userinfo {@code scheme://user@host}, or Oracle thin inline credentials) so
   * the whole entry must be masked even when its key name looks benign. The shared outbound
   * sanitizer {@link #sanitizeUrlPattern(String)} (#9237/#9267) is reused as the detector for
   * exact-token credential parameters ({@code key}/{@code sig}/{@code X-Amz-Signature}): any
   * value it would redact or strip userinfo from is credential-bearing, while look-alike
   * parameters ({@code monkey}/{@code keyboard}/{@code signal}) pass through unchanged. This
   * applies the same classifier to the #9270 system/config domain values without introducing a
   * divergent sanitizer; outbound URL-pattern entries themselves never call this helper (their
   * sanitized pattern stays visible by design).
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
    String sanitized = sanitizeUrlPattern(value);
    if (sanitized != null && !sanitized.equals(value.trim())) {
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
            secret || valueLooksCredentialBearing(value),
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
            SECRET_KEY_NAME.matcher(line).find()
                || looksSecretKey(flagToken(line))
                || valueLooksCredentialBearing(line),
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

  // ---------------------------------------------------------------------------------------------
  // system/config operational files + remaining config.xml sections (#9270)
  // ---------------------------------------------------------------------------------------------

  /** Human display names for known {@code system/config} operational keys. */
  private static final Map<String, String> SYSTEM_DISPLAY_NAMES =
      Map.ofEntries(
          Map.entry("generateLog", "Generate audit log"),
          Map.entry("filePath", "Audit log directory"),
          Map.entry("fileName", "Audit log file name"),
          Map.entry("filePattern", "Audit log file date pattern"),
          Map.entry("extension", "Audit log file extension"),
          Map.entry("initiator_type_uri", "Initiator type URI"),
          Map.entry("target_type_uri", "Target type URI"),
          Map.entry("observer_type_uri", "Observer type URI"),
          Map.entry("driverType", "Object store driver type"),
          Map.entry("serverName", "Object store server (DSN)"),
          Map.entry("databaseName", "Object store database name"),
          Map.entry("loginId", "Object store login id"),
          Map.entry("loginPw", "Object store login password"),
          Map.entry("objectDirectory", "Object store directory"),
          Map.entry("UID", "Repository login id"),
          Map.entry("PWD", "Repository password"),
          Map.entry("DB_SERVER", "Repository database server"),
          Map.entry("DB_SCHEMA", "Repository database schema"),
          Map.entry("DB_BACKEND", "Repository database backend"),
          Map.entry("DSCONFIG_NAME", "Repository datasource config name"),
          Map.entry("DB_DRIVER_NAME", "Repository driver name"),
          Map.entry("DB_DRIVER_CLASS_NAME", "Repository JDBC driver class"),
          Map.entry("DB_NAME", "Repository database name"),
          Map.entry("sys_relationshiptype", "Translation relationship type"),
          Map.entry("sys_excludelocales", "Excluded translation locales"));

  /**
   * Resolved {@code system/config} operational files plus {@code config.xml} (any component may
   * be {@code null}/absent). Tests supply fixture paths through {@link #of}.
   */
  record SystemConfigFiles(
      Path auditLogProperties,
      Path percAuditlogConf,
      Path rxloggerProperties,
      Path objectstoreProperties,
      Path authtypesProperties,
      Path configXml,
      Path rxrepositoryProperties,
      Path startupProcessManagerProperties,
      Path tikaConfig,
      Path featureset,
      Path stylesheetCleanupFilter,
      Path sysCreateTranslationsProperties,
      Path contentConnectorXml) {

    static SystemConfigFiles of(
        Path auditLogProperties,
        Path percAuditlogConf,
        Path rxloggerProperties,
        Path objectstoreProperties,
        Path authtypesProperties,
        Path configXml) {
      return of(
          auditLogProperties,
          percAuditlogConf,
          rxloggerProperties,
          objectstoreProperties,
          authtypesProperties,
          configXml,
          null,
          null,
          null,
          null,
          null,
          null,
          null);
    }

    static SystemConfigFiles of(
        Path auditLogProperties,
        Path percAuditlogConf,
        Path rxloggerProperties,
        Path objectstoreProperties,
        Path authtypesProperties,
        Path configXml,
        Path rxrepositoryProperties,
        Path startupProcessManagerProperties) {
      return of(
          auditLogProperties,
          percAuditlogConf,
          rxloggerProperties,
          objectstoreProperties,
          authtypesProperties,
          configXml,
          rxrepositoryProperties,
          startupProcessManagerProperties,
          null,
          null,
          null,
          null,
          null);
    }

    static SystemConfigFiles of(
        Path auditLogProperties,
        Path percAuditlogConf,
        Path rxloggerProperties,
        Path objectstoreProperties,
        Path authtypesProperties,
        Path configXml,
        Path rxrepositoryProperties,
        Path startupProcessManagerProperties,
        Path tikaConfig,
        Path featureset,
        Path stylesheetCleanupFilter,
        Path sysCreateTranslationsProperties,
        Path contentConnectorXml) {
      return new SystemConfigFiles(
          auditLogProperties,
          percAuditlogConf,
          rxloggerProperties,
          objectstoreProperties,
          authtypesProperties,
          configXml,
          rxrepositoryProperties,
          startupProcessManagerProperties,
          tikaConfig,
          featureset,
          stylesheetCleanupFilter,
          sysCreateTranslationsProperties,
          contentConnectorXml);
    }

    static SystemConfigFiles none() {
      return of(null, null, null, null, null, null, null, null, null, null, null, null, null);
    }

    /**
     * Resolve the files under one {@code rxconfig/Server} directory (portable Path joins);
     * {@code rxrepository.properties} resolves under the {@code Default} subdirectory ({@code
     * system/config/Default/rxrepository.properties} in the source layout, #9314).
     */
    static SystemConfigFiles under(Path rxConfigDir) {
      return of(
          rxConfigDir.resolve(SOURCE_AUDIT_LOG_PROPERTIES),
          rxConfigDir.resolve(SOURCE_PERC_AUDITLOG_CONF),
          rxConfigDir.resolve(SOURCE_RXLOGGER_PROPERTIES),
          rxConfigDir.resolve(SOURCE_OBJECTSTORE_PROPERTIES),
          rxConfigDir.resolve(SOURCE_AUTHTYPES_PROPERTIES),
          rxConfigDir.resolve(ConfigurationCatalog.SOURCE_CONFIG_XML),
          rxConfigDir.resolve("Default").resolve(SOURCE_RXREPOSITORY_PROPERTIES),
          rxConfigDir.resolve(SOURCE_STARTUP_PROCESS_MANAGER_PROPERTIES),
          rxConfigDir.resolve(SOURCE_TIKA_CONFIG),
          rxConfigDir.resolve(SOURCE_FEATURESET),
          rxConfigDir.resolve(SOURCE_STYLESHEET_CLEANUP_FILTER),
          rxConfigDir.resolve("I18n").resolve(SOURCE_SYS_CREATE_TRANSLATIONS),
          rxConfigDir.resolve("ContentConnector").resolve(SOURCE_CONTENT_CONNECTOR));
    }
  }

  /**
   * Production discovery for the catalog: every read-only domain (logging/datasources #9122, CMS
   * Jetty #9236, outbound #9237 via {@link #discover()}, the {@code system/config} operational
   * files and remaining {@code config.xml} sections #9270, plus the DTS security/Catalina/logging
   * and Tomcat 11 files #9271, plus the CMS Jetty runtime/Artemis/rewrite/JAAS files #9398, plus
   * the DTS realm/Tomcat-user files and remaining {@code system/config} routing/operational files
   * #9399). Missing files contribute no entries.
   */
  static Discovery discoverAll() {
    Accumulator acc = new Accumulator();
    acc.addAll(discover());
    discoverSystemConfig(systemConfigFiles(), acc);
    discoverDts(dtsConfigFiles(), acc);
    discoverDtsRealm(dtsRealmConfigFiles(), acc);
    discoverSystemConfigRouting(systemConfigRoutingFiles(), acc);
    discoverJettyRuntime(jettyRuntimeConfigFiles(), acc);
    return acc.toDiscovery();
  }

  /**
   * Parse the given {@code system/config} files (any may be {@code null}/absent). Absent or
   * unreadable files contribute no entries; malformed or entity-bearing XML contributes none for
   * that file.
   */
  static Discovery discoverSystemConfig(SystemConfigFiles files) {
    Accumulator acc = new Accumulator();
    discoverSystemConfig(files, acc);
    return acc.toDiscovery();
  }

  private static void discoverSystemConfig(SystemConfigFiles files, Accumulator acc) {
    if (files == null) {
      return;
    }
    if (isRegular(files.auditLogProperties())) {
      addSystemPropertiesFile(
          files.auditLogProperties(),
          SOURCE_AUDIT_LOG_PROPERTIES,
          CATEGORY_AUDIT,
          "auditLog",
          "Audit log",
          null,
          acc);
    }
    if (isRegular(files.percAuditlogConf())) {
      addSystemPropertiesFile(
          files.percAuditlogConf(),
          SOURCE_PERC_AUDITLOG_CONF,
          CATEGORY_AUDIT,
          "percAuditlog",
          "Audit event",
          null,
          acc);
    }
    if (isRegular(files.rxloggerProperties())) {
      addSystemPropertiesFile(
          files.rxloggerProperties(),
          SOURCE_RXLOGGER_PROPERTIES,
          CATEGORY_LOGGING,
          "rxlogger",
          "Logger",
          null,
          acc);
    }
    if (isRegular(files.objectstoreProperties())) {
      addSystemPropertiesFile(
          files.objectstoreProperties(),
          SOURCE_OBJECTSTORE_PROPERTIES,
          CATEGORY_OBJECTSTORE,
          "objectStore",
          "Object store",
          OBJECTSTORE_SECRET_KEYS,
          acc);
    }
    if (isRegular(files.authtypesProperties())) {
      addSystemPropertiesFile(
          files.authtypesProperties(),
          SOURCE_AUTHTYPES_PROPERTIES,
          CATEGORY_AUTH,
          "authTypes",
          "Auth type",
          null,
          acc);
    }
    if (isRegular(files.configXml())) {
      parseSystemConfigXml(files.configXml(), acc);
    }
    if (isRegular(files.rxrepositoryProperties())) {
      addRxRepositoryProperties(files.rxrepositoryProperties(), acc);
    }
    if (isRegular(files.startupProcessManagerProperties())) {
      addSystemPropertiesFile(
          files.startupProcessManagerProperties(),
          SOURCE_STARTUP_PROCESS_MANAGER_PROPERTIES,
          CATEGORY_DIAGNOSTICS,
          "startupProcessManager",
          "Startup process",
          null,
          acc);
    }
    if (isRegular(files.tikaConfig())) {
      parseTikaConfig(files.tikaConfig(), acc);
    }
    if (isRegular(files.featureset())) {
      parseFeatureset(files.featureset(), acc);
    }
    if (isRegular(files.stylesheetCleanupFilter())) {
      parseStylesheetCleanupFilter(files.stylesheetCleanupFilter(), acc);
    }
    if (isRegular(files.sysCreateTranslationsProperties())) {
      addCreateTranslationsProperties(files.sysCreateTranslationsProperties(), acc);
    }
    if (isRegular(files.contentConnectorXml())) {
      parseContentConnector(files.contentConnectorXml(), acc);
    }
  }

  /** Production {@code system/config} resolution: deployed config dir, then layout candidates. */
  static SystemConfigFiles systemConfigFiles() {
    return new SystemConfigFiles(
        firstExistingFile(systemConfigCandidates(SOURCE_AUDIT_LOG_PROPERTIES)),
        firstExistingFile(systemConfigCandidates(SOURCE_PERC_AUDITLOG_CONF)),
        firstExistingFile(systemConfigCandidates(SOURCE_RXLOGGER_PROPERTIES)),
        firstExistingFile(objectStoreCandidates()),
        firstExistingFile(systemConfigCandidates(SOURCE_AUTHTYPES_PROPERTIES)),
        firstExistingFile(systemConfigCandidates(ConfigurationCatalog.SOURCE_CONFIG_XML)),
        firstExistingFile(rxRepositoryCandidates()),
        firstExistingFile(
            systemConfigCandidates(SOURCE_STARTUP_PROCESS_MANAGER_PROPERTIES)),
        firstExistingFile(systemConfigCandidates(SOURCE_TIKA_CONFIG)),
        firstExistingFile(systemConfigCandidates(SOURCE_FEATURESET)),
        firstExistingFile(systemConfigCandidates(SOURCE_STYLESHEET_CLEANUP_FILTER)),
        firstExistingFile(
            systemConfigSubdirCandidates(
                List.of("i18n", "I18n"), SOURCE_SYS_CREATE_TRANSLATIONS)),
        firstExistingFile(
            systemConfigSubdirCandidates(
                List.of("ContentConnector"), SOURCE_CONTENT_CONNECTOR)));
  }

  /**
   * Candidates for {@code rxrepository.properties} (#9314): the {@code Default} layout named by
   * the issue ({@code rxconfig/Server/Default/} deployed, {@code system/config/Default/} in the
   * source tree), then the live installer-generated {@code rxconfig/Installer/rxrepository.properties}
   * that upgrade/doctor tooling reads. Each segment is resolved separately (portable Path joins).
   */
  private static List<Path> rxRepositoryCandidates() {
    List<Path> candidates = new ArrayList<>();
    try {
      candidates.add(
          Path.of(PSServer.getRxConfigDir())
              .resolve("Default")
              .resolve(SOURCE_RXREPOSITORY_PROPERTIES));
    } catch (RuntimeException e) {
      log.debug(
          "Unable to resolve rxconfig dir for rxrepository discovery: {}", e.getMessage());
    }
    for (Path base : baseCandidates()) {
      candidates.add(
          base.resolve("rxconfig")
              .resolve("Server")
              .resolve("Default")
              .resolve(SOURCE_RXREPOSITORY_PROPERTIES));
      candidates.add(
          base.resolve("system")
              .resolve("config")
              .resolve("Default")
              .resolve(SOURCE_RXREPOSITORY_PROPERTIES));
      candidates.add(
          base.resolve("rxconfig").resolve("Installer").resolve(SOURCE_RXREPOSITORY_PROPERTIES));
    }
    return candidates;
  }

  /**
   * Candidates for the object store properties file: when {@code server.properties} sets
   * {@code objectStoreProperties} (the same root-relative property {@code PSServer} loads), honor
   * that configured path only so discovery never reports an inactive default file; otherwise use
   * the standard {@code rxconfig/Server/objectstore.properties} candidates.
   */
  private static List<Path> objectStoreCandidates() {
    String configured = configuredObjectStorePath();
    if (configured == null) {
      return systemConfigCandidates(SOURCE_OBJECTSTORE_PROPERTIES);
    }
    Path configuredPath;
    try {
      configuredPath = Path.of(configured);
    } catch (RuntimeException e) {
      log.debug("Ignoring unparseable objectStoreProperties '{}': {}", configured, e.getMessage());
      return systemConfigCandidates(SOURCE_OBJECTSTORE_PROPERTIES);
    }
    if (configuredPath.isAbsolute()) {
      return List.of(configuredPath);
    }
    List<Path> candidates = new ArrayList<>();
    try {
      candidates.add(
          PSServer.getRxDir().toPath().resolve(configuredPath).normalize());
    } catch (RuntimeException e) {
      log.debug(
          "Unable to resolve rx dir for configured object store path: {}", e.getMessage());
    }
    for (Path base : baseCandidates()) {
      candidates.add(base.resolve(configuredPath).normalize());
    }
    return candidates;
  }

  /** The {@code objectStoreProperties} server.properties override, when configured. */
  private static String configuredObjectStorePath() {
    try {
      return StringUtils.trimToNull(PSServer.getProperty("objectStoreProperties"));
    } catch (RuntimeException e) {
      log.debug("Unable to read objectStoreProperties override: {}", e.getMessage());
      return null;
    }
  }

  /**
   * Candidates for one operational config file: the deployed {@code rxconfig/Server} config
   * directory, then the {@code rxconfig/Server} and {@code system/config} layouts under each
   * base candidate. Each segment is resolved separately so no OS separator is hardcoded.
   */
  private static List<Path> systemConfigCandidates(String fileName) {
    List<Path> candidates = new ArrayList<>();
    try {
      candidates.add(Path.of(PSServer.getRxConfigDir()).resolve(fileName));
    } catch (RuntimeException e) {
      log.debug(
          "Unable to resolve rxconfig dir for system config discovery: {}", e.getMessage());
    }
    for (Path base : baseCandidates()) {
      candidates.add(base.resolve("rxconfig").resolve("Server").resolve(fileName));
      candidates.add(base.resolve("system").resolve("config").resolve(fileName));
      // Deployed tika-config.xml lands directly under rxconfig/ (#9357 installer layout).
      candidates.add(base.resolve("rxconfig").resolve(fileName));
    }
    return candidates;
  }

  /**
   * Candidates for one operational config file in a named subdirectory (#9357): the deployed
   * {@code rxconfig/Server/<subdir>} and {@code rxconfig/<subdir>} layouts and the source-tree
   * {@code system/config/<subdir>} layout, for each subdir spelling supplied (the deployed
   * translations directory is lowercase {@code i18n} while the source tree uses {@code I18n} —
   * distinct on case-sensitive filesystems). Each segment is resolved separately.
   */
  private static List<Path> systemConfigSubdirCandidates(List<String> subdirs, String fileName) {
    List<Path> candidates = new ArrayList<>();
    try {
      Path rxConfigDir = Path.of(PSServer.getRxConfigDir());
      for (String subdir : subdirs) {
        candidates.add(rxConfigDir.resolve(subdir).resolve(fileName));
      }
      for (String subdir : subdirs) {
        candidates.add(rxConfigDir.getParent().resolve(subdir).resolve(fileName));
      }
    } catch (RuntimeException e) {
      log.debug(
          "Unable to resolve rxconfig dir for subdir system config discovery: {}",
          e.getMessage());
    }
    for (Path base : baseCandidates()) {
      for (String subdir : subdirs) {
        candidates.add(
            base.resolve("rxconfig").resolve("Server").resolve(subdir).resolve(fileName));
        candidates.add(base.resolve("rxconfig").resolve(subdir).resolve(fileName));
        candidates.add(
            base.resolve("system").resolve("config").resolve(subdir).resolve(fileName));
      }
    }
    return candidates;
  }

  /**
   * Map one flat key=value operational file (deterministic key order) onto read-only Admin
   * entries. Keys are prefixed with the domain token ({@code auditLog.<key>}, …) so identically
   * named keys in two files never collide; credential-looking names or values are masked.
   */
  private static void addSystemPropertiesFile(
      Path path,
      String sourceFile,
      String category,
      String keyPrefix,
      String label,
      Set<String> alwaysSecretKeys,
      Accumulator acc) {
    Map<String, String> values = parseOrderedProperties(path);
    for (Map.Entry<String, String> entry : values.entrySet()) {
      String rawKey = entry.getKey();
      addSystemPropertyEntry(
          sourceFile,
          category,
          keyPrefix,
          rawKey,
          systemDisplayName(keyPrefix, rawKey, label),
          entry.getValue(),
          alwaysSecretKeys,
          acc);
    }
  }

  private static void addSystemPropertyEntry(
      String sourceFile,
      String category,
      String keyPrefix,
      String rawKey,
      String displayName,
      String rawValue,
      Set<String> alwaysSecretKeys,
      Accumulator acc) {
    String value = rawValue == null ? "" : rawValue;
    String key = keyPrefix + "." + rawKey;
    boolean secret =
        (alwaysSecretKeys != null && alwaysSecretKeys.contains(rawKey))
            || looksSecretKey(key)
            || valueLooksCredentialBearing(value);
    acc.add(
        readOnlyDef(
            key,
            displayName,
            "Setting '"
                + rawKey
                + "' from "
                + sourceFile
                + " (read-only; edit "
                + sourceFile
                + " and restart to change).",
            category,
            sourceFile,
            dataTypeFor(value),
            secret,
            true,
            ConfigurationCatalog.VISIBILITY_ADMIN),
        value);
  }

  /**
   * Map {@code Default/rxrepository.properties} ({@code UID}/{@code PWD}/{@code DB_SERVER}/…)
   * onto read-only Admin entries in the {@code Datasources} category (#9314). {@code PWD} (and
   * the {@code UID} login id) are always secret/masked; {@code DB_SERVER} is stored only as its
   * credential-free {@link #sanitizeConnectionValue(String)} summary (JDBC URLs go through
   * {@link #summarizeJdbcUrl(String)}, connection properties and userinfo never survive), so it
   * stays visible in sanitized form like the CMS Jetty {@code server} field. Every other value
   * is stored raw, so a credential-bearing value masks the entry.
   */
  private static void addRxRepositoryProperties(Path path, Accumulator acc) {
    Map<String, String> values = parseOrderedProperties(path);
    for (Map.Entry<String, String> entry : values.entrySet()) {
      String rawKey = entry.getKey();
      String rawValue = entry.getValue() == null ? "" : entry.getValue();
      boolean serverField = "DB_SERVER".equalsIgnoreCase(rawKey);
      String value = serverField ? sanitizeConnectionValue(rawValue) : rawValue;
      // Fail closed for DB_SERVER: if the sanitized summary still looks credential-bearing
      // (e.g. a userinfo password that trips the shared sanitizer's parameter-list guard), the
      // entry masks entirely instead of showing a partially redacted connection string.
      boolean secret =
          "PWD".equalsIgnoreCase(rawKey)
              || "UID".equalsIgnoreCase(rawKey)
              || (!serverField && looksSecretKey("rxrepository." + rawKey))
              || (serverField
                  ? valueLooksCredentialBearing(value)
                  : valueLooksCredentialBearing(rawValue));
      acc.add(
          readOnlyDef(
              "rxrepository." + rawKey,
              SYSTEM_DISPLAY_NAMES.getOrDefault(rawKey, "Repository " + rawKey),
              "Setting '"
                  + rawKey
                  + "' from "
                  + SOURCE_RXREPOSITORY_PROPERTIES
                  + " (read-only; edit "
                  + SOURCE_RXREPOSITORY_PROPERTIES
                  + " and restart to change).",
              CATEGORY_DATASOURCES,
              SOURCE_RXREPOSITORY_PROPERTIES,
              dataTypeFor(value),
              secret,
              true,
              ConfigurationCatalog.VISIBILITY_ADMIN),
          value);
    }
  }

  private static String systemDisplayName(String keyPrefix, String rawKey, String label) {
    if ("rxlogger".equals(keyPrefix)) {
      return rxloggerDisplayName(rawKey);
    }
    if ("authTypes".equals(keyPrefix)) {
      return authTypeDisplayName(rawKey);
    }
    return SYSTEM_DISPLAY_NAMES.getOrDefault(rawKey, label + " " + rawKey);
  }

  private static String rxloggerDisplayName(String rawKey) {
    if ("log4j.rootLogger".equals(rawKey)) {
      return "Root logger configuration";
    }
    String appenderPrefix = "log4j.appender.";
    if (rawKey.startsWith(appenderPrefix)) {
      String rest = rawKey.substring(appenderPrefix.length());
      int dot = rest.indexOf('.');
      if (dot > 0) {
        return "Appender " + rest.substring(dot + 1) + ": " + rest.substring(0, dot);
      }
    }
    String loggerPrefix = "log4j.logger.";
    if (rawKey.startsWith(loggerPrefix)) {
      return "Logger: " + rawKey.substring(loggerPrefix.length());
    }
    return "rxlogger setting: " + rawKey;
  }

  private static String authTypeDisplayName(String rawKey) {
    String prefix = "authtype.";
    if (rawKey.startsWith(prefix)) {
      return "Auth type " + rawKey.substring(prefix.length()) + " implementation resource";
    }
    return "Auth types setting: " + rawKey;
  }

  /**
   * Shared read-only Admin entry for the #9357 {@code system/config} XML domains: secret when the
   * catalog key looks credential-bearing ({@link #looksSecretKey(String)}) or the value does
   * ({@link #valueLooksCredentialBearing(String)}), so the masked contract matches every other
   * discovered domain.
   */
  private static void addOperationalXmlValue(
      Accumulator acc,
      String key,
      String displayName,
      String category,
      String sourceFile,
      String rawValue) {
    addOperationalXmlValue(acc, key, displayName, category, sourceFile, rawValue, false);
  }

  private static void addOperationalXmlValue(
      Accumulator acc,
      String key,
      String displayName,
      String category,
      String sourceFile,
      String rawValue,
      boolean forceSecret) {
    if (rawValue == null) {
      return;
    }
    String value = rawValue.trim();
    // An ".encrypted" flag leaf stays visible even under a credential-named parent
    // (contentconnector Password/@encrypted), matching the perc-ds pwd.encrypted exemption.
    boolean secret =
        !key.toLowerCase(Locale.ROOT).endsWith(".encrypted")
            && (forceSecret || looksSecretKey(key) || valueLooksCredentialBearing(value));
    acc.add(
        readOnlyDef(
            key,
            displayName,
            "Read-only value discovered from "
                + sourceFile
                + " (edit "
                + sourceFile
                + " and restart to change).",
            category,
            sourceFile,
            dataTypeFor(value),
            secret,
            true,
            ConfigurationCatalog.VISIBILITY_ADMIN),
        value);
  }

  /**
   * Parse {@code tika-config.xml} (#9357): the {@code service-loader} handler and, per {@code
   * parser} in document order, its class plus {@code mime-exclude}/{@code mime} text entries and
   * {@code parser-exclude} classes (category {@code Search} — Tika parsing feeds full-text
   * search). Malformed or entity-bearing files contribute no entries.
   */
  private static void parseTikaConfig(Path path, Accumulator acc) {
    Document doc = parseXmlQuietly(path, SOURCE_TIKA_CONFIG);
    if (doc == null) {
      return;
    }
    addTikaServiceLoaders(doc, acc);
    NodeList parsers = doc.getElementsByTagName("parser");
    for (int p = 0; p < parsers.getLength(); p++) {
      if (parsers.item(p) instanceof Element parser) {
        addTikaParser(parser, p, acc);
      }
    }
  }

  private static void addTikaServiceLoaders(Document doc, Accumulator acc) {
    NodeList loaders = doc.getElementsByTagName("service-loader");
    for (int i = 0; i < loaders.getLength(); i++) {
      if (!(loaders.item(i) instanceof Element loader)) {
        continue;
      }
      String handler = StringUtils.trimToNull(loader.getAttribute("loadErrorHandler"));
      if (handler != null) {
        addOperationalXmlValue(
            acc,
            "tika.serviceLoader.loadErrorHandler",
            "Tika service loader load-error handler",
            CATEGORY_SEARCH,
            SOURCE_TIKA_CONFIG,
            handler);
      }
    }
  }

  private static void addTikaParser(Element parser, int index, Accumulator acc) {
    String base = "tika.parser." + index;
    String parserClass = StringUtils.trimToNull(parser.getAttribute("class"));
    if (parserClass != null) {
      addOperationalXmlValue(
          acc,
          base + ".class",
          "Tika parser " + index + " class",
          CATEGORY_SEARCH,
          SOURCE_TIKA_CONFIG,
          parserClass);
    }
    TikaChildCounters counters = new TikaChildCounters();
    for (Node node = parser.getFirstChild(); node != null; node = node.getNextSibling()) {
      if (node instanceof Element child) {
        addTikaParserChild(child, base, index, counters, acc);
      }
    }
  }

  /** Per-parser child counters (mutable accumulator carried across one parser's children). */
  private static final class TikaChildCounters {
    int mimeExclude;
    int mime;
    int parserExclude;
  }

  private static void addTikaParserChild(
      Element child, String base, int parserIndex, TikaChildCounters counters, Accumulator acc) {
    switch (child.getTagName()) {
      case "mime-exclude" -> addOperationalXmlValue(
          acc,
          base + ".mimeExclude." + counters.mimeExclude++,
          "Tika parser " + parserIndex + " excluded MIME type",
          CATEGORY_SEARCH,
          SOURCE_TIKA_CONFIG,
          child.getTextContent());
      case "mime" -> addOperationalXmlValue(
          acc,
          base + ".mime." + counters.mime++,
          "Tika parser " + parserIndex + " MIME type",
          CATEGORY_SEARCH,
          SOURCE_TIKA_CONFIG,
          child.getTextContent());
      case "parser-exclude" -> addTikaParserExclude(child, base, parserIndex, counters, acc);
      default -> {
        // Unknown parser children are not cataloged (forward-compatible).
      }
    }
  }

  private static void addTikaParserExclude(
      Element child, String base, int parserIndex, TikaChildCounters counters, Accumulator acc) {
    int index = counters.parserExclude++;
    for (String attribute : sortedAttributeNames(child)) {
      addOperationalXmlValue(
          acc,
          base + ".parserExclude." + index + "." + keyToken(attribute, attribute),
          "Tika parser " + parserIndex + " excluded parser " + attribute,
          CATEGORY_SEARCH,
          SOURCE_TIKA_CONFIG,
          child.getAttribute(attribute));
    }
    if (!child.hasAttributes()) {
      addOperationalXmlValue(
          acc,
          base + ".parserExclude." + index,
          "Tika parser " + parserIndex + " excluded parser",
          CATEGORY_SEARCH,
          SOURCE_TIKA_CONFIG,
          child.getTextContent());
    }
  }

  /**
   * Parse {@code featureset.xml} (#9357): per {@code PSXFeature} (identity = tokenized {@code
   * Name}), each {@code PSXVersion}'s {@code Number} and {@code Introduced} attributes.
   * Malformed or entity-bearing files contribute no entries.
   */
  private static void parseFeatureset(Path path, Accumulator acc) {
    Document doc = parseXmlQuietly(path, SOURCE_FEATURESET);
    if (doc == null) {
      return;
    }
    Set<String> usedIdentities = new LinkedHashSet<>();
    NodeList features = doc.getElementsByTagName("PSXFeature");
    for (int i = 0; i < features.getLength(); i++) {
      if (!(features.item(i) instanceof Element feature)) {
        continue;
      }
      String rawName = StringUtils.trimToNull(feature.getAttribute("Name"));
      String identity =
          uniqueIdentity(keyToken(rawName, "feature-" + i), i, usedIdentities);
      String label = "Feature set entry " + (rawName != null ? rawName : identity);
      int versionIndex = 0;
      for (Node node = feature.getFirstChild(); node != null; node = node.getNextSibling()) {
        if (!(node instanceof Element version) || !"PSXVersion".equals(version.getTagName())) {
          continue;
        }
        String number = StringUtils.trimToNull(version.getAttribute("Number"));
        String versionKey = number != null ? keyToken(number, "version-" + versionIndex) : "version-" + versionIndex;
        String base = "featureset." + identity + ".version." + versionKey;
        if (number != null) {
          addOperationalXmlValue(
              acc,
              base + ".number",
              label + " version number",
              CATEGORY_SERVER,
              SOURCE_FEATURESET,
              number);
        }
        String introduced = StringUtils.trimToNull(version.getAttribute("Introduced"));
        if (introduced != null) {
          addOperationalXmlValue(
              acc,
              base + ".introduced",
              label + " version introduced date",
              CATEGORY_SERVER,
              SOURCE_FEATURESET,
              introduced);
        }
        versionIndex++;
      }
    }
  }

  /**
   * Parse {@code stylesheetCleanupFilter.xml} (#9357): per {@code allowedNamespace} in document
   * order, its attributes ({@code name} — emitted even when empty for the default namespace —
   * {@code declAllowed}, {@code declValue}) and nested {@code allowedElement}/{@code
   * allowedAttribute} names. Malformed or entity-bearing files contribute no entries.
   */
  private static void parseStylesheetCleanupFilter(Path path, Accumulator acc) {
    Document doc = parseXmlQuietly(path, SOURCE_STYLESHEET_CLEANUP_FILTER);
    if (doc == null) {
      return;
    }
    NodeList namespaces = doc.getElementsByTagName("allowedNamespace");
    for (int i = 0; i < namespaces.getLength(); i++) {
      if (!(namespaces.item(i) instanceof Element namespace)) {
        continue;
      }
      String base = "stylesheetCleanupFilter.allowedNamespace." + i;
      String rawName = namespace.hasAttribute("name") ? namespace.getAttribute("name") : null;
      String label =
          "Stylesheet cleanup namespace "
              + i
              + (StringUtils.isNotBlank(rawName) ? " (" + rawName.trim() + ")" : "");
      for (String attribute : sortedAttributeNames(namespace)) {
        addOperationalXmlValue(
            acc,
            base + "." + keyToken(attribute, attribute),
            label + " " + attribute,
            CATEGORY_SERVER,
            SOURCE_STYLESHEET_CLEANUP_FILTER,
            namespace.getAttribute(attribute));
      }
      addStylesheetNamespaceChildren(namespace, base, label, acc);
    }
  }

  private static void addStylesheetNamespaceChildren(
      Element namespace, String base, String label, Accumulator acc) {
    int elements = 0;
    int attributes = 0;
    for (Node node = namespace.getFirstChild(); node != null; node = node.getNextSibling()) {
      if (!(node instanceof Element child)) {
        continue;
      }
      String tag = child.getTagName();
      int index;
      if ("allowedElement".equals(tag)) {
        index = elements++;
      } else if ("allowedAttribute".equals(tag)) {
        index = attributes++;
      } else {
        continue;
      }
      addStylesheetChild(child, base, label, tag, index, acc);
    }
  }

  private static void addStylesheetChild(
      Element child, String base, String label, String tag, int index, Accumulator acc) {
    String childBase = base + "." + keyToken(tag, tag) + "." + index;
    List<String> childAttributes = sortedAttributeNames(child);
    for (String attribute : childAttributes) {
      addOperationalXmlValue(
          acc,
          childBase + "." + keyToken(attribute, attribute),
          label + " " + tag + " " + index + " " + attribute,
          CATEGORY_SERVER,
          SOURCE_STYLESHEET_CLEANUP_FILTER,
          child.getAttribute(attribute));
    }
    if (childAttributes.isEmpty()) {
      addOperationalXmlValue(
          acc,
          childBase,
          label + " " + tag + " " + index,
          CATEGORY_SERVER,
          SOURCE_STYLESHEET_CLEANUP_FILTER,
          child.getTextContent());
    }
  }

  /**
   * Parse {@code sys_createTranslations.properties} (#9357) onto read-only Admin entries (prefix
   * {@code createTranslations.}, category {@code Server}). The shipped file comments its keys
   * with {@code //} lines, which {@link Properties} does not treat as comments, so {@code //}
   * lines are dropped before loading; {@code #}/{@code !} comments keep standard semantics.
   * Bytes decode as ISO-8859-1 — the same encoding {@code Properties.load(InputStream)} uses in
   * the runtime consumer ({@code PSCreateTranslations}) — so catalog values match what
   * translation creation actually reads.
   */
  private static void addCreateTranslationsProperties(Path path, Accumulator acc) {
    List<String> lines;
    try {
      String text = new String(Files.readAllBytes(path), StandardCharsets.ISO_8859_1);
      lines = text.lines().toList();
    } catch (IOException | RuntimeException e) {
      log.debug(
          "Unable to read {} for read-only catalog discovery: {}",
          path.getFileName(),
          e.getMessage());
      return;
    }
    List<String> contentLines = new ArrayList<>();
    for (String line : lines) {
      if (!line.trim().startsWith("//")) {
        contentLines.add(line);
      }
    }
    Properties properties = new Properties();
    try {
      properties.load(new StringReader(String.join("\n", contentLines)));
    } catch (IOException | RuntimeException e) {
      log.debug(
          "Unable to parse {} for read-only catalog discovery: {}",
          path.getFileName(),
          e.getMessage());
      return;
    }
    List<String> names = new ArrayList<>(properties.stringPropertyNames());
    Collections.sort(names);
    for (String rawKey : names) {
      addSystemPropertyEntry(
          SOURCE_SYS_CREATE_TRANSLATIONS,
          CATEGORY_SERVER,
          "createTranslations",
          rawKey,
          systemDisplayName("createTranslations", rawKey, "Create translations"),
          properties.getProperty(rawKey),
          null,
          acc);
    }
  }

  /**
   * Parse {@code ContentConnector/contentconnector.xml} (#9357, category {@code Import}) by
   * walking the shipped structure generically: element identity is its tokenized {@code name}
   * attribute when present (so {@code PSXProperty} rows key on their property name), otherwise
   * its tag; attributes become {@code .<attribute>} entries and leaf text becomes the entry
   * value. The connection {@code User}/{@code Password} leaves are credential-named, so the
   * shared classifier masks them (defense-in-depth via {@link #looksSecretKey(String)}); this
   * file is discovered only when present in the layout. Credential context propagates down the
   * walk (Codex P2 round 2): a {@code PSXProperty} named {@code loginPw}/{@code key}/… masks
   * its nested {@code <Value>} even though the leaf key segment is just {@code Value}.
   * Malformed or entity-bearing files contribute no entries.
   */
  private static void parseContentConnector(Path path, Accumulator acc) {
    Document doc = parseXmlQuietly(path, SOURCE_CONTENT_CONNECTOR);
    if (doc == null) {
      return;
    }
    Element root = doc.getDocumentElement();
    if (root == null) {
      return;
    }
    walkContentConnector(root, "contentConnector", "Content connector", acc, false);
  }

  private static void walkContentConnector(
      Element element, String keyBase, String label, Accumulator acc, boolean secretContext) {
    for (String attribute : sortedAttributeNames(element)) {
      addOperationalXmlValue(
          acc,
          keyBase + "." + keyToken(attribute, attribute),
          label + " " + attribute,
          CATEGORY_IMPORT,
          SOURCE_CONTENT_CONNECTOR,
          element.getAttribute(attribute),
          secretContext);
    }
    Set<String> usedSegments = new LinkedHashSet<>();
    boolean hasElementChild = false;
    int siblingIndex = 0;
    for (Node node = element.getFirstChild(); node != null; node = node.getNextSibling()) {
      if (!(node instanceof Element child)) {
        continue;
      }
      hasElementChild = true;
      String tag = child.getTagName();
      String rawName = StringUtils.trimToNull(child.getAttribute("name"));
      String candidate =
          rawName != null ? keyToken(rawName, tag) : keyToken(tag, "element-" + siblingIndex);
      String segment = uniqueIdentity(candidate, siblingIndex, usedSegments);
      String childLabel =
          label + " " + (rawName != null ? rawName : tag) + " (" + segment + ")";
      boolean childSecret =
          secretContext
              || looksSecretKey(segment)
              || (rawName != null && looksSecretKey(rawName))
              || looksSecretKey(tag);
      walkContentConnector(child, keyBase + "." + segment, childLabel, acc, childSecret);
      siblingIndex++;
    }
    if (!hasElementChild) {
      String text = element.getTextContent() == null ? "" : element.getTextContent().trim();
      if (!text.isEmpty() || !element.hasAttributes()) {
        addOperationalXmlValue(
            acc, keyBase, label, CATEGORY_IMPORT, SOURCE_CONTENT_CONNECTOR, text, secretContext);
      }
    }
  }

  // ---------------------------------------------------------------------------------------------
  // CMS Jetty runtime domains: Artemis broker/MQ, rewrite, JAAS login, perc-logging (#9398)
  // ---------------------------------------------------------------------------------------------

  /**
   * Resolved CMS Jetty runtime files (#9398; any component may be {@code null}/absent). The
   * {@code perc-logging.ini} sources are a list because Jetty merges {@code jetty/defaults} with
   * {@code jetty/base} overrides (base wins); tests supply fixture paths through {@link #of}.
   */
  record JettyRuntimeConfigFiles(
      Path brokerXml,
      Path percMqXml,
      Path jettyRewriteXml,
      Path loginConf,
      List<Path> percLoggingIniSources) {

    JettyRuntimeConfigFiles {
      percLoggingIniSources =
          percLoggingIniSources == null ? List.of() : List.copyOf(percLoggingIniSources);
    }

    static JettyRuntimeConfigFiles of(
        Path brokerXml, Path percMqXml, Path jettyRewriteXml, Path loginConf, Path percLoggingIni) {
      return new JettyRuntimeConfigFiles(
          brokerXml,
          percMqXml,
          jettyRewriteXml,
          loginConf,
          percLoggingIni == null ? List.of() : List.of(percLoggingIni));
    }

    static JettyRuntimeConfigFiles none() {
      return of(null, null, null, null, null);
    }

    /** Resolve the five CMS Jetty runtime files under one Jetty base directory (portable joins). */
    static JettyRuntimeConfigFiles under(Path jettyBase) {
      Path etc = jettyBase.resolve("etc");
      return of(
          etc.resolve("artemis").resolve(SOURCE_BROKER_XML),
          etc.resolve(SOURCE_PERC_MQ_XML),
          etc.resolve(SOURCE_JETTY_REWRITE_XML),
          etc.resolve(SOURCE_JETTY_LOGIN_CONF),
          jettyBase.resolve("start.d").resolve(SOURCE_PERC_LOGGING_INI));
    }
  }

  /**
   * Parse the given CMS Jetty runtime files (any may be {@code null}/absent). Absent or unreadable
   * files contribute no entries; malformed or entity-bearing XML contributes none for that file.
   */
  static Discovery discoverJettyRuntime(JettyRuntimeConfigFiles files) {
    Accumulator acc = new Accumulator();
    discoverJettyRuntime(files, acc);
    return acc.toDiscovery();
  }

  private static void discoverJettyRuntime(JettyRuntimeConfigFiles files, Accumulator acc) {
    if (files == null) {
      return;
    }
    if (isRegular(files.brokerXml())) {
      parseBrokerXml(files.brokerXml(), acc);
    }
    if (isRegular(files.percMqXml())) {
      parseJettyConfigureXml(
          files.percMqXml(), "percMq", CATEGORY_MESSAGING, SOURCE_PERC_MQ_XML, acc);
    }
    if (isRegular(files.jettyRewriteXml())) {
      parseJettyConfigureXml(
          files.jettyRewriteXml(), "rewrite", CATEGORY_HTTP_TLS, SOURCE_JETTY_REWRITE_XML, acc);
    }
    if (isRegular(files.loginConf())) {
      parseLoginConf(files.loginConf(), acc);
    }
    if (!files.percLoggingIniSources().isEmpty()) {
      addPercLoggingIni(files.percLoggingIniSources(), acc);
    }
  }

  /**
   * Production CMS Jetty runtime resolution (#9398): first existing {@code etc} candidate for the
   * single-file configs (broker under {@code etc/artemis/} first) and all existing {@code
   * start.d/perc-logging.ini} candidates (defaults before base overrides).
   */
  static JettyRuntimeConfigFiles jettyRuntimeConfigFiles() {
    return new JettyRuntimeConfigFiles(
        firstExistingFile(brokerXmlCandidates()),
        firstExistingFile(jettyCandidates(SOURCE_PERC_MQ_XML, "etc")),
        firstExistingFile(jettyCandidates(SOURCE_JETTY_REWRITE_XML, "etc")),
        firstExistingFile(jettyCandidates(SOURCE_JETTY_LOGIN_CONF, "etc")),
        existingIniCandidates(SOURCE_PERC_LOGGING_INI, "start.d"));
  }

  /** Candidates for {@code broker.xml}: the shipped {@code etc/artemis/} layout, then {@code etc/}. */
  private static List<Path> brokerXmlCandidates() {
    List<Path> candidates = new ArrayList<>();
    for (Path base : jettyBaseCandidates()) {
      candidates.add(base.resolve("etc").resolve("artemis").resolve(SOURCE_BROKER_XML));
    }
    candidates.addAll(jettyCandidates(SOURCE_BROKER_XML, "etc"));
    return candidates;
  }

  /**
   * Shared read-only Admin entry for the #9398 CMS Jetty runtime domains: secret when the catalog
   * key looks credential-bearing, the value does, or a credential-named ancestor element
   * ({@code <Set>}/{@code <Call>}/JAAS option) forces it.
   */
  private static void addJettyRuntimeValue(
      Accumulator acc,
      String key,
      String displayName,
      String category,
      String sourceFile,
      String rawValue,
      boolean forceSecret) {
    if (rawValue == null) {
      return;
    }
    addOperationalXmlValue(acc, key, displayName, category, sourceFile, rawValue, forceSecret);
  }

  /** Local name of an element, tolerating namespace-aware and non-namespace-aware parsers. */
  private static String localTag(Element element) {
    String local = element.getLocalName();
    if (local != null) {
      return local;
    }
    String tag = element.getTagName();
    int colon = tag.indexOf(':');
    return colon >= 0 ? tag.substring(colon + 1) : tag;
  }

  /** Direct child elements of a parent, in document order. */
  private static List<Element> childElements(Element parent) {
    List<Element> children = new ArrayList<>();
    for (Node node = parent.getFirstChild(); node != null; node = node.getNextSibling()) {
      if (node instanceof Element child) {
        children.add(child);
      }
    }
    return children;
  }

  /**
   * Catalog key segment for a kebab-case XML tag/attribute: {@code persistence-enabled} becomes
   * {@code persistenceEnabled}; already-camelCase names pass through unchanged.
   */
  private static String camelToken(String raw, String fallback) {
    String token = keyToken(raw, fallback);
    StringBuilder out = new StringBuilder();
    boolean capitalize = false;
    for (int i = 0; i < token.length(); i++) {
      char c = token.charAt(i);
      if (c == '-') {
        capitalize = true;
        continue;
      }
      out.append(capitalize ? Character.toUpperCase(c) : c);
      capitalize = false;
    }
    return out.isEmpty() ? fallback : out.toString();
  }

  /** Identity segment for names that may contain dots (addresses, queues, modules): dots become '-'. */
  private static String identityToken(String raw, String fallback) {
    return keyToken(raw, fallback).replace('.', '-');
  }

  /**
   * Parse Artemis {@code broker.xml} (#9398, category {@code Messaging}): the core name,
   * persistence/security toggles and data directories, acceptors, address settings, and the
   * declared addresses/queues. The shipped file declares three queues ({@code
   * PERCUSSION.NOTIFICATIONS}, {@code PERCUSSION.PUBLISHING}, {@code PERCUSSION.EMAIL}). Unknown
   * core children fall back to a generic walk so new Artemis settings are still discovered.
   * Malformed or entity-bearing files contribute no entries.
   */
  private static void parseBrokerXml(Path path, Accumulator acc) {
    Document doc = parseXmlQuietly(path, SOURCE_BROKER_XML);
    if (doc == null) {
      return;
    }
    Element root = doc.getDocumentElement();
    if (root == null) {
      return;
    }
    Element core = null;
    for (Element child : childElements(root)) {
      if ("core".equals(localTag(child))) {
        core = child;
        break;
      }
    }
    if (core == null) {
      core = root;
    }
    for (Element child : childElements(core)) {
      addBrokerCoreChild(child, acc);
    }
  }

  private static void addBrokerCoreChild(Element child, Accumulator acc) {
    switch (localTag(child)) {
      case "acceptors" -> addBrokerAcceptors(child, acc);
      case "address-settings" -> addBrokerAddressSettings(child, acc);
      case "addresses" -> addBrokerAddresses(child, acc);
      default -> addBrokerCoreLeafOrSubtree(child, acc);
    }
  }

  /**
   * Unknown core children: leaf settings (name, toggles, directories) emit their trimmed text;
   * nested subtrees walk generically so credential element names (for example a {@code <password>}
   * under an unknown {@code <bridges>} element) keep their secret context instead of being
   * flattened into one unclassified text entry (Codex P1, #9398).
   */
  private static void addBrokerCoreLeafOrSubtree(Element child, Accumulator acc) {
    String tag = localTag(child);
    String base = "artemisBroker." + camelToken(tag, tag);
    if (hasElementChild(child)) {
      addBrokerGeneric(child, base, "Artemis broker " + tag, acc, looksSecretKey(tag));
    } else {
      addBrokerValue(acc, base, "Artemis broker " + tag, StringUtils.trimToNull(child.getTextContent()));
    }
  }

  private static void addBrokerAcceptors(Element acceptors, Accumulator acc) {
    List<Element> children = childElements(acceptors);
    Set<String> usedIdentities = new LinkedHashSet<>();
    for (int i = 0; i < children.size(); i++) {
      Element acceptor = children.get(i);
      String rawName = StringUtils.trimToNull(acceptor.getAttribute("name"));
      String identity =
          uniqueIdentity(identityToken(rawName, "acceptor-" + i), i, usedIdentities);
      String base = "artemisBroker.acceptor." + identity;
      String label = "Artemis acceptor " + (rawName != null ? rawName : identity);
      if (hasElementChild(acceptor)) {
        // Nested acceptor parameters keep their element names (and secret context) instead of
        // flattening into the ".value" text entry.
        for (Element child : childElements(acceptor)) {
          String tag = localTag(child);
          addBrokerGeneric(
              child, base + "." + camelToken(tag, tag), label + " " + tag, acc, looksSecretKey(tag));
        }
      } else {
        String text = StringUtils.trimToNull(acceptor.getTextContent());
        if (text != null) {
          addBrokerValue(acc, base + ".value", label + " address", text);
        }
      }
      addBrokerAttributes(acc, acceptor, base, label);
    }
  }

  private static void addBrokerAddressSettings(Element settings, Accumulator acc) {
    List<Element> children = childElements(settings);
    for (int i = 0; i < children.size(); i++) {
      Element setting = children.get(i);
      if (!"address-setting".equals(localTag(setting))) {
        continue;
      }
      String base = "artemisBroker.addressSetting." + i;
      String label = "Artemis address setting " + i;
      String match = StringUtils.trimToNull(setting.getAttribute("match"));
      if (match != null) {
        addBrokerValue(acc, base + ".match", label + " match pattern", match);
      }
      addBrokerAttributes(acc, setting, base, label, "match");
      for (Element child : childElements(setting)) {
        String tag = localTag(child);
        String childBase = base + "." + camelToken(tag, tag);
        boolean secret =
            elementSecretContext(child, looksSecretKey(tag) || looksSecretKey(childBase));
        if (child.getChildNodes() != null && hasElementChild(child)) {
          addBrokerGeneric(child, childBase, label + " " + tag, acc, secret);
        } else {
          addJettyRuntimeValue(
              acc,
              childBase,
              label + " " + tag,
              CATEGORY_MESSAGING,
              SOURCE_BROKER_XML,
              child.getTextContent(),
              secret);
        }
      }
    }
  }

  private static void addBrokerAddresses(Element addresses, Accumulator acc) {
    List<Element> children = childElements(addresses);
    Set<String> usedIdentities = new LinkedHashSet<>();
    for (int i = 0; i < children.size(); i++) {
      Element address = children.get(i);
      if (!"address".equals(localTag(address))) {
        continue;
      }
      String rawName = StringUtils.trimToNull(address.getAttribute("name"));
      String identity =
          uniqueIdentity(identityToken(rawName, "address-" + i), i, usedIdentities);
      String base = "artemisBroker.address." + identity;
      String label = "Artemis address " + (rawName != null ? rawName : identity);
      if (rawName != null) {
        addBrokerValue(acc, base + ".name", label + " name", rawName);
      }
      addBrokerAttributes(acc, address, base, label, "name");
      addBrokerAddressChildren(address, base, label, acc);
    }
  }

  private static void addBrokerAddressChildren(
      Element address, String base, String label, Accumulator acc) {
    Set<String> usedQueueIds = new LinkedHashSet<>();
    int queueIndex = 0;
    for (Element child : childElements(address)) {
      String tag = localTag(child);
      if ("anycast".equals(tag) || "multicast".equals(tag)) {
        // Routing containers: queues flatten under the address (routing type in the label).
        addBrokerAttributes(acc, child, base + "." + camelToken(tag, tag), label + " " + tag);
        queueIndex =
            addBrokerQueues(child, base, label + " " + tag, queueIndex, usedQueueIds, acc);
      } else if ("queue".equals(tag)) {
        queueIndex = addBrokerQueue(child, base, label, queueIndex, usedQueueIds, acc);
      } else {
        addBrokerGeneric(
            child,
            base + "." + camelToken(tag, tag),
            label + " " + tag,
            acc,
            looksSecretKey(tag));
      }
    }
  }

  private static int addBrokerQueues(
      Element container,
      String base,
      String label,
      int queueIndex,
      Set<String> usedQueueIds,
      Accumulator acc) {
    int next = queueIndex;
    for (Element child : childElements(container)) {
      if ("queue".equals(localTag(child))) {
        next = addBrokerQueue(child, base, label, next, usedQueueIds, acc);
      }
    }
    return next;
  }

  private static int addBrokerQueue(
      Element queue,
      String base,
      String label,
      int queueIndex,
      Set<String> usedQueueIds,
      Accumulator acc) {
    String rawName = StringUtils.trimToNull(queue.getAttribute("name"));
    String identity =
        uniqueIdentity(
            identityToken(rawName, "queue-" + queueIndex), queueIndex, usedQueueIds);
    String queueBase = base + ".queue." + identity;
    String queueLabel = label + " queue " + (rawName != null ? rawName : identity);
    if (rawName != null) {
      addBrokerValue(acc, queueBase + ".name", queueLabel + " name", rawName);
    }
    addBrokerAttributes(acc, queue, queueBase, queueLabel, "name");
    for (Element child : childElements(queue)) {
      String tag = localTag(child);
      boolean secret = elementSecretContext(child, looksSecretKey(tag));
      if (hasElementChild(child)) {
        addBrokerGeneric(
            child, queueBase + "." + camelToken(tag, tag), queueLabel + " " + tag, acc, secret);
      } else {
        addJettyRuntimeValue(
            acc,
            queueBase + "." + camelToken(tag, tag),
            queueLabel + " " + tag,
            CATEGORY_MESSAGING,
            SOURCE_BROKER_XML,
            child.getTextContent(),
            secret);
      }
    }
    return queueIndex + 1;
  }

  private static void addBrokerAttributes(
      Accumulator acc, Element element, String base, String label, String... skip) {
    Set<String> skipped = Set.of(skip);
    for (String attribute : sortedAttributeNames(element)) {
      if (skipped.contains(attribute)) {
        continue;
      }
      addBrokerValue(
          acc,
          base + "." + camelToken(attribute, attribute),
          label + " " + attribute,
          element.getAttribute(attribute));
    }
  }

  private static void addBrokerValue(
      Accumulator acc, String key, String displayName, String rawValue) {
    addJettyRuntimeValue(
        acc, key, displayName, CATEGORY_MESSAGING, SOURCE_BROKER_XML, rawValue, false);
  }

  /** Generic fallback walk for unknown Artemis elements (attributes + leaf text). */
  /**
   * Credential context for one generic-walk element: inherited context, its own credential-named
   * tag, or a credential-bearing {@code name} attribute (for example a generic-walked {@code
   * <Set name="password">}) — Codex P1 (#9398 round 2).
   */
  private static boolean elementSecretContext(Element element, boolean inherited) {
    return inherited
        || looksSecretKey(element.getAttribute("name"))
        || looksSecretKey(localTag(element));
  }

  private static void addBrokerGeneric(
      Element element, String keyBase, String label, Accumulator acc, boolean secretContext) {
    boolean ownSecret = elementSecretContext(element, secretContext);
    for (String attribute : sortedAttributeNames(element)) {
      addJettyRuntimeValue(
          acc,
          keyBase + "." + camelToken(attribute, attribute),
          label + " " + attribute,
          CATEGORY_MESSAGING,
          SOURCE_BROKER_XML,
          element.getAttribute(attribute),
          ownSecret);
    }
    List<Element> children = childElements(element);
    if (children.isEmpty()) {
      String text = element.getTextContent() == null ? "" : element.getTextContent().trim();
      if (!text.isEmpty() || !element.hasAttributes()) {
        addJettyRuntimeValue(
            acc, keyBase, label, CATEGORY_MESSAGING, SOURCE_BROKER_XML, text, ownSecret);
      }
      return;
    }
    Set<String> usedSegments = new LinkedHashSet<>();
    for (int i = 0; i < children.size(); i++) {
      Element child = children.get(i);
      String tag = localTag(child);
      String segment =
          uniqueIdentity(camelToken(tag, tag), i, usedSegments);
      boolean childSecret =
          ownSecret
              || looksSecretKey(tag)
              || looksSecretKey(segment)
              || looksSecretKey(child.getAttribute("name"));
      addBrokerGeneric(
          child, keyBase + "." + segment, label + " " + tag, acc, childSecret);
    }
  }

  /**
   * Parse a Jetty XML configuration file ({@code perc-mq.xml} / {@code jetty-rewrite.xml}, #9398)
   * by walking its {@code <Configure>} tree: top-level {@code <New>} beans key on their {@code id}
   * (falling back to class/index), {@code <Set>} values nest under {@code .set.<name>}, {@code
   * <Arg>} values keep their sibling index (blank args hold their position but emit no entry),
   * nested {@code <New>} beans nest under the arg/set that holds them, and {@code <Property>} /
   * {@code <Ref>} / {@code <Get>} attributes are surfaced verbatim. Credential context propagates
   * from credential-named Set/Call/Property names to nested values. Malformed or entity-bearing
   * files contribute no entries.
   */
  private static void parseJettyConfigureXml(
      Path path, String keyPrefix, String category, String sourceFile, Accumulator acc) {
    Document doc = parseXmlQuietly(path, sourceFile);
    if (doc == null) {
      return;
    }
    Element root = doc.getDocumentElement();
    if (root == null) {
      return;
    }
    List<Element> children = childElements(root);
    Set<String> usedTopLevel = new LinkedHashSet<>();
    Set<String> usedTopLevelSets = new LinkedHashSet<>();
    for (int i = 0; i < children.size(); i++) {
      addJettyTopLevel(
          children.get(i), keyPrefix, i, usedTopLevel, usedTopLevelSets, category, sourceFile, acc);
    }
  }

  private static void addJettyTopLevel(
      Element element,
      String keyPrefix,
      int index,
      Set<String> usedTopLevel,
      Set<String> usedTopLevelSets,
      String category,
      String sourceFile,
      Accumulator acc) {
    String tag = localTag(element);
    if ("New".equals(tag)) {
      String rawId = StringUtils.trimToNull(element.getAttribute("id"));
      String rawClass = StringUtils.trimToNull(element.getAttribute("class"));
      String identity =
          uniqueIdentity(
              identityToken(rawId != null ? rawId : rawClass, "new-" + index),
              index,
              usedTopLevel);
      String label = "Jetty bean " + identity;
      addJettyNew(
          element,
          keyPrefix + "." + identity,
          label,
          false,
          category,
          sourceFile,
          acc);
    } else if ("Set".equals(tag)) {
      addJettySet(
          element, keyPrefix, "Jetty configuration", false, usedTopLevelSets, index, category, sourceFile, acc);
    } else if ("Get".equals(tag)) {
      String rawId = StringUtils.trimToNull(element.getAttribute("id"));
      String segment =
          uniqueIdentity(identityToken(rawId, "get-" + index), index, usedTopLevel);
      String base = keyPrefix + ".get." + segment;
      addJettyAttributes(element, base, "Jetty get " + segment, false, category, sourceFile, acc);
      addJettyGetChildren(element, base, "Jetty get " + segment, category, sourceFile, acc);
    } else {
      // Repeated top-level elements (for example multiple <Call> elements, Codex P2 #9398
      // round 5) disambiguate instead of colliding on one shared key prefix.
      String segment =
          uniqueIdentity(camelToken(tag, tag), index, usedTopLevel);
      addJettyGeneric(element, keyPrefix + "." + segment, "Jetty " + tag, false, category, sourceFile, acc);
    }
  }

  /**
   * Traverse a top-level {@code <Get>} subtree (#9398 Codex P2 round 2): Jetty applies nested
   * settings under {@code <Get name="handler">} overrides, so {@code <Set>}/{@code<New>}/
   * {@code <Call>}/{@code <Arg>} children dispatch through the same structured handlers (and
   * credential classification) as {@code <New>} children instead of being silently omitted.
   */
  private static void addJettyGetChildren(
      Element element, String base, String label, String category, String sourceFile, Accumulator acc) {
    Set<String> usedCalls = new LinkedHashSet<>();
    Set<String> usedSets = new LinkedHashSet<>();
    int argIndex = 0;
    int callIndex = 0;
    int setIndex = 0;
    for (Element child : childElements(element)) {
      switch (localTag(child)) {
        case "Set" ->
            setIndex =
                addJettySet(child, base, label, false, usedSets, setIndex, category, sourceFile, acc);
        case "Call" ->
            callIndex =
                addJettyCall(
                    child, base, label, false, usedCalls, callIndex, category, sourceFile, acc);
        case "Arg" ->
            addJettyArg(child, base, label, argIndex++, false, category, sourceFile, acc);
        case "New" -> {
          String rawId = StringUtils.trimToNull(child.getAttribute("id"));
          String rawClass = StringUtils.trimToNull(child.getAttribute("class"));
          String segment = identityToken(rawId != null ? rawId : rawClass, "new");
          addJettyNew(
              child, base + "." + segment, label + " " + segment, false, category, sourceFile, acc);
        }
        default -> {
          String childTag = localTag(child);
          addJettyGeneric(
              child,
              base + "." + camelToken(childTag, childTag),
              label + " " + childTag,
              looksSecretKey(childTag),
              category,
              sourceFile,
              acc);
        }
      }
    }
  }

  private static void addJettyNew(
      Element element,
      String base,
      String label,
      boolean secretContext,
      String category,
      String sourceFile,
      Accumulator acc) {
    String id = StringUtils.trimToNull(element.getAttribute("id"));
    if (id != null) {
      addJettyRuntimeValue(acc, base + ".id", label + " id", category, sourceFile, id, secretContext);
    }
    String beanClass = StringUtils.trimToNull(element.getAttribute("class"));
    if (beanClass != null) {
      addJettyRuntimeValue(
          acc, base + ".class", label + " class", category, sourceFile, beanClass, secretContext);
    }
    addJettyAttributes(element, base, label, secretContext, category, sourceFile, acc, "id", "class");
    Set<String> usedCalls = new LinkedHashSet<>();
    Set<String> usedSets = new LinkedHashSet<>();
    int argIndex = 0;
    int callIndex = 0;
    int setIndex = 0;
    for (Element child : childElements(element)) {
      switch (localTag(child)) {
        case "Set" -> {
          setIndex = addJettySet(child, base, label, secretContext, usedSets, setIndex, category, sourceFile, acc);
        }
        case "Call" -> {
          callIndex = addJettyCall(child, base, label, secretContext, usedCalls, callIndex, category, sourceFile, acc);
        }
        case "Arg" -> {
          addJettyArg(child, base, label, argIndex++, secretContext, category, sourceFile, acc);
        }
        case "New" -> {
          String rawId = StringUtils.trimToNull(child.getAttribute("id"));
          String rawClass = StringUtils.trimToNull(child.getAttribute("class"));
          String segment = identityToken(rawId != null ? rawId : rawClass, "new");
          addJettyNew(child, base + "." + segment, label + " " + segment, secretContext, category, sourceFile, acc);
        }
        default -> {
          String tag = localTag(child);
          addJettyGeneric(child, base + "." + camelToken(tag, tag), label + " " + tag, secretContext || looksSecretKey(tag), category, sourceFile, acc);
        }
      }
    }
  }

  private static int addJettySet(
      Element element,
      String base,
      String label,
      boolean secretContext,
      Set<String> usedSegments,
      int setIndex,
      String category,
      String sourceFile,
      Accumulator acc) {
    String name = StringUtils.trimToNull(element.getAttribute("name"));
    String segment =
        uniqueIdentity(identityToken(name, "set-" + setIndex), setIndex, usedSegments);
    String childBase = base + ".set." + segment;
    String childLabel = label + " set " + (name != null ? name : segment);
    boolean childSecret = secretContext || (name != null && looksSecretKey(name));
    addJettyAttributes(element, childBase, childLabel, childSecret, category, sourceFile, acc, "name");
    List<Element> children = childElements(element);
    if (children.isEmpty()) {
      addJettyRuntimeValue(
          acc, childBase, childLabel, category, sourceFile, element.getTextContent(), childSecret);
      return setIndex + 1;
    }
    boolean refEmitted = false;
    for (Element child : children) {
      String tag = localTag(child);
      switch (tag) {
        case "New" -> {
          String rawId = StringUtils.trimToNull(child.getAttribute("id"));
          String rawClass = StringUtils.trimToNull(child.getAttribute("class"));
          String seg = identityToken(rawId != null ? rawId : rawClass, "new");
          addJettyNew(child, childBase + "." + seg, childLabel + " " + seg, childSecret, category, sourceFile, acc);
        }
        case "Property" -> addJettyProperty(child, childBase + ".property", childLabel + " property", childSecret, category, sourceFile, acc);
        case "Ref" -> {
          String refid = StringUtils.trimToNull(child.getAttribute("refid"));
          if (refid != null && !refEmitted) {
            addJettyRuntimeValue(acc, childBase + ".refid", childLabel + " reference", category, sourceFile, refid, childSecret);
            refEmitted = true;
          }
          addJettyAttributes(child, childBase, childLabel, childSecret, category, sourceFile, acc, "refid");
        }
        default -> addJettyGeneric(child, childBase + "." + camelToken(tag, tag), childLabel + " " + tag, childSecret || looksSecretKey(tag), category, sourceFile, acc);
      }
    }
    return setIndex + 1;
  }

  private static int addJettyCall(
      Element element,
      String base,
      String label,
      boolean secretContext,
      Set<String> usedSegments,
      int callIndex,
      String category,
      String sourceFile,
      Accumulator acc) {
    String name = StringUtils.trimToNull(element.getAttribute("name"));
    String segment =
        uniqueIdentity(identityToken(name, "call-" + callIndex), callIndex, usedSegments);
    String childBase = base + ".call." + segment;
    String childLabel = label + " call " + (name != null ? name : segment);
    boolean childSecret = secretContext || (name != null && looksSecretKey(name));
    List<Element> children = childElements(element);
    if (children.isEmpty()) {
      // A bare <Call name="start"/> invocation: the entry value is the invoked method name.
      addJettyRuntimeValue(
          acc, childBase, childLabel, category, sourceFile, name != null ? name : "", childSecret);
      return callIndex + 1;
    }
    if (name != null) {
      addJettyRuntimeValue(acc, childBase + ".name", childLabel + " name", category, sourceFile, name, childSecret);
    }
    int argIndex = 0;
    for (Element child : children) {
      if ("Arg".equals(localTag(child))) {
        addJettyArg(child, childBase, childLabel, argIndex++, childSecret, category, sourceFile, acc);
      } else {
        String tag = localTag(child);
        addJettyGeneric(child, childBase + "." + camelToken(tag, tag), childLabel + " " + tag, childSecret || looksSecretKey(tag), category, sourceFile, acc);
      }
    }
    return callIndex + 1;
  }

  private static void addJettyArg(
      Element element,
      String base,
      String label,
      int argIndex,
      boolean secretContext,
      String category,
      String sourceFile,
      Accumulator acc) {
    String childBase = base + ".arg." + argIndex;
    String childLabel = label + " argument " + argIndex;
    // A named argument (<Arg name="password">, Codex P1 #9398 round 3) carries its credential
    // context in the name attribute: classify before emitting the value or traversing children.
    String argName = StringUtils.trimToNull(element.getAttribute("name"));
    boolean argSecret = secretContext || (argName != null && looksSecretKey(argName));
    if (argName != null) {
      addJettyRuntimeValue(acc, childBase + ".name", childLabel + " name", category, sourceFile, argName, argSecret);
    }
    List<Element> children = childElements(element);
    if (children.isEmpty()) {
      String text = StringUtils.trimToNull(element.getTextContent());
      if (text != null) {
        addJettyRuntimeValue(acc, childBase, childLabel, category, sourceFile, text, argSecret);
      }
      return;
    }
    for (Element child : children) {
      String tag = localTag(child);
      switch (tag) {
        case "New" -> addJettyNew(child, childBase, childLabel, argSecret, category, sourceFile, acc);
        case "Property" -> addJettyProperty(child, childBase + ".property", childLabel + " property", argSecret, category, sourceFile, acc);
        case "Ref" -> {
          String refid = StringUtils.trimToNull(child.getAttribute("refid"));
          if (refid != null) {
            addJettyRuntimeValue(acc, childBase + ".refid", childLabel + " reference", category, sourceFile, refid, argSecret);
          }
        }
        default -> addJettyGeneric(child, childBase + "." + camelToken(tag, tag), childLabel + " " + tag, argSecret || looksSecretKey(tag), category, sourceFile, acc);
      }
    }
  }

  private static void addJettyProperty(
      Element element,
      String base,
      String label,
      boolean secretContext,
      String category,
      String sourceFile,
      Accumulator acc) {
    String propName = StringUtils.trimToNull(element.getAttribute("name"));
    boolean childSecret = secretContext || (propName != null && looksSecretKey(propName));
    addJettyAttributes(element, base, label, childSecret, category, sourceFile, acc);
    if (!element.hasAttributes() && childElements(element).isEmpty()) {
      addJettyRuntimeValue(acc, base, label, category, sourceFile, element.getTextContent(), childSecret);
    }
    for (Element child : childElements(element)) {
      String tag = localTag(child);
      addJettyGeneric(child, base + "." + camelToken(tag, tag), label + " " + tag, childSecret || looksSecretKey(tag), category, sourceFile, acc);
    }
  }

  private static void addJettyAttributes(
      Element element,
      String base,
      String label,
      boolean secretContext,
      String category,
      String sourceFile,
      Accumulator acc,
      String... skip) {
    Set<String> skipped = Set.of(skip);
    for (String attribute : sortedAttributeNames(element)) {
      if (skipped.contains(attribute)) {
        continue;
      }
      addJettyRuntimeValue(
          acc,
          base + "." + identityToken(attribute, attribute),
          label + " " + attribute,
          category,
          sourceFile,
          element.getAttribute(attribute),
          secretContext);
    }
  }

  /** Generic fallback walk for unknown Jetty XML elements (attributes + leaf text). */
  private static void addJettyGeneric(
      Element element,
      String keyBase,
      String label,
      boolean secretContext,
      String category,
      String sourceFile,
      Accumulator acc) {
    boolean ownSecret = elementSecretContext(element, secretContext);
    addJettyAttributes(element, keyBase, label, ownSecret, category, sourceFile, acc);
    List<Element> children = childElements(element);
    if (children.isEmpty()) {
      String text = element.getTextContent() == null ? "" : element.getTextContent().trim();
      if (!text.isEmpty() || !element.hasAttributes()) {
        addJettyRuntimeValue(acc, keyBase, label, category, sourceFile, text, ownSecret);
      }
      return;
    }
    Set<String> usedSegments = new LinkedHashSet<>();
    for (int i = 0; i < children.size(); i++) {
      Element child = children.get(i);
      String tag = localTag(child);
      String rawId = StringUtils.trimToNull(child.getAttribute("id"));
      String seg =
          uniqueIdentity(
              identityToken(rawId != null ? rawId : camelToken(tag, tag), tag + "-" + i),
              i,
              usedSegments);
      boolean childSecret =
          ownSecret
              || looksSecretKey(tag)
              || looksSecretKey(seg)
              || looksSecretKey(child.getAttribute("name"));
      addJettyGeneric(child, keyBase + "." + seg, label + " " + tag, childSecret, category, sourceFile, acc);
    }
  }

  /**
   * Parse the JAAS {@code login.conf} (#9398, category {@code Auth}): each application block
   * ({@code rx.policy { … }}) contributes, per login module in order, its class, control flag
   * ({@code required}/{@code sufficient}/…), and options ({@code name=value} tokens, or bare
   * option tokens). Module entries may span lines and terminate at {@code ;}. Credential-named
   * options (for example {@code password=…}) are masked by the shared classifier. A file with
   * no application block contributes no entries.
   */
  private static void parseLoginConf(Path path, Accumulator acc) {
    String text;
    try {
      text = Files.readString(path, StandardCharsets.UTF_8);
    } catch (IOException | RuntimeException e) {
      log.debug(
          "Unable to read {} for read-only catalog discovery: {}",
          path.getFileName(),
          e.getMessage());
      return;
    }
    String withoutBlockComments = stripJaasBlockComments(text);
    JaasLoginParser parser = new JaasLoginParser(acc);
    try {
      for (String rawLine : withoutBlockComments.lines().toList()) {
        // Inline // comments (Codex P2, #9398 round 4): strip trailing comments quote-aware so
        // comment words never become module tokens; a malformed entry must never throw out of
        // discovery and discard every other read-only domain with it.
        String line = stripJaasLineComment(rawLine).trim();
        if (!line.isEmpty()) {
          parser.acceptLine(line);
        }
      }
      parser.finish();
    } catch (RuntimeException e) {
      log.debug(
          "Unable to parse {} for read-only catalog discovery (entries skipped): {}",
          SOURCE_JETTY_LOGIN_CONF,
          e.getMessage());
    }
  }

  /**
   * Remove JAAS {@code /* … *}{@code /} (and trailing {@code //} to end-of-line) comments outside
   * quotes only (Erlang P1, #9398): comment-like sequences inside a quoted value — for example
   * {@code path="/foo/*"} followed by {@code password="prefix*}{@code /alpha bravo"} — must survive
   * verbatim so a credential tail can never be re-tokenized as part of a neighboring non-secret
   * option. Backslash escapes inside quotes are honored, matching the other JAAS helpers. Each
   * removed block comment is replaced by a single space so adjacent tokens stay separated; an
   * unterminated block comment swallows the rest of the file rather than leaking comment words as
   * module tokens.
   */
  private static String stripJaasBlockComments(String text) {
    StringBuilder out = new StringBuilder(text.length());
    char quote = 0;
    boolean escaped = false;
    int i = 0;
    while (i < text.length()) {
      char c = text.charAt(i);
      if (quote != 0) {
        out.append(c);
        if (escaped) {
          escaped = false;
        } else if (c == '\\') {
          escaped = true;
        } else if (c == quote) {
          quote = 0;
        }
        i++;
        continue;
      }
      if (c == '"' || c == '\'') {
        quote = c;
        out.append(c);
        i++;
        continue;
      }
      if (c == '/' && i + 1 < text.length()) {
        char next = text.charAt(i + 1);
        if (next == '*') {
          i += 2;
          while (i < text.length()
              && !(text.charAt(i) == '*' && i + 1 < text.length() && text.charAt(i + 1) == '/')) {
            i++;
          }
          if (i < text.length()) {
            i += 2; // consume the closing */
          }
          out.append(' ');
          continue;
        }
        if (next == '/') {
          i += 2;
          while (i < text.length() && text.charAt(i) != '\n' && text.charAt(i) != '\r') {
            i++;
          }
          continue;
        }
      }
      out.append(c);
      i++;
    }
    return out.toString();
  }

  /** Truncate a JAAS line at the first {@code //} comment outside quotes (backslash escapes honored). */
  private static String stripJaasLineComment(String line) {
    char quote = 0;
    boolean escaped = false;
    for (int i = 0; i + 1 < line.length(); i++) {
      char c = line.charAt(i);
      if (escaped) {
        escaped = false;
        continue;
      }
      if (quote != 0 && c == '\\') {
        escaped = true;
        continue;
      }
      if (quote != 0) {
        if (c == quote) {
          quote = 0;
        }
        continue;
      }
      if (c == '"' || c == '\'') {
        quote = c;
      } else if (c == '/' && line.charAt(i + 1) == '/') {
        return line.substring(0, i);
      }
    }
    return line;
  }

  /** Line-driven JAAS {@code login.conf} parser: application blocks plus semicolon-ended modules. */
  private static final class JaasLoginParser {
    private final Accumulator acc;
    private final Map<String, Integer> moduleCounts = new LinkedHashMap<>();
    private String currentApp;
    private String pendingAppName;
    private final List<String> pendingTokens = new ArrayList<>();

    JaasLoginParser(Accumulator acc) {
      this.acc = acc;
    }

    void acceptLine(String line) {
      String rest = line;
      if (currentApp == null) {
        // Between application blocks a leading ';' is the previous block's terminator, never an
        // application name (Erlang P2, #9398): `alpha { … }; beta { … };` on one line must key
        // beta under jaasLogin.beta, not jaasLogin.-.
        rest = rest.trim();
        while (rest.startsWith(";")) {
          rest = rest.substring(1).trim();
        }
        if (rest.isEmpty()) {
          return;
        }
        int brace = indexOutsideQuotes(rest, '{');
        if (brace < 0) {
          // Header split across lines (Codex P2, #9398 round 4): remember the application name
          // so a brace on a following line still keys entries under the right application.
          String[] parts = rest.trim().split("\\s+");
          if (parts.length > 0 && !parts[0].isEmpty()) {
            pendingAppName = parts[0];
          }
          return;
        }
        String[] head = rest.substring(0, brace).trim().split("\\s+");
        currentApp =
            head.length > 0 && !head[0].isEmpty() ? head[0] : pendingAppName;
        if (currentApp == null) {
          currentApp = "";
        }
        pendingAppName = null;
        rest = rest.substring(brace + 1).trim();
        if (rest.isEmpty()) {
          return;
        }
      }
      // Structural braces only (Codex P2, #9398 round 2): a quoted property expansion such as
      // path="${user.home}/keys" must not be mistaken for the application-block terminator.
      int close = indexOutsideQuotes(rest, '}');
      if (close >= 0) {
        acceptModuleText(rest.substring(0, close));
        currentApp = null;
        // Consume the ';' application terminator before recursing (Erlang P2, #9398), so an
        // adjacent block on the same line is keyed under its own application name.
        String tail = rest.substring(close + 1).trim();
        while (tail.startsWith(";")) {
          tail = tail.substring(1).trim();
        }
        if (!tail.isEmpty()) {
          acceptLine(tail);
        }
      } else {
        acceptModuleText(rest);
      }
    }

    /** First index of {@code target} outside single/double quotes (backslash escapes honored). */
    private static int indexOutsideQuotes(String text, char target) {
      char quote = 0;
      boolean escaped = false;
      for (int i = 0; i < text.length(); i++) {
        char c = text.charAt(i);
        if (escaped) {
          escaped = false;
          continue;
        }
        if (quote != 0) {
          if (c == '\\') {
            escaped = true;
          } else if (c == quote) {
            quote = 0;
          }
          continue;
        }
        if (c == '"' || c == '\'') {
          quote = c;
        } else if (c == target) {
          return i;
        }
      }
      return -1;
    }

    private void acceptModuleText(String text) {
      for (String token : tokenizeJaasText(text)) {
        if (";".equals(token)) {
          finishModule();
        } else if (token.endsWith(";") && token.length() > 1) {
          pendingTokens.add(token.substring(0, token.length() - 1));
          finishModule();
        } else {
          pendingTokens.add(token);
        }
      }
    }

    /**
     * Quote-aware JAAS tokenization (Codex P1, #9398): whitespace inside single/double quotes does
     * not split a token, so {@code password="alpha bravo"} stays one option token instead of
     * leaking {@code bravo"} as a separate bare option. Quote characters are retained here and
     * stripped by {@link #unquoteJaasValue(String)} when the option value is extracted.
     */
    private static List<String> tokenizeJaasText(String text) {
      JaasTextTokenizer tokenizer = new JaasTextTokenizer();
      for (int i = 0; i < text.length(); i++) {
        tokenizer.accept(text.charAt(i));
      }
      return tokenizer.finish();
    }

    /** Mutable quote-aware JAAS text tokenizer state (one token per whitespace run outside quotes). */
    private static final class JaasTextTokenizer {
      private final List<String> tokens = new ArrayList<>();
      private final StringBuilder current = new StringBuilder();
      private char quote;
      private boolean escaped;

      void accept(char c) {
        if (escaped) {
          current.append(c);
          escaped = false;
          return;
        }
        if (quote != 0) {
          acceptQuoted(c);
          return;
        }
        if (c == '"' || c == '\'') {
          current.append(c);
          quote = c;
          return;
        }
        if (c == ';') {
          // Unquoted semicolons delimit modules even without surrounding whitespace
          // (`required;b.Login` is two modules, Codex P2 #9398 round 5).
          flush();
          tokens.add(";");
          return;
        }
        if (Character.isWhitespace(c)) {
          flush();
        } else {
          current.append(c);
        }
      }

      private void acceptQuoted(char c) {
        current.append(c);
        if (c == '\\') {
          escaped = true;
        } else if (c == quote) {
          quote = 0;
        }
      }

      List<String> finish() {
        flush();
        return tokens;
      }

      private void flush() {
        if (current.length() > 0) {
          tokens.add(current.toString());
          current.setLength(0);
        }
      }
    }

    /** Strip one pair of matching surrounding quotes (resolving backslash escapes) from a value. */
    private static String unquoteJaasValue(String value) {
      if (value.length() < 2) {
        return value;
      }
      char first = value.charAt(0);
      if ((first != '"' && first != '\'') || value.charAt(value.length() - 1) != first) {
        return value;
      }
      String inner = value.substring(1, value.length() - 1);
      StringBuilder out = new StringBuilder();
      boolean escaped = false;
      for (int i = 0; i < inner.length(); i++) {
        char c = inner.charAt(i);
        if (escaped) {
          out.append(c);
          escaped = false;
        } else if (c == '\\') {
          escaped = true;
        } else {
          out.append(c);
        }
      }
      return out.toString();
    }

    void finish() {
      finishModule();
    }

    private void finishModule() {
      if (currentApp == null || pendingTokens.isEmpty()) {
        pendingTokens.clear();
        return;
      }
      List<String> tokens = List.copyOf(pendingTokens);
      pendingTokens.clear();
      int index = moduleCounts.getOrDefault(currentApp, 0);
      moduleCounts.put(currentApp, index + 1);
      String base = "jaasLogin." + keyToken(currentApp, "application") + ".module." + index;
      String label = "JAAS login module " + index + " for application " + currentApp;
      addJettyRuntimeValue(
          acc, base + ".class", label + " class", CATEGORY_AUTH, SOURCE_JETTY_LOGIN_CONF, tokens.get(0), false);
      if (tokens.size() > 1) {
        addJettyRuntimeValue(
            acc,
            base + ".controlFlag",
            label + " control flag",
            CATEGORY_AUTH,
            SOURCE_JETTY_LOGIN_CONF,
            tokens.get(1),
            false);
      }
      // A single-token module (`SoloModule;`, no control flag/options) is valid JAAS: guard the
      // slice so it can never throw and discard the whole discovery (Codex P2, #9398 round 4).
      List<String> options =
          tokens.size() > 2
              ? mergeSpacedJaasAssignments(tokens.subList(2, tokens.size()))
              : List.of();
      for (int i = 0; i < options.size(); i++) {
        addJaasOption(options.get(i), i, base, label);
      }
    }

    /**
     * Reassemble spaced JAAS assignments (Codex P1, #9398 round 2): {@code password = "alpha
     * bravo"} and {@code password= "alpha bravo"} tokenize as separate tokens, so merge {@code
     * name} {@code =} {@code value} and {@code name=} {@code value} back into one {@code
     * name=value} token before classification — a detached credential value must never become a
     * bare, non-secret option.
     */
    private static List<String> mergeSpacedJaasAssignments(List<String> optionTokens) {
      List<String> merged = new ArrayList<>();
      for (int i = 0; i < optionTokens.size(); i++) {
        String token = optionTokens.get(i);
        if (token.endsWith("=") && i + 1 < optionTokens.size()) {
          merged.add(token + optionTokens.get(i + 1));
          i++;
        } else if (
            i + 1 < optionTokens.size()
                && optionTokens.get(i + 1).startsWith("=")
                && optionTokens.get(i + 1).length() > 1) {
          // Whitespace before '=' only: `debug =true` tokenizes as `debug` + `=true` (Codex P2).
          merged.add(token + optionTokens.get(i + 1));
          i++;
        } else if (i + 2 < optionTokens.size() && "=".equals(optionTokens.get(i + 1))) {
          merged.add(token + "=" + optionTokens.get(i + 2));
          i += 2;
        } else {
          merged.add(token);
        }
      }
      return merged;
    }

    private void addJaasOption(String token, int index, String base, String label) {
      int eq = token.indexOf('=');
      if (eq > 0) {
        String optionName = token.substring(0, eq);
        addJettyRuntimeValue(
            acc,
            base + ".option." + identityToken(optionName, "option-" + index),
            label + " option " + optionName,
            CATEGORY_AUTH,
            SOURCE_JETTY_LOGIN_CONF,
            unquoteJaasValue(token.substring(eq + 1)),
            looksSecretKey(optionName));
        return;
      }
      // Unmatched fragments (a stray "=" or a bare quoted value with no option name) are never
      // cataloged as public metadata: detached values are exactly how credentials leak.
      if (token.startsWith("=") || token.startsWith("\"") || token.startsWith("'")) {
        return;
      }
      addJettyRuntimeValue(
          acc,
          base + ".option." + identityToken(token, "option-" + index),
          label + " option " + token,
          CATEGORY_AUTH,
          SOURCE_JETTY_LOGIN_CONF,
          token,
          looksSecretKey(token));
    }
  }

  /**
   * Parse {@code start.d/perc-logging.ini} (#9398, category {@code Logging}): active {@code
   * --module} directives become {@code percLogging.module.<name>} entries (commented directives,
   * such as the shipped {@code #--module=console-capture}, are not reported as enabled), other
   * {@code --directives} become {@code percLogging.directive.<name>}, {@code key=value} lines
   * become {@code percLogging.property.<key>}, and bare flags keep file order. When Jetty merges
   * defaults with a base override, the later (base) value wins per key.
   */
  private static void addPercLoggingIni(List<Path> paths, Accumulator acc) {
    Map<String, String> values = new LinkedHashMap<>();
    Map<String, String> displayNames = new LinkedHashMap<>();
    int flagIndex = 0;
    for (Path path : paths) {
      List<String> lines = readPercLoggingLines(path);
      for (String rawLine : lines) {
        String line = rawLine.trim();
        if (!line.isEmpty() && !line.startsWith("#")) {
          flagIndex = addPercLoggingLine(line, values, displayNames, flagIndex);
        }
      }
    }
    for (Map.Entry<String, String> entry : values.entrySet()) {
      addJettyRuntimeValue(
          acc,
          entry.getKey(),
          displayNames.getOrDefault(entry.getKey(), entry.getKey()),
          CATEGORY_LOGGING,
          SOURCE_PERC_LOGGING_INI,
          entry.getValue(),
          false);
    }
  }

  /** Read one perc-logging.ini source (empty when absent/unreadable; never throws). */
  private static List<String> readPercLoggingLines(Path path) {
    if (!isRegular(path)) {
      return List.of();
    }
    try {
      return Files.readAllLines(path, StandardCharsets.UTF_8);
    } catch (IOException | RuntimeException e) {
      log.debug(
          "Unable to read {} for read-only catalog discovery: {}",
          path.getFileName(),
          e.getMessage());
      return List.of();
    }
  }

  /** Classify one active perc-logging.ini line; returns the next bare-flag index. */
  private static int addPercLoggingLine(
      String line, Map<String, String> values, Map<String, String> displayNames, int flagIndex) {
    String module = percLoggingModuleDirective(line);
    if (module != null) {
      putPercLoggingEntry(
          values,
          displayNames,
          "percLogging.module." + identityToken(module, "module"),
          module,
          "Percussion logging Jetty module: " + module);
      return flagIndex;
    }
    if (line.startsWith("--")) {
      addPercLoggingDirective(line, values, displayNames);
      return flagIndex;
    }
    int eq = line.indexOf('=');
    if (eq > 0) {
      String name = line.substring(0, eq).trim();
      if (!name.isEmpty()) {
        putPercLoggingEntry(
            values,
            displayNames,
            "percLogging.property." + keyToken(name, "property"),
            line.substring(eq + 1).trim(),
            "Percussion logging setting: " + name);
      }
      return flagIndex;
    }
    int nextFlag = flagIndex + 1;
    putPercLoggingEntry(
        values,
        displayNames,
        "percLogging.flag." + nextFlag,
        line,
        "Percussion logging option " + nextFlag + " (" + flagToken(line) + ")");
    return nextFlag;
  }

  /** Module name from a {@code --module=<name>} or {@code --module <name>} line, else null. */
  private static String percLoggingModuleDirective(String line) {
    if (line.startsWith("--module=")) {
      return StringUtils.trimToNull(line.substring("--module=".length()));
    }
    if (line.startsWith("--module") && line.length() > 8 && Character.isWhitespace(line.charAt(8))) {
      String[] parts = line.split("\\s+");
      return parts.length > 1 ? parts[1] : null;
    }
    return null;
  }

  /** Record a non-module {@code --directive[=value]} perc-logging line. */
  private static void addPercLoggingDirective(
      String line, Map<String, String> values, Map<String, String> displayNames) {
    String rest = line.substring(2);
    int eq = rest.indexOf('=');
    String name = (eq > 0 ? rest.substring(0, eq) : rest).trim();
    if (name.isEmpty()) {
      return;
    }
    String value = eq > 0 ? rest.substring(eq + 1).trim() : "";
    putPercLoggingEntry(
        values,
        displayNames,
        "percLogging.directive." + identityToken(name, "directive"),
        value,
        "Percussion logging directive: " + name);
  }

  private static void putPercLoggingEntry(
      Map<String, String> values,
      Map<String, String> displayNames,
      String key,
      String value,
      String displayName) {
    values.put(key, value);
    displayNames.put(key, displayName);
  }

  /**
   * Parse the read-only sections of {@code config.xml} with the XXE-hardened parser: malformed or
   * entity-bearing files contribute no entries. The {@code PSXLogger},
   * {@code PSXServerCacheSettings}, {@code PSXSearchConfig} attribute/Property, and auth/sandbox/
   * ACL flag keys already cataloged writable (#9235) are not repeated here.
   */
  private static void parseSystemConfigXml(Path path, Accumulator acc) {
    Document doc = parseXmlQuietly(path, ConfigurationCatalog.SOURCE_CONFIG_XML);
    if (doc == null) {
      return;
    }
    addConfigXmlAclEntries(doc, acc);
    addConfigXmlJdbcDriverConfigs(doc, acc);
    addConfigXmlSecurityProviders(doc, acc);
    addConfigXmlSearchResultExits(doc, acc);
    addConfigXmlBrowserUiSettings(doc, acc);
  }

  private static void addConfigXmlAclEntries(Document doc, Accumulator acc) {
    NodeList entries = doc.getElementsByTagName("PSXAclEntry");
    Set<String> usedIdentities = new LinkedHashSet<>();
    for (int i = 0; i < entries.getLength(); i++) {
      if (entries.item(i) instanceof Element entry) {
        addConfigXmlAclEntry(entry, i, usedIdentities, acc);
      }
    }
  }

  private static void addConfigXmlAclEntry(
      Element entry, int index, Set<String> usedIdentities, Accumulator acc) {
    String rawType = StringUtils.trimToNull(entry.getAttribute("type"));
    String rawName = StringUtils.trimToNull(directChildText(entry, "name"));
    String type = keyToken(rawType, "type");
    String name = keyToken(rawName, "entry-" + index);
    String identity = uniqueIdentity(type + "." + name, index, usedIdentities);
    String label =
        "ACL entry " + (rawType != null ? rawType : type) + " " + (rawName != null ? rawName : name);
    String providerType = directChildText(entry, "securityProviderType");
    if (providerType != null) {
      addConfigXmlReadOnlyValue(
          acc,
          "psxAcl." + identity + ".securityProviderType",
          label + " security provider type",
          providerType,
          CATEGORY_SECURITY);
    }
    Element access = firstDirectChild(entry, "serverAccessLevel");
    if (access != null) {
      for (String attribute : sortedAttributeNames(access)) {
        addConfigXmlReadOnlyValue(
            acc,
            "psxAcl." + identity + ".serverAccessLevel." + keyToken(attribute, attribute),
            label + " " + attribute,
            access.getAttribute(attribute),
            CATEGORY_SECURITY);
      }
    }
  }

  private static void addConfigXmlJdbcDriverConfigs(Document doc, Accumulator acc) {
    NodeList drivers = doc.getElementsByTagName("PSXJdbcDriverConfig");
    Set<String> usedIdentities = new LinkedHashSet<>();
    for (int i = 0; i < drivers.getLength(); i++) {
      if (!(drivers.item(i) instanceof Element driver)) {
        continue;
      }
      String driverName = StringUtils.trimToNull(driver.getAttribute("driverName"));
      if (driverName == null) {
        continue;
      }
      String identity = uniqueIdentity(keyToken(driverName, "driver-" + i), i, usedIdentities);
      for (String attribute : sortedAttributeNames(driver)) {
        if ("driverName".equals(attribute) || "id".equals(attribute)) {
          continue;
        }
        addConfigXmlReadOnlyValue(
            acc,
            "jdbcDrivers." + identity + "." + keyToken(attribute, attribute),
            "JDBC driver " + driverName + " " + attribute,
            driver.getAttribute(attribute),
            CATEGORY_DATASOURCES);
      }
    }
  }

  private static void addConfigXmlSecurityProviders(Document doc, Accumulator acc) {
    NodeList providers = doc.getElementsByTagName("PSXSecurityProviderInstance");
    for (int i = 0; i < providers.getLength(); i++) {
      if (providers.item(i) instanceof Element provider) {
        addConfigXmlSecurityProvider(provider, i, acc);
      }
    }
  }

  private static void addConfigXmlSecurityProvider(
      Element provider, int index, Accumulator acc) {
    String id = StringUtils.trimToNull(provider.getAttribute("id"));
    String keyBase =
        "securityProvider." + (id != null ? keyToken(id, "provider-" + index) : "provider-" + index);
    String label = "Security provider " + keyBase;
    String type = StringUtils.trimToNull(provider.getAttribute("type"));
    if (type != null) {
      addConfigXmlReadOnlyValue(acc, keyBase + ".type", label + " type", type, CATEGORY_SECURITY);
    }
    addConfigXmlProviderChildren(provider, keyBase, label, acc);
  }

  /**
   * Walk the provider's child elements, flattening the {@code <Properties>} wrapper (so leaves
   * keep keys like {@code securityProvider.0.tableName}) while recursing into nested structures
   * ({@code DirectoryProvider}/{@code RoleProvider} → {@code PSXProvider} → {@code PSXReference})
   * so attribute-only references are surfaced instead of producing blank text rows.
   */
  private static void addConfigXmlProviderChildren(
      Element parent, String keyBase, String label, Accumulator acc) {
    for (Node node = parent.getFirstChild(); node != null; node = node.getNextSibling()) {
      if (!(node instanceof Element child)) {
        continue;
      }
      if ("Properties".equals(child.getTagName())) {
        addConfigXmlProviderChildren(child, keyBase, label, acc);
      } else {
        addConfigXmlProviderElement(child, keyBase, label, acc);
      }
    }
  }

  private static void addConfigXmlProviderElement(
      Element element, String keyBase, String label, Accumulator acc) {
    String tag = element.getTagName();
    String elementKey = keyBase + "." + keyToken(tag, tag);
    String elementLabel = label + " " + tag;
    List<String> attributes = sortedAttributeNames(element);
    for (String attribute : attributes) {
      if ("id".equals(attribute)) {
        continue;
      }
      addConfigXmlReadOnlyValue(
          acc,
          elementKey + "." + keyToken(attribute, attribute),
          elementLabel + " " + attribute,
          element.getAttribute(attribute),
          CATEGORY_SECURITY);
    }
    boolean hasElementChild = false;
    for (Node node = element.getFirstChild(); node != null; node = node.getNextSibling()) {
      if (!(node instanceof Element child)) {
        continue;
      }
      hasElementChild = true;
      if ("Properties".equals(child.getTagName())) {
        addConfigXmlProviderChildren(child, elementKey, elementLabel, acc);
      } else {
        addConfigXmlProviderElement(child, elementKey, elementLabel, acc);
      }
    }
    if (!hasElementChild) {
      String text = element.getTextContent().trim();
      if (!text.isEmpty() || attributes.isEmpty()) {
        addConfigXmlReadOnlyValue(acc, elementKey, elementLabel, text, CATEGORY_SECURITY);
      }
    }
  }

  private static void addConfigXmlSearchResultExits(Document doc, Accumulator acc) {
    NodeList searchConfigs = doc.getElementsByTagName("PSXSearchConfig");
    for (int i = 0; i < searchConfigs.getLength(); i++) {
      if (searchConfigs.item(i) instanceof Element searchConfig) {
        addConfigXmlResultExits(searchConfig, acc);
      }
    }
  }

  private static void addConfigXmlResultExits(Element searchConfig, Accumulator acc) {
    for (Node node = searchConfig.getFirstChild(); node != null; node = node.getNextSibling()) {
      if (node instanceof Element child && "ResultProcessingExits".equals(child.getTagName())) {
        addConfigXmlExitSets(child, acc);
      }
    }
  }

  private static void addConfigXmlExitSets(Element exits, Accumulator acc) {
    Set<String> usedIdentities = new LinkedHashSet<>();
    int setIndex = 0;
    for (Node node = exits.getFirstChild(); node != null; node = node.getNextSibling()) {
      if (!(node instanceof Element set) || !"PSXExtensionCallSet".equals(set.getTagName())) {
        continue;
      }
      String setId = StringUtils.trimToNull(set.getAttribute("id"));
      String token =
          uniqueIdentity(keyToken(setId, "set-" + setIndex), setIndex, usedIdentities);
      addConfigXmlExitCalls(set, token, acc);
      setIndex++;
    }
  }

  private static void addConfigXmlExitCalls(Element set, String setToken, Accumulator acc) {
    int position = 0;
    for (Node node = set.getFirstChild(); node != null; node = node.getNextSibling()) {
      if (!(node instanceof Element call) || !"PSXExtensionCall".equals(call.getTagName())) {
        continue;
      }
      position++;
      String name = directChildText(call, "name");
      if (name == null || name.isEmpty()) {
        continue;
      }
      addConfigXmlReadOnlyValue(
          acc,
          "psxSearchConfig.resultProcessingExits." + setToken + "." + position + ".name",
          "Search result processing exit " + position + " (set " + setToken + ")",
          name,
          CATEGORY_SEARCH);
    }
  }

  /**
   * Surface the {@code <BrowserUISettings>} attributes (#9314: {@code ContentActions/@uiType},
   * {@code SearchSettings/@useCurrentCommunity}) as read-only Admin {@code Server} entries.
   * Child elements without attributes contribute no rows; credential-looking attribute names or
   * values mask through {@link #addConfigXmlReadOnlyValue} like every other config.xml section.
   */
  private static void addConfigXmlBrowserUiSettings(Document doc, Accumulator acc) {
    NodeList settings = doc.getElementsByTagName("BrowserUISettings");
    for (int i = 0; i < settings.getLength(); i++) {
      if (!(settings.item(i) instanceof Element browserUi)) {
        continue;
      }
      for (Node node = browserUi.getFirstChild(); node != null; node = node.getNextSibling()) {
        if (!(node instanceof Element child)) {
          continue;
        }
        String tag = child.getTagName();
        for (String attribute : sortedAttributeNames(child)) {
          addConfigXmlReadOnlyValue(
              acc,
              "browserUiSettings." + keyToken(tag, tag) + "." + keyToken(attribute, attribute),
              "Browser UI setting " + tag + " " + attribute,
              child.getAttribute(attribute),
              "Server");
        }
      }
    }
  }

  private static void addConfigXmlReadOnlyValue(
      Accumulator acc, String key, String displayName, String rawValue, String category) {
    if (rawValue == null) {
      return;
    }
    String value = rawValue.trim();
    boolean secret = looksSecretKey(key) || valueLooksCredentialBearing(value);
    acc.add(
        readOnlyDef(
            key,
            displayName,
            "Read-only value discovered from "
                + ConfigurationCatalog.SOURCE_CONFIG_XML
                + " (edit config.xml and restart to change).",
            category,
            ConfigurationCatalog.SOURCE_CONFIG_XML,
            dataTypeFor(value),
            secret,
            true,
            ConfigurationCatalog.VISIBILITY_ADMIN),
        value);
  }

  /** Safe catalog key segment: non {@code [A-Za-z0-9_.-]} characters become '-' (fallback when blank). */
  private static String keyToken(String raw, String fallback) {
    String trimmed = StringUtils.trimToNull(raw);
    if (trimmed == null) {
      return fallback;
    }
    String token = trimmed.replaceAll("[^A-Za-z0-9_.-]", "-");
    return token.isEmpty() ? fallback : token;
  }

  /**
   * Return {@code candidate} if unused, otherwise the first unused {@code candidate-<suffix>}
   * starting at {@code index}. The suffix keeps incrementing until {@code used.add} succeeds, so a
   * fallback that collides with a literal identity (or with an earlier fallback) can never be
   * returned twice — the accumulator would otherwise silently drop the later entry. The first
   * fallback attempt is unchanged, preserving identities for non-colliding cases.
   */
  private static String uniqueIdentity(String candidate, int index, Set<String> used) {
    if (used.add(candidate)) {
      return candidate;
    }
    int suffix = index;
    String identity;
    do {
      identity = candidate + "-" + suffix;
      suffix++;
    } while (!used.add(identity));
    return identity;
  }

  private static Element firstDirectChild(Element parent, String tagName) {
    for (Node node = parent.getFirstChild(); node != null; node = node.getNextSibling()) {
      if (node instanceof Element child && tagName.equals(child.getTagName())) {
        return child;
      }
    }
    return null;
  }

  private static String directChildText(Element parent, String tagName) {
    Element child = firstDirectChild(parent, tagName);
    return child == null ? null : child.getTextContent().trim();
  }

  private static List<String> sortedAttributeNames(Element element) {
    List<String> names = new ArrayList<>();
    var attributes = element.getAttributes();
    for (int i = 0; i < attributes.getLength(); i++) {
      names.add(attributes.item(i).getNodeName());
    }
    Collections.sort(names);
    return names;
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
  // DTS security, Catalina, logging, and Tomcat 11 domains (#9271)
  // ---------------------------------------------------------------------------------------------

  /** Human display names for known DTS {@code perc-catalina.properties} keys. */
  private static final Map<String, String> DTS_CATALINA_DISPLAY_NAMES =
      Map.ofEntries(
          Map.entry("http.port", "DTS Tomcat HTTP port"),
          Map.entry("http.address", "DTS Tomcat HTTP bind address"),
          Map.entry("http.maxThreads", "DTS Tomcat HTTP max threads"),
          Map.entry("http.minSpareThreads", "DTS Tomcat HTTP min spare threads"),
          Map.entry("http.connectionTimeout", "DTS Tomcat HTTP connection timeout"),
          Map.entry("http.keepAliveTimeout", "DTS Tomcat HTTP keep-alive timeout"),
          Map.entry("http.maxPostSize", "DTS Tomcat HTTP max POST size"),
          Map.entry("https.port", "DTS Tomcat HTTPS port"),
          Map.entry("https.address", "DTS Tomcat HTTPS bind address"),
          Map.entry("https.keystoreFile", "DTS Tomcat keystore path"),
          Map.entry("https.keystorePass", "DTS Tomcat keystore password"),
          Map.entry("https.keystoreType", "DTS Tomcat keystore type"),
          Map.entry("https.keyAlias", "DTS Tomcat key alias"),
          Map.entry("https.clientAuth", "DTS Tomcat HTTPS client authentication"),
          Map.entry("https.protocols", "DTS Tomcat HTTPS protocols"),
          Map.entry("https.sslEnabledProtocols", "DTS Tomcat HTTPS enabled protocols"),
          Map.entry("https.ciphers", "DTS Tomcat HTTPS ciphers"),
          Map.entry("shutdown.port", "DTS Tomcat shutdown port"));

  /** Human display names for known DTS {@code perc-security.properties} keys. */
  private static final Map<String, String> DTS_SECURITY_DISPLAY_NAMES =
      Map.ofEntries(
          Map.entry("encryption.type", "DTS encryption type"),
          Map.entry("contentSecurityPolicy", "DTS Content Security Policy"),
          Map.entry("cspReportOnly", "DTS CSP report-only mode"),
          Map.entry("xframeOptionsPolicy", "DTS X-Frame-Options policy"),
          Map.entry("xssProtection", "DTS XSS protection header"),
          Map.entry("accessControlAllowedOrigins", "DTS CORS allowed origins"),
          Map.entry("hstsIncludeSubDomains", "DTS HSTS include subdomains"),
          Map.entry("hstsMaxAgeSeconds", "DTS HSTS max age (seconds)"),
          Map.entry("disableCSRFProtection", "Disable DTS CSRF protection"),
          Map.entry("referrerPolicy", "DTS referrer policy"),
          Map.entry("csrfCookieHttpOnly", "DTS CSRF cookie HttpOnly"),
          Map.entry("cacheControlMaxAgeValue", "DTS cache-control max age value"),
          Map.entry("cacheControlMaxAgeUnit", "DTS cache-control max age unit"));

  /**
   * Resolved DTS configuration files (any component may be {@code null}/absent). The service
   * log4j2 list follows the fixed service order of {@link #DTS_SERVICE_LOG4J2_FILES}.
   */
  record DtsConfigFiles(
      Path percCatalinaProperties,
      Path percSecurityProperties,
      List<Path> serviceLog4j2Files,
      Path catalinaProperties,
      Path contextXml,
      Path serverXml,
      Path log4j2TomcatXml) {

    DtsConfigFiles {
      serviceLog4j2Files =
          serviceLog4j2Files == null ? List.of() : List.copyOf(serviceLog4j2Files);
    }

    static DtsConfigFiles of(
        Path percCatalinaProperties,
        Path percSecurityProperties,
        List<Path> serviceLog4j2Files,
        Path catalinaProperties,
        Path contextXml,
        Path serverXml,
        Path log4j2TomcatXml) {
      return new DtsConfigFiles(
          percCatalinaProperties,
          percSecurityProperties,
          serviceLog4j2Files,
          catalinaProperties,
          contextXml,
          serverXml,
          log4j2TomcatXml);
    }

    static DtsConfigFiles none() {
      return of(null, null, List.of(), null, null, null, null);
    }

    /** Resolve the DTS files under one deployed {@code Deployment/Server} directory. */
    static DtsConfigFiles under(Path dtsServerRoot) {
      Path conf = dtsServerRoot.resolve("conf");
      Path confPerc = conf.resolve("perc");
      List<Path> serviceLog4j2 = new ArrayList<>();
      for (String fileName : DTS_SERVICE_LOG4J2_FILES) {
        serviceLog4j2.add(confPerc.resolve(fileName));
      }
      return of(
          confPerc.resolve(SOURCE_PERC_CATALINA_PROPERTIES),
          confPerc.resolve(SOURCE_PERC_SECURITY_PROPERTIES),
          serviceLog4j2,
          conf.resolve(SOURCE_TOMCAT_CATALINA_PROPERTIES),
          conf.resolve(SOURCE_TOMCAT_CONTEXT_XML),
          conf.resolve(SOURCE_TOMCAT_SERVER_XML),
          dtsServerRoot.resolve("log4j2").resolve("conf").resolve(SOURCE_LOG4J2_TOMCAT));
    }
  }

  /**
   * Parse the given DTS files (any may be {@code null}/absent). Absent or unreadable files
   * contribute no entries; malformed or entity-bearing XML contributes none for that file.
   */
  static Discovery discoverDts(DtsConfigFiles files) {
    Accumulator acc = new Accumulator();
    discoverDts(files, acc);
    return acc.toDiscovery();
  }

  private static void discoverDts(DtsConfigFiles files, Accumulator acc) {
    if (files == null) {
      return;
    }
    if (isRegular(files.percCatalinaProperties())) {
      addDtsCatalinaProperties(files.percCatalinaProperties(), acc);
    }
    if (isRegular(files.percSecurityProperties())) {
      addDtsSecurityProperties(files.percSecurityProperties(), acc);
    }
    for (Path serviceLog4j2 : files.serviceLog4j2Files()) {
      if (!isRegular(serviceLog4j2)) {
        continue;
      }
      String fileName = serviceLog4j2.getFileName().toString();
      String service = dtsLog4j2Service(fileName);
      parseLog4j2(
          serviceLog4j2,
          fileName,
          "dts.log4j2." + keyToken(service, "service") + ".",
          acc,
          ConfigurationCatalog.VISIBILITY_ADMIN);
    }
    if (isRegular(files.catalinaProperties())) {
      addDtsTomcatCatalinaProperties(files.catalinaProperties(), acc);
    }
    if (isRegular(files.contextXml())) {
      parseTomcatXml(files.contextXml(), SOURCE_TOMCAT_CONTEXT_XML, acc);
    }
    if (isRegular(files.serverXml())) {
      parseTomcatXml(files.serverXml(), SOURCE_TOMCAT_SERVER_XML, acc);
    }
    if (isRegular(files.log4j2TomcatXml())) {
      parseLog4j2(
          files.log4j2TomcatXml(),
          SOURCE_LOG4J2_TOMCAT,
          "dts.log4j2.tomcat.",
          acc,
          ConfigurationCatalog.VISIBILITY_ADMIN);
    }
  }

  private static String dtsLog4j2Service(String fileName) {
    String suffix = "-log4j2.xml";
    return fileName.endsWith(suffix)
        ? fileName.substring(0, fileName.length() - suffix.length())
        : fileName;
  }

  private static void addDtsCatalinaProperties(Path path, Accumulator acc) {
    for (Map.Entry<String, String> entry : parseOrderedProperties(path).entrySet()) {
      String rawKey = entry.getKey();
      String category =
          rawKey.startsWith("http.") || rawKey.startsWith("https.")
              ? CATEGORY_HTTP_TLS
              : rawKey.startsWith("shutdown.") ? CATEGORY_SHUTDOWN : CATEGORY_TOMCAT;
      addDtsSetting(
          acc,
          "dts.catalina." + rawKey,
          DTS_CATALINA_DISPLAY_NAMES.getOrDefault(
              rawKey, "DTS Tomcat catalina setting: " + rawKey),
          "DTS Tomcat catalina setting '"
              + rawKey
              + "' from "
              + SOURCE_PERC_CATALINA_PROPERTIES
              + " (read-only; edit "
              + SOURCE_PERC_CATALINA_PROPERTIES
              + " and restart the Delivery Tier to change).",
          category,
          SOURCE_PERC_CATALINA_PROPERTIES,
          entry.getValue(),
          false);
    }
  }

  private static void addDtsSecurityProperties(Path path, Accumulator acc) {
    for (Map.Entry<String, String> entry : parseOrderedProperties(path).entrySet()) {
      String rawKey = entry.getKey();
      addDtsSetting(
          acc,
          "dts.security." + rawKey,
          DTS_SECURITY_DISPLAY_NAMES.getOrDefault(rawKey, "DTS security setting: " + rawKey),
          "DTS security setting '"
              + rawKey
              + "' from "
              + SOURCE_PERC_SECURITY_PROPERTIES
              + " (read-only; edit "
              + SOURCE_PERC_SECURITY_PROPERTIES
              + " and restart the Delivery Tier to change).",
          CATEGORY_SECURITY,
          SOURCE_PERC_SECURITY_PROPERTIES,
          entry.getValue(),
          false);
    }
  }

  private static void addDtsTomcatCatalinaProperties(Path path, Accumulator acc) {
    for (Map.Entry<String, String> entry : parseOrderedProperties(path).entrySet()) {
      String rawKey = entry.getKey();
      addDtsSetting(
          acc,
          "dts.tomcat.catalina." + rawKey,
          "Tomcat catalina setting: " + rawKey,
          "Tomcat 11 catalina setting '"
              + rawKey
              + "' from "
              + SOURCE_TOMCAT_CATALINA_PROPERTIES
              + " (read-only; edit "
              + SOURCE_TOMCAT_CATALINA_PROPERTIES
              + " and restart the Delivery Tier to change).",
          CATEGORY_TOMCAT,
          SOURCE_TOMCAT_CATALINA_PROPERTIES,
          entry.getValue(),
          false);
    }
  }

  private static void addDtsSetting(
      Accumulator acc,
      String key,
      String displayName,
      String description,
      String category,
      String sourceFile,
      String rawValue,
      boolean forceSecret) {
    String value = rawValue == null ? "" : rawValue;
    boolean secret =
        forceSecret || looksSecretKey(key) || valueLooksCredentialBearing(value);
    acc.add(
        readOnlyDef(
            key,
            displayName,
            description,
            category,
            sourceFile,
            dataTypeFor(value),
            secret,
            true,
            ConfigurationCatalog.VISIBILITY_ADMIN),
        value);
  }

  private static void parseTomcatXml(Path path, String sourceFile, Accumulator acc) {
    Document doc = parseXmlQuietly(path, sourceFile);
    if (doc == null) {
      return;
    }
    Element root = doc.getDocumentElement();
    if (root == null) {
      return;
    }
    addTomcatXmlElement(root, "dts.tomcat." + tomcatTagToken(root.getTagName()), sourceFile, acc);
  }

  /**
   * Flatten one Tomcat XML element tree into read-only catalog entries: every attribute becomes
   * {@code <path>.<attribute>} and leaf element text becomes {@code <path>}. Sibling elements of
   * the same tag are indexed from 0 only when more than one shares the parent (so single-element
   * containers stay stable and readable). Credential-named attributes and the Tomcat {@code
   * shutdown} command are masked.
   */
  private static void addTomcatXmlElement(
      Element element, String path, String sourceFile, Accumulator acc) {
    String declaredName = StringUtils.trimToNull(element.getAttribute("name"));
    for (String attribute : sortedAttributeNames(element)) {
      String value = StringUtils.trimToNull(element.getAttribute(attribute));
      if (value == null) {
        continue;
      }
      String key = path + "." + keyToken(attribute, attribute);
      addTomcatXmlValue(
          acc, key, tomcatDisplayName(key), sourceFile, attribute, declaredName, value);
    }
    List<Element> children = directElementChildren(element);
    if (children.isEmpty()) {
      String text = StringUtils.trimToNull(element.getTextContent());
      if (text != null) {
        addTomcatXmlValue(
            acc, path, tomcatDisplayName(path), sourceFile, null, declaredName, text);
      }
      return;
    }
    Map<String, Integer> totals = new LinkedHashMap<>();
    for (Element child : children) {
      totals.merge(child.getTagName(), 1, Integer::sum);
    }
    Map<String, Integer> seen = new LinkedHashMap<>();
    for (Element child : children) {
      String tag = child.getTagName();
      int index = seen.merge(tag, 1, Integer::sum) - 1;
      String childPath = path + "." + tomcatTagToken(tag);
      if (totals.get(tag) > 1) {
        childPath += "." + index;
      }
      addTomcatXmlElement(child, childPath, sourceFile, acc);
    }
  }

  private static List<Element> directElementChildren(Element parent) {
    List<Element> children = new ArrayList<>();
    for (Node node = parent.getFirstChild(); node != null; node = node.getNextSibling()) {
      if (node instanceof Element child) {
        children.add(child);
      }
    }
    return children;
  }

  private static String tomcatTagToken(String tag) {
    if ("SSLHostConfig".equals(tag)) {
      return "sslHostConfig";
    }
    return lowerFirst(tag);
  }

  private static String tomcatDisplayName(String key) {
    String prefix = "dts.tomcat.";
    String suffix = key.startsWith(prefix) ? key.substring(prefix.length()) : key;
    return "Tomcat " + suffix.replace('.', ' ');
  }

  private static void addTomcatXmlValue(
      Accumulator acc,
      String key,
      String displayName,
      String sourceFile,
      String rawName,
      String declaredName,
      String rawValue) {
    String value = rawValue == null ? "" : rawValue.trim();
    boolean secret =
        isDtsSecretName(rawName)
            || valueLooksCredentialBearing(value)
            || dtsTomcatKeyLooksSecret(key, rawName)
            || dtsTomcatDeclaredNameLooksSecret(declaredName, rawName);
    acc.add(
        readOnlyDef(
            key,
            displayName,
            "Read-only Tomcat value discovered from "
                + sourceFile
                + " (edit "
                + sourceFile
                + " and restart the Delivery Tier to change).",
            CATEGORY_TOMCAT,
            sourceFile,
            dataTypeFor(value),
            secret,
            true,
            ConfigurationCatalog.VISIBILITY_ADMIN),
        value);
  }

  private static boolean isDtsSecretName(String rawName) {
    return rawName != null && "shutdown".equalsIgnoreCase(rawName.trim());
  }

  /**
   * Classify a Tomcat XML attribute/element name for masking. Only the leaf attribute name is
   * checked (not the full flattened path), so an ancestor element such as {@code
   * CredentialHandler} does not cause benign children ({@code className}, {@code algorithm}) to
   * be masked; Tomcat's Resource {@code auth="Container"} authentication mechanism is likewise
   * not a credential.
   */
  private static boolean dtsTomcatKeyLooksSecret(String key, String rawName) {
    if (rawName == null) {
      return looksSecretKey(key);
    }
    if ("auth".equalsIgnoreCase(rawName)) {
      return false;
    }
    return looksSecretKey(rawName) || SECRET_KEY_NAME.matcher(rawName).find();
  }

  /**
   * Mask the {@code value}/{@code defaultValue} of a name/value Tomcat element (for example
   * {@code <Environment name="db/password" value="…"/>} or {@code <SystemProperty
   * name="api.token" value="…"/>}) when the declared {@code name} is credential-bearing, since
   * the generic attribute name {@code value} alone carries no secret hint.
   */
  private static boolean dtsTomcatDeclaredNameLooksSecret(
      String declaredName, String rawName) {
    if (declaredName == null || rawName == null) {
      return false;
    }
    if (!"value".equalsIgnoreCase(rawName) && !"defaultValue".equalsIgnoreCase(rawName)) {
      return false;
    }
    if (declaredNameLooksSecret(declaredName)) {
      return true;
    }
    int slash = declaredName.lastIndexOf('/');
    return slash >= 0 && declaredNameLooksSecret(declaredName.substring(slash + 1));
  }

  private static boolean declaredNameLooksSecret(String name) {
    String trimmed = name.trim();
    return !trimmed.isEmpty()
        && (looksSecretKey(trimmed) || SECRET_KEY_NAME.matcher(trimmed).find());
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
          "(?i)(password|passwd|passphrase|pwd|user|username|token|secret|credential"
              + "|access[-_]?key|api[-_]?key|private[-_]?key|signing[-_]?key|authorization)");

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
          "xamzsignature",
          // Short login/user credential names (#9270 r3): exact/compound only, never substring,
          // so loginPw/loginId/userId/userName mask while adduser/login/authType/author do not.
          "pw",
          "loginid",
          "loginpw",
          "loginuser",
          "loginname",
          "userid",
          "username",
          "user",
          "auth",
          "authorization",
          // Keystore/truststore short "pass" spellings (#9271): Tomcat catalina properties use
          // `https.keystorePass`, which SECRET_KEY_NAME's `password` pattern does not cover.
          "keystorepass",
          "truststorepass",
          "keypass",
          "storepass");

  /**
   * Whole-token (non-alphanumeric-separated) credential tokens for {@link
   * #isExactCredentialTokenName(String)}. {@code auth} is deliberately absent: a bare {@code auth}
   * name masks via the exact-compact set, but an {@code auth} segment ({@code auth-type}) may
   * name a visible type, whereas {@code user}/{@code pw} segments always name the credential
   * holder/secret itself.
   */
  private static final Set<String> EXACT_CREDENTIAL_TOKENS =
      Set.of(
          "key",
          "sig",
          "signature",
          "authorization",
          "pw",
          "loginid",
          "loginpw",
          "userid",
          "username",
          "user");

  /**
   * Compact long credential compounds: a name containing one of these embeds the credential
   * field ({@code dbLoginPw}, {@code myUserIdValue}, {@code loginIdValue}). {@code adduser},
   * {@code login}, {@code authType}, and {@code author} contain none of them.
   */
  private static final List<String> COMPACT_CREDENTIAL_SUBSTRINGS =
      List.of("loginid", "loginpw", "loginuser", "loginname", "userid", "username");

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
    return isExactCredentialTokenName(decodedName);
  }

  /**
   * Exact-token half of {@link #isCredentialParamName(String)}: {@code key}/{@code sig}/
   * {@code signature} (and the #9270-r3 {@code pw}/{@code loginId}/{@code loginPw}/{@code user}/
   * {@code userId}/{@code username}/{@code authorization} tokens) as a whole token, a whole
   * compact credential name ({@code apiKey}, {@code XAmzSignature}, {@code loginPw}, {@code
   * auth}, …), a compact name embedding a long login/user compound ({@code dbLoginPw}), or a
   * compact name anchored by {@code pw} at either end ({@code pw}, {@code pwValue}, {@code
   * userPw} — no ordinary visible name starts or ends with the letters {@code pw}). Shared with
   * {@link #looksSecretKey(String)} for property-key leaf names in every read-only domain, where
   * the strong-substring half is deliberately not applied: a property leaf such as {@code
   * adduser} (a visible audit action name), {@code login} (a visible audit action segment), or
   * {@code authType}/{@code author} merely resembles a credential name, and {@link
   * #SECRET_KEY_NAME} already covers the strong password/token/secret words for key names.
   */
  private static boolean isExactCredentialTokenName(String decodedName) {
    String lower = decodedName.toLowerCase(Locale.ROOT);
    StringBuilder compact = new StringBuilder(lower.length());
    for (int i = 0; i < lower.length(); i++) {
      char c = lower.charAt(i);
      if (Character.isLetterOrDigit(c)) {
        compact.append(c);
      }
    }
    String strippedCompact = stripLeadingDigits(compact.toString());
    if (EXACT_CREDENTIAL_COMPACT_NAMES.contains(strippedCompact)) {
      return true;
    }
    for (String credentialSubstring : COMPACT_CREDENTIAL_SUBSTRINGS) {
      if (strippedCompact.contains(credentialSubstring)) {
        return true;
      }
    }
    if (strippedCompact.startsWith("pw") || strippedCompact.endsWith("pw")) {
      return true;
    }
    for (String token : lower.split("[^a-z0-9]+")) {
      if (EXACT_CREDENTIAL_TOKENS.contains(stripLeadingDigits(token))) {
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
    String storedValue = sanitizeUrl ? sanitizeUrlPattern(trimmed) : trimmed;
    acc.add(
        readOnlyDef(
            key,
            displayName,
            description,
            category,
            sourceFile,
            dataType,
            // Sanitized URL fields stay visible in redacted form by design (the sanitizer is
            // the masking layer); raw explicit fields gain the credential-bearing value check.
            secret || (!sanitizeUrl && valueLooksCredentialBearing(storedValue)),
            true,
            ConfigurationCatalog.VISIBILITY_ADMIN),
        storedValue);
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
  // DTS realm/Tomcat users and remaining system/config routing/operational files (#9399)
  // ---------------------------------------------------------------------------------------------

  /** Resolved DTS realm and Tomcat user files (any component may be {@code null}/absent). */
  record DtsRealmConfigFiles(Path dtsRealmProperties, Path dtsRealmXml, Path tomcatUsersXml) {

    static DtsRealmConfigFiles of(Path dtsRealmProperties, Path dtsRealmXml, Path tomcatUsersXml) {
      return new DtsRealmConfigFiles(dtsRealmProperties, dtsRealmXml, tomcatUsersXml);
    }

    static DtsRealmConfigFiles none() {
      return of(null, null, null);
    }

    /** Resolve the DTS realm/users files under one deployed {@code Deployment/Server} dir. */
    static DtsRealmConfigFiles under(Path dtsServerRoot) {
      Path etc = dtsServerRoot.resolve("etc");
      return of(
          etc.resolve(SOURCE_DTS_REALM_PROPERTIES),
          etc.resolve(SOURCE_DTS_REALM_XML),
          dtsServerRoot.resolve("conf").resolve(SOURCE_TOMCAT_USERS_XML));
    }
  }

  /**
   * Resolved remaining {@code system/config} routing/operational files (#9399; any component may
   * be {@code null}/absent). The per-handler config list follows
   * {@link #REQUEST_HANDLER_CONFIG_FILES} order.
   */
  record SystemConfigRoutingFiles(
      Path addThumbnailUrlProperties,
      Path requestHandlersXml,
      List<Path> requestHandlerConfigs,
      Path mimemapProperties,
      Path sysPackageConfigurationXml,
      Path sysDependencyMapXml,
      Path sysLibraryLoaderXml,
      Path csmapsXml,
      Path rwProcessesXml,
      Path sysProcessesXml) {

    SystemConfigRoutingFiles {
      requestHandlerConfigs =
          requestHandlerConfigs == null ? List.of() : List.copyOf(requestHandlerConfigs);
    }

    static SystemConfigRoutingFiles of(
        Path addThumbnailUrlProperties,
        Path requestHandlersXml,
        List<Path> requestHandlerConfigs,
        Path mimemapProperties,
        Path sysPackageConfigurationXml,
        Path sysDependencyMapXml,
        Path sysLibraryLoaderXml,
        Path csmapsXml,
        Path rwProcessesXml,
        Path sysProcessesXml) {
      return new SystemConfigRoutingFiles(
          addThumbnailUrlProperties,
          requestHandlersXml,
          requestHandlerConfigs,
          mimemapProperties,
          sysPackageConfigurationXml,
          sysDependencyMapXml,
          sysLibraryLoaderXml,
          csmapsXml,
          rwProcessesXml,
          sysProcessesXml);
    }

    static SystemConfigRoutingFiles none() {
      return of(null, null, List.of(), null, null, null, null, null, null, null);
    }

    /**
     * Resolve the routing/operational files under one source-layout {@code system/config}
     * directory (portable Path joins); production discovery uses dedicated deployed layouts.
     */
    static SystemConfigRoutingFiles under(Path configDir) {
      List<Path> handlerConfigs = new ArrayList<>();
      for (String fileName : REQUEST_HANDLER_CONFIG_FILES) {
        handlerConfigs.add(configDir.resolve("requestHandlers").resolve(fileName));
      }
      return of(
          configDir.resolve(SOURCE_ADD_THUMBNAIL_URL_PROPERTIES),
          configDir.resolve(SOURCE_REQUEST_HANDLERS_XML),
          handlerConfigs,
          configDir.resolve(SOURCE_MIMEMAP_PROPERTIES),
          configDir.resolve("Deployer").resolve(SOURCE_SYS_PACKAGE_CONFIGURATION_XML),
          configDir.resolve("Deployment").resolve(SOURCE_SYS_DEPENDENCY_MAP_XML),
          configDir.resolve(SOURCE_SYS_LIBRARY_LOADER_XML),
          configDir.resolve(SOURCE_CSMAPS_XML),
          configDir.resolve(SOURCE_RW_PROCESSES_XML),
          configDir.resolve(SOURCE_SYS_PROCESSES_XML));
    }
  }

  /**
   * Production DTS realm/Tomcat-users resolution: production {@code Deployment/Server} wins over
   * {@code Staging/Deployment/Server}; missing DTS directories simply yield no entries.
   */
  static DtsRealmConfigFiles dtsRealmConfigFiles() {
    List<Path> roots = dtsServerRootCandidates();
    return new DtsRealmConfigFiles(
        firstExistingUnder(roots, "etc", SOURCE_DTS_REALM_PROPERTIES),
        firstExistingUnder(roots, "etc", SOURCE_DTS_REALM_XML),
        firstExistingUnder(roots, "conf", SOURCE_TOMCAT_USERS_XML));
  }

  /**
   * Production routing/operational file resolution: deployed {@code rxconfig/Server} and
   * {@code rxconfig/Server/requestHandlers} layouts, the deployer {@code sys_Packager} /
   * {@code sys_MultiServerManager} config directories, and the source-tree {@code system/config}
   * fallback. Missing files resolve to {@code null} and contribute no entries.
   */
  static SystemConfigRoutingFiles systemConfigRoutingFiles() {
    List<Path> handlerConfigs = new ArrayList<>();
    for (String fileName : REQUEST_HANDLER_CONFIG_FILES) {
      Path found =
          firstExistingFile(systemConfigSubdirCandidates(List.of("requestHandlers"), fileName));
      if (found != null) {
        handlerConfigs.add(found);
      }
    }
    return new SystemConfigRoutingFiles(
        firstExistingFile(systemConfigCandidates(SOURCE_ADD_THUMBNAIL_URL_PROPERTIES)),
        firstExistingFile(systemConfigCandidates(SOURCE_REQUEST_HANDLERS_XML)),
        handlerConfigs,
        firstExistingFile(systemConfigCandidates(SOURCE_MIMEMAP_PROPERTIES)),
        firstExistingFile(sysPackagerConfigCandidates()),
        firstExistingFile(sysDependencyMapCandidates()),
        firstExistingFile(systemConfigCandidates(SOURCE_SYS_LIBRARY_LOADER_XML)),
        firstExistingFile(systemConfigCandidates(SOURCE_CSMAPS_XML)),
        firstExistingFile(systemConfigCandidates(SOURCE_RW_PROCESSES_XML)),
        firstExistingFile(systemConfigCandidates(SOURCE_SYS_PROCESSES_XML)));
  }

  private static List<Path> sysPackagerConfigCandidates() {
    return deployedSubdirCandidates(
        SOURCE_SYS_PACKAGE_CONFIGURATION_XML,
        List.of("sys_Packager", "server", "cfg"),
        "Deployer");
  }

  private static List<Path> sysDependencyMapCandidates() {
    return deployedSubdirCandidates(
        SOURCE_SYS_DEPENDENCY_MAP_XML,
        List.of("sys_MultiServerManager", "server", "cfg"),
        "Deployment");
  }

  /**
   * Candidates for a deployer/MSM config file: the deployed domain {@code server/cfg} layout
   * under each install root, the {@code rxconfig/Server/<sourceSubdir>} and
   * {@code rxconfig/<sourceSubdir>} layouts, and the source-tree
   * {@code system/config/<sourceSubdir>} layout. Each segment uses portable Path joins.
   */
  private static List<Path> deployedSubdirCandidates(
      String fileName, List<String> deployedSegments, String sourceSubdir) {
    Set<Path> roots = new LinkedHashSet<>();
    roots.addAll(installRoots());
    roots.addAll(baseCandidates());
    List<Path> candidates = new ArrayList<>();
    for (Path root : roots) {
      Path deployed = root;
      for (String segment : deployedSegments) {
        deployed = deployed.resolve(segment);
      }
      candidates.add(deployed.resolve(fileName));
      candidates.add(
          root.resolve("rxconfig").resolve("Server").resolve(sourceSubdir).resolve(fileName));
      candidates.add(root.resolve("rxconfig").resolve(sourceSubdir).resolve(fileName));
      candidates.add(
          root.resolve("system").resolve("config").resolve(sourceSubdir).resolve(fileName));
    }
    return candidates;
  }

  /**
   * Parse the given DTS realm/Tomcat-user files (any may be {@code null}/absent). Absent or
   * unreadable files contribute no entries; malformed or entity-bearing XML contributes none.
   */
  static Discovery discoverDtsRealm(DtsRealmConfigFiles files) {
    Accumulator acc = new Accumulator();
    discoverDtsRealm(files, acc);
    return acc.toDiscovery();
  }

  private static void discoverDtsRealm(DtsRealmConfigFiles files, Accumulator acc) {
    if (files == null) {
      return;
    }
    if (isRegular(files.dtsRealmProperties())) {
      parseDtsRealmProperties(files.dtsRealmProperties(), acc);
    }
    if (isRegular(files.dtsRealmXml())) {
      parseDtsRealmXml(files.dtsRealmXml(), acc);
    }
    if (isRegular(files.tomcatUsersXml())) {
      parseTomcatUsersXml(files.tomcatUsersXml(), acc);
    }
  }

  /**
   * Parse a Jetty HashLoginService realm file using Java properties semantics (both {@code :}
   * and {@code =} delimiters, as Jetty's {@code PropertyUserStore} loads it via {@code
   * Properties.load}). Each property is {@code username=password[,roles...]} or {@code
   * username: password[,roles...]}; the password portion is always masked (secret raw value,
   * never returned raw) and any roles are read-only. Comment and blank lines are ignored.
   */
  private static void parseDtsRealmProperties(Path path, Accumulator acc) {
    Map<String, String> entries = parseOrderedProperties(path);
    Set<String> used = new LinkedHashSet<>();
    int index = 0;
    for (Map.Entry<String, String> entry : entries.entrySet()) {
      String username = StringUtils.trimToNull(entry.getKey());
      if (username != null) {
        addDtsRealmUserEntry(username, entry.getValue(), index, used, acc);
      }
      index++;
    }
  }

  private static void addDtsRealmUserEntry(
      String username, String rawValue, int index, Set<String> used, Accumulator acc) {
    String rest = rawValue == null ? "" : rawValue.trim();
    String identity = uniqueIdentity(keyToken(username, "user-" + index), index, used);
    String base = "dtsRealm.user." + identity;
    int comma = rest.indexOf(',');
    String password = comma >= 0 ? rest.substring(0, comma).trim() : rest;
    String roles = comma >= 0 ? rest.substring(comma + 1).trim() : "";
    acc.add(
        readOnlyDef(
            base + ".password",
            "DTS realm password for user '" + username + "'",
            "DTS realm credential from "
                + SOURCE_DTS_REALM_PROPERTIES
                + ". Always masked; never returned raw (read-only).",
            CATEGORY_AUTH,
            SOURCE_DTS_REALM_PROPERTIES,
            "string",
            true,
            true,
            ConfigurationCatalog.VISIBILITY_ADMIN),
        password);
    if (!roles.isEmpty()) {
      addOperationalXmlValue(
          acc,
          base + ".roles",
          "DTS realm roles for user '" + username + "'",
          CATEGORY_AUTH,
          SOURCE_DTS_REALM_PROPERTIES,
          roles);
    }
  }

  /**
   * Parse {@code etc/dts-realm.xml}: Jetty HashLoginService bean declarations (found by their
   * {@code <New>} elements) keyed by bean id, with their {@code <Set name=…>} settings. A
   * credential-named set (for example {@code password}) is always masked; nested system
   * properties keep their attributes. Malformed or entity-bearing XML contributes no entries.
   */
  private static void parseDtsRealmXml(Path path, Accumulator acc) {
    Document doc = parseXmlQuietly(path, SOURCE_DTS_REALM_XML);
    if (doc == null) {
      return;
    }
    NodeList beans = doc.getElementsByTagName("New");
    Set<String> usedBeans = new LinkedHashSet<>();
    for (int i = 0; i < beans.getLength(); i++) {
      if (!(beans.item(i) instanceof Element bean)) {
        continue;
      }
      addDtsRealmBean(bean, i, usedBeans, acc);
    }
  }

  private static void addDtsRealmBean(
      Element bean, int index, Set<String> usedBeans, Accumulator acc) {
    String id = StringUtils.trimToNull(bean.getAttribute("id"));
    String beanClass = StringUtils.trimToNull(bean.getAttribute("class"));
    String identity =
        uniqueIdentity(identityToken(id != null ? id : beanClass, "bean-" + index), index, usedBeans);
    String base = "dtsRealm." + identity;
    String label = "Jetty realm bean " + (id != null ? id : identity);
    addOperationalXmlValue(
        acc, base + ".class", label + " class", CATEGORY_AUTH, SOURCE_DTS_REALM_XML,
        beanClass);
    Set<String> usedSets = new LinkedHashSet<>();
    int setIndex = 0;
    for (Element set : childElements(bean)) {
      if (!"Set".equals(localTag(set))) {
        continue;
      }
      String setName = StringUtils.trimToNull(set.getAttribute("name"));
      String segment =
          uniqueIdentity(identityToken(setName, "set-" + setIndex), setIndex, usedSets);
      String setBase = base + ".set." + segment;
      String setLabel = label + " set " + (setName != null ? setName : segment);
      boolean forceSecret = setName != null && looksSecretKey(setName);
      addDtsRealmSet(set, setBase, setLabel, forceSecret, acc);
      setIndex++;
    }
  }

  private static void addDtsRealmSet(
      Element set, String setBase, String label, boolean forceSecret, Accumulator acc) {
    List<Element> children = childElements(set);
    String directText = directTextContent(set);
    if (children.isEmpty()) {
      if (directText != null) {
        addOperationalXmlValue(
            acc, setBase, label, CATEGORY_AUTH, SOURCE_DTS_REALM_XML, directText, forceSecret);
      }
      return;
    }
    // Preserve mixed content: direct text alongside nested elements (for example
    // <Set name="config"><SystemProperty .../>dts-realm.properties</Set>).
    if (directText != null) {
      addOperationalXmlValue(
          acc, setBase, label, CATEGORY_AUTH, SOURCE_DTS_REALM_XML, directText, forceSecret);
    }
    Set<String> usedSegments = new LinkedHashSet<>();
    int childIndex = 0;
    for (Element child : children) {
      String tag = localTag(child);
      String childName = StringUtils.trimToNull(child.getAttribute("name"));
      String segment =
          uniqueIdentity(lowerFirst(keyToken(tag, tag)), childIndex, usedSegments);
      String childBase = setBase + "." + segment;
      boolean childSecret =
          forceSecret
              || looksSecretKey(tag)
              || (childName != null && looksSecretKey(childName));
      addXmlAttributesWithSecret(
          acc, child, childBase, label + " " + tag, CATEGORY_AUTH, SOURCE_DTS_REALM_XML,
          childSecret);
      addDtsRealmSet(child, childBase, label + " " + tag, childSecret, acc);
      childIndex++;
    }
  }

  /** Concatenate trimmed direct TEXT/CDATA child content (not descendant element text). */
  private static String directTextContent(Element element) {
    StringBuilder out = new StringBuilder();
    for (Node node = element.getFirstChild(); node != null; node = node.getNextSibling()) {
      int type = node.getNodeType();
      if (type == Node.TEXT_NODE || type == Node.CDATA_SECTION_NODE) {
        String text = StringUtils.trimToNull(node.getNodeValue());
        if (text != null) {
          if (out.length() > 0) {
            out.append(' ');
          }
          out.append(text);
        }
      }
    }
    return out.length() == 0 ? null : out.toString();
  }

  /** Emit sorted XML attributes carrying a forced secret context (credential-named parents). */
  private static void addXmlAttributesWithSecret(
      Accumulator acc,
      Element element,
      String base,
      String label,
      String category,
      String sourceFile,
      boolean forceSecret) {
    for (String attr : sortedAttributeNames(element)) {
      addOperationalXmlValue(
          acc,
          base + "." + keyToken(attr, attr),
          label + " " + attr,
          category,
          sourceFile,
          element.getAttribute(attr),
          forceSecret);
    }
  }

  /**
   * Parse {@code tomcat-users.xml} (role/user elements): every user password attribute is
   * always masked (force-secret) and other credential-named attributes/values use the shared
   * classifier. Malformed or entity-bearing XML contributes no entries.
   */
  private static void parseTomcatUsersXml(Path path, Accumulator acc) {
    Document doc = parseXmlQuietly(path, SOURCE_TOMCAT_USERS_XML);
    if (doc == null) {
      return;
    }
    Element root = doc.getDocumentElement();
    if (root == null) {
      return;
    }
    int roleIndex = 0;
    int userIndex = 0;
    for (Element child : childElements(root)) {
      String tag = localTag(child);
      if ("role".equals(tag)) {
        addTomcatUsersAttributes(child, "dtsUsers.role." + roleIndex++, "role", acc);
      } else if ("user".equals(tag)) {
        addTomcatUsersAttributes(child, "dtsUsers.user." + userIndex++, "user", acc);
      } else {
        addTomcatUsersAttributes(
            child,
            "dtsUsers." + keyToken(tag, "element") + "." + userIndex++,
            tag,
            acc);
      }
    }
  }

  private static void addTomcatUsersAttributes(
      Element element, String base, String label, Accumulator acc) {
    for (String attr : sortedAttributeNames(element)) {
      String value = StringUtils.trimToNull(element.getAttribute(attr));
      if (value == null) {
        continue;
      }
      boolean forceSecret =
          "password".equalsIgnoreCase(attr)
              || "passwd".equalsIgnoreCase(attr)
              || "pwd".equalsIgnoreCase(attr)
              || isDtsSecretName(attr);
      addOperationalXmlValue(
          acc,
          base + "." + keyToken(attr, attr),
          "Tomcat " + label + " " + attr,
          CATEGORY_AUTH,
          SOURCE_TOMCAT_USERS_XML,
          value,
          forceSecret);
    }
  }

  /**
   * Parse the given remaining {@code system/config} routing/operational files (any may be
   * {@code null}/absent). Absent or unreadable files contribute no entries; malformed or
   * entity-bearing XML contributes none for that file.
   */
  static Discovery discoverSystemConfigRouting(SystemConfigRoutingFiles files) {
    Accumulator acc = new Accumulator();
    discoverSystemConfigRouting(files, acc);
    return acc.toDiscovery();
  }

  private static void discoverSystemConfigRouting(
      SystemConfigRoutingFiles files, Accumulator acc) {
    if (files == null) {
      return;
    }
    if (isRegular(files.addThumbnailUrlProperties())) {
      addSystemPropertiesFile(
          files.addThumbnailUrlProperties(),
          SOURCE_ADD_THUMBNAIL_URL_PROPERTIES,
          CATEGORY_SERVER,
          "addThumbnailURL",
          "Thumbnail URL mapping",
          null,
          acc);
    }
    if (isRegular(files.requestHandlersXml())) {
      parseRequestHandlersXml(files.requestHandlersXml(), acc);
    }
    for (Path handlerConfig : files.requestHandlerConfigs()) {
      if (!isRegular(handlerConfig)) {
        continue;
      }
      parseRequestHandlerConfigFile(handlerConfig, handlerConfig.getFileName().toString(), acc);
    }
    if (isRegular(files.mimemapProperties())) {
      addMimeMapSummary(files.mimemapProperties(), acc);
    }
    if (isRegular(files.sysPackageConfigurationXml())) {
      parsePackageConfiguration(files.sysPackageConfigurationXml(), acc);
    }
    if (isRegular(files.sysDependencyMapXml())) {
      parseDependencyMap(
          files.sysDependencyMapXml(),
          SOURCE_SYS_DEPENDENCY_MAP_XML,
          "dependencyMap",
          "Dependency map",
          acc);
    }
    if (isRegular(files.sysLibraryLoaderXml())) {
      parseLibraryLoader(files.sysLibraryLoaderXml(), acc);
    }
    if (isRegular(files.csmapsXml())) {
      parseCharacterEncodings(files.csmapsXml(), acc);
    }
    if (isRegular(files.rwProcessesXml())) {
      parseProcesses(files.rwProcessesXml(), SOURCE_RW_PROCESSES_XML, "rwProcesses", acc);
    }
    if (isRegular(files.sysProcessesXml())) {
      parseProcesses(files.sysProcessesXml(), SOURCE_SYS_PROCESSES_XML, "sysProcesses", acc);
    }
  }

  /** Add every sorted non-skipped XML attribute as a read-only operational entry. */
  private static void addXmlAttributes(
      Accumulator acc,
      Element element,
      String base,
      String label,
      String category,
      String sourceFile,
      String... skip) {
    Set<String> skipped = Set.of(skip);
    for (String attr : sortedAttributeNames(element)) {
      if (skipped.contains(attr)) {
        continue;
      }
      addOperationalXmlValue(
          acc,
          base + "." + keyToken(attr, attr),
          label + " " + attr,
          category,
          sourceFile,
          element.getAttribute(attr));
    }
  }

  /**
   * Parse {@code RequestHandlers.xml}: each {@code RequestHandlerDef} keyed by its
   * {@code handlerName} (fallback index), its attributes, and each nested
   * {@code RequestRoots/RequestRoot} ({@code baseName}) with indexed {@code RequestType} texts.
   */
  private static void parseRequestHandlersXml(Path path, Accumulator acc) {
    Document doc = parseXmlQuietly(path, SOURCE_REQUEST_HANDLERS_XML, DTD_SAFE_OPTIONS);
    if (doc == null) {
      return;
    }
    Element root = doc.getDocumentElement();
    if (root == null) {
      return;
    }
    Set<String> used = new LinkedHashSet<>();
    int index = 0;
    for (Element def : childElements(root)) {
      if (!"RequestHandlerDef".equals(localTag(def))) {
        continue;
      }
      addRequestHandlerDef(def, index++, used, acc);
    }
  }

  private static void addRequestHandlerDef(
      Element def, int index, Set<String> used, Accumulator acc) {
    String handlerName = StringUtils.trimToNull(def.getAttribute("handlerName"));
    String identity = uniqueIdentity(keyToken(handlerName, "handler-" + index), index, used);
    String base = "requestHandlers." + identity;
    String label = "Request handler '" + (handlerName != null ? handlerName : identity) + "'";
    addXmlAttributes(acc, def, base, label, CATEGORY_SERVER, SOURCE_REQUEST_HANDLERS_XML);
    int rootIndex = 0;
    for (Element roots : childElements(def)) {
      if (!"RequestRoots".equals(localTag(roots))) {
        continue;
      }
      for (Element reqRoot : childElements(roots)) {
        if (!"RequestRoot".equals(localTag(reqRoot))) {
          continue;
        }
        String rootBase = base + ".requestRoot." + rootIndex++;
        addXmlAttributes(
            acc, reqRoot, rootBase, label + " request root", CATEGORY_SERVER,
            SOURCE_REQUEST_HANDLERS_XML);
        int typeIndex = 0;
        for (Element type : childElements(reqRoot)) {
          if (!"RequestType".equals(localTag(type))) {
            continue;
          }
          addOperationalXmlValue(
              acc,
              rootBase + ".requestType." + typeIndex++,
              label + " request type",
              CATEGORY_SERVER,
              SOURCE_REQUEST_HANDLERS_XML,
              type.getTextContent());
        }
      }
    }
  }

  /**
   * Parse one {@code requestHandlers/*.xml} file. Known structures (agent list, compare options,
   * global template options, job handler categories/jobs, stored action sets/actions) map onto
   * structured read-only entries; an empty/unknown placeholder root still yields one presence
   * entry keyed under {@code requestHandlerConfig.<file>}.
   */
  private static void parseRequestHandlerConfigFile(
      Path path, String fileName, Accumulator acc) {
    Document doc = parseXmlQuietly(path, fileName, DTD_SAFE_OPTIONS);
    if (doc == null) {
      return;
    }
    Element root = doc.getDocumentElement();
    if (root == null) {
      return;
    }
    String token =
        keyToken(
            fileName.endsWith(".xml") ? fileName.substring(0, fileName.length() - 4) : fileName,
            "requestHandler");
    String base = "requestHandlerConfig." + token;
    switch (localTag(root)) {
      case "agentlist" -> addAgentManagerConfig(root, base, fileName, acc);
      case "Compare" -> addCompareConfig(root, base, fileName, acc);
      case "GlobalTemplateHandlerConfig" -> addGlobalTemplatesConfig(root, base, fileName, acc);
      case "PSXJobHandlerConfiguration" -> addJobHandlerConfig(root, base, fileName, acc);
      case "StoredActions" -> addStoredActionsConfig(root, base, fileName, acc);
      default ->
          addOperationalXmlValue(
              acc,
              base,
              "Request handler configuration " + fileName + " (empty)",
              CATEGORY_SERVER,
              fileName,
              "");
    }
  }

  private static void addAgentManagerConfig(
      Element root, String base, String sourceFile, Accumulator acc) {
    Set<String> used = new LinkedHashSet<>();
    int index = 0;
    for (Element agent : childElements(root)) {
      if (!"agent".equals(localTag(agent))) {
        continue;
      }
      String name = StringUtils.trimToNull(agent.getAttribute("name"));
      String identity = uniqueIdentity(keyToken(name, "agent-" + index), index, used);
      String agentBase = base + ".agent." + identity;
      String label = "Agent manager agent '" + (name != null ? name : identity) + "'";
      addXmlAttributes(acc, agent, agentBase, label, CATEGORY_SERVER, sourceFile);
      for (Element child : childElements(agent)) {
        String tag = localTag(child);
        if ("schedule".equals(tag)) {
          addXmlAttributes(
              acc, child, agentBase + ".schedule", label + " schedule", CATEGORY_SERVER,
              sourceFile);
        } else {
          addOperationalXmlValue(
              acc,
              agentBase + "." + keyToken(tag, tag),
              label + " " + tag,
              CATEGORY_SERVER,
              sourceFile,
              child.getTextContent());
        }
      }
      index++;
    }
  }

  private static void addCompareConfig(
      Element root, String base, String sourceFile, Accumulator acc) {
    addXmlAttributes(acc, root, base, "Compare settings", CATEGORY_SERVER, sourceFile);
    for (Element options : childElements(root)) {
      if (!"options".equals(localTag(options))) {
        continue;
      }
      addCompareOptions(options, base, sourceFile, acc);
    }
  }

  private static void addCompareOptions(
      Element options, String base, String sourceFile, Accumulator acc) {
    Set<String> used = new LinkedHashSet<>();
    int index = 0;
    for (Element option : childElements(options)) {
      if (!"option".equals(localTag(option))) {
        continue;
      }
      String name = StringUtils.trimToNull(option.getAttribute("name"));
      String identity = uniqueIdentity(keyToken(name, "option-" + index), index, used);
      String optBase = base + ".option." + identity;
      String label = "Compare option '" + (name != null ? name : identity) + "'";
      addXmlAttributes(
          acc, option, optBase, label, CATEGORY_SERVER, sourceFile, "name");
      addOperationalXmlValue(
          acc, optBase, label, CATEGORY_SERVER, sourceFile, option.getTextContent());
      index++;
    }
  }

  private static void addGlobalTemplatesConfig(
      Element root, String base, String sourceFile, Accumulator acc) {
    Set<String> used = new LinkedHashSet<>();
    int index = 0;
    for (Element option : childElements(root)) {
      if (!"Option".equals(localTag(option))) {
        continue;
      }
      String name = StringUtils.trimToNull(option.getAttribute("name"));
      String identity = uniqueIdentity(keyToken(name, "option-" + index), index, used);
      String optBase = base + ".option." + identity;
      String label = "Global templates option '" + (name != null ? name : identity) + "'";
      addXmlAttributes(
          acc, option, optBase, label, CATEGORY_SERVER, sourceFile, "name");
      addOperationalXmlValue(
          acc, optBase, label, CATEGORY_SERVER, sourceFile, option.getTextContent());
      index++;
    }
  }

  private static void addJobHandlerConfig(
      Element root, String base, String sourceFile, Accumulator acc) {
    for (Element child : childElements(root)) {
      String tag = localTag(child);
      if ("InitParams".equals(tag)) {
        addInitParams(child, base + ".initParam", "Job handler parameter", sourceFile, acc);
      } else if ("Categories".equals(tag)) {
        addJobCategories(child, base, sourceFile, acc);
      } else {
        addOperationalXmlValue(
            acc,
            base + "." + keyToken(tag, tag),
            "Job handler " + tag,
            CATEGORY_SERVER,
            sourceFile,
            child.getTextContent());
      }
    }
  }

  private static void addJobCategories(
      Element categories, String base, String sourceFile, Accumulator acc) {
    Set<String> used = new LinkedHashSet<>();
    int catIndex = 0;
    for (Element category : childElements(categories)) {
      if (!"Category".equals(localTag(category))) {
        continue;
      }
      String name = StringUtils.trimToNull(category.getAttribute("name"));
      String identity =
          uniqueIdentity(keyToken(name, "category-" + catIndex), catIndex, used);
      String catBase = base + ".category." + identity;
      String label = "Job category '" + (name != null ? name : identity) + "'";
      addXmlAttributes(acc, category, catBase, label, CATEGORY_SERVER, sourceFile);
      addJobCategoryChildren(category, catBase, label, sourceFile, acc);
      catIndex++;
    }
  }

  private static void addJobCategoryChildren(
      Element category, String catBase, String label, String sourceFile, Accumulator acc) {
    for (Element child : childElements(category)) {
      String tag = localTag(child);
      if ("InitParams".equals(tag)) {
        addInitParams(
            child, catBase + ".initParam", label + " parameter", sourceFile, acc);
      } else if ("Jobs".equals(tag)) {
        addJobs(child, catBase, label, sourceFile, acc);
      } else {
        addOperationalXmlValue(
            acc,
            catBase + "." + keyToken(tag, tag),
            label + " " + tag,
            CATEGORY_SERVER,
            sourceFile,
            child.getTextContent());
      }
    }
  }

  private static void addJobs(
      Element jobs, String catBase, String label, String sourceFile, Accumulator acc) {
    Set<String> usedJobs = new LinkedHashSet<>();
    int jobIndex = 0;
    for (Element job : childElements(jobs)) {
      if (!"Job".equals(localTag(job))) {
        continue;
      }
      String jobType = StringUtils.trimToNull(job.getAttribute("jobType"));
      String identity =
          uniqueIdentity(keyToken(jobType, "job-" + jobIndex), jobIndex, usedJobs);
      String jobBase = catBase + ".job." + identity;
      String jobLabel = label + " job '" + (jobType != null ? jobType : identity) + "'";
      addXmlAttributes(acc, job, jobBase, jobLabel, CATEGORY_SERVER, sourceFile);
      for (Element jobChild : childElements(job)) {
        if ("InitParams".equals(localTag(jobChild))) {
          addInitParams(
              jobChild, jobBase + ".initParam", jobLabel + " parameter", sourceFile, acc);
        }
      }
      jobIndex++;
    }
  }

  private static void addInitParams(
      Element initParams, String base, String labelPrefix, String sourceFile, Accumulator acc) {
    Set<String> used = new LinkedHashSet<>();
    int index = 0;
    for (Element param : childElements(initParams)) {
      String name = StringUtils.trimToNull(param.getAttribute("name"));
      String identity = uniqueIdentity(keyToken(name, "param-" + index), index, used);
      String paramBase = base + "." + identity;
      String label = labelPrefix + " '" + (name != null ? name : identity) + "'";
      String value = StringUtils.trimToNull(param.getAttribute("value"));
      if (value == null) {
        value = StringUtils.trimToNull(param.getTextContent());
      }
      addOperationalXmlValue(acc, paramBase, label, CATEGORY_SERVER, sourceFile, value);
      addXmlAttributes(
          acc, param, paramBase, label, CATEGORY_SERVER, sourceFile, "name", "value");
      index++;
    }
  }

  private static void addStoredActionsConfig(
      Element root, String base, String sourceFile, Accumulator acc) {
    Set<String> usedSets = new LinkedHashSet<>();
    int setIndex = 0;
    for (Element set : childElements(root)) {
      if (!"ActionSet".equals(localTag(set))) {
        continue;
      }
      String setName = StringUtils.trimToNull(set.getAttribute("name"));
      String identity =
          uniqueIdentity(keyToken(setName, "actionSet-" + setIndex), setIndex, usedSets);
      String setBase = base + ".actionSet." + identity;
      String setLabel = "Stored action set '" + (setName != null ? setName : identity) + "'";
      addXmlAttributes(acc, set, setBase, setLabel, CATEGORY_SERVER, sourceFile);
      addStoredActionSetEntries(set, setBase, setLabel, sourceFile, acc);
      setIndex++;
    }
  }

  private static void addStoredActionSetEntries(
      Element set, String setBase, String setLabel, String sourceFile, Accumulator acc) {
    Set<String> usedActions = new LinkedHashSet<>();
    int actionIndex = 0;
    for (Element action : childElements(set)) {
      if (!"Action".equals(localTag(action))) {
        continue;
      }
      String actionName = StringUtils.trimToNull(action.getAttribute("name"));
      String identity =
          uniqueIdentity(
              keyToken(actionName, "action-" + actionIndex), actionIndex, usedActions);
      String actionBase = setBase + ".action." + identity;
      String actionLabel =
          setLabel + " action '" + (actionName != null ? actionName : identity) + "'";
      addXmlAttributes(acc, action, actionBase, actionLabel, CATEGORY_SERVER, sourceFile);
      actionIndex++;
    }
  }

  /**
   * Summarize {@code mimemap.properties} (#9399) as a single read-only mapping-count entry
   * rather than emitting hundreds of extension rows. Malformed/unreadable files parse to zero.
   */
  private static void addMimeMapSummary(Path path, Accumulator acc) {
    int count = parseOrderedProperties(path).size();
    acc.add(
        readOnlyDef(
            "mimeMap.entryCount",
            "MIME map entry count",
            "Read-only summary of "
                + SOURCE_MIMEMAP_PROPERTIES
                + ": "
                + count
                + " extension-to-MIME mappings are configured (edit "
                + SOURCE_MIMEMAP_PROPERTIES
                + " and restart to change).",
            CATEGORY_SERVER,
            SOURCE_MIMEMAP_PROPERTIES,
            "integer",
            false,
            true,
            ConfigurationCatalog.VISIBILITY_ADMIN),
        Integer.toString(count));
  }

  /**
   * Parse {@code Deployer/sys_PackageConfiguration.xml}: dependency definitions, deploy order,
   * and uninstall-ignore object types (category {@code Import}).
   */
  private static void parsePackageConfiguration(Path path, Accumulator acc) {
    Document doc = parseXmlQuietly(path, SOURCE_SYS_PACKAGE_CONFIGURATION_XML);
    if (doc == null) {
      return;
    }
    addDependencyDefs(
        doc,
        SOURCE_SYS_PACKAGE_CONFIGURATION_XML,
        "packageConfiguration",
        "Package configuration",
        acc);
    addIndexedAttributeElements(
        doc.getElementsByTagName("PkgElement"),
        "packageConfiguration.deployOrder",
        "Package deploy order entry",
        SOURCE_SYS_PACKAGE_CONFIGURATION_XML,
        acc);
    NodeList uninstallObjects = doc.getElementsByTagName("Object");
    for (int i = 0; i < uninstallObjects.getLength(); i++) {
      if (uninstallObjects.item(i) instanceof Element object) {
        addXmlAttributes(
            acc,
            object,
            "packageConfiguration.uninstallIgnoreType." + i,
            "Uninstall ignore type " + i,
            CATEGORY_IMPORT,
            SOURCE_SYS_PACKAGE_CONFIGURATION_XML);
      }
    }
  }

  /** Parse {@code Deployment/sys_DependencyMap.xml} dependency definitions. */
  private static void parseDependencyMap(
      Path path, String sourceFile, String keyPrefix, String label, Accumulator acc) {
    Document doc = parseXmlQuietly(path, sourceFile);
    if (doc == null) {
      return;
    }
    addDependencyDefs(doc, sourceFile, keyPrefix, label, acc);
  }

  private static void addDependencyDefs(
      Document doc, String sourceFile, String keyPrefix, String label, Accumulator acc) {
    NodeList defs = doc.getElementsByTagName("PSXDependencyDef");
    Set<String> used = new LinkedHashSet<>();
    for (int i = 0; i < defs.getLength(); i++) {
      if (!(defs.item(i) instanceof Element def)) {
        continue;
      }
      String objectType = StringUtils.trimToNull(def.getAttribute("objectType"));
      String identity =
          uniqueIdentity(keyToken(objectType, "objectType-" + i), i, used);
      addXmlAttributes(
          acc,
          def,
          keyPrefix + ".dependency." + identity,
          label + " dependency '" + (objectType != null ? objectType : identity) + "'",
          CATEGORY_IMPORT,
          sourceFile);
    }
  }

  private static void addIndexedAttributeElements(
      NodeList nodes, String base, String label, String sourceFile, Accumulator acc) {
    for (int i = 0; i < nodes.getLength(); i++) {
      if (nodes.item(i) instanceof Element element) {
        addXmlAttributes(
            acc, element, base + "." + i, label + " " + i, CATEGORY_IMPORT, sourceFile);
      }
    }
  }

  /** Parse {@code sys_library_loader.xml}: trace toggle and per-OS native library entries. */
  private static void parseLibraryLoader(Path path, Accumulator acc) {
    Document doc = parseXmlQuietly(path, SOURCE_SYS_LIBRARY_LOADER_XML);
    if (doc == null) {
      return;
    }
    Element root = doc.getDocumentElement();
    if (root == null) {
      return;
    }
    addXmlAttributes(
        acc, root, "libraryLoader", "Library loader", CATEGORY_SERVER,
        SOURCE_SYS_LIBRARY_LOADER_XML);
    Set<String> used = new LinkedHashSet<>();
    int groupIndex = 0;
    for (Element group : childElements(root)) {
      if (!"NativeLibs".equals(localTag(group))) {
        continue;
      }
      addNativeLibGroup(group, groupIndex++, used, acc);
    }
  }

  private static void addNativeLibGroup(
      Element group, int groupIndex, Set<String> used, Accumulator acc) {
    String os = StringUtils.trimToNull(group.getAttribute("os"));
    String identity =
        uniqueIdentity(keyToken(os, "nativeLibs-" + groupIndex), groupIndex, used);
    String groupBase = "libraryLoader.nativeLibs." + identity;
    String label = "Native library group '" + (os != null ? os : identity) + "'";
    addXmlAttributes(
        acc, group, groupBase, label, CATEGORY_SERVER, SOURCE_SYS_LIBRARY_LOADER_XML);
    int libIndex = 0;
    for (Element lib : childElements(group)) {
      if (!"NativeLib".equals(localTag(lib))) {
        continue;
      }
      addXmlAttributes(
          acc,
          lib,
          groupBase + ".nativeLib." + libIndex++,
          label + " native library",
          CATEGORY_SERVER,
          SOURCE_SYS_LIBRARY_LOADER_XML);
    }
  }

  /** Parse {@code csmaps.xml}: per-encoding names/metadata and alias names. */
  private static void parseCharacterEncodings(Path path, Accumulator acc) {
    Document doc = parseXmlQuietly(path, SOURCE_CSMAPS_XML);
    if (doc == null) {
      return;
    }
    NodeList encodings = doc.getElementsByTagName("PSEncoding");
    Set<String> used = new LinkedHashSet<>();
    for (int i = 0; i < encodings.getLength(); i++) {
      if (encodings.item(i) instanceof Element encoding) {
        addCharacterEncoding(encoding, i, used, acc);
      }
    }
  }

  private static void addCharacterEncoding(
      Element encoding, int index, Set<String> used, Accumulator acc) {
    String javaName = StringUtils.trimToNull(encoding.getAttribute("javaName"));
    String stdName = StringUtils.trimToNull(encoding.getAttribute("stdName"));
    String identity =
        uniqueIdentity(keyToken(javaName != null ? javaName : stdName, "encoding-" + index),
            index, used);
    String base = "csmaps.encoding." + identity;
    String label = "Character encoding " + (stdName != null ? stdName : identity);
    for (String attr : sortedAttributeNames(encoding)) {
      String value = StringUtils.trimToNull(encoding.getAttribute(attr));
      if (value != null) {
        addOperationalXmlValue(
            acc,
            base + "." + keyToken(attr, attr),
            label + " " + attr,
            CATEGORY_SERVER,
            SOURCE_CSMAPS_XML,
            value);
      }
    }
    int aliasIndex = 0;
    for (Element alias : childElements(encoding)) {
      if (!"Alias".equals(localTag(alias))) {
        continue;
      }
      String aliasName = StringUtils.trimToNull(alias.getAttribute("name"));
      if (aliasName != null) {
        addOperationalXmlValue(
            acc,
            base + ".alias." + aliasIndex++,
            label + " alias " + aliasIndex,
            CATEGORY_SERVER,
            SOURCE_CSMAPS_XML,
            aliasName);
      }
    }
  }

  /** Parse {@code rw_processes.xml} / {@code sys_processes.xml} process definitions. */
  private static void parseProcesses(
      Path path, String sourceFile, String keyPrefix, Accumulator acc) {
    Document doc = parseXmlQuietly(path, sourceFile);
    if (doc == null) {
      return;
    }
    Element root = doc.getDocumentElement();
    if (root == null) {
      return;
    }
    Set<String> used = new LinkedHashSet<>();
    int procIndex = 0;
    for (Element process : childElements(root)) {
      if (!"PSXProcess".equals(localTag(process))) {
        continue;
      }
      addProcess(process, procIndex, used, sourceFile, keyPrefix, acc);
      procIndex++;
    }
  }

  private static void addProcess(
      Element process,
      int index,
      Set<String> used,
      String sourceFile,
      String keyPrefix,
      Accumulator acc) {
    String name = StringUtils.trimToNull(process.getAttribute("name"));
    String identity = uniqueIdentity(keyToken(name, "process-" + index), index, used);
    String procBase = keyPrefix + ".process." + identity;
    String label = "Process '" + (name != null ? name : identity) + "'";
    addXmlAttributes(acc, process, procBase, label, CATEGORY_SERVER, sourceFile);
    int defIndex = 0;
    for (Element def : childElements(process)) {
      if (!"PSXProcessDef".equals(localTag(def))) {
        continue;
      }
      addProcessDef(def, procBase + ".processDef." + defIndex++, label, sourceFile, acc);
    }
  }

  private static void addProcessDef(
      Element def, String defBase, String procLabel, String sourceFile, Accumulator acc) {
    String os = StringUtils.trimToNull(def.getAttribute("os"));
    String label = procLabel + " process definition" + (os != null ? " (" + os + ")" : "");
    addXmlAttributes(acc, def, defBase, label, CATEGORY_SERVER, sourceFile);
    for (Element child : childElements(def)) {
      String tag = localTag(child);
      if ("params".equals(tag) || "env".equals(tag)) {
        addProcessParams(child, defBase + "." + keyToken(tag, tag), label + " " + tag,
            sourceFile, acc);
      } else {
        String childBase = defBase + "." + keyToken(tag, tag);
        addXmlAttributes(
            acc, child, childBase, label + " " + tag, CATEGORY_SERVER, sourceFile);
        String text = StringUtils.trimToNull(child.getTextContent());
        if (text != null) {
          addOperationalXmlValue(
              acc, childBase, label + " " + tag, CATEGORY_SERVER, sourceFile, text);
        }
      }
    }
  }

  private static void addProcessParams(
      Element params, String base, String label, String sourceFile, Accumulator acc) {
    addProcessParamList(params, base, label, sourceFile, acc);
  }

  private static void addProcessParamList(
      Element container, String base, String label, String sourceFile, Accumulator acc) {
    int index = 0;
    for (Element param : childElements(container)) {
      String segment = String.valueOf(index++);
      if ("group".equals(localTag(param))) {
        String groupBase = base + "." + segment + ".group";
        addXmlAttributes(
            acc, param, groupBase, label + " group", CATEGORY_SERVER, sourceFile);
        addProcessParamList(param, groupBase, label + " group", sourceFile, acc);
      } else {
        addProcessParam(param, base + "." + segment, label, sourceFile, acc);
      }
    }
  }

  private static void addProcessParam(
      Element param, String paramBase, String label, String sourceFile, Accumulator acc) {
    String paramName = StringUtils.trimToNull(param.getAttribute("name"));
    boolean paramSecret = paramName != null && looksSecretKey(paramName);
    for (String attr : sortedAttributeNames(param)) {
      boolean forceSecret =
          paramSecret
              && ("value".equalsIgnoreCase(attr) || "defaultValue".equalsIgnoreCase(attr));
      addOperationalXmlValue(
          acc,
          paramBase + "." + keyToken(attr, attr),
          label + " parameter " + attr,
          CATEGORY_SERVER,
          sourceFile,
          param.getAttribute(attr),
          forceSecret);
    }
    String text = StringUtils.trimToNull(param.getTextContent());
    if (text != null) {
      addOperationalXmlValue(
          acc, paramBase, label + " parameter", CATEGORY_SERVER, sourceFile, text, paramSecret);
    }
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
   * Production DTS discovery: resolve co-located DTS descriptors portably under the configured
   * install roots, then parse whichever exist. Production {@code Deployment/Server} wins over
   * {@code Staging/Deployment/Server}; when no DTS directory is co-located every component is
   * {@code null}/empty and no DTS entries are produced.
   */
  static DtsConfigFiles dtsConfigFiles() {
    List<Path> roots = dtsServerRootCandidates();
    List<Path> serviceLog4j2Files = new ArrayList<>();
    for (String fileName : DTS_SERVICE_LOG4J2_FILES) {
      Path found = firstExistingUnder(roots, "conf", "perc", fileName);
      if (found != null) {
        serviceLog4j2Files.add(found);
      }
    }
    Path log4j2Tomcat = firstExistingUnder(roots, "log4j2", "conf", SOURCE_LOG4J2_TOMCAT);
    if (log4j2Tomcat == null) {
      log4j2Tomcat = firstExistingUnder(roots, "conf", SOURCE_LOG4J2_TOMCAT);
    }
    return new DtsConfigFiles(
        firstExistingUnder(roots, "conf", "perc", SOURCE_PERC_CATALINA_PROPERTIES),
        firstExistingUnder(roots, "conf", "perc", SOURCE_PERC_SECURITY_PROPERTIES),
        serviceLog4j2Files,
        firstExistingUnder(roots, "conf", SOURCE_TOMCAT_CATALINA_PROPERTIES),
        firstExistingUnder(roots, "conf", SOURCE_TOMCAT_CONTEXT_XML),
        firstExistingUnder(roots, "conf", SOURCE_TOMCAT_SERVER_XML),
        log4j2Tomcat);
  }

  /**
   * Candidate DTS Tomcat base directories under the CMS install roots: every production
   * {@code Deployment/Server} layout first, then {@code Staging/Deployment/Server}. Missing
   * directories are simply skipped by {@link #firstExistingUnder}.
   */
  private static List<Path> dtsServerRootCandidates() {
    Set<Path> roots = new LinkedHashSet<>();
    for (Path installRoot : installRoots()) {
      roots.add(installRoot.resolve("Deployment").resolve("Server"));
    }
    for (Path installRoot : installRoots()) {
      roots.add(installRoot.resolve("Staging").resolve("Deployment").resolve("Server"));
    }
    return new ArrayList<>(roots);
  }

  private static Path firstExistingUnder(List<Path> roots, String... segments) {
    for (Path root : roots) {
      Path candidate = root;
      for (String segment : segments) {
        candidate = candidate.resolve(segment);
      }
      if (Files.isRegularFile(candidate)) {
        return candidate;
      }
    }
    return null;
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
