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
import com.percussion.services.auth.mfa.impl.PSWebAuthnConfigResolver;
import java.io.ByteArrayOutputStream;
import java.net.InetAddress;
import java.net.UnknownHostException;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.regex.Pattern;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.apache.commons.lang3.StringUtils;

/**
 * Static typed catalog for the Server/JVM configuration domain (#9029 Slice 1): keys sourced from
 * {@code rxconfig/Server/server.properties} and {@code rxconfig/Server/config.xml}. Discovered
 * read-only domains (#9122 — {@code log4j2.xml} logger/appender entries and {@code
 * perc-datasources} definitions; #9237 — outbound {@code allowedUrls}/{@code blockedUrls}
 * patterns, {@code proxy-config.xml}, and {@code delivery-servers.xml}) are appended at read
 * time by {@code ReadOnlyConfigDomains} with {@code readOnly=true}; they are never written
 * through this catalog. The promoted exceptions are the CMS {@code log4j2.xml} logger levels
 * (#9836): discovered writable typed-enum entries ({@link #LOG4J2_LEVEL_VALUES}) written back
 * to {@code log4j2.xml} by the adaptor; appender paths and every DTS log4j2 file stay read-only.
 * The {@code audit-log.properties} operator knobs and {@code startupProcessManager.properties}
 * flags (#9906) are likewise discovered as typed writable entries (allowlisted keys only, see
 * {@link #isPromotedPropertiesCatalogKey(String)}); every other key in those two files — audit
 * action/URI mappings and any operator-added key — stays read-only.
 *
 * <p>Pure and server-singleton-free so masking/search behavior is unit-testable: callers inject
 * the live-value lookup. Secret classification is defense-in-depth — an entry is secret when the
 * catalog flags it <em>or</em> its key looks credential-bearing (password/passwd/secret/private
 * key), so a future catalog addition cannot accidentally expose a raw secret. TTL/token-lifetime
 * keys (e.g. {@code auth.token.passwordResetTtlMinutes}) are not secrets and are not masked by
 * the heuristic (they contain none of those markers as a credential).
 */
final class ConfigurationCatalog {

  private ConfigurationCatalog() {}

  static final String SOURCE_SERVER_PROPERTIES = "server.properties";
  static final String SOURCE_CONFIG_XML = "config.xml";
  static final String VISIBILITY_ADMIN = "ADMIN";
  static final String VISIBILITY_DEVELOPER = "DEVELOPER";

  /**
   * CMS {@code log4j2.xml} logger-level vocabulary (#9836): the levels accepted for the typed
   * writable logger-level entries, in canonical upper-case form. Writes are matched
   * case-insensitively and persisted in this canonical form; the shipped file's lower-case
   * spellings (e.g. {@code info}) normalize to the same tokens on read.
   */
  static final List<String> LOG4J2_LEVEL_VALUES =
      List.of("OFF", "FATAL", "ERROR", "WARN", "INFO", "DEBUG", "TRACE", "ALL");

  private static final Set<String> LOG4J2_LEVEL_SET = Set.copyOf(LOG4J2_LEVEL_VALUES);

  private static final String LOG4J2_LEVEL_KEY_PREFIX = "log4j2.logger.";
  private static final String LOG4J2_LEVEL_KEY_SUFFIX = ".level";

  /**
   * True for a CMS {@code log4j2.xml} logger-level catalog key ({@code log4j2.logger.<name>.level},
   * including {@code log4j2.logger.root.level} for the root logger) (#9836). Logger names are
   * dynamic (they may contain dots or any other characters), so the level enum is pattern-based
   * rather than a per-key rule table. DTS per-service/Tomcat keys ({@code dts.log4j2.…}) never
   * match and stay read-only.
   */
  static boolean isCmsLog4j2LoggerLevelKey(String key) {
    return key != null
        && key.startsWith(LOG4J2_LEVEL_KEY_PREFIX)
        && key.endsWith(LOG4J2_LEVEL_KEY_SUFFIX)
        && key.length() > LOG4J2_LEVEL_KEY_PREFIX.length() + LOG4J2_LEVEL_KEY_SUFFIX.length();
  }

  /** Logger namesegment of a CMS log4j2 level key ({@code root} for the root logger), or null. */
  static String log4j2LoggerName(String key) {
    if (!isCmsLog4j2LoggerLevelKey(key)) {
      return null;
    }
    return key.substring(
        LOG4J2_LEVEL_KEY_PREFIX.length(), key.length() - LOG4J2_LEVEL_KEY_SUFFIX.length());
  }

  /**
   * Canonical upper-case form of a log4j2 level when it names a known level (case-insensitive),
   * else the value unchanged (custom levels in a hand-edited file stay visible verbatim; they are
   * still not writable through the catalog until an operator picks a known level).
   */
  static String normalizeLog4j2Level(String value) {
    if (value == null) {
      return null;
    }
    String upper = value.trim().toUpperCase(Locale.ROOT);
    return LOG4J2_LEVEL_SET.contains(upper) ? upper : value.trim();
  }

  /** Catalog-key prefix for {@code audit-log.properties} entries (#9270 discovery, #9906 promotion). */
  static final String AUDIT_LOG_KEY_PREFIX = "auditLog.";

  /** Catalog-key prefix for {@code startupProcessManager.properties} entries (#9314, #9906). */
  static final String STARTUP_PROCESS_MANAGER_KEY_PREFIX = "startupProcessManager.";

  /**
   * Raw {@code audit-log.properties} keys promoted to typed writable entries (#9906): the clean
   * operator knobs only. The file's audit action/URI mappings ({@code initiator_type_uri},
   * {@code login}, custom actions, …) and any operator-added key stay read-only discovery.
   */
  static final Set<String> AUDIT_LOG_PROMOTED_RAW_KEYS =
      Set.of("generateLog", "filePath", "fileName", "filePattern", "extension");

  /**
   * Raw {@code startupProcessManager.properties} keys promoted to typed writable entries (#9906):
   * the two process-name lists and the four boolean startup flags whose consumers enable only on
   * the literal {@code true} (case-insensitive).
   */
  static final Set<String> STARTUP_PROCESS_MANAGER_PROMOTED_RAW_KEYS =
      Set.of(
          "DISABLED",
          "RXFIX",
          "PSTouchFiles",
          "PSRemovePostEditionTasks",
          "PSImportCustCertificates",
          "PSRotateSecureKey");

  /**
   * Shipped defaults for the promoted {@code audit-log.properties} /
   * {@code startupProcessManager.properties} keys (#9906), mirroring {@code
   * system/config/audit-log.properties} and {@code system/config/startupProcessManager.properties}.
   * Reset-to-default writes these verbatim (never removes the key), so the promoted definition
   * stays discoverable in its file after a reset. Keyed by catalog key.
   */
  static final Map<String, String> PROMOTED_PROPERTIES_DEFAULTS =
      Map.ofEntries(
          Map.entry("auditLog.generateLog", "true"),
          // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (#9906) — shipped
          // audit-log filePath default copied verbatim from the system/config seed; it is a
          // persisted configuration value, not filesystem path construction.
          Map.entry("auditLog.filePath", "C:\\DevEnv\\log"),
          Map.entry("auditLog.fileName", "audit_event"),
          Map.entry("auditLog.filePattern", "yyyy-MM-dd"),
          Map.entry("auditLog.extension", "json"),
          Map.entry(
              "startupProcessManager.DISABLED",
              "PSFixZerosInRelationshipProperties, PSFixOrphanedManagedLinks,"
                  + " PSFixStaleDataForContentTypes"),
          Map.entry(
              "startupProcessManager.RXFIX",
              "PSFixBrokenRelationships,PSFixNextNumberTable,PSFixInvalidFolderRelationships,"
                  + "PSFixOrphanedContentChangeEvents,PSFixPageCatalog,PSFixAcls,PSFixFormUrl,"
                  + "PSFixWidgetVisibility"),
          Map.entry("startupProcessManager.PSTouchFiles", "false"),
          Map.entry("startupProcessManager.PSRemovePostEditionTasks", "true"),
          Map.entry("startupProcessManager.PSImportCustCertificates", "true"),
          Map.entry("startupProcessManager.PSRotateSecureKey", "true"));

  /** True for a promoted {@code auditLog.<rawKey>} catalog key (#9906 allowlist). */
  static boolean isPromotedAuditLogKey(String key) {
    return key != null
        && key.startsWith(AUDIT_LOG_KEY_PREFIX)
        && AUDIT_LOG_PROMOTED_RAW_KEYS.contains(key.substring(AUDIT_LOG_KEY_PREFIX.length()));
  }

  /** True for a promoted {@code startupProcessManager.<rawKey>} catalog key (#9906 allowlist). */
  static boolean isPromotedStartupProcessManagerKey(String key) {
    return key != null
        && key.startsWith(STARTUP_PROCESS_MANAGER_KEY_PREFIX)
        && STARTUP_PROCESS_MANAGER_PROMOTED_RAW_KEYS.contains(
            key.substring(STARTUP_PROCESS_MANAGER_KEY_PREFIX.length()));
  }

  /** True for any promoted audit-log/startup-process catalog key (#9906), regardless of origin. */
  static boolean isPromotedPropertiesCatalogKey(String key) {
    return isPromotedAuditLogKey(key) || isPromotedStartupProcessManagerKey(key);
  }

  /**
   * True for a writable promoted {@code audit-log.properties} /
   * {@code startupProcessManager.properties} definition (#9906): not read-only, sourced from one
   * of those two files, and on the allowlist. Read-only rows in the same files (audit action/URI
   * mappings, operator-added keys) never match.
   */
  static boolean isWritablePromotedPropertiesKey(Definition definition) {
    if (definition == null || definition.readOnly()) {
      return false;
    }
    if (ReadOnlyConfigDomains.SOURCE_AUDIT_LOG_PROPERTIES.equals(definition.sourceFile())) {
      return isPromotedAuditLogKey(definition.key());
    }
    if (ReadOnlyConfigDomains.SOURCE_STARTUP_PROCESS_MANAGER_PROPERTIES.equals(
        definition.sourceFile())) {
      return isPromotedStartupProcessManagerKey(definition.key());
    }
    return false;
  }

  /**
   * Raw property name to persist/read for one definition (#9906): promoted catalog keys carry a
   * domain prefix ({@code auditLog.filePath}) that is not part of the file, so the prefix is
   * stripped; every other definition persists under its catalog key verbatim (server.properties
   * keys are already raw names).
   */
  static String rawPropertyKey(Definition definition) {
    if (definition == null) {
      return null;
    }
    if (isPromotedAuditLogKey(definition.key())
        && ReadOnlyConfigDomains.SOURCE_AUDIT_LOG_PROPERTIES.equals(definition.sourceFile())) {
      return definition.key().substring(AUDIT_LOG_KEY_PREFIX.length());
    }
    if (isPromotedStartupProcessManagerKey(definition.key())
        && ReadOnlyConfigDomains.SOURCE_STARTUP_PROCESS_MANAGER_PROPERTIES.equals(
            definition.sourceFile())) {
      return definition.key().substring(STARTUP_PROCESS_MANAGER_KEY_PREFIX.length());
    }
    return definition.key();
  }

  /**
   * Credential-bearing key-name markers, aligned with {@code ReadOnlyConfigDomains.SECRET_KEY_NAME}
   * (#9314 secret-heuristic parity): {@code pwd}/{@code credential}/{@code token}/{@code
   * authorization}/{@code login[-_]?pw}/{@code signing[-_]?key} now classify here too, so a key
   * masked in a read-only domain is also masked by the audit re-masking heuristic (and vice
   * versa). Policy/lifetime/cache knobs that merely mention these words stay readable via {@link
   * #NON_SECRET_KEY_MARKER}, which is checked first.
   */
  private static final Pattern SECRET_KEY_MARKER =
      Pattern.compile(
          "(?i)(password|passwd|pwd|secret|credential|token|passphrase|authorization"
              + "|api[-_]?key|access[-_]?key|private[-_]?key|signing[-_]?key|login[-_]?pw)");

  /**
   * Non-credential keys that merely mention passwords (policy/lifetime knobs). Checked before
   * the secret marker so {@code auth.password.minLength=12} stays readable while {@code
   * auth.mail.password} is masked via its explicit catalog flag. {@code allow[-_]?credentials?}
   * exempts the CORS credentialed-requests toggle ({@code allowCredentials}), a boolean knob
   * rather than a credential value, and the TTL/lifetime/rate-limit exemptions keep keys such
   * as {@code auth.token.passwordResetTtlMinutes} readable despite the {@code token} marker
   * (#9314). A trailing {@code .encrypted} flag segment ({@code perc.ds.<n>.pwd.encrypted}) is
   * likewise a visibility flag, not a credential value, so it stays readable. Tomcat
   * {@code CredentialHandler} {@code className}/{@code algorithm} children (#9271) name the
   * handler mechanism, not a credential value, so they stay readable despite containing
   * {@code credential} (#9314 marker parity).
   */
  private static final Pattern NON_SECRET_KEY_MARKER =
      Pattern.compile(
          "(?i)(minlength|maxlength|ttl|expire|expiry|policy|history|complexity|age|attempts|ratelimit"
              + "|allow[-_]?credentials?|[._-]?encrypted$|credentialhandler\\.(algorithm|classname)$)");

  /**
   * Catalog definition row. {@code defaultValue} is the shipped default (may be null).
   * {@code readOnly} marks discovered read-only domain entries (#9122: {@code log4j2.xml} and
   * {@code perc-datasources}); the static Server/JVM definitions are all writable.
   */
  record Definition(
      String key,
      String displayName,
      String description,
      String category,
      String sourceFile,
      String dataType,
      String defaultValue,
      boolean secret,
      boolean restartRequired,
      String visibility,
      boolean readOnly) {}

  private static Definition def(
      String key,
      String displayName,
      String description,
      String category,
      String sourceFile,
      String dataType,
      String defaultValue,
      boolean secret,
      boolean restartRequired,
      String visibility) {
    return new Definition(
        key, displayName, description, category, sourceFile, dataType, defaultValue, secret,
        restartRequired, visibility, false);
  }

