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

/**
 * Admin Configuration Catalog (Server/JVM catalog browser, typed edits, redacted export, redacted
 * import dry-run diff & apply, backup history/rollback, and persistent change audit history — #9029).
 *
 * Surface-filtered only — not full suite:
 *   npm run test:surface -- --path tests/admin-config-catalog.spec.js
 *   npm run test:surface -- --tag config-catalog
 *
 * QA mode: perc-devctl qa-up → TEST_CMS_URL + ADMIN_* → test:surface.
 *
 * @tag config-catalog
 * @tag admin
 */

const fs = require("fs");
const path = require("path");
const { test, expect } = require("@playwright/test");
const {
  loginAsAdmin,
  loginAsEditor,
  login,
  BASE_URL,
  adminBasicAuthHeaders,
} = require("./helpers/auth");

function adminConfigurationUrl() {
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=admin&tab=configuration&_=${Date.now()}`;
}

/**
 * Wait for the browser network to settle so the configuration tab's own
 * mount-time `GET /services/configcatalog` list response has been fully read
 * before a test closes its page (#9459). If Playwright tears the context down
 * while that streaming JSON list response is still being written, the browser
 * aborts the connection mid-body and CXF logs a spurious `Problem with writing
 * the data, class java.util.ArrayList` ERROR in server.log. Settling the
 * network keeps the surface run server.log-clean without masking real server
 * errors (the CXF line is client-abort noise, not a dropped response).
 *
 * @param {import('@playwright/test').Page} page
 */
async function settleConfigurationCatalogNetwork(page) {
  await page.waitForLoadState("networkidle");
}

/**
 * Navigate to the admin configuration tab using only the SPA shell wait, for
 * live-API tests that do not wait on the rendered catalog table. Settles the
 * tab's mount-time catalog request before returning (#9459).
 *
 * @param {import('@playwright/test').Page} page
 */
async function gotoConfigurationCatalogShell(page) {
  await page.goto(adminConfigurationUrl(), { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("perc-spa-app")).toBeVisible({
    timeout: 30_000,
  });
  await settleConfigurationCatalogNetwork(page);
}

/**
 * @param {import('@playwright/test').Page} page
 */
async function openConfigurationCatalog(page) {
  await page.goto(adminConfigurationUrl(), { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("perc-spa-app")).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByTestId("perc-admin-shell")).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByTestId("perc-configuration-section")).toBeVisible({
    timeout: 20_000,
  });
  await settleConfigurationCatalogNetwork(page);
}

// Peer console-scope pattern (assembly-editor-modes.spec.js / non-page-routing.spec.js,
// #9118): collect every console error + pageerror, then assert zero *serious* errors.
// Benign HTTP-status resource-load messages (login probes such as
// /auth/sso/providers 404 and /auth/login/passkey/options 403) are filtered by
// status text only — genuine JS errors anywhere in the collected window fail.
function watchConsole(page) {
  const consoleErrors = [];
  page.on("pageerror", (err) => consoleErrors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      // Include the source URL so benign external resource probes (e.g. the
      // Gravatar avatar fetch with d=404 for a user without an avatar) can be
      // filtered by location in addition to message text.
      const sourceUrl = msg.location()?.url;
      consoleErrors.push(sourceUrl ? `${msg.text()} [${sourceUrl}]` : msg.text());
    }
  });
  return consoleErrors;
}

function assertQuietConsole(consoleErrors) {
  const serious = consoleErrors.filter(
    (t) =>
      !/favicon|ResizeObserver|net::ERR|gravatar\.com\/avatar|404 \(Not Found\)|status of 400|status of 403|status of 409/i.test(
        t,
      ),
  );
  expect(serious, `JS console errors: ${serious.join(" | ")}`).toEqual([]);
}

/**
 * Audit-page entries from a `GET /services/configcatalog/audit` body (#9753).
 *
 * The live mapped-JSON writer does not always type `entries` as an array:
 * a page with exactly one matching row collapses to a bare object
 * (`"entries":{...}`), an empty page omits `entries` entirely, and only
 * pages with 2+ rows carry a JSON array (verified live on a fresh QA cell:
 * first-ever RESET query → object; action=CLEAR empty page → absent;
 * unfiltered 2-row page → array). Numeric-looking masked values likewise
 * arrive unquoted, which call sites already String()-compare. Normalize
 * here — the same tolerance the shipped WebUI client applies in
 * `asConfigurationCatalogAuditPage` (`WebUI/src/main/ts/api/configcatalog.ts`) —
 * so row-count-dependent wire shapes never masquerade as missing audit rows.
 * Content assertions (action/key/values per row) stay strict at call sites.
 *
 * @param {unknown} auditBody parsed JSON response body
 * @returns {Array<Record<string, unknown>>} normalized entries (newest first)
 */
function auditEntriesOf(auditBody) {
  const page =
    auditBody && typeof auditBody === "object"
      ? auditBody.ConfigurationCatalogAuditPage || auditBody
      : {};
  const entries = page.entries;
  if (Array.isArray(entries)) {
    return entries;
  }
  if (entries && typeof entries === "object") {
    return [entries];
  }
  return [];
}

/**
 * Server-driven catalog facets (#9482) returned for `GET /services/configcatalog/facets`.
 * Reflects the full backend catalog so deterministic intercepts keep the category/source
 * filter options and pill counts that the server would return.
 */
const FACETS_PAYLOAD = {
  categories: [
  "Server",
  "Threading",
  "Logging",
  "Security",
  "Publishing",
  "Assembly",
  "Import",
  "Licensing",
  "Session",
  "Search",
  "Cache",
  "Diagnostics",
  "Datasources",
  "HTTP/TLS",
  "JVM",
  "Shutdown",
  "Outbound",
  "Audit",
  "ObjectStore",
  "Auth",
  "Tomcat",
  "Messaging",
  ],
  sourceFiles: [
  "server.properties",
  "config.xml",
  "log4j2.xml",
  "perc-datasources.properties",
  "perc-datasources.xml",
  "perc-ds.properties",
  "perc-ds.xml",
  "installation.properties",
  "perc-ssl.xml",
  "jvm.ini",
  "perc.ini",
  "shutdown.ini",
  "allowedUrls.properties",
  "blockedUrls.properties",
  "proxy-config.xml",
  "delivery-servers.xml",
  "audit-log.properties",
  "perc-auditlog.conf",
  "rxlogger.properties",
  "objectstore.properties",
  "authtypes.properties",
  "perc-catalina.properties",
  "perc-security.properties",
  "caching-log4j2.xml",
  "comments-log4j2.xml",
  "feeds-log4j2.xml",
  "forms-log4j2.xml",
  "membership-log4j2.xml",
  "metadata-log4j2.xml",
  "polls-log4j2.xml",
  "catalina.properties",
  "context.xml",
  "server.xml",
  "log4j2-tomcat.xml",
  "rxrepository.properties",
  "startupProcessManager.properties",
  "tika-config.xml",
  "featureset.xml",
  "stylesheetCleanupFilter.xml",
  "sys_createTranslations.properties",
  "contentconnector.xml",
  "broker.xml",
  "perc-mq.xml",
  "jetty-rewrite.xml",
  "login.conf",
  "perc-logging.ini",
  "dts-realm.properties",
  "dts-realm.xml",
  "tomcat-users.xml",
  "addThumbnailURL.properties",
  "RequestHandlers.xml",
  "activeassembly.xml",
  "agentmanager.xml",
  "compare.xml",
  "globaltemplates.xml",
  "jobhandler.xml",
  "storedActions.xml",
  "webservices.xml",
  "mimemap.properties",
  "sys_PackageConfiguration.xml",
  "sys_DependencyMap.xml",
  "sys_library_loader.xml",
  "csmaps.xml",
  "rw_processes.xml",
  "sys_processes.xml",
  "perc-context.properties",
  "perc-form-processor.properties",
  "perc-email.properties",
  "perc-membership-services.properties",
  "cacheManage.properties",
  "perc-metadata-services.properties",
  "perc-polls-services.properties",
  "perc-encryption.properties",
  "perc-secured-sections.properties",
  "perc-webdefault.xml",
  "CI_Home.xml",
  "EI_Home.xml",
  "Rhythmyx.xml",
  "web.xml",
  "rewrite.properties",
  "uriworkermap.properties",
  "workers.properties",
  "sys_macros.xml",
  "perc.mod",
  "perc-config.mod",
  "perc-ds.mod",
  "perc-logging.mod",
  "perc-mq.mod",
  "jvm.mod",
  "contrast.mod",
  "clientproxy.properties",
  ".key",
  ".legacy-key",
  "fop.config",
  "default.xml",
  "tree.xml",
  "ContentEditorSystemDef.xml",
  "InstallPackages.xml",
  "InstallPackages.upgrade.xml",
  "sys_DatabaseFunctionDefs.xml",
  "velocity.properties",
  "velocity-precompile.properties",
  "tools.xml",
  ],
  total: 3,
  modifiedCount: 1,
  pendingRestartCount: 0,
  readOnlyCount: 1,
  writableCount: 2,
  canEdit: true,
};

const SECRET_ENTRY = {
  key: "auth.mail.password",
  displayName: "Auth mail password",
  description: "SMTP password for transactional auth mail.",
  category: "Security",
  sourceFile: "server.properties",
  dataType: "string",
  currentValue: "********",
  secret: true,
  secretConfigured: true,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: true,
};

const ORIGINS_ENTRY = {
  key: "allowedOrigins",
  displayName: "Allowed CORS origins",
  category: "Security",
  sourceFile: "server.properties",
  dataType: "list",
  defaultValue: "*",
  currentValue: "*",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
};

const CONSOLE_ENTRY = {
  key: "consoleColumns",
  displayName: "Console columns",
  category: "Server",
  sourceFile: "server.properties",
  dataType: "integer",
  defaultValue: "110",
  currentValue: "110",
  secret: false,
  restartRequired: false,
  visibility: "DEVELOPER",
  modifiedFromDefault: false,
};

const PORT_ENTRY = {
  key: "bindPort",
  displayName: "Bind port",
  category: "Server",
  sourceFile: "server.properties",
  dataType: "integer",
  defaultValue: "9992",
  currentValue: "9992",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
};

// Logging domain samples: CMS log4j2 logger levels are promoted writable typed-enum
// entries (#9836); appender paths in the same file and perc-datasources stay read-only (#9122).
const LOGGER_ENTRY = {
  key: "log4j2.logger.com.percussion.level",
  displayName: "Logger level: com.percussion",
  category: "Logging",
  sourceFile: "log4j2.xml",
  dataType: "string",
  currentValue: "INFO",
  secret: false,
  restartRequired: true,
  visibility: "DEVELOPER",
  modifiedFromDefault: false,
  readOnly: false,
  allowedValues: ["ALL", "DEBUG", "ERROR", "FATAL", "INFO", "OFF", "TRACE", "WARN"],
  allowEmpty: false,
};

const APPENDER_ENTRY = {
  key: "log4j2.appender.FILE.fileName",
  displayName: "Appender fileName: FILE",
  category: "Logging",
  sourceFile: "log4j2.xml",
  dataType: "string",
  currentValue: "${logdir}/server.log",
  secret: false,
  restartRequired: true,
  visibility: "DEVELOPER",
  modifiedFromDefault: false,
  readOnly: true,
};

const DS_PASSWORD_ENTRY = {
  key: "datasources.password",
  displayName: "Datasource password",
  category: "Datasources",
  sourceFile: "perc-datasources.properties",
  dataType: "string",
  currentValue: "********",
  secret: true,
  secretConfigured: true,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

// Read-only CMS Jetty domain samples (#9236): perc-ds datasource, TLS/HTTP, JVM and shutdown.
const PERC_DS_PWD_ENTRY = {
  key: "perc.ds.1.pwd",
  displayName: "Datasource 1 password",
  category: "Datasources",
  sourceFile: "perc-ds.properties",
  dataType: "string",
  currentValue: "********",
  secret: true,
  secretConfigured: true,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const TLS_SECRET_ENTRY = {
  key: "jetty.sslContext.keyStorePassword",
  displayName: "TLS keystore password",
  category: "HTTP/TLS",
  sourceFile: "installation.properties",
  dataType: "string",
  currentValue: "********",
  secret: true,
  secretConfigured: true,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const JVM_ENTRY = {
  key: "jvm.xmx",
  displayName: "JVM maximum heap (-Xmx)",
  category: "JVM",
  sourceFile: "jvm.ini",
  dataType: "string",
  currentValue: "4096m",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const SHUTDOWN_KEY_ENTRY = {
  key: "jetty.shutdown.key",
  displayName: "Jetty shutdown key",
  category: "Shutdown",
  sourceFile: "shutdown.ini",
  dataType: "string",
  currentValue: "********",
  secret: true,
  secretConfigured: true,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

// Outbound security & publishing samples (#9237): SSRF URL globs, proxy, delivery servers.
const BLOCKED_URL_ENTRY = {
  key: "outbound.blockedUrls.pattern.0",
  displayName: "Blocked outbound URL pattern 1",
  category: "Outbound",
  sourceFile: "blockedUrls.properties",
  dataType: "string",
  currentValue: "http://169.254.169.254/*",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const PROXY_PASSWORD_ENTRY = {
  key: "proxy.config.0.password",
  displayName: "Proxy configuration 1 password",
  category: "Outbound",
  sourceFile: "proxy-config.xml",
  dataType: "string",
  currentValue: "********",
  secret: true,
  secretConfigured: true,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const DELIVERY_URL_ENTRY = {
  key: "delivery.server.0.connectionUrl",
  displayName: "Delivery server (production) connection URL",
  category: "Publishing",
  sourceFile: "delivery-servers.xml",
  dataType: "string",
  currentValue: "http://dts.internal.example.com:9980",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

// Read-only system/config operational domain samples (#9270): audit logging, logger, object
// store, auth types, and the remaining config.xml sections.
const AUDIT_LOG_ENTRY = {
  key: "auditLog.generateLog",
  displayName: "Generate audit log",
  category: "Audit",
  sourceFile: "audit-log.properties",
  dataType: "boolean",
  currentValue: "true",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const STARTUP_DISABLED_ENTRY = {
  key: "startupProcessManager.DISABLED",
  displayName: "Disabled startup processes",
  category: "Diagnostics",
  sourceFile: "startupProcessManager.properties",
  dataType: "list",
  currentValue: "PSFixZerosInRelationshipProperties, PSFixOrphanedManagedLinks",
  defaultValue:
    "PSFixZerosInRelationshipProperties, PSFixOrphanedManagedLinks, PSFixStaleDataForContentTypes",
  allowEmpty: true,
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: true,
  readOnly: false,
};

const OBJECTSTORE_SECRET_ENTRY = {
  key: "objectStore.loginPw",
  displayName: "Object store login password",
  category: "ObjectStore",
  sourceFile: "objectstore.properties",
  dataType: "string",
  currentValue: "********",
  secret: true,
  secretConfigured: true,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const RXLOGGER_ENTRY = {
  key: "rxlogger.log4j.rootLogger",
  displayName: "Root logger configuration",
  category: "Logging",
  sourceFile: "rxlogger.properties",
  dataType: "string",
  currentValue: "INFO, console, file",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const AUTHTYPES_ENTRY = {
  key: "authTypes.authtype.0",
  displayName: "Auth type 0 implementation resource",
  category: "Auth",
  sourceFile: "authtypes.properties",
  dataType: "string",
  currentValue: "sys_casSupport/casSupport_0",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const CONFIG_XML_JDBC_ENTRY = {
  key: "jdbcDrivers.h2.className",
  displayName: "JDBC driver h2 className",
  category: "Datasources",
  sourceFile: "config.xml",
  dataType: "string",
  currentValue: "org.h2.Driver",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

// Read-only DTS security, Catalina, logging, and Tomcat 11 domain samples (#9271).
const DTS_KEYSTORE_PASS_ENTRY = {
  key: "dts.catalina.https.keystorePass",
  displayName: "DTS Tomcat keystore password",
  category: "HTTP/TLS",
  sourceFile: "perc-catalina.properties",
  dataType: "string",
  currentValue: "********",
  secret: true,
  secretConfigured: true,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const DTS_TOMCAT_SHUTDOWN_ENTRY = {
  key: "dts.tomcat.server.shutdown",
  displayName: "Tomcat server shutdown",
  category: "Tomcat",
  sourceFile: "server.xml",
  dataType: "string",
  currentValue: "********",
  secret: true,
  secretConfigured: true,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const DTS_SERVICE_LOG_ENTRY = {
  key: "dts.log4j2.caching.logger.root.level",
  displayName: "Root logger level",
  category: "Logging",
  sourceFile: "caching-log4j2.xml",
  dataType: "string",
  currentValue: "error",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const DTS_SECURITY_ENTRY = {
  key: "dts.security.xframeOptionsPolicy",
  displayName: "DTS X-Frame-Options policy",
  category: "Security",
  sourceFile: "perc-security.properties",
  dataType: "string",
  currentValue: "SAMEORIGIN",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const DTS_ENTRIES = [
  DTS_KEYSTORE_PASS_ENTRY,
  DTS_TOMCAT_SHUTDOWN_ENTRY,
  DTS_SERVICE_LOG_ENTRY,
  DTS_SECURITY_ENTRY,
];

// Read-only repository/startup/BrowserUISettings domain samples (#9314).
const RXREPOSITORY_SECRET_ENTRY = {
  key: "rxrepository.PWD",
  displayName: "Repository password",
  category: "Datasources",
  sourceFile: "rxrepository.properties",
  dataType: "string",
  currentValue: "********",
  secret: true,
  secretConfigured: true,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const RXREPOSITORY_SERVER_ENTRY = {
  key: "rxrepository.DB_SERVER",
  displayName: "Repository database server",
  category: "Datasources",
  sourceFile: "rxrepository.properties",
  dataType: "string",
  currentValue: "jdbc:mysql://dbhost.example:3306/CMDB",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const STARTUP_PROCESS_ENTRY = {
  key: "startupProcessManager.PSTouchFiles",
  displayName: "Touch web resources at startup",
  category: "Diagnostics",
  sourceFile: "startupProcessManager.properties",
  dataType: "boolean",
  currentValue: "false",
  defaultValue: "false",
  allowedValues: ["true", "false"],
  allowEmpty: false,
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: false,
};

const BROWSER_UI_ENTRY = {
  key: "browserUiSettings.ContentActions.uiType",
  displayName: "Browser UI setting ContentActions uiType",
  category: "Server",
  sourceFile: "config.xml",
  dataType: "string",
  currentValue: "actionMenu",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

// Read-only remaining operational system/config domain samples (#9357).
const TIKA_ENTRY = {
  key: "tika.parser.0.mimeExclude.0",
  displayName: "Tika parser 0 excluded MIME type",
  category: "Search",
  sourceFile: "tika-config.xml",
  dataType: "string",
  currentValue: "image/jpeg",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const FEATURESET_ENTRY = {
  key: "featureset.ContentExplorer.version.2.introduced",
  displayName: "Feature set entry ContentExplorer version introduced date",
  category: "Server",
  sourceFile: "featureset.xml",
  dataType: "string",
  currentValue: "20031101",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const STYLESHEET_CLEANUP_ENTRY = {
  key: "stylesheetCleanupFilter.allowedNamespace.0.declValue",
  displayName: "Stylesheet cleanup namespace 0 declValue",
  category: "Server",
  sourceFile: "stylesheetCleanupFilter.xml",
  dataType: "string",
  currentValue: "*xhtml*",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const CREATE_TRANSLATIONS_ENTRY = {
  key: "createTranslations.sys_relationshiptype",
  displayName: "Translation relationship type",
  category: "Server",
  sourceFile: "sys_createTranslations.properties",
  dataType: "string",
  currentValue: "Translation",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const CONTENT_CONNECTOR_SECRET_ENTRY = {
  key: "contentConnector.Connection.Password",
  displayName: "Content connector Connection (Password) Password",
  category: "Import",
  sourceFile: "contentconnector.xml",
  dataType: "string",
  currentValue: "********",
  secret: true,
  secretConfigured: true,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

// Read-only CMS Jetty runtime domain samples (#9398): Artemis broker/MQ, rewrite, JAAS, perc-logging.
const BROKER_ENTRY = {
  key: "artemisBroker.persistenceEnabled",
  displayName: "Artemis broker persistence-enabled",
  category: "Messaging",
  sourceFile: "broker.xml",
  dataType: "boolean",
  currentValue: "false",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const PERC_MQ_ENTRY = {
  key: "percMq.ConnectionFactory.arg.1",
  displayName: "Jetty bean ConnectionFactory argument 1",
  category: "Messaging",
  sourceFile: "perc-mq.xml",
  dataType: "string",
  currentValue: "java:/ConnectionFactory",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const JETTY_REWRITE_ENTRY = {
  key: "rewrite.set.handler.Rewrite.call.addRule.arg.0.set.pattern",
  displayName:
    "Jetty configuration set handler Rewrite call addRule argument 0 set pattern",
  category: "HTTP/TLS",
  sourceFile: "jetty-rewrite.xml",
  dataType: "string",
  currentValue: "/cm/packages",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const JAAS_LOGIN_ENTRY = {
  key: "jaasLogin.rx.policy.module.0.class",
  displayName: "JAAS login module 0 for application rx.policy class",
  category: "Auth",
  sourceFile: "login.conf",
  dataType: "string",
  currentValue: "com.percussion.services.security.loginmods.PSRxLoginModule",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const PERC_LOGGING_ENTRY = {
  key: "percLogging.module.perc-logging",
  displayName: "Percussion logging Jetty module: perc-logging",
  category: "Logging",
  sourceFile: "perc-logging.ini",
  dataType: "string",
  currentValue: "perc-logging",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

// Read-only DTS realm / system-config routing domain samples (#9399).
const DTS_REALM_XML_ENTRY = {
  key: "dts.realm.metadataLogin.set.config",
  displayName: "DTS realm bean metadataLogin set config",
  category: "Security",
  sourceFile: "dts-realm.xml",
  dataType: "string",
  currentValue: "dts-realm.properties",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const TOMCAT_USERS_PWD_ENTRY = {
  key: "dts.tomcatUsers.user.0.password",
  displayName: "DTS Tomcat user ps_manager password",
  category: "Security",
  sourceFile: "tomcat-users.xml",
  dataType: "string",
  currentValue: "********",
  secret: true,
  secretConfigured: true,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const REQUEST_HANDLER_ENTRY = {
  key: "requestHandlers.handler.0.handlerName",
  displayName: "Request handler 0 name",
  category: "Server",
  sourceFile: "RequestHandlers.xml",
  dataType: "string",
  currentValue: "agenthandler",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const MIMEMAP_ENTRY = {
  key: "mimemap.aif",
  displayName: "MIME mapping aif",
  category: "Server",
  sourceFile: "mimemap.properties",
  dataType: "string",
  currentValue: "audio/aiff",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const DEPENDENCY_MAP_ENTRY = {
  key: "deployment.dependencyMap.dependencyDef.0.objectType",
  displayName: "Dependency definition Community objectType",
  category: "Publishing",
  sourceFile: "sys_DependencyMap.xml",
  dataType: "string",
  currentValue: "Community",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

// Read-only DTS service-webapp / CMS secure-webapp domain samples (#9480). Synthetic
// masked values only — never real secrets.
const DTS_CONTEXT_ENTRY = {
  key: "dts.forms.contextLocation",
  displayName: "Spring context location",
  category: "Server",
  sourceFile: "perc-context.properties",
  dataType: "string",
  currentValue: "/WEB-INF/beans.xml",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const RECAPTCHA_SECRET_ENTRY = {
  key: "dts.forms.recaptcha.secret",
  displayName: "Forms reCAPTCHA secret",
  category: "Security",
  sourceFile: "perc-form-processor.properties",
  dataType: "string",
  currentValue: "********",
  secret: true,
  secretConfigured: true,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const DTS_EMAIL_PWD_ENTRY = {
  key: "dts.membership.email.password",
  displayName: "SMTP password",
  category: "Security",
  sourceFile: "perc-email.properties",
  dataType: "string",
  currentValue: "********",
  secret: true,
  secretConfigured: true,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const CACHE_PWD_ENTRY = {
  key: "dts.metadata.cacheMgr.password",
  displayName: "Cache manager password",
  category: "Cache",
  sourceFile: "cacheManage.properties",
  dataType: "string",
  currentValue: "********",
  secret: true,
  secretConfigured: true,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const SECURE_EMAIL_PWD_ENTRY = {
  key: "secure.email.password",
  displayName: "SMTP password",
  category: "Security",
  sourceFile: "perc-email.properties",
  dataType: "string",
  currentValue: "********",
  secret: true,
  secretConfigured: true,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const LDAP_PWD_ENTRY = {
  key: "secure.ldap.manager.password",
  displayName: "LDAP manager password",
  category: "Auth",
  sourceFile: "perc-secured-sections.properties",
  dataType: "string",
  currentValue: "********",
  secret: true,
  secretConfigured: true,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

// Read-only webapp defaults/descriptors, Tomcat web.xml, IIS connector props and macro samples
// (#9559). Synthetic masked value only — never a real secret.
const WEB_DEFAULT_SESSION_ENTRY = {
  key: "jetty.webdefault.sessionTimeout",
  displayName: "Jetty webdefault session timeout",
  category: "HTTP/TLS",
  sourceFile: "perc-webdefault.xml",
  dataType: "integer",
  currentValue: "30",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const RHYTHMYX_CONTEXT_ENTRY = {
  key: "jetty.webapp.Rhythmyx.set.contextPath",
  displayName: "Jetty configuration set contextPath",
  category: "HTTP/TLS",
  sourceFile: "Rhythmyx.xml",
  dataType: "string",
  currentValue: "/",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const TOMCAT_WEB_XML_MIME_COUNT_ENTRY = {
  key: "dts.tomcat.webapp.mimeMapping.count",
  displayName: "Tomcat 11 web.xml MIME mapping count",
  category: "Tomcat",
  sourceFile: "web.xml",
  dataType: "integer",
  currentValue: "1019",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const IIS_URIWORKERMAP_ENTRY = {
  key: "iis.tomcat.uriworkermap.0.worker",
  displayName: "IIS URI worker mapping 0 worker",
  category: "Tomcat",
  sourceFile: "uriworkermap.properties",
  dataType: "string",
  currentValue: "worker1",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const IIS_WORKER_SECRET_ENTRY = {
  key: "iis.tomcat.workers.worker.worker1.password",
  displayName: "IIS Tomcat worker setting worker.worker1.password",
  category: "Tomcat",
  sourceFile: "workers.properties",
  dataType: "string",
  currentValue: "********",
  secret: true,
  secretConfigured: true,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const SYS_MACROS_ENTRY = {
  key: "sysMacros.macro.0.name",
  displayName: "Macro 0 name",
  category: "Server",
  sourceFile: "sys_macros.xml",
  dataType: "string",
  currentValue: "$lastPublicRevision",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

// Read-only Jetty module descriptors, clientproxy, and secure key-file samples (#9761).
// Synthetic masked value only — never a real secret or key material.
const JETTY_MOD_STOP_TIMEOUT_ENTRY = {
  key: "jettyModule.perc.ini.jetty.server.stopTimeout",
  displayName: "jetty.server.stopTimeout",
  category: "Server",
  sourceFile: "perc.mod",
  dataType: "integer",
  currentValue: "10000",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const JETTY_MOD_JVM_EXEC_ENTRY = {
  key: "jettyModule.jvm.exec.0",
  displayName: "JVM argument 0",
  category: "JVM",
  sourceFile: "jvm.mod",
  dataType: "string",
  currentValue: "--exec",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const CLIENT_PROXY_SERVER_ENTRY = {
  key: "clientProxy.proxyserver",
  displayName: "Client proxy server host",
  category: "Outbound",
  sourceFile: "clientproxy.properties",
  dataType: "string",
  currentValue: "127.0.0.1",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const SECURE_INSTANCE_KEY_ENTRY = {
  key: "secure.instanceKey",
  displayName: "Instance encryption key",
  category: "Security",
  sourceFile: ".key",
  dataType: "string",
  currentValue: "********",
  secret: true,
  secretConfigured: true,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const JAVA_PLUGIN_ENTRY = {
  key: "psxJavaPluginConfig.Any.downloadlocation",
  displayName: "Java plugin Any downloadlocation",
  category: "Server",
  sourceFile: "config.xml",
  dataType: "string",
  currentValue: "http://java.sun.com/update/1.5.0/jinstall-1_5_0-windows-i386.cab",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

// Read-only remaining deployed config file samples (#9780). Synthetic masked value only.
const FOP_VERSION_ENTRY = {
  key: "fop.version",
  displayName: "FOP configuration version",
  category: "Publishing",
  sourceFile: "fop.config",
  dataType: "string",
  currentValue: "1.0",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const FOP_RENDERER_FILTER_ENTRY = {
  key: "fop.renderer.application-pdf.filterList",
  displayName: "FOP renderer application/pdf filter list",
  category: "Publishing",
  sourceFile: "fop.config",
  dataType: "list",
  currentValue: "flate",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const CATEGORIES_DEFAULT_ENTRY = {
  key: "categories.default.treeUrl",
  displayName: "Category tree configuration URL",
  category: "Server",
  sourceFile: "default.xml",
  dataType: "string",
  currentValue: "../rx_resources/category/category.xml",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const CONTENT_EDITOR_CACHE_ENTRY = {
  key: "contentEditorSystemDef.cacheTimeout",
  displayName: "Content editor system definition cache timeout",
  category: "Server",
  sourceFile: "ContentEditorSystemDef.xml",
  dataType: "integer",
  currentValue: "15",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const CONTENT_EDITOR_BACKEND_PASSWORD_ENTRY = {
  key: "contentEditorSystemDef.systemLocator.backend.0.password",
  displayName: "Content editor backend 0 password",
  category: "Server",
  sourceFile: "ContentEditorSystemDef.xml",
  dataType: "string",
  currentValue: "********",
  secret: true,
  secretConfigured: true,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const INSTALL_PACKAGES_ENTRY = {
  key: "installPackages.entry.perc.workflow.status",
  displayName: "Package installer entry 0 (perc.workflow) status",
  category: "Server",
  sourceFile: "InstallPackages.xml",
  dataType: "string",
  currentValue: "PENDING",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const SYS_DATABASE_FUNCTION_ENTRY = {
  key: "sysDatabaseFunction.LEFT.any.body",
  displayName: "Database function LEFT (*) SQL body",
  category: "Datasources",
  sourceFile: "sys_DatabaseFunctionDefs.xml",
  dataType: "string",
  currentValue: "LEFT({0}, {1})",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const VELOCITY_SETTING_ENTRY = {
  key: "velocity.parser.space_gobbling",
  displayName: "Velocity parser.space_gobbling",
  category: "Server",
  sourceFile: "velocity.properties",
  dataType: "string",
  currentValue: "structured",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

const VELOCITY_TOOLS_ENTRY = {
  key: "velocityTools.application.list.class",
  displayName: "Velocity tool application.list class",
  category: "Server",
  sourceFile: "tools.xml",
  dataType: "string",
  currentValue: "com.percussion.extension.PSVelocityListTool",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  readOnly: true,
};

test.describe("Admin Configuration Catalog @config-catalog @admin", () => {
  test("Admin can search the live catalog and inspect the restart flag", async ({
    page,
  }) => {
    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    await expect(page.getByTestId("config-search-input")).toBeVisible();
    await page.getByTestId("config-search-input").fill("bindPort");
    await page.getByTestId("config-refresh").click();

    await expect(page.getByTestId("config-row-bindPort")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-current-bindPort")).toContainText(
      "9992",
    );

    await page.getByTestId("config-inspect-bindPort").click();
    await expect(page.getByTestId("config-detail")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-detail")).toContainText(
      "Restart required",
    );
    await expect(page.getByTestId("admin-section-error")).toHaveCount(0);
  });

  test("secret values render masked only, even if a payload carried a raw value", async ({
    page,
  }) => {
    // Deterministic intercept: feed a raw secret on the wire — the client
    // must re-mask it (defense in depth) so it can never render.
    const rawSecret = "raw-secret-must-never-render-9029";
    await page.route("**/configcatalog**", async (route) => {
      // Server-driven facets (#9482): serve the facets payload before any list/detail branch.
      if (route.request().url().includes("/configcatalog/facets")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(FACETS_PAYLOAD),
        });
      }
      if (route.request().method() !== "GET") {
        return route.continue();
      }
      const url = route.request().url();
      const payload = url.includes("/configcatalog/auth.mail.password")
        ? { ...SECRET_ENTRY, currentValue: rawSecret }
        : [{ ...PORT_ENTRY }, { ...SECRET_ENTRY, currentValue: rawSecret }];
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(payload),
      });
    });

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    await expect(
      page.getByTestId("config-current-auth.mail.password"),
    ).toContainText("********", { timeout: 20_000 });
    await expect(page.getByTestId("perc-configuration-section")).not.toContainText(
      rawSecret,
    );

    await page.getByTestId("config-inspect-auth.mail.password").click();
    await expect(page.getByTestId("config-detail-current")).toContainText(
      "********",
      { timeout: 20_000 },
    );
    await expect(page.getByTestId("perc-configuration-section")).not.toContainText(
      rawSecret,
    );
    await expect(page.getByTestId("config-detail-secret")).toContainText(
      "Configured (masked)",
    );

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9029-config-catalog.png",
      ),
    });
  });

  test("stale-token save shows the 409 conflict banner and Overwrite retries the draft with a fresh token (#9794)", async ({
    page,
  }) => {
    // Deterministic intercept: first detail read carries token v1.read-token; the first PUT
    // answers 409 (another admin changed the value); the fresh detail read carries
    // v1.fresh-token and the overwrite PUT carrying it succeeds. Records every PUT body so
    // the token round-trip (stale -> fresh, same draft) is asserted on the wire.
    const consoleErrors = watchConsole(page);
    const putBodies = [];
    let detailReads = 0;
    const staleEntry = {
      ...PORT_ENTRY,
      currentValue: "8080",
      concurrencyToken: "v1.read-token",
    };
    const latestEntry = {
      ...PORT_ENTRY,
      currentValue: "8081",
      modifiedFromDefault: true,
      concurrencyToken: "v1.fresh-token",
    };
    await page.route("**/configcatalog**", async (route) => {
      const request = route.request();
      const url = request.url();
      if (url.includes("/configcatalog/facets")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(FACETS_PAYLOAD),
        });
      }
      if (request.method() === "PUT") {
        putBodies.push(request.postDataJSON());
        if (putBodies.length === 1) {
          return route.fulfill({
            status: 409,
            contentType: "application/json",
            body: JSON.stringify({
              message:
                "Configuration value for 'bindPort' changed since it was read (current: 8081). Reload the latest value before saving again.",
            }),
          });
        }
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ ...latestEntry, currentValue: "9090" }),
        });
      }
      if (request.method() !== "GET") {
        return route.continue();
      }
      const isDetail = /\/configcatalog\/bindPort(\?|$)/.test(url);
      if (isDetail) {
        detailReads += 1;
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(detailReads === 1 ? staleEntry : latestEntry),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([staleEntry]),
      });
    });

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);
    await page.getByTestId("config-inspect-bindPort").click();
    await expect(page.getByTestId("config-detail")).toBeVisible({
      timeout: 20_000,
    });
    await page.getByTestId("config-edit-input").fill("9090");
    await page.getByTestId("config-save-button").click();

    await expect(page.getByTestId("config-edit-conflict")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-edit-conflict")).toContainText("8081");
    // Draft preserved across the conflict — nothing was silently discarded or saved.
    await expect(page.getByTestId("config-edit-input")).toHaveValue("9090");
    expect(putBodies).toHaveLength(1);
    expect(putBodies[0].ConfigurationValueUpdate).toMatchObject({
      value: "9090",
      expectedCurrentValue: "v1.read-token",
    });

    await page.getByTestId("config-conflict-overwrite").click();
    await expect(page.getByTestId("config-edit-success")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-edit-conflict")).toHaveCount(0);
    await expect(page.getByTestId("config-detail-current")).toContainText("9090");
    expect(putBodies).toHaveLength(2);
    expect(putBodies[1].ConfigurationValueUpdate).toMatchObject({
      value: "9090",
      expectedCurrentValue: "v1.fresh-token",
    });
    assertQuietConsole(consoleErrors);
  });

  test("stale-token import apply shows the 409 re-preview banner and echoes preview tokens (#9905)", async ({
    page,
  }) => {
    // Deterministic intercept: dry-run preview rows carry concurrencyToken; the apply echoes
    // them as expectedTokens and the server answers 409 (another admin changed the key since
    // the preview). The conflict banner keeps the preview visible and Re-preview fetches a
    // fresh preview with the new value/token; nothing is written.
    const consoleErrors = watchConsole(page);
    const importBodies = [];
    let previewReads = 0;
    const stalePort = {
      ...PORT_ENTRY,
      currentValue: "8080",
      modifiedFromDefault: true,
      concurrencyToken: "v1.read-token",
    };
    await page.route("**/configcatalog**", async (route) => {
      const request = route.request();
      const url = request.url();
      if (url.includes("/configcatalog/facets")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(FACETS_PAYLOAD),
        });
      }
      if (request.method() === "POST" && url.includes("/configcatalog/import")) {
        const body = request.postDataJSON();
        const payload = body.ConfigurationCatalogImportRequest ?? body;
        importBodies.push(payload);
        if (payload.dryRun !== false) {
          previewReads += 1;
          return route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              dryRun: true,
              schemaVersion: "1",
              applied: false,
              changedCount: 1,
              unchangedCount: 0,
              invalidCount: 0,
              skippedCount: 0,
              appliedCount: 0,
              restartRequiredKeys: ["bindPort"],
              backupFileNames: [],
              rows: [
                {
                  key: "bindPort",
                  sourceFile: "server.properties",
                  currentValue: previewReads === 1 ? "9992" : "8081",
                  proposedValue: "8080",
                  status: "CHANGED",
                  restartRequired: true,
                  concurrencyToken:
                    previewReads === 1 ? "v1.read-token" : "v1.fresh-token",
                },
              ],
            }),
          });
        }
        return route.fulfill({
          status: 409,
          contentType: "application/json",
          body: JSON.stringify({
            message:
              "Configuration changed since the preview for: bindPort (current: 8081). Reload the latest values and re-preview before applying.",
          }),
        });
      }
      if (request.method() !== "GET") {
        return route.continue();
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([stalePort]),
      });
    });

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);
    await expect(page.getByTestId("config-row-bindPort")).toBeVisible({
      timeout: 20_000,
    });
    await page.getByTestId("config-import-button").click();
    await page
      .getByTestId("config-import-textarea")
      .fill(
        JSON.stringify({
          schemaVersion: "1",
          entries: [{ key: "bindPort", currentValue: "8080" }],
        }),
      );
    await page.getByTestId("config-import-preview-button").click();
    await expect(page.getByTestId("config-import-diff-table")).toBeVisible({
      timeout: 20_000,
    });
    await page.getByTestId("config-import-apply-button").click();
    await page.getByTestId("config-import-confirm-button").click();

    await expect(page.getByTestId("config-import-conflict")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-import-conflict")).toContainText("8081");
    expect(importBodies).toHaveLength(2);
    expect(importBodies[1]).toMatchObject({
      dryRun: false,
      expectedTokens: { bindPort: "v1.read-token" },
    });
    await expect(page.getByTestId("config-import-diff-table")).toBeVisible();
    await page.screenshot({
      path: path.join(__dirname, "..", "test-results", "live-proof-9905-import-conflict.png"),
    });

    await page.getByTestId("config-import-conflict-repreview").click();
    await expect(page.getByTestId("config-import-conflict")).toHaveCount(0, {
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-import-current-bindPort")).toContainText("8081");
    expect(importBodies).toHaveLength(3);
    expect(importBodies[2]).toMatchObject({ dryRun: true });
    assertQuietConsole(consoleErrors);
  });

  test("stale-token bulk reset and reset action show actionable conflict banners (#9905)", async ({
    page,
  }) => {
    const consoleErrors = watchConsole(page);
    const bulkBodies = [];
    const resetUrls = [];
    let bulkPreviewReads = 0;
    let detailReads = 0;
    const stalePort = {
      ...PORT_ENTRY,
      currentValue: "8080",
      modifiedFromDefault: true,
      concurrencyToken: "v1.action-read",
    };
    const latestPort = {
      ...PORT_ENTRY,
      currentValue: "8181",
      modifiedFromDefault: true,
      concurrencyToken: "v1.action-fresh",
    };
    await page.route("**/configcatalog**", async (route) => {
      const request = route.request();
      const url = request.url();
      if (url.includes("/configcatalog/facets")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(FACETS_PAYLOAD),
        });
      }
      if (request.method() === "POST" && url.includes("/configcatalog/reset-bulk")) {
        const body = request.postDataJSON();
        const payload = body.ConfigurationCatalogBulkResetRequest ?? body;
        bulkBodies.push(payload);
        if (payload.dryRun !== false) {
          bulkPreviewReads += 1;
          return route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              dryRun: true,
              applied: false,
              requestedCount: 1,
              changedCount: 1,
              unchangedCount: 0,
              invalidCount: 0,
              appliedCount: 0,
              restartRequiredKeys: ["bindPort"],
              backupFileNames: [],
              rows: [
                {
                  key: "bindPort",
                  sourceFile: "server.properties",
                  currentValue: bulkPreviewReads === 1 ? "8080" : "8181",
                  defaultValue: "9992",
                  status: "CHANGED",
                  restartRequired: true,
                  concurrencyToken:
                    bulkPreviewReads === 1 ? "v1.read-token" : "v1.fresh-token",
                },
              ],
            }),
          });
        }
        return route.fulfill({
          status: 409,
          contentType: "application/json",
          body: JSON.stringify({
            message:
              "Configuration changed since the preview for: bindPort (current: 8181). Reload the latest values and re-preview before applying.",
          }),
        });
      }
      if (request.method() === "POST" && url.includes("/configcatalog/bindPort/reset")) {
        resetUrls.push(url);
        return route.fulfill({
          status: 409,
          contentType: "application/json",
          body: JSON.stringify({
            message:
              "Configuration value for 'bindPort' changed since it was read (current: 8181). Reload the latest value before resetting.",
          }),
        });
      }
      if (request.method() !== "GET") {
        return route.continue();
      }
      if (/\/configcatalog\/bindPort(\?|$)/.test(url)) {
        detailReads += 1;
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(detailReads === 1 ? stalePort : latestPort),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([stalePort]),
      });
    });

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);
    await expect(page.getByTestId("config-row-bindPort")).toBeVisible({
      timeout: 20_000,
    });

    // Bulk reset apply: preview token echoed, 409 shows the re-preview banner.
    await page.getByTestId("config-select-bindPort").check();
    await page.getByTestId("config-bulk-reset-button").click();
    await expect(page.getByTestId("config-bulk-reset-row-bindPort")).toBeVisible({
      timeout: 20_000,
    });
    await page.getByTestId("config-bulk-reset-apply-button").click();
    await expect(page.getByTestId("config-bulk-reset-confirm")).toBeVisible({
      timeout: 10_000,
    });
    await page.getByTestId("config-bulk-reset-confirm-ok").click();
    await expect(page.getByTestId("config-bulk-reset-conflict")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-bulk-reset-conflict")).toContainText("8181");
    expect(bulkBodies[1]).toMatchObject({
      keys: ["bindPort"],
      dryRun: false,
      expectedTokens: { bindPort: "v1.read-token" },
    });
    await page.getByTestId("config-bulk-reset-conflict-repreview").click();
    await expect(page.getByTestId("config-bulk-reset-conflict")).toHaveCount(0, {
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-bulk-reset-current-bindPort")).toContainText("8181");
    await page.getByTestId("config-bulk-reset-close").click();

    // Reset action: stale token 409 shows the action-conflict banner with Reload only.
    await page.getByTestId("config-inspect-bindPort").click();
    await expect(page.getByTestId("config-detail")).toBeVisible({ timeout: 20_000 });
    await page.getByTestId("config-reset-button").click();
    await expect(page.getByTestId("config-reset-confirm")).toBeVisible({ timeout: 10_000 });
    await page.getByTestId("config-reset-confirm-ok").click();
    await expect(page.getByTestId("config-action-conflict")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-action-conflict")).toContainText("8181");
    expect(resetUrls).toHaveLength(1);
    expect(resetUrls[0]).toContain("expectedCurrentValue=v1.action-read");
    await page.screenshot({
      path: path.join(__dirname, "..", "test-results", "live-proof-9905-action-conflict.png"),
    });
    await page.getByTestId("config-action-conflict-reload").click();
    await expect(page.getByTestId("config-action-conflict")).toHaveCount(0, {
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-detail-current")).toContainText("8181");
    assertQuietConsole(consoleErrors);
  });

  test("403 from the API surfaces the forbidden message, not a table", async ({
    page,
  }) => {
    await page.route("**/configcatalog**", async (route) => {
      // Server-driven facets (#9482): serve the facets payload before any list/detail branch.
      if (route.request().url().includes("/configcatalog/facets")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(FACETS_PAYLOAD),
        });
      }
      if (route.request().method() !== "GET") {
        return route.continue();
      }
      return route.fulfill({
        status: 403,
        contentType: "application/json",
        body: JSON.stringify({
          message: "Admin or Designer role required",
        }),
      });
    });

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    await expect(page.getByTestId("config-catalog-forbidden")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-catalog-table")).toHaveCount(0);
  });

  test("Admin can save a typed live-reload edit, sees validation errors, and rolls back", async ({
    page,
  }) => {
    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    // responseCloseDelay is a live-reload integer key (catalog minimum 10) — safe to edit
    // on the QA cell and to restore via rollback at the end of the test.
    await page.getByTestId("config-search-input").fill("responseCloseDelay");
    await page.getByTestId("config-refresh").click();
    await expect(page.getByTestId("config-row-responseCloseDelay")).toBeVisible({
      timeout: 20_000,
    });
    await page.getByTestId("config-inspect-responseCloseDelay").click();
    await expect(page.getByTestId("config-detail")).toBeVisible({
      timeout: 20_000,
    });

    const editInput = page.getByTestId("config-edit-input");
    // #9397: responseCloseDelay is a bounded integer key -> numeric input + range hint.
    await expect(editInput).toHaveAttribute("type", "number");
    await expect(editInput).toHaveAttribute("min", "10");
    await expect(page.getByTestId("config-constraint-hint")).toContainText(
      "Minimum: 10",
    );

    const initial = await editInput.inputValue();
    const edited = initial === "25" ? "30" : "25";

    await editInput.fill(edited);
    await page.getByTestId("config-save-button").click();
    await expect(page.getByTestId("config-edit-success")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-detail-current")).toContainText(edited);
    // Live-reload key: no pending-restart banner may appear for this edit.
    await expect(page.getByTestId("config-pending-restart-banner")).toHaveCount(0);

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9062-config-edit.png",
      ),
    });

    // Invalid typed value: the server-advertised minimum is enforced client-side inline
    // (no request sent); the stored value is unchanged.
    await editInput.fill("5");
    await page.getByTestId("config-save-button").click();
    await expect(page.getByTestId("config-edit-error")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-edit-error")).toContainText("10");
    await expect(page.getByTestId("config-detail-current")).toContainText(edited);

    // Rollback previews the file-wide affected-keys diff and requires confirmation (#9702):
    // Cancel (and Escape) perform zero rollback writes; confirming restores the pre-save backup.
    let rollbackPosts = 0;
    const countRollbackPost = (request) => {
      if (
        request.method() === "POST" &&
        request.url().includes("/configcatalog/responseCloseDelay/rollback")
      ) {
        rollbackPosts += 1;
      }
    };
    page.on("request", countRollbackPost);
    await page.getByTestId("config-rollback-button").click();
    await expect(page.getByTestId("config-rollback-confirm")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-rollback-diff-table")).toContainText(
      "responseCloseDelay",
    );
    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9702-config-rollback-confirm.png",
      ),
    });
    await page.getByTestId("config-rollback-confirm-cancel").click();
    await expect(page.getByTestId("config-rollback-confirm")).toHaveCount(0);
    expect(rollbackPosts).toBe(0);
    await expect(page.getByTestId("config-detail-current")).toContainText(edited);
    await page.getByTestId("config-rollback-button").click();
    await expect(page.getByTestId("config-rollback-confirm")).toBeVisible({
      timeout: 20_000,
    });
    await page.getByTestId("config-rollback-confirm-ok").click();
    page.off("request", countRollbackPost);
    await expect(page.getByTestId("config-edit-success")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-edit-input")).toHaveValue(initial, {
      timeout: 20_000,
    });
    // The catalog row reloads with the restored value too (#9702): no manual
    // Refresh click must be needed for the table to stop showing the
    // pre-rollback value a stale Save could resurrect.
    await expect(page.getByTestId("config-current-responseCloseDelay")).toContainText(initial, {
      timeout: 20_000,
    });
  });

  test("last-modified metadata shows without pending restart and explicit clear-secret removes only via confirmation (#9797)", async ({
    page,
  }) => {
    const consoleErrors = watchConsole(page);
    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    // Record the cell's initial mail-password state so the test restores it (the raw value
    // is never readable — only its configured state). auth.mail.password is a nullable
    // (allowEmpty) secret, so it is the canonical clear-secret target. Restoration rolls the
    // source file back to the backup taken by the probe save below (in `finally`), which
    // restores the ORIGINAL secret byte-for-byte without ever exposing it (Codex P2).
    const initial = await page.evaluate(async (baseUrl) => {
      const response = await fetch(
        `${baseUrl}/Rhythmyx/services/configcatalog/auth.mail.password`,
        { headers: { Accept: "application/json" } },
      );
      const body = JSON.parse(await response.text());
      const entry = body.ConfigurationCatalogEntry || body;
      return { status: response.status, secretConfigured: entry.secretConfigured === true };
    }, BASE_URL);
    expect(initial.status).toBe(200);

    await page.getByTestId("config-search-input").fill("auth.mail.password");
    await page.getByTestId("config-refresh").click();
    await expect(page.getByTestId("config-row-auth.mail.password")).toBeVisible({
      timeout: 20_000,
    });
    await page.getByTestId("config-inspect-auth.mail.password").click();
    await expect(page.getByTestId("config-detail")).toBeVisible({ timeout: 20_000 });

    let restoreBackupId = null;
    try {
    // Rotate in a known probe secret through the UI (secret editor is a password input).
    const editInput = page.getByTestId("config-edit-input");
    await editInput.fill("qa-probe-9797-secret");
    await page.getByTestId("config-save-button").click();
    await expect(page.getByTestId("config-edit-success")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("config-detail-secret")).toContainText("Configured");

    // The probe save backed up the pre-edit file first: that newest backup IS the restore
    // point for the original secret (whatever it was). Captured now, rolled back in finally.
    restoreBackupId = await page.evaluate(async (baseUrl) => {
      const response = await fetch(
        `${baseUrl}/Rhythmyx/services/configcatalog/auth.mail.password/history`,
        { headers: { Accept: "application/json" } },
      );
      const body = JSON.parse(await response.text());
      const entries = Array.isArray(body)
        ? body
        : body.ConfigurationCatalogHistoryEntry || body.entries || [];
      return entries[0]?.backupId || null;
    }, BASE_URL);
    expect(restoreBackupId).toBeTruthy();

    // Last-modified metadata is stamped from the audit history by our own save.
    await expect(page.getByTestId("config-detail-last-modified")).toContainText("by");
    await expect(page.getByTestId("config-detail-secret-age")).toBeVisible();

    // Blank save still KEEPS the stored secret (never clears it).
    await editInput.fill("");
    await page.getByTestId("config-save-button").click();
    await expect(page.getByTestId("config-edit-success")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("config-detail-secret")).toContainText("Configured");

    // Cancel path: confirmation dismisses with zero writes.
    await page.getByTestId("config-clear-secret-button").click();
    await expect(page.getByTestId("config-clear-secret-confirm")).toBeVisible({
      timeout: 20_000,
    });
    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9797-clear-secret-confirm.png",
      ),
    });
    await page.getByTestId("config-clear-secret-confirm-cancel").click();
    await expect(page.getByTestId("config-clear-secret-confirm")).toHaveCount(0);
    await expect(page.getByTestId("config-detail-secret")).toContainText("Configured");

    // Confirm path: the explicit clear removes the secret.
    await page.getByTestId("config-clear-secret-button").click();
    await expect(page.getByTestId("config-clear-secret-confirm")).toBeVisible({
      timeout: 20_000,
    });
    await page.getByTestId("config-clear-secret-confirm-ok").click();
    await expect(page.getByTestId("config-edit-success")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("config-edit-success")).toContainText("Secret cleared");
    await expect(page.getByTestId("config-detail-secret")).toContainText("Not configured");
    await expect(page.getByTestId("config-clear-secret-button")).toHaveCount(0);
    await page.screenshot({
      path: path.join(__dirname, "..", "test-results", "live-proof-9797-secret-cleared.png"),
    });

    // API proof: not configured, with last-modified metadata naming the clearing actor.
    const afterClear = await page.evaluate(async (baseUrl) => {
      const response = await fetch(
        `${baseUrl}/Rhythmyx/services/configcatalog/auth.mail.password`,
        { headers: { Accept: "application/json" } },
      );
      const body = JSON.parse(await response.text());
      const entry = body.ConfigurationCatalogEntry || body;
      return {
        status: response.status,
        secretConfigured: entry.secretConfigured === true,
        lastModifiedAt: entry.lastModifiedAt || "",
        lastModifiedBy: entry.lastModifiedBy || "",
      };
    }, BASE_URL);
    expect(afterClear.status).toBe(200);
    expect(afterClear.secretConfigured).toBe(false);
    expect(afterClear.lastModifiedAt).not.toBe("");
    expect(afterClear.lastModifiedBy).not.toBe("");

    } finally {
      // Restore the ORIGINAL source file (and thus the original secret, unread) from the
      // pre-probe backup — even when an assertion above failed part-way through.
      if (restoreBackupId) {
        const restored = await page.evaluate(
          async ({ baseUrl, backupId }) => {
            const meta = (name) =>
              document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
            const token =
              (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) || meta("_csrf") || "";
            const headers = { Accept: "application/json" };
            if (token) {
              headers[meta("_csrf_header") || "OWASP-CSRFTOKEN"] = token;
            }
            const response = await fetch(
              `${baseUrl}/Rhythmyx/services/configcatalog/auth.mail.password/rollback?backupId=${encodeURIComponent(backupId)}`,
              { method: "POST", headers },
            );
            return response.status;
          },
          { baseUrl: BASE_URL, backupId: restoreBackupId },
        );
        expect(restored).toBe(200);
      }
    }

    assertQuietConsole(consoleErrors);
  });

  test("Admin sees schema-driven enum selects and bounded number editors with constraint metadata (#9397)", async ({
    page,
  }) => {
    const consoleErrors = watchConsole(page);
    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    // Enum key: server allowedValues drive a <select> (closed vocabulary, no empty option).
    await page.getByTestId("config-search-input").fill("logTo");
    await page.getByTestId("config-refresh").click();
    await expect(page.getByTestId("config-row-logTo")).toBeVisible({
      timeout: 20_000,
    });
    await page.getByTestId("config-inspect-logTo").click();
    await expect(page.getByTestId("config-detail")).toBeVisible({
      timeout: 20_000,
    });
    const logToEditor = page.getByTestId("config-edit-input");
    await expect(logToEditor).toHaveJSProperty("tagName", "SELECT");
    const logToOptions = await logToEditor
      .locator("option")
      .evaluateAll((opts) => opts.map((o) => o.value));
    expect(logToOptions).toEqual(["DBMS", "FILE"]);

    // Enum key that allows empty: <select> carries the localized unset option.
    await page.getByTestId("config-detail-close").click();
    await page.getByTestId("config-search-input").fill("proxyProtocol");
    await page.getByTestId("config-refresh").click();
    await expect(page.getByTestId("config-row-proxyProtocol")).toBeVisible({
      timeout: 20_000,
    });
    await page.getByTestId("config-inspect-proxyProtocol").click();
    await expect(page.getByTestId("config-detail")).toBeVisible({
      timeout: 20_000,
    });
    const proxyEditor = page.getByTestId("config-edit-input");
    await expect(proxyEditor).toHaveJSProperty("tagName", "SELECT");
    const proxyOptions = await proxyEditor.locator("option").evaluateAll((opts) =>
      opts.map((o) => ({ value: o.value, label: o.textContent })),
    );
    expect(proxyOptions.map((o) => o.value)).toEqual(["", "http", "https"]);
    expect(proxyOptions[0].label).toBe("Not set");

    // Bounded numeric key: type=number with min/max and inline range hint.
    await page.getByTestId("config-detail-close").click();
    await page.getByTestId("config-search-input").fill("bindPort");
    await page.getByTestId("config-refresh").click();
    await expect(page.getByTestId("config-row-bindPort")).toBeVisible({
      timeout: 20_000,
    });
    await page.getByTestId("config-inspect-bindPort").click();
    await expect(page.getByTestId("config-detail")).toBeVisible({
      timeout: 20_000,
    });
    const bindPortEditor = page.getByTestId("config-edit-input");
    await expect(bindPortEditor).toHaveAttribute("type", "number");
    await expect(bindPortEditor).toHaveAttribute("min", "1");
    await expect(bindPortEditor).toHaveAttribute("max", "65535");
    await expect(page.getByTestId("config-constraint-hint")).toContainText(
      "Allowed range: 1 to 65535",
    );
    const originalPort = await bindPortEditor.inputValue();

    // Client-side validation blocks out-of-range edits before any request; stored value stays.
    await bindPortEditor.fill("70000");
    await page.getByTestId("config-save-button").click();
    await expect(page.getByTestId("config-edit-error")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-edit-error")).toContainText(
      "at most 65535",
    );
    await expect(page.getByTestId("config-detail-current")).toContainText(
      originalPort,
    );

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9397-schema-editors.png",
      ),
    });

    // Live API metadata matches the authoritative server validation rules; the server still
    // rejects rules not expressible as min/max (excluded 0 on maxPageSize) with 400.
    const live = await page.evaluate(async (baseUrl) => {
      const meta = (name) =>
        document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
      const token =
        (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) ||
        meta("_csrf") ||
        "";
      const headers = { Accept: "application/json" };
      if (token) {
        headers[meta("_csrf_header") || "OWASP-CSRFTOKEN"] = token;
      }
      const read = async (key) => {
        const res = await fetch(
          `${baseUrl}/Rhythmyx/services/configcatalog/${encodeURIComponent(key)}`,
          { headers },
        );
        const body = await res.json();
        return body.ConfigurationCatalogEntry || body;
      };
      const bindPort = await read("bindPort");
      const logTo = await read("logTo");
      const proxyProtocol = await read("proxyProtocol");
      const maxPageSize = await read("psxServerCacheSettings.maxPageSize");
      const putRes = await fetch(
        `${baseUrl}/Rhythmyx/services/configcatalog/${encodeURIComponent(
          "psxServerCacheSettings.maxPageSize",
        )}`,
        {
          method: "PUT",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify({ ConfigurationValueUpdate: { value: "0" } }),
        },
      );
      return {
        bindPort: {
          minValue: bindPort.minValue,
          maxValue: bindPort.maxValue,
          allowEmpty: bindPort.allowEmpty,
          hasAllowedValues: "allowedValues" in bindPort,
        },
        logTo: {
          allowedValues: logTo.allowedValues,
          allowEmpty: logTo.allowEmpty,
        },
        proxyProtocol: {
          allowedValues: proxyProtocol.allowedValues,
          allowEmpty: proxyProtocol.allowEmpty,
        },
        maxPageSizeMin: maxPageSize.minValue,
        maxPageSizeMax: maxPageSize.maxValue,
        zeroRejectedStatus: putRes.status,
        zeroRejectedBody: await putRes.text(),
      };
    }, BASE_URL);

    expect(live.bindPort).toEqual({
      minValue: 1,
      maxValue: 65535,
      allowEmpty: false,
      hasAllowedValues: false,
    });
    expect(live.logTo).toEqual({
      allowedValues: ["DBMS", "FILE"],
      allowEmpty: false,
    });
    expect(live.proxyProtocol).toEqual({
      allowedValues: ["http", "https"],
      allowEmpty: true,
    });
    expect(live.maxPageSizeMin).toBe(-1);
    expect(live.maxPageSizeMax).toBeUndefined();
    expect(live.zeroRejectedStatus).toBe(400);
    expect(live.zeroRejectedBody).toContain("maxPageSize");
    assertQuietConsole(consoleErrors);
  });

  test("Admin sees the new live allowedOrigins key with an Admin visibility badge (#9067)", async ({
    page,
  }) => {
    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    await page.getByTestId("config-search-input").fill("allowedOrigins");
    await page.getByTestId("config-refresh").click();

    await expect(page.getByTestId("config-row-allowedOrigins")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-visibility-allowedOrigins")).toContainText("Admin");
    await expect(page.getByTestId("config-current-allowedOrigins")).toContainText("*");

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9067-config-visibility.png",
      ),
    });
  });

  test("visibility badges render and the visibility filter narrows rows (#9067)", async ({
    page,
  }) => {
    // Deterministic intercept: one ADMIN and one DEVELOPER entry on the wire.
    await page.route("**/configcatalog**", async (route) => {
      // Server-driven facets (#9482): serve the facets payload before any list/detail branch.
      if (route.request().url().includes("/configcatalog/facets")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(FACETS_PAYLOAD),
        });
      }
      if (route.request().method() !== "GET") {
        return route.continue();
      }
      const url = route.request().url();
      const payload = url.includes("/configcatalog/consoleColumns")
        ? { ...CONSOLE_ENTRY }
        : [{ ...ORIGINS_ENTRY }, { ...CONSOLE_ENTRY }];
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(payload),
      });
    });

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    await expect(page.getByTestId("config-row-allowedOrigins")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-visibility-allowedOrigins")).toContainText("Admin");
    await expect(page.getByTestId("config-visibility-consoleColumns")).toContainText(
      "Developer",
    );

    await page.getByTestId("config-visibility-filter").selectOption("DEVELOPER");
    await expect(page.getByTestId("config-row-allowedOrigins")).toHaveCount(0);
    await expect(page.getByTestId("config-row-consoleColumns")).toBeVisible();

    await page.getByTestId("config-visibility-filter").selectOption("ADMIN");
    await expect(page.getByTestId("config-row-consoleColumns")).toHaveCount(0);
    await expect(page.getByTestId("config-row-allowedOrigins")).toBeVisible();
  });

  test("Show access pills and pending-restart toggle narrow rows; clear filters resets (#9358)", async ({
    page,
  }) => {
    const consoleErrors = watchConsole(page);
    // Deterministic intercept: one writable, one read-only, one writable
    // pending-restart entry on the wire (client-side browse filters #9358).
    const writableProbe = { ...PORT_ENTRY, key: "writableProbe9358" };
    const readonlyProbe = { ...LOGGER_ENTRY, key: "readonlyProbe9358", readOnly: true };
    const pendingProbe = {
      ...CONSOLE_ENTRY,
      key: "pendingProbe9358",
      restartRequired: true,
      pendingRestart: true,
    };
    await page.route("**/configcatalog**", async (route) => {
      // Server-driven facets (#9482): serve the facets payload before any list/detail branch.
      if (route.request().url().includes("/configcatalog/facets")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(FACETS_PAYLOAD),
        });
      }
      if (route.request().method() !== "GET") {
        return route.continue();
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([writableProbe, readonlyProbe, pendingProbe]),
      });
    });

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    await expect(page.getByTestId("config-row-writableProbe9358")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-row-readonlyProbe9358")).toBeVisible();
    await expect(page.getByTestId("config-row-pendingProbe9358")).toBeVisible();
    await expect(page.getByTestId("config-access-all")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByTestId("config-access-filter")).toContainText("Show");

    await page.getByTestId("config-access-readonly").click();
    await expect(page.getByTestId("config-row-readonlyProbe9358")).toBeVisible();
    await expect(page.getByTestId("config-row-writableProbe9358")).toHaveCount(0);
    await expect(page.getByTestId("config-row-pendingProbe9358")).toHaveCount(0);
    await expect(page.getByTestId("config-access-readonly")).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await page.getByTestId("config-access-writable").click();
    await expect(page.getByTestId("config-row-writableProbe9358")).toBeVisible();
    await expect(page.getByTestId("config-row-pendingProbe9358")).toBeVisible();
    await expect(page.getByTestId("config-row-readonlyProbe9358")).toHaveCount(0);

    await page.getByTestId("config-pending-restart-only").check();
    await expect(page.getByTestId("config-row-pendingProbe9358")).toBeVisible();
    await expect(page.getByTestId("config-row-writableProbe9358")).toHaveCount(0);

    await page.getByTestId("config-pending-restart-only").uncheck();
    await expect(page.getByTestId("config-row-writableProbe9358")).toBeVisible();

    // Empty state offers Clear filters, which resets pills + toggle + draft filters.
    await page.getByTestId("config-access-readonly").click();
    await page.getByTestId("config-pending-restart-only").check();
    await expect(page.getByTestId("config-catalog-empty")).toBeVisible();
    await page.getByTestId("config-empty-clear-filters").click();
    await expect(page.getByTestId("config-row-writableProbe9358")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-row-readonlyProbe9358")).toBeVisible();
    await expect(page.getByTestId("config-row-pendingProbe9358")).toBeVisible();
    await expect(page.getByTestId("config-pending-restart-only")).not.toBeChecked();
    await expect(page.getByTestId("config-access-all")).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9358-config-filter-parity.png",
      ),
    });
    assertQuietConsole(consoleErrors);
  });

  test("Admin can download the redacted export honoring filters and headers (#9068)", async ({
    page,
  }) => {
    // Full collection from before login (#9118): no time-based clear. The login
    // page probes /auth/sso/providers (404 on hybrid cells) and
    // /auth/login/passkey/options (403 when no passkey is configured); those
    // benign status messages are filtered by assertQuietConsole at the end,
    // while genuine JS errors between login and surface mount now fail instead
    // of being discarded by the old time-based clear.
    const consoleErrors = watchConsole(page);

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    // Raw API contract with the browser session cookies: download + no-store headers,
    // envelope shape, Security filter, and secret masking (CXF may root-wrap the body).
    const apiResponse = await page.request.get(
      `${BASE_URL}/Rhythmyx/services/configcatalog/export?category=Security`,
    );
    expect(apiResponse.ok()).toBeTruthy();
    const apiHeaders = apiResponse.headers();
    expect(apiHeaders["content-disposition"]).toContain("attachment");
    expect(apiHeaders["content-disposition"]).toContain(
      "configuration-catalog-export.json",
    );
    expect(apiHeaders["cache-control"]).toContain("no-store");
    const apiBody = await apiResponse.json();
    const apiExport = apiBody.ConfigurationCatalogExport ?? apiBody;
    // CXF may emit the numeric-string version as a JSON number; the WebUI client coerces
    // it back to a string (asserted on the downloaded file below).
    expect(String(apiExport.schemaVersion)).toBe("1");
    expect(typeof apiExport.exportedAt).toBe("string");
    expect(Array.isArray(apiExport.entries)).toBe(true);
    expect(apiExport.entries.length).toBeGreaterThan(0);
    for (const entry of apiExport.entries) {
      expect(entry.category).toBe("Security");
      if (entry.secret) {
        expect(["********", null, undefined]).toContain(entry.currentValue);
      }
    }

    // UI path: the button downloads the same redacted envelope for the selected filter.
    await page.getByTestId("config-category-filter").selectOption("Security");
    const downloadPromise = page.waitForEvent("download", { timeout: 30_000 });
    await page.getByTestId("config-export-button").click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("configuration-catalog-export.json");
    const downloadPath = await download.path();
    expect(downloadPath).toBeTruthy();
    const parsed = JSON.parse(fs.readFileSync(downloadPath, "utf8"));
    expect(parsed.schemaVersion).toBe("1");
    expect(Number.isNaN(Date.parse(parsed.exportedAt))).toBe(false);
    expect(Array.isArray(parsed.entries)).toBe(true);
    expect(parsed.entries.length).toBeGreaterThan(0);
    for (const entry of parsed.entries) {
      expect(entry.category).toBe("Security");
      if (entry.secret) {
        expect(["********", null, undefined]).toContain(entry.currentValue);
      }
    }
    await expect(page.getByTestId("config-export-success")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-export-error")).toHaveCount(0);
    await expect(page.getByTestId("config-export-button")).toBeEnabled();
    await expect(page.getByTestId("admin-section-error")).toHaveCount(0);

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9068-config-export.png",
      ),
    });
    assertQuietConsole(consoleErrors);
  });

  test("Admin can download CSV and .properties exports honoring browse filters (#9558)", async ({
    page,
  }) => {
    const consoleErrors = watchConsole(page);

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    // API contract (no UI): format=csv/properties return no-store downloads with safe fixed
    // filenames; unknown formats are 400. Browse filters narrow identically to the list API.
    const csvResponse = await page.request.get(
      `${BASE_URL}/Rhythmyx/services/configcatalog/export?category=Security&readOnly=false&pendingRestart=false&visibility=ADMIN&format=csv`,
    );
    expect(csvResponse.ok()).toBeTruthy();
    const csvHeaders = csvResponse.headers();
    expect(csvHeaders["content-disposition"]).toContain(
      "configuration-catalog-export.csv",
    );
    expect(csvHeaders["cache-control"]).toContain("no-store");
    const csvBody = await csvResponse.text();
    expect(csvBody.startsWith("key,displayName,description,category,sourceFile")).toBe(true);
    const propsResponse = await page.request.get(
      `${BASE_URL}/Rhythmyx/services/configcatalog/export?category=Security&format=properties`,
    );
    expect(propsResponse.ok()).toBeTruthy();
    expect(propsResponse.headers()["content-disposition"]).toContain(
      "configuration-catalog-export.properties",
    );
    expect(propsResponse.headers()["cache-control"]).toContain("no-store");
    const propsBody = await propsResponse.text();
    expect(propsBody).toContain("# Redacted configuration catalog export");
    expect(propsBody).not.toContain("\n\n"); // values are escaped onto single lines
    const badFormat = await page.request.get(
      `${BASE_URL}/Rhythmyx/services/configcatalog/export?format=xml`,
    );
    expect(badFormat.status()).toBe(400);

    // Writable-only browse filter + CSV format: the download filename and body follow the
    // format selector, and read-only discovery rows are absent from the CSV body.
    await page.getByTestId("config-access-writable").click();
    await page.getByTestId("config-export-format").selectOption("csv");
    const csvDownloadPromise = page.waitForEvent("download", { timeout: 30_000 });
    await page.getByTestId("config-export-button").click();
    const csvDownload = await csvDownloadPromise;
    expect(csvDownload.suggestedFilename()).toBe("configuration-catalog-export.csv");
    const csvPath = await csvDownload.path();
    expect(csvPath).toBeTruthy();
    const csvText = fs.readFileSync(csvPath, "utf8");
    expect(csvText.startsWith("key,displayName,description,category,sourceFile")).toBe(true);
    // At least one Security writable row is present; no row is secret-raw (masked or empty).
    expect(csvText).toContain("server.properties");
    await expect(page.getByTestId("config-export-success")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-export-error")).toHaveCount(0);

    // .properties via the selector: comment header plus key=value lines, secrets masked.
    await page.getByTestId("config-export-format").selectOption("properties");
    const propsDownloadPromise = page.waitForEvent("download", { timeout: 30_000 });
    await page.getByTestId("config-export-button").click();
    const propsDownload = await propsDownloadPromise;
    expect(propsDownload.suggestedFilename()).toBe(
      "configuration-catalog-export.properties",
    );
    const propsPath = await propsDownload.path();
    expect(propsPath).toBeTruthy();
    const propsText = fs.readFileSync(propsPath, "utf8");
    expect(propsText).toContain("# Redacted configuration catalog export");
    expect(propsText).toContain("=");
    await expect(page.getByTestId("config-export-success")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-export-button")).toBeEnabled();
    await expect(page.getByTestId("admin-section-error")).toHaveCount(0);

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9558-config-export-formats.png",
      ),
    });
    assertQuietConsole(consoleErrors);
  });

  test("export failure surfaces inline with no download and keeps the catalog (#9068)", async ({
    page,
  }) => {
    await page.route("**/configcatalog/export**", async (route) => {
      return route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ message: "Export exploded on the server" }),
      });
    });

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);
    await expect(page.getByTestId("config-row-bindPort")).toBeVisible({
      timeout: 20_000,
    });

    await page.getByTestId("config-export-button").click();
    await expect(page.getByTestId("config-export-error")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-export-error")).toContainText(
      "Export exploded on the server",
    );
    await expect(page.getByTestId("config-export-success")).toHaveCount(0);
    await expect(page.getByTestId("config-export-button")).toBeEnabled();
    await expect(page.getByTestId("config-catalog-table")).toBeVisible();
  });

  test("Admin can preview a redacted import diff, apply valid changes, skip masked secrets, and restore (#9120)", async ({
    page,
  }) => {
    // Full collection from before login (#9138), same scope as the download
    // test: no time-based clear. Benign login-probe status messages are
    // filtered by assertQuietConsole at the end, while genuine JS errors
    // anywhere between login and the restore step fail.
    const consoleErrors = watchConsole(page);

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    // Read the live responseCloseDelay value via the API so the import proposes a real
    // live-reload change (never a restart-required key, so the cell stays clean).
    const currentResponse = await page.request.get(
      `${BASE_URL}/Rhythmyx/services/configcatalog/responseCloseDelay`,
    );
    expect(currentResponse.ok()).toBeTruthy();
    const currentBody = await currentResponse.json();
    const currentEntry = currentBody.ConfigurationCatalogEntry ?? currentBody;
    const currentDelay = String(
      currentEntry.currentValue ?? currentEntry.defaultValue ?? "10",
    );
    const proposedDelay = currentDelay === "25" ? "30" : "25";

    // 1. Dry-run preview: valid change + invalid value + masked secret sentinel. The server
    //    returns typed rows and never modifies the live value. #9703: apply is offered for the
    //    selected valid row alone (Apply selected (1)) despite the unselected INVALID row.
    const previewPayload = {
      schemaVersion: "1",
      exportedAt: new Date().toISOString(),
      entries: [
        { key: "responseCloseDelay", currentValue: proposedDelay },
        { key: "bindPort", currentValue: "70000" },
        { key: "auth.mail.password", secret: true, currentValue: "********" },
      ],
    };
    await page.getByTestId("config-import-button").click();
    await expect(page.getByTestId("config-import-panel")).toBeVisible();
    await page
      .getByTestId("config-import-textarea")
      .fill(JSON.stringify(previewPayload, null, 2));
    await page.getByTestId("config-import-preview-button").click();

    await expect(page.getByTestId("config-import-diff-table")).toBeVisible({
      timeout: 20_000,
    });
    await expect(
      page.getByTestId("config-import-status-responseCloseDelay"),
    ).toContainText("CHANGED");
    await expect(page.getByTestId("config-import-status-bindPort")).toContainText(
      "INVALID",
    );
    await expect(page.getByTestId("config-import-validation-bindPort")).toContainText(
      "bindPort",
    );
    await expect(
      page.getByTestId("config-import-status-auth.mail.password"),
    ).toContainText("SKIPPED_SECRET");
    await expect(
      page.getByTestId("config-import-current-auth.mail.password"),
    ).toContainText(/\*{8}|Not set/);
    await expect(
      page.getByTestId("config-import-proposed-auth.mail.password"),
    ).toContainText("********");
    // #9703 selective apply: only the CHANGED row is selected by default, so Apply selected (1)
    // is visible even though the unselected bindPort row is INVALID; unchecking the changed
    // row removes the apply action entirely.
    await expect(page.getByTestId("config-import-apply-button")).toContainText(/Apply selected/);
    await expect(page.getByTestId("config-import-apply-button")).toContainText("(1)");
    await expect(page.getByTestId("config-import-select-responseCloseDelay")).toBeChecked();
    await expect(page.getByTestId("config-import-select-auth.mail.password")).toBeDisabled();
    await page.getByTestId("config-import-select-responseCloseDelay").click();
    await expect(page.getByTestId("config-import-apply-button")).toHaveCount(0);
    await page.getByTestId("config-import-select-responseCloseDelay").click();
    await expect(page.getByTestId("config-import-apply-button")).toBeVisible();

    const afterPreview = await page.request.get(
      `${BASE_URL}/Rhythmyx/services/configcatalog/responseCloseDelay`,
    );
    const afterPreviewBody = await afterPreview.json();
    const afterPreviewEntry =
      afterPreviewBody.ConfigurationCatalogEntry ?? afterPreviewBody;
    expect(
      String(afterPreviewEntry.currentValue ?? afterPreviewEntry.defaultValue ?? "10"),
    ).toBe(currentDelay);

    await page.screenshot({
      path: path.join(__dirname, "..", "test-results", "live-proof-9120-config-import-preview.png"),
    });

    // 2. Clean preview: only the valid live-reload change + the masked secret sentinel.
    const cleanPayload = {
      schemaVersion: "1",
      exportedAt: previewPayload.exportedAt,
      entries: [
        { key: "responseCloseDelay", currentValue: proposedDelay },
        { key: "auth.mail.password", secret: true, currentValue: "********" },
      ],
    };
    await page
      .getByTestId("config-import-textarea")
      .fill(JSON.stringify(cleanPayload, null, 2));
    await page.getByTestId("config-import-preview-button").click();
    await expect(
      page.getByTestId("config-import-status-responseCloseDelay"),
    ).toContainText("CHANGED", { timeout: 20_000 });
    await expect(
      page.getByTestId("config-import-status-auth.mail.password"),
    ).toContainText("SKIPPED_SECRET");
    await expect(page.getByTestId("config-import-apply-button")).toBeVisible({
      timeout: 20_000,
    });

    // Baseline the secret entry before the apply so we can prove the masked sentinel was not
    // persisted as a real secret (a configured flag flip or raw value would be a defect).
    const secretBaselineResponse = await page.request.get(
      `${BASE_URL}/Rhythmyx/services/configcatalog/auth.mail.password`,
    );
    expect(secretBaselineResponse.ok()).toBeTruthy();
    const secretBaselineBody = await secretBaselineResponse.json();
    const secretBaseline =
      secretBaselineBody.ConfigurationCatalogEntry ?? secretBaselineBody;

    // 3. Apply with the explicit second confirmation; backups are reported, the catalog reloads
    //    with the new live value, and the secret state is unchanged (mask never persisted).
    await page.getByTestId("config-import-apply-button").click();
    await expect(page.getByTestId("config-import-confirm-hint")).toBeVisible();
    await page.getByTestId("config-import-confirm-button").click();
    await expect(page.getByTestId("config-import-success")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-import-backups")).toContainText(".bak.");
    await page.getByTestId("config-import-close").click();

    await page.getByTestId("config-search-input").fill("responseCloseDelay");
    await page.getByTestId("config-refresh").click();
    await expect(page.getByTestId("config-row-responseCloseDelay")).toBeVisible({
      timeout: 20_000,
    });
    await expect(
      page.getByTestId("config-current-responseCloseDelay"),
    ).toContainText(proposedDelay);

    const secretResponse = await page.request.get(
      `${BASE_URL}/Rhythmyx/services/configcatalog/auth.mail.password`,
    );
    expect(secretResponse.ok()).toBeTruthy();
    const secretBody = await secretResponse.json();
    const secretEntry = secretBody.ConfigurationCatalogEntry ?? secretBody;
    expect(secretEntry.secretConfigured).toBe(secretBaseline.secretConfigured);
    expect(secretEntry.currentValue ?? null).toBe(secretBaseline.currentValue ?? null);
    if (secretEntry.secretConfigured) {
      expect(secretEntry.currentValue).toBe("********");
    } else {
      expect(secretEntry.currentValue ?? null).toBeNull();
    }

    await page.screenshot({
      path: path.join(__dirname, "..", "test-results", "live-proof-9120-config-import-applied.png"),
    });

    // 4. Restore the cell: roll back the responseCloseDelay source-file backup taken at apply.
    await page.getByTestId("config-inspect-responseCloseDelay").click();
    await expect(page.getByTestId("config-detail")).toBeVisible({
      timeout: 20_000,
    });
    await page.getByTestId("config-rollback-button").click();
    // #9702: rollback executes only after the affected-keys confirmation.
    await expect(page.getByTestId("config-rollback-confirm")).toBeVisible({
      timeout: 20_000,
    });
    await page.getByTestId("config-rollback-confirm-ok").click();
    await expect(page.getByTestId("config-edit-success")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-edit-input")).toHaveValue(currentDelay, {
      timeout: 20_000,
    });
    await expect(page.getByTestId("admin-section-error")).toHaveCount(0);
    assertQuietConsole(consoleErrors);
  });

  test("Admin can preview and apply a .properties import diff and restore (#9561)", async ({
    page,
  }) => {
    const consoleErrors = watchConsole(page);

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    // Read the live responseCloseDelay value so the properties import proposes a real
    // live-reload change (never a restart-required key, so the cell stays clean).
    const currentResponse = await page.request.get(
      `${BASE_URL}/Rhythmyx/services/configcatalog/responseCloseDelay`,
    );
    expect(currentResponse.ok()).toBeTruthy();
    const currentBody = await currentResponse.json();
    const currentEntry = currentBody.ConfigurationCatalogEntry ?? currentBody;
    const currentDelay = String(
      currentEntry.currentValue ?? currentEntry.defaultValue ?? "10",
    );
    const proposedDelay = currentDelay === "25" ? "30" : "25";

    // 1. API contract: POST text/plain to the same /import path returns the JSON-mode typed
    //    rows (CHANGED + SKIPPED_SECRET + UNKNOWN_KEY) and never mutates the live value.
    const apiDryRun = await page.evaluate(
      async ({ baseUrl, text }) => {
        const meta = (name) =>
          document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
        const token =
          (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) || meta("_csrf") || "";
        const headers = {
          Accept: "application/json",
          "Content-Type": "text/plain",
        };
        if (token) {
          headers[meta("_csrf_header") || "OWASP-CSRFTOKEN"] = token;
        }
        const response = await fetch(
          `${baseUrl}/Rhythmyx/services/configcatalog/import?dryRun=true`,
          { method: "POST", headers, body: text },
        );
        return { status: response.status, body: await response.json() };
      },
      {
        baseUrl: BASE_URL,
        text:
          "# Redacted configuration catalog export\n" +
          "# sourceFile: server.properties\n" +
          `responseCloseDelay=${proposedDelay}\n` +
          "auth.mail.password=********\n" +
          "no.such.key=x\n",
      },
    );
    expect(apiDryRun.status).toBe(200);
    const apiResult =
      apiDryRun.body.ConfigurationCatalogImportResult ?? apiDryRun.body;
    const apiRows = Object.fromEntries((apiResult.rows ?? []).map((r) => [r.key, r.status]));
    expect(apiRows.responseCloseDelay).toBe("CHANGED");
    expect(apiRows["auth.mail.password"]).toBe("SKIPPED_SECRET");
    expect(apiRows["no.such.key"]).toBe("UNKNOWN_KEY");

    const afterApiDryRun = await page.request.get(
      `${BASE_URL}/Rhythmyx/services/configcatalog/responseCloseDelay`,
    );
    const afterApiBody = await afterApiDryRun.json();
    const afterApiEntry = afterApiBody.ConfigurationCatalogEntry ?? afterApiBody;
    expect(
      String(afterApiEntry.currentValue ?? afterApiEntry.defaultValue ?? "10"),
    ).toBe(currentDelay);

    // 2. UI preview with an invalid row still offers Apply selected for the valid row (#9703;
    //    same structured report as JSON import).
    await page.getByTestId("config-import-button").click();
    await expect(page.getByTestId("config-import-panel")).toBeVisible();
    await page
      .getByTestId("config-import-textarea")
      .fill(`responseCloseDelay=${proposedDelay}\nbindPort=70000\n`);

    // #9878: the preview must commit the diff table together with its default-selected
    // Apply action. Record any intermediate DOM frame that shows the table without the
    // Apply button while the preview request resolves (the pre-fix effect-deferred
    // selection gap).
    await page.evaluate(() => {
      window.__configImportFrameGaps = 0;
      window.__configImportFrameObserver = new MutationObserver(() => {
        if (
          document.querySelector('[data-testid="config-import-diff-table"]') &&
          !document.querySelector('[data-testid="config-import-apply-button"]') &&
          !document.querySelector('[data-testid="config-import-confirm-button"]')
        ) {
          window.__configImportFrameGaps += 1;
        }
      });
      window.__configImportFrameObserver.observe(document.body, {
        childList: true,
        subtree: true,
      });
    });

    await page.getByTestId("config-import-preview-button").click();
    await expect(page.getByTestId("config-import-diff-table")).toBeVisible({
      timeout: 20_000,
    });
    await expect(
      page.getByTestId("config-import-status-responseCloseDelay"),
    ).toContainText("CHANGED");
    await expect(page.getByTestId("config-import-status-bindPort")).toContainText("INVALID");
    await expect(page.getByTestId("config-import-apply-button")).toContainText(
      /Apply selected/,
    );
    const previewFrameGaps = await page.evaluate(() => {
      window.__configImportFrameObserver?.disconnect();
      delete window.__configImportFrameObserver;
      const gaps = window.__configImportFrameGaps ?? 0;
      delete window.__configImportFrameGaps;
      return gaps;
    });
    expect(previewFrameGaps).toBe(0);
    await page.getByTestId("config-import-select-bindPort").click();
    await expect(page.getByTestId("config-import-apply-button")).toContainText("(2)");

    // 3. Clean properties preview (export-style comments + masked secret), then apply.
    await page
      .getByTestId("config-import-textarea")
      .fill(
        "# Redacted configuration catalog export\n" +
          "# sourceFile: server.properties\n" +
          `responseCloseDelay=${proposedDelay}\n` +
          "auth.mail.password=********\n",
      );
    await page.getByTestId("config-import-preview-button").click();
    await expect(
      page.getByTestId("config-import-status-responseCloseDelay"),
    ).toContainText("CHANGED", { timeout: 20_000 });
    await expect(
      page.getByTestId("config-import-status-auth.mail.password"),
    ).toContainText("SKIPPED_SECRET");
    await expect(page.getByTestId("config-import-apply-button")).toBeVisible({
      timeout: 20_000,
    });
    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9561-config-properties-import.png",
      ),
    });

    await page.getByTestId("config-import-apply-button").click();
    await expect(page.getByTestId("config-import-confirm-hint")).toBeVisible();
    await page.getByTestId("config-import-confirm-button").click();
    await expect(page.getByTestId("config-import-success")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-import-backups")).toContainText(".bak.");
    await page.getByTestId("config-import-close").click();

    const afterApply = await page.request.get(
      `${BASE_URL}/Rhythmyx/services/configcatalog/responseCloseDelay`,
    );
    const afterApplyBody = await afterApply.json();
    const afterApplyEntry = afterApplyBody.ConfigurationCatalogEntry ?? afterApplyBody;
    expect(
      String(afterApplyEntry.currentValue ?? afterApplyEntry.defaultValue ?? "10"),
    ).toBe(proposedDelay);

    // 4. Restore the cell by rolling back the just-created backup from the UI.
    await page.getByTestId("config-search-input").fill("responseCloseDelay");
    await page.getByTestId("config-refresh").click();
    await page.getByTestId("config-inspect-responseCloseDelay").click();
    await expect(page.getByTestId("config-detail")).toBeVisible({ timeout: 20_000 });
    await page.getByTestId("config-rollback-button").click();
    // #9702: rollback executes only after the affected-keys confirmation.
    await expect(page.getByTestId("config-rollback-confirm")).toBeVisible({
      timeout: 20_000,
    });
    await page.getByTestId("config-rollback-confirm-ok").click();
    await expect(page.getByTestId("config-edit-success")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-edit-input")).toHaveValue(currentDelay, {
      timeout: 20_000,
    });
    await settleConfigurationCatalogNetwork(page);
    assertQuietConsole(consoleErrors);
  });

  test("Admin can filter changed/issues only and apply selected import rows despite unselected invalid rows (#9703)", async ({
    page,
  }) => {
    const consoleErrors = watchConsole(page);
    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    const readEntry = async (key) => {
      const res = await page.request.get(
        `${BASE_URL}/Rhythmyx/services/configcatalog/${key}`,
      );
      expect(res.ok()).toBeTruthy();
      const body = await res.json();
      return body.ConfigurationCatalogEntry ?? body;
    };
    const delayBefore = readEntry("responseCloseDelay").then((e) =>
      String(e.currentValue ?? e.defaultValue ?? "10"),
    );
    const bindPortBefore = readEntry("bindPort").then((e) =>
      String(e.currentValue ?? e.defaultValue ?? ""),
    );
    const currentDelay = await delayBefore;
    const currentBindPort = await bindPortBefore;
    const proposedDelay = currentDelay === "25" ? "30" : "25";

    await page.getByTestId("config-import-button").click();
    await expect(page.getByTestId("config-import-panel")).toBeVisible();
    await page
      .getByTestId("config-import-textarea")
      .fill(
        JSON.stringify(
          {
            schemaVersion: "1",
            exportedAt: new Date().toISOString(),
            entries: [
              { key: "responseCloseDelay", currentValue: proposedDelay },
              { key: "bindPort", currentValue: "70000" },
              { key: "no.such.key", currentValue: "x" },
              { key: "auth.mail.password", secret: true, currentValue: "********" },
            ],
          },
          null,
          2,
        ),
      );
    await page.getByTestId("config-import-preview-button").click();
    await expect(page.getByTestId("config-import-status-responseCloseDelay")).toContainText(
      "CHANGED",
      { timeout: 20_000 },
    );
    await expect(page.getByTestId("config-import-status-bindPort")).toContainText("INVALID");
    await expect(page.getByTestId("config-import-status-no.such.key")).toContainText(
      "UNKNOWN_KEY",
    );
    await expect(
      page.getByTestId("config-import-status-auth.mail.password"),
    ).toContainText("SKIPPED_SECRET");

    // Changed/issues-only hides the SKIPPED_SECRET row but keeps changed + issue rows.
    await page.getByTestId("config-import-changed-only").click();
    await expect(page.getByTestId("config-import-row-auth.mail.password")).toHaveCount(0);
    await expect(page.getByTestId("config-import-row-bindPort")).toBeVisible();
    await page.getByTestId("config-import-changed-only").click();
    await expect(page.getByTestId("config-import-row-auth.mail.password")).toBeVisible();

    // Only the valid changed row applies: unselected INVALID/UNKNOWN_KEY rows do not block.
    await expect(page.getByTestId("config-import-apply-button")).toContainText(
      "Apply selected (1)",
    );
    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9703-config-selective-import.png",
      ),
    });
    await page.getByTestId("config-import-apply-button").click();
    await expect(page.getByTestId("config-import-confirm-hint")).toBeVisible();
    await page.getByTestId("config-import-confirm-button").click();
    await expect(page.getByTestId("config-import-success")).toBeVisible({ timeout: 20_000 });
    await page.getByTestId("config-import-close").click();

    expect(
      String(
        (await readEntry("responseCloseDelay")).currentValue ??
          (await readEntry("responseCloseDelay")).defaultValue ??
          "",
      ),
    ).toBe(proposedDelay);
    const bindPortAfter = await readEntry("bindPort");
    expect(String(bindPortAfter.currentValue ?? bindPortAfter.defaultValue ?? "")).toBe(
      currentBindPort,
    );

    // Restore the cell by rolling back the import backup from the UI (#9702 confirm dialog).
    await page.getByTestId("config-search-input").fill("responseCloseDelay");
    await page.getByTestId("config-refresh").click();
    await page.getByTestId("config-inspect-responseCloseDelay").click();
    await expect(page.getByTestId("config-detail")).toBeVisible({ timeout: 20_000 });
    await page.getByTestId("config-rollback-button").click();
    await expect(page.getByTestId("config-rollback-confirm")).toBeVisible({
      timeout: 20_000,
    });
    await page.getByTestId("config-rollback-confirm-ok").click();
    await expect(page.getByTestId("config-edit-success")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("config-edit-input")).toHaveValue(currentDelay, {
      timeout: 20_000,
    });
    assertQuietConsole(consoleErrors);
  });

  test("legacy .properties import without selectedKeys still applies all valid rows (#9703)", async ({
    page,
  }) => {
    // Regression guard for the CXF absent-@QueryParam contract: with no ?selectedKeys= at
    // all, the resource must keep the legacy all-or-nothing apply (absent stays null, never an
    // explicit empty selection that would silently write nothing).
    const consoleErrors = watchConsole(page);
    await loginAsAdmin(page);
    await openConfigurationCatalog(page);
    const readDelay = async () => {
      const res = await page.request.get(
        `${BASE_URL}/Rhythmyx/services/configcatalog/responseCloseDelay`,
      );
      expect(res.ok()).toBeTruthy();
      const body = await res.json();
      const entry = body.ConfigurationCatalogEntry ?? body;
      return String(entry.currentValue ?? entry.defaultValue ?? "10");
    };
    const postProperties = async (text) =>
      page.evaluate(
        async ({ baseUrl, text: bodyText }) => {
          const meta = (name) =>
            document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
          const token =
            (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) || meta("_csrf") || "";
          const headers = { Accept: "application/json", "Content-Type": "text/plain" };
          if (token) {
            headers[meta("_csrf_header") || "OWASP-CSRFTOKEN"] = token;
          }
          const response = await fetch(
            `${baseUrl}/Rhythmyx/services/configcatalog/import?dryRun=false`,
            { method: "POST", headers, body: bodyText },
          );
          return { status: response.status, body: await response.json() };
        },
        { baseUrl: BASE_URL, text },
      );

    const currentDelay = await readDelay();
    const proposedDelay = currentDelay === "25" ? "30" : "25";
    const applied = await postProperties(`responseCloseDelay=${proposedDelay}\n`);
    expect(applied.status).toBe(200);
    const appliedResult =
      applied.body.ConfigurationCatalogImportResult ?? applied.body;
    expect(appliedResult.appliedCount).toBe(1);
    expect(await readDelay()).toBe(proposedDelay);

    const restored = await postProperties(`responseCloseDelay=${currentDelay}\n`);
    expect(restored.status).toBe(200);
    expect(await readDelay()).toBe(currentDelay);
    assertQuietConsole(consoleErrors);
  });

  test("import apply updates the pending-restart banner from the server result (#9120)", async ({
    page,
  }) => {
    let calls = 0;
    await page.route("**/configcatalog/import", async (route) => {
      calls += 1;
      const body = JSON.parse(route.request().postData() || "{}");
      const req = body.ConfigurationCatalogImportRequest ?? body;
      const dryRun = req.dryRun !== false;
      const rows = [
        {
          key: "bindPort",
          sourceFile: "server.properties",
          currentValue: "9992",
          proposedValue: "8080",
          status: "CHANGED",
          restartRequired: true,
        },
        {
          key: "auth.mail.password",
          sourceFile: "server.properties",
          currentValue: "********",
          proposedValue: "********",
          status: "SKIPPED_SECRET",
          restartRequired: true,
        },
      ];
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ConfigurationCatalogImportResult: {
            dryRun,
            schemaVersion: "1",
            applied: !dryRun,
            changedCount: 1,
            unchangedCount: 0,
            invalidCount: 0,
            skippedCount: 1,
            appliedCount: dryRun ? 0 : 1,
            restartRequiredKeys: ["bindPort"],
            backupFileNames: dryRun
              ? []
              : ["server.properties.bak.20261225101530000"],
            rows,
          },
        }),
      });
    });

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);
    await page.getByTestId("config-import-button").click();
    await page.getByTestId("config-import-textarea").fill(
      JSON.stringify({
        schemaVersion: "1",
        entries: [
          { key: "bindPort", currentValue: "8080" },
          { key: "auth.mail.password", currentValue: "********" },
        ],
      }),
    );
    await page.getByTestId("config-import-preview-button").click();
    await expect(page.getByTestId("config-import-diff-table")).toBeVisible({
      timeout: 20_000,
    });
    // #9127: the import diff also renders through SimpleCatalogTable.
    const diffHeaders = page
      .getByTestId("config-import-diff-table")
      .getByRole("columnheader");
    // #9703: the selective-apply checkbox column is the first header cell.
    await expect(diffHeaders).toHaveCount(8);
    await expect(diffHeaders.nth(4)).toContainText("Proposed value");
    await expect(
      page.getByTestId("config-import-proposed-auth.mail.password"),
    ).toContainText("********");
    await page.getByTestId("config-import-apply-button").click();
    await page.getByTestId("config-import-confirm-button").click();
    await expect(page.getByTestId("config-import-success")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-pending-restart-banner")).toContainText(
      "bindPort",
      { timeout: 20_000 },
    );
    await expect(page.getByTestId("config-import-backups")).toContainText(".bak.");
    expect(calls).toBe(2);
  });

  test("non-Admin POST /configcatalog/import is rejected with 403 (#9120)", async ({
    page,
  }) => {
    await loginAsEditor(page);
    await gotoConfigurationCatalogShell(page);
    const result = await page.evaluate(async (baseUrl) => {
      const meta = (name) =>
        document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") ||
        "";
      const token =
        (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) ||
        meta("_csrf") ||
        "";
      const headers = {
        Accept: "application/json",
        "Content-Type": "application/json",
      };
      if (token) {
        headers[meta("_csrf_header") || "OWASP-CSRFTOKEN"] = token;
      }
      const response = await fetch(
        `${baseUrl}/Rhythmyx/services/configcatalog/import`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({
            ConfigurationCatalogImportRequest: {
              schemaVersion: "1",
              dryRun: true,
              entries: [{ key: "bindPort", currentValue: "8080" }],
            },
          }),
        },
      );
      return { status: response.status, text: await response.text() };
    }, BASE_URL);
    // The platform-wide PSRestApiAuthFilter rejects non-Admin REST callers with a 404
    // (default-error page) before the resource runs, while the resource/adaptor itself is
    // Admin-only and answers 403 (unit-tested in ConfigurationCatalogAdaptorImportTest). Either
    // way a non-Admin POST can never import: assert a hard denial, never a 2xx/400.
    expect([403, 404]).toContain(result.status);
    expect(result.text).not.toContain("ConfigurationCatalogImportResult");
  });

  test("read-only domain entries render the badge and disable edit controls (#9122)", async ({
    page,
  }) => {
    // Deterministic intercept: read-only log4j2/datasource entries must show the Read-only
    // badge, and the detail panel must disable the editor + Save + Roll back with an
    // explanation naming the source file. Writable peers keep enabled controls.
    const consoleErrors = watchConsole(page);
    await page.route("**/configcatalog**", async (route) => {
      // Server-driven facets (#9482): serve the facets payload before any list/detail branch.
      if (route.request().url().includes("/configcatalog/facets")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(FACETS_PAYLOAD),
        });
      }
      if (route.request().method() !== "GET") {
        return route.continue();
      }
      const url = route.request().url();
      const payload = url.includes("/configcatalog/log4j2.appender.FILE.fileName")
        ? APPENDER_ENTRY
        : url.includes("/configcatalog/log4j2.logger.com.percussion.level")
          ? LOGGER_ENTRY
          : url.includes("/configcatalog/bindPort")
            ? PORT_ENTRY
            : [PORT_ENTRY, LOGGER_ENTRY, APPENDER_ENTRY, DS_PASSWORD_ENTRY];
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(payload),
      });
    });

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    await expect(
      page.getByTestId("config-readonly-log4j2.appender.FILE.fileName"),
    ).toBeVisible({ timeout: 20_000 });
    // Promoted logger levels (#9836) are writable for Admins: no Read-only badge.
    await expect(
      page.getByTestId("config-readonly-log4j2.logger.com.percussion.level"),
    ).toHaveCount(0);
    await expect(page.getByTestId("config-readonly-datasources.password")).toBeVisible();
    await expect(page.getByTestId("config-readonly-bindPort")).toHaveCount(0);
    await expect(page.getByTestId("config-current-datasources.password")).toContainText(
      "********",
    );

    // Category/source filters offer the read-only domains.
    await expect(
      page.locator('#perc-config-category option[value="Datasources"]'),
    ).toHaveCount(1);
    await expect(
      page.locator('#perc-config-source option[value="log4j2.xml"]'),
    ).toHaveCount(1);
    await expect(
      page.locator('#perc-config-source option[value="perc-datasources.properties"]'),
    ).toHaveCount(1);

    await page.getByTestId("config-inspect-log4j2.appender.FILE.fileName").click();
    await expect(page.getByTestId("config-detail")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("config-detail-readonly")).toContainText("Yes");
    await expect(page.getByTestId("config-readonly-hint")).toContainText("log4j2.xml");
    await expect(page.getByTestId("config-edit-input")).toBeDisabled();
    await expect(page.getByTestId("config-save-button")).toBeDisabled();
    await expect(page.getByTestId("config-rollback-button")).toBeDisabled();

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9122-config-readonly.png",
      ),
    });
    assertQuietConsole(consoleErrors);
  });

  test("promoted log4j2 logger levels render an editable enum select and save (#9836)", async ({
    page,
  }) => {
    // Deterministic intercept: a promoted CMS logger level (#9836) is a writable typed-enum
    // entry — the detail panel offers the full level vocabulary in a <select> (no empty
    // option), and choosing DEBUG saves through the same PUT path as every other enum key.
    const consoleErrors = watchConsole(page);
    const putBodies = [];
    await page.route("**/configcatalog**", async (route) => {
      const request = route.request();
      const url = request.url();
      if (url.includes("/configcatalog/facets")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(FACETS_PAYLOAD),
        });
      }
      if (request.method() === "PUT") {
        const body = request.postDataJSON();
        putBodies.push(body);
        const value = body?.ConfigurationValueUpdate?.value || body?.value || "";
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ ...LOGGER_ENTRY, currentValue: value }),
        });
      }
      if (request.method() !== "GET") {
        return route.continue();
      }
      const payload = url.includes("/configcatalog/log4j2.logger.com.percussion.level")
        ? LOGGER_ENTRY
        : [LOGGER_ENTRY];
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(payload),
      });
    });

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    await page.getByTestId("config-inspect-log4j2.logger.com.percussion.level").click();
    await expect(page.getByTestId("config-detail")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("config-readonly-hint")).toHaveCount(0);

    const editor = page.getByTestId("config-edit-input");
    await expect(editor).toHaveJSProperty("tagName", "SELECT");
    await expect(editor).toBeEnabled();
    const options = await editor
      .locator("option")
      .evaluateAll((opts) => opts.map((o) => o.value));
    expect(options).toEqual(["ALL", "DEBUG", "ERROR", "FATAL", "INFO", "OFF", "TRACE", "WARN"]);
    await expect(editor).toHaveValue("INFO");

    await editor.selectOption("DEBUG");
    await page.getByTestId("config-save-button").click();
    await expect(page.getByTestId("config-edit-success")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("config-detail-current")).toContainText("DEBUG");
    expect(putBodies).toHaveLength(1);
    expect(putBodies[0]?.ConfigurationValueUpdate?.value).toBe("DEBUG");

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9836-config-log4j2-level.png",
      ),
    });
    assertQuietConsole(consoleErrors);
  });

  test("live log4j2 entries: logger levels are writable enum, appenders reject rollback with 405 (#9122, #9836)", async ({
    page,
  }) => {
    await loginAsAdmin(page);
    await gotoConfigurationCatalogShell(page);

    const result = await page.evaluate(async (baseUrl) => {
      const meta = (name) =>
        document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
      const token =
        (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) || meta("_csrf") || "";
      const headers = {
        Accept: "application/json",
        "Content-Type": "application/json",
      };
      if (token) {
        headers[meta("_csrf_header") || "OWASP-CSRFTOKEN"] = token;
      }
      const listResponse = await fetch(
        `${baseUrl}/Rhythmyx/services/configcatalog?sourceFile=log4j2.xml`,
        { headers },
      );
      const listBody = JSON.parse(await listResponse.text());
      const entries = Array.isArray(listBody)
        ? listBody
        : listBody.ConfigurationCatalogEntry || listBody.entries || [];
      const loggerEntry = entries.find(
        (e) => e.key?.startsWith("log4j2.logger.") && e.key?.endsWith(".level"),
      );
      const appenderEntry = entries.find((e) => e.key?.startsWith("log4j2.appender."));
      if (!loggerEntry?.key) {
        return { entries, hasLogger: false, hasAppender: Boolean(appenderEntry?.key) };
      }
      // An invalid level is rejected with 400 and writes nothing — no cell file is mutated.
      const invalidPutResponse = await fetch(
        `${baseUrl}/Rhythmyx/services/configcatalog/${encodeURIComponent(loggerEntry.key)}`,
        {
          method: "PUT",
          headers,
          body: JSON.stringify({
            ConfigurationValueUpdate: { value: "VERBOSE" },
          }),
        },
      );
      let appenderRollbackStatus = null;
      if (appenderEntry?.key) {
        const rollbackResponse = await fetch(
          `${baseUrl}/Rhythmyx/services/configcatalog/${encodeURIComponent(appenderEntry.key)}/rollback`,
          { method: "POST", headers },
        );
        appenderRollbackStatus = rollbackResponse.status;
      }
      return {
        entries,
        hasLogger: true,
        hasAppender: Boolean(appenderEntry?.key),
        invalidPutStatus: invalidPutResponse.status,
        appenderRollbackStatus,
      };
    }, BASE_URL);

    // Discovery depends on the deployed layout; when no log4j2.xml is discoverable on this
    // cell the live assertion is skipped (unit tests pin discovery + 400/405 deterministically).
    test.skip(
      result.entries.length === 0,
      "no log4j2.xml entries discovered on this cell layout",
    );
    expect(result.entries.length).toBeGreaterThan(0);
    for (const entry of result.entries) {
      expect(entry.sourceFile).toBe("log4j2.xml");
      if (entry.key.startsWith("log4j2.logger.") && entry.key.endsWith(".level")) {
        // Promoted writable enum entries (#9836).
        expect(entry.readOnly).not.toBe(true);
        expect(entry.allowedValues).toContain("DEBUG");
      } else if (entry.key.startsWith("log4j2.appender.")) {
        expect(entry.readOnly).toBe(true);
      }
    }
    if (result.hasLogger) {
      expect(result.invalidPutStatus).toBe(400);
    }
    if (result.hasAppender) {
      expect(result.appenderRollbackStatus).toBe(405);
    }
  });

  test("CMS Jetty read-only domains render masked badges and filters (#9236)", async ({
    page,
  }) => {
    // Deterministic intercept: CMS Jetty perc-ds/TLS/JVM/shutdown entries must show the
    // Read-only badge with secrets masked, and the filters must offer the new categories and
    // source files. Inspection of the TLS keystore password keeps edit controls disabled.
    const consoleErrors = watchConsole(page);
    await page.route("**/configcatalog**", async (route) => {
      // Server-driven facets (#9482): serve the facets payload before any list/detail branch.
      if (route.request().url().includes("/configcatalog/facets")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(FACETS_PAYLOAD),
        });
      }
      if (route.request().method() !== "GET") {
        return route.continue();
      }
      const url = route.request().url();
      const payload = url.includes(
        "/configcatalog/jetty.sslContext.keyStorePassword",
      )
        ? TLS_SECRET_ENTRY
        : [PERC_DS_PWD_ENTRY, TLS_SECRET_ENTRY, JVM_ENTRY, SHUTDOWN_KEY_ENTRY];
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(payload),
      });
    });

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    for (const entry of [PERC_DS_PWD_ENTRY, TLS_SECRET_ENTRY, JVM_ENTRY, SHUTDOWN_KEY_ENTRY]) {
      await expect(page.getByTestId(`config-readonly-${entry.key}`)).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.getByTestId(`config-visibility-${entry.key}`)).toContainText(
        "Admin",
      );
    }
    await expect(
      page.getByTestId("config-current-jetty.sslContext.keyStorePassword"),
    ).toContainText("********");
    await expect(page.getByTestId("config-current-jetty.shutdown.key")).toContainText(
      "********",
    );
    await expect(page.getByTestId("config-current-jvm.xmx")).toContainText("4096m");

    for (const category of ["HTTP/TLS", "JVM", "Shutdown"]) {
      await expect(
        page.locator(`#perc-config-category option[value="${category}"]`),
      ).toHaveCount(1);
    }
    for (const source of [
      "perc-ds.properties",
      "perc-ds.xml",
      "installation.properties",
      "perc-ssl.xml",
      "jvm.ini",
      "perc.ini",
      "shutdown.ini",
    ]) {
      await expect(
        page.locator(`#perc-config-source option[value="${source}"]`),
      ).toHaveCount(1);
    }

    await page
      .getByTestId("config-inspect-jetty.sslContext.keyStorePassword")
      .click();
    await expect(page.getByTestId("config-detail")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("config-detail-readonly")).toContainText("Yes");
    await expect(page.getByTestId("config-readonly-hint")).toContainText(
      "installation.properties",
    );
    await expect(page.getByTestId("config-edit-input")).toBeDisabled();
    await expect(page.getByTestId("config-save-button")).toBeDisabled();
    await expect(page.getByTestId("config-rollback-button")).toBeDisabled();

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9236-config-jetty-readonly.png",
      ),
    });
    assertQuietConsole(consoleErrors);
  });

  test("live CMS Jetty read-only entries reject PUT and rollback with 405 (#9236)", async ({
    page,
  }) => {
    await loginAsAdmin(page);
    await gotoConfigurationCatalogShell(page);

    const result = await page.evaluate(async (baseUrl) => {
      const meta = (name) =>
        document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
      const token =
        (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) || meta("_csrf") || "";
      const headers = {
        Accept: "application/json",
        "Content-Type": "application/json",
      };
      if (token) {
        headers[meta("_csrf_header") || "OWASP-CSRFTOKEN"] = token;
      }
      const outcomes = [];
      for (const sourceFile of ["installation.properties", "perc-ds.properties", "jvm.ini"]) {
        const listResponse = await fetch(
          `${baseUrl}/Rhythmyx/services/configcatalog?sourceFile=${encodeURIComponent(sourceFile)}`,
          { headers },
        );
        const listBody = JSON.parse(await listResponse.text());
        const entries = Array.isArray(listBody)
          ? listBody
          : listBody.ConfigurationCatalogEntry || listBody.entries || [];
        const first = entries[0];
        if (!first?.key) {
          outcomes.push({ sourceFile, entries: [] });
          continue;
        }
        const encoded = encodeURIComponent(first.key);
        const putResponse = await fetch(
          `${baseUrl}/Rhythmyx/services/configcatalog/${encoded}`,
          {
            method: "PUT",
            headers,
            body: JSON.stringify({
              ConfigurationValueUpdate: { value: "tampered" },
            }),
          },
        );
        const rollbackResponse = await fetch(
          `${baseUrl}/Rhythmyx/services/configcatalog/${encoded}/rollback`,
          { method: "POST", headers },
        );
        outcomes.push({
          sourceFile,
          entries,
          putStatus: putResponse.status,
          rollbackStatus: rollbackResponse.status,
        });
      }
      return outcomes;
    }, BASE_URL);

    // Discovery depends on the deployed layout; when a file is not discoverable on this cell the
    // source is skipped (unit tests pin discovery + 405 deterministically).
    const discovered = result.filter((r) => r.entries.length > 0);
    test.skip(
      discovered.length === 0,
      "no CMS Jetty config files discovered on this cell layout",
    );
    for (const source of discovered) {
      for (const entry of source.entries) {
        expect(entry.readOnly).toBe(true);
        expect(entry.visibility).toBe("ADMIN");
        expect(entry.sourceFile).toBe(source.sourceFile);
      }
      expect(source.putStatus).toBe(405);
      expect(source.rollbackStatus).toBe(405);
    }
  });

  test("outbound read-only entries render badges, masked secrets, and disabled editors (#9237)", async ({
    page,
  }) => {
    // Deterministic intercept mirroring #9122: outbound SSRF/proxy/delivery entries must show
    // the Read-only badge, the masked proxy secret, Outbound category + outbound source-file
    // filter options, and a disabled editor naming the source file.
    const consoleErrors = watchConsole(page);
    await page.route("**/configcatalog**", async (route) => {
      // Server-driven facets (#9482): serve the facets payload before any list/detail branch.
      if (route.request().url().includes("/configcatalog/facets")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(FACETS_PAYLOAD),
        });
      }
      if (route.request().method() !== "GET") {
        return route.continue();
      }
      const url = route.request().url();
      const payload = url.includes("/configcatalog/delivery.server.0.connectionUrl")
        ? DELIVERY_URL_ENTRY
        : [PORT_ENTRY, BLOCKED_URL_ENTRY, PROXY_PASSWORD_ENTRY, DELIVERY_URL_ENTRY];
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(payload),
      });
    });

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    await expect(
      page.getByTestId("config-readonly-outbound.blockedUrls.pattern.0"),
    ).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("config-readonly-proxy.config.0.password")).toBeVisible();
    await expect(page.getByTestId("config-readonly-delivery.server.0.connectionUrl")).toBeVisible();
    await expect(page.getByTestId("config-current-proxy.config.0.password")).toContainText(
      "********",
    );
    await expect(page.getByTestId("config-current-outbound.blockedUrls.pattern.0")).toContainText(
      "169.254.169.254",
    );

    await expect(
      page.locator('#perc-config-category option[value="Outbound"]'),
    ).toHaveCount(1);
    await expect(
      page.locator('#perc-config-category option[value="Publishing"]'),
    ).toHaveCount(1);
    await expect(
      page.locator('#perc-config-source option[value="blockedUrls.properties"]'),
    ).toHaveCount(1);
    await expect(
      page.locator('#perc-config-source option[value="proxy-config.xml"]'),
    ).toHaveCount(1);
    await expect(
      page.locator('#perc-config-source option[value="delivery-servers.xml"]'),
    ).toHaveCount(1);

    await page.getByTestId("config-inspect-delivery.server.0.connectionUrl").click();
    await expect(page.getByTestId("config-detail")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("config-detail-readonly")).toContainText("Yes");
    await expect(page.getByTestId("config-readonly-hint")).toContainText("delivery-servers.xml");
    await expect(page.getByTestId("config-edit-input")).toBeDisabled();
    await expect(page.getByTestId("config-save-button")).toBeDisabled();
    await expect(page.getByTestId("config-rollback-button")).toBeDisabled();

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9237-outbound-readonly.png",
      ),
    });
    assertQuietConsole(consoleErrors);
  });

  test("live outbound entries are read-only ADMIN, masked, and reject writes (#9237)", async ({
    page,
  }) => {
    await loginAsAdmin(page);
    await gotoConfigurationCatalogShell(page);

    const result = await page.evaluate(async (baseUrl) => {
      const meta = (name) =>
        document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
      const token =
        (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) || meta("_csrf") || "";
      const headers = {
        Accept: "application/json",
        "Content-Type": "application/json",
      };
      if (token) {
        headers[meta("_csrf_header") || "OWASP-CSRFTOKEN"] = token;
      }
      const listBySource = async (sourceFile) => {
        const response = await fetch(
          `${baseUrl}/Rhythmyx/services/configcatalog?sourceFile=${sourceFile}`,
          { headers },
        );
        const body = JSON.parse(await response.text());
        return Array.isArray(body)
          ? body
          : body.ConfigurationCatalogEntry || body.entries || [];
      };
      const blocked = await listBySource("blockedUrls.properties");
      const delivery = await listBySource("delivery-servers.xml");
      let putStatus = null;
      if (blocked[0]?.key) {
        const putResponse = await fetch(
          `${baseUrl}/Rhythmyx/services/configcatalog/${encodeURIComponent(blocked[0].key)}`,
          {
            method: "PUT",
            headers,
            body: JSON.stringify({
              ConfigurationValueUpdate: { value: "http://evil.example/*" },
            }),
          },
        );
        putStatus = putResponse.status;
      }
      return { blocked, delivery, putStatus };
    }, BASE_URL);

    // The install seeds blockedUrls.properties with active default denies, so entries are
    // expected; when a stripped cell layout has none, the live assertions are skipped
    // (unit tests pin discovery + 405 + masking deterministically).
    test.skip(
      result.blocked.length === 0,
      "no blockedUrls.properties entries discovered on this cell layout",
    );
    expect(result.blocked.length).toBeGreaterThan(0);
    for (const entry of result.blocked) {
      expect(entry.readOnly).toBe(true);
      expect(entry.visibility).toBe("ADMIN");
      expect(entry.sourceFile).toBe("blockedUrls.properties");
      expect(entry.currentValue).not.toContain("@");
    }
    expect(result.putStatus).toBe(405);

    for (const entry of result.delivery) {
      expect(entry.readOnly).toBe(true);
      expect(entry.visibility).toBe("ADMIN");
      if (entry.key.endsWith(".password") || entry.key.endsWith(".user")) {
        expect(entry.secret).toBe(true);
        expect(entry.currentValue).toBe("********");
      }
      if (entry.key.endsWith(".connectionUrl") || entry.key.endsWith("adminConnectionUrl")) {
        expect(entry.currentValue).not.toContain("@");
      }
    }
  });

  test("category filters cover Assembly/Import/Licensing, externalized ISO placeholders, and live CORS/retention bounds reject (#9268)", async ({
    page,
  }) => {
    const consoleErrors = watchConsole(page);
    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    // Every static catalog category is offered in the category filter (#9268).
    for (const category of ["Assembly", "Import", "Licensing"]) {
      await expect(
        page.locator(`#perc-config-category option[value="${category}"]`),
      ).toHaveCount(1);
    }

    // Filtering the live catalog by Import lists the three Import-category keys.
    await page.getByTestId("config-category-filter").selectOption("Import");
    await page.getByTestId("config-refresh").click();
    for (const key of ["catalogPageMax", "importPageMax", "importTimeOut"]) {
      await expect(page.getByTestId(`config-row-${key}`)).toBeVisible({
        timeout: 20_000,
      });
    }

    // Audit history date inputs render the externalized ISO-8601 placeholder examples.
    await page.getByTestId("config-audit-button").click();
    await expect(page.getByTestId("config-audit-panel")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-audit-filter-since")).toHaveAttribute(
      "placeholder",
      "2026-01-01T00:00:00Z",
    );
    await expect(page.getByTestId("config-audit-filter-until")).toHaveAttribute(
      "placeholder",
      "2026-12-31T23:59:59Z",
    );

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9268-config-catalog-filters.png",
      ),
    });

    // Live validation bounds against the cell's shipped allowedOrigins=* / retention=365.
    const validation = await page.evaluate(async (baseUrl) => {
      const meta = (name) =>
        document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
      const token =
        (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) || meta("_csrf") || "";
      const baseHeaders = { Accept: "application/json" };
      if (token) {
        baseHeaders[meta("_csrf_header") || "OWASP-CSRFTOKEN"] = token;
      }
      const read = async (key) => {
        const res = await fetch(
          `${baseUrl}/Rhythmyx/services/configcatalog/${encodeURIComponent(key)}`,
          { headers: baseHeaders },
        );
        const body = JSON.parse(await res.text());
        return String((body.ConfigurationCatalogEntry || body).currentValue);
      };
      const put = (key, value) =>
        fetch(`${baseUrl}/Rhythmyx/services/configcatalog/${encodeURIComponent(key)}`, {
          method: "PUT",
          headers: { ...baseHeaders, "Content-Type": "application/json" },
          body: JSON.stringify({ ConfigurationValueUpdate: { value } }),
        });
      const origins = await read("allowedOrigins");
      const credentials = await read("allowCredentials");
      const retention = await read("systemAuditLogRetentionDays");

      const credentialsConflict = await put("allowCredentials", "true");
      const credentialsConflictBody = await credentialsConflict.text();
      if (credentialsConflict.status === 200) {
        // Defensive restore only if the bound regressed and the write went through.
        await put("allowCredentials", credentials);
      }
      const retentionConflict = await put("systemAuditLogRetentionDays", "-5");
      const retentionConflictBody = await retentionConflict.text();
      if (retentionConflict.status === 200) {
        await put("systemAuditLogRetentionDays", retention);
      }
      return {
        origins,
        credentialsConflictStatus: credentialsConflict.status,
        credentialsConflictBody,
        retentionConflictStatus: retentionConflict.status,
        retentionConflictBody,
      };
    }, BASE_URL);

    const originsHasWildcard =
      validation.origins != null &&
      validation.origins.split(",").some((origin) => origin.trim() === "*");
    test.skip(
      !originsHasWildcard,
      "cell allowedOrigins has no * wildcard; live CORS conflict not exercised",
    );
    expect(validation.credentialsConflictStatus).toBe(400);
    expect(validation.credentialsConflictBody).toContain("allowCredentials");
    expect(validation.credentialsConflictBody).toContain("allowedOrigins");
    expect(validation.retentionConflictStatus).toBe(400);
    expect(validation.retentionConflictBody).toContain("systemAuditLogRetentionDays");
    expect(validation.retentionConflictBody).toContain("must be 0 or greater");
    assertQuietConsole(consoleErrors);
  });

  test("system/config read-only domains render masked badges and filters (#9270)", async ({
    page,
  }) => {
    // Deterministic intercept: the system/config operational files (audit log, logger, object
    // store, auth types) and remaining config.xml sections must show the Read-only badge with
    // secrets masked, and the filters must offer the new categories and source files.
    const consoleErrors = watchConsole(page);
    await page.route("**/configcatalog**", async (route) => {
      // Server-driven facets (#9482): serve the facets payload before any list/detail branch.
      if (route.request().url().includes("/configcatalog/facets")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(FACETS_PAYLOAD),
        });
      }
      if (route.request().method() !== "GET") {
        return route.continue();
      }
      const url = route.request().url();
      const payload = url.includes("/configcatalog/objectStore.loginPw")
        ? OBJECTSTORE_SECRET_ENTRY
        : [
            AUDIT_LOG_ENTRY,
            OBJECTSTORE_SECRET_ENTRY,
            RXLOGGER_ENTRY,
            AUTHTYPES_ENTRY,
            CONFIG_XML_JDBC_ENTRY,
          ];
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(payload),
      });
    });

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    for (const entry of [
      AUDIT_LOG_ENTRY,
      OBJECTSTORE_SECRET_ENTRY,
      RXLOGGER_ENTRY,
      AUTHTYPES_ENTRY,
      CONFIG_XML_JDBC_ENTRY,
    ]) {
      await expect(page.getByTestId(`config-readonly-${entry.key}`)).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.getByTestId(`config-visibility-${entry.key}`)).toContainText(
        "Admin",
      );
    }
    await expect(page.getByTestId("config-current-objectStore.loginPw")).toContainText(
      "********",
    );
    await expect(page.getByTestId("config-current-auditLog.generateLog")).toContainText(
      "true",
    );
    await expect(
      page.getByTestId("config-current-rxlogger.log4j.rootLogger"),
    ).toContainText("INFO, console, file");

    for (const category of ["Audit", "ObjectStore", "Auth", "Logging", "Datasources"]) {
      await expect(
        page.locator(`#perc-config-category option[value="${category}"]`),
      ).toHaveCount(1);
    }
    for (const source of [
      "audit-log.properties",
      "perc-auditlog.conf",
      "rxlogger.properties",
      "objectstore.properties",
      "authtypes.properties",
      "rxrepository.properties",
      "startupProcessManager.properties",
    ]) {
      await expect(
        page.locator(`#perc-config-source option[value="${source}"]`),
      ).toHaveCount(1);
    }

    await page.getByTestId("config-inspect-objectStore.loginPw").click();
    await expect(page.getByTestId("config-detail")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("config-detail-readonly")).toContainText("Yes");
    await expect(page.getByTestId("config-readonly-hint")).toContainText(
      "objectstore.properties",
    );
    await expect(page.getByTestId("config-edit-input")).toBeDisabled();
    await expect(page.getByTestId("config-save-button")).toBeDisabled();
    await expect(page.getByTestId("config-rollback-button")).toBeDisabled();

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9270-config-system-readonly.png",
      ),
    });
    assertQuietConsole(consoleErrors);
  });

  test("live system/config domains are discovered masked and read-only (#9270)", async ({
    page,
  }) => {
    await loginAsAdmin(page);
    await gotoConfigurationCatalogShell(page);

    const summary = await page.evaluate(async (baseUrl) => {
      const meta = (name) =>
        document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
      const token =
        (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) || meta("_csrf") || "";
      const headers = {
        Accept: "application/json",
        "Content-Type": "application/json",
      };
      if (token) {
        headers[meta("_csrf_header") || "OWASP-CSRFTOKEN"] = token;
      }
      const fetchEntries = async (sourceFile) => {
        const response = await fetch(
          `${baseUrl}/Rhythmyx/services/configcatalog?sourceFile=${encodeURIComponent(sourceFile)}`,
          { headers },
        );
        const body = JSON.parse(await response.text());
        return Array.isArray(body)
          ? body
          : body.ConfigurationCatalogEntry || body.entries || [];
      };
      const auditLog = await fetchEntries("audit-log.properties");
      const objectStore = await fetchEntries("objectstore.properties");
      const authTypes = await fetchEntries("authtypes.properties");
      const configXml = await fetchEntries("config.xml");
      return { auditLog, objectStore, authTypes, configXml };
    }, BASE_URL);

    // audit-log.properties / objectstore.properties / authtypes.properties ship in the deployed
    // rxconfig/Server layout; perc-auditlog.conf and rxlogger.properties are optional and may be
    // absent on this cell (unit tests cover them deterministically).
    test.skip(
      summary.auditLog.length === 0 && summary.objectStore.length === 0,
      "no system/config operational files discovered on this cell layout",
    );
    // Assert discovery metadata and value shape rather than factory defaults, since a valid
    // live installation may customize or disable any of these values.
    const auditGenerate = summary.auditLog.find((e) => e.key === "auditLog.generateLog");
    if (auditGenerate) {
      expect(auditGenerate.category).toBe("Audit");
      // Read-only: audit-log.properties has no runtime consumer (#9906 Codex P2-1).
      expect(auditGenerate.readOnly).toBe(true);
      expect(auditGenerate.visibility).toBe("ADMIN");
      expect(["true", "false"]).toContain(String(auditGenerate.currentValue));
    }
    const objectDriver = summary.objectStore.find((e) => e.key === "objectStore.driverType");
    if (objectDriver) {
      expect(objectDriver.category).toBe("ObjectStore");
      expect(objectDriver.readOnly).toBe(true);
      expect(objectDriver.visibility).toBe("ADMIN");
      expect(typeof objectDriver.currentValue).toBe("string");
    }
    const objectLoginPw = summary.objectStore.find((e) => e.key === "objectStore.loginPw");
    if (objectLoginPw) {
      expect(objectLoginPw.secret).toBe(true);
      // Unset secrets omit currentValue (NON_NULL); a configured secret is always masked.
      expect(
        objectLoginPw.currentValue == null || objectLoginPw.currentValue === "********",
      ).toBe(true);
    }
    const authType0 = summary.authTypes.find((e) => e.key === "authTypes.authtype.0");
    if (authType0) {
      expect(authType0.category).toBe("Auth");
      expect(authType0.readOnly).toBe(true);
      expect(authType0.visibility).toBe("ADMIN");
      expect(typeof authType0.currentValue).toBe("string");
      expect(String(authType0.currentValue).length).toBeGreaterThan(0);
    }
    // Remaining config.xml sections are read-only Admin entries; the static config.xml keys stay
    // writable (they are not readOnly). A valid installation may omit optional sections such as
    // ResultProcessingExits, so any discovered read-only entries must be well-formed.
    const readOnlyConfigXml = summary.configXml.filter((e) => e.readOnly === true);
    for (const entry of readOnlyConfigXml) {
      expect(entry.visibility).toBe("ADMIN");
      expect(entry.readOnly).toBe(true);
      expect(entry.sourceFile).toBe("config.xml");
    }
    if (summary.configXml.length > 0) {
      expect(readOnlyConfigXml.length).toBeGreaterThan(0);
    }
    const providerPasswordColumn = readOnlyConfigXml.find(
      (e) => e.key === "securityProvider.0.passwordColumn",
    );
    if (providerPasswordColumn) {
      expect(providerPasswordColumn.secret).toBe(true);
      expect(providerPasswordColumn.currentValue).toBe("********");
    }
  });

  test("live system/config read-only entries reject PUT and rollback with 405 (#9270)", async ({
    page,
  }) => {
    await loginAsAdmin(page);
    await gotoConfigurationCatalogShell(page);

    const result = await page.evaluate(async (baseUrl) => {
      const meta = (name) =>
        document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
      const token =
        (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) || meta("_csrf") || "";
      const headers = {
        Accept: "application/json",
        "Content-Type": "application/json",
      };
      if (token) {
        headers[meta("_csrf_header") || "OWASP-CSRFTOKEN"] = token;
      }
      const outcomes = [];
      for (const sourceFile of [
        "audit-log.properties",
        "objectstore.properties",
        "authtypes.properties",
        "config.xml",
      ]) {
        const listResponse = await fetch(
          `${baseUrl}/Rhythmyx/services/configcatalog?sourceFile=${encodeURIComponent(sourceFile)}`,
          { headers },
        );
        const listBody = JSON.parse(await listResponse.text());
        const all = Array.isArray(listBody)
          ? listBody
          : listBody.ConfigurationCatalogEntry || listBody.entries || [];
        // config.xml also carries writable static keys; only the read-only discovered entries
        // reject writes with 405.
        const entries = all.filter((entry) => entry.readOnly === true);
        const first = entries[0];
        if (!first?.key) {
          outcomes.push({ sourceFile, entries: [] });
          continue;
        }
        const encoded = encodeURIComponent(first.key);
        const putResponse = await fetch(
          `${baseUrl}/Rhythmyx/services/configcatalog/${encoded}`,
          {
            method: "PUT",
            headers,
            body: JSON.stringify({
              ConfigurationValueUpdate: { value: "tampered" },
            }),
          },
        );
        const rollbackResponse = await fetch(
          `${baseUrl}/Rhythmyx/services/configcatalog/${encoded}/rollback`,
          { method: "POST", headers },
        );
        outcomes.push({
          sourceFile,
          entries,
          putStatus: putResponse.status,
          rollbackStatus: rollbackResponse.status,
        });
      }
      return outcomes;
    }, BASE_URL);

    const discovered = result.filter((r) => r.entries.length > 0);
    test.skip(
      discovered.length === 0,
      "no system/config operational files discovered on this cell layout",
    );
    for (const source of discovered) {
      for (const entry of source.entries) {
        expect(entry.readOnly).toBe(true);
        expect(entry.visibility).toBe("ADMIN");
        expect(entry.sourceFile).toBe(source.sourceFile);
      }
      expect(source.putStatus).toBe(405);
      expect(source.rollbackStatus).toBe(405);
    }
  });

  test("DTS/Tomcat read-only domains render masked badges and filters (#9271)", async ({
    page,
  }) => {
    const consoleErrors = watchConsole(page);
    await page.route("**/configcatalog**", async (route) => {
      // Server-driven facets (#9482): serve the facets payload before any list/detail branch.
      if (route.request().url().includes("/configcatalog/facets")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(FACETS_PAYLOAD),
        });
      }
      if (route.request().method() !== "GET") {
        return route.continue();
      }
      const url = route.request().url();
      const detail = DTS_ENTRIES.find((entry) =>
        url.includes(`/configcatalog/${entry.key}`),
      );
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(detail || DTS_ENTRIES),
      });
    });

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    for (const entry of DTS_ENTRIES) {
      await expect(page.getByTestId(`config-readonly-${entry.key}`)).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.getByTestId(`config-visibility-${entry.key}`)).toContainText(
        "Admin",
      );
    }
    await expect(
      page.getByTestId("config-current-dts.catalina.https.keystorePass"),
    ).toContainText("********");
    await expect(
      page.getByTestId("config-current-dts.tomcat.server.shutdown"),
    ).toContainText("********");

    for (const category of ["Tomcat", "HTTP/TLS", "Security", "Logging"]) {
      await expect(
        page.locator(`#perc-config-category option[value="${category}"]`),
      ).toHaveCount(1);
    }
    for (const source of [
      "perc-catalina.properties",
      "perc-security.properties",
      "caching-log4j2.xml",
      "comments-log4j2.xml",
      "feeds-log4j2.xml",
      "forms-log4j2.xml",
      "membership-log4j2.xml",
      "metadata-log4j2.xml",
      "polls-log4j2.xml",
      "catalina.properties",
      "context.xml",
      "server.xml",
      "log4j2-tomcat.xml",
    ]) {
      await expect(
        page.locator(`#perc-config-source option[value="${source}"]`),
      ).toHaveCount(1);
    }

    await page.getByTestId("config-inspect-dts.catalina.https.keystorePass").click();
    await expect(page.getByTestId("config-detail")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("config-detail-readonly")).toContainText("Yes");
    await expect(page.getByTestId("config-readonly-hint")).toContainText(
      "perc-catalina.properties",
    );
    await expect(page.getByTestId("config-edit-input")).toBeDisabled();
    await expect(page.getByTestId("config-save-button")).toBeDisabled();
    await expect(page.getByTestId("config-rollback-button")).toBeDisabled();

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9271-config-dts-readonly.png",
      ),
    });
    assertQuietConsole(consoleErrors);
  });

  test("live DTS config discovery degrades gracefully and stays read-only when present (#9271)", async ({
    page,
  }) => {
    await loginAsAdmin(page);
    await gotoConfigurationCatalogShell(page);

    const result = await page.evaluate(async (baseUrl) => {
      const sources = [
        "perc-catalina.properties",
        "perc-security.properties",
        "caching-log4j2.xml",
        "catalina.properties",
        "context.xml",
        "server.xml",
        "log4j2-tomcat.xml",
      ];
      const outcomes = [];
      for (const sourceFile of sources) {
        const response = await fetch(
          `${baseUrl}/Rhythmyx/services/configcatalog?sourceFile=${encodeURIComponent(sourceFile)}`,
          { headers: { Accept: "application/json" } },
        );
        const body = JSON.parse(await response.text());
        const entries = Array.isArray(body)
          ? body
          : body.ConfigurationCatalogEntry || body.entries || [];
        outcomes.push({ sourceFile, status: response.status, entries });
      }
      return outcomes;
    }, BASE_URL);

    // No co-located DTS directory on a CMS-only cell yields empty lists (never 500);
    // when present, every discovered DTS entry is read-only Admin with secrets masked.
    for (const outcome of result) {
      expect(outcome.status).toBe(200);
      expect(Array.isArray(outcome.entries)).toBe(true);
      for (const entry of outcome.entries) {
        expect(entry.readOnly).toBe(true);
        expect(entry.visibility).toBe("ADMIN");
        expect(entry.sourceFile).toBe(outcome.sourceFile);
      }
    }
  });

  test("repository, startup, and BrowserUISettings read-only domains render masked with filters (#9314)", async ({
    page,
  }) => {
    // Deterministic intercept: rxrepository (PWD masked, DB_SERVER credential-free summary
    // visible), startupProcessManager, and config.xml BrowserUISettings entries must show the
    // Read-only badge, and the filters must offer the new source files and categories.
    const consoleErrors = watchConsole(page);
    await page.route("**/configcatalog**", async (route) => {
      // Server-driven facets (#9482): serve the facets payload before any list/detail branch.
      if (route.request().url().includes("/configcatalog/facets")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(FACETS_PAYLOAD),
        });
      }
      if (route.request().method() !== "GET") {
        return route.continue();
      }
      const url = route.request().url();
      const payload = url.includes("/configcatalog/rxrepository.PWD")
        ? RXREPOSITORY_SECRET_ENTRY
        : [
            RXREPOSITORY_SECRET_ENTRY,
            RXREPOSITORY_SERVER_ENTRY,
            STARTUP_PROCESS_ENTRY,
            BROWSER_UI_ENTRY,
          ];
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(payload),
      });
    });

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    for (const entry of [
      RXREPOSITORY_SECRET_ENTRY,
      RXREPOSITORY_SERVER_ENTRY,
      BROWSER_UI_ENTRY,
    ]) {
      await expect(page.getByTestId(`config-readonly-${entry.key}`)).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.getByTestId(`config-visibility-${entry.key}`)).toContainText("Admin");
    }
    // Promoted since #9906: the startup flag carries no Read-only badge.
    await expect(
      page.getByTestId("config-readonly-startupProcessManager.PSTouchFiles"),
    ).toHaveCount(0);
    await expect(page.getByTestId("config-current-rxrepository.PWD")).toContainText("********");
    await expect(page.getByTestId("config-current-rxrepository.DB_SERVER")).toContainText(
      "jdbc:mysql://dbhost.example:3306/CMDB",
    );
    await expect(
      page.getByTestId("config-current-startupProcessManager.PSTouchFiles"),
    ).toContainText("false");
    await expect(
      page.getByTestId("config-current-browserUiSettings.ContentActions.uiType"),
    ).toContainText("actionMenu");

    for (const category of ["Datasources", "Diagnostics"]) {
      await expect(
        page.locator(`#perc-config-category option[value="${category}"]`),
      ).toHaveCount(1);
    }
    for (const source of ["rxrepository.properties", "startupProcessManager.properties"]) {
      await expect(page.locator(`#perc-config-source option[value="${source}"]`)).toHaveCount(1);
    }

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9314-config-rxrepository-readonly.png",
      ),
    });
    assertQuietConsole(consoleErrors);
  });

  test("live repository, startup, and BrowserUISettings domains are discovered masked and read-only (#9314)", async ({
    page,
  }) => {
    await loginAsAdmin(page);
    await gotoConfigurationCatalogShell(page);

    const summary = await page.evaluate(async (baseUrl) => {
      const meta = (name) =>
        document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
      const token =
        (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) || meta("_csrf") || "";
      const headers = {
        Accept: "application/json",
        "Content-Type": "application/json",
      };
      if (token) {
        headers[meta("_csrf_header") || "OWASP-CSRFTOKEN"] = token;
      }
      const fetchEntries = async (sourceFile) => {
        const response = await fetch(
          `${baseUrl}/Rhythmyx/services/configcatalog?sourceFile=${encodeURIComponent(sourceFile)}`,
          { headers },
        );
        const body = JSON.parse(await response.text());
        return Array.isArray(body) ? body : body.ConfigurationCatalogEntry || body.entries || [];
      };
      const rxrepository = await fetchEntries("rxrepository.properties");
      const startup = await fetchEntries("startupProcessManager.properties");
      const configXml = await fetchEntries("config.xml");
      return { rxrepository, startup, configXml };
    }, BASE_URL);

    // startupProcessManager.properties ships in the deployed rxconfig/Server layout;
    // rxrepository.properties resolves from the Default layout or rxconfig/Installer and may be
    // absent on this cell (unit tests cover it deterministically).
    const browserUi = summary.configXml.filter((e) =>
      String(e.key || "").startsWith("browserUiSettings."),
    );
    test.skip(
      summary.rxrepository.length === 0 &&
        summary.startup.length === 0 &&
        browserUi.length === 0,
      "no repository/startup/BrowserUISettings files discovered on this cell layout",
    );
    const repoPwd = summary.rxrepository.find((e) => e.key === "rxrepository.PWD");
    if (repoPwd) {
      expect(repoPwd.category).toBe("Datasources");
      expect(repoPwd.readOnly).toBe(true);
      expect(repoPwd.visibility).toBe("ADMIN");
      expect(repoPwd.secret).toBe(true);
      // Unset secrets omit currentValue (NON_NULL); a configured secret is always masked.
      expect(repoPwd.currentValue == null || repoPwd.currentValue === "********").toBe(true);
    }
    const dbServer = summary.rxrepository.find((e) => e.key === "rxrepository.DB_SERVER");
    if (dbServer) {
      expect(dbServer.category).toBe("Datasources");
      expect(dbServer.readOnly).toBe(true);
      expect(dbServer.visibility).toBe("ADMIN");
      // The stored value is the credential-free summary: no userinfo or credential parameters.
      const value = String(dbServer.currentValue || "");
      expect(value).not.toContain("@");
      expect(value.toLowerCase()).not.toContain("password=");
    }
    const touchFiles = summary.startup.find(
      (e) => e.key === "startupProcessManager.PSTouchFiles",
    );
    if (touchFiles) {
      expect(touchFiles.category).toBe("Diagnostics");
      // Promoted writable since #9906.
      expect(touchFiles.readOnly).toBe(false);
      expect(touchFiles.visibility).toBe("ADMIN");
      expect(["true", "false"]).toContain(String(touchFiles.currentValue));
    }
    for (const entry of browserUi) {
      expect(entry.category).toBe("Server");
      expect(entry.readOnly).toBe(true);
      expect(entry.visibility).toBe("ADMIN");
      expect(entry.sourceFile).toBe("config.xml");
    }
  });

  test("live repository read-only entries reject PUT and rollback with 405 (#9314; startup promoted #9906)", async ({
    page,
  }) => {
    await loginAsAdmin(page);
    await gotoConfigurationCatalogShell(page);

    const result = await page.evaluate(async (baseUrl) => {
      const meta = (name) =>
        document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
      const token =
        (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) || meta("_csrf") || "";
      const headers = {
        Accept: "application/json",
        "Content-Type": "application/json",
      };
      if (token) {
        headers[meta("_csrf_header") || "OWASP-CSRFTOKEN"] = token;
      }
      const outcomes = [];
      // #9906: startupProcessManager keys are promoted writable, so the 405 probe runs only
      // against rxrepository (still read-only); a PUT at a promoted key could succeed live.
      for (const sourceFile of ["rxrepository.properties"]) {
        const listResponse = await fetch(
          `${baseUrl}/Rhythmyx/services/configcatalog?sourceFile=${encodeURIComponent(sourceFile)}`,
          { headers },
        );
        const listBody = JSON.parse(await listResponse.text());
        const entries = Array.isArray(listBody)
          ? listBody
          : listBody.ConfigurationCatalogEntry || listBody.entries || [];
        const first = entries[0];
        if (!first?.key) {
          outcomes.push({ sourceFile, entries: [] });
          continue;
        }
        const encoded = encodeURIComponent(first.key);
        const putResponse = await fetch(
          `${baseUrl}/Rhythmyx/services/configcatalog/${encoded}`,
          {
            method: "PUT",
            headers,
            body: JSON.stringify({
              ConfigurationValueUpdate: { value: "tampered" },
            }),
          },
        );
        const rollbackResponse = await fetch(
          `${baseUrl}/Rhythmyx/services/configcatalog/${encoded}/rollback`,
          { method: "POST", headers },
        );
        outcomes.push({
          sourceFile,
          entries,
          putStatus: putResponse.status,
          rollbackStatus: rollbackResponse.status,
        });
      }
      return outcomes;
    }, BASE_URL);

    const discovered = result.filter((r) => r.entries.length > 0);
    test.skip(
      discovered.length === 0,
      "no repository/startup files discovered on this cell layout",
    );
    for (const source of discovered) {
      for (const entry of source.entries) {
        expect(entry.readOnly).toBe(true);
        expect(entry.visibility).toBe("ADMIN");
        expect(entry.sourceFile).toBe(source.sourceFile);
      }
      expect(source.putStatus).toBe(405);
      expect(source.rollbackStatus).toBe(405);
    }
  });

  test("promoted startup knobs render editable typed editors and save (#9906)", async ({
    page,
  }) => {
    // Deterministic intercept: startupProcessManager.PSTouchFiles is a writable true/false
    // select and startupProcessManager.DISABLED is a writable chip list; both save via PUT.
    const consoleErrors = watchConsole(page);
    const putBodies = [];
    await page.route("**/configcatalog**", async (route) => {
      const request = route.request();
      const url = request.url();
      if (url.includes("/configcatalog/facets")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(FACETS_PAYLOAD),
        });
      }
      if (request.method() === "PUT") {
        const body = request.postDataJSON();
        putBodies.push({ url, body });
        const value = body?.ConfigurationValueUpdate?.value || body?.value || "";
        const base = url.includes("startupProcessManager.DISABLED")
          ? STARTUP_DISABLED_ENTRY
          : STARTUP_PROCESS_ENTRY;
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ ...base, currentValue: value }),
        });
      }
      if (request.method() !== "GET") {
        return route.continue();
      }
      const payload = url.includes("/configcatalog/startupProcessManager.DISABLED")
        ? STARTUP_DISABLED_ENTRY
        : url.includes("/configcatalog/startupProcessManager.PSTouchFiles")
          ? STARTUP_PROCESS_ENTRY
          : [STARTUP_PROCESS_ENTRY, STARTUP_DISABLED_ENTRY];
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(payload),
      });
    });

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    await page.getByTestId("config-inspect-startupProcessManager.PSTouchFiles").click();
    await expect(page.getByTestId("config-detail")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("config-readonly-hint")).toHaveCount(0);
    await expect(
      page.getByTestId("config-readonly-startupProcessManager.PSTouchFiles"),
    ).toHaveCount(0);
    const boolEditor = page.getByTestId("config-edit-input");
    await expect(boolEditor).toHaveJSProperty("tagName", "SELECT");
    await expect(boolEditor).toBeEnabled();
    await expect(boolEditor).toHaveValue("false");
    await boolEditor.selectOption("true");
    await page.getByTestId("config-save-button").click();
    await expect(page.getByTestId("config-edit-success")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("config-detail-current")).toContainText("true");
    expect(putBodies).toHaveLength(1);
    expect(putBodies[0]?.body?.ConfigurationValueUpdate?.value).toBe("true");

    await page.getByTestId("config-inspect-startupProcessManager.DISABLED").click();
    await expect(page.getByTestId("config-list-editor")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("config-list-token-0")).toContainText(
      "PSFixZerosInRelationshipProperties",
    );
    await page.getByTestId("config-list-input").fill("PSFixStaleDataForContentTypes");
    await page.getByTestId("config-list-add-button").click();
    await expect(page.getByTestId("config-list-token-2")).toContainText(
      "PSFixStaleDataForContentTypes",
    );
    await page.getByTestId("config-save-button").click();
    await expect(page.getByTestId("config-edit-success")).toBeVisible({ timeout: 20_000 });
    expect(putBodies).toHaveLength(2);
    expect(putBodies[1]?.body?.ConfigurationValueUpdate?.value).toBe(
      "PSFixZerosInRelationshipProperties,PSFixOrphanedManagedLinks,PSFixStaleDataForContentTypes",
    );

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9906-promoted-startup-knobs.png",
      ),
    });
    assertQuietConsole(consoleErrors);
  });

  test("live startup knobs are writable typed, audit siblings stay read-only, invalid boolean rejected (#9906)", async ({
    page,
  }) => {
    const consoleErrors = watchConsole(page);
    await loginAsAdmin(page);
    await gotoConfigurationCatalogShell(page);

    const summary = await page.evaluate(async (baseUrl) => {
      const meta = (name) =>
        document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
      const token =
        (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) || meta("_csrf") || "";
      const headers = {
        Accept: "application/json",
        "Content-Type": "application/json",
      };
      if (token) {
        headers[meta("_csrf_header") || "OWASP-CSRFTOKEN"] = token;
      }
      const fetchEntries = async (sourceFile) => {
        const response = await fetch(
          `${baseUrl}/Rhythmyx/services/configcatalog?sourceFile=${encodeURIComponent(sourceFile)}`,
          { headers },
        );
        const body = JSON.parse(await response.text());
        return Array.isArray(body)
          ? body
          : body.ConfigurationCatalogEntry || body.entries || [];
      };
      const startup = await fetchEntries("startupProcessManager.properties");
      const auditLog = await fetchEntries("audit-log.properties");
      const invalidBoolean = await fetch(
        `${baseUrl}/Rhythmyx/services/configcatalog/${encodeURIComponent("startupProcessManager.PSTouchFiles")}`,
        {
          method: "PUT",
          headers,
          body: JSON.stringify({
            ConfigurationValueUpdate: { value: "yes" },
          }),
        },
      );
      return { startup, auditLog, invalidStatus: invalidBoolean.status };
    }, BASE_URL);

    test.skip(
      summary.startup.length === 0,
      "no startupProcessManager file discovered on this cell layout",
    );
    const touch = summary.startup.find((e) => e.key === "startupProcessManager.PSTouchFiles");
    if (touch) {
      expect(touch.readOnly).toBe(false);
      expect(touch.dataType).toBe("boolean");
      expect(touch.restartRequired).toBe(true);
      expect(touch.visibility).toBe("ADMIN");
      expect(["true", "false"]).toContain(String(touch.currentValue));
    }
    const disabled = summary.startup.find((e) => e.key === "startupProcessManager.DISABLED");
    if (disabled) {
      expect(disabled.readOnly).toBe(false);
      expect(disabled.dataType).toBe("list");
    }
    const rxfix = summary.startup.find((e) => e.key === "startupProcessManager.RXFIX");
    if (rxfix) {
      expect(rxfix.readOnly).toBe(false);
      expect(rxfix.dataType).toBe("list");
    }
    const auditGenerate = summary.auditLog.find((e) => e.key === "auditLog.generateLog");
    if (auditGenerate) {
      // audit-log.properties has no runtime consumer: its knobs stay read-only (#9906).
      expect(auditGenerate.readOnly).toBe(true);
    }
    // Bad boolean for a promoted startup flag is rejected before write, live (#9906).
    expect(summary.invalidStatus).toBe(400);

    // UI save round-trip on the active detail panel, restored in finally.
    const original = String(touch?.currentValue || "false");
    const flipped = original === "true" ? "false" : "true";
    try {
      await loginAsAdmin(page);
      await openConfigurationCatalog(page);
      await page.getByTestId("config-search-input").fill("startupProcessManager.PSTouchFiles");
      await page.getByTestId("config-refresh").click();
      await page.getByTestId("config-inspect-startupProcessManager.PSTouchFiles").click();
      await expect(page.getByTestId("config-detail")).toBeVisible({ timeout: 20_000 });
      await expect(page.getByTestId("config-readonly-hint")).toHaveCount(0);
      const editor = page.getByTestId("config-edit-input");
      await expect(editor).toHaveJSProperty("tagName", "SELECT");
      await expect(editor).toBeEnabled();
      await editor.selectOption(flipped);
      await page.getByTestId("config-save-button").click();
      await expect(page.getByTestId("config-edit-success")).toBeVisible({ timeout: 20_000 });
      await expect(page.getByTestId("config-detail-current")).toContainText(flipped);
      await page.screenshot({
        path: path.join(
          __dirname,
          "..",
          "test-results",
          "live-proof-9906-config-startup-writable.png",
        ),
      });
    } finally {
      await page.evaluate(
        async ({ baseUrl, key, value }) => {
          const meta = (name) =>
            document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
          const token =
            (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) || meta("_csrf") || "";
          const headers = {
            Accept: "application/json",
            "Content-Type": "application/json",
          };
          if (token) {
            headers[meta("_csrf_header") || "OWASP-CSRFTOKEN"] = token;
          }
          await fetch(
            `${baseUrl}/Rhythmyx/services/configcatalog/${encodeURIComponent(key)}`,
            {
              method: "PUT",
              headers,
              body: JSON.stringify({ ConfigurationValueUpdate: { value } }),
            },
          );
        },
        { baseUrl: BASE_URL, key: "startupProcessManager.PSTouchFiles", value: original },
      );
    }
    assertQuietConsole(consoleErrors);
  });

  test("Admin sees the new auth/security catalog keys live (#9119)", async ({
    page,
  }) => {
    const consoleErrors = watchConsole(page);
    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    await page.getByTestId("config-search-input").fill("auth.mfa.mode");
    await page.getByTestId("config-refresh").click();
    await expect(page.getByTestId("config-row-auth.mfa.mode")).toBeVisible({
      timeout: 20_000,
    });
    await expect(
      page.getByTestId("config-visibility-auth.mfa.mode"),
    ).toContainText("Admin");
    await expect(page.getByTestId("config-current-auth.mfa.mode")).toContainText(
      "optional",
    );

    await page.getByTestId("config-search-input").fill("requireXFrameOptions");
    await page.getByTestId("config-refresh").click();
    await expect(
      page.getByTestId("config-row-requireXFrameOptions"),
    ).toBeVisible({ timeout: 20_000 });
    await expect(
      page.getByTestId("config-restart-requireXFrameOptions"),
    ).toContainText(/Restart required/);

    await expect(page.getByTestId("admin-section-error")).toHaveCount(0);
    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9119-auth-security-catalog.png",
      ),
    });
    assertQuietConsole(consoleErrors);
  });


  test("catalog and import diff render through SimpleCatalogTable with accessible headers and keyboard inspect (#9127)", async ({
    page,
  }) => {
    // Deterministic intercept: one ADMIN (restart-required) and one DEVELOPER
    // (live-reload) entry on the wire, plus the detail payload for bindPort.
    const consoleErrors = watchConsole(page);
    await page.route("**/configcatalog**", async (route) => {
      // Server-driven facets (#9482): serve the facets payload before any list/detail branch.
      if (route.request().url().includes("/configcatalog/facets")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(FACETS_PAYLOAD),
        });
      }
      if (route.request().method() !== "GET") {
        return route.continue();
      }
      const url = route.request().url();
      const payload = url.includes("/configcatalog/bindPort")
        ? { ...PORT_ENTRY }
        : [{ ...PORT_ENTRY }, { ...CONSOLE_ENTRY }];
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(payload),
      });
    });

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    // Shared-table chrome: a real <table> whose headers are columnheaders
    // with the catalog's column names, and the visibility badges preserved.
    const table = page.getByTestId("config-catalog-table");
    await expect(table).toBeVisible({ timeout: 20_000 });
    expect(await table.evaluate((el) => el.tagName)).toBe("TABLE");
    const headers = table.getByRole("columnheader");
    // #9655: the bulk-reset selection column leads the table with the select-all checkbox.
    await expect(headers).toHaveCount(9);
    await expect(headers.nth(0).getByTestId("config-select-all")).toBeVisible();
    await expect(headers.nth(1)).toContainText("Key");
    await expect(headers.nth(2)).toContainText("Current value");
    await expect(headers.nth(6)).toContainText("Visibility");
    await expect(headers.nth(8)).toContainText("Modified");
    await expect(page.getByTestId("config-visibility-bindPort")).toContainText("Admin");
    await expect(page.getByTestId("config-visibility-consoleColumns")).toContainText(
      "Developer",
    );
    await expect(page.getByTestId("config-restart-bindPort")).toContainText(
      "Restart required",
    );

    // Keyboard row selection: focus the inspect button and activate with Enter.
    await page.getByTestId("config-inspect-bindPort").focus();
    await expect(page.getByTestId("config-inspect-bindPort")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("config-detail")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("config-detail")).toContainText("bindPort");

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9127-config-catalog.png",
      ),
    });
    assertQuietConsole(consoleErrors);
  });


  test("Designer-only caller sees DEVELOPER keys only and cannot probe ADMIN keys (#9119)", async ({
    page,
    request,
  }) => {
    // Live RBAC proof (#9067 visibility, #9119 auth keys): a throwaway user holding only
    // the Designer role lists DEVELOPER entries only, and probing the new ADMIN
    // auth/security keys by name is indistinguishable from an unknown key (404).
    // PSUser validation: 4-20 alphanumeric characters (run3 server message).
    const designerName = `p9119d${Date.now() % 100000}`;
    const designerPassword = "Perc9119!DesignerXyz";
    // PSUserService REST (bean "user" + @Path("/user/create")) is the create path that
    // actually persists the password; the /services/users PUT adaptor never copies it.
    const createUrl = `${BASE_URL}/Rhythmyx/services/user/user/create`;
    const deleteUrl = `${BASE_URL}/Rhythmyx/services/user/user/delete/${designerName}`;
    const catalogUrl = `${BASE_URL}/Rhythmyx/services/configcatalog`;
    try {
      const create = await request.post(createUrl, {
        headers: adminBasicAuthHeaders(),
        // CXF/JAXB expects the User root element wrapper, not a bare object.
        data: {
          User: {
            name: designerName,
            password: designerPassword,
            email: `${designerName}@example.com`,
            roles: ["Designer"],
          },
        },
      });
      expect(
        create.ok(),
        `create designer user failed: ${create.status()} ${await create.text()}`,
      ).toBeTruthy();

      // Session auth as the Designer user: basic auth is not honored for non-Admin
      // users by the REST auth filter, so log in via the UI helper and reuse the
      // session cookies through page.request. Designer *session* catalog reads are
      // admitted by PSRestApiAuthFilter (#9214) and RBAC/visibility-filtered by the
      // adaptor; before that exemption this GET returned the HTML 404 error page.
      await login(page, designerName, designerPassword);
      const list = await page.request.get(catalogUrl);
      const listText = await list.text();
      expect(
        list.ok(),
        `designer catalog list failed: ${list.status()} ${listText.slice(0, 200)}`,
      ).toBeTruthy();
      const body = JSON.parse(listText);
      const entries = Array.isArray(body)
        ? body
        : (Object.values(body).find((v) => Array.isArray(v)) ?? []);
      expect(entries.length).toBeGreaterThan(0);
      for (const entry of entries) {
        expect(entry.visibility).toBe("DEVELOPER");
      }
      expect(entries.some((e) => e.key === "consoleColumns")).toBeTruthy();
      expect(entries.some((e) => e.key === "auth.mfa.mode")).toBeFalsy();
      expect(entries.some((e) => e.key === "requireXFrameOptions")).toBeFalsy();

      for (const adminKey of [
        "auth.mfa.mode",
        "auth.mail.from",
        "auth.sso.breakGlassLocalAdminEnabled",
        "requireXFrameOptions",
      ]) {
        const probe = await page.request.get(`${catalogUrl}/${adminKey}`);
        expect(probe.status(), `probe ${adminKey}`).toBe(404);
      }
    } finally {
      // End the Designer session before deleting its user: deleting a user whose
      // session is still live makes follow-up session lookups log
      // "ERROR [Security] User not found" in server.log, which qa-health rejects.
      await page
        .goto(`${BASE_URL}/logout`, { timeout: 10_000 })
        .catch(() => undefined);
      await page.context().clearCookies();
      await request.delete(deleteUrl, { headers: adminBasicAuthHeaders() });
    }
  });

  test("Designer caller sees read-only Configuration Catalog UI and facets canEdit=false (#9653)", async ({
    page,
    request,
  }) => {
    const consoleErrors = watchConsole(page);
    const designerName = `p9653d${Date.now() % 100000}`;
    const designerPassword = "Perc9653!DesignerXyz";
    const createUrl = `${BASE_URL}/Rhythmyx/services/user/user/create`;
    const deleteUrl = `${BASE_URL}/Rhythmyx/services/user/user/delete/${designerName}`;
    const catalogUrl = `${BASE_URL}/Rhythmyx/services/configcatalog`;
    const unwrapFacets = (body) =>
      body.ConfigurationCatalogFacets ?? body.configurationCatalogFacets ?? body;
    try {
      // Acceptance 1 (Admin side): facets report canEdit=true for an Admin caller.
      const adminFacetsResp = await request.get(`${catalogUrl}/facets`, {
        headers: adminBasicAuthHeaders(),
      });
      expect(
        adminFacetsResp.ok(),
        `admin facets failed: ${adminFacetsResp.status()} ${await adminFacetsResp.text()}`,
      ).toBeTruthy();
      expect(unwrapFacets(await adminFacetsResp.json()).canEdit).toBe(true);

      const create = await request.post(createUrl, {
        headers: adminBasicAuthHeaders(),
        data: {
          User: {
            name: designerName,
            password: designerPassword,
            email: `${designerName}@example.com`,
            roles: ["Designer"],
          },
        },
      });
      expect(
        create.ok(),
        `create designer user failed: ${create.status()} ${await create.text()}`,
      ).toBeTruthy();

      await login(page, designerName, designerPassword);

      // Acceptance 1 (Designer side): facets report canEdit=false for the Designer session.
      const designerFacetsResp = await page.request.get(`${catalogUrl}/facets`);
      expect(
        designerFacetsResp.ok(),
        `designer facets failed: ${designerFacetsResp.status()} ${await designerFacetsResp.text()}`,
      ).toBeTruthy();
      expect(unwrapFacets(await designerFacetsResp.json()).canEdit).toBe(false);

      // Acceptance 2: Designer sees the Configuration Catalog read-only UI.
      await page.goto(adminConfigurationUrl(), { waitUntil: "domcontentloaded" });
      await expect(page.getByTestId("perc-spa-app")).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId("perc-admin-shell")).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId("perc-configuration-section")).toBeVisible({
        timeout: 20_000,
      });
      await settleConfigurationCatalogNetwork(page);

      // Only the Configuration tab is offered to Designer callers.
      await expect(page.getByTestId("tab-configuration")).toBeVisible();
      await expect(page.getByTestId("tab-users")).toHaveCount(0);
      await expect(page.getByTestId("tab-tools")).toHaveCount(0);
      // Read-only banner, no ADMIN visibility option, no Admin-only Import/Audit actions.
      await expect(page.getByTestId("config-readonly-banner")).toBeVisible();
      await expect(page.locator('#perc-config-visibility option[value="ADMIN"]')).toHaveCount(0);
      await expect(page.locator('#perc-config-visibility option[value="DEVELOPER"]')).toHaveCount(
        1,
      );
      await expect(page.getByTestId("config-import-button")).toHaveCount(0);
      await expect(page.getByTestId("config-audit-button")).toHaveCount(0);

      // Inspecting a Developer-visible key shows disabled edit/rollback/reset/history controls.
      await expect(page.getByTestId("config-inspect-consoleColumns")).toBeVisible({
        timeout: 20_000,
      });
      await page.getByTestId("config-inspect-consoleColumns").click();
      await expect(page.getByTestId("config-detail")).toBeVisible({ timeout: 20_000 });
      await expect(page.getByTestId("config-edit-input")).toBeDisabled();
      await expect(page.getByTestId("config-save-button")).toBeDisabled();
      await expect(page.getByTestId("config-rollback-button")).toBeDisabled();
      await expect(page.getByTestId("config-reset-button")).toBeDisabled();
      await expect(page.getByTestId("config-history-button")).toBeDisabled();

      await page.screenshot({
        path: path.join(
          __dirname,
          "..",
          "test-results",
          "live-proof-9653-designer-readonly.png",
        ),
      });
      assertQuietConsole(consoleErrors);
    } finally {
      await page
        .goto(`${BASE_URL}/logout`, { timeout: 10_000 })
        .catch(() => undefined);
      await page.context().clearCookies();
      await request.delete(deleteUrl, { headers: adminBasicAuthHeaders() });
    }
  });

  test("Admin can inspect backup history diffs and roll back to a specific snapshot (#9121)", async ({
    page,
  }) => {
    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    // responseCloseDelay is a live-reload integer key (catalog minimum 10) — safe to edit
    // on the QA cell. Two saves create two snapshots: before-first (initial) and
    // before-second (first edited). Targeted rollback must restore the initial snapshot,
    // with a safety snapshot of the pre-rollback value appearing in the refreshed history.
    await page.getByTestId("config-search-input").fill("responseCloseDelay");
    await page.getByTestId("config-refresh").click();
    await expect(page.getByTestId("config-row-responseCloseDelay")).toBeVisible({
      timeout: 20_000,
    });
    await page.getByTestId("config-inspect-responseCloseDelay").click();
    await expect(page.getByTestId("config-detail")).toBeVisible({ timeout: 20_000 });

    const initial = await page.getByTestId("config-edit-input").inputValue();
    const choices = ["25", "30", "35"].filter((v) => v !== initial);
    const [firstEdited, secondEdited] = choices;

    try {
      await page.getByTestId("config-edit-input").fill(firstEdited);
      await page.getByTestId("config-save-button").click();
      await expect(page.getByTestId("config-detail-current")).toContainText(firstEdited, {
        timeout: 20_000,
      });

      await page.getByTestId("config-edit-input").fill(secondEdited);
      await page.getByTestId("config-save-button").click();
      await expect(page.getByTestId("config-detail-current")).toContainText(secondEdited, {
        timeout: 20_000,
      });

      await page.getByTestId("config-history-button").click();
      const historyTable = page.getByTestId("config-history-table");
      await expect(historyTable).toBeVisible({ timeout: 20_000 });
      await expect(historyTable).toContainText(initial);
      await expect(historyTable).toContainText(firstEdited);
      // Migrated to SimpleCatalogTable (#9374): named table + scoped columns.
      await expect(historyTable).toHaveAttribute(
        "aria-labelledby",
        "config-history-heading",
      );
      expect(await historyTable.locator('thead th[scope="col"]').count()).toBe(6);

      // Identify the pre-first-edit snapshot through the masked history API itself.
      const debug = await page.evaluate(
        async ({ baseUrl, initialValue }) => {
          const meta = (name) =>
            document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
          const token =
            (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) || meta("_csrf") || "";
          const headers = { Accept: "application/json" };
          if (token) {
            headers[meta("_csrf_header") || "OWASP-CSRFTOKEN"] = token;
          }
          const response = await fetch(
            `${baseUrl}/Rhythmyx/services/configcatalog/responseCloseDelay/history`,
            { headers },
          );
          const body = JSON.parse(await response.text());
          const findEntries = (payload) => {
            if (Array.isArray(payload)) {
              return payload;
            }
            if (payload && typeof payload === "object") {
              for (const value of Object.values(payload)) {
                if (Array.isArray(value)) {
                  return value;
                }
              }
              const single =
                payload.ConfigurationCatalogHistoryEntry ||
                payload.configurationCatalogHistoryEntry;
              if (single && typeof single === "object") {
                return [single];
              }
            }
            return [];
          };
          const entries = findEntries(body);
          return {
            status: response.status,
            keys:
              body && typeof body === "object" && !Array.isArray(body) ? Object.keys(body) : [],
            backupValues: entries.map((e) => String(e.backupValue)),
            target:
              entries.find((e) => String(e.backupValue) === initialValue) || null,
          };
        },
        { baseUrl: BASE_URL, initialValue: initial },
      );
      expect(debug.status, JSON.stringify(debug)).toBe(200);
      const target = debug.target;
      expect(target?.backupId, "a snapshot holding the initial value must exist").toBeTruthy();

      await page.getByTestId(`config-history-rollback-${target.backupId}`).click();
      // #9702: targeted rollback also requires the affected-keys confirmation first.
      await expect(page.getByTestId("config-rollback-confirm")).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.getByTestId("config-rollback-diff-table")).toContainText(
        "responseCloseDelay",
      );
      await page.getByTestId("config-rollback-confirm-ok").click();
      await expect(page.getByTestId("config-detail-current")).toContainText(initial, {
        timeout: 20_000,
      });
      // The refreshed history proves the safety backup: the pre-rollback value is now
      // itself a restorable snapshot.
      await expect(page.getByTestId("config-history-table")).toContainText(secondEdited, {
        timeout: 20_000,
      });

      await page.screenshot({
        path: path.join(
          __dirname,
          "..",
          "test-results",
          "live-proof-9121-config-history.png",
        ),
      });
    } finally {
      // Failure-safe restore (#9121 review): any assertion/request failure above
      // must not leave responseCloseDelay changed on the shared QA cell. Restore
      // the captured initial value via the typed-write API, best-effort, so the
      // original failure (if any) still surfaces instead of being masked here.
      try {
        await page.evaluate(
          async ({ baseUrl, initialValue }) => {
            const meta = (name) =>
              document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
            const token =
              (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) || meta("_csrf") || "";
            const headers = { Accept: "application/json", "Content-Type": "application/json" };
            if (token) {
              headers[meta("_csrf_header") || "OWASP-CSRFTOKEN"] = token;
            }
            await fetch(`${baseUrl}/Rhythmyx/services/configcatalog/responseCloseDelay`, {
              method: "PUT",
              headers,
              body: JSON.stringify({ ConfigurationValueUpdate: { value: initialValue } }),
            });
          },
          { baseUrl: BASE_URL, initialValue: initial },
        );
      } catch {
        // Best-effort cleanup only: swallow restore failures so the original
        // test outcome (pass or failure) is never masked by this finally block.
      }
    }
  });

  test("Admin compares two backup snapshots and downloads a redacted snapshot (#9796)", async ({
    page,
  }) => {
    const consoleErrors = watchConsole(page);
    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    // responseCloseDelay is a live-reload integer key — safe to edit on the QA cell. Two saves
    // create two snapshots (before-first = initial, before-second = first edited); comparing
    // them must show initial beside first-edited (neither side is the live second-edited value).
    await page.getByTestId("config-search-input").fill("responseCloseDelay");
    await page.getByTestId("config-refresh").click();
    await expect(page.getByTestId("config-row-responseCloseDelay")).toBeVisible({
      timeout: 20_000,
    });
    await page.getByTestId("config-inspect-responseCloseDelay").click();
    await expect(page.getByTestId("config-detail")).toBeVisible({ timeout: 20_000 });

    const initial = await page.getByTestId("config-edit-input").inputValue();
    const choices = ["25", "30", "35"].filter((v) => v !== initial);
    const [firstEdited, secondEdited] = choices;

    try {
      await page.getByTestId("config-edit-input").fill(firstEdited);
      await page.getByTestId("config-save-button").click();
      await expect(page.getByTestId("config-detail-current")).toContainText(firstEdited, {
        timeout: 20_000,
      });
      await page.getByTestId("config-edit-input").fill(secondEdited);
      await page.getByTestId("config-save-button").click();
      await expect(page.getByTestId("config-detail-current")).toContainText(secondEdited, {
        timeout: 20_000,
      });

      await page.getByTestId("config-history-button").click();
      await expect(page.getByTestId("config-history-table")).toBeVisible({ timeout: 20_000 });

      // Identify the two snapshots through the masked history API itself.
      const snapshots = await page.evaluate(
        async ({ baseUrl, initialValue, firstValue }) => {
          const meta = (name) =>
            document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
          const token =
            (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) || meta("_csrf") || "";
          const headers = { Accept: "application/json" };
          if (token) {
            headers[meta("_csrf_header") || "OWASP-CSRFTOKEN"] = token;
          }
          const response = await fetch(
            `${baseUrl}/Rhythmyx/services/configcatalog/responseCloseDelay/history`,
            { headers },
          );
          const body = JSON.parse(await response.text());
          const findEntries = (payload) => {
            if (Array.isArray(payload)) {
              return payload;
            }
            if (payload && typeof payload === "object") {
              for (const value of Object.values(payload)) {
                if (Array.isArray(value)) {
                  return value;
                }
              }
              const single =
                payload.ConfigurationCatalogHistoryEntry ||
                payload.configurationCatalogHistoryEntry;
              if (single && typeof single === "object") {
                return [single];
              }
            }
            return [];
          };
          const entries = findEntries(body);
          const pick = (backupValue) =>
            entries.find((e) => String(e.backupValue) === backupValue)?.backupId || null;
          return {
            status: response.status,
            fromId: pick(initialValue),
            toId: pick(firstValue),
          };
        },
        { baseUrl: BASE_URL, initialValue: initial, firstValue: firstEdited },
      );
      expect(snapshots.status, JSON.stringify(snapshots)).toBe(200);
      expect(snapshots.fromId, "a snapshot holding the initial value must exist").toBeTruthy();
      expect(
        snapshots.toId,
        "a snapshot holding the first-edited value must exist",
      ).toBeTruthy();

      // UI compare: From = initial snapshot, To = first-edited snapshot.
      await page.getByTestId("config-history-compare-from").selectOption(snapshots.fromId);
      await page.getByTestId("config-history-compare-to").selectOption(snapshots.toId);
      await page.getByTestId("config-history-compare-button").click();
      const compareTable = page.getByTestId("config-history-compare-table");
      await expect(compareTable).toBeVisible({ timeout: 20_000 });
      const compareRow = page.getByTestId("config-history-compare-row-responseCloseDelay");
      await expect(compareRow).toContainText(initial);
      await expect(compareRow).toContainText(firstEdited);
      await expect(compareRow).not.toContainText(secondEdited);

      // UI download: the From snapshot downloads redacted JSON valued as of that snapshot.
      const downloadPromise = page.waitForEvent("download", { timeout: 30_000 });
      await page.getByTestId(`config-history-download-${snapshots.fromId}`).click();
      const download = await downloadPromise;
      expect(download.suggestedFilename()).toBe(
        `configuration-catalog-backup-${snapshots.fromId}.json`,
      );
      const downloadPath = await download.path();
      expect(downloadPath).toBeTruthy();
      const parsed = JSON.parse(fs.readFileSync(downloadPath, "utf8"));
      expect(parsed.backupId).toBe(snapshots.fromId);
      expect(parsed.sourceFile).toBe("server.properties");
      const portEntry = parsed.entries.find((e) => e.key === "responseCloseDelay");
      expect(portEntry?.currentValue).toBe(initial);
      for (const entry of parsed.entries) {
        if (entry.secret) {
          expect(["********", null, undefined]).toContain(entry.currentValue);
        }
      }
      await expect(page.getByTestId("config-history-download-ok")).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.getByTestId("config-history-download-error")).toHaveCount(0);

      await page.screenshot({
        path: path.join(
          __dirname,
          "..",
          "test-results",
          "live-proof-9796-config-backup-compare.png",
        ),
      });

      // API gates: traversal/missing compare ids are 400, unknown ids are 404, and the
      // .properties snapshot export is redacted text valued as of the snapshot.
      const gates = await page.evaluate(
        async ({ baseUrl, fromId, toId, initialValue }) => {
          const meta = (name) =>
            document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
          const token =
            (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) || meta("_csrf") || "";
          const headers = { Accept: "application/json, text/plain" };
          if (token) {
            headers[meta("_csrf_header") || "OWASP-CSRFTOKEN"] = token;
          }
          const compare = (query) =>
            fetch(
              `${baseUrl}/Rhythmyx/services/configcatalog/responseCloseDelay/history/compare?${query}`,
              { headers },
            );
          const traversal = await compare(
            `fromBackupId=${encodeURIComponent("../server.properties.bak.19990101000000000")}&toBackupId=${encodeURIComponent(toId)}`,
          );
          const missing = await compare(
            `fromBackupId=${encodeURIComponent(fromId)}`,
          );
          const unknown = await compare(
            `fromBackupId=${encodeURIComponent(fromId)}&toBackupId=server.properties.bak.19990101000000000`,
          );
          const unknownExport = await fetch(
            `${baseUrl}/Rhythmyx/services/configcatalog/responseCloseDelay/history/server.properties.bak.19990101000000000/export`,
            { headers },
          );
          const propsExport = await fetch(
            `${baseUrl}/Rhythmyx/services/configcatalog/responseCloseDelay/history/${encodeURIComponent(fromId)}/export?format=properties`,
            { headers },
          );
          const propsText = await propsExport.text();
          const bodies = await Promise.all([
            traversal.text(),
            missing.text(),
            unknown.text(),
            unknownExport.text(),
          ]);
          return {
            traversalStatus: traversal.status,
            missingStatus: missing.status,
            unknownStatus: unknown.status,
            unknownExportStatus: unknownExport.status,
            propsStatus: propsExport.status,
            propsText,
            bodyLengths: bodies.map((b) => b.length),
          };
        },
        {
          baseUrl: BASE_URL,
          fromId: snapshots.fromId,
          toId: snapshots.toId,
          initialValue: initial,
        },
      );
      expect(gates.traversalStatus, JSON.stringify(gates)).toBe(400);
      expect(gates.missingStatus).toBe(400);
      expect(gates.unknownStatus).toBe(404);
      expect(gates.unknownExportStatus).toBe(404);
      expect(gates.propsStatus).toBe(200);
      expect(gates.propsText).toContain(`responseCloseDelay=${initial}`);
      assertQuietConsole(consoleErrors);
    } finally {
      // Failure-safe restore: put responseCloseDelay back to its captured initial value.
      try {
        await page.evaluate(
          async ({ baseUrl, initialValue }) => {
            const meta = (name) =>
              document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
            const token =
              (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) || meta("_csrf") || "";
            const headers = { Accept: "application/json", "Content-Type": "application/json" };
            if (token) {
              headers[meta("_csrf_header") || "OWASP-CSRFTOKEN"] = token;
            }
            await fetch(`${baseUrl}/Rhythmyx/services/configcatalog/responseCloseDelay`, {
              method: "PUT",
              headers,
              body: JSON.stringify({ ConfigurationValueUpdate: { value: initialValue } }),
            });
          },
          { baseUrl: BASE_URL, initialValue: initial },
        );
      } catch {
        // Best-effort cleanup only: swallow restore failures so the original
        // test outcome (pass or failure) is never masked by this finally block.
      }
    }
  });

  test("Admin previews/applies a CSV import and picks backup download formats (#9907)", async ({
    page,
  }) => {
    const consoleErrors = watchConsole(page);
    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    // Read the live responseCloseDelay value so the CSV import proposes a real live-reload
    // change (never a restart-required key, so the cell stays clean).
    const readEntry = async (key) => {
      const res = await page.request.get(`${BASE_URL}/Rhythmyx/services/configcatalog/${key}`);
      expect(res.ok()).toBeTruthy();
      const body = await res.json();
      return body.ConfigurationCatalogEntry ?? body;
    };
    const currentDelay = String(
      (await readEntry("responseCloseDelay")).currentValue ?? "10",
    );
    const proposedDelay = currentDelay === "25" ? "30" : "25";

    // 1. API contract: POST text/csv (quoted comma in an ignored description column) returns
    //    the JSON-mode typed rows and never mutates the live value on a dry run.
    const apiDryRun = await page.evaluate(
      async ({ baseUrl, text }) => {
        const meta = (name) =>
          document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
        const token =
          (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) || meta("_csrf") || "";
        const headers = { Accept: "application/json", "Content-Type": "text/csv" };
        if (token) {
          headers[meta("_csrf_header") || "OWASP-CSRFTOKEN"] = token;
        }
        const response = await fetch(
          `${baseUrl}/Rhythmyx/services/configcatalog/import?dryRun=true`,
          { method: "POST", headers, body: text },
        );
        return { status: response.status, body: await response.json() };
      },
      {
        baseUrl: BASE_URL,
        text:
          "key,currentValue,description\r\n" +
          `responseCloseDelay,${proposedDelay},"delay, in ms"\r\n` +
          "auth.mail.password,********,mail password\r\n" +
          "no.such.key,x,unknown\r\n",
      },
    );
    expect(apiDryRun.status).toBe(200);
    const apiResult = apiDryRun.body.ConfigurationCatalogImportResult ?? apiDryRun.body;
    const apiRows = Object.fromEntries((apiResult.rows ?? []).map((r) => [r.key, r.status]));
    expect(apiRows.responseCloseDelay).toBe("CHANGED");
    expect(apiRows["auth.mail.password"]).toBe("SKIPPED_SECRET");
    expect(apiRows["no.such.key"]).toBe("UNKNOWN_KEY");
    expect(String((await readEntry("responseCloseDelay")).currentValue)).toBe(currentDelay);

    // Malformed CSV (duplicate keys) is a clean 400 with nothing written.
    const malformed = await page.evaluate(
      async ({ baseUrl }) => {
        const meta = (name) =>
          document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
        const token =
          (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) || meta("_csrf") || "";
        const headers = { Accept: "application/json", "Content-Type": "text/csv" };
        if (token) {
          headers[meta("_csrf_header") || "OWASP-CSRFTOKEN"] = token;
        }
        const response = await fetch(
          `${baseUrl}/Rhythmyx/services/configcatalog/import?dryRun=true`,
          {
            method: "POST",
            headers,
            body: "key,currentValue\nbindPort,8080\nbindPort,9092\n",
          },
        );
        return response.status;
      },
      { baseUrl: BASE_URL },
    );
    expect(malformed).toBe(400);

    // Round-trip: the live CSV export re-imports as a dry run with the exported row UNCHANGED.
    const exportResponse = await page.request.get(
      `${BASE_URL}/Rhythmyx/services/configcatalog/export?format=csv`,
    );
    expect(exportResponse.ok()).toBeTruthy();
    const exportedCsv = await exportResponse.text();
    expect(exportedCsv).toContain("key,displayName");
    expect(exportedCsv).toContain("responseCloseDelay");
    const roundTrip = await page.evaluate(
      async ({ baseUrl, text }) => {
        const meta = (name) =>
          document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
        const token =
          (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) || meta("_csrf") || "";
        const headers = { Accept: "application/json", "Content-Type": "text/csv" };
        if (token) {
          headers[meta("_csrf_header") || "OWASP-CSRFTOKEN"] = token;
        }
        const response = await fetch(
          `${baseUrl}/Rhythmyx/services/configcatalog/import?dryRun=true`,
          { method: "POST", headers, body: text },
        );
        return { status: response.status, body: await response.json() };
      },
      { baseUrl: BASE_URL, text: exportedCsv },
    );
    expect(roundTrip.status).toBe(200);
    const roundTripResult =
      roundTrip.body.ConfigurationCatalogImportResult ?? roundTrip.body;
    const roundTripRows = Object.fromEntries(
      (roundTripResult.rows ?? []).map((r) => [r.key, r.status]),
    );
    expect(roundTripRows.responseCloseDelay).toBe("UNCHANGED");

    // 2. UI: paste CSV, preview the diff, apply with confirmation.
    await page.getByTestId("config-import-button").click();
    await expect(page.getByTestId("config-import-panel")).toBeVisible();
    await page
      .getByTestId("config-import-textarea")
      .fill(
        "key,currentValue\n" +
          `responseCloseDelay,${proposedDelay}\n` +
          "auth.mail.password,********\n",
      );
    await page.getByTestId("config-import-preview-button").click();
    await expect(page.getByTestId("config-import-status-responseCloseDelay")).toContainText(
      "CHANGED",
      { timeout: 20_000 },
    );
    await expect(page.getByTestId("config-import-status-auth.mail.password")).toContainText(
      "SKIPPED_SECRET",
    );
    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9907-config-csv-import.png",
      ),
    });
    await page.getByTestId("config-import-apply-button").click();
    await expect(page.getByTestId("config-import-confirm-hint")).toBeVisible();
    await page.getByTestId("config-import-confirm-button").click();
    await expect(page.getByTestId("config-import-success")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("config-import-backups")).toContainText(".bak.");
    await page.getByTestId("config-import-close").click();
    expect(String((await readEntry("responseCloseDelay")).currentValue)).toBe(proposedDelay);

    // 3. Backup snapshot format picker: CSV and .properties downloads use the picked format.
    await page.getByTestId("config-search-input").fill("responseCloseDelay");
    await page.getByTestId("config-refresh").click();
    await page.getByTestId("config-inspect-responseCloseDelay").click();
    await expect(page.getByTestId("config-detail")).toBeVisible({ timeout: 20_000 });
    await page.getByTestId("config-history-button").click();
    await expect(page.getByTestId("config-history-table")).toBeVisible({ timeout: 20_000 });
    await page.getByTestId("config-history-download-format").selectOption("csv");
    const snapshotId = await page.evaluate(
      async ({ baseUrl, backupValue }) => {
        const meta = (name) =>
          document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
        const token =
          (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) || meta("_csrf") || "";
        const headers = { Accept: "application/json" };
        if (token) {
          headers[meta("_csrf_header") || "OWASP-CSRFTOKEN"] = token;
        }
        const response = await fetch(
          `${baseUrl}/Rhythmyx/services/configcatalog/responseCloseDelay/history`,
          { headers },
        );
        const body = JSON.parse(await response.text());
        const entries = Array.isArray(body)
          ? body
          : (Object.values(body).find((v) => Array.isArray(v)) ?? []);
        return (
          entries.find((e) => String(e.backupValue) === backupValue)?.backupId || null
        );
      },
      { baseUrl: BASE_URL, backupValue: currentDelay },
    );
    expect(snapshotId, "a snapshot holding the pre-import value must exist").toBeTruthy();

    const csvDownloadPromise = page.waitForEvent("download", { timeout: 30_000 });
    await page.getByTestId(`config-history-download-${snapshotId}`).click();
    const csvDownload = await csvDownloadPromise;
    expect(csvDownload.suggestedFilename()).toBe(
      `configuration-catalog-backup-${snapshotId}.csv`,
    );
    const csvText = fs.readFileSync(await csvDownload.path(), "utf8");
    expect(csvText).toContain("key,displayName");
    expect(csvText).toContain("responseCloseDelay");
    await expect(page.getByTestId("config-history-download-ok")).toBeVisible({
      timeout: 20_000,
    });

    await page.getByTestId("config-history-download-format").selectOption("properties");
    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9907-backup-format-picker.png",
      ),
    });
    const propsDownloadPromise = page.waitForEvent("download", { timeout: 30_000 });
    await page.getByTestId(`config-history-download-${snapshotId}`).click();
    const propsDownload = await propsDownloadPromise;
    expect(propsDownload.suggestedFilename()).toBe(
      `configuration-catalog-backup-${snapshotId}.properties`,
    );
    const propsText = fs.readFileSync(await propsDownload.path(), "utf8");
    expect(propsText).toContain(`responseCloseDelay=${currentDelay}`);

    // 4. Restore the cell by rolling back the import backup from the UI.
    await page.getByTestId("config-rollback-button").click();
    await expect(page.getByTestId("config-rollback-confirm")).toBeVisible({
      timeout: 20_000,
    });
    await page.getByTestId("config-rollback-confirm-ok").click();
    await expect(page.getByTestId("config-edit-success")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("config-edit-input")).toHaveValue(currentDelay, {
      timeout: 20_000,
    });
    await settleConfigurationCatalogNetwork(page);
    assertQuietConsole(consoleErrors);
  });

  test("history diffs for secret entries render masked only (#9121)", async ({ page }) => {
    // Deterministic intercept: feed raw secret values on the wire — the client must
    // re-mask them (defense in depth) so they can never render in the diff drawer.
    const rawCurrent = "raw-history-current-secret-9121";
    const rawBackup = "raw-history-backup-secret-9121";
    const consoleErrors = watchConsole(page);
    await page.route("**/configcatalog**", async (route) => {
      // Server-driven facets (#9482): serve the facets payload before any list/detail branch.
      if (route.request().url().includes("/configcatalog/facets")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(FACETS_PAYLOAD),
        });
      }
      if (route.request().method() !== "GET") {
        return route.continue();
      }
      const url = route.request().url();
      const payload = url.includes("/history")
        ? [
            {
              key: "auth.mail.password",
              sourceFile: "server.properties",
              backupId: "server.properties.bak.20260101000000000",
              timestamp: "2026-01-01T00:00:00Z",
              currentValue: rawCurrent,
              backupValue: rawBackup,
              changed: true,
              secret: true,
              restartRequired: true,
            },
          ]
        : url.includes("/configcatalog/auth.mail.password")
          ? SECRET_ENTRY
          : [{ ...PORT_ENTRY }, { ...SECRET_ENTRY }];
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(payload),
      });
    });

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);
    await page.getByTestId("config-inspect-auth.mail.password").click();
    await expect(page.getByTestId("config-detail")).toBeVisible({ timeout: 20_000 });

    await page.getByTestId("config-history-button").click();
    await expect(page.getByTestId("config-history-table")).toBeVisible({ timeout: 20_000 });
    await expect(
      page.getByTestId(
        "config-history-current-server.properties.bak.20260101000000000",
      ),
    ).toContainText("********");
    await expect(
      page.getByTestId(
        "config-history-backup-server.properties.bak.20260101000000000",
      ),
    ).toContainText("********");
    await expect(page.getByTestId("perc-configuration-section")).not.toContainText(rawCurrent);
    await expect(page.getByTestId("perc-configuration-section")).not.toContainText(rawBackup);
    assertQuietConsole(consoleErrors);
  });

  test("live history API rejects traversal backupIds and unknown snapshots (#9121)", async ({
    page,
  }) => {
    await loginAsAdmin(page);
    await gotoConfigurationCatalogShell(page);

    const result = await page.evaluate(async (baseUrl) => {
      const meta = (name) =>
        document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
      const token =
        (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) || meta("_csrf") || "";
      // No Content-Type on these no-body POSTs (mirrors the WebUI client): an entity
      // Content-Type with an empty body is a client error before the resource runs.
      const headers = { Accept: "application/json" };
      if (token) {
        headers[meta("_csrf_header") || "OWASP-CSRFTOKEN"] = token;
      }
      const historyResponse = await fetch(
        `${baseUrl}/Rhythmyx/services/configcatalog/bindPort/history`,
        { headers },
      );
      const traversalId = encodeURIComponent("../server.properties.bak.19990101000000000");
      const traversalResponse = await fetch(
        `${baseUrl}/Rhythmyx/services/configcatalog/bindPort/rollback?backupId=${traversalId}`,
        { method: "POST", headers },
      );
      const unknownResponse = await fetch(
        `${baseUrl}/Rhythmyx/services/configcatalog/bindPort/rollback?backupId=server.properties.bak.19990101000000000`,
        { method: "POST", headers },
      );
      const unknownKeyResponse = await fetch(
        `${baseUrl}/Rhythmyx/services/configcatalog/no.such.key/history`,
        { headers },
      );
      // Drain every response body before returning: closing the page with an
      // unread 200 ArrayList history body in flight aborts the server write and
      // logs a spurious CXF `Problem with writing the data` ERROR (#9459).
      const statuses = {
        historyStatus: historyResponse.status,
        traversalStatus: traversalResponse.status,
        unknownStatus: unknownResponse.status,
        unknownKeyStatus: unknownKeyResponse.status,
      };
      await Promise.all([
        historyResponse.text(),
        traversalResponse.text(),
        unknownResponse.text(),
        unknownKeyResponse.text(),
      ]);
      return statuses;
    }, BASE_URL);

    expect(result.historyStatus).toBe(200);
    expect(result.traversalStatus).toBe(400);
    expect(result.unknownStatus).toBe(404);
    expect(result.unknownKeyStatus).toBe(404);
  });

  test("non-Admin history request is rejected (#9121)", async ({ page }) => {
    await loginAsEditor(page);
    await gotoConfigurationCatalogShell(page);
    const result = await page.evaluate(async (baseUrl) => {
      const meta = (name) =>
        document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
      const token =
        (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) || meta("_csrf") || "";
      const headers = { Accept: "application/json" };
      if (token) {
        headers[meta("_csrf_header") || "OWASP-CSRFTOKEN"] = token;
      }
      const response = await fetch(
        `${baseUrl}/Rhythmyx/services/configcatalog/bindPort/history`,
        { headers },
      );
      return { status: response.status };
    }, BASE_URL);
    // History is Admin-only in the adaptor (403); the platform REST filter may also
    // deny non-Admin callers earlier (404) — either way it can never return snapshots.
    expect([403, 404]).toContain(result.status);
  });

  test("Admin reviews durable masked change audit history with filters (#9190)", async ({
    page,
  }) => {
    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    // Make a real live-reload change (responseCloseDelay integer, catalog minimum 10) so the
    // durable audit trail gets a fresh entry, then restore it in the finally block.
    const change = await page.evaluate(async (baseUrl) => {
      const meta = (name) =>
        document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
      const token =
        (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) || meta("_csrf") || "";
      const baseHeaders = { Accept: "application/json" };
      if (token) {
        baseHeaders[meta("_csrf_header") || "OWASP-CSRFTOKEN"] = token;
      }
      const unwrap = (body) => body.ConfigurationCatalogEntry || body;
      const getResponse = await fetch(
        `${baseUrl}/Rhythmyx/services/configcatalog/responseCloseDelay`,
        { headers: baseHeaders },
      );
      const initial = String(unwrap(JSON.parse(await getResponse.text())).currentValue);
      const next =
        ["20", "25", "30", "35", "40"].find((v) => v !== initial) || "25";
      const putResponse = await fetch(
        `${baseUrl}/Rhythmyx/services/configcatalog/responseCloseDelay`,
        {
          method: "PUT",
          headers: { ...baseHeaders, "Content-Type": "application/json" },
          body: JSON.stringify({ ConfigurationValueUpdate: { value: next } }),
        },
      );
      return { initial, edited: next, putStatus: putResponse.status };
    }, BASE_URL);
    expect(change.putStatus).toBe(200);

    try {
      await page.getByTestId("config-audit-button").click();
      await expect(page.getByTestId("config-audit-panel")).toBeVisible({
        timeout: 20_000,
      });
      await page.getByTestId("config-audit-filter-key").fill("responseCloseDelay");
      await page.getByTestId("config-audit-apply").click();
      await expect(page.getByTestId("config-audit-table")).toBeVisible({
        timeout: 20_000,
      });
      await expect(
        page.getByTestId("config-audit-row-responseCloseDelay-0"),
      ).toContainText("UPDATE");
      await expect(
        page.getByTestId("config-audit-before-responseCloseDelay-0"),
      ).toContainText(change.initial);
      await expect(
        page.getByTestId("config-audit-after-responseCloseDelay-0"),
      ).toContainText(change.edited);
      await expect(page.getByTestId("config-audit-summary")).toContainText("of");

      const api = await page.evaluate(async (baseUrl) => {
        const headers = { Accept: "application/json" };
        const ok = await fetch(
          `${baseUrl}/Rhythmyx/services/configcatalog/audit?key=responseCloseDelay&limit=1`,
          { headers },
        );
        const bad = await fetch(
          `${baseUrl}/Rhythmyx/services/configcatalog/audit?since=not-a-date`,
          { headers },
        );
        return { okStatus: ok.status, badStatus: bad.status, okBody: await ok.text() };
      }, BASE_URL);
      expect(api.okStatus).toBe(200);
      expect(api.badStatus).toBe(400);
      expect(api.okBody).toContain("responseCloseDelay");

      await page.screenshot({
        path: path.join(
          __dirname,
          "..",
          "test-results",
          "live-proof-9190-config-audit.png",
        ),
      });
    } finally {
      // Best-effort restore so a failure never leaves responseCloseDelay changed on the cell.
      try {
        await page.evaluate(
          async ({ baseUrl, initial }) => {
            const meta = (name) =>
              document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
            const token =
              (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) || meta("_csrf") || "";
            const headers = { Accept: "application/json", "Content-Type": "application/json" };
            if (token) {
              headers[meta("_csrf_header") || "OWASP-CSRFTOKEN"] = token;
            }
            await fetch(
              `${baseUrl}/Rhythmyx/services/configcatalog/responseCloseDelay`,
              {
                method: "PUT",
                headers,
                body: JSON.stringify({ ConfigurationValueUpdate: { value: initial } }),
              },
            );
          },
          { baseUrl: BASE_URL, initial: change.initial },
        );
      } catch {
        // Restore failures must not mask the original test outcome.
      }
    }
  });

  test("Admin filters audit history by action and exports redacted CSV/JSON (#9269)", async ({
    page,
  }) => {
    const consoleErrors = watchConsole(page);
    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    // Make a real live-reload change so the durable audit trail has a fresh UPDATE to export,
    // then restore it in the finally block (same pattern as the #9190 live audit test).
    const change = await page.evaluate(async (baseUrl) => {
      const meta = (name) =>
        document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
      const token =
        (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) || meta("_csrf") || "";
      const baseHeaders = { Accept: "application/json" };
      if (token) {
        baseHeaders[meta("_csrf_header") || "OWASP-CSRFTOKEN"] = token;
      }
      const unwrap = (body) => body.ConfigurationCatalogEntry || body;
      const getResponse = await fetch(
        `${baseUrl}/Rhythmyx/services/configcatalog/responseCloseDelay`,
        { headers: baseHeaders },
      );
      const initial = String(unwrap(JSON.parse(await getResponse.text())).currentValue);
      const next = ["20", "25", "30", "35", "40"].find((v) => v !== initial) || "25";
      const putResponse = await fetch(
        `${baseUrl}/Rhythmyx/services/configcatalog/responseCloseDelay`,
        {
          method: "PUT",
          headers: { ...baseHeaders, "Content-Type": "application/json" },
          body: JSON.stringify({ ConfigurationValueUpdate: { value: next } }),
        },
      );
      return { initial, edited: next, putStatus: putResponse.status };
    }, BASE_URL);
    expect(change.putStatus).toBe(200);

    try {
      await page.getByTestId("config-audit-button").click();
      await expect(page.getByTestId("config-audit-panel")).toBeVisible({
        timeout: 20_000,
      });

      // Action filter: UPDATE shows the fresh change; the applied snapshot drives the export.
      await page.getByTestId("config-audit-filter-action").selectOption("UPDATE");
      await page.getByTestId("config-audit-apply").click();
      await expect(
        page.getByTestId("config-audit-row-responseCloseDelay-0"),
      ).toBeVisible({ timeout: 20_000 });
      await expect(
        page.getByTestId("config-audit-row-responseCloseDelay-0"),
      ).toContainText("UPDATE");

      // API contract: action filter + 400 on unknown action/format, attachment downloads.
      const rollbackOnly = await page.request.get(
        `${BASE_URL}/Rhythmyx/services/configcatalog/audit?key=responseCloseDelay&action=ROLLBACK`,
      );
      expect(rollbackOnly.ok()).toBeTruthy();
      const rollbackBody = await rollbackOnly.json();
      const rollbackEntries = auditEntriesOf(rollbackBody);
      // The shared cell may carry earlier rollbacks of this key; the filter contract is that
      // every returned row is a ROLLBACK (never the fresh UPDATE). Entry count is
      // cell-history dependent (0 on a fresh cell), so no minimum-count assertion here;
      // auditEntriesOf normalizes the mapped-JSON singleton/empty shapes (#9753).
      for (const row of rollbackEntries) {
        expect(row.action).toBe("ROLLBACK");
      }

      const badAction = await page.request.get(
        `${BASE_URL}/Rhythmyx/services/configcatalog/audit?key=responseCloseDelay&action=DELETE`,
      );
      expect(badAction.status()).toBe(400);

      const badFormat = await page.request.get(
        `${BASE_URL}/Rhythmyx/services/configcatalog/audit/export?format=xml&key=responseCloseDelay`,
      );
      expect(badFormat.status()).toBe(400);

      const csvResponse = await page.request.get(
        `${BASE_URL}/Rhythmyx/services/configcatalog/audit/export?format=csv&key=responseCloseDelay&action=UPDATE`,
      );
      expect(csvResponse.ok()).toBeTruthy();
      expect(csvResponse.headers()["content-disposition"]).toContain(
        "configuration-catalog-audit-export.csv",
      );
      expect(csvResponse.headers()["cache-control"]).toContain("no-store");
      const csvText = await csvResponse.text();
      expect(csvText.startsWith("timestamp,key,action,actor,sourceFile,")).toBe(true);
      expect(csvText).toContain("responseCloseDelay");
      expect(csvText).toContain("UPDATE");

      const jsonResponse = await page.request.get(
        `${BASE_URL}/Rhythmyx/services/configcatalog/audit/export?format=json&key=responseCloseDelay&action=UPDATE`,
      );
      expect(jsonResponse.ok()).toBeTruthy();
      expect(jsonResponse.headers()["content-type"]).toContain("application/json");
      const jsonRows = await jsonResponse.json();
      expect(Array.isArray(jsonRows)).toBe(true);
      expect(jsonRows.length).toBeGreaterThan(0);
      for (const row of jsonRows) {
        expect(row.key).toBe("responseCloseDelay");
        expect(row.action).toBe("UPDATE");
      }

      // UI path: Export JSON downloads the applied-filter (UPDATE) set as a JSON array.
      const jsonDownloadPromise = page.waitForEvent("download", { timeout: 30_000 });
      await page.getByTestId("config-audit-export-json").click();
      const jsonDownload = await jsonDownloadPromise;
      expect(jsonDownload.suggestedFilename()).toBe(
        "configuration-catalog-audit-export.json",
      );
      const jsonPath = await jsonDownload.path();
      expect(jsonPath).toBeTruthy();
      const downloadedRows = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
      expect(Array.isArray(downloadedRows)).toBe(true);
      expect(downloadedRows.length).toBeGreaterThan(0);
      for (const row of downloadedRows) {
        expect(row.action).toBe("UPDATE");
      }
      await expect(page.getByTestId("config-audit-export-success")).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.getByTestId("config-audit-export-success")).toContainText("entries");
      await expect(page.getByTestId("config-audit-export-error")).toHaveCount(0);

      // UI path: Export CSV downloads the same applied-filter set with the CSV header row.
      const csvDownloadPromise = page.waitForEvent("download", { timeout: 30_000 });
      await page.getByTestId("config-audit-export-csv").click();
      const csvDownload = await csvDownloadPromise;
      expect(csvDownload.suggestedFilename()).toBe(
        "configuration-catalog-audit-export.csv",
      );
      const csvPath = await csvDownload.path();
      expect(csvPath).toBeTruthy();
      const downloadedCsv = fs.readFileSync(csvPath, "utf8");
      expect(downloadedCsv.startsWith("timestamp,key,action,actor,sourceFile,")).toBe(true);
      expect(downloadedCsv).toContain("responseCloseDelay");

      await page.screenshot({
        path: path.join(
          __dirname,
          "..",
          "test-results",
          "live-proof-9269-config-audit-export.png",
        ),
      });
      assertQuietConsole(consoleErrors);
    } finally {
      // Best-effort restore so a failure never leaves responseCloseDelay changed on the cell.
      try {
        await page.evaluate(
          async ({ baseUrl, initial }) => {
            const meta = (name) =>
              document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
            const token =
              (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) || meta("_csrf") || "";
            const headers = { Accept: "application/json", "Content-Type": "application/json" };
            if (token) {
              headers[meta("_csrf_header") || "OWASP-CSRFTOKEN"] = token;
            }
            await fetch(`${baseUrl}/Rhythmyx/services/configcatalog/responseCloseDelay`, {
              method: "PUT",
              headers,
              body: JSON.stringify({ ConfigurationValueUpdate: { value: initial } }),
            });
          },
          { baseUrl: BASE_URL, initial: change.initial },
        );
      } catch {
        // Restore failures must not mask the original test outcome.
      }
    }
  });

  test("Admin sees audit retention health and Clear filters resets the panel (#9839)", async ({
    page,
  }) => {
    const consoleErrors = watchConsole(page);
    await loginAsAdmin(page);
    await openConfigurationCatalog(page);
    await page.getByTestId("config-audit-button").click();
    await expect(page.getByTestId("config-audit-panel")).toBeVisible({ timeout: 20_000 });

    // Retention health summary renders from GET /audit/stats (counts only, no values).
    await expect(page.getByTestId("config-audit-retention")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("config-audit-retention")).toContainText("entries retained");
    const statsResponse = await page.request.get(
      `${BASE_URL}/Rhythmyx/services/configcatalog/audit/stats`,
    );
    expect(statsResponse.ok()).toBeTruthy();
    const statsBody = await statsResponse.json();
    const stats = statsBody.ConfigurationCatalogAuditStats || statsBody;
    expect(typeof stats.retainedCount).toBe("number");
    expect(stats.maxEntries).toBeGreaterThan(0);
    expect(typeof stats.prunedCount).toBe("number");
    expect(typeof stats.pruningOccurred).toBe("boolean");
    // The banner must agree with the API snapshot (same retained count).
    await expect(page.getByTestId("config-audit-retention")).toContainText(
      String(stats.retainedCount),
    );

    // Apply a no-match filter, then Clear filters must reset draft + applied and reload.
    await page.getByTestId("config-audit-filter-key").fill("noSuchKey9839");
    await page.getByTestId("config-audit-apply").click();
    await expect(page.getByTestId("config-audit-empty")).toBeVisible({ timeout: 20_000 });

    await page.getByTestId("config-audit-clear-filters").click();
    await expect(page.getByTestId("config-audit-filter-key")).toHaveValue("");
    // Unfiltered reload settles: either the empty state (fresh cell) or the table/summary.
    await expect
      .poll(
        async () => {
          const empty = (await page.getByTestId("config-audit-empty").count()) > 0;
          const table = (await page.getByTestId("config-audit-table").count()) > 0;
          return empty || table;
        },
        { timeout: 20_000 },
      )
      .toBe(true);
    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9839-config-audit-retention.png",
      ),
    });
    assertQuietConsole(consoleErrors);
  });

  test("audit export failure surfaces inline with no success line (#9269)", async ({ page }) => {
    await page.route("**/configcatalog/audit/export**", async (route) => {
      return route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ message: "Audit export exploded on the server" }),
      });
    });

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);
    await page.getByTestId("config-audit-button").click();
    await expect(page.getByTestId("config-audit-panel")).toBeVisible({
      timeout: 20_000,
    });
    await page.getByTestId("config-audit-export-csv").click();
    await expect(page.getByTestId("config-audit-export-error")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-audit-export-error")).toContainText(
      "Audit export exploded on the server",
    );
    await expect(page.getByTestId("config-audit-export-success")).toHaveCount(0);
    await expect(page.getByTestId("config-audit-export-csv")).toBeEnabled();
    await expect(page.getByTestId("config-catalog-table")).toBeVisible();
  });

  test("audit history paginates and renders masked before/after values (#9190)", async ({
    page,
  }) => {
    const consoleErrors = watchConsole(page);
    const auditRequests = [];
    await page.route("**/configcatalog/audit**", async (route) => {
      const url = route.request().url();
      auditRequests.push(url);
      const offset = Number(new URL(url).searchParams.get("offset") || "0");
      const entries =
        offset >= 25
          ? [
              {
                key: "auth.mail.host",
                action: "IMPORT",
                actor: "adminUser",
                timestamp: "2026-01-02T00:00:00Z",
                sourceFile: "server.properties",
                oldValueMasked: "smtp.old.example.com",
                newValueMasked: "smtp.new.example.com",
                restartRequired: false,
              },
            ]
          : [
              {
                key: "auth.mail.password",
                action: "UPDATE",
                actor: "adminUser",
                timestamp: "2026-01-01T00:00:00Z",
                sourceFile: "server.properties",
                oldValueMasked: "********",
                newValueMasked: "********",
                restartRequired: true,
              },
            ];
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ConfigurationCatalogAuditPage: { entries, total: 26, offset, limit: 25 },
        }),
      });
    });

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);
    await page.getByTestId("config-audit-button").click();
    await expect(page.getByTestId("config-audit-table")).toBeVisible({
      timeout: 20_000,
    });
    await expect(
      page.getByTestId("config-audit-before-auth.mail.password-0"),
    ).toContainText("********");
    await expect(
      page.getByTestId("config-audit-after-auth.mail.password-0"),
    ).toContainText("********");
    await expect(page.getByTestId("config-audit-summary")).toContainText("1-1 of 26");

    // Edit the key filter draft but do not Apply: Next must paginate the
    // applied (no-key) query at offset 25, never send the draft value with
    // the previous offset (#9215).
    await page.getByTestId("config-audit-filter-key").fill("auth.mail.password");
    await expect(page.getByTestId("config-audit-next")).toBeEnabled();
    await page.getByTestId("config-audit-next").click();
    await expect(page.getByTestId("config-audit-row-auth.mail.host-0")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-audit-summary")).toContainText("26-26 of 26");
    expect(auditRequests.some((u) => u.includes("offset=25"))).toBe(true);
    expect(auditRequests.some((u) => u.includes("key=auth.mail.password"))).toBe(false);
    assertQuietConsole(consoleErrors);
  });

  test("non-Admin audit history request is rejected (#9190)", async ({ page }) => {
    await loginAsEditor(page);
    await gotoConfigurationCatalogShell(page);
    const result = await page.evaluate(async (baseUrl) => {
      const meta = (name) =>
        document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
      const token =
        (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) || meta("_csrf") || "";
      const headers = { Accept: "application/json" };
      if (token) {
        headers[meta("_csrf_header") || "OWASP-CSRFTOKEN"] = token;
      }
      const response = await fetch(
        `${baseUrl}/Rhythmyx/services/configcatalog/audit`,
        { headers },
      );
      return { status: response.status };
    }, BASE_URL);
    // Admin-only in the adaptor (403); the platform REST filter may reject non-Admin
    // callers earlier (404) — either way it never returns audit entries.
    expect([403, 404]).toContain(result.status);
  });

  test("durable pending-restart actor and timestamp render in banner, row, and detail (#9189)", async ({
    page,
  }) => {
    // Deterministic intercept: one restart-required entry carrying durable pending-restart
    // metadata (changedBy/changedAt/restartRequiredSince, #9189). The banner, the row cell,
    // and the detail panel must all show actor + timestamp — metadata only, no value echo.
    const pendingEntry = {
      ...PORT_ENTRY,
      currentValue: "8080",
      modifiedFromDefault: true,
      pendingRestart: true,
      changedBy: "adminUser",
      changedAt: "2026-01-01T10:00:00Z",
      restartRequiredSince: "2026-01-01T10:00:00Z",
    };
    await page.route("**/configcatalog**", async (route) => {
      // Server-driven facets (#9482): serve the facets payload before any list/detail branch.
      if (route.request().url().includes("/configcatalog/facets")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(FACETS_PAYLOAD),
        });
      }
      if (route.request().method() !== "GET") {
        return route.continue();
      }
      const url = route.request().url();
      const payload = url.includes("/configcatalog/bindPort")
        ? { ...pendingEntry }
        : [{ ...pendingEntry }];
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(payload),
      });
    });

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    await expect(page.getByTestId("config-pending-restart-banner")).toContainText("bindPort", {
      timeout: 20_000,
    });
    await expect(
      page.getByTestId("config-pending-restart-detail-bindPort"),
    ).toContainText("adminUser");
    await expect(
      page.getByTestId("config-pending-restart-detail-bindPort"),
    ).toContainText("2026-01-01T10:00:00Z");
    await expect(page.getByTestId("config-pending-detail-bindPort")).toContainText("adminUser");
    await expect(page.getByTestId("config-pending-detail-bindPort")).toContainText(
      "2026-01-01T10:00:00Z",
    );

    await page.getByTestId("config-inspect-bindPort").click();
    await expect(page.getByTestId("config-detail")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("config-detail-pending-detail")).toContainText("adminUser");
    await expect(page.getByTestId("config-detail-pending-detail")).toContainText(
      "2026-01-01T10:00:00Z",
    );

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9189-config-pending-restart.png",
      ),
    });
  });

  test("filtered reload prunes cleared pending keys from the banner but keeps filtered-out keys (#9733)", async ({
    page,
  }) => {
    // Deterministic intercept (#9733): the mount (unfiltered) list carries three
    // pending-restart keys. The Modified-only reload returns bindPort still pending,
    // consoleColumns present with pendingRestart cleared, and requestTimeMax absent
    // (filtered out). The banner must drop only consoleColumns — a filtered-out key
    // keeps its banner entry (#9482 retention), a present-but-cleared key does not.
    const consoleErrors = watchConsole(page);
    const pendingPort = {
      ...PORT_ENTRY,
      currentValue: "8080",
      modifiedFromDefault: true,
      pendingRestart: true,
    };
    const pendingSibling = {
      ...CONSOLE_ENTRY,
      currentValue: "115",
      modifiedFromDefault: true,
      pendingRestart: true,
    };
    const pendingOther = {
      ...PORT_ENTRY,
      key: "requestTimeMax",
      displayName: "Request time max",
      currentValue: "60",
      modifiedFromDefault: true,
      pendingRestart: true,
    };
    await page.route("**/configcatalog**", async (route) => {
      const url = route.request().url();
      if (url.includes("/configcatalog/facets")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(FACETS_PAYLOAD),
        });
      }
      if (url.includes("/configcatalog/pending-restart")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([]),
        });
      }
      if (route.request().method() !== "GET") {
        return route.continue();
      }
      const isFiltered = new URL(url).searchParams.get("modifiedOnly") === "true";
      const payload = isFiltered
        ? [{ ...pendingPort }, { ...pendingSibling, pendingRestart: false }]
        : [{ ...pendingPort }, { ...pendingSibling }, { ...pendingOther }];
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(payload),
      });
    });

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    const banner = page.getByTestId("config-pending-restart-banner");
    await expect(banner).toContainText("bindPort", { timeout: 20_000 });
    await expect(banner).toContainText("consoleColumns");
    await expect(banner).toContainText("requestTimeMax");

    await page.getByTestId("config-modified-only").check();

    await expect(banner).not.toContainText("consoleColumns", { timeout: 20_000 });
    await expect(banner).toContainText("bindPort");
    await expect(banner).toContainText("requestTimeMax");

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9733-config-pending-restart-filtered-reload.png",
      ),
    });
    assertQuietConsole(consoleErrors);
  });

  test("pending-restart banner expands cluster details and Admin clears a stale entry (#9704)", async ({
    page,
  }) => {
    const consoleErrors = watchConsole(page);
    const nativeDialogMessages = [];
    page.on("dialog", async (dialog) => {
      nativeDialogMessages.push(dialog.message());
      await dialog.dismiss();
    });
    const pendingEntry = {
      ...PORT_ENTRY,
      currentValue: "8080",
      modifiedFromDefault: true,
      pendingRestart: true,
      changedBy: "adminUser",
      changedAt: "2026-01-01T10:00:00Z",
      restartRequiredSince: "2026-01-01T10:00:00Z",
    };
    let pendingCleared = false;
    const clearRequests = [];
    await page.route("**/configcatalog**", async (route) => {
      const url = route.request().url();
      if (url.includes("/configcatalog/pending-restart/clear")) {
        clearRequests.push(route.request().postDataJSON());
        pendingCleared = true;
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            clearedKeys: ["bindPort"],
            clearedEntries: [
              {
                key: "bindPort",
                nodeId: "node-a",
                changedBy: "adminUser",
                changedAt: "2026-01-01T10:00:00Z",
              },
            ],
            clearedCount: 1,
            remainingCount: 0,
          }),
        });
      }
      if (url.includes("/configcatalog/pending-restart")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(
            pendingCleared
              ? []
              : [
                  {
                    key: "bindPort",
                    nodeId: "node-a",
                    changedBy: "adminUser",
                    changedAt: "2026-01-01T10:00:00Z",
                  },
                ],
          ),
        });
      }
      if (url.includes("/configcatalog/facets")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(FACETS_PAYLOAD),
        });
      }
      if (route.request().method() !== "GET") {
        return route.continue();
      }
      const payload = url.includes("/configcatalog/bindPort")
        ? pendingCleared
          ? { ...pendingEntry, pendingRestart: false }
          : { ...pendingEntry }
        : pendingCleared
          ? []
          : [{ ...pendingEntry }];
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(payload),
      });
    });

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    await expect(page.getByTestId("config-pending-restart-banner")).toContainText("bindPort", {
      timeout: 20_000,
    });
    await page.getByTestId("config-pending-restart-cluster-toggle").click();
    const row = page.getByTestId("config-pending-restart-cluster-row-bindPort");
    await expect(row).toContainText("node-a");
    await expect(row).toContainText("adminUser");
    await expect(row).toContainText("2026-01-01T10:00:00Z");

    // Cancel in the in-app confirm performs zero clears.
    await page.getByTestId("config-pending-restart-clear-bindPort").click();
    await expect(page.getByTestId("config-pending-clear-confirm")).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.getByTestId("config-pending-clear-confirm-body")).toContainText("bindPort");
    await expect(page.getByTestId("config-pending-clear-confirm-body")).toContainText("node-a");
    expect(nativeDialogMessages).toEqual([]);
    await page.getByTestId("config-pending-clear-confirm-cancel").click();
    await expect(page.getByTestId("config-pending-clear-confirm")).toHaveCount(0);
    expect(clearRequests).toEqual([]);

    // Confirming posts the explicit key clear and refreshes the banner away.
    await page.getByTestId("config-pending-restart-clear-bindPort").click();
    await expect(page.getByTestId("config-pending-clear-confirm")).toBeVisible({
      timeout: 10_000,
    });
    await page.getByTestId("config-pending-clear-confirm-ok").click();
    await expect.poll(() => clearRequests.length).toBe(1);
    expect(clearRequests[0]).toEqual({
      ConfigurationCatalogPendingRestartClearRequest: { keys: ["bindPort"] },
    });
    await expect(page.getByTestId("config-pending-restart-banner")).toHaveCount(0);
    expect(nativeDialogMessages).toEqual([]);

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9704-config-pending-restart-cluster.png",
      ),
    });
    assertQuietConsole(consoleErrors);
  });

  test("read-only Designer caller sees pending-restart cluster details but no clear action (#9704)", async ({
    page,
  }) => {
    const consoleErrors = watchConsole(page);
    const pendingEntry = {
      ...PORT_ENTRY,
      visibility: "DEVELOPER",
      changedBy: "adminUser",
      changedAt: "2026-01-01T10:00:00Z",
      pendingRestart: true,
    };
    await page.route("**/configcatalog**", async (route) => {
      const url = route.request().url();
      if (url.includes("/configcatalog/facets")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ ...FACETS_PAYLOAD, canEdit: false }),
        });
      }
      if (url.includes("/configcatalog/pending-restart")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([
            {
              key: "bindPort",
              nodeId: "node-a",
              changedBy: "adminUser",
              changedAt: "2026-01-01T10:00:00Z",
            },
          ]),
        });
      }
      if (route.request().method() !== "GET") {
        return route.continue();
      }
      const payload = url.includes("/configcatalog/bindPort")
        ? { ...pendingEntry }
        : [{ ...pendingEntry }];
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(payload),
      });
    });

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);
    await expect(page.getByTestId("config-readonly-banner")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("config-pending-restart-banner")).toContainText("bindPort", {
      timeout: 20_000,
    });
    await page.getByTestId("config-pending-restart-cluster-toggle").click();
    await expect(page.getByTestId("config-pending-restart-cluster-row-bindPort")).toContainText(
      "node-a",
    );
    await expect(page.getByTestId("config-pending-restart-clear-bindPort")).toHaveCount(0);
    assertQuietConsole(consoleErrors);
  });

  test("Admin sees the config.xml operational sections (logger, cache, search, security flags) live (#9235)", async ({
    page,
  }) => {
    const consoleErrors = watchConsole(page);
    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    // Category filter offers the new Cache category alongside Logging/Search/Security.
    await expect(page.locator('#perc-config-category option[value="Cache"]')).toHaveCount(1);
    await expect(page.locator('#perc-config-category option[value="Logging"]')).toHaveCount(1);
    await expect(page.locator('#perc-config-category option[value="Search"]')).toHaveCount(1);

    // PSXLogger flag.
    await page.getByTestId("config-search-input").fill("psxLogger.logErrors");
    await page.getByTestId("config-refresh").click();
    await expect(page.getByTestId("config-row-psxLogger.logErrors")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-current-psxLogger.logErrors")).toContainText("yes");
    await expect(page.getByTestId("config-visibility-psxLogger.logErrors")).toContainText("Admin");

    // PSXServerCacheSettings (Developer-visible tuning).
    await page.getByTestId("config-search-input").fill("psxServerCacheSettings.maxMemory");
    await page.getByTestId("config-refresh").click();
    await expect(page.getByTestId("config-row-psxServerCacheSettings.maxMemory")).toBeVisible({
      timeout: 20_000,
    });
    await expect(
      page.getByTestId("config-current-psxServerCacheSettings.maxMemory"),
    ).toContainText("104857600");
    await expect(
      page.getByTestId("config-visibility-psxServerCacheSettings.maxMemory"),
    ).toContainText("Developer");

    // PSXSearchConfig property entry.
    await page.getByTestId("config-search-input").fill("psxSearchConfig.indexRootDir");
    await page.getByTestId("config-refresh").click();
    await expect(page.getByTestId("config-row-psxSearchConfig.indexRootDir")).toBeVisible({
      timeout: 20_000,
    });
    await expect(
      page.getByTestId("config-current-psxSearchConfig.indexRootDir"),
    ).toContainText("sys_search/lucene");

    // Security flags: ACL multi-membership behavior and the y/n sandbox editor vocabulary.
    await page.getByTestId("config-search-input").fill("psxAcl.multiMembershipBehavior");
    await page.getByTestId("config-refresh").click();
    await expect(page.getByTestId("config-row-psxAcl.multiMembershipBehavior")).toBeVisible({
      timeout: 20_000,
    });
    await expect(
      page.getByTestId("config-current-psxAcl.multiMembershipBehavior"),
    ).toContainText("mergeMaximumAccess");
    await expect(
      page.getByTestId("config-restart-psxAcl.multiMembershipBehavior"),
    ).toContainText(/Restart required/);

    await page.getByTestId("config-search-input").fill("disableSandboxSecurity");
    await page.getByTestId("config-refresh").click();
    await expect(page.getByTestId("config-row-disableSandboxSecurity")).toBeVisible({
      timeout: 20_000,
    });
    await page.getByTestId("config-inspect-disableSandboxSecurity").click();
    await expect(page.getByTestId("config-detail")).toBeVisible({ timeout: 20_000 });
    const options = await page
      .getByTestId("config-edit-input")
      .evaluate((el) => Array.from(el.options || []).map((o) => o.value));
    expect(options).toEqual(["y", "n"]);

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9235-config-xml-sections.png",
      ),
    });
    await expect(page.getByTestId("admin-section-error")).toHaveCount(0);
    assertQuietConsole(consoleErrors);
  });

  test("remaining operational files render masked with filters (#9357)", async ({ page }) => {
    // Deterministic intercept: tika/featureset/stylesheet/translations/content-connector
    // entries must show the Read-only badge, the masked connector password, and the new
    // source-file filter options.
    const consoleErrors = watchConsole(page);
    const entries = [
      TIKA_ENTRY,
      FEATURESET_ENTRY,
      STYLESHEET_CLEANUP_ENTRY,
      CREATE_TRANSLATIONS_ENTRY,
      CONTENT_CONNECTOR_SECRET_ENTRY,
    ];
    await page.route("**/configcatalog**", async (route) => {
      // Server-driven facets (#9482): serve the facets payload before any list/detail branch.
      if (route.request().url().includes("/configcatalog/facets")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(FACETS_PAYLOAD),
        });
      }
      if (route.request().method() !== "GET") {
        return route.continue();
      }
      const url = route.request().url();
      const payload = url.includes("/configcatalog/contentConnector.Connection.Password")
        ? CONTENT_CONNECTOR_SECRET_ENTRY
        : entries;
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(payload),
      });
    });

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    for (const entry of entries) {
      await expect(page.getByTestId(`config-readonly-${entry.key}`)).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.getByTestId(`config-visibility-${entry.key}`)).toContainText("Admin");
    }
    await expect(
      page.getByTestId("config-current-tika.parser.0.mimeExclude.0"),
    ).toContainText("image/jpeg");
    await expect(
      page.getByTestId("config-current-createTranslations.sys_relationshiptype"),
    ).toContainText("Translation");
    await expect(
      page.getByTestId("config-current-contentConnector.Connection.Password"),
    ).toContainText("********");

    for (const source of [
      "tika-config.xml",
      "featureset.xml",
      "stylesheetCleanupFilter.xml",
      "sys_createTranslations.properties",
      "contentconnector.xml",
    ]) {
      await expect(
        page.locator(`#perc-config-source option[value="${source}"]`),
      ).toHaveCount(1);
    }

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9357-config-operational-readonly.png",
      ),
    });
    assertQuietConsole(consoleErrors);
  });

  test("live remaining operational files are discovered masked and read-only (#9357)", async ({
    page,
  }) => {
    await loginAsAdmin(page);
    await gotoConfigurationCatalogShell(page);

    const summary = await page.evaluate(async (baseUrl) => {
      const meta = (name) =>
        document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
      const token =
        (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) || meta("_csrf") || "";
      const headers = {
        Accept: "application/json",
        "Content-Type": "application/json",
      };
      if (token) {
        headers[meta("_csrf_header") || "OWASP-CSRFTOKEN"] = token;
      }
      const fetchEntries = async (sourceFile) => {
        const response = await fetch(
          `${baseUrl}/Rhythmyx/services/configcatalog?sourceFile=${encodeURIComponent(sourceFile)}`,
          { headers },
        );
        if (!response.ok) {
          throw new Error(
            `configcatalog fetch failed for ${sourceFile}: HTTP ${response.status}`,
          );
        }
        const body = JSON.parse(await response.text());
        const entries = Array.isArray(body)
          ? body
          : body.ConfigurationCatalogEntry || body.entries;
        if (!Array.isArray(entries)) {
          throw new Error(`configcatalog response for ${sourceFile} is not an entry list`);
        }
        return entries;
      };
      const sources = [
        "tika-config.xml",
        "featureset.xml",
        "stylesheetCleanupFilter.xml",
        "sys_createTranslations.properties",
        "contentconnector.xml",
      ];
      const bySource = {};
      for (const sourceFile of sources) {
        bySource[sourceFile] = await fetchEntries(sourceFile);
      }
      return bySource;
    }, BASE_URL);

    const all = Object.values(summary).flat();
    test.skip(
      all.length === 0,
      "no remaining operational files discovered on this cell layout",
    );
    for (const [sourceFile, entries] of Object.entries(summary)) {
      for (const entry of entries) {
        expect(entry.readOnly).toBe(true);
        expect(entry.visibility).toBe("ADMIN");
        expect(entry.sourceFile).toBe(sourceFile);
      }
    }
    const connectorPwd = (summary["contentconnector.xml"] || []).find(
      (e) => e.key === "contentConnector.Connection.Password",
    );
    if (connectorPwd) {
      expect(connectorPwd.category).toBe("Import");
      expect(connectorPwd.secret).toBe(true);
      expect(connectorPwd.currentValue == null || connectorPwd.currentValue === "********").toBe(
        true,
      );
    }
    const relType = (summary["sys_createTranslations.properties"] || []).find(
      (e) => e.key === "createTranslations.sys_relationshiptype",
    );
    if (relType) {
      expect(relType.category).toBe("Server");
      expect(relType.currentValue).toBe("Translation");
    }
  });

  test("CMS Jetty runtime files render read-only with filters (#9398)", async ({ page }) => {
    // Deterministic intercept: broker/perc-mq/rewrite/JAAS/perc-logging entries must show the
    // Read-only badge, the Admin visibility, and the new source-file + Messaging category filters.
    const consoleErrors = watchConsole(page);
    const entries = [
      BROKER_ENTRY,
      PERC_MQ_ENTRY,
      JETTY_REWRITE_ENTRY,
      JAAS_LOGIN_ENTRY,
      PERC_LOGGING_ENTRY,
    ];
    await page.route("**/configcatalog**", async (route) => {
      // Server-driven facets (#9482): serve the facets payload before any list/detail branch.
      if (route.request().url().includes("/configcatalog/facets")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(FACETS_PAYLOAD),
        });
      }
      if (route.request().method() !== "GET") {
        return route.continue();
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(entries),
      });
    });

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    for (const entry of entries) {
      await expect(page.getByTestId(`config-readonly-${entry.key}`)).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.getByTestId(`config-visibility-${entry.key}`)).toContainText("Admin");
    }
    await expect(
      page.getByTestId("config-current-artemisBroker.persistenceEnabled"),
    ).toContainText("false");
    await expect(
      page.getByTestId(`config-current-${JAAS_LOGIN_ENTRY.key}`),
    ).toContainText("PSRxLoginModule");

    for (const source of [
      "broker.xml",
      "perc-mq.xml",
      "jetty-rewrite.xml",
      "login.conf",
      "perc-logging.ini",
    ]) {
      await expect(
        page.locator(`#perc-config-source option[value="${source}"]`),
      ).toHaveCount(1);
    }
    await expect(
      page.locator('#perc-config-category option[value="Messaging"]'),
    ).toHaveCount(1);

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9398-config-jetty-runtime-readonly.png",
      ),
    });
    assertQuietConsole(consoleErrors);
  });

  test("live CMS Jetty runtime files are discovered read-only (#9398)", async ({ page }) => {
    await loginAsAdmin(page);
    await gotoConfigurationCatalogShell(page);

    const summary = await page.evaluate(async (baseUrl) => {
      const meta = (name) =>
        document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
      const token =
        (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) || meta("_csrf") || "";
      const headers = {
        Accept: "application/json",
        "Content-Type": "application/json",
      };
      if (token) {
        headers[meta("_csrf_header") || "OWASP-CSRFTOKEN"] = token;
      }
      const fetchEntries = async (sourceFile) => {
        const response = await fetch(
          `${baseUrl}/Rhythmyx/services/configcatalog?sourceFile=${encodeURIComponent(sourceFile)}`,
          { headers },
        );
        if (!response.ok) {
          throw new Error(
            `configcatalog fetch failed for ${sourceFile}: HTTP ${response.status}`,
          );
        }
        const body = JSON.parse(await response.text());
        const entries = Array.isArray(body)
          ? body
          : body.ConfigurationCatalogEntry || body.entries;
        if (!Array.isArray(entries)) {
          throw new Error(`configcatalog response for ${sourceFile} is not an entry list`);
        }
        return entries;
      };
      const sources = [
        "broker.xml",
        "perc-mq.xml",
        "jetty-rewrite.xml",
        "login.conf",
        "perc-logging.ini",
      ];
      const bySource = {};
      for (const sourceFile of sources) {
        bySource[sourceFile] = await fetchEntries(sourceFile);
      }
      return bySource;
    }, BASE_URL);

    const all = Object.values(summary).flat();
    test.skip(all.length === 0, "no CMS Jetty runtime files discovered on this cell layout");
    for (const [sourceFile, entries] of Object.entries(summary)) {
      for (const entry of entries) {
        expect(entry.readOnly).toBe(true);
        expect(entry.visibility).toBe("ADMIN");
        expect(entry.sourceFile).toBe(sourceFile);
      }
    }
    const persistence = (summary["broker.xml"] || []).find(
      (e) => e.key === "artemisBroker.persistenceEnabled",
    );
    if (persistence) {
      expect(persistence.category).toBe("Messaging");
      // Boolean-typed entries serialize as JSON booleans, not strings.
      expect(String(persistence.currentValue)).toBe("false");
    }
    const jndi = (summary["perc-mq.xml"] || []).find(
      (e) => e.key === "percMq.ConnectionFactory.arg.1",
    );
    if (jndi) {
      expect(jndi.category).toBe("Messaging");
      expect(jndi.currentValue).toBe("java:/ConnectionFactory");
    }
    const pattern = (summary["jetty-rewrite.xml"] || []).find(
      (e) => e.key === "rewrite.set.handler.Rewrite.call.addRule.arg.0.set.pattern",
    );
    if (pattern) {
      expect(pattern.category).toBe("HTTP/TLS");
      expect(pattern.currentValue).toBe("/cm/packages");
    }
    const jaasClass = (summary["login.conf"] || []).find(
      (e) => e.key === "jaasLogin.rx.policy.module.0.class",
    );
    if (jaasClass) {
      expect(jaasClass.category).toBe("Auth");
      expect(jaasClass.currentValue).toContain("PSRxLoginModule");
    }
    const loggingEntries = summary["perc-logging.ini"] || [];
    const loggingModule = loggingEntries.find(
      (e) => e.key === "percLogging.module.perc-logging",
    );
    if (loggingModule) {
      expect(loggingModule.category).toBe("Logging");
      expect(loggingModule.currentValue).toBe("perc-logging");
    }
    // The shipped commented-out console-capture module is not reported as enabled.
    expect(
      loggingEntries.some((e) => e.key.includes("console-capture")),
    ).toBe(false);
  });

  test("DTS realm and routing files render read-only with filters (#9399)", async ({ page }) => {
    // Deterministic intercept: dts-realm/tomcat-users masked entries and the routing/operational
    // samples must show the Read-only badge, the Admin visibility, and the new source filters.
    const consoleErrors = watchConsole(page);
    const entries = [
      DTS_REALM_XML_ENTRY,
      TOMCAT_USERS_PWD_ENTRY,
      REQUEST_HANDLER_ENTRY,
      MIMEMAP_ENTRY,
      DEPENDENCY_MAP_ENTRY,
    ];
    await page.route("**/configcatalog**", async (route) => {
      // Server-driven facets (#9482): serve the facets payload before any list/detail branch.
      if (route.request().url().includes("/configcatalog/facets")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(FACETS_PAYLOAD),
        });
      }
      if (route.request().method() !== "GET") {
        return route.continue();
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(entries),
      });
    });

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    for (const entry of entries) {
      await expect(page.getByTestId(`config-readonly-${entry.key}`)).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.getByTestId(`config-visibility-${entry.key}`)).toContainText("Admin");
    }
    await expect(
      page.getByTestId("config-current-dts.tomcatUsers.user.0.password"),
    ).toContainText("********");
    await expect(
      page.getByTestId("config-current-requestHandlers.handler.0.handlerName"),
    ).toContainText("agenthandler");

    for (const source of [
      "dts-realm.properties",
      "dts-realm.xml",
      "tomcat-users.xml",
      "addThumbnailURL.properties",
      "RequestHandlers.xml",
      "activeassembly.xml",
      "agentmanager.xml",
      "compare.xml",
      "globaltemplates.xml",
      "jobhandler.xml",
      "storedActions.xml",
      "webservices.xml",
      "mimemap.properties",
      "sys_PackageConfiguration.xml",
      "sys_DependencyMap.xml",
      "sys_library_loader.xml",
      "csmaps.xml",
      "rw_processes.xml",
      "sys_processes.xml",
    ]) {
      await expect(
        page.locator(`#perc-config-source option[value="${source}"]`),
      ).toHaveCount(1);
    }

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9399-config-dts-routing-readonly.png",
      ),
    });
    assertQuietConsole(consoleErrors);
  });

  test("live DTS realm and routing files are discovered read-only (#9399)", async ({ page }) => {
    await loginAsAdmin(page);
    await gotoConfigurationCatalogShell(page);

    const summary = await page.evaluate(async (baseUrl) => {
      const meta = (name) =>
        document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
      const token =
        (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) || meta("_csrf") || "";
      const headers = {
        Accept: "application/json",
        "Content-Type": "application/json",
      };
      if (token) {
        headers[meta("_csrf_header") || "OWASP-CSRFTOKEN"] = token;
      }
      const fetchEntries = async (sourceFile) => {
        const response = await fetch(
          `${baseUrl}/Rhythmyx/services/configcatalog?sourceFile=${encodeURIComponent(sourceFile)}`,
          { headers },
        );
        if (!response.ok) {
          throw new Error(
            `configcatalog fetch failed for ${sourceFile}: HTTP ${response.status}`,
          );
        }
        const body = JSON.parse(await response.text());
        const entries = Array.isArray(body)
          ? body
          : body.ConfigurationCatalogEntry || body.entries;
        if (!Array.isArray(entries)) {
          throw new Error(`configcatalog response for ${sourceFile} is not an entry list`);
        }
        return entries;
      };
      const sources = [
        "dts-realm.properties",
        "dts-realm.xml",
        "tomcat-users.xml",
        "addThumbnailURL.properties",
        "RequestHandlers.xml",
        "agentmanager.xml",
        "compare.xml",
        "globaltemplates.xml",
        "jobhandler.xml",
        "storedActions.xml",
        "mimemap.properties",
        "sys_PackageConfiguration.xml",
        "sys_DependencyMap.xml",
        "sys_library_loader.xml",
        "csmaps.xml",
        "rw_processes.xml",
        "sys_processes.xml",
      ];
      const bySource = {};
      for (const sourceFile of sources) {
        bySource[sourceFile] = await fetchEntries(sourceFile);
      }
      return bySource;
    }, BASE_URL);

    const all = Object.values(summary).flat();
    test.skip(all.length === 0, "no DTS realm/routing files discovered on this cell layout");
    for (const [sourceFile, entries] of Object.entries(summary)) {
      for (const entry of entries) {
        expect(entry.readOnly).toBe(true);
        expect(entry.visibility).toBe("ADMIN");
        expect(entry.sourceFile).toBe(sourceFile);
      }
    }
    // Realm credentials are never returned raw: every realm-properties entry is a masked
    // secret, and every tomcat-users password/digest entry is a masked secret.
    for (const entry of summary["dts-realm.properties"] || []) {
      expect(entry.secret).toBe(true);
    }
    for (const entry of summary["tomcat-users.xml"] || []) {
      if (entry.key.endsWith(".password") || entry.key.endsWith(".digest")) {
        expect(entry.secret).toBe(true);
        expect(entry.currentValue ?? "********").toBe("********");
      }
    }
    const handler = (summary["RequestHandlers.xml"] || []).find(
      (e) => e.key === "requestHandlers.handler.0.handlerName",
    );
    if (handler) {
      expect(handler.category).toBe("Server");
      expect(handler.currentValue).toBe("agenthandler");
    }
    const mime = (summary["mimemap.properties"] || []).find((e) => e.key === "mimemap.aif");
    if (mime) {
      expect(mime.category).toBe("Server");
      expect(mime.currentValue).toBe("audio/aiff");
    }
    const realmConfig = (summary["dts-realm.xml"] || []).find(
      (e) => e.key === "dts.realm.metadataLogin.set.config",
    );
    if (realmConfig) {
      expect(realmConfig.category).toBe("Security");
      expect(realmConfig.currentValue).toBe("dts-realm.properties");
    }
  });

  test("DTS/secure webapp files render read-only with filters (#9480)", async ({ page }) => {
    // Deterministic intercept: DTS context/form-processor/email/cache and CMS secure
    // email/LDAP masked entries must show the Read-only badge, Admin visibility, the
    // ******** mask, and the new source filters.
    const consoleErrors = watchConsole(page);
    const entries = [
      DTS_CONTEXT_ENTRY,
      RECAPTCHA_SECRET_ENTRY,
      DTS_EMAIL_PWD_ENTRY,
      CACHE_PWD_ENTRY,
      SECURE_EMAIL_PWD_ENTRY,
      LDAP_PWD_ENTRY,
    ];
    await page.route("**/configcatalog**", async (route) => {
      // Server-driven facets (#9482): serve the facets payload before any list/detail branch.
      if (route.request().url().includes("/configcatalog/facets")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(FACETS_PAYLOAD),
        });
      }
      if (route.request().method() !== "GET") {
        return route.continue();
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(entries),
      });
    });

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    for (const entry of entries) {
      await expect(page.getByTestId(`config-readonly-${entry.key}`)).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.getByTestId(`config-visibility-${entry.key}`)).toContainText("Admin");
    }
    await expect(page.getByTestId("config-current-dts.forms.contextLocation")).toContainText(
      "/WEB-INF/beans.xml",
    );
    for (const secretKey of [
      "dts.forms.recaptcha.secret",
      "dts.membership.email.password",
      "dts.metadata.cacheMgr.password",
      "secure.email.password",
      "secure.ldap.manager.password",
    ]) {
      await expect(page.getByTestId(`config-current-${secretKey}`)).toContainText("********");
    }

    for (const source of [
      "perc-context.properties",
      "perc-form-processor.properties",
      "perc-email.properties",
      "perc-membership-services.properties",
      "cacheManage.properties",
      "perc-metadata-services.properties",
      "perc-polls-services.properties",
      "perc-encryption.properties",
      "perc-secured-sections.properties",
    ]) {
      await expect(
        page.locator(`#perc-config-source option[value="${source}"]`),
      ).toHaveCount(1);
    }

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9480-config-secure-webapp-readonly.png",
      ),
    });
    assertQuietConsole(consoleErrors);
  });

  test("live DTS/secure webapp files are discovered read-only (#9480)", async ({ page }) => {
    await loginAsAdmin(page);
    await gotoConfigurationCatalogShell(page);

    const summary = await page.evaluate(async (baseUrl) => {
      const meta = (name) =>
        document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
      const token =
        (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) || meta("_csrf") || "";
      const headers = {
        Accept: "application/json",
        "Content-Type": "application/json",
      };
      if (token) {
        headers[meta("_csrf_header") || "OWASP-CSRFTOKEN"] = token;
      }
      const sources = [
        "perc-context.properties",
        "perc-form-processor.properties",
        "perc-email.properties",
        "perc-membership-services.properties",
        "cacheManage.properties",
        "perc-metadata-services.properties",
        "perc-polls-services.properties",
        "perc-encryption.properties",
        "perc-secured-sections.properties",
      ];
      const bySource = {};
      for (const sourceFile of sources) {
        const response = await fetch(
          `${baseUrl}/Rhythmyx/services/configcatalog?sourceFile=${encodeURIComponent(sourceFile)}`,
          { headers },
        );
        if (!response.ok) {
          throw new Error(
            `configcatalog fetch failed for ${sourceFile}: HTTP ${response.status}`,
          );
        }
        const data = await response.json();
        const rows = Array.isArray(data)
          ? data
          : data.ConfigurationCatalogEntry || data.entries;
        if (!Array.isArray(rows)) {
          throw new Error(
            `Unexpected configcatalog shape for ${sourceFile}: ${Object.keys(data).join(",")}`,
          );
        }
        bySource[sourceFile] = rows;
      }
      return bySource;
    }, BASE_URL);

    // A cell without the deployed secure conf/perc layout returns no secure.* entries
    // (unit tests cover discovery deterministically); skip rather than pass vacuously.
    // Keyed on secure-specific entries, not source emptiness: perc-email.properties may
    // carry DTS dts.membership.* entries while secure.* is absent (Codex P2, #9480).
    const secureSpecific = [
      ...(summary["perc-email.properties"] || []),
      ...(summary["perc-encryption.properties"] || []),
      ...(summary["perc-secured-sections.properties"] || []),
    ].filter((e) => String(e.key || "").startsWith("secure."));
    test.skip(secureSpecific.length === 0, "no secure-webapp files discovered on this cell layout");
    // Whatever the cell ships (DTS trees are often absent on a CMS-only cell), every
    // returned entry must be read-only Admin and secrets must never leak raw/ENC values.
    const maskedKeys = [
      "dts.forms.recaptcha.secret",
      "dts.membership.email.password",
      "dts.metadata.cacheMgr.password",
      "secure.email.password",
      "secure.ldap.manager.password",
    ];
    for (const [sourceFile, entries] of Object.entries(summary)) {
      for (const entry of entries) {
        expect(entry.readOnly, `${sourceFile}:${entry.key}`).toBe(true);
        expect(entry.visibility, `${sourceFile}:${entry.key}`).toBe("ADMIN");
        expect(String(entry.currentValue ?? "")).not.toContain("ENC(");
        if (maskedKeys.includes(entry.key) && entry.secretConfigured) {
          expect(entry.currentValue, `${sourceFile}:${entry.key}`).toBe("********");
        }
      }
    }
    const securePwd = (summary["perc-email.properties"] || []).find(
      (e) => e.key === "secure.email.password",
    );
    if (securePwd) {
      expect(securePwd.secret).toBe(true);
      if (securePwd.secretConfigured) {
        expect(securePwd.currentValue).toBe("********");
      }
    }
    const encryption = (summary["perc-encryption.properties"] || []).find(
      (e) => e.key === "secure.encryption.type",
    );
    if (encryption) {
      expect(encryption.category).toBe("Security");
      expect(encryption.sourceFile).toBe("perc-encryption.properties");
    }
    const context = (summary["perc-context.properties"] || []).find(
      (e) => e.key === "dts.forms.contextLocation",
    );
    if (context) {
      expect(context.category).toBe("Server");
      expect(context.currentValue).toContain("beans");
    }
  });

  test("webapp defaults, connector props and sys_macros render read-only with filters (#9559)", async ({
    page,
  }) => {
    // Deterministic intercept: Jetty webdefault / webapp descriptors, Tomcat web.xml MIME count,
    // IIS connector props, and sys_macros entries must show Read-only + Admin visibility, mask
    // secrets, and expose the new source filters.
    const consoleErrors = watchConsole(page);
    const entries = [
      WEB_DEFAULT_SESSION_ENTRY,
      RHYTHMYX_CONTEXT_ENTRY,
      TOMCAT_WEB_XML_MIME_COUNT_ENTRY,
      IIS_URIWORKERMAP_ENTRY,
      IIS_WORKER_SECRET_ENTRY,
      SYS_MACROS_ENTRY,
    ];
    await page.route("**/configcatalog**", async (route) => {
      // Server-driven facets (#9482): serve the facets payload before any list/detail branch.
      if (route.request().url().includes("/configcatalog/facets")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(FACETS_PAYLOAD),
        });
      }
      if (route.request().method() !== "GET") {
        return route.continue();
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(entries),
      });
    });

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    for (const entry of entries) {
      await expect(page.getByTestId(`config-readonly-${entry.key}`)).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.getByTestId(`config-visibility-${entry.key}`)).toContainText("Admin");
    }
    await expect(
      page.getByTestId("config-current-jetty.webdefault.sessionTimeout"),
    ).toContainText("30");
    await expect(
      page.getByTestId("config-current-dts.tomcat.webapp.mimeMapping.count"),
    ).toContainText("1019");
    await expect(
      page.getByTestId(
        "config-current-iis.tomcat.workers.worker.worker1.password",
      ),
    ).toContainText("********");

    for (const source of [
      "perc-webdefault.xml",
      "CI_Home.xml",
      "EI_Home.xml",
      "Rhythmyx.xml",
      "web.xml",
      "rewrite.properties",
      "uriworkermap.properties",
      "workers.properties",
      "sys_macros.xml",
    ]) {
      await expect(
        page.locator(`#perc-config-source option[value="${source}"]`),
      ).toHaveCount(1);
    }

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9559-config-webapp-sys-macros.png",
      ),
    });
    assertQuietConsole(consoleErrors);
  });

  test("live webapp defaults and sys_macros files are discovered read-only (#9559)", async ({
    page,
  }) => {
    await loginAsAdmin(page);
    await gotoConfigurationCatalogShell(page);

    const summary = await page.evaluate(async (baseUrl) => {
      const meta = (name) =>
        document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
      const token =
        (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) || meta("_csrf") || "";
      const headers = {
        Accept: "application/json",
        "Content-Type": "application/json",
      };
      if (token) {
        headers[meta("_csrf_header") || "OWASP-CSRFTOKEN"] = token;
      }
      const sources = [
        "perc-webdefault.xml",
        "CI_Home.xml",
        "EI_Home.xml",
        "Rhythmyx.xml",
        "web.xml",
        "rewrite.properties",
        "uriworkermap.properties",
        "workers.properties",
        "sys_macros.xml",
      ];
      const bySource = {};
      for (const sourceFile of sources) {
        const response = await fetch(
          `${baseUrl}/Rhythmyx/services/configcatalog?sourceFile=${encodeURIComponent(sourceFile)}`,
          { headers },
        );
        if (!response.ok) {
          throw new Error(
            `configcatalog fetch failed for ${sourceFile}: HTTP ${response.status}`,
          );
        }
        const data = await response.json();
        const rows = Array.isArray(data)
          ? data
          : data.ConfigurationCatalogEntry || data.entries;
        if (!Array.isArray(rows)) {
          throw new Error(
            `Unexpected configcatalog shape for ${sourceFile}: ${Object.keys(data).join(",")}`,
          );
        }
        bySource[sourceFile] = rows;
      }
      return bySource;
    }, BASE_URL);

    // A cell without any of these deployed layouts returns nothing (unit tests cover discovery
    // deterministically); skip rather than pass vacuously.
    const allEntries = Object.values(summary).flat();
    test.skip(
      allEntries.length === 0,
      "no webapp-defaults/web.xml/macro files discovered on this cell layout",
    );
    for (const [sourceFile, entries] of Object.entries(summary)) {
      for (const entry of entries) {
        expect(entry.readOnly, `${sourceFile}:${entry.key}`).toBe(true);
        expect(entry.visibility, `${sourceFile}:${entry.key}`).toBe("ADMIN");
        if (entry.secret && entry.secretConfigured) {
          expect(entry.currentValue, `${sourceFile}:${entry.key}`).toBe("********");
        }
      }
    }
    const webdefault = (summary["perc-webdefault.xml"] || []).find(
      (e) => e.key === "jetty.webdefault.sessionTimeout",
    );
    if (webdefault) {
      expect(webdefault.category).toBe("HTTP/TLS");
      expect(String(webdefault.currentValue)).toBe("30");
    }
    const ciWeb = (summary["web.xml"] || []).find(
      (e) => e.key === "jetty.webapp.CI_Home.webXml.version",
    );
    if (ciWeb) {
      expect(String(ciWeb.currentValue)).toBe("2.4");
    }
    const macro = (summary["sys_macros.xml"] || []).find(
      (e) => e.key === "sysMacros.macro.0.name",
    );
    if (macro) {
      expect(macro.currentValue).toBe("$lastPublicRevision");
    }
  });

  test("Jetty module descriptors, clientproxy and secure keys render read-only with filters (#9761)", async ({
    page,
  }) => {
    // Deterministic intercept: Jetty .mod entries, the clientproxy fallback, the masked secure
    // instance key, and the config.xml Java-plugin entry must show Read-only + Admin visibility,
    // mask the key material, and expose the new source filters.
    const consoleErrors = watchConsole(page);
    const entries = [
      JETTY_MOD_STOP_TIMEOUT_ENTRY,
      JETTY_MOD_JVM_EXEC_ENTRY,
      CLIENT_PROXY_SERVER_ENTRY,
      SECURE_INSTANCE_KEY_ENTRY,
      JAVA_PLUGIN_ENTRY,
    ];
    await page.route("**/configcatalog**", async (route) => {
      // Server-driven facets (#9482): serve the facets payload before any list/detail branch.
      if (route.request().url().includes("/configcatalog/facets")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(FACETS_PAYLOAD),
        });
      }
      if (route.request().method() !== "GET") {
        return route.continue();
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(entries),
      });
    });

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    for (const entry of entries) {
      await expect(page.getByTestId(`config-readonly-${entry.key}`)).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.getByTestId(`config-visibility-${entry.key}`)).toContainText("Admin");
    }
    await expect(
      page.getByTestId("config-current-jettyModule.perc.ini.jetty.server.stopTimeout"),
    ).toContainText("10000");
    await expect(page.getByTestId("config-current-secure.instanceKey")).toContainText(
      "********",
    );

    for (const source of [
      "perc.mod",
      "perc-config.mod",
      "perc-ds.mod",
      "perc-logging.mod",
      "perc-mq.mod",
      "jvm.mod",
      "contrast.mod",
      "clientproxy.properties",
      ".key",
      ".legacy-key",
    ]) {
      await expect(
        page.locator(`#perc-config-source option[value="${source}"]`),
      ).toHaveCount(1);
    }

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9761-config-jetty-modules-secure.png",
      ),
    });
    assertQuietConsole(consoleErrors);
  });

  test("live Jetty module descriptors and secure key files are discovered read-only (#9761)", async ({
    page,
  }) => {
    await loginAsAdmin(page);
    await gotoConfigurationCatalogShell(page);

    const summary = await page.evaluate(async (baseUrl) => {
      const meta = (name) =>
        document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
      const token =
        (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) || meta("_csrf") || "";
      const headers = {
        Accept: "application/json",
        "Content-Type": "application/json",
      };
      if (token) {
        headers[meta("_csrf_header") || "OWASP-CSRFTOKEN"] = token;
      }
      const sources = [
        "perc.mod",
        "perc-config.mod",
        "perc-ds.mod",
        "perc-logging.mod",
        "perc-mq.mod",
        "jvm.mod",
        "contrast.mod",
        "clientproxy.properties",
        ".key",
        ".legacy-key",
      ];
      const bySource = {};
      for (const sourceFile of sources) {
        const response = await fetch(
          `${baseUrl}/Rhythmyx/services/configcatalog?sourceFile=${encodeURIComponent(sourceFile)}`,
          { headers },
        );
        if (!response.ok) {
          throw new Error(
            `configcatalog fetch failed for ${sourceFile}: HTTP ${response.status}`,
          );
        }
        const data = await response.json();
        const rows = Array.isArray(data)
          ? data
          : data.ConfigurationCatalogEntry || data.entries;
        if (!Array.isArray(rows)) {
          throw new Error(
            `Unexpected configcatalog shape for ${sourceFile}: ${Object.keys(data).join(",")}`,
          );
        }
        bySource[sourceFile] = rows;
      }
      return bySource;
    }, BASE_URL);

    // A cell without any of these deployed layouts returns nothing (unit tests cover discovery
    // deterministically); skip rather than pass vacuously.
    const allEntries = Object.values(summary).flat();
    test.skip(
      allEntries.length === 0,
      "no Jetty module/clientproxy/secure-key files discovered on this cell layout",
    );
    for (const [sourceFile, entries] of Object.entries(summary)) {
      for (const entry of entries) {
        expect(entry.readOnly, `${sourceFile}:${entry.key}`).toBe(true);
        expect(entry.visibility, `${sourceFile}:${entry.key}`).toBe("ADMIN");
        if (entry.secret && entry.secretConfigured) {
          expect(entry.currentValue, `${sourceFile}:${entry.key}`).toBe("********");
        }
      }
    }
    const stopTimeout = (summary["perc.mod"] || []).find(
      (e) => e.key === "jettyModule.perc.ini.jetty.server.stopTimeout",
    );
    if (stopTimeout) {
      expect(stopTimeout.category).toBe("Server");
      expect(String(stopTimeout.currentValue)).toBe("10000");
    }
    const instanceKey = (summary[".key"] || []).find(
      (e) => e.key === "secure.instanceKey",
    );
    if (instanceKey) {
      expect(instanceKey.category).toBe("Security");
      expect(instanceKey.secret).toBe(true);
    }
  });

  test("remaining deployed config files render read-only with filters (#9780)", async ({
    page,
  }) => {
    // Deterministic intercept: FOP, Categories, ContentEditorSystemDef, installer package,
    // database function, and Velocity entries show Read-only + Admin visibility, mask backend
    // credentials, and expose the new source filters.
    const consoleErrors = watchConsole(page);
    const entries = [
      FOP_VERSION_ENTRY,
      FOP_RENDERER_FILTER_ENTRY,
      CATEGORIES_DEFAULT_ENTRY,
      CONTENT_EDITOR_CACHE_ENTRY,
      CONTENT_EDITOR_BACKEND_PASSWORD_ENTRY,
      INSTALL_PACKAGES_ENTRY,
      SYS_DATABASE_FUNCTION_ENTRY,
      VELOCITY_SETTING_ENTRY,
      VELOCITY_TOOLS_ENTRY,
    ];
    await page.route("**/configcatalog**", async (route) => {
      if (route.request().url().includes("/configcatalog/facets")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(FACETS_PAYLOAD),
        });
      }
      if (route.request().method() !== "GET") {
        return route.continue();
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(entries),
      });
    });

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    for (const entry of entries) {
      await expect(page.getByTestId(`config-readonly-${entry.key}`)).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.getByTestId(`config-visibility-${entry.key}`)).toContainText("Admin");
    }
    await expect(
      page.getByTestId("config-current-contentEditorSystemDef.cacheTimeout"),
    ).toContainText("15");
    await expect(
      page.getByTestId("config-current-contentEditorSystemDef.systemLocator.backend.0.password"),
    ).toContainText("********");

    for (const source of [
      "fop.config",
      "default.xml",
      "tree.xml",
      "ContentEditorSystemDef.xml",
      "InstallPackages.xml",
      "InstallPackages.upgrade.xml",
      "sys_DatabaseFunctionDefs.xml",
      "velocity.properties",
      "velocity-precompile.properties",
      "tools.xml",
    ]) {
      await expect(
        page.locator(`#perc-config-source option[value="${source}"]`),
      ).toHaveCount(1);
    }

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9780-config-legacy-deployed.png",
      ),
    });
    assertQuietConsole(consoleErrors);
  });

  test("live remaining deployed config files are discovered read-only (#9780)", async ({
    page,
  }) => {
    await loginAsAdmin(page);
    await gotoConfigurationCatalogShell(page);

    const summary = await page.evaluate(async (baseUrl) => {
      const meta = (name) =>
        document.querySelector(`meta[name="${name}"]`)?.getAttribute("content") || "";
      const token =
        (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) || meta("_csrf") || "";
      const headers = {
        Accept: "application/json",
        "Content-Type": "application/json",
      };
      if (token) {
        headers[meta("_csrf_header") || "OWASP-CSRFTOKEN"] = token;
      }
      const sources = [
        "fop.config",
        "default.xml",
        "tree.xml",
        "ContentEditorSystemDef.xml",
        "InstallPackages.xml",
        "InstallPackages.upgrade.xml",
        "sys_DatabaseFunctionDefs.xml",
        "velocity.properties",
        "velocity-precompile.properties",
        "tools.xml",
      ];
      const bySource = {};
      for (const sourceFile of sources) {
        const response = await fetch(
          `${baseUrl}/Rhythmyx/services/configcatalog?sourceFile=${encodeURIComponent(sourceFile)}`,
          { headers },
        );
        if (!response.ok) {
          throw new Error(
            `configcatalog fetch failed for ${sourceFile}: HTTP ${response.status}`,
          );
        }
        const data = await response.json();
        const rows = Array.isArray(data)
          ? data
          : data.ConfigurationCatalogEntry || data.entries;
        if (!Array.isArray(rows)) {
          throw new Error(
            `Unexpected configcatalog shape for ${sourceFile}: ${Object.keys(data).join(",")}`,
          );
        }
        bySource[sourceFile] = rows;
      }
      return bySource;
    }, BASE_URL);

    const allEntries = Object.values(summary).flat();
    test.skip(
      allEntries.length === 0,
      "no remaining deployed config files discovered on this cell layout",
    );
    for (const [sourceFile, entries] of Object.entries(summary)) {
      for (const entry of entries) {
        expect(entry.readOnly, `${sourceFile}:${entry.key}`).toBe(true);
        expect(entry.visibility, `${sourceFile}:${entry.key}`).toBe("ADMIN");
        if (entry.secret && entry.secretConfigured) {
          expect(entry.currentValue, `${sourceFile}:${entry.key}`).toBe("********");
        }
      }
    }
    const cacheTimeout = (summary["ContentEditorSystemDef.xml"] || []).find(
      (e) => e.key === "contentEditorSystemDef.cacheTimeout",
    );
    if (cacheTimeout) {
      expect(cacheTimeout.category).toBe("Server");
      expect(String(cacheTimeout.currentValue)).toBe("15");
    }
    const velocitySetting = (summary["velocity.properties"] || []).find(
      (e) => e.key === "velocity.parser.space_gobbling",
    );
    if (velocitySetting) {
      expect(velocitySetting.category).toBe("Server");
    }
  });

  test("Reset to default confirms first and is disabled when unmodified or read-only (#9481)", async ({
    page,
  }) => {
    // Deterministic intercept: a modified bindPort (resettable), an unmodified
    // consoleColumns (already at default), and a read-only logger entry.
    const consoleErrors = watchConsole(page);
    const modifiedPort = {
      ...PORT_ENTRY,
      currentValue: "8080",
      modifiedFromDefault: true,
    };
    const readonlyModified = { ...LOGGER_ENTRY, modifiedFromDefault: true, readOnly: true };
    const entries = [modifiedPort, CONSOLE_ENTRY, readonlyModified];
    let resetPosts = 0;
    await page.route("**/configcatalog**", async (route) => {
      // Server-driven facets (#9482): serve the facets payload before any list/detail branch.
      if (route.request().url().includes("/configcatalog/facets")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(FACETS_PAYLOAD),
        });
      }
      const request = route.request();
      if (request.method() === "POST" && request.url().includes("/bindPort/reset")) {
        resetPosts += 1;
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ...modifiedPort,
            currentValue: "9992",
            modifiedFromDefault: false,
            pendingRestart: true,
          }),
        });
      }
      if (request.method() !== "GET") {
        return route.continue();
      }
      // Single-key inspect GET returns the entry object; the list GET returns the array
      // (peer intercept pattern, e.g. the #9067 visibility test).
      const url = request.url();
      const single = entries.find((e) => url.includes(`/configcatalog/${e.key}`));
      if (single && !url.includes("/history")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(single),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(entries),
      });
    });

    // #9560: reset confirmation is the in-app Admin dialog, never a native
    // browser dialog. Record any native dialog so the assertions below can
    // prove none fired (dismissing defensively so a regression cannot hang).
    const nativeDialogMessages = [];
    page.on("dialog", async (dialog) => {
      nativeDialogMessages.push(dialog.message());
      await dialog.dismiss();
    });

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    // Unmodified entry: reset disabled (already at its shipped default).
    await page.getByTestId("config-inspect-consoleColumns").click();
    await expect(page.getByTestId("config-detail")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("config-reset-button")).toBeDisabled();
    await page.getByTestId("config-detail-close").click();

    // Modified entry: reset enabled; the in-app confirmation opens (no native
    // browser dialog), and cancelling it sends no request (#9560).
    await page.getByTestId("config-inspect-bindPort").click();
    await expect(page.getByTestId("config-detail")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("config-reset-button")).toBeEnabled();
    await page.getByTestId("config-reset-button").click();
    await expect(page.getByTestId("config-reset-confirm")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("config-reset-confirm-body")).toContainText("bindPort");
    expect(nativeDialogMessages).toEqual([]);
    expect(resetPosts).toBe(0);
    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9560-config-reset-confirm.png",
      ),
    });
    await page.getByTestId("config-reset-confirm-cancel").click();
    await expect(page.getByTestId("config-reset-confirm")).toHaveCount(0);
    expect(resetPosts).toBe(0);
    await expect(page.getByTestId("config-detail-current")).toContainText("8080");

    // Escape likewise aborts the in-app confirmation without a request (#9560).
    await page.getByTestId("config-reset-button").click();
    await expect(page.getByTestId("config-reset-confirm")).toBeVisible({ timeout: 10_000 });
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("config-reset-confirm")).toHaveCount(0);
    expect(nativeDialogMessages).toEqual([]);
    expect(resetPosts).toBe(0);

    // Confirming in-app POSTs the reset and restores the shipped default (9992).
    await page.getByTestId("config-reset-button").click();
    await expect(page.getByTestId("config-reset-confirm")).toBeVisible({ timeout: 10_000 });
    await page.getByTestId("config-reset-confirm-ok").click();
    expect(nativeDialogMessages).toEqual([]);
    await expect(page.getByTestId("config-edit-success")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("config-edit-success")).toContainText("Reset");
    await expect(page.getByTestId("config-detail-current")).toContainText("9992");
    await expect(page.getByTestId("config-reset-button")).toBeDisabled();
    expect(resetPosts).toBe(1);

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9481-config-reset.png",
      ),
    });

    // Read-only entry: reset disabled even though modified-from-default.
    await page.getByTestId("config-detail-close").click();
    await page
      .getByTestId("config-inspect-log4j2.logger.com.percussion.level")
      .click();
    await expect(page.getByTestId("config-detail")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("config-reset-button")).toBeDisabled();

    assertQuietConsole(consoleErrors);
  });

  test("Panel Escape asks in-app before discarding dirty detail/import edits and restores focus (#9562, #9656)", async ({
    page,
  }) => {
    // Deterministic intercept: one modified bindPort entry (same pattern as
    // the #9560 reset test above). No write endpoints are expected on the
    // Escape paths below; any non-GET is passed through and counted nowhere.
    const consoleErrors = watchConsole(page);
    const modifiedPort = {
      ...PORT_ENTRY,
      currentValue: "8080",
      modifiedFromDefault: true,
    };
    const entries = [modifiedPort];
    await page.route("**/configcatalog**", async (route) => {
      if (route.request().url().includes("/configcatalog/facets")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(FACETS_PAYLOAD),
        });
      }
      const request = route.request();
      if (request.method() !== "GET") {
        return route.continue();
      }
      const url = request.url();
      const single = entries.find((e) => url.includes(`/configcatalog/${e.key}`));
      if (single && !url.includes("/history")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(single),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(entries),
      });
    });

    // #9656: discarding dirty edits must use the in-app Admin dialog, never
    // a native browser dialog. Record any native dialog so the assertions
    // below can prove none fired (dismissing defensively so a regression
    // cannot hang the run).
    const nativeDialogMessages = [];
    page.on("dialog", async (dialog) => {
      nativeDialogMessages.push(dialog.message());
      await dialog.dismiss();
    });

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    // --- Detail panel: dirty edit + Escape asks in-app first (#9656). ---
    await page.getByTestId("config-inspect-bindPort").click();
    await expect(page.getByTestId("config-detail")).toBeVisible({ timeout: 20_000 });
    await page.getByTestId("config-edit-input").fill("9090");

    await page.keyboard.press("Escape");
    await expect(page.getByTestId("config-unsaved-confirm")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("config-unsaved-confirm-body")).toContainText(
      "unsaved changes",
    );
    await expect(page.getByTestId("config-unsaved-confirm-cancel")).toBeFocused();
    expect(nativeDialogMessages).toEqual([]);
    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9656-config-unsaved-confirm.png",
      ),
    });

    // Cancel preserves the panel and the unsaved edit, focus back in the editor.
    await page.getByTestId("config-unsaved-confirm-cancel").click();
    await expect(page.getByTestId("config-unsaved-confirm")).toHaveCount(0);
    await expect(page.getByTestId("config-detail")).toBeVisible();
    await expect(page.getByTestId("config-edit-input")).toHaveValue("9090");
    await expect(page.getByTestId("config-edit-input")).toBeFocused();
    expect(nativeDialogMessages).toEqual([]);

    // OK discards the edit, closes the panel, and returns focus to the
    // invoking row inspect button (#9562 focus restoration).
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("config-unsaved-confirm")).toBeVisible({ timeout: 10_000 });
    await page.getByTestId("config-unsaved-confirm-ok").click();
    await expect(page.getByTestId("config-detail")).toHaveCount(0);
    await expect(page.getByTestId("config-inspect-bindPort")).toBeFocused();
    expect(nativeDialogMessages).toEqual([]);

    // --- Detail panel: clean Escape closes directly, no dialog (#9562). ---
    await page.getByTestId("config-inspect-bindPort").click();
    await expect(page.getByTestId("config-detail")).toBeVisible({ timeout: 20_000 });
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("config-detail")).toHaveCount(0);
    await expect(page.getByTestId("config-unsaved-confirm")).toHaveCount(0);
    await expect(page.getByTestId("config-inspect-bindPort")).toBeFocused();
    expect(nativeDialogMessages).toEqual([]);

    // --- Import panel: dirty content + Escape asks in-app first (#9656). ---
    await page.getByTestId("config-import-button").click();
    await expect(page.getByTestId("config-import-panel")).toBeVisible({ timeout: 20_000 });
    await page
      .getByTestId("config-import-textarea")
      .fill('{"schemaVersion":"1","entries":[]}');

    await page.keyboard.press("Escape");
    await expect(page.getByTestId("config-unsaved-confirm")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("config-unsaved-confirm-body")).toContainText(
      "unsaved changes",
    );
    expect(nativeDialogMessages).toEqual([]);

    // Escape on the focused Cancel button cancels only the dialog: the
    // pasted content survives and focus returns to the textarea.
    await expect(page.getByTestId("config-unsaved-confirm-cancel")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("config-unsaved-confirm")).toHaveCount(0);
    await expect(page.getByTestId("config-import-panel")).toBeVisible();
    await expect(page.getByTestId("config-import-textarea")).toHaveValue(
      '{"schemaVersion":"1","entries":[]}',
    );
    await expect(page.getByTestId("config-import-textarea")).toBeFocused();
    expect(nativeDialogMessages).toEqual([]);

    // OK discards the content and returns focus to the Import toolbar button.
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("config-unsaved-confirm")).toBeVisible({ timeout: 10_000 });
    await page.getByTestId("config-unsaved-confirm-ok").click();
    await expect(page.getByTestId("config-import-panel")).toHaveCount(0);
    await expect(page.getByTestId("config-import-button")).toBeFocused();
    expect(nativeDialogMessages).toEqual([]);

    // --- Import panel: clean Escape closes directly, no dialog (#9562). ---
    await page.getByTestId("config-import-button").click();
    await expect(page.getByTestId("config-import-panel")).toBeVisible({ timeout: 20_000 });
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("config-import-panel")).toHaveCount(0);
    await expect(page.getByTestId("config-unsaved-confirm")).toHaveCount(0);
    await expect(page.getByTestId("config-import-button")).toBeFocused();

    // --- Stacked panels: Escape closes the top-most panel first (#9562). ---
    await page.getByTestId("config-inspect-bindPort").click();
    await expect(page.getByTestId("config-detail")).toBeVisible({ timeout: 20_000 });
    await page.getByTestId("config-import-button").click();
    await expect(page.getByTestId("config-import-panel")).toBeVisible({ timeout: 20_000 });
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("config-import-panel")).toHaveCount(0);
    await expect(page.getByTestId("config-detail")).toBeVisible();
    await expect(page.getByTestId("config-import-button")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("config-detail")).toHaveCount(0);
    await expect(page.getByTestId("config-inspect-bindPort")).toBeFocused();
    expect(nativeDialogMessages).toEqual([]);

    assertQuietConsole(consoleErrors);
  });

  test("live reset restores the shipped default and audits RESET (#9481)", async ({ page }) => {
    const consoleErrors = watchConsole(page);
    // #9560: the live reset must use the in-app dialog, never a native one.
    const nativeDialogMessages = [];
    page.on("dialog", async (dialog) => {
      nativeDialogMessages.push(dialog.message());
      await dialog.dismiss();
    });
    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    // responseCloseDelay is a live-reload integer key shipping with default 10: safe to
    // edit on the QA cell and to reset back to the shipped default at the end of the test.
    await page.getByTestId("config-search-input").fill("responseCloseDelay");
    await page.getByTestId("config-refresh").click();
    await expect(page.getByTestId("config-row-responseCloseDelay")).toBeVisible({
      timeout: 20_000,
    });
    await page.getByTestId("config-inspect-responseCloseDelay").click();
    await expect(page.getByTestId("config-detail")).toBeVisible({ timeout: 20_000 });

    const editInput = page.getByTestId("config-edit-input");
    const initial = await editInput.inputValue();
    const edited = initial === "25" ? "30" : "25";
    await editInput.fill(edited);
    await page.getByTestId("config-save-button").click();
    await expect(page.getByTestId("config-edit-success")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("config-detail-current")).toContainText(edited);
    await expect(page.getByTestId("config-reset-button")).toBeEnabled();

    // One-click reset: the in-app confirmation names the key, then the shipped
    // default (10) returns after OK; no native browser dialog fires (#9560).
    await page.getByTestId("config-reset-button").click();
    await expect(page.getByTestId("config-reset-confirm")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("config-reset-confirm-body")).toContainText(
      "responseCloseDelay",
    );
    expect(nativeDialogMessages).toEqual([]);
    await page.getByTestId("config-reset-confirm-ok").click();
    await expect(page.getByTestId("config-edit-success")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("config-edit-success")).toContainText("Reset");
    expect(nativeDialogMessages).toEqual([]);
    await expect(page.getByTestId("config-detail-current")).toContainText("10");
    await expect(page.getByTestId("config-edit-input")).toHaveValue("10", {
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-reset-button")).toBeDisabled();

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9481-config-reset-live.png",
      ),
    });

    // The durable audit trail records the reset as action=RESET with the default as new
    // value (peer pattern: authenticated page.request + WRAP_ROOT_VALUE unwrap).
    const auditResponse = await page.request.get(
      `${BASE_URL}/Rhythmyx/services/configcatalog/audit?key=responseCloseDelay&action=RESET`,
    );
    expect(auditResponse.ok()).toBeTruthy();
    const auditBody = await auditResponse.json();
    // On a fresh cell this query matches exactly the one RESET row just written, which the
    // mapped-JSON writer emits as a bare object (not an array) — normalize before asserting
    // (#9753); on warm cells the 2+-row array form normalizes identically.
    const entries = auditEntriesOf(auditBody);
    expect(entries.length).toBeGreaterThanOrEqual(1);
    for (const row of entries) {
      expect(row.action).toBe("RESET");
      expect(row.key).toBe("responseCloseDelay");
    }
    // Newest first: the reset just performed restored the shipped default 10. (The audit
    // JSON layer may carry numeric-looking values unquoted, so compare textually.)
    expect(String(entries[0].newValueMasked)).toBe("10");

    await settleConfigurationCatalogNetwork(page);
    assertQuietConsole(consoleErrors);
  });

  test("non-Admin never mounts the configuration tab", async ({ page }) => {
    await loginAsEditor(page);
    await gotoConfigurationCatalogShell(page);
    // RequireRole gate → navigate home; Admin shell must not mount.
    await expect(page.getByTestId("perc-configuration-section")).toHaveCount(0, {
      timeout: 15_000,
    });
    await expect(page.getByTestId("perc-admin-shell")).toHaveCount(0);
  });

  test("server-driven facets populate filter options and pill counts (#9482)", async ({
    page,
  }) => {
    const consoleErrors = watchConsole(page);
    const catalogRequests = [];
    const CUSTOM_FACETS = {
      categories: ["CustomDomain", "Server"],
      sourceFiles: ["custom.properties", "server.properties"],
      total: 9,
      modifiedCount: 4,
      pendingRestartCount: 2,
      readOnlyCount: 5,
      writableCount: 4,
    };
    page.on("request", (request) => {
      if (request.url().includes("/services/configcatalog")) {
        catalogRequests.push(request.url());
      }
    });
    await page.route("**/configcatalog**", async (route) => {
      const url = route.request().url();
      if (url.includes("/configcatalog/facets")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(CUSTOM_FACETS),
        });
      }
      if (route.request().method() !== "GET") {
        return route.continue();
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([{ ...PORT_ENTRY }]),
      });
    });

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    // Server facets drive the dropdowns: a category/source absent from any TS constant appears.
    await expect(
      page.locator('#perc-config-category option[value="CustomDomain"]'),
    ).toHaveCount(1, { timeout: 20_000 });
    await expect(
      page.locator('#perc-config-source option[value="custom.properties"]'),
    ).toHaveCount(1);
    // Summary counts render on the Show pills and browse toggles.
    await expect(page.getByTestId("config-access-all")).toContainText("(9)");
    await expect(page.getByTestId("config-access-writable")).toContainText("(4)");
    await expect(page.getByTestId("config-access-readonly")).toContainText("(5)");

    // Toggling Show/Read-only and Modified-only sends the server-side browse filter params.
    await page.getByTestId("config-access-readonly").click();
    await page.getByTestId("config-modified-only").check();
    await expect
      .poll(() => catalogRequests.some((url) => url.includes("readOnly=true")))
      .toBe(true);
    await expect
      .poll(() => catalogRequests.some((url) => url.includes("modifiedOnly=true")))
      .toBe(true);

    await settleConfigurationCatalogNetwork(page);
    assertQuietConsole(consoleErrors);
  });

  test("Admin edits a WebAuthn AAGUID list with the chip editor, saves, and rolls back (#9483)", async ({
    page,
  }) => {
    const consoleErrors = watchConsole(page);
    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    // allowedOrigins is a list key: the detail editor renders chips plus the origin-URL format
    // hint instead of a raw comma-delimited text input (inspect only — nothing saved here).
    await page.getByTestId("config-search-input").fill("allowedOrigins");
    await page.getByTestId("config-refresh").click();
    await expect(page.getByTestId("config-row-allowedOrigins")).toBeVisible({
      timeout: 20_000,
    });
    await page.getByTestId("config-inspect-allowedOrigins").click();
    await expect(page.getByTestId("config-detail")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("config-list-editor")).toBeVisible();
    await expect(page.getByTestId("config-edit-input")).toHaveCount(0);
    await expect(page.getByTestId("config-list-token-0")).toContainText("*");
    await expect(page.getByTestId("config-list-hint")).toContainText("origin URL");
    await expect(page.getByTestId("config-list-hint")).toContainText("allow any origin");
    await page.getByTestId("config-detail-close").click();

    // auth.webauthn.allowedOrigins is also an origin list, but '*' is invalid there
    // (PSWebAuthnConfigResolver rejects an origin with no scheme/host): the hint must be
    // wildcard-free and must not repeat the CORS advice (inspect only — nothing saved).
    await page.getByTestId("config-search-input").fill("auth.webauthn.allowedOrigins");
    await page.getByTestId("config-refresh").click();
    await expect(page.getByTestId("config-row-auth.webauthn.allowedOrigins")).toBeVisible({
      timeout: 20_000,
    });
    await page.getByTestId("config-inspect-auth.webauthn.allowedOrigins").click();
    await expect(page.getByTestId("config-detail")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("config-list-editor")).toBeVisible();
    await expect(page.getByTestId("config-list-hint")).toContainText("origin URL");
    await expect(page.getByTestId("config-list-hint")).toContainText("not allowed");
    await expect(page.getByTestId("config-list-hint")).not.toContainText("allow any origin");
    await page.getByTestId("config-detail-close").click();

    // noCacheTemplates template names match case-sensitively on the server
    // (PSVelocityAssembler List.contains): 'Article' must be accepted next to 'article'
    // as a chip (inspect only — close without saving so the cell value is untouched).
    await page.getByTestId("config-search-input").fill("noCacheTemplates");
    await page.getByTestId("config-refresh").click();
    await expect(page.getByTestId("config-row-noCacheTemplates")).toBeVisible({
      timeout: 20_000,
    });
    await page.getByTestId("config-inspect-noCacheTemplates").click();
    await expect(page.getByTestId("config-detail")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("config-list-editor")).toBeVisible();
    const noCacheInitial = await page.locator("[data-testid^='config-list-token-']").count();
    const noCacheDraft = page.getByTestId("config-list-input");
    await noCacheDraft.fill("article");
    await page.getByTestId("config-list-add-button").click();
    await expect(page.getByTestId("config-list-error")).toHaveCount(0);
    await noCacheDraft.fill("Article");
    await page.getByTestId("config-list-add-button").click();
    await expect(page.getByTestId("config-list-error")).toHaveCount(0);
    await expect(page.locator("[data-testid^='config-list-token-']")).toHaveCount(
      noCacheInitial + 2,
    );
    await page.getByTestId("config-detail-close").click();

    // auth.webauthn.allowedAaguids is a live-reload list key shipping empty: safe to edit on
    // the QA cell and to restore via rollback at the end of the test.
    const aaguid = "123e4567-e89b-12d3-a456-426614174000";
    await page.getByTestId("config-search-input").fill("auth.webauthn.allowedAaguids");
    await page.getByTestId("config-refresh").click();
    await expect(page.getByTestId("config-row-auth.webauthn.allowedAaguids")).toBeVisible({
      timeout: 20_000,
    });
    await page.getByTestId("config-inspect-auth.webauthn.allowedAaguids").click();
    await expect(page.getByTestId("config-detail")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("config-list-editor")).toBeVisible();
    await expect(page.getByTestId("config-list-hint")).toContainText("AAGUID");

    const initialCount = await page
      .locator("[data-testid^='config-list-token-']")
      .count();
    const addedIndex = initialCount;

    // Add via Enter (whitespace trimmed); Enter must add a chip, not submit the save form.
    const draft = page.getByTestId("config-list-input");
    await draft.fill(`  ${aaguid}  `);
    await draft.press("Enter");
    await expect(page.getByTestId(`config-list-token-${addedIndex}`)).toContainText(aaguid);
    await expect(draft).toHaveValue("");
    await expect(page.getByTestId("config-edit-success")).toHaveCount(0);

    // Duplicate entry is rejected inline; blank entry is rejected inline; chips unchanged.
    await draft.fill(aaguid);
    await page.getByTestId("config-list-add-button").click();
    await expect(page.getByTestId("config-list-error")).toContainText("Duplicate", {
      timeout: 20_000,
    });
    await draft.fill("   ");
    await draft.press("Enter");
    await expect(page.getByTestId("config-list-error")).toContainText("blank", {
      timeout: 20_000,
    });
    await expect(page.locator("[data-testid^='config-list-token-']")).toHaveCount(
      initialCount + 1,
    );

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9483-config-list-chips.png",
      ),
    });

    // Save round-trips the chip as the comma-separated value the REST API stores.
    await page.getByTestId("config-save-button").click();
    await expect(page.getByTestId("config-edit-success")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("config-detail-current")).toContainText(aaguid);

    // Keyboard removal: focus the chip remove button and activate it with Enter.
    const removeAdded = page.getByTestId(`config-list-remove-${addedIndex}`);
    await removeAdded.focus();
    await removeAdded.press("Enter");
    await expect(page.getByTestId(`config-list-token-${addedIndex}`)).toHaveCount(0);

    // Rollback restores the pre-edit backup, returning the cell to its shipped state.
    // #9702: confirm the affected-keys dialog first.
    await page.getByTestId("config-rollback-button").click();
    await expect(page.getByTestId("config-rollback-confirm")).toBeVisible({ timeout: 20_000 });
    await page.getByTestId("config-rollback-confirm-ok").click();
    await expect(page.getByTestId("config-edit-success")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("config-detail-current")).not.toContainText(aaguid);
    await settleConfigurationCatalogNetwork(page);
    assertQuietConsole(consoleErrors);
  });

  test("catalog table sorts, paginates, and resets to page 1 on search change (#9654)", async ({
    page,
  }) => {
    const consoleErrors = watchConsole(page);
    // 30 reversed-order entries: proves client-side sorting/pagination over the
    // filtered list without depending on the live catalog size.
    const entries = Array.from({ length: 30 }, (_, i) => ({
      ...PORT_ENTRY,
      key: `paged-${String(30 - i).padStart(2, "0")}`,
      displayName: `Paged ${30 - i}`,
    }));
    await page.route("**/configcatalog**", async (route) => {
      const url = route.request().url();
      if (url.includes("/configcatalog/facets")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            categories: ["Server"],
            sourceFiles: ["server.properties"],
            total: 30,
            modifiedCount: 0,
            pendingRestartCount: 0,
            readOnlyCount: 0,
            writableCount: 30,
          }),
        });
      }
      if (route.request().method() !== "GET") {
        return route.continue();
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(entries),
      });
    });

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    // Default page size 25: first page summary + bounded pager.
    await expect(page.getByTestId("config-page-summary")).toContainText(
      "Showing 1–25 of 30 entries",
      { timeout: 20_000 },
    );
    await expect(page.locator("[data-testid^='config-row-paged-']")).toHaveCount(25);
    await expect(page.getByTestId("config-page-prev")).toBeDisabled();
    await expect(page.getByTestId("config-page-next")).toBeEnabled();

    await page.getByTestId("config-page-next").click();
    await expect(page.getByTestId("config-page-summary")).toContainText(
      "Showing 26–30 of 30 entries",
    );
    await expect(page.locator("[data-testid^='config-row-paged-']")).toHaveCount(5);
    await expect(page.getByTestId("config-page-next")).toBeDisabled();

    // Back to page 1, then sort by key: ascending puts paged-01 first (aria-sort on <th>),
    // a second click flips to descending with paged-30 first.
    await page.getByTestId("config-page-prev").click();
    await page.getByTestId("config-sort-key").click();
    await expect(page.getByTestId("config-col-key")).toHaveAttribute("aria-sort", "ascending");
    await expect(page.locator("[data-testid^='config-row-paged-']").first()).toHaveAttribute(
      "data-testid",
      "config-row-paged-01",
    );
    await page.getByTestId("config-sort-key").click();
    await expect(page.getByTestId("config-col-key")).toHaveAttribute("aria-sort", "descending");
    await expect(page.locator("[data-testid^='config-row-paged-']").first()).toHaveAttribute(
      "data-testid",
      "config-row-paged-30",
    );

    // Page-size selector: All shows every filtered row in one page.
    await page.getByTestId("config-page-size").selectOption("all");
    await expect(page.getByTestId("config-page-summary")).toContainText(
      "Showing 1–30 of 30 entries",
    );
    await expect(page.locator("[data-testid^='config-row-paged-']")).toHaveCount(30);

    // Switching back to 25 and paging forward, then changing the search term resets to page 1.
    await page.getByTestId("config-page-size").selectOption("25");
    await page.getByTestId("config-page-next").click();
    await expect(page.getByTestId("config-page-summary")).toContainText(
      "Showing 26–30 of 30 entries",
    );
    await page.getByTestId("config-search-input").fill("paged");
    await expect(page.getByTestId("config-page-summary")).toContainText(
      "Showing 1–25 of 30 entries",
    );

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9654-config-catalog-pagination.png",
      ),
    });
    await settleConfigurationCatalogNetwork(page);
    assertQuietConsole(consoleErrors);
  });

  test("Bulk reset selects modified writable rows, previews diffs, and applies in-app (#9655)", async ({
    page,
  }) => {
    const consoleErrors = watchConsole(page);
    const nativeDialogMessages = [];
    page.on("dialog", async (dialog) => {
      nativeDialogMessages.push(dialog.message());
      await dialog.dismiss();
    });
    const modifiedPort = {
      ...PORT_ENTRY,
      currentValue: "8080",
      modifiedFromDefault: true,
    };
    const modifiedDelay = {
      ...CONSOLE_ENTRY,
      key: "responseCloseDelay",
      displayName: "Response close delay",
      currentValue: "25",
      modifiedFromDefault: true,
    };
    const readonlyModified = { ...LOGGER_ENTRY, modifiedFromDefault: true, readOnly: true };
    const entries = [
      modifiedPort,
      modifiedDelay,
      CONSOLE_ENTRY,
      readonlyModified,
    ];
    const bulkRequests = [];
    await page.route("**/configcatalog**", async (route) => {
      const request = route.request();
      const url = request.url();
      if (url.includes("/configcatalog/facets")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(FACETS_PAYLOAD),
        });
      }
      if (request.method() === "POST" && url.includes("/configcatalog/reset-bulk")) {
        const body = request.postDataJSON();
        const payload =
          body.ConfigurationCatalogBulkResetRequest ?? body;
        bulkRequests.push(payload);
        const rows = (payload.keys ?? []).map((key) => {
          const entry = entries.find((e) => e.key === key);
          return {
            key,
            sourceFile: entry?.sourceFile ?? "server.properties",
            currentValue: entry?.currentValue,
            defaultValue: entry?.defaultValue,
            status: "CHANGED",
            restartRequired: entry?.restartRequired === true,
            validationError: null,
          };
        });
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            dryRun: payload.dryRun !== false,
            applied: payload.dryRun === false,
            requestedCount: rows.length,
            changedCount: rows.length,
            unchangedCount: 0,
            invalidCount: 0,
            appliedCount: payload.dryRun === false ? rows.length : 0,
            restartRequiredKeys: rows
              .filter((r) => r.restartRequired)
              .map((r) => r.key),
            backupFileNames:
              payload.dryRun === false
                ? ["server.properties.bak.20260101000000000"]
                : [],
            rows,
          }),
        });
      }
      if (request.method() !== "GET") {
        return route.continue();
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(entries),
      });
    });

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    await expect(page.getByTestId("config-row-bindPort")).toBeVisible({
      timeout: 20_000,
    });
    const bulkButton = page.getByTestId("config-bulk-reset-button");
    await expect(bulkButton).toBeDisabled();
    await expect(page.getByTestId("config-select-consoleColumns")).toBeDisabled();
    await expect(
      page.getByTestId("config-select-log4j2.logger.com.percussion.level"),
    ).toBeDisabled();

    // Select-all-visible picks only the two modified writable entries.
    await page.getByTestId("config-select-all").check();
    await expect(bulkButton).toBeEnabled();
    await expect(bulkButton).toContainText("Reset selected (2)");
    await expect(page.getByTestId("config-select-bindPort")).toBeChecked();
    await expect(page.getByTestId("config-select-responseCloseDelay")).toBeChecked();
    await expect(page.getByTestId("config-select-consoleColumns")).not.toBeChecked();

    // Narrow to one key: the preview shows the exact current-to-default diff.
    await page.getByTestId("config-select-responseCloseDelay").uncheck();
    await expect(bulkButton).toContainText("Reset selected (1)");
    await bulkButton.click();
    await expect(page.getByTestId("config-bulk-reset-panel")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-bulk-reset-current-bindPort")).toContainText(
      "8080",
    );
    await expect(page.getByTestId("config-bulk-reset-default-bindPort")).toContainText(
      "9992",
    );
    await expect(page.getByTestId("config-bulk-reset-status-bindPort")).toContainText(
      "CHANGED",
    );
    expect(bulkRequests[0]).toEqual({ keys: ["bindPort"], dryRun: true });

    // Apply opens the in-app confirmation dialog (no native browser dialog).
    await page.getByTestId("config-bulk-reset-apply-button").click();
    await expect(page.getByTestId("config-bulk-reset-confirm")).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.getByTestId("config-bulk-reset-confirm-body")).toContainText(
      "1 selected keys",
    );
    expect(nativeDialogMessages).toEqual([]);
    await page.getByTestId("config-bulk-reset-confirm-cancel").click();
    await expect(page.getByTestId("config-bulk-reset-confirm")).toHaveCount(0);
    expect(bulkRequests).toHaveLength(1);

    await page.getByTestId("config-bulk-reset-apply-button").click();
    await expect(page.getByTestId("config-bulk-reset-confirm")).toBeVisible({
      timeout: 10_000,
    });
    await page.getByTestId("config-bulk-reset-confirm-ok").click();
    await expect(page.getByTestId("config-bulk-reset-success")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-bulk-reset-success")).toContainText(
      "1 keys reset",
    );
    expect(bulkRequests[1]).toEqual({ keys: ["bindPort"], dryRun: false });
    expect(nativeDialogMessages).toEqual([]);
    // Refresh after apply: pending-restart indicator covers the reset key and selection clears.
    await expect(page.getByTestId("config-pending-restart-banner")).toContainText(
      "bindPort",
      { timeout: 20_000 },
    );
    await expect(bulkButton).toBeDisabled();

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9655-config-catalog-bulk-reset.png",
      ),
    });
    await settleConfigurationCatalogNetwork(page);
    assertQuietConsole(consoleErrors);
  });

  test("live bulk reset previews and resets a modified key with RESET audit (#9655)", async ({
    page,
  }) => {
    const consoleErrors = watchConsole(page);
    const nativeDialogMessages = [];
    page.on("dialog", async (dialog) => {
      nativeDialogMessages.push(dialog.message());
      await dialog.dismiss();
    });
    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    // responseCloseDelay is a live-reload integer key (default 10) — safe to edit on the QA
    // cell and to reset back to its shipped default through the bulk flow.
    await page.getByTestId("config-search-input").fill("responseCloseDelay");
    await page.getByTestId("config-refresh").click();
    await expect(page.getByTestId("config-row-responseCloseDelay")).toBeVisible({
      timeout: 20_000,
    });
    await page.getByTestId("config-inspect-responseCloseDelay").click();
    await expect(page.getByTestId("config-detail")).toBeVisible({ timeout: 20_000 });
    const editInput = page.getByTestId("config-edit-input");
    const initial = await editInput.inputValue();
    const edited = initial === "25" ? "30" : "25";
    await editInput.fill(edited);
    await page.getByTestId("config-save-button").click();
    await expect(page.getByTestId("config-edit-success")).toBeVisible({
      timeout: 20_000,
    });
    await page.getByTestId("config-detail-close").click();

    await page.getByTestId("config-select-responseCloseDelay").check();
    await page.getByTestId("config-bulk-reset-button").click();
    await expect(page.getByTestId("config-bulk-reset-panel")).toBeVisible({
      timeout: 20_000,
    });
    await expect(
      page.getByTestId("config-bulk-reset-current-responseCloseDelay"),
    ).toContainText(edited);
    await expect(
      page.getByTestId("config-bulk-reset-default-responseCloseDelay"),
    ).toContainText("10");
    await page.getByTestId("config-bulk-reset-apply-button").click();
    await expect(page.getByTestId("config-bulk-reset-confirm")).toBeVisible({
      timeout: 10_000,
    });
    await page.getByTestId("config-bulk-reset-confirm-ok").click();
    await expect(page.getByTestId("config-bulk-reset-success")).toBeVisible({
      timeout: 20_000,
    });
    expect(nativeDialogMessages).toEqual([]);
    await settleConfigurationCatalogNetwork(page);
    await expect(
      page.getByTestId("config-current-responseCloseDelay"),
    ).toContainText("10", { timeout: 20_000 });

    const auditResponse = await page.request.get(
      `${BASE_URL}/Rhythmyx/services/configcatalog/audit?key=responseCloseDelay&action=RESET`,
    );
    expect(auditResponse.ok()).toBeTruthy();
    const auditBody = await auditResponse.json();
    // Same mapped-JSON singleton/empty normalization as the single-reset audit check (#9753).
    const entries = auditEntriesOf(auditBody);
    expect(entries.length).toBeGreaterThanOrEqual(1);
    for (const row of entries) {
      expect(row.action).toBe("RESET");
      expect(row.key).toBe("responseCloseDelay");
    }
    expect(String(entries[0].newValueMasked)).toBe("10");

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9655-config-catalog-bulk-reset-live.png",
      ),
    });
    await settleConfigurationCatalogNetwork(page);
    assertQuietConsole(consoleErrors);
  });

  test("filtered view and selected key restore from the URL after reload; detail audit shortcut opens pre-filtered audit (#9795)", async ({
    page,
  }) => {
    const consoleErrors = watchConsole(page);
    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    // Drive the UI into a filtered + inspected state; the address bar must
    // mirror it (q= search draft, key= inspected entry) for sharing/reload.
    await page.getByTestId("config-search-input").fill("bindPort");
    await page.getByTestId("config-refresh").click();
    await expect(page.getByTestId("config-row-bindPort")).toBeVisible({
      timeout: 20_000,
    });
    await page.getByTestId("config-inspect-bindPort").click();
    await expect(page.getByTestId("config-detail")).toBeVisible({
      timeout: 20_000,
    });
    await expect
      .poll(() => new URL(page.url()).searchParams.get("key"), {
        timeout: 10_000,
      })
      .toBe("bindPort");
    expect(new URL(page.url()).searchParams.get("q")).toBe("bindPort");

    // Reloading the current URL restores the exact filters and the detail.
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("perc-configuration-section")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-detail")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-search-input")).toHaveValue("bindPort");
    await expect(
      page.getByTestId("config-detail").getByText("bindPort").first(),
    ).toBeVisible();

    // Per-key audit shortcut: opens the audit panel pre-filtered to the key.
    await page.getByTestId("config-detail-audit-button").click();
    await expect(page.getByTestId("config-audit-panel")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-audit-filter-key")).toHaveValue(
      "bindPort",
    );

    // Cluster table a11y (#9795): when the live cell has pending-restart
    // records, the expanded cluster table carries its localized label. The
    // strict always-rendered assertion lives in the Vitest suite; here the
    // banner state is server data, so only assert when the toggle exists.
    const clusterToggle = page.getByTestId(
      "config-pending-restart-cluster-toggle",
    );
    if (await clusterToggle.isVisible()) {
      await clusterToggle.click();
      await expect(
        page.getByTestId("config-pending-restart-cluster-table"),
      ).toBeVisible({ timeout: 20_000 });
      await expect(
        page.getByTestId("config-pending-restart-cluster-table"),
      ).toHaveAttribute("aria-label", "Pending-restart cluster details");
    }

    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9795-config-catalog-deep-link.png",
      ),
    });
    await settleConfigurationCatalogNetwork(page);
    assertQuietConsole(consoleErrors);
  });

  test("Configuration entered via the Admin tab button bookmarks the configuration route and restores after reload; leaving strips catalog params (#9832)", async ({
    page,
  }) => {
    const consoleErrors = watchConsole(page);
    await loginAsAdmin(page);
    // Land on the Admin shell with no tab segment (Tasks default), then enter
    // Configuration through the shell tab button — the ordinary navigation
    // flow. The address bar must canonicalize to the configuration route so
    // the bookmarked URL reopens Configuration, not Tasks.
    await page.goto(`${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=admin&_=${Date.now()}`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page.getByTestId("perc-spa-app")).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByTestId("tab-configuration")).toBeVisible({
      timeout: 30_000,
    });
    await page.getByTestId("tab-configuration").click();
    await expect(page.getByTestId("perc-configuration-section")).toBeVisible({
      timeout: 20_000,
    });
    await expect
      .poll(() => new URL(page.url()).pathname, { timeout: 10_000 })
      .toMatch(/\/admin\/configuration$/);

    await page.getByTestId("config-search-input").fill("bindPort");
    await page.getByTestId("config-refresh").click();
    await expect(page.getByTestId("config-row-bindPort")).toBeVisible({
      timeout: 20_000,
    });
    await expect
      .poll(() => new URL(page.url()).searchParams.get("q"), {
        timeout: 10_000,
      })
      .toBe("bindPort");
    expect(new URL(page.url()).pathname).toMatch(/\/admin\/configuration$/);

    // Reloading the tab-button bookmark restores Configuration + filter.
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("perc-configuration-section")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-search-input")).toHaveValue("bindPort");

    // Leaving for another tab strips the catalog params and resets the
    // pathname so a reload stays on the tab actually shown.
    await page.getByTestId("tab-tasks").click();
    await expect
      .poll(() => new URL(page.url()).pathname, { timeout: 10_000 })
      .toMatch(/\/admin\/tasks$/);
    expect(new URL(page.url()).searchParams.has("q")).toBe(false);
    await settleConfigurationCatalogNetwork(page);
    assertQuietConsole(consoleErrors);
  });

  test("Designer opening an Admin-only ?key= deep link degrades gracefully with no detail or error (#9795)", async ({
    page,
    request,
  }) => {
    const consoleErrors = watchConsole(page);
    // Throwaway Designer-role user per the #9653 pattern (the stock Editor
    // account holds no Designer role and RequireRole bounces it Home).
    const designerName = `p9795d${Date.now() % 100000}`;
    const designerPassword = "Perc9795!DesignerXyz";
    const deleteUrl = `${BASE_URL}/Rhythmyx/services/user/user/delete/${designerName}`;
    try {
      const create = await request.post(
        `${BASE_URL}/Rhythmyx/services/user/user/create`,
        {
          headers: adminBasicAuthHeaders(),
          data: {
            User: {
              name: designerName,
              password: designerPassword,
              email: `${designerName}@example.com`,
              roles: ["Designer"],
            },
          },
        },
      );
      expect(
        create.ok(),
        `create designer user failed: ${create.status()} ${await create.text()}`,
      ).toBeTruthy();

      await login(page, designerName, designerPassword);
      // The documented spa.jsp entry form carries the config params through
      // the handoff to the path route, where the Designer-scoped lookup 404s.
      await page.goto(
        `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=admin&tab=configuration&key=bindPort&_=${Date.now()}`,
        { waitUntil: "domcontentloaded" },
      );
      await expect(page.getByTestId("perc-configuration-section")).toBeVisible({
        timeout: 30_000,
      });
      await settleConfigurationCatalogNetwork(page);
      // Graceful degradation: the browsable catalog stays, with no detail
      // panel, no inline error, and no forbidden takeover, and the key param
      // is dropped from the address bar.
      await expect(page.getByTestId("config-detail")).toHaveCount(0);
      await expect(page.getByTestId("config-detail-error")).toHaveCount(0);
      await expect(page.getByTestId("config-catalog-forbidden")).toHaveCount(0);
      await expect(page.getByTestId("config-detail-audit-button")).toHaveCount(0);
      await expect
        .poll(() => new URL(page.url()).searchParams.get("key"), {
          timeout: 10_000,
        })
        .toBeNull();
      await settleConfigurationCatalogNetwork(page);
      assertQuietConsole(consoleErrors);
    } finally {
      await page
        .goto(`${BASE_URL}/logout`, { timeout: 10_000 })
        .catch(() => undefined);
      await page.context().clearCookies();
      await request.delete(deleteUrl, { headers: adminBasicAuthHeaders() });
    }
  });

  test("live in-memory vs on-disk drift comparison, Drifted only filter, and driftedOnly API filter (#9838)", async ({
    page,
  }) => {
    const consoleErrors = watchConsole(page);
    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    // bindPort is a server.properties key: the detail panel renders the live vs on-disk
    // comparison for it. On the QA cell the running JVM loaded the same file it reads on
    // disk, so no hand-edit drift exists — assert the comparison rows render and the
    // on-disk value is present (the exact drift state stays server data).
    await page.getByTestId("config-search-input").fill("bindPort");
    await page.getByTestId("config-refresh").click();
    await expect(page.getByTestId("config-row-bindPort")).toBeVisible({
      timeout: 20_000,
    });
    await page.getByTestId("config-inspect-bindPort").click();
    await expect(page.getByTestId("config-detail")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("config-detail-current")).toBeVisible();
    await expect(page.getByTestId("config-detail-on-disk")).toBeVisible();
    const onDiskText = (await page.getByTestId("config-detail-on-disk").textContent()) ?? "";
    expect(onDiskText.trim().length).toBeGreaterThan(0);
    const driftText = (await page.getByTestId("config-detail-drift").textContent()) ?? "";
    expect(driftText).toMatch(/In sync|Drifted/);
    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9838-drift-comparison.png",
      ),
    });

    // The Drifted from disk only toggle is a server-side filter: toggling it adds
    // driftedOnly=1 to the URL and reloads the catalog through ?driftedOnly=true.
    await page.getByTestId("config-drifted-only").check();
    await expect
      .poll(() => new URL(page.url()).searchParams.get("driftedOnly"), {
        timeout: 10_000,
      })
      .toBe("1");
    await settleConfigurationCatalogNetwork(page);

    // API proof: the endpoint accepts driftedOnly=true and only returns entries flagged
    // inMemoryDrift=true (an empty list is valid on a cell with no hand-edited drift).
    const api = await page.evaluate(async (baseUrl) => {
      const response = await fetch(
        `${baseUrl}/Rhythmyx/services/configcatalog?driftedOnly=true`,
        { headers: { Accept: "application/json" } },
      );
      const body = JSON.parse(await response.text());
      const entries = Array.isArray(body)
        ? body
        : body.ConfigurationCatalogEntry || body.entries || [];
      return {
        status: response.status,
        count: entries.length,
        allDrifted: entries.every((entry) => entry.inMemoryDrift === true),
      };
    }, BASE_URL);
    expect(api.status).toBe(200);
    expect(api.allDrifted).toBe(true);

    await settleConfigurationCatalogNetwork(page);
    assertQuietConsole(consoleErrors);
  });

  test("pre-save confirmation masks high-impact diffs, Revert draft clears edits, and low-impact saves stay one click (#9821)", async ({
    page,
  }) => {
    const consoleErrors = watchConsole(page);
    const putBodies = [];
    const portEntry = {
      ...PORT_ENTRY,
      currentValue: "9992",
      defaultValue: "9992",
      modifiedFromDefault: false,
      concurrencyToken: "v1.port-token",
    };
    const liveEntry = {
      ...CONSOLE_ENTRY,
      currentValue: "110",
      defaultValue: "110",
    };
    const secretEntry = {
      ...SECRET_ENTRY,
      restartRequired: false,
    };
    const originsEntry = {
      ...ORIGINS_ENTRY,
      restartRequired: false,
      currentValue: "*",
      defaultValue: "*",
    };
    const credentialsEntry = {
      key: "allowCredentials",
      displayName: "Allow CORS credentials",
      category: "Security",
      sourceFile: "server.properties",
      dataType: "boolean",
      allowedValues: ["true", "false"],
      defaultValue: "false",
      currentValue: "false",
      secret: false,
      restartRequired: false,
      visibility: "ADMIN",
      modifiedFromDefault: false,
    };
    const entries = [portEntry, liveEntry, secretEntry, originsEntry, credentialsEntry];
    await page.route("**/configcatalog**", async (route) => {
      const request = route.request();
      const url = request.url();
      if (url.includes("/configcatalog/facets")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(FACETS_PAYLOAD),
        });
      }
      if (url.includes("/catalog/pending-restarts") || url.includes("/pending-restarts")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([]),
        });
      }
      if (request.method() === "PUT") {
        const body = request.postDataJSON();
        putBodies.push(body);
        const key = decodeURIComponent(url.split("/configcatalog/")[1].split("?")[0]);
        const existing = entries.find((entry) => entry.key === key) || liveEntry;
        const value = body?.ConfigurationValueUpdate?.value ?? "";
        const updated = existing.secret
          ? { ...existing, secretConfigured: true }
          : { ...existing, currentValue: value, modifiedFromDefault: true };
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(updated),
        });
      }
      if (request.method() !== "GET") {
        return route.continue();
      }
      const detailMatch = url.match(/\/configcatalog\/([^/?#]+)(\?|$)/);
      if (detailMatch) {
        const key = decodeURIComponent(detailMatch[1]);
        const entry = entries.find((candidate) => candidate.key === key);
        if (entry) {
          return route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify(entry),
          });
        }
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(entries),
      });
    });

    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    // Low-impact live-reload edit: one click, no confirmation dialog.
    await page.getByTestId("config-inspect-consoleColumns").click();
    await expect(page.getByTestId("config-detail")).toBeVisible({ timeout: 20_000 });
    const liveInput = page.getByTestId("config-edit-input");
    await liveInput.fill("120");
    await page.getByTestId("config-save-button").click();
    await expect(page.getByTestId("config-edit-success")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("config-save-confirm")).toHaveCount(0);
    expect(putBodies).toHaveLength(1);
    expect(putBodies[0]?.ConfigurationValueUpdate?.value).toBe("120");
    await page.getByTestId("config-detail-close").click();

    // Restart-required edit: masked diff in the dialog; Cancel keeps the draft, confirm saves.
    await page.getByTestId("config-inspect-bindPort").click();
    await expect(page.getByTestId("config-detail")).toBeVisible({ timeout: 20_000 });
    const portInput = page.getByTestId("config-edit-input");
    await portInput.fill("9090");

    // Revert draft restores the saved value and clears dirty state in place (no request).
    await expect(page.getByTestId("config-revert-draft-button")).toBeVisible();
    await page.getByTestId("config-revert-draft-button").click();
    await expect(portInput).toHaveValue("9992");
    await expect(page.getByTestId("config-revert-draft-button")).toHaveCount(0);
    expect(putBodies).toHaveLength(1);

    await portInput.fill("9090");
    await page.getByTestId("config-save-button").click();
    await expect(page.getByTestId("config-save-confirm")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("config-save-confirm-impact-restart")).toBeVisible();
    await expect(page.getByTestId("config-save-confirm-diff-before")).toHaveText("9992");
    await expect(page.getByTestId("config-save-confirm-diff-after")).toHaveText("9090");
    expect(putBodies).toHaveLength(1);
    await page.getByTestId("config-save-confirm-cancel").click();
    await expect(page.getByTestId("config-save-confirm")).toHaveCount(0);
    await expect(portInput).toHaveValue("9090");
    expect(putBodies).toHaveLength(1);

    await page.getByTestId("config-save-button").click();
    await expect(page.getByTestId("config-save-confirm")).toBeVisible({ timeout: 10_000 });
    await page.getByTestId("config-save-confirm-ok").click();
    await expect(page.getByTestId("config-edit-success")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("config-detail-current")).toContainText("9090");
    expect(putBodies).toHaveLength(2);
    expect(putBodies[1]?.ConfigurationValueUpdate?.value).toBe("9090");
    await page.getByTestId("config-detail-close").click();

    // Secret rotation: the dialog masks the new secret — the raw draft never reaches the DOM.
    await page.getByTestId("config-inspect-auth.mail.password").click();
    await expect(page.getByTestId("config-detail")).toBeVisible({ timeout: 20_000 });
    const rawSecret = "qa-probe-9821-rotated";
    await page.getByTestId("config-edit-input").fill(rawSecret);
    await page.getByTestId("config-save-button").click();
    const secretDialog = page.getByTestId("config-save-confirm");
    await expect(secretDialog).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("config-save-confirm-impact-secret")).toBeVisible();
    await expect(page.getByTestId("config-save-confirm-diff-before")).toHaveText("********");
    await expect(page.getByTestId("config-save-confirm-diff-after")).toHaveText(
      "******** (rotated)",
    );
    expect(await secretDialog.textContent()).not.toContain(rawSecret);
    expect(await secretDialog.innerHTML()).not.toContain(rawSecret);
    await page.getByTestId("config-save-confirm-cancel").click();
    await expect(page.getByTestId("config-save-confirm")).toHaveCount(0);
    await expect(page.getByTestId("config-edit-input")).toHaveValue(rawSecret);
    expect(putBodies).toHaveLength(2);
    await page.getByTestId("config-revert-draft-button").click();
    await expect(page.getByTestId("config-edit-input")).toHaveValue("");
    await page.getByTestId("config-detail-close").click();

    // Paired-constraint change: wildcard allowedOrigins + allowCredentials=true is confirmed.
    await page.getByTestId("config-inspect-allowCredentials").click();
    await expect(page.getByTestId("config-detail")).toBeVisible({ timeout: 20_000 });
    await page.getByTestId("config-edit-input").selectOption("true");
    await page.getByTestId("config-save-button").click();
    await expect(page.getByTestId("config-save-confirm")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("config-save-confirm-impact-paired")).toContainText(
      "cannot be paired",
    );
    expect(putBodies).toHaveLength(2);
    await page.screenshot({
      path: path.join(
        __dirname,
        "..",
        "test-results",
        "live-proof-9821-config-save-confirm.png",
      ),
    });
    await page.getByTestId("config-save-confirm-cancel").click();
    await expect(page.getByTestId("config-save-confirm")).toHaveCount(0);
    await expect(page.getByTestId("config-edit-input")).toHaveValue("true");

    await settleConfigurationCatalogNetwork(page);
    assertQuietConsole(consoleErrors);
  });

  test("facet filters secret/restartRequired/type with counts, deep-link reload, and API parity (#9908)", async ({
    page,
  }) => {
    const consoleErrors = watchConsole(page);
    await loginAsAdmin(page);
    await openConfigurationCatalog(page);

    // Facets API proof: secretCount / restartRequiredCount / sorted distinct types (#9908).
    const facets = await page.evaluate(async (baseUrl) => {
      const response = await fetch(`${baseUrl}/Rhythmyx/services/configcatalog/facets`, {
        headers: { Accept: "application/json" },
      });
      const body = JSON.parse(await response.text());
      const facetsBody =
        body.ConfigurationCatalogFacets || body.configurationCatalogFacets || body;
      return {
        status: response.status,
        secretCount: facetsBody.secretCount,
        restartRequiredCount: facetsBody.restartRequiredCount,
        types: facetsBody.types || [],
      };
    }, BASE_URL);
    expect(facets.status).toBe(200);
    expect(facets.secretCount).toBeGreaterThan(0);
    expect(facets.restartRequiredCount).toBeGreaterThan(0);
    expect(facets.types).toContain("integer");
    expect(facets.types).toContain("string");
    const sortedTypes = [...facets.types].sort((a, b) =>
      a.toLowerCase().localeCompare(b.toLowerCase()),
    );
    expect(facets.types).toEqual(sortedTypes);

    // Secret only: server-side filter, short deep-link param, count shown next to the toggle.
    const secretToggleText =
      (await page
        .getByTestId("config-secret-only")
        .locator("xpath=ancestor::label")
        .textContent()) ?? "";
    expect(secretToggleText).toContain(`(${facets.secretCount})`);
    await page.getByTestId("config-secret-only").check();
    await expect
      .poll(() => new URL(page.url()).searchParams.get("secret"), { timeout: 10_000 })
      .toBe("1");
    await settleConfigurationCatalogNetwork(page);
    await expect(page.getByTestId("config-row-bindPort")).toHaveCount(0);
    await expect(page.getByTestId("config-row-auth.mail.password")).toBeVisible({
      timeout: 20_000,
    });

    // API list + export parity for secret=true: every returned entry is a secret entry.
    const secretApi = await page.evaluate(async (baseUrl) => {
      const listResponse = await fetch(
        `${baseUrl}/Rhythmyx/services/configcatalog?secret=true`,
        { headers: { Accept: "application/json" } },
      );
      const listBody = JSON.parse(await listResponse.text());
      const listEntries = Array.isArray(listBody)
        ? listBody
        : listBody.ConfigurationCatalogEntry || listBody.entries || [];
      const exportResponse = await fetch(
        `${baseUrl}/Rhythmyx/services/configcatalog/export?secret=true&format=json`,
        { headers: { Accept: "application/json" } },
      );
      const exportBody = JSON.parse(await exportResponse.text());
      const exportEnvelope =
        exportBody.ConfigurationCatalogExport || exportBody.configurationCatalogExport || exportBody;
      const exportEntries = exportEnvelope.entries || [];
      return {
        listStatus: listResponse.status,
        listCount: listEntries.length,
        listAllSecret: listEntries.every((entry) => entry.secret === true),
        exportStatus: exportResponse.status,
        exportCount: exportEntries.length,
        exportAllSecret: exportEntries.every((entry) => entry.secret === true),
      };
    }, BASE_URL);
    expect(secretApi.listStatus).toBe(200);
    expect(secretApi.listCount).toBeGreaterThan(0);
    expect(secretApi.listAllSecret).toBe(true);
    expect(secretApi.exportStatus).toBe(200);
    expect(secretApi.exportCount).toBe(secretApi.listCount);
    expect(secretApi.exportAllSecret).toBe(true);

    // Restart required only: distinct from pending-restart; bindPort requires a restart.
    await page.getByTestId("config-secret-only").uncheck();
    await page.getByTestId("config-restart-required-only").check();
    await expect
      .poll(() => new URL(page.url()).searchParams.get("restartRequired"), {
        timeout: 10_000,
      })
      .toBe("1");
    await settleConfigurationCatalogNetwork(page);
    await expect(page.getByTestId("config-row-bindPort")).toBeVisible({ timeout: 20_000 });
    const restartApi = await page.evaluate(async (baseUrl) => {
      const response = await fetch(
        `${baseUrl}/Rhythmyx/services/configcatalog?restartRequired=true`,
        { headers: { Accept: "application/json" } },
      );
      const body = JSON.parse(await response.text());
      const entries = Array.isArray(body)
        ? body
        : body.ConfigurationCatalogEntry || body.entries || [];
      return {
        status: response.status,
        count: entries.length,
        allRestartRequired: entries.every((entry) => entry.restartRequired === true),
      };
    }, BASE_URL);
    expect(restartApi.status).toBe(200);
    expect(restartApi.count).toBeGreaterThan(0);
    expect(restartApi.allRestartRequired).toBe(true);

    // Data type dropdown: integer narrows to integer entries (bindPort stays, the string
    // mail password row leaves the filtered set).
    await page.getByTestId("config-type-filter").selectOption("integer");
    await expect
      .poll(() => new URL(page.url()).searchParams.get("type"), { timeout: 10_000 })
      .toBe("integer");
    await settleConfigurationCatalogNetwork(page);
    await expect(page.getByTestId("config-row-bindPort")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("config-row-auth.mail.password")).toHaveCount(0);
    const typeApi = await page.evaluate(async (baseUrl) => {
      const response = await fetch(
        `${baseUrl}/Rhythmyx/services/configcatalog?type=integer`,
        { headers: { Accept: "application/json" } },
      );
      const body = JSON.parse(await response.text());
      const entries = Array.isArray(body)
        ? body
        : body.ConfigurationCatalogEntry || body.entries || [];
      return {
        status: response.status,
        count: entries.length,
        allInteger: entries.every(
          (entry) => String(entry.dataType).toLowerCase() === "integer",
        ),
      };
    }, BASE_URL);
    expect(typeApi.status).toBe(200);
    expect(typeApi.count).toBeGreaterThan(0);
    expect(typeApi.allInteger).toBe(true);

    // Deep-link reload: switch to string + secret, reload, and the facet state is restored.
    await page.getByTestId("config-type-filter").selectOption("string");
    await page.getByTestId("config-secret-only").check();
    await expect
      .poll(() => new URL(page.url()).searchParams.get("type"), { timeout: 10_000 })
      .toBe("string");
    await page.waitForTimeout(500);
    await page.reload({ waitUntil: "domcontentloaded" });
    await settleConfigurationCatalogNetwork(page);
    await expect(page.getByTestId("config-secret-only")).toBeChecked({ timeout: 20_000 });
    await expect(page.getByTestId("config-type-filter")).toHaveValue("string");
    await expect(page.getByTestId("config-row-auth.mail.password")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("config-row-bindPort")).toHaveCount(0);
    await page.screenshot({
      path: path.join(__dirname, "..", "test-results", "live-proof-9908-facet-filters.png"),
    });

    // Clear filters resets all three facet controls and their URL params.
    await page.getByTestId("config-clear-filters").click();
    await settleConfigurationCatalogNetwork(page);
    await expect(page.getByTestId("config-secret-only")).not.toBeChecked();
    await expect(page.getByTestId("config-restart-required-only")).not.toBeChecked();
    await expect(page.getByTestId("config-type-filter")).toHaveValue("");
    const clearedParams = new URL(page.url()).searchParams;
    expect(clearedParams.get("secret")).toBeNull();
    expect(clearedParams.get("restartRequired")).toBeNull();
    expect(clearedParams.get("type")).toBeNull();

    await settleConfigurationCatalogNetwork(page);
    assertQuietConsole(consoleErrors);
  });
});
