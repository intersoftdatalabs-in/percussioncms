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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.configcatalog.ConfigurationCatalogEntry;
import com.percussion.rest.configcatalog.ConfigurationCatalogImportRequest;
import com.percussion.rest.configcatalog.ConfigurationCatalogImportResult;
import com.percussion.rest.configcatalog.ConfigurationCatalogImportRow;
import com.percussion.server.PSServer;
import com.percussion.util.PSProperties;
import com.percussion.utils.io.PathUtils;
import jakarta.ws.rs.WebApplicationException;
import java.lang.reflect.Field;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Read-only {@code system/config} operational domain discovery (#9270): {@code audit-log.properties},
 * {@code perc-auditlog.conf}, {@code rxlogger.properties}, {@code objectstore.properties},
 * {@code authtypes.properties} and the remaining {@code config.xml} sections ({@code PSXAcl},
 * {@code JdbcDriverConfigs}, {@code SecurityProviders}, {@code PSXSearchConfig/ResultProcessingExits})
 * surface as {@code readOnly=true}, Admin-only catalog entries — except the promoted
 * {@code audit-log.properties} / {@code startupProcessManager.properties} operator knobs, which
 * are typed writable since #9906 (covered in {@link ConfigurationCatalogAuditStartupWritableTest}).
 * Credential-looking keys/values
 * (object store login id/password, password-named keys, URL userinfo) are masked, missing optional
 * files degrade gracefully, XML is parsed XXE-safely, and writes/rollbacks/imports are rejected
 * without touching disk.
 */
@Tag("UnitTest")
class ConfigurationCatalogSystemConfigReadOnlyDomainsTest {

  private static final String RAW_AUDIT_PWD = "audit-smtp-secret-pwd";
  private static final String RAW_RX_URL_PWD = "rxlogger-url-secret-pwd";
  private static final String RAW_OS_UID = "objectstore-login-id-secret";
  private static final String RAW_OS_PWD = "objectstore-login-pw-secret";
  private static final String RAW_REPO_UID = "repo-login-uid-secret";
  private static final String RAW_REPO_PWD = "repo-login-pwd-secret";
  private static final String RAW_REPO_URL_UID = "repoUrlUser";
  private static final String RAW_REPO_URL_PWD = "repoUrlPassw0rd";
  private static final String RAW_XML_PWDCOL = "XML-PW-COLUMN-SECRET";
  private static final String RAW_XML_PWDFILTER = "Java/global/percussion/filter/sys_XMLSecretFilter";

  private static final List<String> RAW_SECRETS =
      List.of(
          RAW_AUDIT_PWD,
          RAW_RX_URL_PWD,
          RAW_OS_UID,
          RAW_OS_PWD,
          RAW_XML_PWDCOL,
          RAW_XML_PWDFILTER);

  private static final List<String> SYSTEM_SOURCES =
      List.of(
          ReadOnlyConfigDomains.SOURCE_AUDIT_LOG_PROPERTIES,
          ReadOnlyConfigDomains.SOURCE_PERC_AUDITLOG_CONF,
          ReadOnlyConfigDomains.SOURCE_RXLOGGER_PROPERTIES,
          ReadOnlyConfigDomains.SOURCE_OBJECTSTORE_PROPERTIES,
          ReadOnlyConfigDomains.SOURCE_AUTHTYPES_PROPERTIES);

  private static final String AUDIT_LOG_PROPERTIES =
      """
      generateLog=true

      #File
      filePath=C:/DevEnv/log
      fileName=audit_event
      filePattern=yyyy-MM-dd
      extension=json

      #Default
      initiator_type_uri=data/security/account/admin
      target_type_uri=service/storage/object
      observer_type_uri=service/storage/object

      #custom_actions
      login=authenticate/login
      pagePublishSchedule=Schedule/Publish/Page
      smtpPassword="""
          + RAW_AUDIT_PWD
          + "\n";

  private static final String PERC_AUDITLOG_CONF =
      """
      #Default
      initiator_type_uri=data/security/account/user
      target_type_uri=service/bss/cms
      observer_type_uri=service/bss/cms

      #user actions
      adduser=create/create_user
      updateuser=update/update_user
      deleteuser=delete/delete_user

      #content actions
      addcontent=create/create_item
      updatecontent=create/update_item
      deletecontent=delete/delete_item
      checkoutcontent=

      #workflow actions
      workflow=update/transition_content

      # authentication actions
      login=authenticate/login
      logout=authenticate/logout
      extendsession=authenticate/extend
      expiresession=authenticate/revoke
      """;

  private static final String RXLOGGER_PROPERTIES =
      """
      # The following line sets the root log level and what appenders to use.
      log4j.rootLogger=INFO, console, file

      log4j.appender.file=org.apache.log4j.RollingFileAppender
      log4j.appender.file.File=console.log
      log4j.appender.file.MaxFileSize=10MB
      log4j.appender.file.MaxBackupIndex=10
      log4j.appender.file.layout=com.percussion.server.PSConsoleLayout

      log4j.appender.console=com.percussion.server.PSConsoleAppender
      log4j.appender.console.layout=com.percussion.server.PSConsoleLayout

      #logger config to be used by global template creation process
      log4j.logger.globaltemplates=INFO, gt
      log4j.appender.gt=org.apache.log4j.WriterAppender
      log4j.appender.gt.layout=org.apache.log4j.SimpleLayout

      #cloning site or site subfolder logger
      log4j.logger.sitefoldercloning=INFO
      log4j.appender.remote.URL=http://feeduser:"""
          + RAW_RX_URL_PWD
          + "@logs.example/ingest\n";

  private static final String OBJECTSTORE_PROPERTIES =
      """
      # The driver to use for reading/writing the object store, ODBC or XML
      driverType=XML

      # the server (DSN) to use for the object store
      serverName=ObjectStoreDSN

      # the database used to store the object store
      databaseName=OBJECTSTORE

      # the login id to use when connecting
      loginId="""
          + RAW_OS_UID
          + "\n# the login password to use when connecting\nloginPw="
          + RAW_OS_PWD
          + "\n# the directory in which to store the object store files will be stored\n"
          + "objectDirectory=ObjectStore\n";

  private static final String AUTHTYPES_PROPERTIES =
      """
      #Auth type implementation resource for <All Content> Auth Type
      authtype.0 = sys_casSupport/casSupport_0
      #Auth type implementation resource for <All Public Content> Auth Type
      authtype.1 = sys_casSupport/casSupport_1
      #Auth type implementation resource for <Custom> Auth Type
      authtype.2 = sys_casSupport/casSupport_2
      #Auth type implementation resource for <Site Folder> Auth Type
      authtype.101 = sys_casSupport/casSupport_101
      """;

  private static final String RXREPOSITORY_PROPERTIES =
      """
      UID="""
          + RAW_REPO_UID
          + "\nPWD="
          + RAW_REPO_PWD
          + "\nDB_SERVER=jdbc:mysql://"
          + RAW_REPO_URL_UID
          + ":"
          + RAW_REPO_URL_PWD
          + "@dbhost.example:3306/CMDB?user="
          + RAW_REPO_URL_UID
          + "&password="
          + RAW_REPO_URL_PWD
          + "&useSSL=true\nDB_SCHEMA=PUBLIC\nDB_BACKEND=MYSQL\nDSCONFIG_NAME=PercussionData\n"
          + "DB_DRIVER_NAME=mysql\nDB_DRIVER_CLASS_NAME=com.mysql.jdbc.Driver\nDB_NAME=CMDB\n";

  private static final String STARTUP_PROCESS_MANAGER_PROPERTIES =
      """
      DISABLED=PSFixZerosInRelationshipProperties, PSFixOrphanedManagedLinks
      RXFIX=PSFixBrokenRelationships,PSFixNextNumberTable
      PSTouchFiles=false
      PSRemovePostEditionTasks=true
      PSImportCustCertificates=true
      PSRotateSecureKey=true
      """;

  private static final String CONFIG_XML =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <PSXServerConfiguration id="1" installType="master" serverType="Both">
        <requestRoot>Rhythmyx</requestRoot>
        <PSXAcl id="1">
          <PSXAclEntry id="1" type="user">
            <name>Default</name>
            <securityProviderType>Any</securityProviderType>
            <serverAccessLevel dataAccess="yes" designAccess="yes"
              createApplications="yes" deleteApplications="yes" administerServer="no" />
          </PSXAclEntry>
          <PSXAclEntry id="0" type="role">
            <name>Admin</name>
            <securityProviderType>Any</securityProviderType>
            <serverAccessLevel administerServer="yes" createApplications="yes"
              dataAccess="yes" deleteApplications="yes" designAccess="yes" />
          </PSXAclEntry>
          <PSXAclEntry id="2" type="user">
            <name>Domain Alice</name>
            <securityProviderType>Any</securityProviderType>
            <serverAccessLevel dataAccess="yes" />
          </PSXAclEntry>
          <multiMembershipBehavior>mergeMaximumAccess</multiMembershipBehavior>
        </PSXAcl>
        <JdbcDriverConfigs>
          <PSXJdbcDriverConfig driverName="oracle:thin"
            className="oracle.jdbc.OracleDriver" containerTypeMapping="Oracle8" />
          <PSXJdbcDriverConfig driverName="h2"
            className="org.h2.Driver" containerTypeMapping="H2" />
        </JdbcDriverConfigs>
        <SecurityProviders>
          <!-- Disable old security providers <PSXSecurityProviderInstance id="9"
               type="WebServer"><name>Web Server</name></PSXSecurityProviderInstance> -->
          <PSXSecurityProviderInstance id="0" type="BackEndTable">
            <name>rxmaster</name>
            <Properties>
              <tableName>USERLOGIN</tableName>
              <datasourceName />
              <uidColumn>USERID</uidColumn>
              <passwordColumn>@@PWDCOL@@</passwordColumn>
              <passwordFilter>@@PWDFILTER@@</passwordFilter>
            </Properties>
          </PSXSecurityProviderInstance>
          <PSXSecurityProviderInstance id="1" type="DirectoryConn">
            <name>dir-user</name>
            <Properties />
            <DirectoryProvider>
              <PSXProvider class="com.percussion.security.PSDirectoryServerCataloger"
                type="directory">
                <PSXReference name="dir-ref"
                  type="com.percussion.design.objectstore.PSDirectorySet" />
              </PSXProvider>
            </DirectoryProvider>
            <RoleProvider>
              <PSXProvider class="com.percussion.security.PSRoleCataloger" type="role">
                <PSXReference name="role-ref"
                  type="com.percussion.design.objectstore.PSRoleProvider" />
              </PSXProvider>
            </RoleProvider>
          </PSXSecurityProviderInstance>
        </SecurityProviders>
        <BrowserUISettings>
          <ContentActions uiType="actionMenu" />
          <SearchSettings useCurrentCommunity="yes" />
        </BrowserUISettings>
        <PSXSearchConfig adminMaster="yes" maxSearchResult="-1"
          fullTextSearchEnabled="yes" traceEnabled="no">
          <ResultProcessingExits>
            <PSXExtensionCallSet id="102">
              <PSXExtensionCall id="0">
                <name>Java/global/percussion/search/sys_AddVariantSiteFolder</name>
              </PSXExtensionCall>
              <PSXExtensionCall id="0">
                <name>Java/global/percussion/search/sys_AddThumbnailURL</name>
              </PSXExtensionCall>
              <PSXExtensionCall id="0">
                <name>Java/global/percussion/search/sys_cleanFolderSearchResults</name>
              </PSXExtensionCall>
            </PSXExtensionCallSet>
          </ResultProcessingExits>
        </PSXSearchConfig>
      </PSXServerConfiguration>
      """
          .replace("@@PWDCOL@@", RAW_XML_PWDCOL)
          .replace("@@PWDFILTER@@", RAW_XML_PWDFILTER);

  @TempDir Path tempDir;

  private Path write(String fileName, String content) throws Exception {
    Path path = tempDir.resolve(fileName);
    Files.writeString(path, content);
    return path;
  }

  private ReadOnlyConfigDomains.SystemConfigFiles standardFiles() throws Exception {
    return ReadOnlyConfigDomains.SystemConfigFiles.of(
        write(ReadOnlyConfigDomains.SOURCE_AUDIT_LOG_PROPERTIES, AUDIT_LOG_PROPERTIES),
        write(ReadOnlyConfigDomains.SOURCE_PERC_AUDITLOG_CONF, PERC_AUDITLOG_CONF),
        write(ReadOnlyConfigDomains.SOURCE_RXLOGGER_PROPERTIES, RXLOGGER_PROPERTIES),
        write(ReadOnlyConfigDomains.SOURCE_OBJECTSTORE_PROPERTIES, OBJECTSTORE_PROPERTIES),
        write(ReadOnlyConfigDomains.SOURCE_AUTHTYPES_PROPERTIES, AUTHTYPES_PROPERTIES),
        write(ConfigurationCatalog.SOURCE_CONFIG_XML, CONFIG_XML));
  }

  private ConfigurationCatalogAdaptor adaptor(
      boolean admin, ReadOnlyConfigDomains.Discovery discovery, Path auditLogPath) {
    return new ConfigurationCatalogAdaptor(
        () -> true,
        () -> admin,
        k -> null,
        Map::of,
        null,
        null,
        null,
        null,
        () -> "tester",
        Clock.fixed(Instant.parse("2026-12-27T00:00:00Z"), ZoneOffset.UTC),
        () -> discovery,
        () -> auditLogPath);
  }

  private static void assertNoFieldContains(Object target, String secret) {
    for (var field : target.getClass().getDeclaredFields()) {
      field.setAccessible(true);
      try {
        Object value = field.get(target);
        if (value instanceof String s) {
          assertFalse(
              s.contains(secret),
              "raw secret leaked via "
                  + target.getClass().getSimpleName()
                  + "."
                  + field.getName()
                  + ": "
                  + s);
        }
      } catch (IllegalAccessException e) {
        throw new AssertionError(e);
      }
    }
  }

  @Test
  void systemConfigFilesAreDiscoveredReadOnlyAdminAndMasked() throws Exception {
    ReadOnlyConfigDomains.Discovery discovery =
        ReadOnlyConfigDomains.discoverSystemConfig(standardFiles());
    ConfigurationCatalogAdaptor adaptor = adaptor(true, discovery, tempDir.resolve("audit.jsonl"));

    // --- audit-log.properties (category Audit) ---
    ConfigurationCatalogEntry generateLog = adaptor.findEntryByKey("auditLog.generateLog");
    assertNotNull(generateLog);
    assertEquals("true", generateLog.getCurrentValue());
    assertEquals("boolean", generateLog.getDataType());
    assertEquals("Audit", generateLog.getCategory());
    assertEquals("audit-log.properties", generateLog.getSourceFile());
    assertFalse(generateLog.getReadOnly(), "auditLog.generateLog is a promoted writable knob (#9906)");
    assertTrue(adaptor.findEntryByKey("auditLog.login").getReadOnly(), "audit action mappings stay read-only (#9906)");
    assertEquals("ADMIN", generateLog.getVisibility());
    assertEquals(
        "Schedule/Publish/Page",
        adaptor.findEntryByKey("auditLog.pagePublishSchedule").getCurrentValue());
    ConfigurationCatalogEntry auditPwd = adaptor.findEntryByKey("auditLog.smtpPassword");
    assertEquals("********", auditPwd.getCurrentValue());
    assertTrue(auditPwd.getSecret());
    assertTrue(auditPwd.getSecretConfigured());

    // --- perc-auditlog.conf (category Audit; same raw key as audit-log.properties) ---
    ConfigurationCatalogEntry adduser = adaptor.findEntryByKey("percAuditlog.adduser");
    assertEquals("create/create_user", adduser.getCurrentValue());
    assertEquals("Audit", adduser.getCategory());
    assertEquals("perc-auditlog.conf", adduser.getSourceFile());
    assertEquals(
        "data/security/account/user",
        adaptor.findEntryByKey("percAuditlog.initiator_type_uri").getCurrentValue());
    assertEquals(
        "authenticate/login", adaptor.findEntryByKey("percAuditlog.login").getCurrentValue());
    assertEquals(
        "authenticate/login", adaptor.findEntryByKey("auditLog.login").getCurrentValue());

    // --- rxlogger.properties (category Logging, URL userinfo value masked) ---
    ConfigurationCatalogEntry rootLogger = adaptor.findEntryByKey("rxlogger.log4j.rootLogger");
    assertEquals("INFO, console, file", rootLogger.getCurrentValue());
    assertEquals("Root logger configuration", rootLogger.getDisplayName());
    assertEquals("Logging", rootLogger.getCategory());
    assertEquals("rxlogger.properties", rootLogger.getSourceFile());
    assertEquals(
        "console.log", adaptor.findEntryByKey("rxlogger.log4j.appender.file.File").getCurrentValue());
    assertEquals(
        "INFO, gt",
        adaptor.findEntryByKey("rxlogger.log4j.logger.globaltemplates").getCurrentValue());
    ConfigurationCatalogEntry remoteUrl = adaptor.findEntryByKey("rxlogger.log4j.appender.remote.URL");
    assertEquals("********", remoteUrl.getCurrentValue());
    assertTrue(remoteUrl.getSecret());

    // --- objectstore.properties (category ObjectStore; login id/password masked) ---
    ConfigurationCatalogEntry objectDriver = adaptor.findEntryByKey("objectStore.driverType");
    assertEquals("XML", objectDriver.getCurrentValue());
    assertEquals("ObjectStore", objectDriver.getCategory());
    assertEquals("objectstore.properties", objectDriver.getSourceFile());
    assertFalse(objectDriver.getSecret());
    assertEquals(
        "ObjectStore", adaptor.findEntryByKey("objectStore.objectDirectory").getCurrentValue());
    for (String key : List.of("objectStore.loginId", "objectStore.loginPw")) {
      ConfigurationCatalogEntry entry = adaptor.findEntryByKey(key);
      assertEquals("********", entry.getCurrentValue(), key);
      assertTrue(entry.getSecret(), key);
      assertTrue(entry.getSecretConfigured(), key);
    }

    // --- authtypes.properties (category Auth) ---
    ConfigurationCatalogEntry authType0 = adaptor.findEntryByKey("authTypes.authtype.0");
    assertEquals("sys_casSupport/casSupport_0", authType0.getCurrentValue());
    assertEquals("Auth", authType0.getCategory());
    assertEquals("authtypes.properties", authType0.getSourceFile());
    assertEquals("Auth type 101 implementation resource", 
        adaptor.findEntryByKey("authTypes.authtype.101").getDisplayName());

    // --- config.xml PSXAcl entries (category Security) ---
    ConfigurationCatalogEntry adminAccess =
        adaptor.findEntryByKey("psxAcl.role.Admin.serverAccessLevel.administerServer");
    assertEquals("yes", adminAccess.getCurrentValue());
    assertEquals("Security", adminAccess.getCategory());
    assertEquals("config.xml", adminAccess.getSourceFile());
    assertTrue(adminAccess.getReadOnly());
    assertEquals("ADMIN", adminAccess.getVisibility());
    assertEquals(
        "no",
        adaptor.findEntryByKey("psxAcl.user.Default.serverAccessLevel.administerServer")
            .getCurrentValue());
    assertEquals(
        "Any",
        adaptor.findEntryByKey("psxAcl.user.Default.securityProviderType").getCurrentValue());
    // Key segments are tokenized but the operator-visible label keeps the original principal name.
    ConfigurationCatalogEntry spacedAcl =
        adaptor.findEntryByKey("psxAcl.user.Domain-Alice.serverAccessLevel.dataAccess");
    assertNotNull(spacedAcl);
    assertEquals("yes", spacedAcl.getCurrentValue());
    assertTrue(spacedAcl.getDisplayName().contains("Domain Alice"));

    // --- config.xml JdbcDriverConfigs (category Datasources) ---
    ConfigurationCatalogEntry h2Driver = adaptor.findEntryByKey("jdbcDrivers.h2.className");
    assertEquals("org.h2.Driver", h2Driver.getCurrentValue());
    assertEquals("Datasources", h2Driver.getCategory());
    assertEquals("config.xml", h2Driver.getSourceFile());
    assertEquals(
        "Oracle8",
        adaptor.findEntryByKey("jdbcDrivers.oracle-thin.containerTypeMapping").getCurrentValue());
    assertEquals(
        "oracle.jdbc.OracleDriver",
        adaptor.findEntryByKey("jdbcDrivers.oracle-thin.className").getCurrentValue());

    // --- config.xml SecurityProviders (category Security; password-named keys masked) ---
    ConfigurationCatalogEntry providerType = adaptor.findEntryByKey("securityProvider.0.type");
    assertEquals("BackEndTable", providerType.getCurrentValue());
    assertEquals("Security", providerType.getCategory());
    assertEquals("rxmaster", adaptor.findEntryByKey("securityProvider.0.name").getCurrentValue());
    assertEquals(
        "USERLOGIN", adaptor.findEntryByKey("securityProvider.0.tableName").getCurrentValue());
    assertEquals("", adaptor.findEntryByKey("securityProvider.0.datasourceName").getCurrentValue());
    for (String key :
        List.of("securityProvider.0.passwordColumn", "securityProvider.0.passwordFilter")) {
      ConfigurationCatalogEntry entry = adaptor.findEntryByKey(key);
      assertEquals("********", entry.getCurrentValue(), key);
      assertTrue(entry.getSecret(), key);
      assertTrue(entry.getSecretConfigured(), key);
    }
    // Directory-backed providers expose their nested attribute-only provider/reference config.
    assertEquals(
        "com.percussion.security.PSDirectoryServerCataloger",
        adaptor.findEntryByKey(
                "securityProvider.1.DirectoryProvider.PSXProvider.class")
            .getCurrentValue());
    assertEquals(
        "directory",
        adaptor.findEntryByKey("securityProvider.1.DirectoryProvider.PSXProvider.type")
            .getCurrentValue());
    assertEquals(
        "dir-ref",
        adaptor.findEntryByKey(
                "securityProvider.1.DirectoryProvider.PSXProvider.PSXReference.name")
            .getCurrentValue());
    assertEquals(
        "com.percussion.design.objectstore.PSDirectorySet",
        adaptor.findEntryByKey(
                "securityProvider.1.DirectoryProvider.PSXProvider.PSXReference.type")
            .getCurrentValue());
    assertEquals(
        "com.percussion.security.PSRoleCataloger",
        adaptor.findEntryByKey("securityProvider.1.RoleProvider.PSXProvider.class")
            .getCurrentValue());
    assertEquals(
        "role-ref",
        adaptor.findEntryByKey(
                "securityProvider.1.RoleProvider.PSXProvider.PSXReference.name")
            .getCurrentValue());
    assertNull(adaptor.findEntryByKey("securityProvider.1.DirectoryProvider"));

    // --- config.xml PSXSearchConfig/ResultProcessingExits (category Search) ---
    ConfigurationCatalogEntry secondExit =
        adaptor.findEntryByKey("psxSearchConfig.resultProcessingExits.102.2.name");
    assertEquals("Java/global/percussion/search/sys_AddThumbnailURL", secondExit.getCurrentValue());
    assertEquals("Search", secondExit.getCategory());
    assertEquals("config.xml", secondExit.getSourceFile());
    assertEquals(
        "Java/global/percussion/search/sys_cleanFolderSearchResults",
        adaptor.findEntryByKey("psxSearchConfig.resultProcessingExits.102.3.name")
            .getCurrentValue());

    // Every discovered entry is read-only + Admin-only and carries no raw secret in any field.
    List<ConfigurationCatalogEntry> all = adaptor.listEntries(null, null, null);
    for (ConfigurationCatalogEntry entry : all) {
      if (entry.getSourceFile() != null
          && (SYSTEM_SOURCES.contains(entry.getSourceFile())
              || "config.xml".equals(entry.getSourceFile()))) {
        if (entry.getReadOnly()) {
          assertEquals("ADMIN", entry.getVisibility(), entry.getKey());
        }
        for (String secret : RAW_SECRETS) {
          assertNoFieldContains(entry, secret);
        }
        assertFalse(
            entry.getCurrentValue() != null && entry.getCurrentValue().contains("feeduser"));
      }
    }
    for (ConfigurationCatalogEntry entry : adaptor.exportEntries(null, null, null).getEntries()) {
      for (String secret : RAW_SECRETS) {
        assertNoFieldContains(entry, secret);
      }
    }

    // Filters reach the new categories and source files.
    for (String category : List.of("Audit", "ObjectStore", "Auth", "Logging")) {
      List<ConfigurationCatalogEntry> filtered = adaptor.listEntries(null, category, null);
      assertFalse(filtered.isEmpty(), category);
      assertTrue(
          filtered.stream().allMatch(e -> category.equals(e.getCategory())), category);
    }
    for (String source : SYSTEM_SOURCES) {
      List<ConfigurationCatalogEntry> filtered = adaptor.listEntries(null, null, source);
      assertFalse(filtered.isEmpty(), source);
      assertTrue(
          filtered.stream().allMatch(e -> source.equals(e.getSourceFile())), source);
    }
    assertTrue(
        adaptor.listEntries(null, null, "config.xml").stream()
            .anyMatch(e -> "jdbcDrivers.h2.className".equals(e.getKey()) && e.getReadOnly()));
  }

  private static String aclEntry(String name, String providerType) {
    return "<PSXAclEntry id=\"0\" type=\"user\"><name>"
        + name
        + "</name><securityProviderType>"
        + providerType
        + "</securityProviderType>"
        + "<serverAccessLevel dataAccess=\"yes\" /></PSXAclEntry>";
  }

  private static ReadOnlyConfigDomains.Discovery discoverAclConfigXml(
      Path configXml) {
    return ReadOnlyConfigDomains.discoverSystemConfig(
        ReadOnlyConfigDomains.SystemConfigFiles.of(null, null, null, null, null, configXml));
  }

  private static void assertAclProviderType(
      ConfigurationCatalogAdaptor adaptor, String identity, String expectedValue) {
    String key = "psxAcl." + identity + ".securityProviderType";
    ConfigurationCatalogEntry entry = adaptor.findEntryByKey(key);
    assertNotNull(entry, key);
    assertEquals(expectedValue, entry.getCurrentValue(), key);
  }

  private static List<String> aclProviderTypeKeys(ConfigurationCatalogAdaptor adaptor) {
    return adaptor.listEntries(null, null, null).stream()
        .map(ConfigurationCatalogEntry::getKey)
        .filter(k -> k.startsWith("psxAcl.user.") && k.endsWith(".securityProviderType"))
        .toList();
  }

  /**
   * Regression for the PR #9306 Erlang BLOCK: {@code uniqueIdentity} returned {@code
   * candidate-index} without checking whether that fallback was already used. Principals {@code a
   * b} (sanitizes to {@code a-b}), {@code a-b-2} (literal), then {@code a-b} at index 2 generated
   * {@code user.a-b}, {@code user.a-b-2}, and the colliding fallback {@code user.a-b-2} again, so
   * the accumulator silently dropped the third principal's rows. The fallback must keep
   * incrementing its suffix until an unused identity is found ({@code user.a-b-3} here).
   */
  @Test
  void aclIdentityFallbackSkipsSuffixAlreadyUsedByLiteralPrincipal() throws Exception {
    String configXml =
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
            + "<PSXServerConfiguration id=\"1\"><PSXAcl id=\"1\">"
            + aclEntry("a b", "AlphaProvider")
            + aclEntry("a-b-2", "BetaProvider")
            + aclEntry("a-b", "GammaProvider")
            + "</PSXAcl></PSXServerConfiguration>\n";
    ConfigurationCatalogAdaptor adaptor =
        adaptor(
            true,
            discoverAclConfigXml(write("acl-collision-config.xml", configXml)),
            tempDir.resolve("audit.jsonl"));

    assertAclProviderType(adaptor, "user.a-b", "AlphaProvider");
    assertAclProviderType(adaptor, "user.a-b-2", "BetaProvider");
    assertAclProviderType(adaptor, "user.a-b-3", "GammaProvider");

    List<String> keys = aclProviderTypeKeys(adaptor);
    assertEquals(3, keys.size(), keys.toString());
    assertEquals(3, keys.stream().distinct().count(), keys.toString());
  }

  /**
   * Repeated identical fallback candidates must each land on a fresh identity: four copies of
   * {@code a b} plus a literal {@code a-b-2} occupying the index-2 suffix slot. Copy at index 2
   * skips to {@code -3}; the index-3 copy then finds {@code -3} taken by that increment and skips
   * to {@code -4}, and so on — five entries, five distinct identities, no row dropped.
   */
  @Test
  void repeatedIdenticalAclFallbacksYieldDistinctIdentitiesForEveryCopy() throws Exception {
    String configXml =
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
            + "<PSXServerConfiguration id=\"1\"><PSXAcl id=\"1\">"
            + aclEntry("a b", "CopyZeroProvider")
            + aclEntry("a-b-2", "LiteralProvider")
            + aclEntry("a b", "CopyTwoProvider")
            + aclEntry("a b", "CopyThreeProvider")
            + aclEntry("a b", "CopyFourProvider")
            + "</PSXAcl></PSXServerConfiguration>\n";
    ConfigurationCatalogAdaptor adaptor =
        adaptor(
            true,
            discoverAclConfigXml(write("acl-repeated-config.xml", configXml)),
            tempDir.resolve("audit.jsonl"));

    assertAclProviderType(adaptor, "user.a-b", "CopyZeroProvider");
    assertAclProviderType(adaptor, "user.a-b-2", "LiteralProvider");
    assertAclProviderType(adaptor, "user.a-b-3", "CopyTwoProvider");
    assertAclProviderType(adaptor, "user.a-b-4", "CopyThreeProvider");
    assertAclProviderType(adaptor, "user.a-b-5", "CopyFourProvider");

    List<String> keys = aclProviderTypeKeys(adaptor);
    assertEquals(5, keys.size(), keys.toString());
    assertEquals(5, keys.stream().distinct().count(), keys.toString());
  }

  /**
   * The #9267 outbound credential classifier (exact-token {@code key}/{@code sig}/{@code
   * signature}/{@code X-Amz-Signature}) must mask in the #9270 system/config domains too, via
   * the shared helpers — including object store login/password and password-named keys — while
   * substring look-alikes ({@code monkey}/{@code keyboard}/{@code signal}/{@code keyStorePath})
   * and structural dotted segments ({@code psxAcl.user.…}) stay visible.
   */
  @Test
  void outboundCredentialClassifierMasksInSystemConfigDomains() throws Exception {
    String objectStore =
        "driverType=XML\n"
            + "loginId=os-classifier-uid-secret\n"
            + "loginPw=os-classifier-pw-secret\n"
            + "password=os-classifier-password-secret\n"
            + "passwd=os-classifier-passwd-secret\n"
            + "key=os-classifier-key-secret\n"
            + "sig=os-classifier-sig-secret\n"
            + "signature=os-classifier-signature-secret\n"
            + "X-Amz-Signature=os-classifier-xamz-secret\n"
            + "XAmzSignature=os-classifier-xamzcompact-secret\n"
            + "apiKey=os-classifier-apikey-secret\n"
            + "endpoint=https://example.invalid/os?sig=os-classifier-urlsig-secret&x=1\n"
            + "monkey=visible-monkey-value\n"
            + "keyboard=visible-keyboard-value\n"
            + "signal=visible-signal-value\n"
            + "keyStorePath=/visible/os/keystore.jks\n";
    String configXml =
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
            + "<PSXServerConfiguration id=\"1\">"
            + "<PSXAcl id=\"1\"><PSXAclEntry id=\"1\" type=\"user\"><name>Default</name>"
            + "<securityProviderType>Any</securityProviderType>"
            + "<serverAccessLevel dataAccess=\"yes\" />"
            + "</PSXAclEntry></PSXAcl>"
            + "<SecurityProviders>"
            + "<PSXSecurityProviderInstance id=\"0\" type=\"BackEndTable\">"
            + "<name>rxmaster</name><Properties>"
            + "<tableName>USERLOGIN</tableName>"
            + "<password>xml-classifier-password-secret</password>"
            + "<sig>xml-classifier-sig-secret</sig>"
            + "<key>xml-classifier-key-secret</key>"
            + "<X-Amz-Signature>xml-classifier-xamz-secret</X-Amz-Signature>"
            + "<monkey>visible-xml-monkey</monkey>"
            + "</Properties></PSXSecurityProviderInstance></SecurityProviders>"
            + "</PSXServerConfiguration>\n";
    ReadOnlyConfigDomains.Discovery discovery =
        ReadOnlyConfigDomains.discoverSystemConfig(
            ReadOnlyConfigDomains.SystemConfigFiles.of(
                null,
                null,
                null,
                write(ReadOnlyConfigDomains.SOURCE_OBJECTSTORE_PROPERTIES, objectStore),
                null,
                write(ConfigurationCatalog.SOURCE_CONFIG_XML, configXml)));
    ConfigurationCatalogAdaptor adaptor = adaptor(true, discovery, tempDir.resolve("audit.jsonl"));

    for (String key :
        List.of(
            "objectStore.loginId",
            "objectStore.loginPw",
            "objectStore.password",
            "objectStore.passwd",
            "objectStore.key",
            "objectStore.sig",
            "objectStore.signature",
            "objectStore.X-Amz-Signature",
            "objectStore.XAmzSignature",
            "objectStore.apiKey",
            "objectStore.endpoint",
            "securityProvider.0.password",
            "securityProvider.0.sig",
            "securityProvider.0.key",
            "securityProvider.0.X-Amz-Signature")) {
      ConfigurationCatalogEntry entry = adaptor.findEntryByKey(key);
      assertNotNull(entry, key);
      assertTrue(entry.getSecret(), key);
      assertEquals("********", entry.getCurrentValue(), key);
      assertTrue(entry.getSecretConfigured(), key);
    }
    for (String[] visible :
        new String[][] {
          {"objectStore.monkey", "visible-monkey-value"},
          {"objectStore.keyboard", "visible-keyboard-value"},
          {"objectStore.signal", "visible-signal-value"},
          {"objectStore.keyStorePath", "/visible/os/keystore.jks"},
          {"objectStore.driverType", "XML"},
          {"securityProvider.0.monkey", "visible-xml-monkey"},
          {"securityProvider.0.tableName", "USERLOGIN"},
          {"psxAcl.user.Default.securityProviderType", "Any"},
          {"psxAcl.user.Default.serverAccessLevel.dataAccess", "yes"},
        }) {
      ConfigurationCatalogEntry entry = adaptor.findEntryByKey(visible[0]);
      assertNotNull(entry, visible[0]);
      assertFalse(entry.getSecret(), visible[0]);
      assertEquals(visible[1], entry.getCurrentValue(), visible[0]);
    }
  }

  /**
   * Erlang r3 (#9270): the config.xml security-provider subtree must mask the supported ODBC
   * credential fields {@code loginId}/{@code loginPw} (PSOdbcProvider) in both element-text and
   * attribute forms — including nested {@code DirectoryProvider}/{@code RoleProvider}/
   * {@code PSXReference} structures — with the same always-secret treatment as the object store,
   * and the swept short credential names ({@code pw}, {@code user}, {@code username}, {@code
   * userId}, {@code auth}, {@code passphrase}, {@code authorization}, {@code credential},
   * {@code privateKey}, {@code signingKey}) must mask in the JDBC-driver attributes and in every
   * system properties file (not only objectstore.properties). Structural/look-alike names
   * ({@code psxAcl.user.…}, {@code auditLog.login}, {@code adduser}, {@code authType},
   * {@code monkey}, {@code keyStorePath}) stay visible.
   */
  @Test
  void securityProviderAndSweptCredentialNamesMaskAcrossSystemConfigDomains() throws Exception {
    String auditLog =
        "login=authenticate/login\n"
            + "adduser=create/create_user\n"
            + "loginId=audit-loginid-secret\n"
            + "loginPw=audit-loginpw-secret\n"
            + "pw=audit-pw-secret\n"
            + "username=audit-username-secret\n"
            + "userId=audit-userid-secret\n"
            + "auth=audit-auth-secret\n"
            + "authType=visible-auth-type-name\n"
            + "author=visible-author-name\n"
            + "passphrase=audit-passphrase-secret\n"
            + "authorization=audit-authorization-secret\n"
            + "credential=audit-credential-secret\n"
            + "privateKey=audit-privatekey-secret\n"
            + "signingKey=audit-signingkey-secret\n"
            + "endpoint=https://example.invalid/audit?loginPw=endpoint-loginpw-secret&x=1\n"
            + "monkey=visible-audit-monkey\n"
            + "keyStorePath=/visible/audit/keystore.jks\n";
    String objectStore =
        "driverType=XML\n"
            + "LOGINPW=os-upper-loginpw-secret\n"
            + "LoginID=os-mixed-loginid-secret\n";
    String configXml =
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
            + "<PSXServerConfiguration id=\"1\">"
            + "<PSXAcl id=\"1\"><PSXAclEntry id=\"1\" type=\"user\"><name>Default</name>"
            + "<securityProviderType>Any</securityProviderType>"
            + "<serverAccessLevel dataAccess=\"yes\" />"
            + "</PSXAclEntry></PSXAcl>"
            + "<JdbcDriverConfigs>"
            + "<PSXJdbcDriverConfig driverName=\"Oracle\" className=\"oracle.Driver\" "
            + "loginPw=\"driver-loginpw-secret\" userId=\"driver-userid-secret\" "
            + "password=\"driver-password-secret\" monkey=\"visible-driver-monkey\" />"
            + "</JdbcDriverConfigs>"
            + "<SecurityProviders>"
            + "<PSXSecurityProviderInstance id=\"0\" type=\"BackEndTable\">"
            + "<name>rxmaster</name><Properties>"
            + "<tableName>USERLOGIN</tableName>"
            + "<loginId>provider-loginid-secret</loginId>"
            + "<loginPw>provider-loginpw-secret</loginPw>"
            + "<pw>provider-pw-secret</pw>"
            + "<userId>provider-userid-secret</userId>"
            + "<username>provider-username-secret</username>"
            + "<passphrase>provider-passphrase-secret</passphrase>"
            + "<authorization>provider-authorization-secret</authorization>"
            + "<auth>provider-auth-secret</auth>"
            + "<credential>provider-credential-secret</credential>"
            + "<privateKey>provider-privatekey-secret</privateKey>"
            + "<signingKey>provider-signingkey-secret</signingKey>"
            + "<monkey>visible-provider-monkey</monkey>"
            + "<keyStorePath>/visible/provider/keystore.jks</keyStorePath>"
            + "</Properties>"
            + "<DirectoryProvider><PSXProvider>"
            + "<PSXReference id=\"ref0\" loginPw=\"nested-loginpw-secret\" "
            + "loginId=\"nested-loginid-secret\" pw=\"nested-pw-secret\" "
            + "user=\"nested-user-secret\" providerClass=\"com.example.Provider\" />"
            + "</PSXProvider></DirectoryProvider>"
            + "<RoleProvider loginPw=\"role-loginpw-secret\" tableName=\"ROLELOGIN\" />"
            + "</PSXSecurityProviderInstance></SecurityProviders>"
            + "</PSXServerConfiguration>\n";
    ReadOnlyConfigDomains.Discovery discovery =
        ReadOnlyConfigDomains.discoverSystemConfig(
            ReadOnlyConfigDomains.SystemConfigFiles.of(
                write(ReadOnlyConfigDomains.SOURCE_AUDIT_LOG_PROPERTIES, auditLog),
                null,
                null,
                write(ReadOnlyConfigDomains.SOURCE_OBJECTSTORE_PROPERTIES, objectStore),
                null,
                write(ConfigurationCatalog.SOURCE_CONFIG_XML, configXml)));
    ConfigurationCatalogAdaptor adaptor = adaptor(true, discovery, tempDir.resolve("audit.jsonl"));

    for (String key :
        List.of(
            "auditLog.loginId",
            "auditLog.loginPw",
            "auditLog.pw",
            "auditLog.username",
            "auditLog.userId",
            "auditLog.auth",
            "auditLog.passphrase",
            "auditLog.authorization",
            "auditLog.credential",
            "auditLog.privateKey",
            "auditLog.signingKey",
            "auditLog.endpoint",
            "objectStore.LOGINPW",
            "objectStore.LoginID",
            "jdbcDrivers.Oracle.loginPw",
            "jdbcDrivers.Oracle.userId",
            "jdbcDrivers.Oracle.password",
            "securityProvider.0.loginId",
            "securityProvider.0.loginPw",
            "securityProvider.0.pw",
            "securityProvider.0.userId",
            "securityProvider.0.username",
            "securityProvider.0.passphrase",
            "securityProvider.0.authorization",
            "securityProvider.0.auth",
            "securityProvider.0.credential",
            "securityProvider.0.privateKey",
            "securityProvider.0.signingKey",
            "securityProvider.0.DirectoryProvider.PSXProvider.PSXReference.loginPw",
            "securityProvider.0.DirectoryProvider.PSXProvider.PSXReference.loginId",
            "securityProvider.0.DirectoryProvider.PSXProvider.PSXReference.pw",
            "securityProvider.0.DirectoryProvider.PSXProvider.PSXReference.user",
            "securityProvider.0.RoleProvider.loginPw")) {
      ConfigurationCatalogEntry entry = adaptor.findEntryByKey(key);
      assertNotNull(entry, key);
      assertTrue(entry.getSecret(), key);
      assertEquals("********", entry.getCurrentValue(), key);
      assertTrue(entry.getSecretConfigured(), key);
    }
    for (String[] visible :
        new String[][] {
          {"auditLog.login", "authenticate/login"},
          {"auditLog.adduser", "create/create_user"},
          {"auditLog.authType", "visible-auth-type-name"},
          {"auditLog.author", "visible-author-name"},
          {"auditLog.monkey", "visible-audit-monkey"},
          {"auditLog.keyStorePath", "/visible/audit/keystore.jks"},
          {"objectStore.driverType", "XML"},
          {"jdbcDrivers.Oracle.className", "oracle.Driver"},
          {"jdbcDrivers.Oracle.monkey", "visible-driver-monkey"},
          {"securityProvider.0.type", "BackEndTable"},
          {"securityProvider.0.tableName", "USERLOGIN"},
          {"securityProvider.0.monkey", "visible-provider-monkey"},
          {"securityProvider.0.keyStorePath", "/visible/provider/keystore.jks"},
          {
            "securityProvider.0.DirectoryProvider.PSXProvider.PSXReference.providerClass",
            "com.example.Provider"
          },
          {"securityProvider.0.RoleProvider.tableName", "ROLELOGIN"},
          {"psxAcl.user.Default.securityProviderType", "Any"},
          {"psxAcl.user.Default.serverAccessLevel.dataAccess", "yes"},
        }) {
      ConfigurationCatalogEntry entry = adaptor.findEntryByKey(visible[0]);
      assertNotNull(entry, visible[0]);
      assertFalse(entry.getSecret(), visible[0]);
      assertEquals(visible[1], entry.getCurrentValue(), visible[0]);
    }
  }

  /**
   * #9314: {@code Default/rxrepository.properties} (category {@code Datasources}; {@code PWD}
   * and {@code UID} masked, {@code DB_SERVER} visible only as its credential-free JDBC summary),
   * {@code startupProcessManager.properties} (category {@code Diagnostics}) and the {@code
   * config.xml} {@code <BrowserUISettings>} attributes surface read-only to Admin callers only;
   * writes/rollbacks return 405 and no raw repository credential leaks into entries or exports.
   */
  @Test
  void rxRepositoryStartupAndBrowserUiSettingsDiscoveredReadOnlyAdminAndMasked() throws Exception {
    ReadOnlyConfigDomains.Discovery discovery =
        ReadOnlyConfigDomains.discoverSystemConfig(
            ReadOnlyConfigDomains.SystemConfigFiles.of(
                null,
                null,
                null,
                null,
                null,
                write(ConfigurationCatalog.SOURCE_CONFIG_XML, CONFIG_XML),
                write(
                    ReadOnlyConfigDomains.SOURCE_RXREPOSITORY_PROPERTIES,
                    RXREPOSITORY_PROPERTIES),
                write(
                    ReadOnlyConfigDomains.SOURCE_STARTUP_PROCESS_MANAGER_PROPERTIES,
                    STARTUP_PROCESS_MANAGER_PROPERTIES)));
    ConfigurationCatalogAdaptor adaptor = adaptor(true, discovery, tempDir.resolve("audit.jsonl"));

    // --- rxrepository.properties (category Datasources; PWD/UID masked, DB_SERVER sanitized) ---
    for (String key : List.of("rxrepository.PWD", "rxrepository.UID")) {
      ConfigurationCatalogEntry entry = adaptor.findEntryByKey(key);
      assertNotNull(entry, key);
      assertEquals("********", entry.getCurrentValue(), key);
      assertTrue(entry.getSecret(), key);
      assertTrue(entry.getSecretConfigured(), key);
      assertEquals("Datasources", entry.getCategory(), key);
      assertEquals("rxrepository.properties", entry.getSourceFile(), key);
      assertTrue(entry.getReadOnly(), key);
      assertEquals("ADMIN", entry.getVisibility(), key);
    }
    ConfigurationCatalogEntry dbServer = adaptor.findEntryByKey("rxrepository.DB_SERVER");
    assertNotNull(dbServer);
    assertEquals("jdbc:mysql://dbhost.example:3306/CMDB", dbServer.getCurrentValue());
    assertFalse(dbServer.getSecret());
    assertEquals("MYSQL", adaptor.findEntryByKey("rxrepository.DB_BACKEND").getCurrentValue());
    assertEquals(
        "com.mysql.jdbc.Driver",
        adaptor.findEntryByKey("rxrepository.DB_DRIVER_CLASS_NAME").getCurrentValue());

    // --- startupProcessManager.properties (category Diagnostics) ---
    ConfigurationCatalogEntry touchFiles =
        adaptor.findEntryByKey("startupProcessManager.PSTouchFiles");
    assertNotNull(touchFiles);
    assertEquals("false", touchFiles.getCurrentValue());
    assertEquals("boolean", touchFiles.getDataType());
    assertEquals("Diagnostics", touchFiles.getCategory());
    assertEquals("startupProcessManager.properties", touchFiles.getSourceFile());
    assertFalse(touchFiles.getReadOnly(), "startup flags are promoted writable (#9906)");
    assertEquals("ADMIN", touchFiles.getVisibility());
    assertFalse(touchFiles.getSecret());
    assertTrue(
        adaptor
            .findEntryByKey("startupProcessManager.DISABLED")
            .getCurrentValue()
            .contains("PSFixZerosInRelationshipProperties"));

    // --- config.xml <BrowserUISettings> (category Server) ---
    ConfigurationCatalogEntry uiType =
        adaptor.findEntryByKey("browserUiSettings.ContentActions.uiType");
    assertNotNull(uiType);
    assertEquals("actionMenu", uiType.getCurrentValue());
    assertEquals("Server", uiType.getCategory());
    assertEquals("config.xml", uiType.getSourceFile());
    assertTrue(uiType.getReadOnly());
    assertEquals("ADMIN", uiType.getVisibility());
    assertEquals(
        "yes",
        adaptor
            .findEntryByKey("browserUiSettings.SearchSettings.useCurrentCommunity")
            .getCurrentValue());

    // No raw repository credential (direct values or JDBC userinfo/parameters) leaks anywhere.
    List<String> repoSecrets =
        List.of(RAW_REPO_UID, RAW_REPO_PWD, RAW_REPO_URL_UID, RAW_REPO_URL_PWD);
    for (ConfigurationCatalogEntry entry : adaptor.listEntries(null, null, null)) {
      for (String secret : repoSecrets) {
        assertNoFieldContains(entry, secret);
      }
    }
    for (ConfigurationCatalogEntry entry : adaptor.exportEntries(null, null, null).getEntries()) {
      for (String secret : repoSecrets) {
        assertNoFieldContains(entry, secret);
      }
    }

    // Filters reach the new categories and source files.
    assertTrue(
        adaptor.listEntries(null, "Datasources", "rxrepository.properties").stream()
            .allMatch(e -> "rxrepository.properties".equals(e.getSourceFile())));
    assertFalse(adaptor.listEntries(null, "Diagnostics", null).isEmpty());
    assertTrue(
        adaptor.listEntries(null, "Diagnostics", "startupProcessManager.properties").stream()
            .allMatch(e -> "startupProcessManager.properties".equals(e.getSourceFile())));

    // Non-Admin callers never see the new domains and cannot write them.
    ConfigurationCatalogAdaptor designer =
        adaptor(false, discovery, tempDir.resolve("audit.jsonl"));
    for (String key :
        List.of(
            "rxrepository.PWD",
            "rxrepository.DB_SERVER",
            "startupProcessManager.PSTouchFiles",
            "browserUiSettings.ContentActions.uiType")) {
      assertNull(designer.findEntryByKey(key), key);
    }
    assertEquals(
        403,
        assertThrows(
                WebApplicationException.class,
                () -> designer.updateValue("startupProcessManager.PSTouchFiles", "true"))
            .getResponse()
            .getStatus());

    // Writes and rollbacks against the new read-only keys return 405.
    for (String key :
        List.of(
            "rxrepository.PWD",
            "rxrepository.DB_BACKEND",
            "browserUiSettings.ContentActions.uiType")) {
      assertEquals(
          405,
          assertThrows(
                  WebApplicationException.class, () -> adaptor.updateValue(key, "tampered"), key)
              .getResponse()
              .getStatus(),
          key);
      assertEquals(
          405,
          assertThrows(WebApplicationException.class, () -> adaptor.rollback(key), key)
              .getResponse()
              .getStatus(),
          key);
    }
  }

  /**
   * #9314 secret-heuristic parity: {@link ConfigurationCatalog#isSecretKey} shares the {@code
   * ReadOnlyConfigDomains} credential markers ({@code pwd}, {@code credential}, {@code token},
   * {@code authorization}, {@code login[-_]?pw}, {@code signing[-_]?key}) while the {@code
   * NON_SECRET_KEY_MARKER} exemptions ({@code allowCredentials}, token TTLs, password policy and
   * rate-limit knobs) remain readable.
   */
  @Test
  void secretKeyHeuristicParityMasksCredentialsWhileExemptionsStayReadable() {
    for (String key :
        List.of(
            "pwd",
            "db.pwd",
            "credential",
            "db.credential",
            "auth.token.signing",
            "http.authorization",
            "objectStore.loginPw",
            "login-pw",
            "signingKey",
            "apiKey")) {
      assertTrue(ConfigurationCatalog.isSecretKey(key), key);
    }
    for (String key :
        List.of(
            "allowCredentials",
            "allow_credentials",
            "auth.token.passwordResetTtlMinutes",
            "auth.token.adminBreakGlassTtlMinutes",
            "auth.password.minLength",
            "auth.rateLimit.passwordResetPerIpPerHour",
            "perc.ds.9.pwd.encrypted",
            "auth.mail.host",
            "allowedOrigins",
            // Tomcat CredentialHandler mechanism children (#9271) stay visible despite
            // containing "credential" (#9314 marker parity).
            "dts.tomcat.server.service.engine.realm.realm.credentialHandler.algorithm",
            "dts.tomcat.server.service.engine.realm.realm.credentialHandler.className")) {
      assertFalse(ConfigurationCatalog.isSecretKey(key), key);
    }
  }

  @Test
  void missingOptionalFilesDegradeGracefully() throws Exception {
    // Every file absent: empty discovery, and the static catalog still lists normally.
    ReadOnlyConfigDomains.Discovery empty =
        ReadOnlyConfigDomains.discoverSystemConfig(ReadOnlyConfigDomains.SystemConfigFiles.none());
    assertTrue(empty.definitions().isEmpty());
    assertTrue(empty.rawValues().isEmpty());
    assertTrue(ReadOnlyConfigDomains.discoverSystemConfig(null).definitions().isEmpty());

    ConfigurationCatalogAdaptor adaptor = adaptor(true, empty, tempDir.resolve("audit.jsonl"));
    assertFalse(adaptor.listEntries(null, null, null).isEmpty());
    assertNotNull(adaptor.findEntryByKey("bindPort"));

    // Only one optional file present: only its domain entries appear.
    ReadOnlyConfigDomains.Discovery objectStoreOnly =
        ReadOnlyConfigDomains.discoverSystemConfig(
            ReadOnlyConfigDomains.SystemConfigFiles.of(
                null,
                null,
                null,
                write(ReadOnlyConfigDomains.SOURCE_OBJECTSTORE_PROPERTIES, OBJECTSTORE_PROPERTIES),
                null,
                null));
    assertFalse(objectStoreOnly.definitions().isEmpty());
    assertTrue(
        objectStoreOnly.definitions().stream()
            .allMatch(d -> "objectstore.properties".equals(d.sourceFile())));

    // Missing optional files on a production-style layout still discover the files that exist.
    Path rxConfigDir = Files.createDirectories(tempDir.resolve("rxconfig").resolve("Server"));
    Files.writeString(rxConfigDir.resolve(ReadOnlyConfigDomains.SOURCE_AUTHTYPES_PROPERTIES),
        AUTHTYPES_PROPERTIES);
    ReadOnlyConfigDomains.SystemConfigFiles under =
        ReadOnlyConfigDomains.SystemConfigFiles.under(rxConfigDir);
    ReadOnlyConfigDomains.Discovery layoutDiscovery =
        ReadOnlyConfigDomains.discoverSystemConfig(
            ReadOnlyConfigDomains.SystemConfigFiles.of(
                null,
                null,
                null,
                null,
                under.authtypesProperties(),
                under.configXml()));
    assertEquals(4, layoutDiscovery.definitions().size());
    assertTrue(
        layoutDiscovery.definitions().stream()
            .anyMatch(d -> "authTypes.authtype.0".equals(d.key())));
    assertEquals("authtypes.properties", layoutDiscovery.definitions().get(0).sourceFile());
  }

  @Test
  void xxeAndMalformedConfigXmlAreRejected() throws Exception {
    String xxeXml =
        """
        <?xml version="1.0" encoding="UTF-8"?>
        <!DOCTYPE PSXServerConfiguration [
          <!ENTITY xxe SYSTEM "file:///etc/passwd">
        ]>
        <PSXServerConfiguration>
          <JdbcDriverConfigs>
            <PSXJdbcDriverConfig driverName="evil" className="&xxe;" containerTypeMapping="X" />
          </JdbcDriverConfigs>
        </PSXServerConfiguration>
        """;
    Path xxe = write("xxe-config.xml", xxeXml);
    ReadOnlyConfigDomains.Discovery xxeDiscovery =
        ReadOnlyConfigDomains.discoverSystemConfig(
            ReadOnlyConfigDomains.SystemConfigFiles.of(null, null, null, null, null, xxe));
    assertTrue(xxeDiscovery.definitions().isEmpty());
    assertTrue(
        xxeDiscovery.definitions().stream()
            .noneMatch(d -> d.key().contains("jdbcDrivers.evil")),
        "XXE entity must never be resolved into a catalog value");

    Path malformed = write("malformed-config.xml", "<PSXServerConfiguration><JdbcDriverConfigs>");
    ReadOnlyConfigDomains.Discovery malformedDiscovery =
        ReadOnlyConfigDomains.discoverSystemConfig(
            ReadOnlyConfigDomains.SystemConfigFiles.of(
                null,
                null,
                null,
                null,
                null,
                malformed));
    assertTrue(malformedDiscovery.definitions().isEmpty());

    // A bad XML file does not suppress valid sibling property files.
    Path auditLog = write(ReadOnlyConfigDomains.SOURCE_AUDIT_LOG_PROPERTIES, AUDIT_LOG_PROPERTIES);
    ReadOnlyConfigDomains.Discovery mixed =
        ReadOnlyConfigDomains.discoverSystemConfig(
            ReadOnlyConfigDomains.SystemConfigFiles.of(
                auditLog, null, null, null, null, xxe));
    assertTrue(mixed.definitions().stream().anyMatch(d -> "auditLog.generateLog".equals(d.key())));
    assertTrue(mixed.definitions().stream().noneMatch(d -> "config.xml".equals(d.sourceFile())));
  }

  @Test
  void nonAdminCallersNeverSeeSystemConfigEntriesAndCannotWrite() throws Exception {
    ReadOnlyConfigDomains.Discovery discovery =
        ReadOnlyConfigDomains.discoverSystemConfig(standardFiles());
    ConfigurationCatalogAdaptor designer =
        adaptor(false, discovery, tempDir.resolve("audit.jsonl"));

    for (String key :
        List.of(
            "auditLog.generateLog",
            "percAuditlog.adduser",
            "rxlogger.log4j.rootLogger",
            "objectStore.loginPw",
            "authTypes.authtype.0",
            "psxAcl.user.Default.serverAccessLevel.dataAccess",
            "jdbcDrivers.h2.className",
            "securityProvider.0.tableName",
            "psxSearchConfig.resultProcessingExits.102.2.name")) {
      assertNull(designer.findEntryByKey(key), key);
      assertTrue(
          designer.listEntries(null, null, null).stream()
              .noneMatch(e -> e.getKey().equals(key)),
          key);
    }
    for (String category : List.of("Audit", "ObjectStore", "Auth")) {
      assertTrue(designer.listEntries(null, category, null).isEmpty(), category);
    }
    for (ConfigurationCatalogEntry entry : designer.listEntries(null, null, null)) {
      assertFalse(
          entry.getSourceFile() != null && SYSTEM_SOURCES.contains(entry.getSourceFile()),
          "non-Admin must not see " + entry.getKey());
      if ("config.xml".equals(entry.getSourceFile())) {
        assertFalse(
            entry.getReadOnly(),
            "non-Admin must not see read-only config.xml entry " + entry.getKey());
      }
    }
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> designer.updateValue("auditLog.generateLog", "false"));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  void writesRollbacksAndImportsAgainstSystemConfigKeysAreRejectedWithoutTouchingDiskOrAudit()
      throws Exception {
    ReadOnlyConfigDomains.SystemConfigFiles files = standardFiles();
    Path auditLog = tempDir.resolve("catalog-audit.jsonl");
    ReadOnlyConfigDomains.Discovery discovery =
        ReadOnlyConfigDomains.discoverSystemConfig(files);
    ConfigurationCatalogAdaptor adaptor = adaptor(true, discovery, auditLog);

    Map<Path, String> before = new LinkedHashMap<>();
    for (Path path :
        List.of(
            files.auditLogProperties(),
            files.percAuditlogConf(),
            files.rxloggerProperties(),
            files.objectstoreProperties(),
            files.authtypesProperties(),
            files.configXml())) {
      before.put(path, Files.readString(path));
    }

    for (String key :
        List.of(
            "percAuditlog.adduser",
            "rxlogger.log4j.rootLogger",
            "objectStore.driverType",
            "objectStore.loginPw",
            "authTypes.authtype.0",
            "psxAcl.role.Admin.serverAccessLevel.administerServer",
            "jdbcDrivers.h2.className",
            "securityProvider.0.tableName",
            "psxSearchConfig.resultProcessingExits.102.2.name")) {
      WebApplicationException update =
          assertThrows(
              WebApplicationException.class, () -> adaptor.updateValue(key, "tampered"), key);
      assertEquals(405, update.getResponse().getStatus(), key);
      WebApplicationException rollback =
          assertThrows(WebApplicationException.class, () -> adaptor.rollback(key), key);
      assertEquals(405, rollback.getResponse().getStatus(), key);
      assertEquals(List.of(), adaptor.history(key), key);
    }

    // Import: restating a read-only value is UNCHANGED, a differing value is INVALID, and a
    // masked secret is SKIPPED_SECRET — and no row or result exposes a raw secret.
    ConfigurationCatalogEntry restated = new ConfigurationCatalogEntry();
    restated.setKey("auditLog.generateLog");
    restated.setCurrentValue("true");
    ConfigurationCatalogEntry changed = new ConfigurationCatalogEntry();
    changed.setKey("jdbcDrivers.h2.className");
    changed.setCurrentValue("org.evil.Driver");
    ConfigurationCatalogEntry masked = new ConfigurationCatalogEntry();
    masked.setKey("objectStore.loginPw");
    masked.setCurrentValue("********");
    ConfigurationCatalogImportRequest dryRunRequest = new ConfigurationCatalogImportRequest();
    dryRunRequest.setSchemaVersion("1");
    dryRunRequest.setDryRun(true);
    dryRunRequest.setEntries(List.of(restated, changed, masked));
    ConfigurationCatalogImportResult result = adaptor.importEntries(dryRunRequest);
    assertEquals(3, result.getRows().size());
    assertEquals("UNCHANGED", rowByKey(result, "auditLog.generateLog").getStatus());
    assertEquals("INVALID", rowByKey(result, "jdbcDrivers.h2.className").getStatus());
    assertEquals("SKIPPED_SECRET", rowByKey(result, "objectStore.loginPw").getStatus());
    for (ConfigurationCatalogImportRow row : result.getRows()) {
      for (String secret : RAW_SECRETS) {
        assertNoFieldContains(row, secret);
      }
    }

    // A non-dry-run apply carrying the INVALID change is rejected wholesale.
    dryRunRequest.setDryRun(false);
    IllegalArgumentException rejected =
        assertThrows(IllegalArgumentException.class, () -> adaptor.importEntries(dryRunRequest));
    assertTrue(rejected.getMessage().contains("jdbcDrivers.h2.className"));

    // A restated-only apply changes nothing, creates no backup, and writes no audit record.
    ConfigurationCatalogImportRequest restatedOnly = new ConfigurationCatalogImportRequest();
    restatedOnly.setSchemaVersion("1");
    restatedOnly.setDryRun(false);
    restatedOnly.setEntries(List.of(restated));
    ConfigurationCatalogImportResult restatedResult = adaptor.importEntries(restatedOnly);
    assertEquals(0, restatedResult.getChangedCount());
    assertTrue(restatedResult.getBackupFileNames().isEmpty());

    for (Map.Entry<Path, String> entry : before.entrySet()) {
      assertEquals(
          entry.getValue(),
          Files.readString(entry.getKey()),
          entry.getKey().getFileName() + " must be untouched");
    }
    assertFalse(Files.exists(auditLog), "no audit row may be written for rejected read-only keys");
    try (Stream<Path> paths = Files.list(tempDir)) {
      assertTrue(
          paths.noneMatch(p -> p.getFileName().toString().contains(".bak.")),
          "no backups may be created for read-only keys");
    }
  }

  @Test
  void objectStoreDiscoveryHonorsConfiguredObjectStorePropertiesPath() throws Exception {
    Path rxRoot = Files.createDirectories(tempDir.resolve("rxroot"));
    Path defaultDir = Files.createDirectories(rxRoot.resolve("rxconfig").resolve("Server"));
    Files.writeString(
        defaultDir.resolve(ReadOnlyConfigDomains.SOURCE_OBJECTSTORE_PROPERTIES),
        "driverType=DEFAULT\nloginPw=default-secret\n");
    Path customDir = Files.createDirectories(rxRoot.resolve("rxconfig").resolve("Custom"));
    Path customFile = customDir.resolve("custom-objectstore.properties");
    Files.writeString(customFile, "driverType=CUSTOM\nloginPw=custom-secret\n");

    Field propsField = PSServer.class.getDeclaredField("ms_serverProps");
    propsField.setAccessible(true);
    Object previousProps = propsField.get(null);
    try {
      PSProperties props = new PSProperties();
      props.setProperty(
          "objectStoreProperties", "rxconfig/Custom/custom-objectstore.properties");
      propsField.set(null, props);
      PathUtils.setThreadOnlyRxDir(rxRoot.toFile());
      ReadOnlyConfigDomains.SystemConfigFiles files = ReadOnlyConfigDomains.systemConfigFiles();
      assertEquals(customFile.normalize(), files.objectstoreProperties().normalize());
    } finally {
      PathUtils.unsetThreadOnlyRxDir(rxRoot.toFile());
      propsField.set(null, previousProps);
    }
  }

  @Test
  void systemConfigFilesUnderResolvesPortableLayoutPaths() {
    Path rxConfigDir = Path.of("rxconfig").resolve("Server");
    ReadOnlyConfigDomains.SystemConfigFiles files =
        ReadOnlyConfigDomains.SystemConfigFiles.under(rxConfigDir);

    assertEquals(
        rxConfigDir.resolve("audit-log.properties"), files.auditLogProperties());
    assertEquals(
        rxConfigDir.resolve("perc-auditlog.conf"), files.percAuditlogConf());
    assertEquals(
        rxConfigDir.resolve("rxlogger.properties"), files.rxloggerProperties());
    assertEquals(
        rxConfigDir.resolve("objectstore.properties"), files.objectstoreProperties());
    assertEquals(
        rxConfigDir.resolve("authtypes.properties"), files.authtypesProperties());
    assertEquals(rxConfigDir.resolve("config.xml"), files.configXml());
    assertEquals(
        rxConfigDir.resolve("Default").resolve("rxrepository.properties"),
        files.rxrepositoryProperties());
    assertEquals(
        rxConfigDir.resolve("startupProcessManager.properties"),
        files.startupProcessManagerProperties());
    for (Path path :
        List.of(
            files.auditLogProperties(),
            files.percAuditlogConf(),
            files.rxloggerProperties(),
            files.objectstoreProperties(),
            files.authtypesProperties(),
            files.configXml())) {
      assertEquals("Server", path.getParent().getFileName().toString());
      assertEquals("rxconfig", path.getParent().getParent().getFileName().toString());
    }
  }

  private static ConfigurationCatalogImportRow rowByKey(
      ConfigurationCatalogImportResult result, String key) {
    return result.getRows().stream()
        .filter(r -> key.equals(r.getKey()))
        .findFirst()
        .orElseThrow(() -> new AssertionError("missing import row " + key));
  }
}