  /** Server/JVM domain definitions (server.properties first, then config.xml). */
  static final List<Definition> DEFINITIONS =
      List.of(
          // --- server.properties: network / listener ---
          def("bindPort", "Bind port",
              "Local port number all incoming requests bind to (9992 default).",
              "Server", SOURCE_SERVER_PROPERTIES, "integer", "9992", false, true, VISIBILITY_ADMIN),
          def("bindAddress", "Bind address",
              "Semicolon-separated local IP addresses to bind to; empty binds the default addresses.",
              "Server", SOURCE_SERVER_PROPERTIES, "string", "", false, true, VISIBILITY_ADMIN),
          def("caseSensitiveUrl", "Case-sensitive URLs",
              "True makes server/application root URLs case-sensitive.",
              "Server", SOURCE_SERVER_PROPERTIES, "boolean", "true", false, true, VISIBILITY_ADMIN),
          def("ServerType", "Server type",
              "Installed server type (e.g. System Master).",
              "Server", SOURCE_SERVER_PROPERTIES, "string", "System Master", false, true,
              VISIBILITY_ADMIN),
          // --- server.properties: thread pool / request handling ---
          def("userThreadMin", "Minimum user threads",
              "Minimum number of user threads kept active.",
              "Threading", SOURCE_SERVER_PROPERTIES, "integer", "5", false, true, VISIBILITY_ADMIN),
          def("userThreadMax", "Maximum user threads",
              "Maximum user threads; 0 means unlimited.",
              "Threading", SOURCE_SERVER_PROPERTIES, "integer", "0", false, true, VISIBILITY_ADMIN),
          def("userThreadTimeout", "User thread timeout (minutes)",
              "Minutes a user thread may idle before shutdown; 0 means no timeout.",
              "Threading", SOURCE_SERVER_PROPERTIES, "integer", "1", false, true, VISIBILITY_ADMIN),
          def("requestQueueDepthMax", "Request queue depth",
              "Maximum queued requests; 0 disables the queue, -1 is unlimited.",
              "Threading", SOURCE_SERVER_PROPERTIES, "integer", "50", false, true, VISIBILITY_ADMIN),
          def("requestTimeMax", "Request time max (seconds)",
              "Maximum seconds to service a request before it times out.",
              "Threading", SOURCE_SERVER_PROPERTIES, "integer", "60", false, true, VISIBILITY_ADMIN),
          def("responseCloseDelay", "Response close delay (ms)",
              "Delay in milliseconds before closing a response (10 minimum).",
              "Threading", SOURCE_SERVER_PROPERTIES, "integer", "10", false, false, VISIBILITY_ADMIN),
          def("consoleColumns", "Console columns",
              "Default server console line width.",
              "Server", SOURCE_SERVER_PROPERTIES, "integer", "110", false, false, VISIBILITY_DEVELOPER),
          // --- server.properties: logging / object store ---
          def("logTo", "Log destination",
              "Where the server logs (FILE or DBMS).",
              "Logging", SOURCE_SERVER_PROPERTIES, "string", "DBMS", false, true, VISIBILITY_ADMIN),
          def("logUrl", "Log URL",
              "URL to log to when logTo is FILE (e.g. file:log.xml).",
              "Logging", SOURCE_SERVER_PROPERTIES, "string", "file:log.xml", false, true, VISIBILITY_ADMIN),
          def("objectStoreProperties", "Object store properties",
              "Path to the object-store properties file.",
              "Server", SOURCE_SERVER_PROPERTIES, "path", "rxconfig/Server/objectstore.properties",
              false, true, VISIBILITY_DEVELOPER),
          // --- server.properties: behavior switches ---
          def("communities_enabled", "Communities enabled",
              "yes enables communities by default at install.",
              "Server", SOURCE_SERVER_PROPERTIES, "boolean", "no", false, true, VISIBILITY_ADMIN),
          def("requireUniqueFieldNames", "Require unique field names",
              "Require all field/fieldset names in a content editor to be unique.",
              "Server", SOURCE_SERVER_PROPERTIES, "boolean", "true", false, true, VISIBILITY_ADMIN),
          def("forceSockets", "Force sockets",
              "Disable IIS-plugin shared-memory classes (multi-server safety).",
              "Server", SOURCE_SERVER_PROPERTIES, "boolean", "true", false, true, VISIBILITY_ADMIN),
          def("allowXslEncodingMods", "Allow XSL encoding mods",
              "Allow character encodings to be modified in XSL stylesheets.",
              "Server", SOURCE_SERVER_PROPERTIES, "boolean", "true", false, false, VISIBILITY_DEVELOPER),
          def("fileCopyBufferSize", "File copy buffer size (bytes)",
              "Default buffer size in bytes when copying files during publishing.",
              "Publishing", SOURCE_SERVER_PROPERTIES, "integer", "10448576", false, false,
              VISIBILITY_DEVELOPER),
          // --- server.properties: security / proxy / TLS ---
          def("requireHTTPS", "Require HTTPS",
              "Require HTTPS for CMS access.",
              "Security", SOURCE_SERVER_PROPERTIES, "boolean", "false", false, true, VISIBILITY_ADMIN),
          def("disableCrossSiteRequestForgeryCheck", "Disable CSRF check",
              "Disables the cross-site request forgery check when true (not recommended).",
              "Security", SOURCE_SERVER_PROPERTIES, "boolean", "false", false, true, VISIBILITY_ADMIN),
          def("enabledCiphers", "Enabled TLS ciphers",
              "Comma-separated TLS cipher suites enabled on the connector.",
              "Security", SOURCE_SERVER_PROPERTIES, "list", null, false, true, VISIBILITY_ADMIN),
          def("requestBehindProxy", "Request behind proxy",
              "True when the CMS sits behind a reverse proxy.",
              "Server", SOURCE_SERVER_PROPERTIES, "boolean", "false", false, true, VISIBILITY_ADMIN),
          def("proxyScheme", "Proxy scheme",
              "URL scheme of the fronting proxy (http/https).",
              "Server", SOURCE_SERVER_PROPERTIES, "string", "http", false, true, VISIBILITY_ADMIN),
          def("proxyPort", "Proxy port",
              "Port of the fronting proxy.",
              "Server", SOURCE_SERVER_PROPERTIES, "integer", "9992", false, true, VISIBILITY_ADMIN),
          // --- server.properties: auth mail (secret-bearing) ---
          def("auth.mail.password", "Auth mail password",
              "SMTP password for transactional auth mail. Always masked; never returned raw.",
              "Security", SOURCE_SERVER_PROPERTIES, "string", "", true, true, VISIBILITY_ADMIN),
          def("auth.mail.host", "Auth mail host",
              "SMTP host for transactional auth mail.",
              "Security", SOURCE_SERVER_PROPERTIES, "string", "", false, true, VISIBILITY_ADMIN),
          def("auth.mail.port", "Auth mail port",
              "SMTP port for transactional auth mail.",
              "Security", SOURCE_SERVER_PROPERTIES, "integer", "587", false, true, VISIBILITY_ADMIN),
          def("auth.password.minLength", "Password minimum length",
              "Minimum length enforced for account passwords.",
              "Security", SOURCE_SERVER_PROPERTIES, "integer", "12", false, false, VISIBILITY_ADMIN),
          // --- server.properties: CORS / proxy / cookie (#9067 live keys) ---
          def("allowedOrigins", "Allowed CORS origins",
              "Comma-separated origins allowed for cross-origin requests (CORS); * allows any origin. Must not include * when allowCredentials is true.",
              "Security", SOURCE_SERVER_PROPERTIES, "list", "*", false, true, VISIBILITY_ADMIN),
          def("allowedMethods", "Allowed CORS methods",
              "Comma-separated HTTP methods allowed for cross-origin requests (CORS).",
              "Security", SOURCE_SERVER_PROPERTIES, "list", "GET,POST,OPTIONS,HEAD,PUT,DELETE,PATCH",
              false, true, VISIBILITY_ADMIN),
          def("allowCredentials", "Allow CORS credentials",
              "True allows credentialed cross-origin requests; must be false when allowedOrigins is *. Accepts true or false only.",
              "Security", SOURCE_SERVER_PROPERTIES, "boolean", "false", false, true, VISIBILITY_ADMIN),
          def("sameSiteCookieMode", "SameSite cookie mode",
              "SameSite mode for the session cookie: None, Strict, or Lax (None requires HTTPS).",
              "Security", SOURCE_SERVER_PROPERTIES, "string", "Lax", false, false, VISIBILITY_ADMIN),
          def("proxyProtocol", "Proxy protocol",
              "URL scheme (http/https) of the fronting proxy when the CMS sits behind a proxy; unset when not proxied.",
              "Server", SOURCE_SERVER_PROPERTIES, "string", null, false, false, VISIBILITY_ADMIN),
          def("publicCmsHostname", "Public CMS hostname",
              "Public host name used when generating CMS links (proxy host name when behind a proxy).",
              "Server", SOURCE_SERVER_PROPERTIES, "string", "", false, false, VISIBILITY_ADMIN),
          def("auth.publicBaseUrl", "Auth public base URL",
              "Public base URL (including request root) used to build auth, recovery, and passkey links.",
              "Security", SOURCE_SERVER_PROPERTIES, "string", "", false, false, VISIBILITY_ADMIN),
          // --- server.properties: security / permissions behavior (#9067 live keys) ---
          def("disableFolderItemSecurity", "Disable folder item security",
              "True disables folder-level item security checks for the current user.",
              "Security", SOURCE_SERVER_PROPERTIES, "boolean", "false", false, false, VISIBILITY_ADMIN),
          def("folderSecurityOverridesWorkflowSecurity", "Folder security overrides workflow security",
              "True forces folder permissions to override workflow assignee/admin permissions.",
              "Security", SOURCE_SERVER_PROPERTIES, "boolean", "true", false, false, VISIBILITY_ADMIN),
          def("loginAutoComplete", "Login autocomplete",
              "on allows the browser to offer to save login credentials; off suppresses the prompt.",
              "Security", SOURCE_SERVER_PROPERTIES, "string", "off", false, false, VISIBILITY_ADMIN),
          def("allowItemValidationOnPublicItems", "Allow item validation on public items",
              "True allows item validation for public items during workflow transitions.",
              "Security", SOURCE_SERVER_PROPERTIES, "boolean", "false", false, false, VISIBILITY_ADMIN),
          // --- server.properties: search / diagnostics (#9067 live keys) ---
          def("maxIndexWriterRamBeforeFlush", "Max index writer RAM before flush (bytes)",
              "RAM threshold in bytes at which the Lucene index writer flushes; unset applies no RAM threshold.",
              "Search", SOURCE_SERVER_PROPERTIES, "integer", null, false, false, VISIBILITY_DEVELOPER),
          def("enableDebugTools", "Enable debug tools",
              "True exposes server debug/test tooling pages; keep disabled in production.",
              "Diagnostics", SOURCE_SERVER_PROPERTIES, "boolean", "false", false, false, VISIBILITY_DEVELOPER),
          def("enableEstimateStatistics", "Enable estimate statistics",
              "True uses estimated table statistics instead of querying live table/view statistics.",
              "Diagnostics", SOURCE_SERVER_PROPERTIES, "boolean", "true", false, false, VISIBILITY_DEVELOPER),
          def("enablePagination", "Enable pagination",
              "True loads all content assets in one response; false applies the asset pagination rule.",
              "Diagnostics", SOURCE_SERVER_PROPERTIES, "boolean", "false", false, false, VISIBILITY_DEVELOPER),
          def("domain", "Domain suffix",
              "Domain suffix appended to the server host name for fully-qualified host names; unset when not used.",
              "Server", SOURCE_SERVER_PROPERTIES, "string", null, false, false, VISIBILITY_DEVELOPER),
          // --- server.properties: auth mail (#9119 live keys; read live per send, no restart) ---
          def("auth.mail.username", "Auth mail username",
              "SMTP username for transactional auth mail.",
              "Security", SOURCE_SERVER_PROPERTIES, "string", "", false, false, VISIBILITY_ADMIN),
          def("auth.mail.from", "Auth mail sender address",
              "Sender (envelope From) address for transactional auth mail.",
              "Security", SOURCE_SERVER_PROPERTIES, "string", "", false, false, VISIBILITY_ADMIN),
          def("auth.mail.fromName", "Auth mail sender name",
              "Display name paired with the auth mail sender address.",
              "Security", SOURCE_SERVER_PROPERTIES, "string", "Percussion CMS", false, false, VISIBILITY_ADMIN),
          def("auth.mail.startTls", "Auth mail STARTTLS",
              "True enables STARTTLS for the auth mail SMTP connection.",
              "Security", SOURCE_SERVER_PROPERTIES, "boolean", "true", false, false, VISIBILITY_ADMIN),
          def("auth.mail.startTlsRequired", "Auth mail STARTTLS required",
              "True fails auth mail when the SMTP server does not offer STARTTLS.",
              "Security", SOURCE_SERVER_PROPERTIES, "boolean", "true", false, false, VISIBILITY_ADMIN),
          def("auth.mail.ssl", "Auth mail SSL",
              "True uses implicit SSL for the auth mail SMTP connection.",
              "Security", SOURCE_SERVER_PROPERTIES, "boolean", "false", false, false, VISIBILITY_ADMIN),
          def("auth.mail.sslCheckServerIdentity", "Auth mail SSL identity check",
              "True verifies the SMTP server certificate identity for auth mail.",
              "Security", SOURCE_SERVER_PROPERTIES, "boolean", "true", false, false, VISIBILITY_ADMIN),
          def("auth.mail.connectTimeoutMs", "Auth mail connect timeout (ms)",
              "Milliseconds to wait for the SMTP connection for auth mail; must be positive.",
              "Security", SOURCE_SERVER_PROPERTIES, "integer", "10000", false, false, VISIBILITY_ADMIN),
          def("auth.mail.socketTimeoutMs", "Auth mail socket timeout (ms)",
              "Milliseconds to wait for SMTP socket reads for auth mail; must be positive.",
              "Security", SOURCE_SERVER_PROPERTIES, "integer", "10000", false, false, VISIBILITY_ADMIN),
          def("auth.mail.fallbackWorkflowSmtp", "Auth mail workflow SMTP fallback",
              "True lets workflow mail fall back to the auth mail SMTP settings when workflow SMTP is unconfigured.",
              "Security", SOURCE_SERVER_PROPERTIES, "boolean", "true", false, false, VISIBILITY_ADMIN),
          // --- server.properties: auth directory/email (#9119) ---
          def("auth.directory.trustEmailVerified", "Trust directory-verified email",
              "True trusts directory (identity provider) email verification for account provisioning and linking.",
              "Security", SOURCE_SERVER_PROPERTIES, "boolean", "false", false, false, VISIBILITY_ADMIN),
          def("auth.email.required", "Email address required",
              "True requires an email address for local accounts.",
              "Security", SOURCE_SERVER_PROPERTIES, "boolean", "true", false, false, VISIBILITY_ADMIN),
          def("auth.email.uniqueForRecovery", "Unique email for recovery",
              "True requires email addresses to be unique for account-recovery lookups.",
              "Security", SOURCE_SERVER_PROPERTIES, "boolean", "false", false, false, VISIBILITY_ADMIN),
          // --- server.properties: auth MFA (#9119; read live per sign-in, no restart) ---
          def("auth.mfa.mode", "MFA mode",
              "Second-factor policy: off/disabled, optional, cohort (see required cohorts), or required.",
              "Security", SOURCE_SERVER_PROPERTIES, "string", "optional", false, false, VISIBILITY_ADMIN),
          def("auth.mfa.requiredCohorts", "MFA required cohorts",
              "Comma-separated role/cohort names for which MFA is required when the MFA mode is cohort.",
              "Security", SOURCE_SERVER_PROPERTIES, "list", "", false, false, VISIBILITY_ADMIN),
          def("auth.mfa.issuer", "MFA issuer name",
              "Issuer label shown in authenticator apps during TOTP enrollment.",
              "Security", SOURCE_SERVER_PROPERTIES, "string", "Percussion CMS", false, false, VISIBILITY_ADMIN),
          def("auth.mfa.totpAllowedDriftSteps", "TOTP allowed drift steps",
              "TOTP time steps of clock drift tolerated when verifying codes; 0 is strictest.",
              "Security", SOURCE_SERVER_PROPERTIES, "integer", "1", false, false, VISIBILITY_ADMIN),
          def("auth.mfa.maxFailedAttempts", "MFA max failed attempts",
              "Failed MFA attempts allowed before lockout; must be at least 1.",
              "Security", SOURCE_SERVER_PROPERTIES, "integer", "5", false, false, VISIBILITY_ADMIN),
          def("auth.mfa.lockoutMinutes", "MFA lockout minutes",
              "Minutes an account stays locked after exceeding the MFA failed-attempt limit.",
              "Security", SOURCE_SERVER_PROPERTIES, "integer", "15", false, false, VISIBILITY_ADMIN),
          def("auth.mfa.challengeTtlMinutes", "MFA challenge TTL (minutes)",
              "Minutes a pending MFA challenge stays valid; must be at least 1.",
              "Security", SOURCE_SERVER_PROPERTIES, "integer", "10", false, false, VISIBILITY_ADMIN),
          def("auth.mfa.stepUpWindowMinutes", "MFA step-up window (minutes)",
              "Minutes a verified MFA step-up stays valid before re-verification is required.",
              "Security", SOURCE_SERVER_PROPERTIES, "integer", "5", false, false, VISIBILITY_ADMIN),
          def("auth.mfa.rememberDeviceDays", "MFA trusted device days",
              "Days a trusted device may skip the MFA challenge after password sign-in (#9320);"
                  + " 0 disables trusted devices (default), maximum 90.",
              "Security", SOURCE_SERVER_PROPERTIES, "integer", "0", false, false, VISIBILITY_ADMIN),
          // --- server.properties: auth token lifetimes (#9119) ---
          def("auth.token.adminBreakGlassTtlMinutes", "Admin break-glass token TTL (minutes)",
              "Minutes an admin break-glass sign-in token stays valid; must be at least 1.",
              "Security", SOURCE_SERVER_PROPERTIES, "integer", "60", false, false, VISIBILITY_ADMIN),
          def("auth.token.emailVerifyTtlMinutes", "Email verify token TTL (minutes)",
              "Minutes an email-verification token stays valid; must be at least 1.",
              "Security", SOURCE_SERVER_PROPERTIES, "integer", "30", false, false, VISIBILITY_ADMIN),
          def("auth.token.passwordResetTtlMinutes", "Password reset token TTL (minutes)",
              "Minutes a password-reset token stays valid; must be at least 1.",
              "Security", SOURCE_SERVER_PROPERTIES, "integer", "20", false, false, VISIBILITY_ADMIN),
          // --- server.properties: auth rate limits (#9119) ---
          def("auth.rateLimit.forgotUsernamePerIpPerHour", "Forgot-username limit per IP per hour",
              "Maximum forgot-username requests per source IP per hour; must be at least 1.",
              "Security", SOURCE_SERVER_PROPERTIES, "integer", "15", false, false, VISIBILITY_ADMIN),
          def("auth.rateLimit.forgotUsernamePerEmailPerHour", "Forgot-username limit per email per hour",
              "Maximum forgot-username requests per email address per hour; must be at least 1.",
              "Security", SOURCE_SERVER_PROPERTIES, "integer", "5", false, false, VISIBILITY_ADMIN),
          def("auth.rateLimit.emailVerifyResendPerUserPerHour", "Email-verify resend limit per user per hour",
              "Maximum email-verification resends per user per hour; must be at least 1.",
              "Security", SOURCE_SERVER_PROPERTIES, "integer", "5", false, false, VISIBILITY_ADMIN),
          def("auth.rateLimit.mfaVerifyPerIpPerMinute", "MFA verify limit per IP per minute",
              "Maximum MFA verification attempts per source IP per minute; must be at least 1.",
              "Security", SOURCE_SERVER_PROPERTIES, "integer", "20", false, false, VISIBILITY_ADMIN),
          def("auth.rateLimit.mfaVerifyPerUserPerMinute", "MFA verify limit per user per minute",
              "Maximum MFA verification attempts per user per minute; must be at least 1.",
              "Security", SOURCE_SERVER_PROPERTIES, "integer", "10", false, false, VISIBILITY_ADMIN),
          def("auth.rateLimit.passwordResetPerIpPerHour", "Password-reset limit per IP per hour",
              "Maximum password-reset requests per source IP per hour; must be at least 1.",
              "Security", SOURCE_SERVER_PROPERTIES, "integer", "15", false, false, VISIBILITY_ADMIN),
          def("auth.rateLimit.passwordResetPerAccountPerHour", "Password-reset limit per account per hour",
              "Maximum password-reset requests per account per hour; must be at least 1.",
              "Security", SOURCE_SERVER_PROPERTIES, "integer", "5", false, false, VISIBILITY_ADMIN),
          // --- server.properties: SCIM rate limits (#9708) ---
          def("auth.scim.rateLimit.failedAuthPerIpPerMinute", "SCIM failed-auth limit per IP per minute",
              "Maximum failed SCIM bearer authentication attempts per source IP per minute"
                  + " (HTTP 429 + Retry-After above threshold); must be at least 1.",
              "Security", SOURCE_SERVER_PROPERTIES, "integer", "20", false, false, VISIBILITY_ADMIN),
          def("auth.scim.rateLimit.requestsPerTokenPerMinute", "SCIM request limit per token per minute",
              "Maximum valid SCIM bearer requests per token per minute"
                  + " (HTTP 429 + Retry-After above threshold); must be at least 1.",
              "Security", SOURCE_SERVER_PROPERTIES, "integer", "600", false, false, VISIBILITY_ADMIN),
          def("auth.scim.rateLimit.bulkPerTokenPerMinute", "SCIM bulk limit per token per minute",
              "Maximum valid POST /scim/v2/Bulk requests per token per minute"
                  + " (HTTP 429 + Retry-After above threshold); must be at least 1.",
              "Security", SOURCE_SERVER_PROPERTIES, "integer", "60", false, false, VISIBILITY_ADMIN),
          // --- server.properties: auth housekeeping (#9842; read live per tick, no restart) ---
          def("auth.housekeeping.enabled", "Auth housekeeping enabled",
              "True runs the scheduled background purge of expired auth tokens, login"
                  + " transactions, trusted devices, and SSO state rows (#9842).",
              "Security", SOURCE_SERVER_PROPERTIES, "boolean", "true", false, false, VISIBILITY_ADMIN),
          def("auth.housekeeping.intervalMinutes", "Auth housekeeping interval (minutes)",
              "Minutes between background expired-row housekeeping purges; must be between 1 and"
                  + " 1440 minutes.",
              "Security", SOURCE_SERVER_PROPERTIES, "integer", "60", false, false, VISIBILITY_ADMIN),
          // --- server.properties: configuration catalog audit retention (#9839; read live, no restart) ---
          def("configCatalog.audit.maxEntries", "Configuration audit max retained entries",
              "Newest configuration-change audit records retained in configuration-catalog-audit.jsonl; older records rotate into the bounded archive on append. Must be between 1 and "
                  + ConfigurationCatalogAuditStore.MAX_ENTRIES_CEILING + ".",
              "Logging", SOURCE_SERVER_PROPERTIES, "integer", "2000", false, false, VISIBILITY_ADMIN),
          def("configCatalog.audit.maxAgeDays", "Configuration audit max age (days)",
              "Audit records older than this many days are pruned (rotated) on append; 0 disables age-based pruning. Must be between 0 and "
                  + ConfigurationCatalogAuditStore.MAX_AGE_DAYS_CEILING + ".",
              "Logging", SOURCE_SERVER_PROPERTIES, "integer", "0", false, false, VISIBILITY_ADMIN),
          def("configCatalog.audit.rotatedMaxEntries", "Configuration audit rotated archive max entries",
              "Newest pruned audit records kept in the bounded rotated archive (configuration-catalog-audit-rotated.jsonl); 0 disables rotation (pruned records are counted, not archived). Must be between 0 and "
                  + ConfigurationCatalogAuditStore.MAX_ENTRIES_CEILING + ".",
              "Logging", SOURCE_SERVER_PROPERTIES, "integer", "2000", false, false, VISIBILITY_ADMIN),
          // --- server.properties: SSO endpoint rate limits (#9841) ---
          def("auth.sso.rateLimit.requestsPerIpPerMinute",
              "SSO request limit per IP per minute",
              "Maximum OIDC and SAML SSO servlet requests per source IP per minute"
                  + " (HTTP 429 + Retry-After above threshold); must be at least 1.",
              "Security", SOURCE_SERVER_PROPERTIES, "integer", "60", false, false, VISIBILITY_ADMIN),
          def("auth.sso.rateLimit.loginPerProviderPerMinute",
              "SSO handshake limit per provider per minute",
              "Maximum OIDC login/callback and SAML login/ACS handshake requests per provider per"
                  + " minute (HTTP 429 + Retry-After above threshold); must be at least 1.",
              "Security", SOURCE_SERVER_PROPERTIES, "integer", "120", false, false,
              VISIBILITY_ADMIN),
          def("auth.sso.rateLimit.trustedProxies",
              "SSO rate-limit trusted proxies",
              "Comma-separated IP addresses or CIDR blocks of trusted reverse proxies used to"
                  + " resolve the SSO client address right-to-left from X-Forwarded-For; empty"
                  + " uses the right-most X-Forwarded-For hop when requestBehindProxy=true.",
              "Security", SOURCE_SERVER_PROPERTIES, "list", "", false, false, VISIBILITY_ADMIN),
          // --- server.properties: auth WebAuthn + SSO break-glass override (#9119) ---
          def("auth.webauthn.rpId", "WebAuthn relying party ID",
              "Explicit WebAuthn RP ID; empty derives it from the public base URL or the request host.",
              "Security", SOURCE_SERVER_PROPERTIES, "string", "", false, false, VISIBILITY_ADMIN),
          def("auth.webauthn.rpName", "WebAuthn relying party name",
              "Display name presented during passkey registration and sign-in.",
              "Security", SOURCE_SERVER_PROPERTIES, "string", "Percussion CMS", false, false, VISIBILITY_ADMIN),
          def("auth.webauthn.allowedOrigins", "WebAuthn allowed origins",
              "Comma-separated origins allowed for passkey (WebAuthn) ceremonies.",
              "Security", SOURCE_SERVER_PROPERTIES, "list", "", false, false, VISIBILITY_ADMIN),
          def("auth.webauthn.userVerification", "WebAuthn user verification",
              "required, preferred, or discouraged user-verification requirement for passkeys.",
              "Security", SOURCE_SERVER_PROPERTIES, "string", "preferred", false, false, VISIBILITY_ADMIN),
          def("auth.webauthn.attestation", "WebAuthn attestation",
              "Attestation conveyance requested at passkey registration: none (default) or direct; direct registrations must return a non-none attestation statement.",
              "Security", SOURCE_SERVER_PROPERTIES, "string", "none", false, false, VISIBILITY_ADMIN),
          def("auth.webauthn.allowedAaguids", "WebAuthn allowed authenticator AAGUIDs",
              "Comma-separated authenticator AAGUID UUIDs permitted to register passkeys; empty allows any authenticator. A blocklist match always wins.",
              "Security", SOURCE_SERVER_PROPERTIES, "list", "", false, false, VISIBILITY_ADMIN),
          def("auth.webauthn.blockedAaguids", "WebAuthn blocked authenticator AAGUIDs",
              "Comma-separated authenticator AAGUID UUIDs denied at passkey registration, even when also allowlisted; empty blocks none.",
              "Security", SOURCE_SERVER_PROPERTIES, "list", "", false, false, VISIBILITY_ADMIN),
          def("auth.webauthn.trustAnchors.keystorePath", "WebAuthn attestation trust-anchor keystore path",
              "Path to a JKS/PKCS12 keystore containing manufacturer attestation root CA certificates used for direct/AAGUID certificate-chain trust; empty disables keystore trust anchors.",
              "Security", SOURCE_SERVER_PROPERTIES, "string", "", false, false, VISIBILITY_ADMIN),
          def("auth.webauthn.trustAnchors.keystorePassword", "WebAuthn trust-anchor keystore password",
              "Password for the WebAuthn attestation trust-anchor keystore.",
              "Security", SOURCE_SERVER_PROPERTIES, "string", "", true, false, VISIBILITY_ADMIN),
          def("auth.webauthn.trustAnchors.keystoreType", "WebAuthn trust-anchor keystore type",
              "Keystore format for the WebAuthn attestation trust-anchor keystore: JKS (default) or PKCS12.",
              "Security", SOURCE_SERVER_PROPERTIES, "string", "JKS", false, false, VISIBILITY_ADMIN),
          def("auth.webauthn.trustAnchors.mdsMetadataUrl", "WebAuthn MDS metadata URL",
              "Optional https:// URL of a FIDO Metadata Service (MDS) metadata BLOB used for AAGUID-scoped attestation trust anchors; empty disables MDS fetching.",
              "Security", SOURCE_SERVER_PROPERTIES, "string", "", false, false, VISIBILITY_ADMIN),
          def("auth.webauthn.trustAnchors.mdsRootCertificatePath", "WebAuthn MDS root certificate path",
              "Path to the PEM/DER root certificate that verifies the FIDO MDS metadata BLOB signing chain; required when mdsMetadataUrl is set.",
              "Security", SOURCE_SERVER_PROPERTIES, "string", "", false, false, VISIBILITY_ADMIN),
          def("auth.webauthn.trustAnchors.mdsCacheMinutes", "WebAuthn MDS metadata cache (minutes)",
              "Minutes fetched FIDO MDS metadata anchors are cached in memory before re-fetching (1 to 10080).",
              "Security", SOURCE_SERVER_PROPERTIES, "integer", "1440", false, false, VISIBILITY_ADMIN),
          def("auth.sso.breakGlassLocalAdminEnabled", "Break-glass local admin override",
              "Emergency override of the per-provider break-glass flags: true/false wins over every provider flag, empty defers to the provider flags (stored default true).",
              "Security", SOURCE_SERVER_PROPERTIES, "boolean", null, false, false, VISIBILITY_ADMIN),
          // --- server.properties: HTTP security headers (#9119; cached by PSSecurityUtility at startup) ---
          def("allowedHeaders", "Allowed CORS headers",
              "Comma-separated request headers allowed for cross-origin requests (CORS).",
              "Security", SOURCE_SERVER_PROPERTIES, "list", "Content-Type, Access-Control-Allow-Origin, Access-Control-Allow-Headers, Authorization, X-Requested-With, X-UA-Compatible, OWASP-CSRFTOKEN,User-Agent", false, true, VISIBILITY_ADMIN),
          def("requireContentSecurityPolicy", "Require Content-Security-Policy header",
              "True adds the Content-Security-Policy header to responses.",
              "Security", SOURCE_SERVER_PROPERTIES, "boolean", "true", false, true, VISIBILITY_ADMIN),
          def("contentSecurityPolicy", "Content-Security-Policy value",
              "Content-Security-Policy header value sent when the CSP header is required.",
              "Security", SOURCE_SERVER_PROPERTIES, "string", "default-src * data: http: https: *.percussion.com *.percussion.marketing *.percussion.services blob:;object-src * 'self' data: blob: http: https: 'unsafe-inline' 'unsafe-eval'; img-src * 'self' data: blob: http: https: 'unsafe-inline' 'unsafe-eval'; font-src * 'unsafe-inline' 'unsafe-eval' data: blob:; script-src * 'unsafe-inline' 'unsafe-eval' *.siteimprove.net data: blob:; style-src * 'unsafe-inline' 'unsafe-eval' data: blob:; frame-src * 'self' data: blob: https: http: *.percussion.com *.percussion.marketing *.percussion.services 'unsafe-inline' 'unsafe-eval'; frame-ancestors * 'self'  ;", false, true, VISIBILITY_ADMIN),
          def("requireStrictTransportSecurity", "Require Strict-Transport-Security",
              "True adds the Strict-Transport-Security header to HTTPS responses.",
              "Security", SOURCE_SERVER_PROPERTIES, "boolean", "false", false, true, VISIBILITY_ADMIN),
          def("stricttransportsecuritymaxage", "Strict-Transport-Security max-age (seconds)",
              "max-age value (seconds) of the Strict-Transport-Security header.",
              "Security", SOURCE_SERVER_PROPERTIES, "integer", "300", false, true, VISIBILITY_ADMIN),
          def("requireXContentTypeOptions", "Require X-Content-Type-Options header",
              "True adds the X-Content-Type-Options header to responses.",
              "Security", SOURCE_SERVER_PROPERTIES, "boolean", "true", false, true, VISIBILITY_ADMIN),
          def("xContentTypeOptions", "X-Content-Type-Options value",
              "X-Content-Type-Options header value sent when the header is required.",
              "Security", SOURCE_SERVER_PROPERTIES, "string", "nosniff", false, true, VISIBILITY_ADMIN),
          def("requireXFrameOptions", "Require X-Frame-Options header",
              "True adds the X-Frame-Options header to prevent external framing of server URLs.",
              "Security", SOURCE_SERVER_PROPERTIES, "boolean", "false", false, true, VISIBILITY_ADMIN),
          def("xFrameOptions", "X-Frame-Options value",
              "X-Frame-Options header value (DENY or SAMEORIGIN) sent when the header is required.",
              "Security", SOURCE_SERVER_PROPERTIES, "string", "SAMEORIGIN", false, true, VISIBILITY_ADMIN),
          def("requireXXSSProtection", "Require X-XSS-Protection header",
              "True adds the X-XSS-Protection header to responses.",
              "Security", SOURCE_SERVER_PROPERTIES, "boolean", "true", false, true, VISIBILITY_ADMIN),
          def("xXSSProtection", "X-XSS-Protection value",
              "X-XSS-Protection header value sent when the header is required.",
              "Security", SOURCE_SERVER_PROPERTIES, "string", "1; mode=block", false, true, VISIBILITY_ADMIN),
          def("sendErrorStackToClient", "Send error stack to client",
              "True returns server stack traces in REST error responses; debugging only, keep off in production.",
              "Security", SOURCE_SERVER_PROPERTIES, "boolean", "false", false, true, VISIBILITY_ADMIN),
          // --- server.properties: search / assembly / templates (#9175 remaining keys) ---
          def("inlineSearchUsesContentBrowser", "Inline search uses content browser",
              "True shows the Browse Content Dialog when adding inline links, images, templates, or slot content; false uses the legacy search dialog.",
              "Search", SOURCE_SERVER_PROPERTIES, "boolean", "true", false, false, VISIBILITY_ADMIN),
          def("defaultActiveAssemblyMode", "Default Active Assembly mode",
              "Default Active Assembly display mode: 0 shows icons and borders, 1 hides them.",
              "Assembly", SOURCE_SERVER_PROPERTIES, "integer", "1", false, false, VISIBILITY_ADMIN),
          def("notificationUrlTarget", "Notification URL target",
              "Action Panel dispatch target for notification links: actionPanel (default when blank) or activeAssembly.",
              "Assembly", SOURCE_SERVER_PROPERTIES, "string", "activeAssembly", false, false,
              VISIBILITY_ADMIN),
          def("allowTrueInlineTemplates", "Allow true inline templates",
              "True stops wrapping inline templates in special div tags and applies the special attributes to the template root element instead.",
              "Assembly", SOURCE_SERVER_PROPERTIES, "boolean", "false", false, false, VISIBILITY_ADMIN),
          def("useXMLAssemblerCache", "Use XML Assembler cache",
              "True enables the legacy XML Assembler cache (XML Application page templates only, not Velocity); read at cache startup.",
              "Cache", SOURCE_SERVER_PROPERTIES, "boolean", "false", false, true, VISIBILITY_DEVELOPER),
          def("noCacheTemplates", "No-cache templates",
              "Comma-separated template names that are never cached (* means no templates are cached; blank caches all templates).",
              "Cache", SOURCE_SERVER_PROPERTIES, "list", "", false, false, VISIBILITY_DEVELOPER),
          def("MAX_SUMMARY_CACHE_SIZE", "Max summary cache size",
              "Summary item query size limit for the summary cache; -1 or 0 means unlimited (shipped 10000).",
              "Cache", SOURCE_SERVER_PROPERTIES, "integer", "10000", false, true, VISIBILITY_DEVELOPER),
          // --- server.properties: publishing / links (#9175) ---
          def("pubLogArchiveLocation", "Publishing log archive location",
              "Directory for archived publishing log files; blank uses the default publogs.war location relative to the Rhythmyx directory.",
              "Publishing", SOURCE_SERVER_PROPERTIES, "string", "", false, true, VISIBILITY_ADMIN),
          def("publishNonPageMetadata", "Publish non-page metadata",
              "True lets internal templates set $sys.metadata to send metadata for non-page items to the DTS metadata service.",
              "Publishing", SOURCE_SERVER_PROPERTIES, "boolean", "true", false, false, VISIBILITY_ADMIN),
          def("optimizePublishWithChecksum", "Optimize publish with checksum",
              "True compares file checksums with remote S3 objects during publishing and skips uploading unchanged objects.",
              "Publishing", SOURCE_SERVER_PROPERTIES, "boolean", "false", false, false, VISIBILITY_ADMIN),
          def("brokenManagedLinkBehavior", "Broken managed link behavior",
              "deadLink replaces broken managed links with a dead-link marker, removeLink removes them, leaveLink leaves them broken.",
              "Publishing", SOURCE_SERVER_PROPERTIES, "string", "deadLink", false, false, VISIBILITY_ADMIN),
          def("allowLinksToOrphans", "Allow links to orphans",
              "True allows links to items that are not in any folder (orphans) without the orphan-relationship error.",
              "Publishing", SOURCE_SERVER_PROPERTIES, "boolean", "true", false, false, VISIBILITY_ADMIN),
          def("AUTO_MANAGE_LOCAL_PATHS", "Auto-manage local paths",
              "True processes image src and anchor href values on save: local links become managed links.",
              "Publishing", SOURCE_SERVER_PROPERTIES, "boolean", "true", false, false, VISIBILITY_ADMIN),
          def("disableHTMLCleaningExtensions", "Disable HTML cleaning extensions",
              "True disables the HTML cleaning extensions when content is saved.",
              "Server", SOURCE_SERVER_PROPERTIES, "boolean", "false", false, false, VISIBILITY_ADMIN),
          // --- server.properties: import / catalog (#9175) ---
          def("catalogPageMax", "Catalog page max",
              "Maximum number of pages cataloged for a site during import cataloging; -1 means no limit.",
              "Import", SOURCE_SERVER_PROPERTIES, "integer", "-1", false, false, VISIBILITY_ADMIN),
          def("importPageMax", "Import page max",
              "Maximum number of pages imported for a site; -1 means no limit. Existing import queues cache this limit, so changes apply on restart.",
              "Import", SOURCE_SERVER_PROPERTIES, "integer", "-1", false, true, VISIBILITY_ADMIN),
          def("importTimeOut", "Import timeout (seconds)",
              "Connect and retrieve timeout per connection, in seconds, when importing content; 0 applies no timeout.",
              "Import", SOURCE_SERVER_PROPERTIES, "integer", "30", false, false, VISIBILITY_ADMIN),
          // --- server.properties: licensing / widgets / session (#9175) ---
          def("CLOUD_LICENSES_URL", "Cloud licenses URL",
              "Cloud license server URL that provides module licenses and verifies module licenses.",
              "Licensing", SOURCE_SERVER_PROPERTIES, "string", "https://licensing.percussion.com", false,
              false, VISIBILITY_ADMIN),
          def("isWidgetBuilderActive", "Widget builder active",
              "True makes the Widget Builder active for this instance.",
              "Server", SOURCE_SERVER_PROPERTIES, "boolean", "true", false, false, VISIBILITY_ADMIN),
          def("clientSessionWarning", "Client session warning (minutes)",
              "Minutes before session timeout at which the user is warned that the session will timeout.",
              "Session", SOURCE_SERVER_PROPERTIES, "integer", "5", false, false, VISIBILITY_ADMIN),
          def("maxUsersAllowed", "Max users allowed",
              "Maximum number of users that can log in to the CMS at the same time; 0 means unlimited.",
              "Session", SOURCE_SERVER_PROPERTIES, "integer", "0", false, false, VISIBILITY_ADMIN),
          // --- server.properties: cache-control headers (#9175; cached by PSSecurityUtility) ---
          def("cacheControlRequired", "Require Cache-Control header",
              "True adds the Cache-Control header to responses.",
              "Security", SOURCE_SERVER_PROPERTIES, "boolean", "true", false, true, VISIBILITY_ADMIN),
          def("cacheControl", "Cache-Control header value",
              "Cache-Control header value sent when the header is required.",
              "Security", SOURCE_SERVER_PROPERTIES, "string",
              "no-cache='Set-Cookie, Set-Cookie2',must-revalidate", false, true, VISIBILITY_ADMIN),
          // --- server.properties: audit logging + secure key rotation (#9175; read at startup) ---
          def("enableAuditLogging", "Enable audit logging",
              "True enables audit logging of instrumented system events.",
              "Logging", SOURCE_SERVER_PROPERTIES, "boolean", "true", false, true, VISIBILITY_ADMIN),
          def("auditLogConfigurationFile", "Audit log configuration file",
              "Location (file name) of the audit log configuration file.",
              "Logging", SOURCE_SERVER_PROPERTIES, "string", "perc-auditlog.properties", false, true,
              VISIBILITY_ADMIN),
          def("systemAuditLogRetentionDays", "System audit log retention (days)",
              "Days to keep system audit log rows; must be 0 or greater. 0 keeps rows indefinitely (disables automatic deletion); values above 3650 are capped at 3650 by the retention job.",
              "Logging", SOURCE_SERVER_PROPERTIES, "integer", "365", false, true, VISIBILITY_ADMIN),
          def("systemAuditLogSeedIfEmpty", "Seed system audit log if empty",
              "True seeds clearly labeled demo audit rows when the system audit log table is empty at startup (QA aid; set false in production).",
              "Logging", SOURCE_SERVER_PROPERTIES, "boolean", "true", false, true, VISIBILITY_ADMIN),
          def("secureKeyRotationTime", "Secure key rotation time (days)",
              "Days after which the system secure key is rotated; 0 rotates as soon as Jetty starts (trial phase).",
              "Security", SOURCE_SERVER_PROPERTIES, "integer", "0", false, true, VISIBILITY_ADMIN),
          // --- server.properties: images / thumbnails / avatars (#9175) ---
          def("imageThumbnailWidth", "Image thumbnail width (px)",
              "Width in pixels of generated thumbnail images.",
              "Server", SOURCE_SERVER_PROPERTIES, "integer", "50", false, false, VISIBILITY_DEVELOPER),
          def("screenshotCommandLine", "Screenshot command line",
              "Screen-capture command template with @@file@@ and @@url@@ tokens (e.g. a headless Chromium screenshot invocation); blank disables screen capture.",
              "Diagnostics", SOURCE_SERVER_PROPERTIES, "string", "", false, true, VISIBILITY_DEVELOPER),
          def("allowExternalAvatarFetch", "Allow external avatar fetch",
              "True allows fetching external (Gravatar) avatars; when false users without an uploaded avatar get accessible initials instead. Restart required after changing.",
              "Security", SOURCE_SERVER_PROPERTIES, "boolean", "true", false, true, VISIBILITY_ADMIN),
          def("assignmentTypeCalculationFilterCommunityRoles", "Filter assignment community roles",
              "True filters the communities considered during assignment-type calculation by the item community roles (not applied for workflow Admins; defaults true when unspecified).",
              "Security", SOURCE_SERVER_PROPERTIES, "boolean", "false", false, true, VISIBILITY_ADMIN),
          // --- config.xml ---
          def("requestRoot", "Request root",
              "Web application context / request root from config.xml (e.g. Rhythmyx).",
              "Server", SOURCE_CONFIG_XML, "string", "Rhythmyx", false, true, VISIBILITY_DEVELOPER),
          def("defaultAppName", "Default application",
              "Default XML application served at the root.",
              "Server", SOURCE_CONFIG_XML, "string", "sys_welcome", false, true, VISIBILITY_DEVELOPER),
          def("serverType", "Server type (config.xml)",
              "serverType attribute of PSXServerConfiguration in config.xml.",
              "Server", SOURCE_CONFIG_XML, "string", "Both", false, true, VISIBILITY_DEVELOPER),
          def("installType", "Install type (config.xml)",
              "installType attribute of PSXServerConfiguration in config.xml.",
              "Server", SOURCE_CONFIG_XML, "string", "master", false, true, VISIBILITY_DEVELOPER),
          def("userSessionTimeout", "User session timeout (seconds)",
              "Idle user-session timeout from config.xml Performance settings.",
              "Session", SOURCE_CONFIG_XML, "integer", "1800", false, false, VISIBILITY_ADMIN),
          def("userSessionEnabled", "User sessions enabled",
              "Whether user sessions are enabled in config.xml Performance settings.",
              "Session", SOURCE_CONFIG_XML, "boolean", "yes", false, true, VISIBILITY_ADMIN),
          def("fullTextSearchEnabled", "Full-text search enabled",
              "fullTextSearchEnabled attribute of PSXSearchConfig in config.xml.",
              "Search", SOURCE_CONFIG_XML, "boolean", "yes", false, true, VISIBILITY_DEVELOPER),
          def("maxSearchResult", "Max search results",
              "maxSearchResult attribute of PSXSearchConfig in config.xml; -1 is unlimited.",
              "Search", SOURCE_CONFIG_XML, "integer", "-1", false, false, VISIBILITY_DEVELOPER),
          // --- config.xml: PSXLogger operational logging flags (#9235) ---
          def("psxLogger.logErrors", "Log errors",
              "logErrors attribute of PSXLogger in config.xml; yes logs server errors.",
              "Logging", SOURCE_CONFIG_XML, "boolean", "yes", false, true, VISIBILITY_ADMIN),
          def("psxLogger.logAppStartStop", "Log application start/stop",
              "logAppStartStop attribute of PSXLogger in config.xml; yes logs application startup and shutdown.",
              "Logging", SOURCE_CONFIG_XML, "boolean", "no", false, true, VISIBILITY_ADMIN),
          def("psxLogger.logAppStatistics", "Log application statistics",
              "logAppStatistics attribute of PSXLogger in config.xml; yes logs application statistics at shutdown.",
              "Logging", SOURCE_CONFIG_XML, "boolean", "no", false, true, VISIBILITY_ADMIN),
          def("psxLogger.logBasicUserActivity", "Log basic user activity",
              "logBasicUserActivity attribute of PSXLogger in config.xml; yes logs basic user activity.",
              "Logging", SOURCE_CONFIG_XML, "boolean", "no", false, true, VISIBILITY_ADMIN),
          def("psxLogger.logDetailedUserActivity", "Log detailed user activity",
              "logDetailedUserActivity attribute of PSXLogger in config.xml; yes logs detailed user activity.",
              "Logging", SOURCE_CONFIG_XML, "boolean", "no", false, true, VISIBILITY_ADMIN),
          // --- config.xml: PSXServerCacheSettings (#9235) ---
          def("psxServerCacheSettings.enabled", "Server cache enabled",
              "enabled attribute of PSXServerCacheSettings in config.xml; yes enables server caching.",
              "Cache", SOURCE_CONFIG_XML, "boolean", "yes", false, true, VISIBILITY_ADMIN),
          def("psxServerCacheSettings.maxMemory", "Max cache memory (bytes)",
              "maxMemory attribute of PSXServerCacheSettings in config.xml, in bytes; -1 is unlimited. Cannot be 0 when maxDiskSpace is also 0.",
              "Cache", SOURCE_CONFIG_XML, "long", "104857600", false, true, VISIBILITY_DEVELOPER),
          def("psxServerCacheSettings.maxDiskSpace", "Max cache disk space (bytes)",
              "maxDiskSpace attribute of PSXServerCacheSettings in config.xml, in bytes; -1 is unlimited. Cannot be 0 when maxMemory is also 0.",
              "Cache", SOURCE_CONFIG_XML, "long", "1073741824", false, true, VISIBILITY_DEVELOPER),
          def("psxServerCacheSettings.maxPageSize", "Max cache page size (bytes)",
              "maxPageSize attribute of PSXServerCacheSettings in config.xml, in bytes; -1 is unlimited and 0 is not allowed.",
              "Cache", SOURCE_CONFIG_XML, "long", "256000", false, true, VISIBILITY_DEVELOPER),
          def("psxServerCacheSettings.agingTime", "Cache aging time (minutes)",
              "agingTime attribute of PSXServerCacheSettings in config.xml, in minutes; -1 keeps items indefinitely and 0 is not allowed.",
              "Cache", SOURCE_CONFIG_XML, "long", "-1", false, true, VISIBILITY_DEVELOPER),
          // --- config.xml: PSXSearchConfig operational settings (#9235) ---
          def("psxSearchConfig.adminMaster", "Search admin master",
              "adminMaster attribute of PSXSearchConfig in config.xml; yes makes this server the search master administrator.",
              "Search", SOURCE_CONFIG_XML, "boolean", "yes", false, true, VISIBILITY_ADMIN),
          def("psxSearchConfig.traceEnabled", "Search trace enabled",
              "traceEnabled attribute of PSXSearchConfig in config.xml; yes enables search engine trace logging.",
              "Search", SOURCE_CONFIG_XML, "boolean", "no", false, true, VISIBILITY_DEVELOPER),
          def("psxSearchConfig.indexRootDir", "Search index root directory",
              "indexRootDir Property of PSXSearchConfig in config.xml; directory holding the Lucene indexes (relative to the Rhythmyx root or absolute).",
              "Search", SOURCE_CONFIG_XML, "path", "sys_search/lucene", false, true, VISIBILITY_ADMIN),
          def("psxSearchConfig.synonym_expansion", "Search synonym expansion",
              "synonym_expansion Property of PSXSearchConfig in config.xml; yes expands queries with synonyms before searching.",
              "Search", SOURCE_CONFIG_XML, "boolean", "no", false, true, VISIBILITY_DEVELOPER),
          def("psxSearchConfig.index_on_startup", "Index on startup",
              "index_on_startup Property of PSXSearchConfig in config.xml; yes indexes content at server startup (the server resets it to no once run).",
              "Search", SOURCE_CONFIG_XML, "boolean", "yes", false, true, VISIBILITY_ADMIN),
          // --- config.xml: auth, sandbox, ACL and applet flags (#9235) ---
          def("allowDetailedAuthErrorMsgs", "Allow detailed auth error messages",
              "AllowDetailedAuthErrorMsgs element in config.xml; yes returns details from all attempted security providers instead of a generic failure.",
              "Security", SOURCE_CONFIG_XML, "boolean", "yes", false, true, VISIBILITY_ADMIN),
          def("disableSandboxSecurity", "Disable extension sandbox",
              "DisableSandboxSecurity element in config.xml; y disables the extension sandbox SecurityManager (n keeps it enabled).",
              "Security", SOURCE_CONFIG_XML, "boolean", "y", false, true, VISIBILITY_ADMIN),
          def("psxAcl.multiMembershipBehavior", "ACL multi-membership behavior",
              "multiMembershipBehavior in the PSXAcl element of config.xml: how access is granted when a user matches multiple ACL entries (useMaximumAccess, useMinimumAccess, mergeMaximumAccess, or mergeMinimumAccess).",
              "Security", SOURCE_CONFIG_XML, "string", "mergeMaximumAccess", false, true, VISIBILITY_ADMIN),
          def("cxAppletOptions.selectiveViewRefresh", "Content Explorer selective view refresh",
              "selectiveViewRefresh attribute of CxAppletOptions in config.xml; yes refreshes only the affected view in the legacy Content Explorer applet.",
              "Server", SOURCE_CONFIG_XML, "boolean", "yes", false, true, VISIBILITY_DEVELOPER));

