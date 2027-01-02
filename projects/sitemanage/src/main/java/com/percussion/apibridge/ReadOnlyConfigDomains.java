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
 * flagged {@code readOnly=true}, plus their internal raw values. The one promoted exception is
 * the CMS {@code log4j2.xml} logger levels (#9836, Slice of #9029): root and named logger levels
 * are discovered as typed writable enum entries ({@code OFF|FATAL|ERROR|WARN|INFO|DEBUG|TRACE|
 * ALL}, restart-required) that the adaptor writes back to {@code log4j2.xml} under lock with
 * backup/audit/rollback; appender paths in the CMS file and every DTS/Tomcat log4j2 entry stay
 * read-only. The same promotion applies (#9906) to the allowlisted operator knobs of {@code
 * audit-log.properties} and {@code startupProcessManager.properties}: those keys are discovered
 * typed writable (restart-required, shipped defaults retained on reset), while every other key
 * in those two files stays read-only (see {@link ConfigurationCatalog#AUDIT_LOG_PROMOTED_RAW_KEYS}).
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
 * <p>The DTS realm and remaining {@code system/config} routing/operational domains (#9399, Slice
 * of #9029) extend the same discovery to the DTS {@code dts-realm.properties} (Jetty
 * {@code username: password[,roles]} lines; every entry is always secret), {@code dts-realm.xml}
 * (the {@code HashLoginService} beans: class plus each {@code <Set>} value, with credential-named
 * sets masked), and Tomcat {@code tomcat-users.xml} (roles and user names/roles visible, every
 * {@code password} always masked) under category {@code Security}; and to {@code
 * addThumbnailURL.properties}, {@code RequestHandlers.xml} plus the seven {@code
 * requestHandlers/*.xml} files, {@code mimemap.properties} (one entry per extension mapping),
 * {@code Deployer/sys_PackageConfiguration.xml} and {@code Deployment/sys_DependencyMap.xml}
 * (dependency definitions), {@code sys_library_loader.xml}, {@code csmaps.xml} (character
 * encodings), and {@code rw_processes.xml} / {@code sys_processes.xml} (process definitions),
 * parsed semantically with bounded entries per file (no blind flattening of {@code
 * storedActions.xml}). The shipped {@code dts-realm.properties} is comments-only (locked, #8220)
 * and {@code addThumbnailURL.properties} ships with no active mappings, so both contribute no
 * entries until an operator supplies lines. Several routing files declare an external DTD ({@code
 * compare.xml}, {@code storedActions.xml}); they parse with {@link #DTD_SAFE_OPTIONS} so the
 * declaration is tolerated but the DTD is never fetched and entities never resolve.
 *
 * <p>The DTS service-webapp and CMS {@code secure}-webapp domains (#9480, Slice of #9029) extend
 * the same discovery to the per-service DTS webapp properties — {@code perc-context.properties}
 * ({@code contextLocation}) for comments/feeds/forms/membership/metadata/polls, {@code
 * perc-form-processor.properties} (forms reCAPTCHA), {@code perc-email.properties} and {@code
 * perc-membership-services.properties} (membership SMTP/session), {@code cacheManage.properties}
 * and {@code perc-metadata-services.properties} (metadata cache/query/scheduler), and {@code
 * perc-polls-services.properties} (polls JDBC) — and to the CMS {@code secure} webapp {@code
 * conf/perc} properties {@code perc-email.properties} (SMTP), {@code perc-encryption.properties}
 * and {@code perc-secured-sections.properties} (LDAP/login/web-server settings). Deployed DTS
 * resolution prefers the operator override under {@code Deployment/Server/conf/perc/} (the
 * {@code file:${catalina.home}/conf/perc/…} location the service {@code beans.xml} files load
 * after the packaged {@code WEB-INF} copy, and the first location {@code
 * PSConfigurableApplicationContext} checks for {@code perc-context.properties}) and falls back to
 * the exploded webapp {@code webapps/<service>/WEB-INF/} copy; CMS secure resolution prefers
 * {@code sys_resources/webapps/secure/conf/perc/} under the install root and falls back to the
 * exploded Jetty {@code webapps/secure/conf/perc/} copy. The packaged {@code WEB-INF} values
 * and the {@code conf/perc} override are merged per key (override wins), matching the {@code
 * beans.xml} property-placeholder loading, so a partial operator override never hides packaged
 * settings. Catalog keys are service/file-scoped
 * ({@code dts.<service>.<rawKey>}, {@code secure.<rawKey>}) so identical raw keys in different
 * services never collide. {@code recaptcha.secret}, {@code email.password}, {@code
 * cacheMgr.password} and {@code ldap.manager.password} are always masked, as is any value
 * classified credential-bearing or wrapped in {@code ENC(...)} (never returned raw in list,
 * detail, or export output).
 *
 * <p>The webapp descriptor, connector, and macro domains (#9559, Slice of #9029) extend the same
 * discovery to the CMS Jetty web defaults {@code perc-webdefault.xml} (default/JSP servlet
 * settings, session timeout, welcome files, TRACE security constraints, and summarized MIME/locale
 * mapping counts), the Jetty webapp context descriptors {@code CI_Home.xml} / {@code EI_Home.xml}
 * / {@code Rhythmyx.xml} plus the {@code CI_Home} / {@code EI_Home} {@code WEB-INF/web.xml}
 * descriptors, the DTS Tomcat 11 {@code web.xml} (bounded servlet/session/welcome settings and a
 * summarized MIME-mapping count, never a 1000-row flatten), the p13n IIS connector properties
 * {@code rewrite.properties} / {@code uriworkermap.properties} / {@code workers.properties}, and
 * the {@code system/config} {@code sys_macros.xml} macro definitions. All entries are read-only
 * Admin, XML parses XXE-safely, credential-named values are masked, and absent optional files
 * contribute nothing.
 *
 * <p>The remaining Server/JVM-Jetty and Security/Auth domains (#9761, Slice of #9029) extend the
 * same discovery to the CMS Jetty module descriptors {@code modules/*.mod} under
 * {@code jetty/defaults/modules} (or {@code jetty/base/modules} overrides) — {@code perc.mod},
 * {@code perc-config.mod}, {@code perc-ds.mod}, {@code perc-logging.mod}, {@code perc-mq.mod},
 * {@code jvm.mod}, and {@code contrast.mod} — parsing their live {@code [ini]} properties,
 * {@code [exec]} JVM arguments, and path/dependency list sections ({@code [xml]}, {@code [lib]},
 * {@code [files]}, {@code [depend]}/{@code [depends]}, {@code [optional]}, {@code [provides]},
 * {@code [tags]}); {@code [description]} prose and the {@code [ini-template]} example block in
 * {@code jvm.mod}/{@code contrast.mod} are not live configuration and are not surfaced. The slice
 * also covers {@code rxconfig/Server/clientproxy.properties} (the legacy outbound HTTP proxy
 * fallback; its shipped entries are commented out, so it contributes nothing until an operator
 * uncomments {@code proxyserver}/{@code proxyport}), the {@code config.xml}
 * {@code PSXJavaPluginConfig} attributes (the last undiscovered {@code config.xml} section), and
 * the {@code rxconfig/secure/.key} instance encryption key plus the shipped
 * {@code rxconfig/secure/.legacy-key} (category {@code Security}): both key files surface only as
 * always-masked secret entries — the raw key material is carried internally as a secret raw value
 * and never returned by list, detail, or export output. Credential-bearing {@code [exec]}
 * arguments, {@code [ini]} properties, and Java-plugin values mask through the same heuristics as
 * every other domain.
 *
 * <p>The remaining deployed configuration files (#9780, Slice of #9029) extend the same discovery
 * after auditing each file's deployed layout and runtime consumer: {@code rxconfig/Server/fop.config}
 * (Apache FOP PDF rendering settings read by the toolkit FOP assembler; category {@code
 * Publishing}: version, base URL, source/target resolution, default page settings, and per-renderer
 * settings/filter lists/fonts); {@code rxconfig/Categories/default.xml} (category tree URL read by
 * the page category configuration DAO via {@code PSPageCategoryService}) and {@code
 * web_resources/categories/tree.xml} (the legacy category tree the category unmarshaller
 * transforms once into {@code rx_resources/category/category.xml}; shipped empty with only the
 * root label and node count surfaced, bounded node detail); {@code
 * rxconfig/Server/ContentEditors/ContentEditorSystemDef.xml} (loaded by the object store content
 * editor system definition; cache timeout, system fieldset name/count/fields, system-locator
 * backend alias/datasource fields, table references, command-handler stylesheet lists,
 * application-flow handlers, section-link requests, command-handler exits, init params, and
 * display-mapper summary — backend credential password/userId children mask through the shared
 * heuristics); the active {@code rxconfig/Installer/InstallPackages.xml} startup package list plus
 * the deployed {@code InstallPackages.upgrade.xml} template when present (the source {@code
 * system/config/PackageInstaller/InstallPackages.{dev,new,upgrade}.xml} files are installer-time
 * seeds copied to the active list, not live runtime configuration, and are not surfaced); {@code
 * rxconfig/Server/sys_DatabaseFunctionDefs.xml} (loaded by the database function manager: per
 * standard function its driver list and per-driver SQL body/param names, {@code *} driver keyed
 * {@code any}); and the live Velocity files actually read at runtime — {@code
 * rxconfig/Server/velocity.properties} (Velocity assembler), {@code
 * rxconfig/Server/velocity-precompile.properties} (precompile autocorrect rules), and {@code
 * webapps/Rhythmyx/WEB-INF/config/velocity/tools.xml} (JEXL/Velocity tools configuration). The
 * staged {@code rxconfig/velocity/<version>/config/} templates copied there by the installer and
 * version switcher are not separately live configuration, and the legacy {@code system/config/macros.xml}
 * is not loaded by the runtime (the macros loader reads {@code rxconfig/Server/sys_macros.xml},
 * already covered by #9559, and {@code rxconfig/Server/rx_macros.xml}), so neither is surfaced.
 * Every entry is read-only Admin, restart-required, parsed XXE-safely, and masked through the
 * existing secret heuristics; absent optional files contribute nothing.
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
  static final String SOURCE_PERC_CONTEXT_PROPERTIES = "perc-context.properties";
  static final String SOURCE_PERC_FORM_PROCESSOR_PROPERTIES = "perc-form-processor.properties";
  static final String SOURCE_PERC_EMAIL_PROPERTIES = "perc-email.properties";
  static final String SOURCE_PERC_MEMBERSHIP_SERVICES_PROPERTIES =
      "perc-membership-services.properties";
  static final String SOURCE_CACHE_MANAGE_PROPERTIES = "cacheManage.properties";
  static final String SOURCE_PERC_METADATA_SERVICES_PROPERTIES =
      "perc-metadata-services.properties";
  static final String SOURCE_PERC_POLLS_SERVICES_PROPERTIES = "perc-polls-services.properties";
  static final String SOURCE_PERC_ENCRYPTION_PROPERTIES = "perc-encryption.properties";
  static final String SOURCE_PERC_SECURED_SECTIONS_PROPERTIES = "perc-secured-sections.properties";
  static final String SOURCE_PERC_WEBDEFAULT_XML = "perc-webdefault.xml";
  static final String SOURCE_TOMCAT_WEB_XML = "web.xml";
  static final String SOURCE_JETTY_WEBAPP_CI_HOME_XML = "CI_Home.xml";
  static final String SOURCE_JETTY_WEBAPP_EI_HOME_XML = "EI_Home.xml";
  static final String SOURCE_JETTY_WEBAPP_RHYTHMYX_XML = "Rhythmyx.xml";
  static final String SOURCE_IIS_REWRITE_PROPERTIES = "rewrite.properties";
  static final String SOURCE_IIS_URIWORKERMAP_PROPERTIES = "uriworkermap.properties";
  static final String SOURCE_IIS_WORKERS_PROPERTIES = "workers.properties";
  static final String SOURCE_SYS_MACROS_XML = "sys_macros.xml";
  static final String SOURCE_PERC_MOD = "perc.mod";
  static final String SOURCE_PERC_CONFIG_MOD = "perc-config.mod";
  static final String SOURCE_PERC_DS_MOD = "perc-ds.mod";
  static final String SOURCE_PERC_LOGGING_MOD = "perc-logging.mod";
  static final String SOURCE_PERC_MQ_MOD = "perc-mq.mod";
  static final String SOURCE_JVM_MOD = "jvm.mod";
  static final String SOURCE_CONTRAST_MOD = "contrast.mod";
  static final String SOURCE_CLIENTPROXY_PROPERTIES = "clientproxy.properties";
  static final String SOURCE_SECURE_KEY = ".key";
  static final String SOURCE_SECURE_LEGACY_KEY = ".legacy-key";
  static final String SOURCE_FOP_CONFIG = "fop.config";
  static final String SOURCE_CATEGORIES_DEFAULT_XML = "default.xml";
  static final String SOURCE_CATEGORIES_TREE_XML = "tree.xml";
  static final String SOURCE_CONTENT_EDITOR_SYSTEM_DEF_XML = "ContentEditorSystemDef.xml";
  static final String SOURCE_INSTALL_PACKAGES_XML = "InstallPackages.xml";
  static final String SOURCE_INSTALL_PACKAGES_UPGRADE_XML = "InstallPackages.upgrade.xml";
  static final String SOURCE_SYS_DATABASE_FUNCTION_DEFS_XML = "sys_DatabaseFunctionDefs.xml";
  static final String SOURCE_VELOCITY_PROPERTIES = "velocity.properties";
  static final String SOURCE_VELOCITY_PRECOMPILE_PROPERTIES = "velocity-precompile.properties";
  static final String SOURCE_VELOCITY_TOOLS_XML = "tools.xml";

  /** Per-handler {@code requestHandlers/*.xml} files shipped under {@code system/config} (#9399). */
  static final List<String> REQUEST_HANDLER_FILES =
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
  static final String CATEGORY_CACHE = "Cache";

  /** One deployed CMS Jetty module descriptor (#9761): source file, catalog key token, category. */
  private record JettyModuleSource(String sourceFile, String token, String category) {}

  /** The seven Percussion CMS Jetty module descriptors shipped under {@code modules/} (#9761). */
  private static final List<JettyModuleSource> JETTY_MODULE_SOURCES =
      List.of(
          new JettyModuleSource(SOURCE_PERC_MOD, "perc", CATEGORY_SERVER),
          new JettyModuleSource(SOURCE_PERC_CONFIG_MOD, "perc-config", CATEGORY_SERVER),
          new JettyModuleSource(SOURCE_PERC_DS_MOD, "perc-ds", CATEGORY_DATASOURCES),
          new JettyModuleSource(SOURCE_PERC_LOGGING_MOD, "perc-logging", CATEGORY_LOGGING),
          new JettyModuleSource(SOURCE_PERC_MQ_MOD, "perc-mq", CATEGORY_MESSAGING),
          new JettyModuleSource(SOURCE_JVM_MOD, "jvm", CATEGORY_JVM),
          new JettyModuleSource(SOURCE_CONTRAST_MOD, "contrast", CATEGORY_JVM));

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
      if (definitionsByKey.putIfAbsent(definition.key(), definition) == null && rawValue != null) {
        // A retained definition may legitimately have no raw value yet (a CMS logger with no
        // explicit level, #9836): absent-from-the-map reads back as null (= unset) exactly like
        // every other unset key, and {@link Map#copyOf} in {@link #toDiscovery} rejects nulls.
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
        path, SOURCE_LOG4J2, "log4j2.", acc, ConfigurationCatalog.VISIBILITY_DEVELOPER, true);
  }

  /**
   * Parse one log4j2 XML file into logger level and appender path entries. The CMS {@code
   * log4j2.xml} keeps its #9122 key names ({@code log4j2.*}, DEVELOPER visibility); DTS
   * per-service and Tomcat log4j2 files (#9271) pass a {@code dts.log4j2.<service>.} key prefix
   * and ADMIN visibility.
   *
   * <p>{@code writableLoggerLevels} (#9836) is true only for the CMS file: its logger levels are
   * promoted from read-only discovery to typed writable enum entries (backup/audit/rollback via
   * the adaptor). Appender paths in every log4j2 file — CMS included — and every level in the
   * DTS/Tomcat files stay read-only.
   */
  private static void parseLog4j2(
      Path path,
      String sourceFile,
      String keyPrefix,
      Accumulator acc,
      String visibility,
      boolean writableLoggerLevels) {
    Document doc = parseXmlQuietly(path, sourceFile);
    if (doc == null) {
      return;
    }
    addLoggerLevelEntries(doc, acc, keyPrefix, sourceFile, visibility, writableLoggerLevels);
    addAppenderEntries(doc, acc, keyPrefix, sourceFile, visibility);
  }

  private static void addLoggerLevelEntries(
      Document doc,
      Accumulator acc,
      String keyPrefix,
      String sourceFile,
      String visibility,
      boolean writableLoggerLevels) {
    for (String tag : LOGGER_TAGS) {
      NodeList loggers = doc.getElementsByTagName(tag);
      for (int i = 0; i < loggers.getLength(); i++) {
        if (!(loggers.item(i) instanceof Element logger)) {
          continue;
        }
        String name = StringUtils.trimToNull(logger.getAttribute("name"));
        boolean root = tag.equals("Root") || tag.equals("AsyncRoot");
        String keyName = name != null ? name : (root ? "root" : null);
        if (keyName == null) {
          continue;
        }
        String level = StringUtils.trimToNull(logger.getAttribute("level"));
        if (level == null && !writableLoggerLevels) {
          continue; // Read-only domains: no explicit level — the logger inherits; nothing to show.
        }
        // Writable CMS loggers (#9836): retain the definition even with no explicit level, so a
        // reset-to-default (which removes the attribute) or a never-set inherited logger stays
        // discoverable — history/rollback/re-set remain reachable instead of a 404 after reset.
        // The raw value is then null (unset/inherited); read-only/DTS loggers keep the skip above.
        // Preserve the logger name verbatim so distinct names never collide on a lossy
        // sanitization (a/b vs a-b) and existing CMS log4j2 keys keep their identity.
        String key = keyPrefix + "logger." + keyName + ".level";
        String display = root && name == null ? "Root logger level" : "Logger level: " + keyName;
        boolean writable =
            writableLoggerLevels && ConfigurationCatalog.isCmsLog4j2LoggerLevelKey(key);
        addLoggerLevelEntry(acc, key, display, keyName, sourceFile, level, writable, visibility);
      }
    }
  }

  /** Add one logger-level entry: promoted writable CMS levels (#9836) or a read-only row. */
  private static void addLoggerLevelEntry(
      Accumulator acc,
      String key,
      String display,
      String keyName,
      String sourceFile,
      String level,
      boolean writable,
      String visibility) {
    if (writable) {
      // Promoted CMS logger level (#9836): typed writable enum (the pattern-based
      // LOG4J2_LEVEL_VALUES rule in ConfigurationCatalog supplies allowedValues and the
      // 400 validation), restart-required like the read-only row it replaces. The raw
      // value is canonicalized to upper case so the shipped mixed-case spellings match
      // the enum vocabulary; a null shipped default means reset-to-default removes the
      // explicit level (the logger then inherits) — and a null live level (reset, or never
      // set) still adds this writable definition with a null raw value, so the logger
      // stays editable/rollback-able instead of vanishing from the catalog.
      String description =
          level == null
              ? "No explicit level is set for logger '"
                  + keyName
                  + "' in "
                  + sourceFile
                  + " (it inherits). Setting one backs up "
                  + sourceFile
                  + ", rewrites only this logger's level, and requires a restart to apply."
              : "Level configured for logger '"
                  + keyName
                  + "' in "
                  + sourceFile
                  + ". Changing it backs up "
                  + sourceFile
                  + ", rewrites only this logger's level, and requires a restart to apply.";
      acc.add(
          writableDef(
              key,
              display,
              description,
              CATEGORY_LOGGING,
              sourceFile,
              "string",
              valueLooksCredentialBearing(level),
              true,
              visibility),
          ConfigurationCatalog.normalizeLog4j2Level(level));
    } else {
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
   * quoted credential containing {@code ;}/{@code ?}/{@code @} is not split early). The per-char
   * state machine is switch-driven (#9167, formerly cognitive 30); matching semantics unchanged.
   */
  private static int firstUnquotedDelimiter(String value, int from, String delimiters) {
    char quote = 0;
    int braceDepth = 0;
    for (int i = from; i < value.length(); i++) {
      char c = value.charAt(i);
      if (quote != 0) {
        quote = (c == quote) ? 0 : quote;
        continue;
      }
      // Structural characters (quotes/braces) are handled before the delimiter
      // check, exactly as the former if/else-if ladder did — a delimiter char
      // is only matched in the default branch, outside quotes and braces.
      switch (c) {
        case '"', '\'' -> quote = c;
        case '{' -> braceDepth++;
        case '}' -> {
          if (braceDepth > 0) {
            braceDepth--;
          }
        }
        default -> {
          if (braceDepth == 0 && delimiters.indexOf(c) >= 0) {
            return i;
          }
        }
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
        flagIndex = addJvmIniLine(defs, values, line, flagIndex);
      }
    }
    for (Map.Entry<String, ConfigurationCatalog.Definition> entry : defs.entrySet()) {
      acc.add(entry.getValue(), values.get(entry.getKey()));
    }
  }

  /**
   * Classify one {@code jvm.ini} line (#9167; formerly the inline ladder in {@link #addJvmIni},
   * cognitive 29) and return the updated generic-flag index: heap flags and {@code -D} system
   * properties leave it unchanged; any other {@code -} flag consumes the next index in file
   * order. Dispatch order and conditions are unchanged.
   */
  private static int addJvmIniLine(
      Map<String, ConfigurationCatalog.Definition> defs,
      Map<String, String> values,
      String line,
      int flagIndex) {
    if (line.startsWith("-Xms") && line.length() > 4) {
      putJvmEntry(defs, values, "jvm.xms", line.substring(4).trim(), "string", false);
      return flagIndex;
    }
    if (line.startsWith("-Xmx") && line.length() > 4) {
      putJvmEntry(defs, values, "jvm.xmx", line.substring(4).trim(), "string", false);
      return flagIndex;
    }
    if (line.startsWith("-D")) {
      addJvmSystemProperty(defs, values, line);
      return flagIndex;
    }
    if (line.startsWith("-")) {
      int nextFlagIndex = flagIndex + 1;
      addJvmFlag(defs, values, nextFlagIndex, line);
      return nextFlagIndex;
    }
    return flagIndex;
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
          Map.entry("DISABLED", "Disabled startup processes"),
          Map.entry("RXFIX", "Startup RxFix processes"),
          Map.entry("PSTouchFiles", "Touch web resources at startup"),
          Map.entry("PSRemovePostEditionTasks", "Remove post-edition tasks at startup"),
          Map.entry("PSImportCustCertificates", "Import customer certificates at startup"),
          Map.entry("PSRotateSecureKey", "Rotate secure key at startup"),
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
   * the DTS realm/Tomcat-users files and remaining {@code system/config} routing/operational
   * files #9399, plus the DTS service-webapp and CMS {@code secure}-webapp properties #9480, plus
   * the Jetty webapp defaults/descriptors, Tomcat 11 web.xml, IIS connector properties, and
   * sys_macros.xml definitions #9559, plus the CMS Jetty module descriptors, clientproxy, and
   * secure key files #9761, plus the remaining deployed FOP, Categories, content editor system
   * definition, installer package, database function, and Velocity files #9780). Missing files
   * contribute no entries.
   */
  static Discovery discoverAll() {
    Accumulator acc = new Accumulator();
    acc.addAll(discover());
    discoverSystemConfig(systemConfigFiles(), acc);
    discoverSystemRouting(systemRoutingConfigFiles(), acc);
    discoverDts(dtsConfigFiles(), acc);
    discoverJettyRuntime(jettyRuntimeConfigFiles(), acc);
    discoverJettyModules(jettyModuleConfigFiles(), acc);
    discoverServerSecurity(serverSecurityConfigFiles(), acc);
    discoverSecureWebapp(secureWebappConfigFiles(), acc);
    discoverJettyWebapp(jettyWebappConfigFiles(), acc);
    discoverDtsWebContainer(dtsWebContainerConfigFiles(), acc);
    discoverSysMacros(firstExistingFile(systemConfigCandidates(SOURCE_SYS_MACROS_XML)), acc);
    discoverRemainingDeployed(remainingDeployedConfigFiles(), acc);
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
      // Promoted operator knobs (#9906) are typed writable; action/URI mappings stay read-only.
      addPromotedSystemPropertiesFile(
          files.auditLogProperties(),
          SOURCE_AUDIT_LOG_PROPERTIES,
          CATEGORY_AUDIT,
          "auditLog",
          "Audit log",
          ConfigurationCatalog.AUDIT_LOG_PROMOTED_RAW_KEYS,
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
      // Promoted startup flags/lists (#9906) are typed writable; any other key stays read-only.
      addPromotedSystemPropertiesFile(
          files.startupProcessManagerProperties(),
          SOURCE_STARTUP_PROCESS_MANAGER_PROPERTIES,
          CATEGORY_DIAGNOSTICS,
          "startupProcessManager",
          "Startup process",
          ConfigurationCatalog.STARTUP_PROCESS_MANAGER_PROMOTED_RAW_KEYS,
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
   * Resolved remaining {@code system/config} routing/operational files (#9399; any component may
   * be {@code null}/absent). The per-handler file list follows the fixed order of {@link
   * #REQUEST_HANDLER_FILES}. Tests supply fixture paths through {@link #of}.
   */
  record SystemRoutingConfigFiles(
      Path addThumbnailUrlProperties,
      Path requestHandlersXml,
      List<Path> requestHandlerFiles,
      Path mimemapProperties,
      Path sysPackageConfigurationXml,
      Path sysDependencyMapXml,
      Path sysLibraryLoaderXml,
      Path csmapsXml,
      Path rwProcessesXml,
      Path sysProcessesXml) {

    SystemRoutingConfigFiles {
      requestHandlerFiles =
          requestHandlerFiles == null ? List.of() : List.copyOf(requestHandlerFiles);
    }

    static SystemRoutingConfigFiles of(
        Path addThumbnailUrlProperties,
        Path requestHandlersXml,
        List<Path> requestHandlerFiles,
        Path mimemapProperties,
        Path sysPackageConfigurationXml,
        Path sysDependencyMapXml,
        Path sysLibraryLoaderXml,
        Path csmapsXml,
        Path rwProcessesXml,
        Path sysProcessesXml) {
      return new SystemRoutingConfigFiles(
          addThumbnailUrlProperties,
          requestHandlersXml,
          requestHandlerFiles,
          mimemapProperties,
          sysPackageConfigurationXml,
          sysDependencyMapXml,
          sysLibraryLoaderXml,
          csmapsXml,
          rwProcessesXml,
          sysProcessesXml);
    }

    static SystemRoutingConfigFiles none() {
      return of(null, null, List.of(), null, null, null, null, null, null, null);
    }

    /** Resolve the routing files under one {@code rxconfig/Server} directory (portable joins). */
    static SystemRoutingConfigFiles under(Path rxConfigDir) {
      List<Path> handlerFiles = new ArrayList<>();
      for (String fileName : REQUEST_HANDLER_FILES) {
        handlerFiles.add(rxConfigDir.resolve("requestHandlers").resolve(fileName));
      }
      return of(
          rxConfigDir.resolve(SOURCE_ADD_THUMBNAIL_URL_PROPERTIES),
          rxConfigDir.resolve(SOURCE_REQUEST_HANDLERS_XML),
          handlerFiles,
          rxConfigDir.resolve(SOURCE_MIMEMAP_PROPERTIES),
          rxConfigDir.resolve("Deployer").resolve(SOURCE_SYS_PACKAGE_CONFIGURATION_XML),
          rxConfigDir.resolve("Deployment").resolve(SOURCE_SYS_DEPENDENCY_MAP_XML),
          rxConfigDir.resolve(SOURCE_SYS_LIBRARY_LOADER_XML),
          rxConfigDir.resolve(SOURCE_CSMAPS_XML),
          rxConfigDir.resolve(SOURCE_RW_PROCESSES_XML),
          rxConfigDir.resolve(SOURCE_SYS_PROCESSES_XML));
    }
  }

  /**
   * Parse the given {@code system/config} routing/operational files (#9399; any may be {@code
   * null}/absent). Absent or unreadable files contribute no entries; malformed or entity-bearing
   * XML contributes none for that file.
   */
  static Discovery discoverSystemRouting(SystemRoutingConfigFiles files) {
    Accumulator acc = new Accumulator();
    discoverSystemRouting(files, acc);
    return acc.toDiscovery();
  }

  private static void discoverSystemRouting(SystemRoutingConfigFiles files, Accumulator acc) {
    if (files == null) {
      return;
    }
    if (isRegular(files.addThumbnailUrlProperties())) {
      addSystemPropertiesFile(
          files.addThumbnailUrlProperties(),
          SOURCE_ADD_THUMBNAIL_URL_PROPERTIES,
          CATEGORY_SERVER,
          "thumbnailUrl",
          "Thumbnail URL mapping",
          null,
          acc);
    }
    if (isRegular(files.requestHandlersXml())) {
      parseRequestHandlers(files.requestHandlersXml(), acc);
    }
    for (Path handlerFile : files.requestHandlerFiles()) {
      if (!isRegular(handlerFile)) {
        continue;
      }
      String fileName = handlerFile.getFileName().toString();
      switch (fileName) {
        case "agentmanager.xml" -> parseAgentManager(handlerFile, acc);
        case "compare.xml" -> parseCompareOptions(handlerFile, acc);
        case "globaltemplates.xml" -> parseGlobalTemplateOptions(handlerFile, acc);
        case "jobhandler.xml" -> parseJobHandler(handlerFile, acc);
        case "storedActions.xml" -> parseStoredActions(handlerFile, acc);
        default -> {
          // activeassembly.xml / webservices.xml ship as an empty <root/> (future use, no
          // settings to discover); any other handler file is ignored rather than guessed at.
        }
      }
    }
    if (isRegular(files.mimemapProperties())) {
      addSystemPropertiesFile(
          files.mimemapProperties(),
          SOURCE_MIMEMAP_PROPERTIES,
          CATEGORY_SERVER,
          "mimemap",
          "MIME mapping",
          null,
          acc);
    }
    if (isRegular(files.sysPackageConfigurationXml())) {
      parsePackageConfiguration(files.sysPackageConfigurationXml(), acc);
    }
    if (isRegular(files.sysDependencyMapXml())) {
      parseDependencyMap(files.sysDependencyMapXml(), acc);
    }
    if (isRegular(files.sysLibraryLoaderXml())) {
      parseLibraryLoader(files.sysLibraryLoaderXml(), acc);
    }
    if (isRegular(files.csmapsXml())) {
      parseCsMaps(files.csmapsXml(), acc);
    }
    if (isRegular(files.rwProcessesXml())) {
      parseProcesses(files.rwProcessesXml(), SOURCE_RW_PROCESSES_XML, "rwProcesses", acc);
    }
    if (isRegular(files.sysProcessesXml())) {
      parseProcesses(files.sysProcessesXml(), SOURCE_SYS_PROCESSES_XML, "sysProcesses", acc);
    }
  }

  /** Production {@code system/config} routing resolution (#9399): deployed dir, then layouts. */
  static SystemRoutingConfigFiles systemRoutingConfigFiles() {
    List<Path> handlerFiles = new ArrayList<>();
    for (String fileName : REQUEST_HANDLER_FILES) {
      Path found =
          firstExistingFile(
              systemConfigSubdirCandidates(List.of("requestHandlers"), fileName));
      if (found != null) {
        handlerFiles.add(found);
      }
    }
    List<Path> deployedBases = deployedLayoutBases();
    return new SystemRoutingConfigFiles(
        firstExistingFile(systemConfigCandidates(SOURCE_ADD_THUMBNAIL_URL_PROPERTIES)),
        firstExistingFile(systemConfigCandidates(SOURCE_REQUEST_HANDLERS_XML)),
        handlerFiles,
        firstExistingFile(systemConfigCandidates(SOURCE_MIMEMAP_PROPERTIES)),
        resolveSysPackageConfiguration(deployedBases),
        resolveSysDependencyMap(deployedBases),
        firstExistingFile(systemConfigCandidates(SOURCE_SYS_LIBRARY_LOADER_XML)),
        firstExistingFile(systemConfigCandidates(SOURCE_CSMAPS_XML)),
        firstExistingFile(systemConfigCandidates(SOURCE_RW_PROCESSES_XML)),
        firstExistingFile(systemConfigCandidates(SOURCE_SYS_PROCESSES_XML)));
  }

  /**
   * Install roots for the deployed dependency-map layouts: the {@code jetty.base}/rx-dir bases
   * ({@link #baseCandidates()}) plus the grandparent of the deployed {@code rxconfig/Server}
   * directory (the CMS assembly root) when it can be resolved. Deduplicated, order-preserving.
   */
  private static List<Path> deployedLayoutBases() {
    Set<Path> bases = new LinkedHashSet<>(baseCandidates());
    try {
      Path rxConfigDir = Path.of(PSServer.getRxConfigDir());
      Path assemblyRoot =
          rxConfigDir.getParent() == null ? null : rxConfigDir.getParent().getParent();
      if (assemblyRoot != null) {
        bases.add(assemblyRoot);
      }
    } catch (RuntimeException e) {
      log.debug(
          "Unable to resolve rxconfig dir for deployed dependency-map discovery: {}",
          e.getMessage());
    }
    return new ArrayList<>(bases);
  }

  /**
   * Deployed {@code sys_PackageConfiguration.xml} under any supplied install root: the installer
   * ({@code installDistributionFiles.xml}) copies {@code Deployer/sys_PackageConfiguration.xml}
   * to {@code sys_Packager/server/cfg/} on an installed CMS, so that location must be searched
   * (portable {@link Path} joins) — not only the {@code rxconfig/Server/Deployer} and source-tree
   * layouts. Package-visible for the installed-layout regression test.
   */
  static Path findDeployedSysPackageConfiguration(List<Path> bases) {
    return firstExistingUnderAny(
        bases,
        List.of(
            List.of(
                "sys_Packager", "server", "cfg", SOURCE_SYS_PACKAGE_CONFIGURATION_XML)));
  }

  /**
   * Deployed {@code sys_DependencyMap.xml} under any supplied install root: the installer copies
   * {@code Deployment/sys_DependencyMap.xml} to {@code sys_MultiServerManager/server/cfg/} on an
   * installed CMS. Package-visible for the installed-layout regression test.
   */
  static Path findDeployedSysDependencyMap(List<Path> bases) {
    return firstExistingUnderAny(
        bases,
        List.of(
            List.of(
                "sys_MultiServerManager",
                "server",
                "cfg",
                SOURCE_SYS_DEPENDENCY_MAP_XML)));
  }

  /**
   * Package configuration resolution (#9399): the deployed {@code sys_Packager/server/cfg}
   * location under any install root wins; the {@code rxconfig/Server/Deployer} and source-tree
   * {@code system/config/Deployer} layouts are fallbacks.
   */
  static Path resolveSysPackageConfiguration(List<Path> bases) {
    Path deployed = findDeployedSysPackageConfiguration(bases);
    if (deployed != null) {
      return deployed;
    }
    return firstExistingFile(
        systemConfigSubdirCandidates(
            List.of("Deployer"), SOURCE_SYS_PACKAGE_CONFIGURATION_XML));
  }

  /**
   * Dependency-map resolution (#9399): the deployed
   * {@code sys_MultiServerManager/server/cfg} location under any install root wins; the
   * {@code rxconfig/Server/Deployment} and source-tree {@code system/config/Deployment} layouts
   * are fallbacks.
   */
  static Path resolveSysDependencyMap(List<Path> bases) {
    Path deployed = findDeployedSysDependencyMap(bases);
    if (deployed != null) {
      return deployed;
    }
    return firstExistingFile(
        systemConfigSubdirCandidates(
            List.of("Deployment"), SOURCE_SYS_DEPENDENCY_MAP_XML));
  }

  /**
   * Shared bounded-XML helper for the #9399 routing parsers: parse with {@link
   * #DTD_SAFE_OPTIONS} (the shipped {@code compare.xml}/{@code storedActions.xml} declare an
   * external DTD; the declaration is tolerated but the DTD is never fetched and entities never
   * resolve) and return the root element, or {@code null} when malformed/entity-bearing.
   */
  private static Element parseRoutingXmlRoot(Path path, String sourceFile) {
    Document doc = parseXmlQuietly(path, sourceFile, DTD_SAFE_OPTIONS);
    return doc == null ? null : doc.getDocumentElement();
  }

  /** Trimmed attribute value, or {@code null} when absent/blank (blank values emit no entry). */
  private static String attrValue(Element element, String attribute) {
    return element == null ? null : StringUtils.trimToNull(element.getAttribute(attribute));
  }

  /** Direct children with the given local tag, in document order. */
  private static List<Element> childElementsNamed(Element parent, String tag) {
    List<Element> named = new ArrayList<>();
    for (Element child : childElements(parent)) {
      if (tag.equals(localTag(child))) {
        named.add(child);
      }
    }
    return named;
  }

  /**
   * Parse {@code RequestHandlers.xml} (#9399): per {@code RequestHandlerDef} in document order,
   * its {@code handlerName}/{@code className}/{@code configFile} attributes plus each {@code
   * RequestRoot} base name and request types (category {@code Server}).
   */
  private static void parseRequestHandlers(Path path, Accumulator acc) {
    Element root = parseRoutingXmlRoot(path, SOURCE_REQUEST_HANDLERS_XML);
    if (root == null) {
      return;
    }
    List<Element> handlers = childElementsNamed(root, "RequestHandlerDef");
    for (int i = 0; i < handlers.size(); i++) {
      Element handler = handlers.get(i);
      String base = "requestHandlers.handler." + i;
      String label = "Request handler " + i;
      addRoutingValue(acc, base + ".handlerName", label + " name", CATEGORY_SERVER,
          SOURCE_REQUEST_HANDLERS_XML, attrValue(handler, "handlerName"));
      addRoutingValue(acc, base + ".className", label + " class", CATEGORY_SERVER,
          SOURCE_REQUEST_HANDLERS_XML, attrValue(handler, "className"));
      addRoutingValue(acc, base + ".configFile", label + " config file", CATEGORY_SERVER,
          SOURCE_REQUEST_HANDLERS_XML, attrValue(handler, "configFile"));
      List<Element> rootsList = new ArrayList<>();
      for (Element roots : childElementsNamed(handler, "RequestRoots")) {
        rootsList.addAll(childElementsNamed(roots, "RequestRoot"));
      }
      for (int r = 0; r < rootsList.size(); r++) {
        Element requestRoot = rootsList.get(r);
        String rootBase = base + ".requestRoot." + r;
        addRoutingValue(acc, rootBase + ".baseName", label + " root " + r + " base name",
            CATEGORY_SERVER, SOURCE_REQUEST_HANDLERS_XML, attrValue(requestRoot, "baseName"));
        List<Element> types = childElementsNamed(requestRoot, "RequestType");
        for (int t = 0; t < types.size(); t++) {
          addRoutingValue(acc, rootBase + ".requestType." + t,
              label + " root " + r + " request type " + t, CATEGORY_SERVER,
              SOURCE_REQUEST_HANDLERS_XML,
              StringUtils.trimToNull(types.get(t).getTextContent()));
        }
      }
    }
  }

  /**
   * Parse {@code requestHandlers/agentmanager.xml} (#9399): per {@code agent} in document order,
   * its {@code name}/{@code servicetype} attributes, {@code class} text, and {@code schedule}
   * delay/interval (category {@code Diagnostics} — scheduled server agents).
   */
  private static void parseAgentManager(Path path, Accumulator acc) {
    Element root = parseRoutingXmlRoot(path, "agentmanager.xml");
    if (root == null) {
      return;
    }
    List<Element> agents = childElementsNamed(root, "agent");
    for (int i = 0; i < agents.size(); i++) {
      Element agent = agents.get(i);
      String base = "requestHandler.agentmanager.agent." + i;
      String label = "Agent " + i;
      addRoutingValue(acc, base + ".name", label + " name", CATEGORY_DIAGNOSTICS,
          "agentmanager.xml", attrValue(agent, "name"));
      addRoutingValue(acc, base + ".servicetype", label + " service type", CATEGORY_DIAGNOSTICS,
          "agentmanager.xml", attrValue(agent, "servicetype"));
      for (Element child : childElements(agent)) {
        String tag = localTag(child);
        if ("class".equals(tag)) {
          addRoutingValue(acc, base + ".class", label + " class", CATEGORY_DIAGNOSTICS,
              "agentmanager.xml", StringUtils.trimToNull(child.getTextContent()));
        } else if ("schedule".equals(tag)) {
          addRoutingValue(acc, base + ".schedule.delay", label + " schedule delay",
              CATEGORY_DIAGNOSTICS, "agentmanager.xml", attrValue(child, "delay"));
          addRoutingValue(acc, base + ".schedule.interval", label + " schedule interval",
              CATEGORY_DIAGNOSTICS, "agentmanager.xml", attrValue(child, "interval"));
        }
      }
    }
  }

  /** Parse {@code requestHandlers/compare.xml} (#9399): each {@code option/@name} text value. */
  private static void parseCompareOptions(Path path, Accumulator acc) {
    Element root = parseRoutingXmlRoot(path, "compare.xml");
    if (root == null) {
      return;
    }
    for (Element options : childElementsNamed(root, "options")) {
      for (Element option : childElementsNamed(options, "option")) {
        String name = attrValue(option, "name");
        if (name == null) {
          continue;
        }
        addRoutingValue(acc, "requestHandler.compare.option." + camelToken(name, name),
            "Compare option " + name, CATEGORY_SERVER, "compare.xml",
            StringUtils.trimToNull(option.getTextContent()));
      }
    }
  }

  /** Parse {@code requestHandlers/globaltemplates.xml} (#9399): each {@code Option/@name} text. */
  private static void parseGlobalTemplateOptions(Path path, Accumulator acc) {
    Element root = parseRoutingXmlRoot(path, "globaltemplates.xml");
    if (root == null) {
      return;
    }
    for (Element option : childElementsNamed(root, "Option")) {
      String name = attrValue(option, "name");
      if (name == null) {
        continue;
      }
      addRoutingValue(acc, "requestHandler.globaltemplates.option." + camelToken(name, name),
          "Global template option " + name, CATEGORY_SERVER, "globaltemplates.xml",
          StringUtils.trimToNull(option.getTextContent()));
    }
  }

  /**
   * Parse {@code requestHandlers/jobhandler.xml} (#9399): the root-level (handler) {@code
   * InitParams} — {@code PSJobHandlerConfiguration} loads them and merges them into every
   * category/job context, so they are effective configuration — then per {@code Category}, its
   * name, init params (name + value; a credential-named param value is force-masked), and jobs
   * (type + class + init params) (category {@code Diagnostics}).
   */
  private static void parseJobHandler(Path path, Accumulator acc) {
    Element root = parseRoutingXmlRoot(path, "jobhandler.xml");
    if (root == null) {
      return;
    }
    addJobInitParams(root, "requestHandler.jobhandler.handler", "Job handler", acc);
    List<Element> categories = new ArrayList<>();
    for (Element cats : childElementsNamed(root, "Categories")) {
      categories.addAll(childElementsNamed(cats, "Category"));
    }
    for (int c = 0; c < categories.size(); c++) {
      Element category = categories.get(c);
      String base = "requestHandler.jobhandler.category." + c;
      String label = "Job category " + c;
      addRoutingValue(acc, base + ".name", label + " name", CATEGORY_DIAGNOSTICS,
          "jobhandler.xml", attrValue(category, "name"));
      addJobInitParams(category, base, label, acc);
      List<Element> jobs = new ArrayList<>();
      for (Element jobsElement : childElementsNamed(category, "Jobs")) {
        jobs.addAll(childElementsNamed(jobsElement, "Job"));
      }
      for (int j = 0; j < jobs.size(); j++) {
        Element job = jobs.get(j);
        String jobBase = base + ".job." + j;
        String jobLabel = label + " job " + j;
        addRoutingValue(acc, jobBase + ".jobType", jobLabel + " type", CATEGORY_DIAGNOSTICS,
            "jobhandler.xml", attrValue(job, "jobType"));
        addRoutingValue(acc, jobBase + ".className", jobLabel + " class", CATEGORY_DIAGNOSTICS,
            "jobhandler.xml", attrValue(job, "className"));
        addJobInitParams(job, jobBase, jobLabel, acc);
      }
    }
  }

  /** Emit {@code InitParams/InitParam} name/value pairs under one job/category base key. */
  private static void addJobInitParams(
      Element parent, String base, String label, Accumulator acc) {
    int index = 0;
    for (Element params : childElementsNamed(parent, "InitParams")) {
      for (Element param : childElementsNamed(params, "InitParam")) {
        String paramBase = base + ".initParam." + index++;
        String name = attrValue(param, "name");
        addRoutingValue(acc, paramBase + ".name", label + " init param name",
            CATEGORY_DIAGNOSTICS, "jobhandler.xml", name);
        String value = attrValue(param, "value");
        if (value != null) {
          boolean forceSecret = name != null && looksSecretKey(name);
          addOperationalXmlValue(acc, paramBase + ".value", label + " init param value",
              CATEGORY_DIAGNOSTICS, "jobhandler.xml", value, forceSecret);
        }
      }
    }
  }

  /**
   * Parse {@code requestHandlers/storedActions.xml} (#9399) with bounded entries: the action-set
   * count plus, per {@code ActionSet}, its name and, per {@code Action}, its name/ignoreError
   * and each {@code PSXParam/@name} (category {@code Server}). The deep DataLocator trees are
   * execution payloads, not scalar settings, so they are not flattened into the catalog.
   */
  private static void parseStoredActions(Path path, Accumulator acc) {
    Element root = parseRoutingXmlRoot(path, "storedActions.xml");
    if (root == null) {
      return;
    }
    List<Element> actionSets = childElementsNamed(root, "ActionSet");
    addRoutingValue(acc, "requestHandler.storedActions.actionSetCount", "Stored action sets",
        CATEGORY_SERVER, "storedActions.xml", String.valueOf(actionSets.size()));
    for (int s = 0; s < actionSets.size(); s++) {
      Element actionSet = actionSets.get(s);
      String setBase = "requestHandler.storedActions.actionSet." + s;
      String setLabel = "Stored action set " + s;
      addRoutingValue(acc, setBase + ".name", setLabel + " name", CATEGORY_SERVER,
          "storedActions.xml", attrValue(actionSet, "name"));
      List<Element> actions = childElementsNamed(actionSet, "Action");
      for (int a = 0; a < actions.size(); a++) {
        Element action = actions.get(a);
        String actionBase = setBase + ".action." + a;
        String actionLabel = setLabel + " action " + a;
        addRoutingValue(acc, actionBase + ".name", actionLabel + " name", CATEGORY_SERVER,
            "storedActions.xml", attrValue(action, "name"));
        addRoutingValue(acc, actionBase + ".ignoreError", actionLabel + " ignore-error flag",
            CATEGORY_SERVER, "storedActions.xml", attrValue(action, "ignoreError"));
        List<Element> params = childElementsNamed(action, "PSXParam");
        for (int p = 0; p < params.size(); p++) {
          addRoutingValue(acc, actionBase + ".param." + p + ".name",
              actionLabel + " param " + p + " name", CATEGORY_SERVER, "storedActions.xml",
              attrValue(params.get(p), "name"));
        }
      }
    }
  }

  /**
   * Emit every attribute of one dependency-def element as an indexed entry ({@code
   * <prefix>.dependencyDef.<i>.<attribute>}); shared by the package-configuration and
   * dependency-map files (#9399, category {@code Publishing}).
   */
  private static void addDependencyDefs(
      Element mapElement, String keyPrefix, String sourceFile, Accumulator acc) {
    List<Element> defs = childElementsNamed(mapElement, "PSXDependencyDef");
    for (int i = 0; i < defs.size(); i++) {
      Element def = defs.get(i);
      String objectType = attrValue(def, "objectType");
      String base = keyPrefix + ".dependencyDef." + i;
      String label = "Dependency definition " + (objectType != null ? objectType : String.valueOf(i));
      for (String attribute : sortedAttributeNames(def)) {
        addRoutingValue(acc, base + "." + camelToken(attribute, attribute), label + " " + attribute,
            CATEGORY_PUBLISHING, sourceFile, attrValue(def, attribute));
      }
    }
  }

  /**
   * Parse {@code Deployer/sys_PackageConfiguration.xml} (#9399): the dependency definitions plus
   * the package deploy order ({@code PkgElement} object/parent types) and uninstall-ignore types
   * (category {@code Publishing}).
   */
  private static void parsePackageConfiguration(Path path, Accumulator acc) {
    Element root = parseRoutingXmlRoot(path, SOURCE_SYS_PACKAGE_CONFIGURATION_XML);
    if (root == null) {
      return;
    }
    for (Element map : childElementsNamed(root, "PSXDependencyMap")) {
      addDependencyDefs(map, "deployer.packageConfiguration", SOURCE_SYS_PACKAGE_CONFIGURATION_XML, acc);
    }
    for (Element order : childElementsNamed(root, "PkgDeployOrder")) {
      List<Element> elements = childElementsNamed(order, "PkgElement");
      for (int i = 0; i < elements.size(); i++) {
        Element element = elements.get(i);
        String base = "deployer.packageConfiguration.deployOrder." + i;
        addRoutingValue(acc, base + ".objectType", "Package deploy-order element " + i + " type",
            CATEGORY_PUBLISHING, SOURCE_SYS_PACKAGE_CONFIGURATION_XML,
            attrValue(element, "objectType"));
        addRoutingValue(acc, base + ".parentType",
            "Package deploy-order element " + i + " parent type", CATEGORY_PUBLISHING,
            SOURCE_SYS_PACKAGE_CONFIGURATION_XML, attrValue(element, "parentType"));
      }
    }
    for (Element ignores : childElementsNamed(root, "UninstallIgnoreTypes")) {
      List<Element> objects = childElementsNamed(ignores, "Object");
      for (int i = 0; i < objects.size(); i++) {
        addRoutingValue(acc, "deployer.packageConfiguration.uninstallIgnoreType." + i + ".type",
            "Uninstall-ignore type " + i, CATEGORY_PUBLISHING,
            SOURCE_SYS_PACKAGE_CONFIGURATION_XML, attrValue(objects.get(i), "type"));
      }
    }
  }

  /** Parse {@code Deployment/sys_DependencyMap.xml} (#9399): the dependency definitions. */
  private static void parseDependencyMap(Path path, Accumulator acc) {
    Element root = parseRoutingXmlRoot(path, SOURCE_SYS_DEPENDENCY_MAP_XML);
    if (root == null) {
      return;
    }
    addDependencyDefs(root, "deployment.dependencyMap", SOURCE_SYS_DEPENDENCY_MAP_XML, acc);
  }

  /** Parse {@code sys_library_loader.xml} (#9399): trace flag plus per-OS native libraries. */
  private static void parseLibraryLoader(Path path, Accumulator acc) {
    Element root = parseRoutingXmlRoot(path, SOURCE_SYS_LIBRARY_LOADER_XML);
    if (root == null) {
      return;
    }
    addRoutingValue(acc, "libraryLoader.traceEnabled", "Native library loader tracing",
        CATEGORY_DIAGNOSTICS, SOURCE_SYS_LIBRARY_LOADER_XML, attrValue(root, "traceEnabled"));
    List<Element> libSets = childElementsNamed(root, "NativeLibs");
    for (int i = 0; i < libSets.size(); i++) {
      Element libSet = libSets.get(i);
      String base = "libraryLoader.nativeLibs." + i;
      addRoutingValue(acc, base + ".os", "Native library set " + i + " operating system",
          CATEGORY_DIAGNOSTICS, SOURCE_SYS_LIBRARY_LOADER_XML, attrValue(libSet, "os"));
      List<Element> libs = childElementsNamed(libSet, "NativeLib");
      for (int j = 0; j < libs.size(); j++) {
        addRoutingValue(acc, base + ".nativeLib." + j + ".name",
            "Native library set " + i + " library " + j + " name", CATEGORY_DIAGNOSTICS,
            SOURCE_SYS_LIBRARY_LOADER_XML, attrValue(libs.get(j), "name"));
        addRoutingValue(acc, base + ".nativeLib." + j + ".location",
            "Native library set " + i + " library " + j + " location", CATEGORY_DIAGNOSTICS,
            SOURCE_SYS_LIBRARY_LOADER_XML, attrValue(libs.get(j), "location"));
      }
    }
  }

  /** Parse {@code csmaps.xml} (#9399): per encoding, its names plus each alias name. */
  private static void parseCsMaps(Path path, Accumulator acc) {
    Element root = parseRoutingXmlRoot(path, SOURCE_CSMAPS_XML);
    if (root == null) {
      return;
    }
    List<Element> encodings = childElementsNamed(root, "PSEncoding");
    for (int i = 0; i < encodings.size(); i++) {
      Element encoding = encodings.get(i);
      String base = "csmaps.encoding." + i;
      String label = "Character encoding " + i;
      addRoutingValue(acc, base + ".stdName", label + " standard name", CATEGORY_SERVER,
          SOURCE_CSMAPS_XML, attrValue(encoding, "stdName"));
      addRoutingValue(acc, base + ".javaName", label + " Java name", CATEGORY_SERVER,
          SOURCE_CSMAPS_XML, attrValue(encoding, "javaName"));
      addRoutingValue(acc, base + ".ref", label + " reference", CATEGORY_SERVER,
          SOURCE_CSMAPS_XML, attrValue(encoding, "ref"));
      List<Element> aliases = childElementsNamed(encoding, "Alias");
      for (int a = 0; a < aliases.size(); a++) {
        addRoutingValue(acc, base + ".alias." + a + ".name", label + " alias " + a,
            CATEGORY_SERVER, SOURCE_CSMAPS_XML, attrValue(aliases.get(a), "name"));
      }
    }
  }

  /**
   * Parse {@code rw_processes.xml} / {@code sys_processes.xml} (#9399): per {@code PSXProcess},
   * its name/type plus each {@code PSXProcessDef} OS, executable/dir values, and parameters
   * (name/value; a credential-named param value is force-masked) (category {@code Diagnostics}).
   */
  private static void parseProcesses(Path path, String sourceFile, String keyPrefix, Accumulator acc) {
    Element root = parseRoutingXmlRoot(path, sourceFile);
    if (root == null) {
      return;
    }
    List<Element> processes = childElementsNamed(root, "PSXProcess");
    for (int i = 0; i < processes.size(); i++) {
      Element process = processes.get(i);
      String base = keyPrefix + ".process." + i;
      String label = "Process " + i;
      addRoutingValue(acc, base + ".name", label + " name", CATEGORY_DIAGNOSTICS, sourceFile,
          attrValue(process, "name"));
      addRoutingValue(acc, base + ".type", label + " type", CATEGORY_DIAGNOSTICS, sourceFile,
          attrValue(process, "type"));
      List<Element> defs = childElementsNamed(process, "PSXProcessDef");
      for (int d = 0; d < defs.size(); d++) {
        addProcessDef(
            defs.get(d), base + ".processDef." + d, label + " definition " + d, sourceFile, acc);
      }
    }
  }

  /** Emit one {@code PSXProcessDef}: OS, executable/dir values, and parameters (#9399). */
  private static void addProcessDef(
      Element def, String defBase, String defLabel, String sourceFile, Accumulator acc) {
    addRoutingValue(acc, defBase + ".os", defLabel + " operating system",
        CATEGORY_DIAGNOSTICS, sourceFile, attrValue(def, "os"));
    for (Element child : childElements(def)) {
      String tag = localTag(child);
      if ("executable".equals(tag)) {
        addRoutingValue(acc, defBase + ".executable.value", defLabel + " executable",
            CATEGORY_DIAGNOSTICS, sourceFile, attrValue(child, "value"));
      } else if ("dir".equals(tag)) {
        addRoutingValue(acc, defBase + ".dir.value", defLabel + " working directory",
            CATEGORY_DIAGNOSTICS, sourceFile, attrValue(child, "value"));
      }
    }
    List<Element> params = new ArrayList<>();
    collectDescendantsNamed(def, "PSXParam", params);
    for (int p = 0; p < params.size(); p++) {
      Element param = params.get(p);
      String paramBase = defBase + ".param." + p;
      String paramName = attrValue(param, "name");
      addRoutingValue(acc, paramBase + ".name", defLabel + " param " + p + " name",
          CATEGORY_DIAGNOSTICS, sourceFile, paramName);
      String paramValue = attrValue(param, "value");
      if (paramValue != null) {
        boolean forceSecret = paramName != null && looksSecretKey(paramName);
        addOperationalXmlValue(acc, paramBase + ".value", defLabel + " param " + p + " value",
            CATEGORY_DIAGNOSTICS, sourceFile, paramValue, forceSecret);
      }
    }
  }

  /** Collect descendant elements with the given local tag in document order (params nest in groups). */
  private static void collectDescendantsNamed(Element parent, String tag, List<Element> out) {
    for (Element child : childElements(parent)) {
      if (tag.equals(localTag(child))) {
        out.add(child);
      }
      collectDescendantsNamed(child, tag, out);
    }
  }

  /**
   * Shared read-only Admin entry for the #9399 routing/operational XML domains: delegates to
   * {@link #addOperationalXmlValue} so credential-looking keys/values mask exactly like the
   * #9357 operational domains; blank values emit no entry.
   */
  private static void addRoutingValue(
      Accumulator acc,
      String key,
      String displayName,
      String category,
      String sourceFile,
      String rawValue) {
    if (rawValue == null) {
      return;
    }
    addOperationalXmlValue(acc, key, displayName, category, sourceFile, rawValue);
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

  /**
   * Promoted variant of {@link #addSystemPropertiesFile} (#9906): allowlisted raw keys become
   * typed writable entries (restart-required, shipped catalog default retained for
   * reset-to-default, same secret heuristics as the read-only row they replace); every other
   * key keeps the read-only row. Allowlisted keys absent from the file are still added as
   * writable definitions with a null raw value (their effective value is the shipped default),
   * so a hand-deleted or reset line stays editable/rollback-able instead of vanishing — the
   * same retention the promoted log4j2 levels use for inherited loggers (#9836).
   */
  private static void addPromotedSystemPropertiesFile(
      Path path,
      String sourceFile,
      String category,
      String keyPrefix,
      String label,
      Set<String> promotedRawKeys,
      Accumulator acc) {
    Map<String, String> values = parseOrderedProperties(path);
    Set<String> seen = new java.util.LinkedHashSet<>();
    for (Map.Entry<String, String> entry : values.entrySet()) {
      String rawKey = entry.getKey();
      seen.add(rawKey);
      if (promotedRawKeys.contains(rawKey)) {
        String key = keyPrefix + "." + rawKey;
        String value = entry.getValue() == null ? "" : entry.getValue();
        boolean secret = looksSecretKey(key) || valueLooksCredentialBearing(value);
        acc.add(
            writableDef(
                key,
                systemDisplayName(keyPrefix, rawKey, label),
                "Setting '"
                    + rawKey
                    + "' from "
                    + sourceFile
                    + ". Changing it backs up "
                    + sourceFile
                    + ", rewrites only this setting, and requires a restart to apply.",
                category,
                sourceFile,
                promotedDataType(key, value),
                ConfigurationCatalog.PROMOTED_PROPERTIES_DEFAULTS.get(key),
                secret,
                true,
                ConfigurationCatalog.VISIBILITY_ADMIN),
            value);
      } else {
        addSystemPropertyEntry(
            sourceFile,
            category,
            keyPrefix,
            rawKey,
            systemDisplayName(keyPrefix, rawKey, label),
            entry.getValue(),
            null,
            acc);
      }
    }
    for (String rawKey : promotedRawKeys) {
      if (!seen.contains(rawKey)) {
        String key = keyPrefix + "." + rawKey;
        acc.add(
            writableDef(
                key,
                systemDisplayName(keyPrefix, rawKey, label),
                "Setting '"
                    + rawKey
                    + "' from "
                    + sourceFile
                    + " (not present in the file; the shipped default applies). Setting it backs"
                    + " up "
                    + sourceFile
                    + ", writes only this setting, and requires a restart to apply.",
                category,
                sourceFile,
                promotedDataType(key, null),
                ConfigurationCatalog.PROMOTED_PROPERTIES_DEFAULTS.get(key),
                false,
                true,
                ConfigurationCatalog.VISIBILITY_ADMIN),
            null);
      }
    }
  }

  /** Typed data type for a promoted audit-log/startup key (#9906); falls back to value inference. */
  private static String promotedDataType(String catalogKey, String value) {
    return switch (catalogKey) {
      case "auditLog.generateLog",
          "startupProcessManager.PSTouchFiles",
          "startupProcessManager.PSRemovePostEditionTasks",
          "startupProcessManager.PSImportCustCertificates",
          "startupProcessManager.PSRotateSecureKey" -> "boolean";
      case "auditLog.filePath" -> "path";
      case "startupProcessManager.DISABLED",
          "startupProcessManager.RXFIX" -> "list";
      // Audit-log text knobs stay string-typed even when a value happens to look numeric
      // (for example fileName=12345 must not become an integer editor).
      case "auditLog.fileName", "auditLog.filePattern", "auditLog.extension" -> "string";
      default -> dataTypeFor(value);
    };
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

  // ---------------------------------------------------------------------------------------------
  // CMS Jetty module descriptors (modules/*.mod, #9761)
  // ---------------------------------------------------------------------------------------------

  /**
   * Resolved CMS Jetty module descriptor files (#9761; any component may be {@code null}/absent).
   * Tests supply fixture paths through {@link #of}.
   */
  record JettyModuleConfigFiles(
      Path percMod,
      Path percConfigMod,
      Path percDsMod,
      Path percLoggingMod,
      Path percMqMod,
      Path jvmMod,
      Path contrastMod) {

    static JettyModuleConfigFiles of(
        Path percMod,
        Path percConfigMod,
        Path percDsMod,
        Path percLoggingMod,
        Path percMqMod,
        Path jvmMod,
        Path contrastMod) {
      return new JettyModuleConfigFiles(
          percMod, percConfigMod, percDsMod, percLoggingMod, percMqMod, jvmMod, contrastMod);
    }

    static JettyModuleConfigFiles none() {
      return of(null, null, null, null, null, null, null);
    }

    /** Resolve the seven CMS Jetty module descriptors under one Jetty base directory. */
    static JettyModuleConfigFiles under(Path jettyBase) {
      Path modules = jettyBase.resolve("modules");
      return of(
          modules.resolve(SOURCE_PERC_MOD),
          modules.resolve(SOURCE_PERC_CONFIG_MOD),
          modules.resolve(SOURCE_PERC_DS_MOD),
          modules.resolve(SOURCE_PERC_LOGGING_MOD),
          modules.resolve(SOURCE_PERC_MQ_MOD),
          modules.resolve(SOURCE_JVM_MOD),
          modules.resolve(SOURCE_CONTRAST_MOD));
    }

    private Path pathFor(JettyModuleSource source) {
      return switch (source.sourceFile()) {
        case SOURCE_PERC_MOD -> percMod;
        case SOURCE_PERC_CONFIG_MOD -> percConfigMod;
        case SOURCE_PERC_DS_MOD -> percDsMod;
        case SOURCE_PERC_LOGGING_MOD -> percLoggingMod;
        case SOURCE_PERC_MQ_MOD -> percMqMod;
        case SOURCE_JVM_MOD -> jvmMod;
        case SOURCE_CONTRAST_MOD -> contrastMod;
        default -> null;
      };
    }
  }

  /**
   * Parse the given CMS Jetty module descriptors (#9761; any may be {@code null}/absent). Absent or
   * unreadable files contribute no entries.
   */
  static Discovery discoverJettyModules(JettyModuleConfigFiles files) {
    Accumulator acc = new Accumulator();
    discoverJettyModules(files, acc);
    return acc.toDiscovery();
  }

  private static void discoverJettyModules(JettyModuleConfigFiles files, Accumulator acc) {
    if (files == null) {
      return;
    }
    for (JettyModuleSource source : JETTY_MODULE_SOURCES) {
      Path path = files.pathFor(source);
      if (isRegular(path)) {
        parseJettyModuleFile(path, source, acc);
      }
    }
  }

  /**
   * Production CMS Jetty module resolution (#9761): first existing {@code modules/<file>}
   * candidate across the Jetty base/defaults directories (base overrides win).
   */
  static JettyModuleConfigFiles jettyModuleConfigFiles() {
    return new JettyModuleConfigFiles(
        firstExistingFile(jettyCandidates(SOURCE_PERC_MOD, "modules")),
        firstExistingFile(jettyCandidates(SOURCE_PERC_CONFIG_MOD, "modules")),
        firstExistingFile(jettyCandidates(SOURCE_PERC_DS_MOD, "modules")),
        firstExistingFile(jettyCandidates(SOURCE_PERC_LOGGING_MOD, "modules")),
        firstExistingFile(jettyCandidates(SOURCE_PERC_MQ_MOD, "modules")),
        firstExistingFile(jettyCandidates(SOURCE_JVM_MOD, "modules")),
        firstExistingFile(jettyCandidates(SOURCE_CONTRAST_MOD, "modules")));
  }

  /** List-valued {@code .mod} sections surfaced as one comma-joined {@code list} entry each. */
  private static final Set<String> JETTY_MODULE_LIST_SECTIONS =
      Set.of("xml", "lib", "files", "depend", "depends", "optional", "provides", "tags");

  /**
   * Parse one Jetty module descriptor ({@code modules/<name>.mod}, #9761) into read-only Admin
   * entries: {@code [ini]} properties as {@code jettyModule.<token>.ini.<property>} (Jetty's
   * trailing {@code ?} default-only and {@code +} append markers are stripped from the property
   * name; a repeated property keeps Jetty's last value), each {@code [exec]} JVM argument as
   * {@code jettyModule.<token>.exec.<index>} in file order (the argument text never appears in the
   * display name, so a credential-bearing argument cannot leak there), and each list section
   * ({@code [xml]}, {@code [lib]}, {@code [files]}, {@code [depend]}/{@code [depends]},
   * {@code [optional]}, {@code [provides]}, {@code [tags]}) as one comma-joined {@code list}
   * entry. Comment lines (including the shipped commented-out entries), blank lines, and {@code
   * --} directives are ignored. The {@code [description]} prose and {@code [ini-template]} example
   * blocks are not live configuration and contribute no entries.
   */
  private static void parseJettyModuleFile(
      Path path, JettyModuleSource source, Accumulator acc) {
    List<String> lines;
    try {
      lines = Files.readAllLines(path, StandardCharsets.UTF_8);
    } catch (IOException | RuntimeException e) {
      log.debug(
          "Unable to read {} for read-only catalog discovery: {}",
          path.getFileName(),
          e.getMessage());
      return;
    }
    Map<String, String> iniProperties = new LinkedHashMap<>();
    List<String> execArgs = new ArrayList<>();
    Map<String, List<String>> listSections = new LinkedHashMap<>();
    String section = "";
    for (String raw : lines) {
      String line = raw.trim();
      if (line.isEmpty() || line.startsWith("#")) {
        continue;
      }
      if (line.startsWith("[") && line.endsWith("]") && line.length() > 2) {
        section = line.substring(1, line.length() - 1).trim().toLowerCase(Locale.ROOT);
        continue;
      }
      if (line.startsWith("--")
          || section.isEmpty()
          || "description".equals(section)
          || "ini-template".equals(section)) {
        continue;
      }
      if ("ini".equals(section)) {
        int eq = line.indexOf('=');
        if (eq <= 0) {
          continue;
        }
        String name = line.substring(0, eq).trim();
        if (name.endsWith("?") || name.endsWith("+")) {
          name = name.substring(0, name.length() - 1).trim();
        }
        if (!name.isEmpty()) {
          iniProperties.put(name, line.substring(eq + 1).trim());
        }
      } else if ("exec".equals(section)) {
        execArgs.add(line);
      } else if (JETTY_MODULE_LIST_SECTIONS.contains(section)) {
        listSections.computeIfAbsent(section, k -> new ArrayList<>()).add(line);
      }
    }
    String keyPrefix = "jettyModule." + source.token() + ".";
    for (Map.Entry<String, String> property : iniProperties.entrySet()) {
      String name = property.getKey();
      String value = property.getValue();
      addJettySetting(
          acc,
          keyPrefix + "ini." + keyToken(name, name),
          JETTY_DISPLAY_NAMES.getOrDefault(name, name),
          source.category(),
          source.sourceFile(),
          dataTypeFor(value),
          looksSecretKey(name),
          value);
    }
    for (int i = 0; i < execArgs.size(); i++) {
      String arg = execArgs.get(i);
      addJettySetting(
          acc,
          keyPrefix + "exec." + i,
          "JVM argument " + i,
          CATEGORY_JVM,
          source.sourceFile(),
          dataTypeFor(arg),
          false,
          arg);
    }
    List<String> sectionNames = new ArrayList<>(listSections.keySet());
    Collections.sort(sectionNames);
    for (String sectionName : sectionNames) {
      String joined = String.join(",", listSections.get(sectionName));
      addJettySetting(
          acc,
          keyPrefix + sectionName,
          "Jetty module " + source.token() + " [" + sectionName + "] entries",
          source.category(),
          source.sourceFile(),
          "list",
          looksSecretKey(sectionName),
          joined);
    }
  }

  // ---------------------------------------------------------------------------------------------
  // Server security files: clientproxy.properties + rxconfig/secure key files (#9761)
  // ---------------------------------------------------------------------------------------------

  /**
   * Resolved Server security files (#9761; any component may be {@code null}/absent). Tests supply
   * fixture paths through {@link #of}.
   */
  record ServerSecurityConfigFiles(
      Path clientProxyProperties, Path secureKey, Path secureLegacyKey) {

    static ServerSecurityConfigFiles of(
        Path clientProxyProperties, Path secureKey, Path secureLegacyKey) {
      return new ServerSecurityConfigFiles(clientProxyProperties, secureKey, secureLegacyKey);
    }

    static ServerSecurityConfigFiles none() {
      return of(null, null, null);
    }

    /** Resolve the files under one install root ({@code rxconfig/Server}, {@code rxconfig/secure}). */
    static ServerSecurityConfigFiles under(Path installRoot) {
      Path rxconfig = installRoot.resolve("rxconfig");
      return of(
          rxconfig.resolve("Server").resolve(SOURCE_CLIENTPROXY_PROPERTIES),
          rxconfig.resolve("secure").resolve(SOURCE_SECURE_KEY),
          rxconfig.resolve("secure").resolve(SOURCE_SECURE_LEGACY_KEY));
    }
  }

  /**
   * Parse the given Server security files (#9761; any may be {@code null}/absent). Absent or
   * unreadable files contribute no entries.
   */
  static Discovery discoverServerSecurity(ServerSecurityConfigFiles files) {
    Accumulator acc = new Accumulator();
    discoverServerSecurity(files, acc);
    return acc.toDiscovery();
  }

  private static void discoverServerSecurity(ServerSecurityConfigFiles files, Accumulator acc) {
    if (files == null) {
      return;
    }
    if (isRegular(files.clientProxyProperties())) {
      addClientProxyProperties(files.clientProxyProperties(), acc);
    }
    addSecureKeyFile(
        files.secureKey(), "secure.instanceKey", "Instance encryption key", SOURCE_SECURE_KEY, acc);
    addSecureKeyFile(
        files.secureLegacyKey(),
        "secure.legacyKey",
        "Legacy encryption key",
        SOURCE_SECURE_LEGACY_KEY,
        acc);
  }

  /**
   * Production Server security resolution (#9761): first existing candidate under {@code
   * rxconfig/Server} / {@code rxconfig/secure} across the install roots.
   */
  static ServerSecurityConfigFiles serverSecurityConfigFiles() {
    return new ServerSecurityConfigFiles(
        firstExistingFile(outboundCandidates("Server", SOURCE_CLIENTPROXY_PROPERTIES)),
        firstExistingFile(outboundCandidates("secure", SOURCE_SECURE_KEY)),
        firstExistingFile(outboundCandidates("secure", SOURCE_SECURE_LEGACY_KEY)));
  }

  /**
   * Surface the active {@code rxconfig/Server/clientproxy.properties} entries (#9761, category
   * {@code Outbound}): the legacy outbound HTTP proxy fallback read by {@code
   * HTTPProxyClientConfig}. The shipped file comments both entries out, so a fresh install
   * contributes nothing until an operator uncomments {@code proxyserver}/{@code proxyport}
   * (Java-properties semantics, so commented examples never surface as enabled).
   */
  private static void addClientProxyProperties(Path path, Accumulator acc) {
    for (Map.Entry<String, String> property : parseOrderedProperties(path).entrySet()) {
      String rawKey = StringUtils.trimToNull(property.getKey());
      if (rawKey == null) {
        continue;
      }
      String value = property.getValue() == null ? "" : property.getValue();
      String displayName =
          switch (rawKey) {
            case "proxyserver" -> "Client proxy server host";
            case "proxyport" -> "Client proxy server port";
            default -> rawKey;
          };
      acc.add(
          readOnlyDef(
              "clientProxy." + keyToken(rawKey, rawKey),
              displayName,
              "Outbound proxy setting '"
                  + rawKey
                  + "' from "
                  + SOURCE_CLIENTPROXY_PROPERTIES
                  + " (read-only; edit rxconfig/Server/clientproxy.properties and restart to"
                  + " change).",
              CATEGORY_OUTBOUND,
              SOURCE_CLIENTPROXY_PROPERTIES,
              dataTypeFor(value),
              looksSecretKey(rawKey) || valueLooksCredentialBearing(value),
              true,
              ConfigurationCatalog.VISIBILITY_ADMIN),
          value);
    }
  }

  /** Upper bound for a secure key file to surface as a (masked) catalog entry. */
  private static final int MAX_SECURE_KEY_BYTES = 8192;

  /**
   * Surface one {@code rxconfig/secure} key file (#9761, category {@code Security}) as an
   * always-masked secret entry: the key material is carried internally only as a secret raw value
   * (masked by {@link ConfigurationCatalog#toEntry} in list, detail, and export output, exactly
   * like a datasource password), and an empty file surfaces with an empty value. Files larger than
   * {@link #MAX_SECURE_KEY_BYTES} contribute no entry rather than loading unbounded content.
   */
  private static void addSecureKeyFile(
      Path path, String key, String displayName, String sourceFile, Accumulator acc) {
    if (!isRegular(path)) {
      return;
    }
    String value;
    try {
      long size = Files.size(path);
      if (size > MAX_SECURE_KEY_BYTES) {
        log.debug(
            "Skipping oversized {} ({}) for read-only catalog discovery",
            path.getFileName(),
            size);
        return;
      }
      byte[] bytes = Files.readAllBytes(path);
      if (bytes.length > MAX_SECURE_KEY_BYTES) {
        log.debug(
            "Skipping oversized {} ({}) for read-only catalog discovery",
            path.getFileName(),
            bytes.length);
        return;
      }
      value = new String(bytes, StandardCharsets.UTF_8).trim();
    } catch (IOException | RuntimeException e) {
      log.debug(
          "Unable to read {} for read-only catalog discovery: {}",
          path.getFileName(),
          e.getMessage());
      return;
    }
    acc.add(
        readOnlyDef(
            key,
            displayName,
            "Encryption key material in rxconfig/secure/"
                + sourceFile
                + " (read-only and always masked; rotate by replacing the file and restarting,"
                + " never through the catalog).",
            CATEGORY_SECURITY,
            sourceFile,
            dataTypeFor(value),
            true,
            true,
            ConfigurationCatalog.VISIBILITY_ADMIN),
        value);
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
    Set<String> usedNew = new LinkedHashSet<>();
    Set<String> usedSets = new LinkedHashSet<>();
    int argIndex = 0;
    int callIndex = 0;
    int newIndex = 0;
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
          String segment =
              uniqueIdentity(
                  identityToken(rawId != null ? rawId : rawClass, "new"),
                  newIndex++,
                  usedNew);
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
    Set<String> usedNew = new LinkedHashSet<>();
    Set<String> usedSets = new LinkedHashSet<>();
    int argIndex = 0;
    int callIndex = 0;
    int newIndex = 0;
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
          String segment =
              uniqueIdentity(
                  identityToken(rawId != null ? rawId : rawClass, "new"),
                  newIndex++,
                  usedNew);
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
    Set<String> usedNew = new LinkedHashSet<>();
    int newIndex = 0;
    for (Element child : children) {
      String tag = localTag(child);
      switch (tag) {
        case "New" -> {
          String rawId = StringUtils.trimToNull(child.getAttribute("id"));
          String rawClass = StringUtils.trimToNull(child.getAttribute("class"));
          String seg =
              uniqueIdentity(
                  identityToken(rawId != null ? rawId : rawClass, "new"),
                  newIndex++,
                  usedNew);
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
    int argPosition = 0;
    int otherIndex = 0;
    boolean masksInitParamValueArgs = masksInitParameterValueArgs(element);
    Set<String> usedOther = new LinkedHashSet<>();
    for (Element child : children) {
      if ("Arg".equals(localTag(child))) {
        boolean argSecret =
            childSecret || (masksInitParamValueArgs && argPosition > 0);
        addJettyArg(
            child, childBase, childLabel, argIndex++, argSecret, category, sourceFile, acc);
        argPosition++;
      } else {
        String tag = localTag(child);
        String seg = uniqueIdentity(camelToken(tag, tag), otherIndex++, usedOther);
        addJettyGeneric(child, childBase + "." + seg, childLabel + " " + tag, childSecret || looksSecretKey(tag), category, sourceFile, acc);
      }
    }
    return callIndex + 1;
  }

  /**
   * True for a Jetty {@code <Call name="setInitParameter">} whose first {@code <Arg>} is a
   * credential-named parameter (#9559 Codex P1): the following value arg(s) must inherit secret
   * context even though their generic parsed key is only an indexed {@code Arg}.
   *
   * <p>The parameter name is resolved from every form Jetty XML accepts for the first argument —
   * element text, the {@code name}/{@code value} attributes, or a single nested {@code Property}/
   * {@code SystemProperty} reference (whose {@code getTextContent()} is empty, the #9611
   * fail-open). If any resolved candidate looks credential-bearing the value args mask. If no
   * candidate can be resolved at all (empty arg, {@code Ref}, nested bean/call, …) the call fails
   * closed and the value args mask rather than leak a possibly-credential value.
   */
  private static boolean masksInitParameterValueArgs(Element call) {
    if (call == null || !"Call".equals(localTag(call))) {
      return false;
    }
    String callName = StringUtils.trimToNull(call.getAttribute("name"));
    if (callName == null || !"setInitParameter".equalsIgnoreCase(callName)) {
      return false;
    }
    Element firstArg = null;
    for (Element child : childElements(call)) {
      if ("Arg".equals(localTag(child))) {
        firstArg = child;
        break;
      }
    }
    if (firstArg == null) {
      return false;
    }
    List<String> candidates = new ArrayList<>();
    addInitParameterNameCandidate(candidates, firstArg.getAttribute("name"));
    addInitParameterNameCandidate(candidates, firstArg.getAttribute("value"));
    List<Element> nested = childElements(firstArg);
    if (nested.isEmpty()) {
      addInitParameterNameCandidate(candidates, firstArg.getTextContent());
    } else if (nested.size() == 1) {
      Element only = nested.get(0);
      String nestedTag = localTag(only);
      if ("Property".equals(nestedTag) || "SystemProperty".equals(nestedTag)) {
        addInitParameterNameCandidate(candidates, only.getAttribute("name"));
        addInitParameterNameCandidate(candidates, only.getAttribute("value"));
      }
    }
    if (candidates.isEmpty()) {
      return true;
    }
    return candidates.stream().anyMatch(ReadOnlyConfigDomains::declaredNameLooksSecret);
  }

  private static void addInitParameterNameCandidate(List<String> candidates, String raw) {
    String candidate = StringUtils.trimToNull(raw);
    if (candidate != null) {
      candidates.add(candidate);
    }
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
    // Repeated <New> siblings under one <Arg> share the arg base; only when a second New appears
    // do they gain identity segments so single-New keys (the common case) stay unchanged.
    long newChildCount = children.stream().filter(c -> "New".equals(localTag(c))).count();
    Set<String> usedNew = new LinkedHashSet<>();
    int newIndex = 0;
    for (Element child : children) {
      String tag = localTag(child);
      switch (tag) {
        case "New" -> {
          String newBase = childBase;
          String newLabel = childLabel;
          if (newChildCount > 1) {
            String rawId = StringUtils.trimToNull(child.getAttribute("id"));
            String rawClass = StringUtils.trimToNull(child.getAttribute("class"));
            String seg =
                uniqueIdentity(
                    identityToken(rawId != null ? rawId : rawClass, "new"),
                    newIndex,
                    usedNew);
            newBase = childBase + "." + seg;
            newLabel = childLabel + " " + seg;
          }
          newIndex++;
          addJettyNew(child, newBase, newLabel, argSecret, category, sourceFile, acc);
        }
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
    boolean masksInitParamValueArgs = masksInitParameterValueArgs(element);
    int argPosition = 0;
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
              || looksSecretKey(child.getAttribute("name"))
              || (masksInitParamValueArgs && argPosition > 0 && "Arg".equals(tag));
      if ("Arg".equals(tag)) {
        argPosition++;
      }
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
    addConfigXmlJavaPluginConfig(doc, acc);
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

  /**
   * Surface the {@code <PSXJavaPluginConfig>} attributes (#9761: each {@code PSXJavaPlugin/@browserkey}
   * is the identity token, like the JDBC {@code driverName}; remaining attributes such as {@code
   * downloadlocation} become read-only Admin {@code Server} entries). Credential-bearing values mask
   * through {@link #addConfigXmlReadOnlyValue} like every other config.xml section.
   */
  private static void addConfigXmlJavaPluginConfig(Document doc, Accumulator acc) {
    NodeList plugins = doc.getElementsByTagName("PSXJavaPlugin");
    Set<String> usedIdentities = new LinkedHashSet<>();
    for (int i = 0; i < plugins.getLength(); i++) {
      if (!(plugins.item(i) instanceof Element plugin)) {
        continue;
      }
      String browserKey = StringUtils.trimToNull(plugin.getAttribute("browserkey"));
      String identity =
          uniqueIdentity(keyToken(browserKey, "plugin-" + i), i, usedIdentities);
      for (String attribute : sortedAttributeNames(plugin)) {
        if ("browserkey".equals(attribute) || "id".equals(attribute)) {
          continue;
        }
        addConfigXmlReadOnlyValue(
            acc,
            "psxJavaPluginConfig." + identity + "." + keyToken(attribute, attribute),
            "Java plugin " + (browserKey != null ? browserKey : identity) + " " + attribute,
            plugin.getAttribute(attribute),
            CATEGORY_SERVER);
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
      Path log4j2TomcatXml,
      Path dtsRealmProperties,
      Path dtsRealmXml,
      Path tomcatUsersXml,
      DtsWebappConfigFiles webappFiles) {

    DtsConfigFiles {
      serviceLog4j2Files =
          serviceLog4j2Files == null ? List.of() : List.copyOf(serviceLog4j2Files);
      webappFiles = webappFiles == null ? DtsWebappConfigFiles.none() : webappFiles;
    }

    static DtsConfigFiles of(
        Path percCatalinaProperties,
        Path percSecurityProperties,
        List<Path> serviceLog4j2Files,
        Path catalinaProperties,
        Path contextXml,
        Path serverXml,
        Path log4j2TomcatXml) {
      return of(
          percCatalinaProperties,
          percSecurityProperties,
          serviceLog4j2Files,
          catalinaProperties,
          contextXml,
          serverXml,
          log4j2TomcatXml,
          null,
          null,
          null);
    }

    static DtsConfigFiles of(
        Path percCatalinaProperties,
        Path percSecurityProperties,
        List<Path> serviceLog4j2Files,
        Path catalinaProperties,
        Path contextXml,
        Path serverXml,
        Path log4j2TomcatXml,
        Path dtsRealmProperties,
        Path dtsRealmXml,
        Path tomcatUsersXml) {
      return of(
          percCatalinaProperties,
          percSecurityProperties,
          serviceLog4j2Files,
          catalinaProperties,
          contextXml,
          serverXml,
          log4j2TomcatXml,
          dtsRealmProperties,
          dtsRealmXml,
          tomcatUsersXml,
          DtsWebappConfigFiles.none());
    }

    static DtsConfigFiles of(
        Path percCatalinaProperties,
        Path percSecurityProperties,
        List<Path> serviceLog4j2Files,
        Path catalinaProperties,
        Path contextXml,
        Path serverXml,
        Path log4j2TomcatXml,
        DtsWebappConfigFiles webappFiles) {
      return of(
          percCatalinaProperties,
          percSecurityProperties,
          serviceLog4j2Files,
          catalinaProperties,
          contextXml,
          serverXml,
          log4j2TomcatXml,
          null,
          null,
          null,
          webappFiles);
    }

    static DtsConfigFiles of(
        Path percCatalinaProperties,
        Path percSecurityProperties,
        List<Path> serviceLog4j2Files,
        Path catalinaProperties,
        Path contextXml,
        Path serverXml,
        Path log4j2TomcatXml,
        Path dtsRealmProperties,
        Path dtsRealmXml,
        Path tomcatUsersXml,
        DtsWebappConfigFiles webappFiles) {
      return new DtsConfigFiles(
          percCatalinaProperties,
          percSecurityProperties,
          serviceLog4j2Files,
          catalinaProperties,
          contextXml,
          serverXml,
          log4j2TomcatXml,
          dtsRealmProperties,
          dtsRealmXml,
          tomcatUsersXml,
          webappFiles);
    }

    static DtsConfigFiles none() {
      return of(null, null, List.of(), null, null, null, null);
    }

    /** Resolve the DTS files under one deployed {@code Deployment/Server} directory. */
    static DtsConfigFiles under(Path dtsServerRoot) {
      Path conf = dtsServerRoot.resolve("conf");
      Path confPerc = conf.resolve("perc");
      Path etc = dtsServerRoot.resolve("etc");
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
          dtsServerRoot.resolve("log4j2").resolve("conf").resolve(SOURCE_LOG4J2_TOMCAT),
          etc.resolve(SOURCE_DTS_REALM_PROPERTIES),
          etc.resolve(SOURCE_DTS_REALM_XML),
          conf.resolve(SOURCE_TOMCAT_USERS_XML),
          DtsWebappConfigFiles.under(dtsServerRoot));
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
          ConfigurationCatalog.VISIBILITY_ADMIN,
          false);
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
          ConfigurationCatalog.VISIBILITY_ADMIN,
          false);
    }
    if (isRegular(files.dtsRealmProperties())) {
      addDtsRealmProperties(files.dtsRealmProperties(), acc);
    }
    if (isRegular(files.dtsRealmXml())) {
      parseDtsRealmXml(files.dtsRealmXml(), acc);
    }
    if (isRegular(files.tomcatUsersXml())) {
      parseTomcatUsersXml(files.tomcatUsersXml(), acc);
    }
    discoverDtsWebapp(files.webappFiles(), acc);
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

  /**
   * Map {@code dts-realm.properties} (#9399) onto read-only Admin entries (category {@code
   * Security}). The Jetty {@code HashLoginService} format is {@code username: password[,roles]}
   * per line — {@link Properties} loading treats {@code :} as the separator exactly like the
   * login service does — and every value embeds a password, so every entry is force-secret
   * (masked by {@link ConfigurationCatalog#toEntry}, never returned raw). The shipped file is
   * comments-only (locked, #8220) and contributes no entries.
   */
  private static void addDtsRealmProperties(Path path, Accumulator acc) {
    Set<String> usedUsernames = new LinkedHashSet<>();
    int userIndex = 0;
    for (Map.Entry<String, String> entry : parseOrderedProperties(path).entrySet()) {
      String username = entry.getKey();
      String value = entry.getValue() == null ? "" : entry.getValue();
      // Codex P2 (#9399): distinct usernames that normalize to the same token (first.last vs
      // first-last) must not silently collide — disambiguate like the broker/Jetty parsers.
      String userToken =
          uniqueIdentity(identityToken(username, "user"), userIndex++, usedUsernames);
      acc.add(
          readOnlyDef(
              "dts.realm.properties." + userToken,
              "DTS realm user: " + username,
              "DTS realm credential for user '"
                  + username
                  + "' from "
                  + SOURCE_DTS_REALM_PROPERTIES
                  + " (read-only; the password is always masked — edit "
                  + SOURCE_DTS_REALM_PROPERTIES
                  + " and restart the Delivery Tier to change).",
              CATEGORY_SECURITY,
              SOURCE_DTS_REALM_PROPERTIES,
              dataTypeFor(value),
              true,
              true,
              ConfigurationCatalog.VISIBILITY_ADMIN),
          value);
    }
  }

  /**
   * Parse {@code dts-realm.xml} (#9399): per {@code HashLoginService} {@code <New>} bean (in
   * document order), its class plus each {@code <Set>} value keyed by the set name — the {@code
   * config} set value is the realm file name ({@code dts-realm.properties}) with its nested
   * {@code <SystemProperty>} name/default surfaced separately. Credential-named sets (for
   * example {@code password}) are force-masked (category {@code Security}), and a set holding a
   * nested bean recurses into that bean's values instead of flattening their text into the
   * parent set entry (Erlang P1, #9442).
   */
  private static void parseDtsRealmXml(Path path, Accumulator acc) {
    Document doc = parseXmlQuietly(path, SOURCE_DTS_REALM_XML, DTD_SAFE_OPTIONS);
    if (doc == null) {
      return;
    }
    NodeList beans = doc.getElementsByTagName("New");
    Set<String> usedBeans = new LinkedHashSet<>();
    for (int i = 0; i < beans.getLength(); i++) {
      if (!(beans.item(i) instanceof Element bean)) {
        continue;
      }
      // Distinct bean ids that normalize to the same token (realm.one vs realm-one) must not
      // silently collide — disambiguate like the realm usernames above (#9450).
      String beanId = uniqueIdentity(identityToken(attrValue(bean, "id"), "bean-" + i), i, usedBeans);
      String base = "dts.realm." + beanId;
      String label = "DTS realm bean " + beanId;
      addRoutingValue(acc, base + ".class", label + " class", CATEGORY_SECURITY,
          SOURCE_DTS_REALM_XML, attrValue(bean, "class"));
      int setIndex = 0;
      for (Element set : childElementsNamed(bean, "Set")) {
        addDtsRealmSet(set, base, label, setIndex++, acc);
      }
    }
  }

  /**
   * Emit one realm bean {@code <Set>}: its direct text value plus nested values. Erlang P1
   * (#9442): never emit {@code getTextContent()} for a set with element children — that
   * flattens nested bean credentials (for example a nested {@code password} set under a
   * {@code dataSource} set) into the non-secret parent entry ({@code
   * dts.realm.<bean>.set.dataSource}). Only direct text nodes belong to the parent entry;
   * when any descendant is credential-named the parent entry is force-masked as well, and
   * element children are recursed with credential context propagated to their values.
   */
  private static void addDtsRealmSet(
      Element set, String beanBase, String beanLabel, int setIndex, Accumulator acc) {
    String setName = attrValue(set, "name");
    String setToken = identityToken(setName, "set-" + setIndex);
    String setBase = beanBase + ".set." + setToken;
    String setLabel = beanLabel + " set " + (setName != null ? setName : setToken);
    boolean forceSecret = setName != null && looksSecretKey(setName);
    List<Element> children = childElements(set);
    // Direct text only: for the shipped config set this keeps the trailing realm file name
    // (the nested <SystemProperty/> is empty), while nested element text never reaches the
    // parent entry. A credential-named descendant masks the parent entry too.
    String text = StringUtils.trimToNull(directTextContent(set));
    if (text != null) {
      boolean parentSecret = forceSecret || (!children.isEmpty() && hasCredentialDescendant(set));
      addOperationalXmlValue(acc, setBase, setLabel, CATEGORY_SECURITY,
          SOURCE_DTS_REALM_XML, text, parentSecret);
    }
    Set<String> usedSegments = new LinkedHashSet<>();
    for (int i = 0; i < children.size(); i++) {
      Element child = children.get(i);
      if ("SystemProperty".equals(localTag(child))) {
        addDtsRealmProperty(child, setBase, setLabel, forceSecret, acc);
      } else {
        addDtsRealmNestedElement(child, setBase, setLabel, forceSecret, i, usedSegments, acc);
      }
    }
  }

  /** Concatenated direct text/CDATA child nodes of an element (descendant text excluded). */
  private static String directTextContent(Element element) {
    StringBuilder text = new StringBuilder();
    for (Node node = element.getFirstChild(); node != null; node = node.getNextSibling()) {
      if (node.getNodeType() == Node.TEXT_NODE || node.getNodeType() == Node.CDATA_SECTION_NODE) {
        String value = node.getNodeValue();
        if (value != null) {
          text.append(value);
        }
      }
    }
    return text.toString();
  }

  /**
   * True when any descendant element is credential-named — by tag, by {@code name}
   * attribute, or by a credential-named attribute — so a flattened parent entry would
   * carry a nested credential and must be masked (Erlang P1, #9442).
   */
  private static boolean hasCredentialDescendant(Element element) {
    for (Element child : childElements(element)) {
      String name = attrValue(child, "name");
      if (looksSecretKey(localTag(child)) || (name != null && looksSecretKey(name))) {
        return true;
      }
      for (String attribute : sortedAttributeNames(child)) {
        if (looksSecretKey(attribute)) {
          return true;
        }
      }
      if (hasCredentialDescendant(child)) {
        return true;
      }
    }
    return false;
  }

  /**
   * Recurse one non-{@code SystemProperty} element nested under a realm {@code <Set>} (for
   * example a nested {@code <New>} datasource bean holding its own {@code <Set>} values):
   * attributes become {@code .<attribute>} entries, leaf direct text becomes the element
   * entry, and element children recurse. Credential context propagates from the parent set
   * and from credential-named tags/names/segments to nested values (the masking pattern of
   * {@code addJettySet}/{@code addJettyGeneric} and the name-tokenized {@code PSXParam}
   * values in {@code addProcessDef}: a credential-named element masks its {@code value}/
   * {@code default}/text, never the flattened text of its parent).
   */
  private static void addDtsRealmNestedElement(
      Element element,
      String parentBase,
      String parentLabel,
      boolean inheritedSecret,
      int siblingIndex,
      Set<String> usedSegments,
      Accumulator acc) {
    String tag = localTag(element);
    String nameAttr = attrValue(element, "name");
    DtsRealmNestedIdentity identity =
        dtsRealmNestedIdentity(element, tag, nameAttr, siblingIndex, parentLabel);
    String elementLabel = identity.elementLabel();
    String segment = uniqueIdentity(identity.candidate(), siblingIndex, usedSegments);
    String elementBase = parentBase + "." + segment;
    boolean ownSecret =
        inheritedSecret
            || looksSecretKey(tag)
            || (nameAttr != null && looksSecretKey(nameAttr))
            || looksSecretKey(segment);
    addDtsRealmNestedAttributes(element, tag, elementBase, elementLabel, ownSecret, acc);
    List<Element> children = childElements(element);
    addDtsRealmNestedText(element, children, elementBase, elementLabel, ownSecret, acc);
    addDtsRealmNestedChildren(children, elementBase, elementLabel, ownSecret, acc);
  }

  /** Key segment candidate and label for one nested realm element (#9167 extraction). */
  private record DtsRealmNestedIdentity(String candidate, String elementLabel) {}

  /**
   * Resolve the key-segment candidate and label for one nested realm element by tag (#9167;
   * formerly the {@code if}-chain at the head of {@link #addDtsRealmNestedElement}): {@code Set}
   * tokens come from the set name, {@code New} tokens from the bean id/class, {@code Arg} from
   * the sibling index, and every other tag from its camel token.
   */
  private static DtsRealmNestedIdentity dtsRealmNestedIdentity(
      Element element, String tag, String nameAttr, int siblingIndex, String parentLabel) {
    if ("Set".equals(tag)) {
      String token = identityToken(nameAttr, "set-" + siblingIndex);
      return new DtsRealmNestedIdentity(
          "set." + token, parentLabel + " set " + (nameAttr != null ? nameAttr : token));
    }
    if ("New".equals(tag)) {
      String rawId = attrValue(element, "id");
      String rawClass = attrValue(element, "class");
      String token = identityToken(rawId != null ? rawId : rawClass, "new-" + siblingIndex);
      return new DtsRealmNestedIdentity("new." + token, parentLabel + " new " + token);
    }
    if ("Arg".equals(tag)) {
      return new DtsRealmNestedIdentity(
          "arg." + siblingIndex, parentLabel + " argument " + siblingIndex);
    }
    return new DtsRealmNestedIdentity(
        camelToken(tag, tag), parentLabel + " " + (nameAttr != null ? nameAttr : tag));
  }

  /**
   * Emit this element's attributes as {@code .<attribute>} entries (#9167): the {@code Set}
   * {@code name} attribute is skipped (it is already the key segment), null values are skipped,
   * and a credential-named attribute (or inherited/name-secret context) masks its value.
   */
  private static void addDtsRealmNestedAttributes(
      Element element, String tag, String elementBase, String elementLabel, boolean ownSecret,
      Accumulator acc) {
    for (String attribute : sortedAttributeNames(element)) {
      if ("Set".equals(tag) && "name".equals(attribute)) {
        continue; // The set name is already the key segment.
      }
      String value = attrValue(element, attribute);
      if (value == null) {
        continue;
      }
      // A credential-named element name carries secret context to value/default
      // attributes (PSProcessDef/SystemProperty tokenization); ownSecret already
      // includes it, and a credential-named attribute masks on its own.
      boolean attributeSecret = ownSecret || looksSecretKey(attribute);
      addOperationalXmlValue(
          acc,
          elementBase + "." + camelToken(attribute, attribute),
          elementLabel + " " + attribute,
          CATEGORY_SECURITY,
          SOURCE_DTS_REALM_XML,
          value,
          attributeSecret);
    }
  }

  /**
   * Emit this element's direct text (never flattened descendant text) as its own entry (#9167);
   * a credential-named descendant masks this entry too.
   */
  private static void addDtsRealmNestedText(
      Element element, List<Element> children, String elementBase, String elementLabel,
      boolean ownSecret, Accumulator acc) {
    String text = StringUtils.trimToNull(directTextContent(element));
    if (text != null) {
      boolean textSecret = ownSecret || (!children.isEmpty() && hasCredentialDescendant(element));
      addOperationalXmlValue(
          acc, elementBase, elementLabel, CATEGORY_SECURITY, SOURCE_DTS_REALM_XML, text,
          textSecret);
    }
  }

  /**
   * Recurse into this element's children (#9167): {@code SystemProperty} children emit
   * name/default under this element, every other child recurses as a nested element with this
   * element's secret context propagated.
   */
  private static void addDtsRealmNestedChildren(
      List<Element> children, String elementBase, String elementLabel, boolean ownSecret,
      Accumulator acc) {
    Set<String> usedChildSegments = new LinkedHashSet<>();
    for (int i = 0; i < children.size(); i++) {
      Element child = children.get(i);
      if ("SystemProperty".equals(localTag(child))) {
        addDtsRealmProperty(child, elementBase, elementLabel, ownSecret, acc);
      } else {
        addDtsRealmNestedElement(
            child, elementBase, elementLabel, ownSecret, i, usedChildSegments, acc);
      }
    }
  }

  /**
   * Emit one nested {@code <SystemProperty>} name/default under a realm set. Codex P1 (#9399):
   * a credential-named set (or a credential-named property name) carries its secret context to
   * the nested values — the generated keys end in .name/.default, so the leaf classifier alone
   * would miss them.
   */
  private static void addDtsRealmProperty(
      Element property, String setBase, String setLabel, boolean setSecret, Accumulator acc) {
    String propertyName = attrValue(property, "name");
    boolean propertySecret =
        setSecret || (propertyName != null && looksSecretKey(propertyName));
    if (propertyName != null) {
      addOperationalXmlValue(acc, setBase + ".systemProperty.name",
          setLabel + " system property name", CATEGORY_SECURITY, SOURCE_DTS_REALM_XML,
          propertyName, propertySecret);
    }
    String propertyDefault = attrValue(property, "default");
    if (propertyDefault != null) {
      addOperationalXmlValue(acc, setBase + ".systemProperty.default",
          setLabel + " system property default", CATEGORY_SECURITY, SOURCE_DTS_REALM_XML,
          propertyDefault, propertySecret);
    }
  }

  /**
   * Parse Tomcat {@code tomcat-users.xml} (#9399): role names and user names/roles stay visible;
   * every {@code password} attribute is force-secret (masked even when it carries the shipped
   * {@code ${...digest}} placeholder or is empty) (category {@code Security}). A user element
   * with a {@code password} attribute always emits its password entry so the shipped locked
   * accounts are still discoverable as configured-or-not secrets. The standard Tomcat identity
   * attribute is {@code username} (the shipped DTS file uses the legacy {@code name}); both are
   * visible per the documented contract (Erlang P2, #9442) — the generic classifier would mask
   * {@code username} as an exact credential token, so the identity attributes are emitted
   * explicitly non-secret here and the entry label is the user name, not the sibling index.
   */
  private static void parseTomcatUsersXml(Path path, Accumulator acc) {
    Document doc = parseXmlQuietly(path, SOURCE_TOMCAT_USERS_XML, DTD_SAFE_OPTIONS);
    if (doc == null || doc.getDocumentElement() == null) {
      return;
    }
    Element root = doc.getDocumentElement();
    addTomcatUserRoles(root, acc);
    List<Element> users = childElementsNamed(root, "user");
    for (int i = 0; i < users.size(); i++) {
      addTomcatUser(users.get(i), i, acc);
    }
  }

  /** Emit every {@code <role>} rolename as a visible routing value (#9167 extraction). */
  private static void addTomcatUserRoles(Element root, Accumulator acc) {
    List<Element> roles = childElementsNamed(root, "role");
    for (int i = 0; i < roles.size(); i++) {
      addRoutingValue(acc, "dts.tomcatUsers.role." + i + ".rolename",
          "DTS Tomcat role " + i + " name", CATEGORY_SECURITY, SOURCE_TOMCAT_USERS_XML,
          attrValue(roles.get(i), "rolename"));
    }
  }

  /**
   * Emit one {@code <user>} element's attributes in sorted order (#9167): the label is the
   * user name (standard {@code username=} or shipped legacy {@code name=}) instead of the
   * sibling index when either identity attribute is present.
   */
  private static void addTomcatUser(Element user, int index, Accumulator acc) {
    String base = "dts.tomcatUsers.user." + index;
    // Standard Tomcat uses username=, the shipped DTS file uses name=; either identity
    // names the user (stable label) instead of falling back to the sibling index.
    String userName = firstNonBlank(attrValue(user, "username"), attrValue(user, "name"));
    String label = "DTS Tomcat user " + (userName != null ? userName : String.valueOf(index));
    for (String attribute : sortedAttributeNames(user)) {
      addTomcatUserAttribute(user, base, label, attribute, acc);
    }
  }

  /**
   * Emit one user attribute (#9167): {@code password}/{@code digest} are force-secret,
   * {@code username}/{@code name} stay visible per the documented contract, and every other
   * attribute goes through the generic routing classifier.
   */
  private static void addTomcatUserAttribute(
      Element user, String base, String label, String attribute, Accumulator acc) {
    String key = base + "." + camelToken(attribute, attribute);
    if ("password".equalsIgnoreCase(attribute) || "digest".equalsIgnoreCase(attribute)) {
      addTomcatPassword(user, key, label, attribute, acc);
    } else if ("username".equalsIgnoreCase(attribute) || "name".equalsIgnoreCase(attribute)) {
      addTomcatUsername(user, key, label, attribute, acc);
    } else {
      addRoutingValue(acc, key, label + " " + attribute, CATEGORY_SECURITY,
          SOURCE_TOMCAT_USERS_XML, attrValue(user, attribute));
    }
  }

  /**
   * Emit a user {@code password}/{@code digest} attribute as an always-masked entry (#9167);
   * present-but-empty values still emit ({@code secretConfigured=false} downstream).
   */
  private static void addTomcatPassword(
      Element user, String key, String label, String attribute, Accumulator acc) {
    // Present-but-empty passwords still emit (secretConfigured=false downstream).
    String value = user.getAttribute(attribute);
    acc.add(
        readOnlyDef(
            key,
            label + " password",
            "Read-only DTS Tomcat user password discovered from "
                + SOURCE_TOMCAT_USERS_XML
                + " (always masked; edit "
                + SOURCE_TOMCAT_USERS_XML
                + " and restart the Delivery Tier to change).",
            CATEGORY_SECURITY,
            SOURCE_TOMCAT_USERS_XML,
            "string",
            true,
            true,
            ConfigurationCatalog.VISIBILITY_ADMIN),
        value == null ? "" : value);
  }

  /**
   * Emit a user {@code username}/{@code name} attribute as a visible entry (#9167): bypasses
   * the generic classifier, which would mask the exact-token leaf {@code username} (Erlang
   * P2, #9442). Passwords stay secret.
   */
  private static void addTomcatUsername(
      Element user, String key, String label, String attribute, Accumulator acc) {
    // Visible user-name contract: bypass the generic classifier, which would mask
    // the exact-token leaf "username" (Erlang P2, #9442). Passwords stay secret.
    String value = attrValue(user, attribute);
    if (value != null) {
      acc.add(
          readOnlyDef(
              key,
              label + " " + attribute,
              "Read-only DTS Tomcat user name discovered from "
                  + SOURCE_TOMCAT_USERS_XML
                  + " (visible per the tomcat-users contract; edit "
                  + SOURCE_TOMCAT_USERS_XML
                  + " and restart the Delivery Tier to change).",
              CATEGORY_SECURITY,
              SOURCE_TOMCAT_USERS_XML,
              dataTypeFor(value),
              false,
              true,
              ConfigurationCatalog.VISIBILITY_ADMIN),
          value);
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

  // ---------------------------------------------------------------------------------------------
  // DTS service-webapp + CMS secure-webapp properties (#9480)
  // ---------------------------------------------------------------------------------------------

  /**
   * Resolved DTS service-webapp properties (#9480; each component is an ordered source list in
   * low-to-high precedence: exploded {@code WEB-INF} copy first, {@code conf/perc} operator
   * override last; merged per key at discovery). Tests supply fixture paths through {@link #of}.
   */
  record DtsWebappConfigFiles(
      List<Path> commentsContext,
      List<Path> feedsContext,
      List<Path> formsContext,
      List<Path> formsFormProcessor,
      List<Path> membershipContext,
      List<Path> membershipEmail,
      List<Path> membershipServices,
      List<Path> metadataContext,
      List<Path> metadataCacheManage,
      List<Path> metadataServices,
      List<Path> pollsContext,
      List<Path> pollsServices) {

    DtsWebappConfigFiles {
      commentsContext = commentsContext == null ? List.of() : List.copyOf(commentsContext);
      feedsContext = feedsContext == null ? List.of() : List.copyOf(feedsContext);
      formsContext = formsContext == null ? List.of() : List.copyOf(formsContext);
      formsFormProcessor =
          formsFormProcessor == null ? List.of() : List.copyOf(formsFormProcessor);
      membershipContext = membershipContext == null ? List.of() : List.copyOf(membershipContext);
      membershipEmail = membershipEmail == null ? List.of() : List.copyOf(membershipEmail);
      membershipServices =
          membershipServices == null ? List.of() : List.copyOf(membershipServices);
      metadataContext = metadataContext == null ? List.of() : List.copyOf(metadataContext);
      metadataCacheManage =
          metadataCacheManage == null ? List.of() : List.copyOf(metadataCacheManage);
      metadataServices =
          metadataServices == null ? List.of() : List.copyOf(metadataServices);
      pollsContext = pollsContext == null ? List.of() : List.copyOf(pollsContext);
      pollsServices = pollsServices == null ? List.of() : List.copyOf(pollsServices);
    }

    static DtsWebappConfigFiles of(
        List<Path> commentsContext,
        List<Path> feedsContext,
        List<Path> formsContext,
        List<Path> formsFormProcessor,
        List<Path> membershipContext,
        List<Path> membershipEmail,
        List<Path> membershipServices,
        List<Path> metadataContext,
        List<Path> metadataCacheManage,
        List<Path> metadataServices,
        List<Path> pollsContext,
        List<Path> pollsServices) {
      return new DtsWebappConfigFiles(
          commentsContext,
          feedsContext,
          formsContext,
          formsFormProcessor,
          membershipContext,
          membershipEmail,
          membershipServices,
          metadataContext,
          metadataCacheManage,
          metadataServices,
          pollsContext,
          pollsServices);
    }

    static DtsWebappConfigFiles none() {
      return of(
          List.of(), List.of(), List.of(), List.of(), List.of(), List.of(), List.of(), List.of(),
          List.of(), List.of(), List.of(), List.of());
    }

    /** Resolve the DTS webapp files under one deployed {@code Deployment/Server} directory. */
    static DtsWebappConfigFiles under(Path dtsServerRoot) {
      return of(
          dtsWebappSources(dtsServerRoot, "perc-comments-services", SOURCE_PERC_CONTEXT_PROPERTIES),
          dtsWebappSources(dtsServerRoot, "feeds", SOURCE_PERC_CONTEXT_PROPERTIES),
          dtsWebappSources(dtsServerRoot, "perc-form-processor", SOURCE_PERC_CONTEXT_PROPERTIES),
          dtsWebappSources(
              dtsServerRoot, "perc-form-processor", SOURCE_PERC_FORM_PROCESSOR_PROPERTIES),
          dtsWebappSources(
              dtsServerRoot, "perc-membership-services", SOURCE_PERC_CONTEXT_PROPERTIES),
          dtsWebappSources(dtsServerRoot, "perc-membership-services", SOURCE_PERC_EMAIL_PROPERTIES),
          dtsWebappSources(
              dtsServerRoot,
              "perc-membership-services",
              SOURCE_PERC_MEMBERSHIP_SERVICES_PROPERTIES),
          dtsWebappSources(dtsServerRoot, "perc-metadata-services", SOURCE_PERC_CONTEXT_PROPERTIES),
          dtsWebappSources(
              dtsServerRoot, "perc-metadata-services", SOURCE_CACHE_MANAGE_PROPERTIES),
          dtsWebappSources(
              dtsServerRoot, "perc-metadata-services", SOURCE_PERC_METADATA_SERVICES_PROPERTIES),
          dtsWebappSources(dtsServerRoot, "perc-polls-services", SOURCE_PERC_CONTEXT_PROPERTIES),
          dtsWebappSources(
              dtsServerRoot, "perc-polls-services", SOURCE_PERC_POLLS_SERVICES_PROPERTIES));
    }
  }

  /**
   * Resolved CMS {@code secure}-webapp {@code conf/perc} properties (#9480; any component may be
   * {@code null}/absent). Tests supply fixture paths through {@link #of}.
   */
  record SecureWebappConfigFiles(
      Path emailProperties, Path encryptionProperties, Path securedSectionsProperties) {

    static SecureWebappConfigFiles of(
        Path emailProperties, Path encryptionProperties, Path securedSectionsProperties) {
      return new SecureWebappConfigFiles(
          emailProperties, encryptionProperties, securedSectionsProperties);
    }

    static SecureWebappConfigFiles none() {
      return of(null, null, null);
    }

    /** Resolve the secure-webapp files under one install root (portable {@link Path} joins). */
    static SecureWebappConfigFiles under(Path installRoot) {
      return of(
          secureWebappFile(installRoot, SOURCE_PERC_EMAIL_PROPERTIES),
          secureWebappFile(installRoot, SOURCE_PERC_ENCRYPTION_PROPERTIES),
          secureWebappFile(installRoot, SOURCE_PERC_SECURED_SECTIONS_PROPERTIES));
    }
  }

  /**
   * The DTS webapp sources for one file under a DTS server root in low-to-high precedence order:
   * the exploded {@code webapps/<war>/WEB-INF} copy first, then the {@code conf/perc} operator
   * override. Discovery merges them per key (override wins), matching the service {@code
   * beans.xml} placeholder loading order; absent files are skipped.
   */
  private static List<Path> dtsWebappSources(Path dtsServerRoot, String warName, String fileName) {
    return List.of(
        dtsServerRoot.resolve("webapps").resolve(warName).resolve("WEB-INF").resolve(fileName),
        dtsServerRoot.resolve("conf").resolve("perc").resolve(fileName));
  }

  /**
   * Merge ordered properties sources low-to-high precedence: each existing file's keys are
   * layered over earlier ones, so a partial {@code conf/perc} override never hides packaged
   * {@code WEB-INF} settings it does not restate (Codex P2, #9480).
   */
  private static Map<String, String> mergeOrderedProperties(List<Path> paths) {
    Map<String, String> merged = new LinkedHashMap<>();
    if (paths != null) {
      for (Path path : paths) {
        if (isRegular(path)) {
          merged.putAll(parseOrderedProperties(path));
        }
      }
    }
    return merged;
  }

  /** One CMS secure-webapp file under an install root: {@code sys_resources} layout first. */
  private static Path secureWebappFile(Path installRoot, String fileName) {
    Path sysResources =
        installRoot
            .resolve("sys_resources")
            .resolve("webapps")
            .resolve("secure")
            .resolve("conf")
            .resolve("perc")
            .resolve(fileName);
    if (Files.isRegularFile(sysResources)) {
      return sysResources;
    }
    return installRoot
        .resolve("webapps")
        .resolve("secure")
        .resolve("conf")
        .resolve("perc")
        .resolve(fileName);
  }

  /** Human display names for known DTS/secure webapp keys (#9480). */
  private static final Map<String, String> WEBAPP_DISPLAY_NAMES =
      Map.ofEntries(
          Map.entry("contextLocation", "Spring context location"),
          Map.entry("recaptcha.on", "Forms reCAPTCHA enabled"),
          Map.entry("recaptcha.url", "Forms reCAPTCHA verification URL"),
          Map.entry("recaptcha.secret", "Forms reCAPTCHA secret"),
          Map.entry("email.hostName", "SMTP host name"),
          Map.entry("email.portNumber", "SMTP port number"),
          Map.entry("email.userName", "SMTP user name"),
          Map.entry("email.password", "SMTP password"),
          Map.entry("email.TLS", "SMTP TLS enabled"),
          Map.entry("email.fromAddress", "SMTP from address"),
          Map.entry("email.fromName", "SMTP from name"),
          Map.entry("email.sslPort", "SMTP SSL port"),
          Map.entry("email.bounceAddress", "SMTP bounce address"),
          Map.entry("session.timeout.mins", "Membership session timeout (minutes)"),
          Map.entry("cacheMgr.cacheManagerHost", "Cache manager host"),
          Map.entry("cacheMgr.username", "Cache manager user name"),
          Map.entry("cacheMgr.password", "Cache manager password"),
          Map.entry("cacheMgr.cacheRegion", "Cache manager region"),
          Map.entry("cacheMgr.interRequestWait", "Cache manager inter-request wait"),
          Map.entry("cacheMgr.maxWait", "Cache manager max wait"),
          Map.entry("query.limit", "Metadata query limit"),
          Map.entry("blogpost.scheduler.interval", "Blog-post scheduler interval"),
          Map.entry("jdbcDriver", "Polls JDBC driver class"),
          Map.entry("jdbcUrl", "Polls JDBC URL"),
          Map.entry("encryption.type", "Encryption type"),
          Map.entry("ldap.manager.password", "LDAP manager password"),
          Map.entry("ldap.manager.url", "LDAP manager URL"),
          Map.entry("ldap.manager.dn", "LDAP manager DN"),
          Map.entry("ldap.url", "LDAP URL"),
          Map.entry("ldap.domain.name", "LDAP domain name"),
          Map.entry("perc.use.ldap", "Use LDAP authentication"),
          Map.entry("perc.webserver.http.port", "Secure webapp HTTP port"),
          Map.entry("perc.webserver.https.port", "Secure webapp HTTPS port"));

  /**
   * Webapp keys that are always secrets (#9480 acceptance criteria), independently of the generic
   * credential-name/value classifiers (defense in depth: the catalog key heuristic also masks
   * them in {@link ConfigurationCatalog#toEntry}).
   */
  private static final Set<String> WEBAPP_FORCED_SECRET_KEYS =
      Set.of("recaptcha.secret", "email.password", "cacheMgr.password", "ldap.manager.password");

  /**
   * Parse the given DTS service-webapp files (any may be {@code null}/absent). Absent or
   * unreadable files contribute no entries.
   */
  static Discovery discoverDtsWebapp(DtsWebappConfigFiles files) {
    Accumulator acc = new Accumulator();
    discoverDtsWebapp(files, acc);
    return acc.toDiscovery();
  }

  private static void discoverDtsWebapp(DtsWebappConfigFiles files, Accumulator acc) {
    if (files == null) {
      return;
    }
    addDtsWebappProperties(
        files.commentsContext(), "comments", SOURCE_PERC_CONTEXT_PROPERTIES, CATEGORY_SERVER, acc);
    addDtsWebappProperties(
        files.feedsContext(), "feeds", SOURCE_PERC_CONTEXT_PROPERTIES, CATEGORY_SERVER, acc);
    addDtsWebappProperties(
        files.formsContext(), "forms", SOURCE_PERC_CONTEXT_PROPERTIES, CATEGORY_SERVER, acc);
    addDtsWebappProperties(
        files.membershipContext(),
        "membership",
        SOURCE_PERC_CONTEXT_PROPERTIES,
        CATEGORY_SERVER,
        acc);
    addDtsWebappProperties(
        files.metadataContext(),
        "metadata",
        SOURCE_PERC_CONTEXT_PROPERTIES,
        CATEGORY_SERVER,
        acc);
    addDtsWebappProperties(
        files.pollsContext(), "polls", SOURCE_PERC_CONTEXT_PROPERTIES, CATEGORY_SERVER, acc);
    addDtsWebappProperties(
        files.formsFormProcessor(),
        "forms",
        SOURCE_PERC_FORM_PROCESSOR_PROPERTIES,
        CATEGORY_SECURITY,
        acc);
    addDtsWebappProperties(
        files.membershipEmail(),
        "membership",
        SOURCE_PERC_EMAIL_PROPERTIES,
        CATEGORY_SECURITY,
        acc);
    addDtsWebappProperties(
        files.membershipServices(),
        "membership",
        SOURCE_PERC_MEMBERSHIP_SERVICES_PROPERTIES,
        CATEGORY_SECURITY,
        acc);
    addDtsWebappProperties(
        files.metadataCacheManage(),
        "metadata",
        SOURCE_CACHE_MANAGE_PROPERTIES,
        CATEGORY_CACHE,
        acc);
    addDtsWebappProperties(
        files.metadataServices(),
        "metadata",
        SOURCE_PERC_METADATA_SERVICES_PROPERTIES,
        CATEGORY_SERVER,
        acc);
    addDtsWebappProperties(
        files.pollsServices(),
        "polls",
        SOURCE_PERC_POLLS_SERVICES_PROPERTIES,
        CATEGORY_DATASOURCES,
        acc);
  }

  /**
   * Parse the given CMS secure-webapp files (any may be {@code null}/absent). Absent or unreadable
   * files contribute no entries.
   */
  static Discovery discoverSecureWebapp(SecureWebappConfigFiles files) {
    Accumulator acc = new Accumulator();
    discoverSecureWebapp(files, acc);
    return acc.toDiscovery();
  }

  private static void discoverSecureWebapp(SecureWebappConfigFiles files, Accumulator acc) {
    if (files == null) {
      return;
    }
    addSecureWebappProperties(
        files.emailProperties(), SOURCE_PERC_EMAIL_PROPERTIES, CATEGORY_SECURITY, acc);
    addSecureWebappProperties(
        files.encryptionProperties(), SOURCE_PERC_ENCRYPTION_PROPERTIES, CATEGORY_SECURITY, acc);
    addSecureWebappProperties(
        files.securedSectionsProperties(),
        SOURCE_PERC_SECURED_SECTIONS_PROPERTIES,
        CATEGORY_SECURITY,
        acc);
  }

  /**
   * Map one DTS service-webapp properties file onto read-only Admin entries keyed {@code
   * dts.<service>.<rawKey>} (service-scoped, so identical raw keys never collide across
   * services).
   */
  private static void addDtsWebappProperties(
      List<Path> paths, String service, String sourceFile, String category, Accumulator acc) {
    if (paths == null || paths.isEmpty()) {
      return;
    }
    for (Map.Entry<String, String> entry : mergeOrderedProperties(paths).entrySet()) {
      String rawKey = StringUtils.trimToNull(entry.getKey());
      if (rawKey == null) {
        continue;
      }
      String value = entry.getValue() == null ? "" : entry.getValue();
      addWebappSetting(
          acc,
          "dts." + service + "." + rawKey,
          rawKey,
          WEBAPP_DISPLAY_NAMES.getOrDefault(
              rawKey, "DTS " + service + " webapp setting: " + rawKey),
          "DTS "
              + service
              + " webapp setting '"
              + rawKey
              + "' from "
              + sourceFile
              + " (read-only; edit "
              + sourceFile
              + " and restart the Delivery Tier to change).",
          category,
          sourceFile,
          value);
    }
  }

  /**
   * Map one CMS secure-webapp properties file onto read-only Admin entries keyed {@code
   * secure.<rawKey>}.
   */
  private static void addSecureWebappProperties(
      Path path, String sourceFile, String defaultCategory, Accumulator acc) {
    if (!isRegular(path)) {
      return;
    }
    for (Map.Entry<String, String> entry : parseOrderedProperties(path).entrySet()) {
      String rawKey = StringUtils.trimToNull(entry.getKey());
      if (rawKey == null) {
        continue;
      }
      String value = entry.getValue() == null ? "" : entry.getValue();
      addWebappSetting(
          acc,
          "secure." + rawKey,
          rawKey,
          WEBAPP_DISPLAY_NAMES.getOrDefault(rawKey, "CMS secure webapp setting: " + rawKey),
          "CMS secure webapp setting '"
              + rawKey
              + "' from "
              + sourceFile
              + " (read-only; edit "
              + sourceFile
              + " and restart the CMS to change).",
          secureWebappCategory(rawKey, defaultCategory),
          sourceFile,
          value);
    }
  }

  /** Category routing for secure-webapp keys: LDAP/login under Auth, web-server ports under HTTP/TLS. */
  private static String secureWebappCategory(String rawKey, String defaultCategory) {
    if (rawKey.startsWith("ldap.")
        || rawKey.startsWith("perc.login.")
        || "perc.use.ldap".equals(rawKey)) {
      return CATEGORY_AUTH;
    }
    if (rawKey.startsWith("perc.webserver.")) {
      return CATEGORY_HTTP_TLS;
    }
    if (rawKey.startsWith("membership.service.")) {
      return CATEGORY_SERVER;
    }
    return defaultCategory;
  }

  /**
   * Emit one DTS/secure webapp entry. Secret when the raw key is an always-secret webapp key, the
   * catalog/raw key looks credential-bearing, the value itself embeds credentials, or the value
   * is an {@code ENC(...)} encrypted secret — masked by {@link ConfigurationCatalog#toEntry},
   * never returned raw.
   */
  private static void addWebappSetting(
      Accumulator acc,
      String key,
      String rawKey,
      String displayName,
      String description,
      String category,
      String sourceFile,
      String rawValue) {
    String value = rawValue == null ? "" : rawValue;
    boolean secret =
        WEBAPP_FORCED_SECRET_KEYS.contains(rawKey)
            || looksSecretKey(key)
            || looksSecretKey(rawKey)
            || valueLooksCredentialBearing(value)
            || isEncryptedValue(value);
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

  /** True when a trimmed value is an {@code ENC(...)} encrypted secret wrapper. */
  private static boolean isEncryptedValue(String value) {
    if (value == null) {
      return false;
    }
    String trimmed = value.trim();
    return trimmed.length() > 5
        && trimmed.regionMatches(true, 0, "ENC(", 0, 4)
        && trimmed.endsWith(")");
  }

  /**
   * Production DTS service-webapp resolution (#9480): the {@code conf/perc} operator override
   * first, then the exploded {@code webapps/<war>/WEB-INF} copy; production roots win over
   * staging roots (via {@link #firstExistingUnderAny}).
   */
  static DtsWebappConfigFiles dtsWebappConfigFiles() {
    List<Path> roots = dtsServerRootCandidates();
    return DtsWebappConfigFiles.of(
        firstExistingDtsWebappSources(
            roots, "perc-comments-services", SOURCE_PERC_CONTEXT_PROPERTIES),
        firstExistingDtsWebappSources(roots, "feeds", SOURCE_PERC_CONTEXT_PROPERTIES),
        firstExistingDtsWebappSources(
            roots, "perc-form-processor", SOURCE_PERC_CONTEXT_PROPERTIES),
        firstExistingDtsWebappSources(
            roots, "perc-form-processor", SOURCE_PERC_FORM_PROCESSOR_PROPERTIES),
        firstExistingDtsWebappSources(
            roots, "perc-membership-services", SOURCE_PERC_CONTEXT_PROPERTIES),
        firstExistingDtsWebappSources(
            roots, "perc-membership-services", SOURCE_PERC_EMAIL_PROPERTIES),
        firstExistingDtsWebappSources(
            roots, "perc-membership-services", SOURCE_PERC_MEMBERSHIP_SERVICES_PROPERTIES),
        firstExistingDtsWebappSources(
            roots, "perc-metadata-services", SOURCE_PERC_CONTEXT_PROPERTIES),
        firstExistingDtsWebappSources(
            roots, "perc-metadata-services", SOURCE_CACHE_MANAGE_PROPERTIES),
        firstExistingDtsWebappSources(
            roots, "perc-metadata-services", SOURCE_PERC_METADATA_SERVICES_PROPERTIES),
        firstExistingDtsWebappSources(
            roots, "perc-polls-services", SOURCE_PERC_CONTEXT_PROPERTIES),
        firstExistingDtsWebappSources(
            roots, "perc-polls-services", SOURCE_PERC_POLLS_SERVICES_PROPERTIES));
  }

  /**
   * The existing DTS webapp sources for one file across the candidate roots, from the first root
   * (production before staging) that has either layout: packaged {@code WEB-INF} copy first, then
   * the {@code conf/perc} override (merged per key at discovery). Empty when absent everywhere.
   */
  private static List<Path> firstExistingDtsWebappSources(
      List<Path> roots, String warName, String fileName) {
    for (Path root : roots) {
      List<Path> sources = new ArrayList<>();
      Path packaged =
          root.resolve("webapps").resolve(warName).resolve("WEB-INF").resolve(fileName);
      if (Files.isRegularFile(packaged)) {
        sources.add(packaged);
      }
      Path override = root.resolve("conf").resolve("perc").resolve(fileName);
      if (Files.isRegularFile(override)) {
        sources.add(override);
      }
      if (!sources.isEmpty()) {
        return List.copyOf(sources);
      }
    }
    return List.of();
  }

  /**
   * Production CMS secure-webapp resolution (#9480): {@code sys_resources/webapps/secure/conf/perc}
   * under each install root first, then the exploded Jetty {@code webapps/secure/conf/perc} copy.
   */
  static SecureWebappConfigFiles secureWebappConfigFiles() {
    List<Path> roots = installRoots();
    return SecureWebappConfigFiles.of(
        firstExistingSecureWebapp(roots, SOURCE_PERC_EMAIL_PROPERTIES),
        firstExistingSecureWebapp(roots, SOURCE_PERC_ENCRYPTION_PROPERTIES),
        firstExistingSecureWebapp(roots, SOURCE_PERC_SECURED_SECTIONS_PROPERTIES));
  }

  private static Path firstExistingSecureWebapp(List<Path> roots, String fileName) {
    return firstExistingUnderAny(
        roots,
        List.of(
            List.of("sys_resources", "webapps", "secure", "conf", "perc", fileName),
            List.of("webapps", "secure", "conf", "perc", fileName)));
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
  // Webapp defaults/descriptors, Tomcat 11 web.xml, IIS connector props, sys_macros (#9559)
  // ---------------------------------------------------------------------------------------------

  /**
   * Resolved Jetty webapp configuration files (#9559; any component may be {@code null}/absent).
   * Tests supply fixture paths through {@link #of}.
   */
  record JettyWebappConfigFiles(
      Path webdefaultXml,
      Path ciHomeXml,
      Path eiHomeXml,
      Path rhythmyxXml,
      Path ciHomeWebXml,
      Path eiHomeWebXml) {

    static JettyWebappConfigFiles of(
        Path webdefaultXml,
        Path ciHomeXml,
        Path eiHomeXml,
        Path rhythmyxXml,
        Path ciHomeWebXml,
        Path eiHomeWebXml) {
      return new JettyWebappConfigFiles(
          webdefaultXml, ciHomeXml, eiHomeXml, rhythmyxXml, ciHomeWebXml, eiHomeWebXml);
    }

    static JettyWebappConfigFiles none() {
      return of(null, null, null, null, null, null);
    }

    /** Resolve the six CMS Jetty webapp files under one Jetty base directory (portable joins). */
    static JettyWebappConfigFiles under(Path jettyBase) {
      Path webapps = jettyBase.resolve("webapps");
      return of(
          jettyBase.resolve("etc").resolve(SOURCE_PERC_WEBDEFAULT_XML),
          webapps.resolve(SOURCE_JETTY_WEBAPP_CI_HOME_XML),
          webapps.resolve(SOURCE_JETTY_WEBAPP_EI_HOME_XML),
          webapps.resolve(SOURCE_JETTY_WEBAPP_RHYTHMYX_XML),
          webapps.resolve("CI_Home").resolve("WEB-INF").resolve(SOURCE_TOMCAT_WEB_XML),
          webapps.resolve("EI_Home").resolve("WEB-INF").resolve(SOURCE_TOMCAT_WEB_XML));
    }
  }

  /**
   * Resolved DTS Tomcat 11 {@code web.xml} plus p13n IIS connector properties (#9559; each may be
   * {@code null}/absent). Tests supply fixture paths through {@link #of}.
   */
  record DtsWebContainerConfigFiles(
      Path tomcatWebXml,
      Path iisRewriteProperties,
      Path iisUriworkermapProperties,
      Path iisWorkersProperties) {

    static DtsWebContainerConfigFiles of(
        Path tomcatWebXml,
        Path iisRewriteProperties,
        Path iisUriworkermapProperties,
        Path iisWorkersProperties) {
      return new DtsWebContainerConfigFiles(
          tomcatWebXml, iisRewriteProperties, iisUriworkermapProperties, iisWorkersProperties);
    }

    static DtsWebContainerConfigFiles none() {
      return of(null, null, null, null);
    }

    /** Resolve the files under one deployed DTS Tomcat (server) directory (portable joins). */
    static DtsWebContainerConfigFiles under(Path dtsServerRoot) {
      Path conf = dtsServerRoot.resolve("conf");
      return of(
          conf.resolve(SOURCE_TOMCAT_WEB_XML),
          conf.resolve(SOURCE_IIS_REWRITE_PROPERTIES),
          conf.resolve(SOURCE_IIS_URIWORKERMAP_PROPERTIES),
          conf.resolve(SOURCE_IIS_WORKERS_PROPERTIES));
    }
  }

  /**
   * Parse the given CMS Jetty webapp defaults/descriptors (#9559; any may be {@code null}/absent).
   * Absent or unreadable files contribute no entries; malformed or entity-bearing XML contributes
   * none for that file.
   */
  static Discovery discoverJettyWebapp(JettyWebappConfigFiles files) {
    Accumulator acc = new Accumulator();
    discoverJettyWebapp(files, acc);
    return acc.toDiscovery();
  }

  private static void discoverJettyWebapp(JettyWebappConfigFiles files, Accumulator acc) {
    if (files == null) {
      return;
    }
    if (isRegular(files.webdefaultXml())) {
      parseWebAppDescriptor(
          files.webdefaultXml(),
          "jetty.webdefault",
          "Jetty webdefault",
          CATEGORY_HTTP_TLS,
          SOURCE_PERC_WEBDEFAULT_XML,
          acc);
    }
    if (isRegular(files.ciHomeXml())) {
      parseJettyConfigureXml(
          files.ciHomeXml(),
          "jetty.webapp.CI_Home",
          CATEGORY_HTTP_TLS,
          SOURCE_JETTY_WEBAPP_CI_HOME_XML,
          acc);
    }
    if (isRegular(files.eiHomeXml())) {
      parseJettyConfigureXml(
          files.eiHomeXml(),
          "jetty.webapp.EI_Home",
          CATEGORY_HTTP_TLS,
          SOURCE_JETTY_WEBAPP_EI_HOME_XML,
          acc);
    }
    if (isRegular(files.rhythmyxXml())) {
      parseJettyConfigureXml(
          files.rhythmyxXml(),
          "jetty.webapp.Rhythmyx",
          CATEGORY_HTTP_TLS,
          SOURCE_JETTY_WEBAPP_RHYTHMYX_XML,
          acc);
    }
    if (isRegular(files.ciHomeWebXml())) {
      parseWebAppDescriptor(
          files.ciHomeWebXml(),
          "jetty.webapp.CI_Home.webXml",
          "CI_Home web.xml",
          CATEGORY_HTTP_TLS,
          SOURCE_TOMCAT_WEB_XML,
          acc);
    }
    if (isRegular(files.eiHomeWebXml())) {
      parseWebAppDescriptor(
          files.eiHomeWebXml(),
          "jetty.webapp.EI_Home.webXml",
          "EI_Home web.xml",
          CATEGORY_HTTP_TLS,
          SOURCE_TOMCAT_WEB_XML,
          acc);
    }
  }

  /**
   * Production CMS Jetty webapp resolution (#9559): first existing candidate across the Jetty
   * base/defaults directories for the webdefault, the three webapp context descriptors, and the
   * two small app {@code WEB-INF/web.xml} files.
   */
  static JettyWebappConfigFiles jettyWebappConfigFiles() {
    return new JettyWebappConfigFiles(
        firstExistingFile(jettyCandidates(SOURCE_PERC_WEBDEFAULT_XML, "etc")),
        firstExistingFile(jettyWebappCandidates(SOURCE_JETTY_WEBAPP_CI_HOME_XML)),
        firstExistingFile(jettyWebappCandidates(SOURCE_JETTY_WEBAPP_EI_HOME_XML)),
        firstExistingFile(jettyWebappCandidates(SOURCE_JETTY_WEBAPP_RHYTHMYX_XML)),
        firstExistingFile(jettyWebappWebXmlCandidates("CI_Home")),
        firstExistingFile(jettyWebappWebXmlCandidates("EI_Home")));
  }

  private static List<Path> jettyWebappCandidates(String fileName) {
    List<Path> candidates = new ArrayList<>();
    for (Path base : jettyBaseCandidates()) {
      candidates.add(base.resolve("webapps").resolve(fileName));
    }
    return candidates;
  }

  private static List<Path> jettyWebappWebXmlCandidates(String appName) {
    List<Path> candidates = new ArrayList<>();
    for (Path base : jettyBaseCandidates()) {
      candidates.add(
          base.resolve("webapps")
              .resolve(appName)
              .resolve("WEB-INF")
              .resolve(SOURCE_TOMCAT_WEB_XML));
    }
    return candidates;
  }

  /**
   * Parse the given DTS Tomcat 11 {@code web.xml} and p13n IIS connector properties (#9559; any
   * may be {@code null}/absent). Absent files contribute no entries; malformed or entity-bearing
   * XML contributes none for that file.
   */
  static Discovery discoverDtsWebContainer(DtsWebContainerConfigFiles files) {
    Accumulator acc = new Accumulator();
    discoverDtsWebContainer(files, acc);
    return acc.toDiscovery();
  }

  private static void discoverDtsWebContainer(DtsWebContainerConfigFiles files, Accumulator acc) {
    if (files == null) {
      return;
    }
    if (isRegular(files.tomcatWebXml())) {
      parseWebAppDescriptor(
          files.tomcatWebXml(),
          "dts.tomcat.webapp",
          "Tomcat 11 web.xml",
          CATEGORY_TOMCAT,
          SOURCE_TOMCAT_WEB_XML,
          acc);
    }
    if (isRegular(files.iisRewriteProperties())) {
      parseIisRewriteProperties(files.iisRewriteProperties(), acc);
    }
    if (isRegular(files.iisUriworkermapProperties())) {
      parseIisUriworkermapProperties(files.iisUriworkermapProperties(), acc);
    }
    if (isRegular(files.iisWorkersProperties())) {
      parseIisWorkersProperties(files.iisWorkersProperties(), acc);
    }
  }

  /** Production DTS Tomcat 11 conf resolution for the web.xml and IIS connector properties. */
  static DtsWebContainerConfigFiles dtsWebContainerConfigFiles() {
    List<Path> roots = dtsServerRootCandidates();
    return new DtsWebContainerConfigFiles(
        firstExistingUnder(roots, "conf", SOURCE_TOMCAT_WEB_XML),
        firstExistingUnder(roots, "conf", SOURCE_IIS_REWRITE_PROPERTIES),
        firstExistingUnder(roots, "conf", SOURCE_IIS_URIWORKERMAP_PROPERTIES),
        firstExistingUnder(roots, "conf", SOURCE_IIS_WORKERS_PROPERTIES));
  }

  /**
   * Parse a servlet {@code web.xml} descriptor (Jetty webdefault / Jetty app web.xml / Tomcat 11
   * web.xml, #9559) into bounded read-only Admin entries. Servlet definitions key on the
   * {@code servlet-name} (disambiguated when repeated), init parameters on their
   * {@code param-name}, mappings on the servlet name with indexed URL patterns, and security
   * constraints on the resource collection. The multi-thousand-row Tomcat MIME mapping table and
   * the Jetty locale-encoding list are represented by a summarized {@code .count} entry instead of
   * flattened per-row keys. Malformed or entity-bearing XML contributes no entries.
   */
  private static void parseWebAppDescriptor(
      Path path,
      String keyPrefix,
      String labelPrefix,
      String category,
      String sourceFile,
      Accumulator acc) {
    Document doc = parseXmlQuietly(path, sourceFile);
    if (doc == null) {
      return;
    }
    Element root = doc.getDocumentElement();
    if (root == null || !"web-app".equals(localTag(root))) {
      return;
    }
    addWebAppValue(
        acc,
        keyPrefix + ".version",
        labelPrefix + " descriptor version",
        category,
        sourceFile,
        root.getAttribute("version"));
    String metadataComplete = StringUtils.trimToNull(root.getAttribute("metadata-complete"));
    if (metadataComplete != null) {
      addWebAppValue(
          acc,
          keyPrefix + ".metadataComplete",
          labelPrefix + " metadata-complete flag",
          category,
          sourceFile,
          metadataComplete);
    }
    Set<String> usedServlets = new LinkedHashSet<>();
    Set<String> usedMappings = new LinkedHashSet<>();
    Set<String> usedContextParams = new LinkedHashSet<>();
    int servletIndex = 0;
    int mappingIndex = 0;
    int contextParamIndex = 0;
    int welcomeIndex = 0;
    int securityConstraintIndex = 0;
    int mimeMappingCount = 0;
    int localeMappingCount = 0;
    for (Element child : childElements(root)) {
      String tag = localTag(child);
      switch (tag) {
        case "description" ->
            addWebAppValue(
                acc,
                keyPrefix + ".description",
                labelPrefix + " description",
                category,
                sourceFile,
                collapseWhitespace(child.getTextContent()));
        case "display-name" ->
            addWebAppValue(
                acc,
                keyPrefix + ".displayName",
                labelPrefix + " display name",
                category,
                sourceFile,
                collapseWhitespace(child.getTextContent()));
        case "request-character-encoding" ->
            addWebAppValue(
                acc,
                keyPrefix + ".requestCharacterEncoding",
                labelPrefix + " request character encoding",
                category,
                sourceFile,
                child.getTextContent());
        case "response-character-encoding" ->
            addWebAppValue(
                acc,
                keyPrefix + ".responseCharacterEncoding",
                labelPrefix + " response character encoding",
                category,
                sourceFile,
                child.getTextContent());
        case "session-config" ->
            addWebAppValue(
                acc,
                keyPrefix + ".sessionTimeout",
                labelPrefix + " session timeout",
                category,
                sourceFile,
                webappChildText(child, "session-timeout"));
        case "context-param" -> {
          String paramName = webappChildText(child, "param-name");
          String value = webappChildText(child, "param-value");
          String token =
              uniqueIdentity(
                  keyToken(paramName, "param-" + contextParamIndex),
                  contextParamIndex,
                  usedContextParams);
          contextParamIndex++;
          addWebAppValue(
              acc,
              keyPrefix + ".contextParam." + token,
              labelPrefix + " context parameter " + (paramName != null ? paramName : token),
              category,
              sourceFile,
              value);
        }
        case "servlet" -> {
          String servletName = webappChildText(child, "servlet-name");
          String token =
              uniqueIdentity(
                  keyToken(servletName, "servlet-" + servletIndex),
                  servletIndex,
                  usedServlets);
          servletIndex++;
          String base = keyPrefix + ".servlet." + token;
          String label = labelPrefix + " servlet " + (servletName != null ? servletName : token);
          addWebAppValue(acc, base + ".name", label + " name", category, sourceFile, servletName);
          addWebAppValue(
              acc,
              base + ".class",
              label + " class",
              category,
              sourceFile,
              webappChildText(child, "servlet-class"));
          addWebAppValue(
              acc,
              base + ".loadOnStartup",
              label + " load-on-startup",
              category,
              sourceFile,
              webappChildText(child, "load-on-startup"));
          Set<String> usedParams = new LinkedHashSet<>();
          int paramIndex = 0;
          for (Element param : webappChildrenNamed(child, "init-param")) {
            String paramName = webappChildText(param, "param-name");
            String paramValue = webappChildText(param, "param-value");
            String paramToken =
                uniqueIdentity(
                    keyToken(paramName, "param-" + paramIndex), paramIndex, usedParams);
            paramIndex++;
            addWebAppValue(
                acc,
                base + ".initParam." + paramToken,
                label + " init parameter " + (paramName != null ? paramName : paramToken),
                category,
                sourceFile,
                paramValue);
          }
        }
        case "servlet-mapping" -> {
          String servletName = webappChildText(child, "servlet-name");
          String token =
              uniqueIdentity(
                  keyToken(servletName, "mapping-" + mappingIndex), mappingIndex, usedMappings);
          mappingIndex++;
          String base = keyPrefix + ".servletMapping." + token;
          String label =
              labelPrefix + " servlet mapping " + (servletName != null ? servletName : token);
          addWebAppValue(
              acc,
              base + ".servletName",
              label + " servlet name",
              category,
              sourceFile,
              servletName);
          int patternIndex = 0;
          for (Element pattern : webappChildrenNamed(child, "url-pattern")) {
            addWebAppValue(
                acc,
                base + ".urlPattern." + patternIndex,
                label + " URL pattern " + patternIndex,
                category,
                sourceFile,
                pattern.getTextContent());
            patternIndex++;
          }
        }
        case "welcome-file-list" -> {
          for (Element welcome : webappChildrenNamed(child, "welcome-file")) {
            addWebAppValue(
                acc,
                keyPrefix + ".welcomeFile." + welcomeIndex,
                labelPrefix + " welcome file " + welcomeIndex,
                category,
                sourceFile,
                welcome.getTextContent());
            welcomeIndex++;
          }
        }
        case "mime-mapping" -> mimeMappingCount++;
        case "locale-encoding-mapping-list" ->
            localeMappingCount +=
                webappChildrenNamed(child, "locale-encoding-mapping").size();
        case "security-constraint" -> {
          String constraintBase =
              keyPrefix + ".securityConstraint." + securityConstraintIndex;
          List<Element> collections =
              webappChildrenNamed(child, "web-resource-collection");
          for (int r = 0; r < collections.size(); r++) {
            Element collection = collections.get(r);
            String resourceBase = constraintBase + ".webResource." + r;
            String label =
                labelPrefix + " security constraint " + securityConstraintIndex + " resource " + r;
            addWebAppValue(
                acc,
                resourceBase + ".name",
                label + " name",
                category,
                sourceFile,
                webappChildText(collection, "web-resource-name"));
            int urlPatternIndex = 0;
            for (Element pattern : webappChildrenNamed(collection, "url-pattern")) {
              addWebAppValue(
                  acc,
                  resourceBase + ".urlPattern." + urlPatternIndex,
                  label + " URL pattern " + urlPatternIndex,
                  category,
                  sourceFile,
                  pattern.getTextContent());
              urlPatternIndex++;
            }
            int methodIndex = 0;
            for (Element method : webappChildrenNamed(collection, "http-method")) {
              addWebAppValue(
                  acc,
                  resourceBase + ".httpMethod." + methodIndex,
                  label + " HTTP method " + methodIndex,
                  category,
                  sourceFile,
                  method.getTextContent());
              methodIndex++;
            }
            int omissionIndex = 0;
            for (Element omission :
                webappChildrenNamed(collection, "http-method-omission")) {
              addWebAppValue(
                  acc,
                  resourceBase + ".httpMethodOmission." + omissionIndex,
                  label + " HTTP method omission " + omissionIndex,
                  category,
                  sourceFile,
                  omission.getTextContent());
              omissionIndex++;
            }
          }
          boolean authConstraintPresent =
              !webappChildrenNamed(child, "auth-constraint").isEmpty();
          addWebAppValue(
              acc,
              constraintBase + ".authConstraintPresent",
              labelPrefix + " security constraint " + securityConstraintIndex + " auth constraint",
              category,
              sourceFile,
              authConstraintPresent ? "true" : "false");
          securityConstraintIndex++;
        }
        default -> {
          // Unknown web.xml elements are intentionally not flattened (the Tomcat descriptor
          // carries a multi-thousand-row MIME table and future schema additions would otherwise
          // churn catalog keys).
        }
      }
    }
    if (mimeMappingCount > 0) {
      addWebAppValue(
          acc,
          keyPrefix + ".mimeMapping.count",
          labelPrefix + " MIME mapping count",
          category,
          sourceFile,
          Integer.toString(mimeMappingCount));
    }
    if (localeMappingCount > 0) {
      addWebAppValue(
          acc,
          keyPrefix + ".localeEncodingMapping.count",
          labelPrefix + " locale encoding mapping count",
          category,
          sourceFile,
          Integer.toString(localeMappingCount));
    }
  }

  private static List<Element> webappChildrenNamed(Element parent, String localName) {
    List<Element> children = new ArrayList<>();
    for (Element child : childElements(parent)) {
      if (localName.equals(localTag(child))) {
        children.add(child);
      }
    }
    return children;
  }

  private static String webappChildText(Element parent, String localName) {
    for (Element child : childElements(parent)) {
      if (localName.equals(localTag(child))) {
        return StringUtils.trimToNull(child.getTextContent());
      }
    }
    return null;
  }

  private static void addWebAppValue(
      Accumulator acc,
      String key,
      String displayName,
      String category,
      String sourceFile,
      String rawValue) {
    String value = StringUtils.trimToNull(rawValue);
    if (value == null) {
      return;
    }
    addOperationalXmlValue(acc, key, displayName, category, sourceFile, value);
  }

  /** Collapse runs of whitespace (multi-line XML descriptions) into single spaces. */
  private static String collapseWhitespace(String value) {
    String trimmed = StringUtils.trimToNull(value);
    return trimmed == null ? null : trimmed.replaceAll("\\s+", " ");
  }

  /**
   * Parse {@code rewrite.properties} (#9559, IIS connector): each active {@code
   * requested=replacement} line becomes an indexed pair of read-only Tomcat-category entries.
   * Comments-only files (the shipped state) contribute no entries.
   */
  private static void parseIisRewriteProperties(Path path, Accumulator acc) {
    int index = 0;
    for (Map.Entry<String, String> entry : parseIisMappingProperties(path).entrySet()) {
      String requested = StringUtils.trimToNull(entry.getKey());
      if (requested == null) {
        continue;
      }
      String base = "iis.tomcat.rewrite." + index;
      addOperationalXmlValue(
          acc,
          base + ".requested",
          "IIS rewrite rule " + index + " requested path",
          CATEGORY_TOMCAT,
          SOURCE_IIS_REWRITE_PROPERTIES,
          requested);
      addOperationalXmlValue(
          acc,
          base + ".replacement",
          "IIS rewrite rule " + index + " replacement path",
          CATEGORY_TOMCAT,
          SOURCE_IIS_REWRITE_PROPERTIES,
          entry.getValue());
      index++;
    }
  }

  /**
   * Parse {@code uriworkermap.properties} (#9559, IIS connector): each active {@code
   * url-pattern=worker} mapping becomes an indexed read-only pair of Tomcat-category entries.
   * Leading-{@code !} exclusion mappings (for example {@code
   * !/servlet-examples/*.jpeg=ajp13w}) are data in mod_jk syntax, not comments, so they are
   * preserved rather than dropped by {@link Properties#load(java.io.InputStream)}'s {@code !}
   * comment rule.
   */
  private static void parseIisUriworkermapProperties(Path path, Accumulator acc) {
    int index = 0;
    for (Map.Entry<String, String> entry : parseIisMappingProperties(path).entrySet()) {
      String pattern = StringUtils.trimToNull(entry.getKey());
      if (pattern == null) {
        continue;
      }
      String base = "iis.tomcat.uriworkermap." + index;
      addOperationalXmlValue(
          acc,
          base + ".pattern",
          "IIS URI worker mapping " + index + " URL pattern",
          CATEGORY_TOMCAT,
          SOURCE_IIS_URIWORKERMAP_PROPERTIES,
          pattern);
      addOperationalXmlValue(
          acc,
          base + ".worker",
          "IIS URI worker mapping " + index + " worker",
          CATEGORY_TOMCAT,
          SOURCE_IIS_URIWORKERMAP_PROPERTIES,
          entry.getValue());
      index++;
    }
  }

  /**
   * Parse an IIS/Tomcat connector mapping properties file ({@code rewrite.properties} /
   * {@code uriworkermap.properties}; #9559) into a deterministic key-sorted map. Unlike {@link
   * Properties#load(java.io.InputStream)}, a leading {@code !} mapping line containing {@code =}
   * is preserved (mod_jk uses {@code !/path=worker} for exclusion mappings); blank lines and
   * {@code #} comments are skipped. Invalid/comment lines without a mapping separator contribute
   * nothing.
   */
  private static Map<String, String> parseIisMappingProperties(Path path) {
    List<String> lines;
    try {
      lines = Files.readAllLines(path, StandardCharsets.ISO_8859_1);
    } catch (IOException | RuntimeException e) {
      log.debug("Unable to parse {} for catalog values: {}", path.getFileName(), e.getMessage());
      return Map.of();
    }
    Map<String, String> parsed = new LinkedHashMap<>();
    for (String rawLine : lines) {
      String line = rawLine.trim();
      if (line.isEmpty() || line.startsWith("#")) {
        continue;
      }
      int separator = line.indexOf('=');
      if (separator <= 0) {
        // A bare '! comment' line is not a mapping; no separator means nothing to index.
        continue;
      }
      String key = StringUtils.trimToNull(line.substring(0, separator));
      if (key == null) {
        continue;
      }
      parsed.put(key, line.substring(separator + 1).trim());
    }
    List<String> keys = new ArrayList<>(parsed.keySet());
    Collections.sort(keys);
    Map<String, String> ordered = new LinkedHashMap<>();
    for (String key : keys) {
      ordered.put(key, parsed.get(key));
    }
    return ordered;
  }

  /**
   * Parse {@code workers.properties} (#9559, IIS connector): flat worker properties keyed under
   * {@code iis.tomcat.workers.<rawKey>}; credential-named worker settings are masked by the shared
   * classifier.
   */
  private static void parseIisWorkersProperties(Path path, Accumulator acc) {
    for (Map.Entry<String, String> entry : parseOrderedProperties(path).entrySet()) {
      String rawKey = StringUtils.trimToNull(entry.getKey());
      if (rawKey == null) {
        continue;
      }
      addSystemPropertyEntry(
          SOURCE_IIS_WORKERS_PROPERTIES,
          CATEGORY_TOMCAT,
          "iis.tomcat.workers",
          rawKey,
          "IIS Tomcat worker setting " + rawKey,
          entry.getValue(),
          null,
          acc);
    }
  }

  /**
   * Parse {@code system/config/sys_macros.xml} (#9559): one indexed {@code sysMacros.macro.<n>.}
   * block per {@code PSXMacroDefinition} with its name, extractor class, and collapsed
   * description. Indexing (not the file's {@code id} attribute, which ships duplicated) keeps keys
   * stable and collision-free. Malformed or entity-bearing XML contributes no entries.
   */
  static Discovery discoverSysMacros(Path path) {
    Accumulator acc = new Accumulator();
    discoverSysMacros(path, acc);
    return acc.toDiscovery();
  }

  private static void discoverSysMacros(Path path, Accumulator acc) {
    if (!isRegular(path)) {
      return;
    }
    Document doc = parseXmlQuietly(path, SOURCE_SYS_MACROS_XML);
    if (doc == null) {
      return;
    }
    Element root = doc.getDocumentElement();
    if (root == null || !"PSXMacroDefinitionSet".equals(localTag(root))) {
      return;
    }
    int index = 0;
    for (Element definition : childElements(root)) {
      if (!"PSXMacroDefinition".equals(localTag(definition))) {
        continue;
      }
      String base = "sysMacros.macro." + index;
      addWebAppValue(
          acc,
          base + ".name",
          "Macro " + index + " name",
          CATEGORY_SERVER,
          SOURCE_SYS_MACROS_XML,
          webappChildText(definition, "Name"));
      addWebAppValue(
          acc,
          base + ".class",
          "Macro " + index + " extractor class",
          CATEGORY_SERVER,
          SOURCE_SYS_MACROS_XML,
          webappChildText(definition, "Class"));
      addWebAppValue(
          acc,
          base + ".description",
          "Macro " + index + " description",
          CATEGORY_SERVER,
          SOURCE_SYS_MACROS_XML,
          collapseWhitespace(webappChildText(definition, "Description")));
      index++;
    }
  }

  // ---------------------------------------------------------------------------------------------
  // Remaining deployed config files: FOP, Categories, content editors, installer packages,
  // database functions, and Velocity (#9780)
  // ---------------------------------------------------------------------------------------------

  /**
   * Resolved remaining deployed configuration files (#9780; any component may be {@code
   * null}/absent). Tests supply fixture paths through {@link #of}.
   */
  record RemainingDeployedConfigFiles(
      Path fopConfig,
      Path categoriesDefaultXml,
      Path categoriesTreeXml,
      Path contentEditorSystemDefXml,
      Path installPackagesXml,
      Path installPackagesUpgradeXml,
      Path sysDatabaseFunctionDefsXml,
      Path velocityProperties,
      Path velocityPrecompileProperties,
      Path velocityToolsXml) {

    static RemainingDeployedConfigFiles of(
        Path fopConfig,
        Path categoriesDefaultXml,
        Path categoriesTreeXml,
        Path contentEditorSystemDefXml,
        Path installPackagesXml,
        Path installPackagesUpgradeXml,
        Path sysDatabaseFunctionDefsXml,
        Path velocityProperties,
        Path velocityPrecompileProperties,
        Path velocityToolsXml) {
      return new RemainingDeployedConfigFiles(
          fopConfig,
          categoriesDefaultXml,
          categoriesTreeXml,
          contentEditorSystemDefXml,
          installPackagesXml,
          installPackagesUpgradeXml,
          sysDatabaseFunctionDefsXml,
          velocityProperties,
          velocityPrecompileProperties,
          velocityToolsXml);
    }

    static RemainingDeployedConfigFiles none() {
      return of(null, null, null, null, null, null, null, null, null, null);
    }

    /** Resolve the deployed layouts under one CMS install root (portable Path joins). */
    static RemainingDeployedConfigFiles under(Path installRoot) {
      Path rxConfig = installRoot.resolve("rxconfig");
      Path serverConfig = rxConfig.resolve("Server");
      return of(
          serverConfig.resolve(SOURCE_FOP_CONFIG),
          rxConfig.resolve("Categories").resolve(SOURCE_CATEGORIES_DEFAULT_XML),
          installRoot
              .resolve("web_resources")
              .resolve("categories")
              .resolve(SOURCE_CATEGORIES_TREE_XML),
          serverConfig
              .resolve("ContentEditors")
              .resolve(SOURCE_CONTENT_EDITOR_SYSTEM_DEF_XML),
          rxConfig.resolve("Installer").resolve(SOURCE_INSTALL_PACKAGES_XML),
          rxConfig.resolve("Installer").resolve(SOURCE_INSTALL_PACKAGES_UPGRADE_XML),
          serverConfig.resolve(SOURCE_SYS_DATABASE_FUNCTION_DEFS_XML),
          serverConfig.resolve(SOURCE_VELOCITY_PROPERTIES),
          serverConfig.resolve(SOURCE_VELOCITY_PRECOMPILE_PROPERTIES),
          installRoot
              .resolve("jetty")
              .resolve("base")
              .resolve("webapps")
              .resolve("Rhythmyx")
              .resolve("WEB-INF")
              .resolve("config")
              .resolve("velocity")
              .resolve(SOURCE_VELOCITY_TOOLS_XML));
    }
  }

  /**
   * Parse the given remaining deployed configuration files (#9780; any may be {@code
   * null}/absent). Absent or unreadable files contribute no entries; malformed or entity-bearing
   * XML contributes none for that file.
   */
  static Discovery discoverRemainingDeployed(RemainingDeployedConfigFiles files) {
    Accumulator acc = new Accumulator();
    discoverRemainingDeployed(files, acc);
    return acc.toDiscovery();
  }

  private static void discoverRemainingDeployed(
      RemainingDeployedConfigFiles files, Accumulator acc) {
    if (files == null) {
      return;
    }
    if (isRegular(files.fopConfig())) {
      parseFopConfig(files.fopConfig(), acc);
    }
    if (isRegular(files.categoriesDefaultXml())) {
      parseCategoriesDefault(files.categoriesDefaultXml(), acc);
    }
    if (isRegular(files.categoriesTreeXml())) {
      parseCategoriesTree(files.categoriesTreeXml(), acc);
    }
    if (isRegular(files.contentEditorSystemDefXml())) {
      parseContentEditorSystemDef(files.contentEditorSystemDefXml(), acc);
    }
    if (isRegular(files.installPackagesXml())) {
      parseInstallPackages(
          files.installPackagesXml(),
          "installPackages",
          SOURCE_INSTALL_PACKAGES_XML,
          acc);
    }
    if (isRegular(files.installPackagesUpgradeXml())) {
      parseInstallPackages(
          files.installPackagesUpgradeXml(),
          "installPackagesUpgrade",
          SOURCE_INSTALL_PACKAGES_UPGRADE_XML,
          acc);
    }
    if (isRegular(files.sysDatabaseFunctionDefsXml())) {
      parseSysDatabaseFunctionDefs(files.sysDatabaseFunctionDefsXml(), acc);
    }
    if (isRegular(files.velocityProperties())) {
      addSystemPropertiesFile(
          files.velocityProperties(),
          SOURCE_VELOCITY_PROPERTIES,
          CATEGORY_SERVER,
          "velocity",
          "Velocity",
          null,
          acc);
    }
    if (isRegular(files.velocityPrecompileProperties())) {
      addSystemPropertiesFile(
          files.velocityPrecompileProperties(),
          SOURCE_VELOCITY_PRECOMPILE_PROPERTIES,
          CATEGORY_SERVER,
          "velocityPrecompile",
          "Velocity precompile",
          null,
          acc);
    }
    if (isRegular(files.velocityToolsXml())) {
      parseVelocityTools(files.velocityToolsXml(), acc);
    }
  }

  /**
   * Production remaining-deployed resolution (#9780): the deployed layouts under the CMS install
   * roots plus source-tree fallbacks where a checkout layout exists.
   */
  static RemainingDeployedConfigFiles remainingDeployedConfigFiles() {
    List<Path> velocityToolsCandidates = new ArrayList<>();
    for (Path base : jettyBaseCandidates()) {
      velocityToolsCandidates.add(
          base.resolve("webapps")
              .resolve("Rhythmyx")
              .resolve("WEB-INF")
              .resolve("config")
              .resolve("velocity")
              .resolve(SOURCE_VELOCITY_TOOLS_XML));
    }
    velocityToolsCandidates.addAll(
        rootPathCandidates(
            List.of(
                List.of(
                    "jetty",
                    "base",
                    "webapps",
                    "Rhythmyx",
                    "WEB-INF",
                    "config",
                    "velocity",
                    SOURCE_VELOCITY_TOOLS_XML),
                List.of(
                    "WebUI",
                    "src",
                    "main",
                    "webapp",
                    "WEB-INF",
                    "config",
                    "velocity",
                    SOURCE_VELOCITY_TOOLS_XML))));
    return new RemainingDeployedConfigFiles(
        firstExistingFile(
            rootPathCandidates(
                List.of(
                    List.of("rxconfig", "Server", SOURCE_FOP_CONFIG),
                    List.of(
                        "modules",
                        "perc-toolkit",
                        "src",
                        "main",
                        "resources",
                        "InstallDir",
                        "rxconfig",
                        "Server",
                        SOURCE_FOP_CONFIG)))),
        firstExistingFile(
            rootPathCandidates(
                List.of(
                    List.of("rxconfig", "Categories", SOURCE_CATEGORIES_DEFAULT_XML),
                    List.of("system", "config", "Categories", SOURCE_CATEGORIES_DEFAULT_XML)))),
        firstExistingFile(
            rootPathCandidates(
                List.of(
                    List.of("web_resources", "categories", SOURCE_CATEGORIES_TREE_XML),
                    List.of("rxconfig", "Categories", SOURCE_CATEGORIES_TREE_XML),
                    List.of("system", "config", "Categories", SOURCE_CATEGORIES_TREE_XML)))),
        firstExistingFile(
            systemConfigSubdirCandidates(
                List.of("ContentEditors"), SOURCE_CONTENT_EDITOR_SYSTEM_DEF_XML)),
        firstExistingFile(
            rootPathCandidates(
                List.of(List.of("rxconfig", "Installer", SOURCE_INSTALL_PACKAGES_XML)))),
        firstExistingFile(
            rootPathCandidates(
                List.of(
                    List.of(
                        "rxconfig", "Installer", SOURCE_INSTALL_PACKAGES_UPGRADE_XML)))),
        firstExistingFile(systemConfigCandidates(SOURCE_SYS_DATABASE_FUNCTION_DEFS_XML)),
        firstExistingFile(systemConfigCandidates(SOURCE_VELOCITY_PROPERTIES)),
        firstExistingFile(systemConfigCandidates(SOURCE_VELOCITY_PRECOMPILE_PROPERTIES)),
        firstExistingFile(velocityToolsCandidates));
  }

  /** Candidates for a list of relative layouts under each install root (portable Path joins). */
  private static List<Path> rootPathCandidates(List<List<String>> layouts) {
    List<Path> candidates = new ArrayList<>();
    for (Path root : installRoots()) {
      for (List<String> segments : layouts) {
        Path candidate = root;
        for (String segment : segments) {
          candidate = candidate.resolve(segment);
        }
        candidates.add(candidate);
      }
    }
    return candidates;
  }

  /** Trimmed read-only Admin value from a #9780 XML domain (blank values emit no entry). */
  private static void addLegacySetting(
      Accumulator acc,
      String key,
      String displayName,
      String category,
      String sourceFile,
      String rawValue) {
    String value = StringUtils.trimToNull(rawValue);
    if (value == null) {
      return;
    }
    addOperationalXmlValue(acc, key, displayName, category, sourceFile, value);
  }

  /** Comma-joined {@code list} read-only Admin entry from a #9780 XML domain. */
  private static void addLegacyListSetting(
      Accumulator acc,
      String key,
      String displayName,
      String category,
      String sourceFile,
      List<String> items) {
    List<String> cleaned = new ArrayList<>();
    for (String item : items) {
      String value = StringUtils.trimToNull(item);
      if (value != null) {
        cleaned.add(value);
      }
    }
    if (cleaned.isEmpty()) {
      return;
    }
    String joined = String.join(",", cleaned);
    acc.add(
        readOnlyDef(
            key,
            displayName,
            "Read-only list discovered from "
                + sourceFile
                + " (edit "
                + sourceFile
                + " and restart to change).",
            category,
            sourceFile,
            "list",
            looksSecretKey(key) || valueLooksCredentialBearing(joined),
            true,
            ConfigurationCatalog.VISIBILITY_ADMIN),
        joined);
  }

  /** Descendant elements with the given local tag in document order. */
  private static List<Element> descendantsNamed(Element parent, String tag) {
    List<Element> out = new ArrayList<>();
    collectDescendantsNamed(parent, tag, out);
    return out;
  }

  /**
   * Parse {@code rxconfig/Server/fop.config} (#9780, category {@code Publishing}): the FOP
   * version, base URL, source/target resolution, default page settings, and per-renderer settings
   * (MIME identity token, filter list, active configured fonts, and simple child settings such as
   * {@code format}/{@code link}/{@code strokeText}/{@code pageSize}). Commented examples never
   * surface as enabled. Malformed or entity-bearing files contribute no entries.
   */
  private static void parseFopConfig(Path path, Accumulator acc) {
    Document doc = parseXmlQuietly(path, SOURCE_FOP_CONFIG);
    if (doc == null) {
      return;
    }
    Element root = doc.getDocumentElement();
    if (root == null || !"fop".equals(localTag(root))) {
      return;
    }
    addLegacySetting(
        acc,
        "fop.version",
        "FOP configuration version",
        CATEGORY_PUBLISHING,
        SOURCE_FOP_CONFIG,
        root.getAttribute("version"));
    addLegacySetting(
        acc,
        "fop.base",
        "FOP base URL for relative references",
        CATEGORY_PUBLISHING,
        SOURCE_FOP_CONFIG,
        webappChildText(root, "base"));
    addLegacySetting(
        acc,
        "fop.sourceResolution",
        "FOP source resolution (dpi)",
        CATEGORY_PUBLISHING,
        SOURCE_FOP_CONFIG,
        webappChildText(root, "source-resolution"));
    addLegacySetting(
        acc,
        "fop.targetResolution",
        "FOP target resolution (dpi)",
        CATEGORY_PUBLISHING,
        SOURCE_FOP_CONFIG,
        webappChildText(root, "target-resolution"));
    addFopDefaultPageSettings(root, acc);
    addFopRenderers(root, acc);
  }

  private static void addFopDefaultPageSettings(Element root, Accumulator acc) {
    for (Element settings : childElementsNamed(root, "default-page-settings")) {
      for (String attribute : sortedAttributeNames(settings)) {
        addLegacySetting(
            acc,
            "fop.defaultPageSettings." + camelToken(attribute, attribute),
            "FOP default page " + attribute,
            CATEGORY_PUBLISHING,
            SOURCE_FOP_CONFIG,
            settings.getAttribute(attribute));
      }
    }
  }

  private static void addFopRenderers(Element root, Accumulator acc) {
    Set<String> usedRenderers = new LinkedHashSet<>();
    int rendererIndex = 0;
    for (Element renderers : childElementsNamed(root, "renderers")) {
      for (Element renderer : childElementsNamed(renderers, "renderer")) {
        String mime = StringUtils.trimToNull(renderer.getAttribute("mime"));
        String identity =
            uniqueIdentity(
                keyToken(mime, "renderer-" + rendererIndex), rendererIndex, usedRenderers);
        String label = "FOP renderer " + (mime != null ? mime : identity);
        String base = "fop.renderer." + identity;
        addFopRendererChildren(renderer, base, label, acc);
        rendererIndex++;
      }
    }
  }

  private static void addFopRendererChildren(
      Element renderer, String base, String label, Accumulator acc) {
    int fontIndex = 0;
    for (Element child : childElements(renderer)) {
      String tag = localTag(child);
      if ("filterList".equals(tag)) {
        List<String> filters = new ArrayList<>();
        for (Element value : childElementsNamed(child, "value")) {
          filters.add(value.getTextContent());
        }
        addLegacyListSetting(
            acc,
            base + ".filterList",
            label + " filter list",
            CATEGORY_PUBLISHING,
            SOURCE_FOP_CONFIG,
            filters);
      } else if ("fonts".equals(tag)) {
        fontIndex = addFopFonts(child, base, label, fontIndex, acc);
      } else {
        addFopRendererLeaf(child, tag, base, label, acc);
      }
    }
  }

  private static int addFopFonts(
      Element fonts, String base, String label, int startIndex, Accumulator acc) {
    int fontIndex = startIndex;
    for (Element font : childElementsNamed(fonts, "font")) {
      if (fontIndex >= MAX_FOP_FONTS) {
        break;
      }
      String fontBase = base + ".font." + fontIndex;
      for (String attribute : sortedAttributeNames(font)) {
        addLegacySetting(
            acc,
            fontBase + "." + camelToken(attribute, attribute),
            label + " font " + fontIndex + " " + attribute,
            CATEGORY_PUBLISHING,
            SOURCE_FOP_CONFIG,
            font.getAttribute(attribute));
      }
      List<String> triplets = new ArrayList<>();
      for (Element triplet : childElementsNamed(font, "font-triplet")) {
        triplets.add(
            StringUtils.defaultString(triplet.getAttribute("name"))
                + ":"
                + StringUtils.defaultString(triplet.getAttribute("style"))
                + ":"
                + StringUtils.defaultString(triplet.getAttribute("weight")));
      }
      addLegacyListSetting(
          acc,
          fontBase + ".triplets",
          label + " font " + fontIndex + " triplets",
          CATEGORY_PUBLISHING,
          SOURCE_FOP_CONFIG,
          triplets);
      fontIndex++;
    }
    return fontIndex;
  }

  private static void addFopRendererLeaf(
      Element child, String tag, String base, String label, Accumulator acc) {
    String tagToken = camelToken(tag, tag);
    List<String> attributes = sortedAttributeNames(child);
    if (attributes.isEmpty()) {
      addLegacySetting(
          acc,
          base + "." + tagToken,
          label + " " + tag,
          CATEGORY_PUBLISHING,
          SOURCE_FOP_CONFIG,
          child.getTextContent());
      return;
    }
    for (String attribute : attributes) {
      addLegacySetting(
          acc,
          base + "." + tagToken + "." + camelToken(attribute, attribute),
          label + " " + tag + " " + attribute,
          CATEGORY_PUBLISHING,
          SOURCE_FOP_CONFIG,
          child.getAttribute(attribute));
    }
  }

  /** Upper bound for active FOP font definitions surfaced per renderer. */
  private static final int MAX_FOP_FONTS = 50;

  /**
   * Parse {@code rxconfig/Categories/default.xml} (#9780): the category tree configuration URL
   * ({@code CategoryConfig/tree/@url}) read by the page category configuration DAO. Malformed or
   * entity-bearing files contribute no entries.
   */
  private static void parseCategoriesDefault(Path path, Accumulator acc) {
    Document doc = parseXmlQuietly(path, SOURCE_CATEGORIES_DEFAULT_XML);
    if (doc == null) {
      return;
    }
    Element root = doc.getDocumentElement();
    if (root == null || !"CategoryConfig".equals(localTag(root))) {
      return;
    }
    for (Element tree : childElementsNamed(root, "tree")) {
      addLegacySetting(
          acc,
          "categories.default.treeUrl",
          "Category tree configuration URL",
          CATEGORY_SERVER,
          SOURCE_CATEGORIES_DEFAULT_XML,
          tree.getAttribute("url"));
    }
  }

  /** Upper bound for per-node detail entries surfaced from a legacy category tree. */
  private static final int MAX_CATEGORY_TREE_NODES = 100;

  /**
   * Parse the legacy {@code web_resources/categories/tree.xml} (#9780): the root label, total node
   * count, and bounded per-node id/label/selectable detail in document order. The shipped file is
   * an empty tree, so only the label and a zero node count surface. Malformed or entity-bearing
   * files contribute no entries.
   */
  private static void parseCategoriesTree(Path path, Accumulator acc) {
    Document doc = parseXmlQuietly(path, SOURCE_CATEGORIES_TREE_XML);
    if (doc == null) {
      return;
    }
    Element root = doc.getDocumentElement();
    if (root == null || !"Tree".equals(localTag(root))) {
      return;
    }
    addLegacySetting(
        acc,
        "categories.tree.label",
        "Category tree root label",
        CATEGORY_SERVER,
        SOURCE_CATEGORIES_TREE_XML,
        root.getAttribute("label"));
    List<Element> nodes = descendantsNamed(root, "Node");
    addLegacySetting(
        acc,
        "categories.tree.nodeCount",
        "Category tree node count",
        CATEGORY_SERVER,
        SOURCE_CATEGORIES_TREE_XML,
        String.valueOf(nodes.size()));
    int limit = Math.min(nodes.size(), MAX_CATEGORY_TREE_NODES);
    for (int i = 0; i < limit; i++) {
      Element node = nodes.get(i);
      String base = "categories.tree.node." + i;
      addLegacySetting(
          acc,
          base + ".id",
          "Category tree node " + i + " id",
          CATEGORY_SERVER,
          SOURCE_CATEGORIES_TREE_XML,
          node.getAttribute("id"));
      addLegacySetting(
          acc,
          base + ".label",
          "Category tree node " + i + " label",
          CATEGORY_SERVER,
          SOURCE_CATEGORIES_TREE_XML,
          node.getAttribute("label"));
      addLegacySetting(
          acc,
          base + ".selectable",
          "Category tree node " + i + " selectable",
          CATEGORY_SERVER,
          SOURCE_CATEGORIES_TREE_XML,
          node.getAttribute("selectable"));
    }
  }

  /**
   * Parse {@code rxconfig/Server/ContentEditors/ContentEditorSystemDef.xml} (#9780, category
   * {@code Server}): bounded semantic discovery of the cache timeout, system fieldset, system
   * locator backend credentials/table references, command-handler stylesheet lists, application
   * flow handlers, section-link requests, command-handler exits, init params, and display-mapper
   * summary. Backend credential child values such as {@code password}/{@code userId} mask through
   * the shared secret heuristics. Malformed or entity-bearing files contribute no entries.
   */
  private static void parseContentEditorSystemDef(Path path, Accumulator acc) {
    Document doc = parseXmlQuietly(path, SOURCE_CONTENT_EDITOR_SYSTEM_DEF_XML);
    if (doc == null) {
      return;
    }
    Element root = doc.getDocumentElement();
    if (root == null || !"ContentEditorSystemDef".equals(localTag(root))) {
      return;
    }
    addLegacySetting(
        acc,
        "contentEditorSystemDef.cacheTimeout",
        "Content editor system definition cache timeout",
        CATEGORY_SERVER,
        SOURCE_CONTENT_EDITOR_SYSTEM_DEF_XML,
        root.getAttribute("cacheTimeout"));
    addContentEditorFieldSet(root, acc);
    addContentEditorSystemLocator(root, acc);
    addContentEditorCommandHandlers(root, acc);
    addContentEditorSectionLinks(root, acc);
    addContentEditorExits(root, acc);
    addContentEditorInitParams(root, acc);
    addContentEditorDisplayMapper(root, acc);
  }

  private static void addContentEditorFieldSet(Element root, Accumulator acc) {
    List<Element> fieldSets = childElementsNamed(root, "PSXFieldSet");
    if (fieldSets.isEmpty()) {
      return;
    }
    Element fieldSet = fieldSets.get(0);
    addLegacySetting(
        acc,
        "contentEditorSystemDef.fieldSet.name",
        "Content editor system fieldset name",
        CATEGORY_SERVER,
        SOURCE_CONTENT_EDITOR_SYSTEM_DEF_XML,
        fieldSet.getAttribute("name"));
    List<String> fields = new ArrayList<>();
    for (Element field : childElementsNamed(fieldSet, "PSXField")) {
      fields.add(field.getAttribute("name"));
    }
    addLegacySetting(
        acc,
        "contentEditorSystemDef.fieldSet.fieldCount",
        "Content editor system fieldset field count",
        CATEGORY_SERVER,
        SOURCE_CONTENT_EDITOR_SYSTEM_DEF_XML,
        String.valueOf(fields.size()));
    addLegacyListSetting(
        acc,
        "contentEditorSystemDef.fieldSet.fields",
        "Content editor system fieldset fields",
        CATEGORY_SERVER,
        SOURCE_CONTENT_EDITOR_SYSTEM_DEF_XML,
        fields);
  }

  private static void addContentEditorSystemLocator(Element root, Accumulator acc) {
    Set<String> usedBackends = new LinkedHashSet<>();
    int index = 0;
    for (Element backend : descendantsNamed(root, "PSXBackEndCredential")) {
      String id = StringUtils.trimToNull(backend.getAttribute("id"));
      String identity =
          uniqueIdentity(keyToken(id, "backend-" + index), index, usedBackends);
      String label = "Content editor backend " + (id != null ? id : identity);
      for (Element child : childElements(backend)) {
        String tag = localTag(child);
        addLegacySetting(
            acc,
            "contentEditorSystemDef.systemLocator.backend."
                + identity
                + "."
                + camelToken(tag, tag),
            label + " " + tag,
            CATEGORY_SERVER,
            SOURCE_CONTENT_EDITOR_SYSTEM_DEF_XML,
            child.getTextContent());
      }
      index++;
    }
    Set<String> usedTables = new LinkedHashSet<>();
    index = 0;
    for (Element tableRef : descendantsNamed(root, "PSXTableRef")) {
      String alias = StringUtils.trimToNull(tableRef.getAttribute("alias"));
      String identity =
          uniqueIdentity(keyToken(alias, "table-" + index), index, usedTables);
      addLegacySetting(
          acc,
          "contentEditorSystemDef.systemLocator.tableRef." + identity + ".name",
          "Content editor table reference "
              + (alias != null ? alias : identity)
              + " name",
          CATEGORY_SERVER,
          SOURCE_CONTENT_EDITOR_SYSTEM_DEF_XML,
          tableRef.getAttribute("name"));
      index++;
    }
  }

  private static void addContentEditorCommandHandlers(Element root, Accumulator acc) {
    Set<String> usedHandlers = new LinkedHashSet<>();
    int index = 0;
    for (Element block : childElementsNamed(root, "PSXCommandHandlerStylesheets")) {
      for (Element handler : childElementsNamed(block, "CommandHandler")) {
        String name = StringUtils.trimToNull(handler.getAttribute("name"));
        String identity =
            uniqueIdentity(keyToken(name, "handler-" + index), index, usedHandlers);
        List<String> hrefs = new ArrayList<>();
        for (Element href : descendantsNamed(handler, "Href")) {
          hrefs.add(href.getTextContent());
        }
        addLegacyListSetting(
            acc,
            "contentEditorSystemDef.commandHandler." + identity + ".stylesheets",
            "Content editor command handler "
                + (name != null ? name : identity)
                + " stylesheets",
            CATEGORY_SERVER,
            SOURCE_CONTENT_EDITOR_SYSTEM_DEF_XML,
            hrefs);
        index++;
      }
    }
    for (Element flow : childElementsNamed(root, "PSXApplicationFlow")) {
      List<String> handlers = new ArrayList<>();
      for (Element handler : childElementsNamed(flow, "CommandHandler")) {
        handlers.add(handler.getAttribute("name"));
      }
      addLegacyListSetting(
          acc,
          "contentEditorSystemDef.applicationFlow.handlers",
          "Content editor application flow handlers",
          CATEGORY_SERVER,
          SOURCE_CONTENT_EDITOR_SYSTEM_DEF_XML,
          handlers);
    }
  }

  private static void addContentEditorSectionLinks(Element root, Accumulator acc) {
    for (Element section : childElementsNamed(root, "SectionLinkList")) {
      Set<String> usedLinks = new LinkedHashSet<>();
      int index = 0;
      for (Element request : childElementsNamed(section, "PSXUrlRequest")) {
        String name = StringUtils.trimToNull(request.getAttribute("name"));
        String identity =
            uniqueIdentity(keyToken(name, "link-" + index), index, usedLinks);
        String label = "Content editor section link " + (name != null ? name : identity);
        List<Element> calls = descendantsNamed(request, "PSXExtensionCall");
        if (!calls.isEmpty()) {
          addLegacySetting(
              acc,
              "contentEditorSystemDef.sectionLink." + identity + ".extension",
              label + " extension",
              CATEGORY_SERVER,
              SOURCE_CONTENT_EDITOR_SYSTEM_DEF_XML,
              webappChildText(calls.get(0), "name"));
        }
        List<String> texts = descendantTextList(request, "text");
        if (!texts.isEmpty()) {
          addLegacySetting(
              acc,
              "contentEditorSystemDef.sectionLink." + identity + ".target",
              label + " target",
              CATEGORY_SERVER,
              SOURCE_CONTENT_EDITOR_SYSTEM_DEF_XML,
              texts.get(0));
        }
        index++;
      }
    }
  }

  private static void addContentEditorExits(Element root, Accumulator acc) {
    Set<String> usedCommands = new LinkedHashSet<>();
    int index = 0;
    for (Element exits : childElementsNamed(root, "CommandHandlerExits")) {
      String command = StringUtils.trimToNull(exits.getAttribute("commandName"));
      String identity =
          uniqueIdentity(keyToken(command, "command-" + index), index, usedCommands);
      String label = "Content editor command exits " + (command != null ? command : identity);
      for (Element part : childElements(exits)) {
        String tag = localTag(part);
        String suffix;
        if ("InputDataExits".equals(tag)) {
          suffix = "input";
        } else if ("ResultDataExits".equals(tag)) {
          suffix = "result";
        } else {
          continue;
        }
        addLegacyListSetting(
            acc,
            "contentEditorSystemDef.exits." + identity + "." + suffix,
            label + " " + suffix + " extensions",
            CATEGORY_SERVER,
            SOURCE_CONTENT_EDITOR_SYSTEM_DEF_XML,
            extensionCallNames(part));
      }
      index++;
    }
  }

  private static List<String> extensionCallNames(Element parent) {
    List<String> names = new ArrayList<>();
    for (Element call : descendantsNamed(parent, "PSXExtensionCall")) {
      String name = webappChildText(call, "name");
      if (name != null) {
        names.add(name);
      }
    }
    return names;
  }

  private static void addContentEditorInitParams(Element root, Accumulator acc) {
    Set<String> usedCommands = new LinkedHashSet<>();
    int index = 0;
    for (Element params : childElementsNamed(root, "InitParams")) {
      String command = directChildText(params, "CommandName");
      String identity =
          uniqueIdentity(keyToken(command, "params-" + index), index, usedCommands);
      String label =
          "Content editor init param (" + (command != null ? command : identity) + ")";
      for (Element param : childElementsNamed(params, "PSXParam")) {
        String name = StringUtils.trimToNull(param.getAttribute("name"));
        if (name == null) {
          continue;
        }
        List<String> values = descendantTextList(param, "text");
        addLegacySetting(
            acc,
            "contentEditorSystemDef.initParams."
                + identity
                + "."
                + keyToken(name, name),
            label + " " + name,
            CATEGORY_SERVER,
            SOURCE_CONTENT_EDITOR_SYSTEM_DEF_XML,
            values.isEmpty() ? null : values.get(0));
      }
      index++;
    }
  }

  private static void addContentEditorDisplayMapper(Element root, Accumulator acc) {
    for (Element uiDefinition : childElementsNamed(root, "PSXUIDefinition")) {
      for (Element mapper : childElementsNamed(uiDefinition, "PSXDisplayMapper")) {
        addLegacySetting(
            acc,
            "contentEditorSystemDef.displayMapper.fieldSetRef",
            "Content editor display mapper fieldset reference",
            CATEGORY_SERVER,
            SOURCE_CONTENT_EDITOR_SYSTEM_DEF_XML,
            mapper.getAttribute("fieldSetRef"));
        List<Element> mappings = childElementsNamed(mapper, "PSXDisplayMapping");
        addLegacySetting(
            acc,
            "contentEditorSystemDef.displayMapper.mappingCount",
            "Content editor display mapping count",
            CATEGORY_SERVER,
            SOURCE_CONTENT_EDITOR_SYSTEM_DEF_XML,
            String.valueOf(mappings.size()));
        List<String> fields = new ArrayList<>();
        for (Element mapping : mappings) {
          fields.add(directChildText(mapping, "FieldRef"));
        }
        addLegacyListSetting(
            acc,
            "contentEditorSystemDef.displayMapper.fields",
            "Content editor display mapping fields",
            CATEGORY_SERVER,
            SOURCE_CONTENT_EDITOR_SYSTEM_DEF_XML,
            fields);
      }
    }
  }

  /**
   * Parse one installer package list ({@code InstallPackages.xml} or the deployed {@code
   * InstallPackages.upgrade.xml} template, #9780): one {@code status} entry per {@code
   * PackageFileEntry} keyed by the package-name token (duplicates disambiguated by index), plus a
   * summary {@code entryCount}. Statuses drive the startup package installer (PENDING installs,
   * UNINSTALL/REVERT handled at startup). Malformed or entity-bearing files contribute no entries.
   */
  private static void parseInstallPackages(
      Path path, String keyPrefix, String sourceFile, Accumulator acc) {
    Document doc = parseXmlQuietly(path, sourceFile);
    if (doc == null) {
      return;
    }
    Element root = doc.getDocumentElement();
    if (root == null || !"PackageFileList".equals(localTag(root))) {
      return;
    }
    List<Element> entries = childElementsNamed(root, "PackageFileEntry");
    addLegacySetting(
        acc,
        keyPrefix + ".entryCount",
        "Package installer entry count",
        CATEGORY_SERVER,
        sourceFile,
        String.valueOf(entries.size()));
    Set<String> usedPackages = new LinkedHashSet<>();
    int index = 0;
    for (Element entry : entries) {
      String packageName = StringUtils.trimToNull(directChildText(entry, "packageName"));
      String identity =
          uniqueIdentity(keyToken(packageName, "entry-" + index), index, usedPackages);
      addLegacySetting(
          acc,
          keyPrefix + ".entry." + identity + ".status",
          "Package installer entry "
              + index
              + " ("
              + (packageName != null ? packageName : identity)
              + ") status",
          CATEGORY_SERVER,
          sourceFile,
          directChildText(entry, "status"));
      index++;
    }
  }

  /**
   * Parse {@code rxconfig/Server/sys_DatabaseFunctionDefs.xml} (#9780, category {@code
   * Datasources}): per standard database function its driver list and, per driver, the SQL body
   * template and parameter names. The wildcard {@code *} driver is keyed {@code any}. Malformed
   * or entity-bearing files contribute no entries.
   */
  private static void parseSysDatabaseFunctionDefs(Path path, Accumulator acc) {
    Document doc = parseXmlQuietly(path, SOURCE_SYS_DATABASE_FUNCTION_DEFS_XML);
    if (doc == null) {
      return;
    }
    Element root = doc.getDocumentElement();
    if (root == null || !"PSXDatabaseFunctionsColl".equals(localTag(root))) {
      return;
    }
    Set<String> usedFunctions = new LinkedHashSet<>();
    int functionIndex = 0;
    for (Element function : childElementsNamed(root, "PSXDatabaseFunction")) {
      String functionName = StringUtils.trimToNull(function.getAttribute("standardFunctionName"));
      String functionToken =
          uniqueIdentity(
              keyToken(functionName, "function-" + functionIndex),
              functionIndex,
              usedFunctions);
      String functionLabel = functionName != null ? functionName : functionToken;
      List<Element> defs = childElementsNamed(function, "PSXDatabaseFunctionDef");
      List<String> drivers = new ArrayList<>();
      for (Element def : defs) {
        drivers.add(def.getAttribute("driver"));
      }
      addLegacyListSetting(
          acc,
          "sysDatabaseFunction." + functionToken + ".drivers",
          "Database function " + functionLabel + " drivers",
          CATEGORY_DATASOURCES,
          SOURCE_SYS_DATABASE_FUNCTION_DEFS_XML,
          drivers);
      Set<String> usedDrivers = new LinkedHashSet<>();
      int defIndex = 0;
      for (Element def : defs) {
        String driver = StringUtils.trimToNull(def.getAttribute("driver"));
        String driverToken =
            "*".equals(driver)
                ? "any"
                : keyToken(driver, "driver-" + defIndex);
        String identity =
            uniqueIdentity(driverToken, defIndex, usedDrivers);
        String label =
            "Database function "
                + functionLabel
                + " ("
                + (driver != null ? driver : identity)
                + ")";
        String base = "sysDatabaseFunction." + functionToken + "." + identity;
        addLegacySetting(
            acc,
            base + ".body",
            label + " SQL body",
            CATEGORY_DATASOURCES,
            SOURCE_SYS_DATABASE_FUNCTION_DEFS_XML,
            directChildText(def, "Body"));
        List<String> params = new ArrayList<>();
        for (Element param : childElementsNamed(def, "Param")) {
          params.add(param.getAttribute("name"));
        }
        addLegacyListSetting(
            acc,
            base + ".params",
            label + " parameters",
            CATEGORY_DATASOURCES,
            SOURCE_SYS_DATABASE_FUNCTION_DEFS_XML,
            params);
        defIndex++;
      }
      functionIndex++;
    }
  }

  /**
   * Parse the deployed {@code WEB-INF/config/velocity/tools.xml} (#9780, category {@code
   * Server}): the {@code <data>} configuration values and each toolbox scope's tools keyed by
   * tool {@code key} with the tool class value. Malformed or entity-bearing files contribute no
   * entries.
   */
  private static void parseVelocityTools(Path path, Accumulator acc) {
    Document doc = parseXmlQuietly(path, SOURCE_VELOCITY_TOOLS_XML);
    if (doc == null) {
      return;
    }
    Element root = doc.getDocumentElement();
    if (root == null || !"tools".equals(localTag(root))) {
      return;
    }
    Set<String> usedData = new LinkedHashSet<>();
    int dataIndex = 0;
    for (Element data : childElementsNamed(root, "data")) {
      String key = StringUtils.trimToNull(data.getAttribute("key"));
      String identity =
          uniqueIdentity(keyToken(key, "data-" + dataIndex), dataIndex, usedData);
      addLegacySetting(
          acc,
          "velocityTools.data." + identity,
          "Velocity tools data " + (key != null ? key : identity),
          CATEGORY_SERVER,
          SOURCE_VELOCITY_TOOLS_XML,
          data.getAttribute("value"));
      dataIndex++;
    }
    Set<String> usedScopes = new LinkedHashSet<>();
    int toolboxIndex = 0;
    for (Element toolbox : childElementsNamed(root, "toolbox")) {
      String scope = StringUtils.trimToNull(toolbox.getAttribute("scope"));
      String scopeToken =
          uniqueIdentity(
              keyToken(scope, "toolbox-" + toolboxIndex), toolboxIndex, usedScopes);
      Set<String> usedTools = new LinkedHashSet<>();
      int toolIndex = 0;
      for (Element tool : childElementsNamed(toolbox, "tool")) {
        String toolKey = StringUtils.trimToNull(tool.getAttribute("key"));
        String identity =
            uniqueIdentity(keyToken(toolKey, "tool-" + toolIndex), toolIndex, usedTools);
        addLegacySetting(
            acc,
            "velocityTools." + scopeToken + "." + identity + ".class",
            "Velocity tool "
                + (scope != null ? scope : scopeToken)
                + "."
                + (toolKey != null ? toolKey : identity)
                + " class",
            CATEGORY_SERVER,
            SOURCE_VELOCITY_TOOLS_XML,
            tool.getAttribute("class"));
        toolIndex++;
      }
      toolboxIndex++;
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
        log4j2Tomcat,
        firstExistingUnderAny(
            roots,
            List.of(
                List.of("etc", SOURCE_DTS_REALM_PROPERTIES),
                List.of("resources", "etc", SOURCE_DTS_REALM_PROPERTIES),
                List.of("conf", "perc", SOURCE_DTS_REALM_PROPERTIES))),
        firstExistingUnderAny(
            roots,
            List.of(
                List.of("etc", SOURCE_DTS_REALM_XML),
                List.of("resources", "etc", SOURCE_DTS_REALM_XML),
                List.of("conf", "perc", SOURCE_DTS_REALM_XML))),
        firstExistingUnderAny(
            roots,
            List.of(
                List.of("conf", SOURCE_TOMCAT_USERS_XML),
                List.of("conf", "perc", SOURCE_TOMCAT_USERS_XML))),
        dtsWebappConfigFiles());
  }

  /**
   * First existing file trying each root (in production-first order) across every supported
   * layout before moving to the next root (Codex P2, #9399: layout-major iteration would let a
   * staging {@code etc/} file beat the production {@code resources/etc/} file). Package-visible
   * for the precedence regression test.
   */
  static Path firstExistingUnderAny(List<Path> roots, List<List<String>> layouts) {
    for (Path root : roots) {
      Path found = firstExistingUnder(root, layouts);
      if (found != null) {
        return found;
      }
    }
    return null;
  }

  /** First existing file under one root for any of the segment layouts, in layout order. */
  private static Path firstExistingUnder(Path root, List<List<String>> layouts) {
    for (List<String> segments : layouts) {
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

  /**
   * Writable twin of {@link #readOnlyDef} (#9836): same shape, {@code readOnly=false}. Used for
   * the promoted CMS {@code log4j2.xml} logger levels (shipped default null: a reset removes the
   * explicit level, but discovery retains this definition with a null raw value — see {@code
   * addLoggerLevelEntries}) and, via the overload below, the promoted audit-log/startup keys
   * (#9906, shipped default retained so a reset rewrites the default value).
   */
  private static ConfigurationCatalog.Definition writableDef(
      String key,
      String displayName,
      String description,
      String category,
      String sourceFile,
      String dataType,
      boolean secret,
      boolean restartRequired,
      String visibility) {
    return writableDef(
        key, displayName, description, category, sourceFile, dataType, null, secret,
        restartRequired, visibility);
  }

  /** Writable definition with an explicit shipped default (#9906 promoted properties keys). */
  private static ConfigurationCatalog.Definition writableDef(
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
    return new ConfigurationCatalog.Definition(
        key,
        displayName,
        description,
        category,
        sourceFile,
        dataType,
        defaultValue,
        secret,
        restartRequired,
        visibility,
        false);
  }

  /**
   * Production write target for the promoted CMS logger levels (#9836): the first existing
   * {@code log4j2.xml} candidate in the discovery layout order, or {@code null} when no deployed
   * file is discoverable (the adaptor then fails the write cleanly instead of guessing a path).
   */
  static Path resolveLog4j2XmlPath() {
    return firstExistingFile(log4j2Candidates());
  }

  /**
   * Production write target for the promoted {@code audit-log.properties} keys (#9906): the first
   * existing candidate in the {@code system/config} discovery layout order, or {@code null} when
   * no deployed file is discoverable (the adaptor then fails the write cleanly).
   */
  static Path resolveAuditLogPropertiesPath() {
    return firstExistingFile(systemConfigCandidates(SOURCE_AUDIT_LOG_PROPERTIES));
  }

  /**
   * Production write target for the promoted {@code startupProcessManager.properties} keys
   * (#9906): same resolution contract as {@link #resolveAuditLogPropertiesPath()}.
   */
  static Path resolveStartupProcessManagerPropertiesPath() {
    return firstExistingFile(systemConfigCandidates(SOURCE_STARTUP_PROCESS_MANAGER_PROPERTIES));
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
