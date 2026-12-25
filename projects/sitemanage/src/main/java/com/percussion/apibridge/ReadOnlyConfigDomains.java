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
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Properties;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.xml.parsers.DocumentBuilder;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;

/**
 * Read-only masked config-domain discovery (#9122, Slice of #9029): parses the live {@code
 * log4j2.xml} (Jetty perc-logging) and {@code perc-datasources} (.properties/.xml) files into
 * catalog {@link ConfigurationCatalog.Definition} rows flagged {@code readOnly=true}, plus their
 * internal raw values.
 *
 * <p>Security contract:
 *
 * <ul>
 *   <li>XML is parsed only through {@link PSSecureXMLUtils}' secured factory (XXE-hardened) via
 *       {@link Path} input streams. A malformed or entity-bearing file yields <em>no</em>
 *       entries for that file (logged at debug) — never an exception into the catalog read and
 *       never expanded entities.
 *   <li>Datasource passwords and usernames are carried internally only as secret raw values;
 *       {@link ConfigurationCatalog#toEntry} masks them (their keys are also password-like, so
 *       the defense-in-depth heuristic masks them even if the flag were lost).
 *   <li>JDBC URLs are never carried raw: only a credential-free summary (subprotocol + host +
 *       port + database) is stored, with userinfo, credential parameters, and connection
 *       properties stripped. See {@link #summarizeJdbcUrl(String)}.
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

  static final String CATEGORY_LOGGING = "Logging";
  static final String CATEGORY_DATASOURCES = "Datasources";

  private static final String[] LOGGER_TAGS = {"Logger", "AsyncLogger", "Root", "AsyncRoot"};

  /** Credential-bearing query/property parameters in a JDBC URL (case-insensitive). */
  private static final Pattern CREDENTIAL_PARAM =
      Pattern.compile(
          "(?i)(password|passwd|pwd|user|username|token|secret|access[-_]?key|api[-_]?key)"
              + "\\s*[:=][^;&\\s]*");

  /** Authority userinfo ({@code scheme://user[:pass]@host}) — dropped from summaries. */
  private static final Pattern AUTHORITY_USERINFO = Pattern.compile("(://)[^/@\\s]+@");

  /** {@code jdbc:<sub>://<host>[:<port>][/<db>...]} authority form (MySQL/MariaDB/PostgreSQL…). */
  private static final Pattern JDBC_AUTHORITY_URL =
      Pattern.compile(
          "^jdbc:([a-z0-9]+)://([^/\\s?;]+)(?:/([^\\s?;]*))?.*",
          Pattern.CASE_INSENSITIVE | Pattern.DOTALL);

  /** Oracle thin forms: {@code jdbc:oracle:thin:@host:port:sid} / {@code @//host:port/service}. */
  private static final Pattern ORACLE_THIN_URL =
      Pattern.compile(
          "^(jdbc:oracle:thin:@(?://)?[^:\\s/;]+(?::\\d+)?)(?:[:/]([^\\s/;]+))?.*",
          Pattern.CASE_INSENSITIVE | Pattern.DOTALL);

  /** SQL Server {@code ;databaseName=<db>} property (credential properties are dropped). */
  private static final Pattern SQLSERVER_DATABASE =
      Pattern.compile("(?i);\\s*databaseName=([^;\\s]+)");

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
        firstExistingFile(datasourceXmlCandidates()));
  }

  /**
   * Parse the given files (any may be {@code null}/absent). Properties win over the XML bean
   * file for duplicate datasource keys; neither file existing yields an empty discovery.
   */
  static Discovery discover(Path log4j2Path, Path datasourcesPropertiesPath, Path datasourcesXmlPath) {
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
    return acc.toDiscovery();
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
    // Userinfo first: the credential-parameter pattern must never see (and swallow) the
    // authority — `user:pass@host` is removed whole, then `user=…&password=…` params redact.
    String redacted = AUTHORITY_USERINFO.matcher(value).replaceAll("$1");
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
      if ("sqlserver".equals(subprotocol)) {
        Matcher dbMatcher = SQLSERVER_DATABASE.matcher(redacted);
        if (dbMatcher.find()) {
          summary.append("/").append(dbMatcher.group(1));
        }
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
    try {
      DocumentBuilder builder =
          PSSecureXMLUtils.getSecuredDocumentBuilderFactory(PSXmlSecurityOptions.secure())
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