  static boolean isSecret(Definition definition) {
    if (definition.secret()) {
      return true;
    }
    return isSecretKey(definition.key());
  }

  /**
   * Credential-bearing key-name heuristic ({@code password}/{@code pwd}/{@code secret}/{@code
   * credential}/{@code token}/{@code authorization}/{@code api-key}/…, #9314 parity with {@code
   * ReadOnlyConfigDomains}), excluding policy/lifetime knobs that merely mention passwords
   * (including the {@code allowCredentials} toggle). Used for audit values whose
   * catalog definition is not at hand (export re-masking, #9269) so a credential-looking key is
   * masked even without a definition row.
   */
  static boolean isSecretKey(String key) {
    if (key == null) {
      return false;
    }
    if (NON_SECRET_KEY_MARKER.matcher(key).find()) {
      return false;
    }
    return SECRET_KEY_MARKER.matcher(key).find();
  }

  /**
   * Per-JVM HMAC key for optimistic-concurrency tokens (#9794). Random per JVM (never persisted
   * or logged), so a token cannot be used to brute-force a secret offline and a token minted
   * before a restart / by another node simply fails the comparison (409 → reload-and-retry,
   * never a silent overwrite). The plain-value expectation path for non-secret entries does not
   * depend on this key, so cross-node plain expectations still match.
   */
  private static final byte[] CONCURRENCY_TOKEN_KEY = newConcurrencyTokenKey();

  private static byte[] newConcurrencyTokenKey() {
    byte[] key = new byte[32];
    new SecureRandom().nextBytes(key);
    return key;
  }

  /** Effective live value used by {@link #toEntry}: the raw value, else the catalog default. */
  static String effectiveValue(Definition definition, String rawCurrentValue) {
    return rawCurrentValue != null ? rawCurrentValue : definition.defaultValue();
  }

  /**
   * Opaque optimistic-concurrency token for one entry's effective live value (#9794): {@code
   * v1.} + hex HMAC-SHA256(per-JVM key, framed key + effective value). Deterministic within this
   * JVM for an unchanged value and sensitive to every value change, for secrets and non-secrets
   * alike — the token itself is safe to expose on masked entries because the key never leaves
   * the server.
   */
  static String concurrencyToken(Definition definition, String rawCurrentValue) {
    String effective = effectiveValue(definition, rawCurrentValue);
    ByteArrayOutputStream framed = new ByteArrayOutputStream();
    writeFramed(framed, definition.key());
    writeFramed(framed, effective);
    byte[] payload = framed.toByteArray();
    try {
      Mac mac = Mac.getInstance("HmacSHA256");
      mac.init(new SecretKeySpec(CONCURRENCY_TOKEN_KEY.clone(), "HmacSHA256"));
      return "v1." + HexFormat.of().formatHex(mac.doFinal(payload));
    } catch (GeneralSecurityException e) {
      // HmacSHA256 is a required JCA algorithm; this fallback (keyed SHA-256) is unreachable in
      // practice but keeps reads alive rather than failing the whole catalog.
      try {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        digest.update(CONCURRENCY_TOKEN_KEY.clone());
        return "v1." + HexFormat.of().formatHex(digest.digest(payload));
      } catch (GeneralSecurityException fallbackFailure) {
        throw new IllegalStateException("SHA-256 unavailable", fallbackFailure);
      }
    }
  }

  /** Length-prefixed framing (length -1 = {@code null}) so key/value boundaries are unambiguous. */
  private static void writeFramed(ByteArrayOutputStream out, String value) {
    if (value == null) {
      out.write(0xFF);
      out.write(0xFF);
      out.write(0xFF);
      out.write(0xFF);
      return;
    }
    byte[] bytes = value.getBytes(StandardCharsets.UTF_8);
    out.write((bytes.length >>> 24) & 0xFF);
    out.write((bytes.length >>> 16) & 0xFF);
    out.write((bytes.length >>> 8) & 0xFF);
    out.write(bytes.length & 0xFF);
    out.writeBytes(bytes);
  }

  /**
   * Whether a caller-supplied {@code expectedCurrentValue} (#9794) matches the live value: the
   * opaque {@link #concurrencyToken} always matches (compared in constant time); for non-secret
   * entries the exact effective current value also matches. A raw secret value and the {@code
   * ********} mask never match a secret entry — neither distinguishes one secret from another,
   * and accepting them would either leak or void the check.
   */
  static boolean concurrencyExpectationMatches(
      Definition definition, String rawCurrentValue, String expectedCurrentValue) {
    if (expectedCurrentValue == null) {
      return false;
    }
    String token = concurrencyToken(definition, rawCurrentValue);
    if (MessageDigest.isEqual(
        token.getBytes(StandardCharsets.UTF_8),
        expectedCurrentValue.getBytes(StandardCharsets.UTF_8))) {
      return true;
    }
    return !isSecret(definition)
        && Objects.equals(expectedCurrentValue, effectiveValue(definition, rawCurrentValue));
  }

  /** Mask a value for transport: secrets become {@code ********} when present, else null. */
  static String maskValue(String rawValue, boolean secret) {
    if (!secret) {
      return rawValue;
    }
    return StringUtils.isBlank(rawValue) ? null : ConfigurationCatalogEntry.MASKED_VALUE;
  }

  /**
   * Build a wire entry from a definition and its raw live value. Masking happens here — the only
   * place a raw value is touched — so no caller can leak a secret into a DTO.
   */
  static ConfigurationCatalogEntry toEntry(Definition definition, String rawCurrentValue) {
    boolean secret = isSecret(definition);
    ConfigurationCatalogEntry entry = new ConfigurationCatalogEntry();
    entry.setKey(definition.key());
    entry.setDisplayName(definition.displayName());
    entry.setDescription(definition.description());
    entry.setCategory(definition.category());
    entry.setSourceFile(definition.sourceFile());
    entry.setDataType(definition.dataType());
    entry.setDefaultValue(maskValue(definition.defaultValue(), secret));
    entry.setCurrentValue(maskValue(rawCurrentValue, secret));
    entry.setSecret(secret);
    entry.setSecretConfigured(secret ? !StringUtils.isBlank(rawCurrentValue) : null);
    entry.setRestartRequired(definition.restartRequired());
    entry.setVisibility(definition.visibility());
    // Compare raw values internally only; the boolean result cannot leak a secret.
    String effective = effectiveValue(definition, rawCurrentValue);
    entry.setModifiedFromDefault(!Objects.equals(effective, definition.defaultValue()));
    // Opaque optimistic-concurrency token (#9794): derived from the effective value under the
    // per-JVM HMAC key, so it is safe on masked secret entries and on exports alike.
    entry.setConcurrencyToken(concurrencyToken(definition, rawCurrentValue));
    entry.setPendingRestart(Boolean.FALSE);
    entry.setReadOnly(definition.readOnly());
    Constraints constraints = constraintsFor(definition);
    entry.setAllowedValues(constraints.allowedValues());
    entry.setAllowEmpty(constraints.allowEmpty());
    entry.setMinValue(constraints.minValue());
    entry.setMaxValue(constraints.maxValue());
    return entry;
  }

  /**
   * Constraint metadata derived from the authoritative validation rules (#9397). Null fields
   * mean "not constrained"; a present {@code minValue}/{@code maxValue} is an inclusive bound.
   */
  record Constraints(
      List<String> allowedValues, Boolean allowEmpty, Long minValue, Long maxValue) {}

  /**
   * Derive the constraint metadata for a definition from the same rule tables the write
   * validator uses ({@link #ENUM_RULES}/{@link #EXACT_ENUM_RULES}, the boolean vocabulary sets,
   * and {@link #NUMERIC_RULES}), so the schema-driven editor controls and server-side 400
   * validation stay in lockstep (#9397).
   */
  static Constraints constraintsFor(Definition definition) {
    String key = definition.key();
    String type =
        definition.dataType() == null ? "string" : definition.dataType().toLowerCase(Locale.ROOT);
    List<String> allowedValues = null;
    if ("boolean".equals(type)) {
      allowedValues = booleanAllowedValues(key);
    } else if (!"integer".equals(type) && !"long".equals(type)) {
      EnumRule rule = enumRule(key);
      if (rule != null) {
        allowedValues = rule.allowedValues().stream().sorted().toList();
      } else if (isCmsLog4j2LoggerLevelKey(key)) {
        // Dynamic logger names (#9836): the typed enum is pattern-based, sorted like every
        // other enum rule so the schema-driven editor renders one vocabulary.
        allowedValues = LOG4J2_LEVEL_VALUES.stream().sorted().toList();
      }
    }
    NumericRule numeric =
        ("integer".equals(type) || "long".equals(type)) ? NUMERIC_RULES.get(key) : null;
    return new Constraints(
        allowedValues,
        allowsEmpty(key, type),
        numeric == null ? null : numeric.min(),
        numeric == null ? null : numeric.max());
  }

  /**
   * Closed boolean vocabulary for keys whose validation restricts the accepted tokens: {@code
   * y}/{@code n}, {@code yes}/{@code no}, or {@code true}/{@code false}. Generic booleans (which
   * accept all four tokens) return null so the UI keeps its curated single-vocabulary editor.
   */
  private static List<String> booleanAllowedValues(String key) {
    if (Y_N_ONLY_KEYS.contains(key)) {
      return List.of("y", "n");
    }
    if (YES_NO_ONLY_KEYS.contains(key)) {
      return List.of("yes", "no");
    }
    if (TRUE_FALSE_ONLY_KEYS.contains(key)
        || "auth.sso.breakGlassLocalAdminEnabled".equals(key)) {
      return List.of("true", "false");
    }
    return null;
  }

  /**
   * True when {@link #validateAndNormalize} accepts an empty (unset) value for this key/type:
   * integers/longs/paths reject empty, lists and free-form strings allow it, booleans allow it
   * only for the tri-state break-glass override, and enum keys follow the rule's {@code
   * allowEmpty} flag.
   */
  static boolean allowsEmpty(String key, String dataType) {
    String type = dataType == null ? "string" : dataType.toLowerCase(Locale.ROOT);
    switch (type) {
      case "integer", "long", "path" -> {
        return false;
      }
      case "boolean" -> {
        return "auth.sso.breakGlassLocalAdminEnabled".equals(key);
      }
      case "list" -> {
        return true;
      }
      default -> {
        if (isCmsLog4j2LoggerLevelKey(key)) {
          return false;
        }
        // Promoted audit-log string knobs (#9906) are required: the audit logger cannot run
        // with a blank file name/pattern/extension, and the validator rejects empty for them.
        if ("auditLog.fileName".equals(key)
            || "auditLog.filePattern".equals(key)
            || "auditLog.extension".equals(key)) {
          return false;
        }
        EnumRule rule = enumRule(key);
        return rule == null || rule.allowEmpty();
      }
    }
  }

  /**
   * Filter definitions by free text + exact category/source file (all case-insensitive).
   * Catalog order is preserved.
   */
  static List<Definition> filter(String query, String category, String sourceFile) {
    return filter(DEFINITIONS, query, category, sourceFile);
  }

  /**
   * Filter a combined definition set (static Server/JVM definitions plus any discovered
   * read-only definitions, #9122) by free text + exact category/source file (all
   * case-insensitive). Input order is preserved.
   */
  static List<Definition> filter(
      List<Definition> definitions, String query, String category, String sourceFile) {
    return filter(definitions, query, category, sourceFile, null, null);
  }

  /**
   * Filter a combined definition set by free text, exact category/source file, primary
   * visibility, and read-only tri-state (#9482). All text comparisons are case-insensitive;
   * input order is preserved.
   *
   * @param visibility optional primary-visibility filter ({@code ADMIN} or {@code DEVELOPER},
   *     case-insensitive); blank/null matches all; any other non-blank value raises {@link
   *     IllegalArgumentException} (mapped to 400 by the resource)
   * @param readOnly tri-state: {@code true} only read-only definitions, {@code false} only
   *     writable definitions, {@code null} no restriction
   */
  static List<Definition> filter(
      List<Definition> definitions,
      String query,
      String category,
      String sourceFile,
      String visibility,
      Boolean readOnly) {
    String q = StringUtils.trimToEmpty(query).toLowerCase(Locale.ROOT);
    String cat = StringUtils.trimToEmpty(category);
    String src = StringUtils.trimToEmpty(sourceFile);
    String vis = StringUtils.trimToEmpty(visibility);
    if (!vis.isEmpty()
        && !VISIBILITY_ADMIN.equalsIgnoreCase(vis)
        && !VISIBILITY_DEVELOPER.equalsIgnoreCase(vis)) {
      throw new IllegalArgumentException(
          "Invalid visibility '" + vis + "': expected ADMIN or DEVELOPER");
    }
    List<Definition> out = new ArrayList<>();
    for (Definition d : definitions) {
      if (!cat.isEmpty() && !d.category().equalsIgnoreCase(cat)) {
        continue;
      }
      if (!src.isEmpty() && !d.sourceFile().equalsIgnoreCase(src)) {
        continue;
      }
      if (!vis.isEmpty() && !d.visibility().equalsIgnoreCase(vis)) {
        continue;
      }
      if (readOnly != null && d.readOnly() != readOnly) {
        continue;
      }
      if (!q.isEmpty() && !matchesQuery(d, q)) {
        continue;
      }
      out.add(d);
    }
    return out;
  }

  private static boolean matchesQuery(Definition d, String lowerQuery) {
    return containsLower(d.key(), lowerQuery)
        || containsLower(d.displayName(), lowerQuery)
        || containsLower(d.description(), lowerQuery)
        || containsLower(d.category(), lowerQuery)
        || containsLower(d.sourceFile(), lowerQuery);
  }

  private static boolean containsLower(String value, String lowerQuery) {
    return value != null && value.toLowerCase(Locale.ROOT).contains(lowerQuery);
  }

  /**
   * Validate a typed write (#9062) and return its normalized persisted form. Runs entirely before
   * any file write: invalid input throws {@link IllegalArgumentException} (resource maps to 400).
   * Booleans accept {@code true/false/yes/no} (stored lower-cased as entered, so {@code yes/no}
   * keys such as {@code communities_enabled} keep their semantics); integers are canonicalized;
   * strings/paths/lists reject CR/LF/NUL ({@code \0}, #9481) so a value can never inject extra
   * properties lines or XML content. Free-form secret strings are the one exception to trimming:
   * they are preserved verbatim (still rejecting CR/LF/NUL) because consumers such as the
   * WebAuthn trust-anchor keystore loader use the password exactly as configured — trimming a
   * spaced password here would persist a different secret than the operator entered.
   */
  static String validateAndNormalize(Definition definition, String rawValue) {
    if (definition == null) {
      throw new IllegalArgumentException("Unknown configuration key");
    }
    if (definition.readOnly()) {
      throw new IllegalArgumentException(
          "Configuration key '"
              + definition.key()
              + "' is read-only ("
              + definition.sourceFile()
              + ") and cannot be modified");
    }
    String type = definition.dataType() == null ? "string" : definition.dataType().toLowerCase(Locale.ROOT);
    // Secret free-form strings keep their whitespace verbatim (see above); enum-constrained keys
    // are never secrets in practice and keep the trim-then-validate behavior.
    boolean preserveSecretVerbatim =
        "string".equals(type) && isSecret(definition) && enumRule(definition.key()) == null;
    String value =
        preserveSecretVerbatim ? (rawValue == null ? "" : rawValue) : (rawValue == null ? "" : rawValue.trim());
    switch (type) {
      case "integer":
        return validateInteger(definition.key(), value);
      case "long":
        return validateLong(definition.key(), value);
      case "boolean":
        return validateBoolean(definition.key(), value);
      case "list":
        return validateListValue(definition.key(), value);
      case "path":
        if (value.isEmpty()) {
          throw invalid(definition.key(), "must not be blank");
        }
        rejectLineBreaks(definition.key(), value);
        // Promoted audit-log directory (#9906): absolute and relative directories are fine,
        // but a '..' segment is path traversal out of the configured log root.
        if ("auditLog.filePath".equals(definition.key())) {
          rejectDotDotSegments(definition.key(), value);
        }
        return value;
      default:
        rejectLineBreaks(definition.key(), value);
        // Promoted audit-log string knobs (#9906) carry their own required/shape rules; they
        // are not enum keys, so this runs before (and instead of) the free-form fall-through.
        if ("auditLog.fileName".equals(definition.key())
            || "auditLog.filePattern".equals(definition.key())
            || "auditLog.extension".equals(definition.key())) {
          return validatePromotedAuditLogString(definition.key(), value);
        }
        validateEnum(definition.key(), value);
        // CMS log4j2 logger levels persist in canonical upper-case form (#9836).
        return isCmsLog4j2LoggerLevelKey(definition.key())
            ? value.toUpperCase(Locale.ROOT)
            : value;
    }
  }

  /**
   * Validate one comma-separated list value (#9062): no blank entries, AAGUID keys restricted to
   * canonical authenticator UUIDs. #9481: routes through {@link #rejectLineBreaks} so list
   * values reject NUL ({@code \0}) exactly like string/path values — the former inline CR/LF-only
   * check omitted {@code '\0'}.
   */
  private static String validateListValue(String key, String value) {
    rejectLineBreaks(key, value);
    if (!value.isEmpty()) {
      for (String token : value.split(",", -1)) {
        if (token.isBlank()) {
          throw invalid(key, "list entries must not be blank");
        }
        if (isAaguidListKey(key) && !PSWebAuthnConfigResolver.isValidAaguid(token)) {
          throw invalid(key, "list entries must be authenticator AAGUID UUIDs");
        }
        if (TRUSTED_PROXIES_KEY.equals(key) && !isValidTrustedProxyEntry(token)) {
          throw invalid(key, "list entries must be IP addresses or CIDR blocks");
        }
        // Promoted startup-process lists (#9906): entries are startup-process / RxFix class
        // simple names (dotted fully-qualified names accepted) matched by the consumers
        // against class simple names — anything else could never match and is rejected here.
        if ((STARTUP_PROCESS_MANAGER_KEY_PREFIX + "DISABLED").equals(key)
            || (STARTUP_PROCESS_MANAGER_KEY_PREFIX + "RXFIX").equals(key)) {
          if (!STARTUP_PROCESS_NAME.matcher(token.trim()).matches()) {
            throw invalid(
                key, "list entries must be startup process class names (letters, digits, '_', '$', '.')");
          }
        }
      }
    }
    return value;
  }

  /** Startup-process class-name token for the promoted DISABLED/RXFIX lists (#9906). */
  private static final Pattern STARTUP_PROCESS_NAME =
      Pattern.compile("[A-Za-z_$][A-Za-z0-9_$]*(\\.[A-Za-z_$][A-Za-z0-9_$]*)*");

  /** Reject any {@code ..} path segment (split on either separator, portable by construction). */
  private static void rejectDotDotSegments(String key, String value) {
    for (String segment : value.split("[/\\\\]")) {
      if ("..".equals(segment)) {
        throw invalid(key, "must not contain '..' path traversal segments");
      }
    }
  }

  /**
   * Required-shape validation for the promoted audit-log string knobs (#9906): {@code fileName}
   * is a single file-name segment (no directory separators, never {@code .}/{@code ..}),
   * {@code filePattern} is a date pattern with no separators or traversal, and {@code extension}
   * is a bare alphanumeric suffix without a dot. All three reject blank — the audit logger
   * cannot form a file name without them — matching {@code allowEmpty=false} above.
   */
  private static String validatePromotedAuditLogString(String key, String value) {
    if (value.isEmpty()) {
      throw invalid(key, "must not be blank");
    }
    rejectLineBreaks(key, value);
    if ("auditLog.fileName".equals(key)) {
      if (value.contains("/") || value.contains("\\") || ".".equals(value) || "..".equals(value)) {
        throw invalid(
            key, "must be a single file name without directory separators or '..' traversal");
      }
      return value;
    }
    if ("auditLog.filePattern".equals(key)) {
      if (value.contains("/") || value.contains("\\") || value.contains("..")) {
        throw invalid(key, "must be a date pattern without directory separators or '..' traversal");
      }
      return value;
    }
    // auditLog.extension
    if (!value.matches("[A-Za-z0-9]+")) {
      throw invalid(key, "must be a bare alphanumeric file extension without a dot");
    }
    return value;
  }

  /** Trusted reverse-proxy list for SSO client-IP resolution (#9841). */
  static final String TRUSTED_PROXIES_KEY = "auth.sso.rateLimit.trustedProxies";

  private static boolean isValidTrustedProxyEntry(String token) {
    String entry = token == null ? "" : token.trim();
    if (entry.isEmpty() || entry.length() > 50) {
      return false;
    }
    int slash = entry.indexOf('/');
    String ipPart = slash < 0 ? entry : entry.substring(0, slash);
    String prefixPart = slash < 0 ? null : entry.substring(slash + 1);
    if (prefixPart != null && !isValidPrefixLength(prefixPart)) {
      return false;
    }
    String literal = normalizeIpShape(ipPart);
    if (literal == null) {
      return false;
    }
    if (prefixPart != null) {
      int maxBits = ipLiteralBitLength(literal);
      return maxBits > 0 && Integer.parseInt(prefixPart) <= maxBits;
    }
    return true;
  }

  private static int ipLiteralBitLength(String literal) {
    try {
      // Literal is already shape-validated as numeric, so this is a pure parse (no DNS lookup).
      // IPv4-mapped IPv6 literals parse to a 4-byte Inet4Address, matching the runtime parser.
      return InetAddress.getByName(literal).getAddress().length * 8;
    } catch (UnknownHostException e) {
      return -1;
    }
  }

  private static boolean isValidPrefixLength(String prefixPart) {
    if (prefixPart.isEmpty() || prefixPart.length() > 3 || !isAllDigits(prefixPart)) {
      return false;
    }
    return true;
  }

  private static String normalizeIpShape(String value) {
    String candidate = value == null ? "" : value.trim();
    if (candidate.isEmpty() || candidate.length() > 45) {
      return null;
    }
    if (candidate.indexOf(':') >= 0) {
      if (!isIpv6Shape(candidate)) {
        return null;
      }
    } else if (!isIpv4Shape(candidate)) {
      return null;
    }
    // Candidate is already restricted to numeric literal characters, so this is a pure literal
    // parse (no hostname lookup) that rejects malformed forms such as 2001:db8:::1.
    try {
      InetAddress.getByName(candidate);
      return candidate;
    } catch (UnknownHostException e) {
      return null;
    }
  }

  private static boolean isIpv6Shape(String candidate) {
    int colons = 0;
    for (int i = 0; i < candidate.length(); i++) {
      char c = candidate.charAt(i);
      boolean hex = (c >= '0' && c <= '9')
          || (c >= 'a' && c <= 'f')
          || (c >= 'A' && c <= 'F')
          || c == ':'
          || c == '.';
      if (!hex) {
        return false;
      }
      if (c == ':') {
        colons++;
      }
    }
    return colons >= 2;
  }

  private static boolean isIpv4Shape(String candidate) {
    String[] parts = candidate.split("\\.", -1);
    if (parts.length != 4) {
      return false;
    }
    for (String part : parts) {
      if (part.isEmpty()
          || part.length() > 3
          || !isAllDigits(part)
          || Integer.parseInt(part) > 255) {
        return false;
      }
    }
    return true;
  }

  private static boolean isAllDigits(String value) {
    for (int i = 0; i < value.length(); i++) {
      if (!Character.isDigit(value.charAt(i))) {
        return false;
      }
    }
    return true;
  }

  /**
   * Inclusive numeric bound rule for one integer/long key (#9397): {@code min}/{@code max} are
   * the inclusive bounds (null = unbounded), {@code excluded} is a single rejected value inside
   * the bounds (e.g. {@code 0} for the cache "-1 or positive" keys), and {@code message} /
   * {@code maxMessage} are the exact rejection messages. This table is the single source of
   * truth for both {@link #validateInteger}/{@link #validateLong} and the constraint metadata
   * surfaced on {@code ConfigurationCatalogEntry} ({@code minValue}/{@code maxValue}), so the
   * editor bounds and the server-side 400 validation cannot drift.
   */
  record NumericRule(Long min, Long max, Long excluded, String message, String maxMessage) {

    static NumericRule min(long min, String message) {
      return new NumericRule(min, null, null, message, null);
    }

    static NumericRule range(long min, long max, String message) {
      return new NumericRule(min, max, null, message, null);
    }

    static NumericRule range(long min, long max, String minMessage, String maxMessage) {
      return new NumericRule(min, max, null, minMessage, maxMessage);
    }

    static NumericRule minExcluding(long min, long excluded, String message) {
      return new NumericRule(min, null, excluded, message, null);
    }

    /** Rejection message for an out-of-rule value, or null when the value is accepted. */
    String violation(long value) {
      if (min != null && value < min) {
        return message;
      }
      if (excluded != null && value == excluded) {
        return message;
      }
      if (max != null && value > max) {
        return maxMessage != null ? maxMessage : message;
      }
      return null;
    }
  }

  private static final String PORT_RULE = "must be a port number between 1 and 65535";

  private static final String AT_LEAST_ONE_RULE = "must be at least 1";

  private static final String ZERO_OR_GREATER_RULE = "must be 0 or greater";

  private static final String MINUS_ONE_OR_GREATER_RULE = "must be -1 or greater";

  private static final Map<String, NumericRule> NUMERIC_RULES =
      Map.ofEntries(
          // Ports (1..65535)
          Map.entry("bindPort", NumericRule.range(1, 65535, PORT_RULE)),
          Map.entry("proxyPort", NumericRule.range(1, 65535, PORT_RULE)),
          Map.entry("auth.mail.port", NumericRule.range(1, 65535, PORT_RULE)),
          // -1 or greater
          Map.entry("requestQueueDepthMax", NumericRule.min(-1, MINUS_ONE_OR_GREATER_RULE)),
          Map.entry("maxSearchResult", NumericRule.min(-1, MINUS_ONE_OR_GREATER_RULE)),
          Map.entry("catalogPageMax", NumericRule.min(-1, MINUS_ONE_OR_GREATER_RULE)),
          Map.entry("importPageMax", NumericRule.min(-1, MINUS_ONE_OR_GREATER_RULE)),
          Map.entry("MAX_SUMMARY_CACHE_SIZE", NumericRule.min(-1, MINUS_ONE_OR_GREATER_RULE)),
          // 0 or 1
          Map.entry(
              "defaultActiveAssemblyMode",
              NumericRule.range(
                  0, 1, "must be 0 (icons and borders) or 1 (no icons and borders)")),
          // At least 1
          Map.entry("requestTimeMax", NumericRule.min(1, AT_LEAST_ONE_RULE)),
          Map.entry("consoleColumns", NumericRule.min(1, AT_LEAST_ONE_RULE)),
          Map.entry("fileCopyBufferSize", NumericRule.min(1, AT_LEAST_ONE_RULE)),
          Map.entry("imageThumbnailWidth", NumericRule.min(1, AT_LEAST_ONE_RULE)),
          Map.entry("maxIndexWriterRamBeforeFlush", NumericRule.min(1, AT_LEAST_ONE_RULE)),
          Map.entry("auth.mail.connectTimeoutMs", NumericRule.min(1, AT_LEAST_ONE_RULE)),
          Map.entry("auth.mail.socketTimeoutMs", NumericRule.min(1, AT_LEAST_ONE_RULE)),
          Map.entry("auth.mfa.maxFailedAttempts", NumericRule.min(1, AT_LEAST_ONE_RULE)),
          Map.entry("auth.mfa.challengeTtlMinutes", NumericRule.min(1, AT_LEAST_ONE_RULE)),
          Map.entry("auth.token.adminBreakGlassTtlMinutes", NumericRule.min(1, AT_LEAST_ONE_RULE)),
          Map.entry("auth.token.emailVerifyTtlMinutes", NumericRule.min(1, AT_LEAST_ONE_RULE)),
          Map.entry("auth.token.passwordResetTtlMinutes", NumericRule.min(1, AT_LEAST_ONE_RULE)),
          Map.entry(
              "auth.rateLimit.emailVerifyResendPerUserPerHour",
              NumericRule.min(1, AT_LEAST_ONE_RULE)),
          Map.entry(
              "auth.rateLimit.forgotUsernamePerEmailPerHour",
              NumericRule.min(1, AT_LEAST_ONE_RULE)),
          Map.entry(
              "auth.rateLimit.forgotUsernamePerIpPerHour", NumericRule.min(1, AT_LEAST_ONE_RULE)),
          Map.entry("auth.rateLimit.mfaVerifyPerIpPerMinute", NumericRule.min(1, AT_LEAST_ONE_RULE)),
          Map.entry(
              "auth.rateLimit.mfaVerifyPerUserPerMinute", NumericRule.min(1, AT_LEAST_ONE_RULE)),
          Map.entry(
              "auth.rateLimit.passwordResetPerAccountPerHour",
              NumericRule.min(1, AT_LEAST_ONE_RULE)),
          Map.entry(
              "auth.rateLimit.passwordResetPerIpPerHour", NumericRule.min(1, AT_LEAST_ONE_RULE)),
          Map.entry(
              "auth.scim.rateLimit.failedAuthPerIpPerMinute",
              NumericRule.min(1, AT_LEAST_ONE_RULE)),
          Map.entry(
              "auth.scim.rateLimit.requestsPerTokenPerMinute",
              NumericRule.min(1, AT_LEAST_ONE_RULE)),
          Map.entry(
              "auth.scim.rateLimit.bulkPerTokenPerMinute", NumericRule.min(1, AT_LEAST_ONE_RULE)),
          Map.entry(
              "auth.sso.rateLimit.requestsPerIpPerMinute", NumericRule.min(1, AT_LEAST_ONE_RULE)),
          Map.entry(
              "auth.sso.rateLimit.loginPerProviderPerMinute",
              NumericRule.min(1, AT_LEAST_ONE_RULE)),
          // 1..128 (password minimum length)
          Map.entry(
              "auth.password.minLength",
              NumericRule.range(1, 128, AT_LEAST_ONE_RULE, "must be at most 128")),
          // 0..90 days
          Map.entry(
              "auth.mfa.rememberDeviceDays",
              NumericRule.range(0, 90, "must be 0 (disabled) to 90 days")),
          // 1..1440 minutes (24 hours) — auth housekeeping cadence (#9842)
          Map.entry(
              "auth.housekeeping.intervalMinutes",
              NumericRule.range(1, 1440, AT_LEAST_ONE_RULE, "must be at most 1440")),
          // 1..10080 minutes (7 days)
          Map.entry(
              "auth.webauthn.trustAnchors.mdsCacheMinutes",
              NumericRule.range(1, 10080, "must be between 1 and 10080 minutes")),
          // At least 10 ms
          Map.entry("responseCloseDelay", NumericRule.min(10, "must be at least 10")),
          // 0 or greater
          Map.entry("userThreadMin", NumericRule.min(0, ZERO_OR_GREATER_RULE)),
          Map.entry("userThreadMax", NumericRule.min(0, ZERO_OR_GREATER_RULE)),
          Map.entry("userThreadTimeout", NumericRule.min(0, ZERO_OR_GREATER_RULE)),
          Map.entry("userSessionTimeout", NumericRule.min(0, ZERO_OR_GREATER_RULE)),
          Map.entry("importTimeOut", NumericRule.min(0, ZERO_OR_GREATER_RULE)),
          Map.entry("clientSessionWarning", NumericRule.min(0, ZERO_OR_GREATER_RULE)),
          Map.entry("maxUsersAllowed", NumericRule.min(0, ZERO_OR_GREATER_RULE)),
          Map.entry("secureKeyRotationTime", NumericRule.min(0, ZERO_OR_GREATER_RULE)),
          // Audit retention (#9839): maxima mirror the store ceilings (#9868 Erlang BLOCK-1) so
          // an accepted value never promises more history than RetentionPolicy.sanitized()
          // delivers; sanitized() remains the clamp for hand-edited server.properties values.
          Map.entry(
              "configCatalog.audit.maxEntries",
              NumericRule.range(
                  1,
                  ConfigurationCatalogAuditStore.MAX_ENTRIES_CEILING,
                  AT_LEAST_ONE_RULE,
                  "must be at most " + ConfigurationCatalogAuditStore.MAX_ENTRIES_CEILING)),
          Map.entry(
              "configCatalog.audit.maxAgeDays",
              NumericRule.range(
                  0,
                  ConfigurationCatalogAuditStore.MAX_AGE_DAYS_CEILING,
                  ZERO_OR_GREATER_RULE,
                  "must be at most " + ConfigurationCatalogAuditStore.MAX_AGE_DAYS_CEILING)),
          Map.entry(
              "configCatalog.audit.rotatedMaxEntries",
              NumericRule.range(
                  0,
                  ConfigurationCatalogAuditStore.MAX_ENTRIES_CEILING,
                  ZERO_OR_GREATER_RULE,
                  "must be at most " + ConfigurationCatalogAuditStore.MAX_ENTRIES_CEILING)),
          Map.entry("systemAuditLogRetentionDays", NumericRule.min(0, ZERO_OR_GREATER_RULE)),
          Map.entry("auth.mfa.totpAllowedDriftSteps", NumericRule.min(0, ZERO_OR_GREATER_RULE)),
          Map.entry("auth.mfa.lockoutMinutes", NumericRule.min(0, ZERO_OR_GREATER_RULE)),
          Map.entry("auth.mfa.stepUpWindowMinutes", NumericRule.min(0, ZERO_OR_GREATER_RULE)),
          Map.entry("stricttransportsecuritymaxage", NumericRule.min(0, ZERO_OR_GREATER_RULE)),
          // long: -1 (unlimited) or greater
          Map.entry(
              "psxServerCacheSettings.maxMemory",
              NumericRule.min(-1, "must be -1 (unlimited) or greater")),
          Map.entry(
              "psxServerCacheSettings.maxDiskSpace",
              NumericRule.min(-1, "must be -1 (unlimited) or greater")),
          // long: -1 (unlimited) or a positive number (0 rejected)
          Map.entry(
              "psxServerCacheSettings.maxPageSize",
              NumericRule.minExcluding(-1, 0, "must be -1 (unlimited) or a positive number")),
          Map.entry(
              "psxServerCacheSettings.agingTime",
              NumericRule.minExcluding(-1, 0, "must be -1 (unlimited) or a positive number")));

  /** WebAuthn AAGUID policy lists (#9319): every entry must be a canonical authenticator UUID. */
  static boolean isAaguidListKey(String key) {
    return PSWebAuthnConfigResolver.PROP_ALLOWED_AAGUIDS.equals(key)
        || PSWebAuthnConfigResolver.PROP_BLOCKED_AAGUIDS.equals(key);
  }

  private static String validateInteger(String key, String value) {
    if (value.isEmpty()) {
      throw invalid(key, "must be an integer value");
    }
    final long parsed;
    try {
      parsed = Long.parseLong(value);
    } catch (NumberFormatException e) {
      throw invalid(key, "must be an integer value");
    }
    if (parsed < Integer.MIN_VALUE || parsed > Integer.MAX_VALUE) {
      throw invalid(key, "integer value out of range");
    }
    rejectNumericRuleViolation(key, parsed);
    return Long.toString(parsed);
  }

  private static String validateLong(String key, String value) {
    if (value.isEmpty()) {
      throw invalid(key, "must be an integer value");
    }
    final long parsed;
    try {
      parsed = Long.parseLong(value);
    } catch (NumberFormatException e) {
      throw invalid(key, "must be an integer value");
    }
    rejectNumericRuleViolation(key, parsed);
    return Long.toString(parsed);
  }

  private static void rejectNumericRuleViolation(String key, long parsed) {
    NumericRule rule = NUMERIC_RULES.get(key);
    if (rule == null) {
      return;
    }
    String message = rule.violation(parsed);
    if (message != null) {
      throw invalid(key, message);
    }
  }

  /** Cache byte-limit keys that share the "cannot both be 0" constraint in PSServerCacheSettings. */
  static final String CACHE_MAX_MEMORY_KEY = "psxServerCacheSettings.maxMemory";

  static final String CACHE_MAX_DISK_KEY = "psxServerCacheSettings.maxDiskSpace";

  static boolean isCacheStorageLimitKey(String key) {
    return CACHE_MAX_MEMORY_KEY.equals(key) || CACHE_MAX_DISK_KEY.equals(key);
  }

  /**
   * Cross-key guard for the two cache byte limits: {@code PSServerCacheSettings.fromXml} rejects a
   * configuration where both {@code maxMemory} and {@code maxDiskSpace} are {@code 0}, so a
   * single-key write that would produce that pair must be rejected before any file is touched.
   * {@code currentXmlValues} is the live config.xml value map; an absent value falls back to the
   * catalog default.
   */
  static void validateCacheStoragePair(
      String key, String normalizedValue, Map<String, String> currentXmlValues) {
    if (!isCacheStorageLimitKey(key) || !"0".equals(normalizedValue)) {
      return;
    }
    String otherKey =
        CACHE_MAX_MEMORY_KEY.equals(key) ? CACHE_MAX_DISK_KEY : CACHE_MAX_MEMORY_KEY;
    String other = currentXmlValues == null ? null : currentXmlValues.get(otherKey);
    if (other == null) {
      Definition otherDef = findByKey(otherKey);
      other = otherDef == null ? null : otherDef.defaultValue();
    }
    if (isZeroCacheLimit(other)) {
      throw invalid(key, "maxMemory and maxDiskSpace cannot both be 0");
    }
  }

  /**
   * Parse a cache limit numerically so alternate zero spellings in an existing config.xml
   * ({@code 00}, {@code +0}, {@code -0}) are recognized exactly as PSServerCacheSettings does.
   */
  static boolean isZeroCacheLimit(String rawValue) {
    if (rawValue == null) {
      return false;
    }
    try {
      return Long.parseLong(rawValue.trim()) == 0L;
    } catch (NumberFormatException e) {
      return false;
    }
  }

  /** CORS keys whose documented cross-key rule is enforced on writes and imports (#9268). */
  static final String ALLOWED_ORIGINS_KEY = "allowedOrigins";

  static final String ALLOW_CREDENTIALS_KEY = "allowCredentials";

  static boolean isCorsCredentialsKey(String key) {
    return ALLOWED_ORIGINS_KEY.equals(key) || ALLOW_CREDENTIALS_KEY.equals(key);
  }

  /**
   * True when an {@code allowedOrigins} value allows any origin: the whole value is {@code *} or
   * any comma-separated entry is {@code *} (entries are trimmed first). PSServer defaults the
   * property to {@code *} and the CORS filter treats the wildcard as any origin; an origin pattern
   * such as {@code https://*.example.com} is not the wildcard.
   */
  static boolean isWildcardAllowedOrigins(String rawValue) {
    if (rawValue == null) {
      return false;
    }
    for (String entry : rawValue.split(",", -1)) {
      if ("*".equals(entry.trim())) {
        return true;
      }
    }
    return false;
  }

  /** Boolean catalog vocabularies spell "enabled" as true or yes (matched case-insensitively). */
  static boolean isEnabledBoolean(String rawValue) {
    if (rawValue == null) {
      return false;
    }
    String trimmed = rawValue.trim();
    return "true".equalsIgnoreCase(trimmed) || "yes".equalsIgnoreCase(trimmed);
  }

  /** Clear per-key validation message for the rejected CORS credential/wildcard pair (#9268). */
  static String corsCredentialsPairMessage(String key) {
    return ALLOW_CREDENTIALS_KEY.equals(key)
        ? "must be false when allowedOrigins is *"
        : "must not be * when allowCredentials is true";
  }

  /**
   * Cross-key guard for CORS credentials (#9268): {@code allowCredentials=true} paired with an
   * {@code allowedOrigins} wildcard ({@code *}) is rejected before any file is touched — the rule
   * documented on both catalog definitions. {@code currentServerProperties} mirrors {@link
   * #validateCacheStoragePair}: an absent key falls back to its catalog default
   * ({@code allowedOrigins=*}, {@code allowCredentials=false}), matching PSServer's default.
   */
  static void validateCorsCredentialsPair(
      String key, String normalizedValue, Map<String, String> currentServerProperties) {
    if (!isCorsCredentialsKey(key)) {
      return;
    }
    String origins =
        effectiveCorsValue(
            ALLOWED_ORIGINS_KEY, key, normalizedValue, currentServerProperties);
    String credentials =
        effectiveCorsValue(
            ALLOW_CREDENTIALS_KEY, key, normalizedValue, currentServerProperties);
    if (isEnabledBoolean(credentials) && isWildcardAllowedOrigins(origins)) {
      throw invalid(key, corsCredentialsPairMessage(key));
    }
  }

  private static String effectiveCorsValue(
      String targetKey, String updatedKey, String normalizedValue, Map<String, String> current) {
    if (targetKey.equals(updatedKey)) {
      return normalizedValue;
    }
    String currentValue = current == null ? null : current.get(targetKey);
    if (currentValue != null) {
      return currentValue;
    }
    Definition definition = findByKey(targetKey);
    return definition == null ? null : definition.defaultValue();
  }

  /**
   * Keys (#9175) whose consumers enable the feature only for the literal value {@code true}
   * ({@code equalsIgnoreCase("true")}, {@code Boolean.parseBoolean}/{@code getBoolean}, or
   * {@code "true".equals(...)}), or disable it only for the literal {@code false} (any other
   * value enables). Accepting {@code yes}/{@code no} for these keys would persist a value the
   * consumer reads as the opposite setting, so only true/false are accepted — same treatment as
   * the break-glass override below.
   */
  /**
   * Keys (#9235) whose config.xml consumer treats only the literal {@code yes} as true
   * ({@code equalsIgnoreCase("yes")}, or an exact {@code equals("yes")} for
   * {@code AllowDetailedAuthErrorMsgs}); accepting true/false would persist a value read as
   * false, so only yes/no are accepted.
   */
  private static final Set<String> YES_NO_ONLY_KEYS =
      Set.of(
          "psxLogger.logErrors",
          "psxLogger.logAppStartStop",
          "psxLogger.logAppStatistics",
          "psxLogger.logBasicUserActivity",
          "psxLogger.logDetailedUserActivity",
          "psxServerCacheSettings.enabled",
          "psxSearchConfig.adminMaster",
          "psxSearchConfig.traceEnabled",
          "allowDetailedAuthErrorMsgs");

  /**
   * Keys (#9235) whose config.xml consumer recognizes only {@code y}/{@code n} (legacy
   * {@code DisableSandboxSecurity}: {@code equalsIgnoreCase("y")} disables the sandbox; any
   * other value including {@code yes} keeps it enabled).
   */
  private static final Set<String> Y_N_ONLY_KEYS = Set.of("disableSandboxSecurity");

  private static final Set<String> TRUE_FALSE_ONLY_KEYS =
      Set.of(
          // #9268: PSCorsFilter reads allowCredentials with Boolean.parseBoolean, so yes/no would
          // persist a value the CORS filter reads as false.
          "allowCredentials",
          "publishNonPageMetadata",
          "optimizePublishWithChecksum",
          "AUTO_MANAGE_LOCAL_PATHS",
          "assignmentTypeCalculationFilterCommunityRoles",
          "useXMLAssemblerCache",
          "disableHTMLCleaningExtensions",
          "allowLinksToOrphans",
          "isWidgetBuilderActive",
          "allowTrueInlineTemplates",
          "allowExternalAvatarFetch",
          // #9906: audit-log generation and the startup-process flags are enabled only by the
          // literal true (equalsIgnoreCase("true") in PSTouchFiles et al.); yes/no would
          // persist a value the consumers read as false.
          "auditLog.generateLog",
          "startupProcessManager.PSTouchFiles",
          "startupProcessManager.PSRemovePostEditionTasks",
          "startupProcessManager.PSImportCustCertificates",
          "startupProcessManager.PSRotateSecureKey");

  private static String validateBoolean(String key, String value) {
    String lower = value.toLowerCase(Locale.ROOT);
    if (Y_N_ONLY_KEYS.contains(key)) {
      if (lower.equals("y") || lower.equals("n")) {
        return lower;
      }
      throw invalid(key, "must be y or n");
    }
    if (YES_NO_ONLY_KEYS.contains(key)) {
      if (lower.equals("yes") || lower.equals("no")) {
        return lower;
      }
      throw invalid(key, "must be yes or no");
    }
    if (TRUE_FALSE_ONLY_KEYS.contains(key)) {
      if (lower.equals("true") || lower.equals("false")) {
        return lower;
      }
      throw invalid(key, "must be true or false");
    }
    // The break-glass override (#9119) is tri-state: empty clears the server-property
    // override so the per-provider flags govern again (consumer treats blank as unset),
    // and only true/false are honored by SsoLoginPolicyService.parseOverride (yes/no
    // would silently parse as unset), so they are rejected for this key only.
    if ("auth.sso.breakGlassLocalAdminEnabled".equals(key)) {
      if (lower.isEmpty()) {
        return "";
      }
      if (lower.equals("true") || lower.equals("false")) {
        return lower;
      }
      throw invalid(key, "must be true, false, or empty to defer to the provider flags");
    }
    if (lower.equals("true") || lower.equals("false") || lower.equals("yes") || lower.equals("no")) {
      return lower;
    }
    throw invalid(key, "must be true, false, yes, or no");
  }

  /**
   * Table-driven enum domain for {@link #validateEnum}: the accepted values, the exact rejection
   * message, whether an empty — unset — value is permitted, and the matching semantics to
   * preserve per key. Most keys were matched case-insensitively ({@code equalsIgnoreCase});
   * {@code auth.mfa.mode}, {@code auth.webauthn.userVerification}, and {@code
   * auth.webauthn.attestation} were matched by
   * {@code toLowerCase(Locale.ROOT)} equality, and their consumers ({@code PSAuthPolicyService},
   * WebAuthn settings) read the persisted value the same way with an exact-token switch — so
   * those keys keep lowercase matching ({@code lowercaseRootMatch}) rather than
   * {@code equalsIgnoreCase}, which would accept Unicode lookalikes (e.g. dotless ı for i) that
   * the consumers then silently treat as unset/default. Keys absent from {@link #ENUM_RULES} are
   * free-form strings with no enum constraint beyond line-break rejection. Table-driving (#9167)
   * replaces the former per-key branch ladder in {@code validateEnum} (cognitive 27 / cyclomatic
   * 24) with a single lookup; allowed values and messages are unchanged.
   */
  private record EnumRule(
      Set<String> allowedValues, String message, boolean allowEmpty, boolean lowercaseRootMatch) {}

  private static final Map<String, EnumRule> ENUM_RULES =
      Map.ofEntries(
          Map.entry(
              "logTo", new EnumRule(Set.of("FILE", "DBMS"), "must be FILE or DBMS", false, false)),
          Map.entry(
              "proxyScheme",
              new EnumRule(Set.of("http", "https"), "must be http or https", false, false)),
          // Unset (empty) is the shipped state when no fronting proxy is used.
          Map.entry(
              "proxyProtocol",
              new EnumRule(
                  Set.of("http", "https"),
                  "must be http or https, or empty when not behind a proxy",
                  true,
                  false)),
          Map.entry(
              "sameSiteCookieMode",
              new EnumRule(
                  Set.of("None", "Strict", "Lax"), "must be None, Strict, or Lax", false, false)),
          Map.entry(
              "auth.mfa.mode",
              new EnumRule(
                  Set.of("off", "disabled", "optional", "cohort", "required"),
                  "must be off, disabled, optional, cohort, or required",
                  false,
                  true)),
          Map.entry(
              "auth.webauthn.userVerification",
              new EnumRule(
                  Set.of("required", "preferred", "discouraged"),
                  "must be required, preferred, or discouraged",
                  false,
                  true)),
          // PSWebAuthnConfigResolver lowercases (Locale.ROOT) before matching, so this key
          // keeps lowercaseRootMatch like userVerification above (#9319).
          Map.entry(
              "auth.webauthn.attestation",
              new EnumRule(Set.of("none", "direct"), "must be none or direct", false, true)),
          Map.entry(
              "auth.webauthn.trustAnchors.keystoreType",
              new EnumRule(
                  Set.of("JKS", "PKCS12"), "must be JKS or PKCS12", false, false)),
          Map.entry(
              "xFrameOptions",
              new EnumRule(
                  Set.of("DENY", "SAMEORIGIN"), "must be DENY or SAMEORIGIN", false, false)),
          Map.entry(
              "xContentTypeOptions",
              new EnumRule(Set.of("nosniff"), "must be nosniff", false, false)),
          Map.entry(
              "loginAutoComplete",
              new EnumRule(Set.of("on", "off"), "must be on or off", false, false)),
          // Blank defers to the consumer default (actionPanel); see PSActionPanelServlet.TargetType.
          Map.entry(
              "notificationUrlTarget",
              new EnumRule(
                  Set.of("actionPanel", "activeAssembly"),
                  "must be actionPanel or activeAssembly, or empty for the default",
                  true,
                  false)),
          Map.entry(
              "brokenManagedLinkBehavior",
              new EnumRule(
                  Set.of("deadLink", "removeLink", "leaveLink"),
                  "must be deadLink, removeLink, or leaveLink",
                  false,
                  false)));

  /**
   * Exact-case enum domains whose consumers compare the persisted value with
   * {@code String.equals} (e.g. {@code PSAcl.fromXml} matches the four literal constants), so
   * case-insensitive matching would accept a value the consumer silently ignores.
   */
  private static final Map<String, EnumRule> EXACT_ENUM_RULES =
      Map.of(
          "psxAcl.multiMembershipBehavior",
          new EnumRule(
              Set.of(
                  "useMaximumAccess",
                  "useMinimumAccess",
                  "mergeMaximumAccess",
                  "mergeMinimumAccess"),
              "must be useMaximumAccess, useMinimumAccess, mergeMaximumAccess, or mergeMinimumAccess",
              false,
              false));

  /** Exact-case rule when the key has one, otherwise the case-insensitive rule, else null. */
  private static EnumRule enumRule(String key) {
    EnumRule exact = EXACT_ENUM_RULES.get(key);
    return exact != null ? exact : ENUM_RULES.get(key);
  }

  private static void validateEnum(String key, String value) {
    if (isCmsLog4j2LoggerLevelKey(key)) {
      // Pattern-based level enum (#9836): matched case-insensitively (the shipped file mixes
      // cases) and canonicalized to upper case by validateAndNormalize; empty is never a level.
      if (!LOG4J2_LEVEL_SET.contains(value.toUpperCase(Locale.ROOT))) {
        throw invalid(
            key, "must be OFF, FATAL, ERROR, WARN, INFO, DEBUG, TRACE, or ALL");
      }
      return;
    }
    EnumRule exact = EXACT_ENUM_RULES.get(key);
    if (exact != null) {
      if (!exact.allowedValues().contains(value)) {
        throw invalid(key, exact.message());
      }
      return;
    }
    EnumRule rule = ENUM_RULES.get(key);
    if (rule == null) {
      // Free-form string keys: no enum constraint beyond line-break rejection.
      return;
    }
    if (rule.allowEmpty() && value.isEmpty()) {
      return;
    }
    boolean allowed;
    if (rule.lowercaseRootMatch()) {
      String lower = value.toLowerCase(Locale.ROOT);
      allowed = rule.allowedValues().stream().anyMatch(lower::equals);
    } else {
      allowed =
          rule.allowedValues().stream()
              .anyMatch(allowedValue -> allowedValue.equalsIgnoreCase(value));
    }
    if (!allowed) {
      throw invalid(key, rule.message());
    }
  }

  private static void rejectLineBreaks(String key, String value) {
    if (value.chars().anyMatch(c -> c == '\n' || c == '\r' || c == '\0')) {
      throw invalid(key, "must not contain line breaks");
    }
  }

  private static IllegalArgumentException invalid(String key, String rule) {
    return new IllegalArgumentException("Invalid value for '" + key + "': " + rule);
  }

  static Definition findByKey(String key) {
    return findByKey(DEFINITIONS, key);
  }

  /** Exact-key lookup over a combined definition set (static + discovered read-only, #9122). */
  static Definition findByKey(List<Definition> definitions, String key) {
    if (key == null || definitions == null) {
      return null;
    }
    for (Definition d : definitions) {
      if (d.key().equals(key)) {
        return d;
      }
    }
    return null;
  }

  static List<ConfigurationCatalogEntry> toEntries(
      List<Definition> definitions, Function<String, String> rawValueLookup) {
    List<ConfigurationCatalogEntry> out = new ArrayList<>(definitions.size());
    for (Definition d : definitions) {
      out.add(toEntry(d, rawValueLookup.apply(d.key())));
    }
    return out;
  }
}
