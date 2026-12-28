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
import com.percussion.utils.io.PathUtils;
import jakarta.ws.rs.WebApplicationException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Read-only discovery for the DTS realm/Tomcat-user files and the remaining
 * {@code system/config} routing/operational files (#9399): {@code dts-realm.properties},
 * {@code dts-realm.xml}, {@code tomcat-users.xml}, {@code addThumbnailURL.properties},
 * {@code RequestHandlers.xml} + the seven {@code requestHandlers/*.xml} files,
 * {@code mimemap.properties} (summarized), {@code sys_PackageConfiguration.xml},
 * {@code sys_DependencyMap.xml}, {@code sys_library_loader.xml}, {@code csmaps.xml},
 * {@code rw_processes.xml}, and {@code sys_processes.xml} surface as {@code readOnly=true},
 * Admin-only catalog entries; credentials in the realm/Tomcat-user files are always masked;
 * XML is parsed XXE-safely; missing files degrade gracefully; writes/rollbacks return 405 and
 * imports treat differing read-only values as invalid.
 */
@Tag("UnitTest")
class ConfigurationCatalogDtsRealmRouting9399Test {

  private static final String RAW_REALM_PASSWORD = "realm-password-secret";
  private static final String RAW_REALM_AUDITOR_PASSWORD = "realm-auditor-secret";
  private static final String RAW_REALM_ALICE_PASSWORD = "Example987!";
  private static final String RAW_REALM_TOKEN = "realm-fallback-token-secret";
  private static final String RAW_REALM_XML_PASSWORD = "realm-xml-secret";
  private static final String RAW_NESTED_REALM_PASSWORD = "nested-realm-secret";
  private static final String RAW_TOMCAT_USER_PASSWORD = "tomcat-user-secret";
  private static final String RAW_TOMCAT_ADMIN_PASSWORD = "tomcat-admin-secret";
  private static final String RAW_PROCESS_PASSWORD = "process-env-password-secret";
  private static final String RAW_GROUP_PASSWORD = "process-group-password-secret";

  private static final String DTS_REALM_PROPERTIES =
      "# Jetty HashLoginService realm (username: password[,roles...])\n"
          + "ps_manager: "
          + RAW_REALM_PASSWORD
          + ",deliverymanager,admin\n"
          + "auditor: "
          + RAW_REALM_AUDITOR_PASSWORD
          + ",viewer\n"
          + "alice="
          + RAW_REALM_ALICE_PASSWORD
          + ",viewer\n"
          + "fallbackSecretToken="
          + RAW_REALM_TOKEN
          + "\n";

  private static final String DTS_REALM_XML =
      """
      <?xml version="1.0"?>
      <Configure id="Server" class="org.eclipse.jetty.server.Server">
        <Call name="addBean">
          <Arg>
            <New id="metadataLogin" class="org.eclipse.jetty.security.HashLoginService">
              <Set name="name">metadata</Set>
              <Set name="config">
                <SystemProperty name="config.home" default="." />
                <SystemProperty name="realm.password" default="@@NESTED@@" />
                dts-realm.properties
              </Set>
              <Set name="hotReload">true</Set>
              <Set name="password">"""
          + RAW_REALM_XML_PASSWORD
          + """
      </Set>
            </New>
          </Arg>
        </Call>
      </Configure>
      """
          .replace("@@NESTED@@", RAW_NESTED_REALM_PASSWORD);

  private static final String TOMCAT_USERS_XML =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <tomcat-users>
        <role rolename="deliverymanager"/>
        <role rolename="manager-script"/>
        <user name="ps_manager" password=\""""
          + RAW_TOMCAT_USER_PASSWORD
          + """
      " roles="deliverymanager"/>
        <user name="admin" password=\""""
          + RAW_TOMCAT_ADMIN_PASSWORD
          + """
      " roles="manager-script"/>
      </tomcat-users>
      """;

  private static final String ADD_THUMBNAIL_URL_PROPERTIES =
      """
      # content type id = variant id
      123=456
      789=101
      """;

  private static final String REQUEST_HANDLERS_XML =
      """
      <?xml version='1.0' encoding='UTF-8' standalone='no'?>
      <RequestHandlerDefs>
        <RequestHandlerDef handlerName="agenthandler"
          className="com.example.AgentHandler" configFile="agentmanager.xml">
          <RequestRoots>
            <RequestRoot baseName="sys_agentManager">
              <RequestType>POST</RequestType>
              <RequestType>GET</RequestType>
            </RequestRoot>
          </RequestRoots>
        </RequestHandlerDef>
        <RequestHandlerDef handlerName="jobhandler"
          className="com.example.JobHandler" configFile="jobhandler.xml">
          <RequestRoots>
            <RequestRoot baseName="sys_jobHandler">
              <RequestType>POST</RequestType>
            </RequestRoot>
          </RequestRoots>
        </RequestHandlerDef>
      </RequestHandlerDefs>
      """;

  private static final String ACTIVE_ASSEMBLY_XML = "<root />";

  private static final String AGENT_MANAGER_XML =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <agentlist>
        <agent name="aging" servicetype="scheduled">
          <class>com.example.PSAging</class>
          <schedule delay="600" interval="600" />
        </agent>
        <agent name="servertime">
          <class>com.example.PSServerTime</class>
        </agent>
      </agentlist>
      """;

  private static final String COMPARE_XML =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <!DOCTYPE Compare SYSTEM "sys_Compare.dtd">
      <Compare version="1.0">
        <options>
          <option name="dcGranularity">20</option>
          <option name="dcHTML">1</option>
        </options>
      </Compare>
      """;

  private static final String GLOBAL_TEMPLATES_XML =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <GlobalTemplateHandlerConfig>
        <Option name="GlobalTemplateApp">rxs_GlobalTemplates</Option>
        <Option name="TouchVariants">yes</Option>
      </GlobalTemplateHandlerConfig>
      """;

  private static final String JOB_HANDLER_XML =
      """
      <PSXJobHandlerConfiguration>
        <InitParams>
          <InitParam name="global" value="on" />
        </InitParams>
        <Categories>
          <Category name="deploy">
            <InitParams>
              <InitParam name="role" value="admin" />
            </InitParams>
            <Jobs>
              <Job jobType="export" className="com.example.PSExportJob">
                <InitParams>
                  <InitParam name="format" value="zip" />
                </InitParams>
              </Job>
            </Jobs>
          </Category>
        </Categories>
      </PSXJobHandlerConfiguration>
      """;

  private static final String STORED_ACTIONS_XML =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <!DOCTYPE StoredActions SYSTEM "sys_StoredActions.dtd">
      <StoredActions>
        <ActionSet name="checkoutedit">
          <Action name="checkout" ignoreError="yes" />
          <Action name="edit" ignoreError="no" />
        </ActionSet>
        <ActionSet name="checkin">
          <Action name="checkin" ignoreError="yes" />
        </ActionSet>
      </StoredActions>
      """;

  private static final String WEBSERVICES_XML = "<root />";

  private static final String MIMEMAP_PROPERTIES =
      """
      htm=text/html
      html=text/html
      jpg=image/jpeg
      """;

  private static final String SYS_PACKAGE_CONFIGURATION_XML =
      """
      <PSXPackageConfiguration>
        <PSXDependencyMap>
          <PSXDependencyDef objectType="AclDef"
            objectTypeName="Acl Definition"
            handlerClass="com.example.AclHandler"
            isDeployableElement="no" supportsIdTypes="no" guidType="ACL" />
          <PSXDependencyDef objectType="Workflow"
            objectTypeName="Workflow"
            handlerClass="com.example.WorkflowHandler"
            isDeployableElement="yes" />
        </PSXDependencyMap>
        <PkgDeployOrder>
          <PkgElement objectType="Schema" parentType="Custom" />
          <PkgElement objectType="Workflow" />
        </PkgDeployOrder>
        <UninstallIgnoreTypes>
          <Object type="ROLE" />
        </UninstallIgnoreTypes>
      </PSXPackageConfiguration>
      """;

  private static final String SYS_DEPENDENCY_MAP_XML =
      """
      <PSXDependencyMap>
        <PSXDependencyDef objectType="Community"
          objectTypeName="Community"
          handlerClass="com.example.CommunityHandler" guidType="COMMUNITY_DEF" />
      </PSXDependencyMap>
      """;

  private static final String SYS_LIBRARY_LOADER_XML =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <LibraryLoader traceEnabled="no">
        <NativeLibs os="win">
          <NativeLib name="PSIPC.dll" location="bin" />
          <NativeLib name="PSJS.dll" location="bin" />
        </NativeLibs>
        <NativeLibs os="linux" />
      </LibraryLoader>
      """;

  private static final String CSMAPS_XML =
      """
      <?xml version='1.0' encoding='ISO-8859-1'?>
      <PSCharacterEncodings>
        <PSEncoding stdName="UTF-8" javaName="UTF8" desc="">
          <Alias name="UNICODE-1-1-UTF-8" />
        </PSEncoding>
        <PSEncoding stdName="ANSI" javaName="Cp1252" desc="Windows">
          <Alias name="1252" />
          <Alias name="WINDOWS-1252" />
        </PSEncoding>
      </PSCharacterEncodings>
      """;

  private static final String RW_PROCESSES_XML =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <Processes>
        <PSXProcess name="start" type="com.example.SimpleProcess">
          <PSXProcessDef os="win">
            <dir resolver="com.example.EnvResolver" value="{INSTALL_DIR}" />
            <executable value="execd.exe" />
            <params>
              <PSXParam name="spawn" />
              <PSXParam resolver="com.example.EnvResolver" value="-port 8080" />
              <group>
                <PSXParam name="cfg" value="{CONFIG_DIR}/exec.cfg" />
                <PSXParam name="PASSWORD" value="@@GROUP_PASSWORD@@" />
              </group>
            </params>
            <env>
              <PSXParam name="EXEC_PORT" value="8080" />
              <PSXParam name="PASSWORD" value="@@PROCESS_PASSWORD@@" />
            </env>
          </PSXProcessDef>
          <PSXProcessDef os="linux">
            <executable value="execd.bin" />
          </PSXProcessDef>
        </PSXProcess>
      </Processes>
      """
          .replace("@@PROCESS_PASSWORD@@", RAW_PROCESS_PASSWORD)
          .replace("@@GROUP_PASSWORD@@", RAW_GROUP_PASSWORD);

  private static final String SYS_PROCESSES_XML =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <Processes>
        <PSXProcess name="config_system" type="com.example.SimpleProcess">
          <PSXProcessDef os="win">
            <executable value="config_system.exe" />
            <params>
              <PSXParam value="-quiet" />
            </params>
          </PSXProcessDef>
        </PSXProcess>
      </Processes>
      """;

  @TempDir Path tempDir;

  private static Path write(Path dir, String fileName, String content) throws Exception {
    Path path = dir.resolve(fileName);
    Files.createDirectories(path.getParent());
    Files.writeString(path, content);
    return path;
  }

  private ReadOnlyConfigDomains.DtsRealmConfigFiles dtsRealmFiles() throws Exception {
    Path dtsRoot = Files.createDirectories(tempDir.resolve("Deployment").resolve("Server"));
    write(
        dtsRoot.resolve("etc"),
        ReadOnlyConfigDomains.SOURCE_DTS_REALM_PROPERTIES,
        DTS_REALM_PROPERTIES);
    write(dtsRoot.resolve("etc"), ReadOnlyConfigDomains.SOURCE_DTS_REALM_XML, DTS_REALM_XML);
    write(
        dtsRoot.resolve("conf"),
        ReadOnlyConfigDomains.SOURCE_TOMCAT_USERS_XML,
        TOMCAT_USERS_XML);
    return ReadOnlyConfigDomains.DtsRealmConfigFiles.under(dtsRoot);
  }

  private ReadOnlyConfigDomains.SystemConfigRoutingFiles routingFiles() throws Exception {
    Path configDir = Files.createDirectories(tempDir.resolve("system-config"));
    write(
        configDir,
        ReadOnlyConfigDomains.SOURCE_ADD_THUMBNAIL_URL_PROPERTIES,
        ADD_THUMBNAIL_URL_PROPERTIES);
    write(
        configDir,
        ReadOnlyConfigDomains.SOURCE_REQUEST_HANDLERS_XML,
        REQUEST_HANDLERS_XML);
    write(configDir.resolve("requestHandlers"), "activeassembly.xml", ACTIVE_ASSEMBLY_XML);
    write(configDir.resolve("requestHandlers"), "agentmanager.xml", AGENT_MANAGER_XML);
    write(configDir.resolve("requestHandlers"), "compare.xml", COMPARE_XML);
    write(configDir.resolve("requestHandlers"), "globaltemplates.xml", GLOBAL_TEMPLATES_XML);
    write(configDir.resolve("requestHandlers"), "jobhandler.xml", JOB_HANDLER_XML);
    write(configDir.resolve("requestHandlers"), "storedActions.xml", STORED_ACTIONS_XML);
    write(configDir.resolve("requestHandlers"), "webservices.xml", WEBSERVICES_XML);
    write(configDir, ReadOnlyConfigDomains.SOURCE_MIMEMAP_PROPERTIES, MIMEMAP_PROPERTIES);
    write(
        configDir.resolve("Deployer"),
        ReadOnlyConfigDomains.SOURCE_SYS_PACKAGE_CONFIGURATION_XML,
        SYS_PACKAGE_CONFIGURATION_XML);
    write(
        configDir.resolve("Deployment"),
        ReadOnlyConfigDomains.SOURCE_SYS_DEPENDENCY_MAP_XML,
        SYS_DEPENDENCY_MAP_XML);
    write(
        configDir,
        ReadOnlyConfigDomains.SOURCE_SYS_LIBRARY_LOADER_XML,
        SYS_LIBRARY_LOADER_XML);
    write(configDir, ReadOnlyConfigDomains.SOURCE_CSMAPS_XML, CSMAPS_XML);
    write(configDir, ReadOnlyConfigDomains.SOURCE_RW_PROCESSES_XML, RW_PROCESSES_XML);
    write(configDir, ReadOnlyConfigDomains.SOURCE_SYS_PROCESSES_XML, SYS_PROCESSES_XML);
    return ReadOnlyConfigDomains.SystemConfigRoutingFiles.under(configDir);
  }

  private static ReadOnlyConfigDomains.Discovery combine(
      ReadOnlyConfigDomains.Discovery... discoveries) {
    List<ConfigurationCatalog.Definition> definitions = new ArrayList<>();
    Map<String, String> rawValues = new LinkedHashMap<>();
    for (ReadOnlyConfigDomains.Discovery discovery : discoveries) {
      definitions.addAll(discovery.definitions());
      rawValues.putAll(discovery.rawValues());
    }
    return new ReadOnlyConfigDomains.Discovery(definitions, rawValues);
  }

  private ConfigurationCatalogAdaptor adaptor(
      boolean admin, ReadOnlyConfigDomains.Discovery discovery) {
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
        Clock.fixed(Instant.parse("2026-12-28T00:00:00Z"), ZoneOffset.UTC),
        () -> discovery,
        () -> tempDir.resolve("audit.jsonl"));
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

  private static ConfigurationCatalogEntry entry(
      ConfigurationCatalogAdaptor adaptor, String key) {
    ConfigurationCatalogEntry entry = adaptor.findEntryByKey(key);
    assertNotNull(entry, key);
    return entry;
  }

  @Test
  void dtsRealmAndRoutingFilesAreDiscoveredReadOnlyAdminAndMasked() throws Exception {
    ReadOnlyConfigDomains.Discovery dtsDiscovery =
        ReadOnlyConfigDomains.discoverDtsRealm(dtsRealmFiles());
    ReadOnlyConfigDomains.Discovery routingDiscovery =
        ReadOnlyConfigDomains.discoverSystemConfigRouting(routingFiles());
    ConfigurationCatalogAdaptor adaptor =
        adaptor(true, combine(dtsDiscovery, routingDiscovery));

    // --- dts-realm.properties (category Auth) ---
    ConfigurationCatalogEntry realmPassword =
        entry(adaptor, "dtsRealm.user.ps_manager.password");
    assertTrue(realmPassword.getSecret());
    assertEquals("********", realmPassword.getCurrentValue());
    assertTrue(realmPassword.getSecretConfigured());
    assertEquals("Auth", realmPassword.getCategory());
    assertEquals("dts-realm.properties", realmPassword.getSourceFile());
    assertTrue(realmPassword.getReadOnly());
    assertEquals("ADMIN", realmPassword.getVisibility());
    assertEquals(
        "deliverymanager,admin",
        entry(adaptor, "dtsRealm.user.ps_manager.roles").getCurrentValue());
    ConfigurationCatalogEntry auditorPassword =
        entry(adaptor, "dtsRealm.user.auditor.password");
    assertTrue(auditorPassword.getSecret());
    assertEquals("********", auditorPassword.getCurrentValue());
    ConfigurationCatalogEntry realmAlicePassword =
        entry(adaptor, "dtsRealm.user.alice.password");
    assertTrue(realmAlicePassword.getSecret());
    assertEquals("********", realmAlicePassword.getCurrentValue());
    assertEquals(
        "viewer", entry(adaptor, "dtsRealm.user.alice.roles").getCurrentValue());
    ConfigurationCatalogEntry realmToken =
        entry(adaptor, "dtsRealm.user.fallbackSecretToken.password");
    assertTrue(realmToken.getSecret());
    assertEquals("********", realmToken.getCurrentValue());

    // --- dts-realm.xml (category Auth) ---
    ConfigurationCatalogEntry realmBean = entry(adaptor, "dtsRealm.metadataLogin.class");
    assertEquals("org.eclipse.jetty.security.HashLoginService", realmBean.getCurrentValue());
    assertEquals("Auth", realmBean.getCategory());
    assertEquals("dts-realm.xml", realmBean.getSourceFile());
    assertTrue(realmBean.getReadOnly());
    assertEquals("ADMIN", realmBean.getVisibility());
    assertEquals(
        "metadata", entry(adaptor, "dtsRealm.metadataLogin.set.name").getCurrentValue());
    assertEquals(
        "config.home",
        entry(
                adaptor,
                "dtsRealm.metadataLogin.set.config.systemProperty.name")
            .getCurrentValue());
    assertEquals(
        "dts-realm.properties",
        entry(adaptor, "dtsRealm.metadataLogin.set.config").getCurrentValue());
    ConfigurationCatalogEntry nestedRealmPassword =
        entry(
            adaptor,
            "dtsRealm.metadataLogin.set.config.systemProperty-1.default");
    assertTrue(nestedRealmPassword.getSecret());
    assertEquals("********", nestedRealmPassword.getCurrentValue());
    assertTrue(
        entry(adaptor, "dtsRealm.metadataLogin.set.config.systemProperty-1.name")
            .getSecret());
    assertEquals(
        "true", entry(adaptor, "dtsRealm.metadataLogin.set.hotReload").getCurrentValue());
    ConfigurationCatalogEntry realmXmlPassword =
        entry(adaptor, "dtsRealm.metadataLogin.set.password");
    assertTrue(realmXmlPassword.getSecret());
    assertEquals("********", realmXmlPassword.getCurrentValue());
    assertTrue(realmXmlPassword.getSecretConfigured());

    // --- tomcat-users.xml (category Auth) ---
    assertEquals(
        "deliverymanager", entry(adaptor, "dtsUsers.role.0.rolename").getCurrentValue());
    ConfigurationCatalogEntry tomcatUserPassword =
        entry(adaptor, "dtsUsers.user.0.password");
    assertTrue(tomcatUserPassword.getSecret());
    assertEquals("********", tomcatUserPassword.getCurrentValue());
    assertTrue(tomcatUserPassword.getSecretConfigured());
    assertEquals("Auth", tomcatUserPassword.getCategory());
    assertEquals("tomcat-users.xml", tomcatUserPassword.getSourceFile());
    assertTrue(tomcatUserPassword.getReadOnly());
    assertEquals("ADMIN", tomcatUserPassword.getVisibility());
    assertEquals("ps_manager", entry(adaptor, "dtsUsers.user.0.name").getCurrentValue());
    assertEquals(
        "deliverymanager", entry(adaptor, "dtsUsers.user.0.roles").getCurrentValue());
    ConfigurationCatalogEntry tomcatAdminPassword =
        entry(adaptor, "dtsUsers.user.1.password");
    assertTrue(tomcatAdminPassword.getSecret());
    assertEquals("********", tomcatAdminPassword.getCurrentValue());
    assertEquals("admin", entry(adaptor, "dtsUsers.user.1.name").getCurrentValue());

    // --- addThumbnailURL.properties (category Server) ---
    ConfigurationCatalogEntry thumbnail =
        entry(adaptor, "addThumbnailURL.123");
    assertEquals("456", thumbnail.getCurrentValue());
    assertEquals("Server", thumbnail.getCategory());
    assertEquals("addThumbnailURL.properties", thumbnail.getSourceFile());
    assertTrue(thumbnail.getReadOnly());
    assertEquals("ADMIN", thumbnail.getVisibility());
    assertEquals("101", entry(adaptor, "addThumbnailURL.789").getCurrentValue());

    // --- RequestHandlers.xml (category Server) ---
    ConfigurationCatalogEntry handler =
        entry(adaptor, "requestHandlers.agenthandler.className");
    assertEquals("com.example.AgentHandler", handler.getCurrentValue());
    assertEquals("Server", handler.getCategory());
    assertEquals("RequestHandlers.xml", handler.getSourceFile());
    assertTrue(handler.getReadOnly());
    assertEquals("ADMIN", handler.getVisibility());
    assertEquals(
        "agentmanager.xml",
        entry(adaptor, "requestHandlers.agenthandler.configFile").getCurrentValue());
    assertEquals(
        "sys_agentManager",
        entry(adaptor, "requestHandlers.agenthandler.requestRoot.0.baseName")
            .getCurrentValue());
    assertEquals(
        "POST",
        entry(adaptor, "requestHandlers.agenthandler.requestRoot.0.requestType.0")
            .getCurrentValue());
    assertEquals(
        "GET",
        entry(adaptor, "requestHandlers.agenthandler.requestRoot.0.requestType.1")
            .getCurrentValue());
    assertEquals(
        "sys_jobHandler",
        entry(adaptor, "requestHandlers.jobhandler.requestRoot.0.baseName")
            .getCurrentValue());

    // --- requestHandlers/*.xml (category Server) ---
    ConfigurationCatalogEntry emptyConfig = entry(adaptor, "requestHandlerConfig.activeassembly");
    assertEquals("", emptyConfig.getCurrentValue());
    assertEquals("activeassembly.xml", emptyConfig.getSourceFile());
    assertTrue(emptyConfig.getReadOnly());
    assertEquals("ADMIN", emptyConfig.getVisibility());
    assertEquals(
        "", entry(adaptor, "requestHandlerConfig.webservices").getCurrentValue());
    assertEquals(
        "scheduled",
        entry(adaptor, "requestHandlerConfig.agentmanager.agent.aging.servicetype")
            .getCurrentValue());
    assertEquals(
        "com.example.PSAging",
        entry(adaptor, "requestHandlerConfig.agentmanager.agent.aging.class")
            .getCurrentValue());
    assertEquals(
        "600",
        entry(adaptor, "requestHandlerConfig.agentmanager.agent.aging.schedule.interval")
            .getCurrentValue());
    assertEquals(
        "com.example.PSServerTime",
        entry(adaptor, "requestHandlerConfig.agentmanager.agent.servertime.class")
            .getCurrentValue());
    assertEquals(
        "1.0", entry(adaptor, "requestHandlerConfig.compare.version").getCurrentValue());
    assertEquals(
        "20",
        entry(adaptor, "requestHandlerConfig.compare.option.dcGranularity")
            .getCurrentValue());
    assertEquals(
        "rxs_GlobalTemplates",
        entry(adaptor, "requestHandlerConfig.globaltemplates.option.GlobalTemplateApp")
            .getCurrentValue());
    assertEquals(
        "yes",
        entry(adaptor, "requestHandlerConfig.globaltemplates.option.TouchVariants")
            .getCurrentValue());
    assertEquals(
        "on",
        entry(adaptor, "requestHandlerConfig.jobhandler.initParam.global")
            .getCurrentValue());
    assertEquals(
        "admin",
        entry(adaptor, "requestHandlerConfig.jobhandler.category.deploy.initParam.role")
            .getCurrentValue());
    assertEquals(
        "com.example.PSExportJob",
        entry(
                adaptor,
                "requestHandlerConfig.jobhandler.category.deploy.job.export.className")
            .getCurrentValue());
    assertEquals(
        "zip",
        entry(
                adaptor,
                "requestHandlerConfig.jobhandler.category.deploy.job.export.initParam.format")
            .getCurrentValue());
    assertEquals(
        "checkout",
        entry(
                adaptor,
                "requestHandlerConfig.storedActions.actionSet.checkoutedit.action.checkout.name")
            .getCurrentValue());
    assertEquals(
        "yes",
        entry(
                adaptor,
                "requestHandlerConfig.storedActions.actionSet.checkoutedit.action.checkout.ignoreError")
            .getCurrentValue());
    assertEquals(
        "checkin",
        entry(
                adaptor,
                "requestHandlerConfig.storedActions.actionSet.checkin.action.checkin.name")
            .getCurrentValue());

    // --- mimemap.properties (summarized) ---
    ConfigurationCatalogEntry mimeSummary = entry(adaptor, "mimeMap.entryCount");
    assertEquals("3", mimeSummary.getCurrentValue());
    assertEquals("integer", mimeSummary.getDataType());
    assertEquals("Server", mimeSummary.getCategory());
    assertEquals("mimemap.properties", mimeSummary.getSourceFile());
    assertTrue(mimeSummary.getReadOnly());
    assertEquals("ADMIN", mimeSummary.getVisibility());
    assertNull(adaptor.findEntryByKey("mimeMap.htm"));

    // --- sys_PackageConfiguration.xml / sys_DependencyMap.xml (category Import) ---
    ConfigurationCatalogEntry packageDep =
        entry(adaptor, "packageConfiguration.dependency.AclDef.handlerClass");
    assertEquals("com.example.AclHandler", packageDep.getCurrentValue());
    assertEquals("Import", packageDep.getCategory());
    assertEquals("sys_PackageConfiguration.xml", packageDep.getSourceFile());
    assertTrue(packageDep.getReadOnly());
    assertEquals("ADMIN", packageDep.getVisibility());
    assertEquals(
        "ACL",
        entry(adaptor, "packageConfiguration.dependency.AclDef.guidType").getCurrentValue());
    assertEquals(
        "Schema",
        entry(adaptor, "packageConfiguration.deployOrder.0.objectType")
            .getCurrentValue());
    assertEquals(
        "ROLE",
        entry(adaptor, "packageConfiguration.uninstallIgnoreType.0.type")
            .getCurrentValue());
    ConfigurationCatalogEntry dependencyMapDep =
        entry(adaptor, "dependencyMap.dependency.Community.guidType");
    assertEquals("COMMUNITY_DEF", dependencyMapDep.getCurrentValue());
    assertEquals("Import", dependencyMapDep.getCategory());
    assertEquals("sys_DependencyMap.xml", dependencyMapDep.getSourceFile());
    assertTrue(dependencyMapDep.getReadOnly());
    assertEquals("ADMIN", dependencyMapDep.getVisibility());

    // --- sys_library_loader.xml / csmaps.xml (category Server) ---
    ConfigurationCatalogEntry trace = entry(adaptor, "libraryLoader.traceEnabled");
    assertEquals("no", trace.getCurrentValue());
    assertEquals("string", trace.getDataType());
    assertEquals("sys_library_loader.xml", trace.getSourceFile());
    assertTrue(trace.getReadOnly());
    assertEquals(
        "PSIPC.dll",
        entry(adaptor, "libraryLoader.nativeLibs.win.nativeLib.0.name")
            .getCurrentValue());
    assertEquals(
        "linux",
        entry(adaptor, "libraryLoader.nativeLibs.linux.os").getCurrentValue());
    assertEquals(
        "UTF-8", entry(adaptor, "csmaps.encoding.UTF8.stdName").getCurrentValue());
    assertEquals(
        "UNICODE-1-1-UTF-8",
        entry(adaptor, "csmaps.encoding.UTF8.alias.0").getCurrentValue());
    assertEquals(
        "Windows", entry(adaptor, "csmaps.encoding.Cp1252.desc").getCurrentValue());
    assertEquals(
        "WINDOWS-1252",
        entry(adaptor, "csmaps.encoding.Cp1252.alias.1").getCurrentValue());

    // --- rw_processes.xml / sys_processes.xml (category Server) ---
    ConfigurationCatalogEntry processType =
        entry(adaptor, "rwProcesses.process.start.type");
    assertEquals("com.example.SimpleProcess", processType.getCurrentValue());
    assertEquals("Server", processType.getCategory());
    assertEquals("rw_processes.xml", processType.getSourceFile());
    assertTrue(processType.getReadOnly());
    assertEquals(
        "com.example.EnvResolver",
        entry(adaptor, "rwProcesses.process.start.processDef.0.dir.resolver")
            .getCurrentValue());
    assertEquals(
        "execd.exe",
        entry(adaptor, "rwProcesses.process.start.processDef.0.executable.value")
            .getCurrentValue());
    assertEquals(
        "spawn",
        entry(adaptor, "rwProcesses.process.start.processDef.0.params.0.name")
            .getCurrentValue());
    assertEquals(
        "-port 8080",
        entry(adaptor, "rwProcesses.process.start.processDef.0.params.1.value")
            .getCurrentValue());
    assertEquals(
        "cfg",
        entry(adaptor, "rwProcesses.process.start.processDef.0.params.2.group.0.name")
            .getCurrentValue());
    assertEquals(
        "{CONFIG_DIR}/exec.cfg",
        entry(adaptor, "rwProcesses.process.start.processDef.0.params.2.group.0.value")
            .getCurrentValue());
    ConfigurationCatalogEntry groupPassword =
        entry(adaptor, "rwProcesses.process.start.processDef.0.params.2.group.1.value");
    assertTrue(groupPassword.getSecret());
    assertEquals("********", groupPassword.getCurrentValue());
    assertEquals(
        "EXEC_PORT",
        entry(adaptor, "rwProcesses.process.start.processDef.0.env.0.name")
            .getCurrentValue());
    ConfigurationCatalogEntry processEnvPassword =
        entry(adaptor, "rwProcesses.process.start.processDef.0.env.1.value");
    assertTrue(processEnvPassword.getSecret());
    assertEquals("********", processEnvPassword.getCurrentValue());
    assertEquals(
        "PASSWORD",
        entry(adaptor, "rwProcesses.process.start.processDef.0.env.1.name")
            .getCurrentValue());
    assertEquals(
        "execd.bin",
        entry(adaptor, "rwProcesses.process.start.processDef.1.executable.value")
            .getCurrentValue());
    assertEquals(
        "config_system.exe",
        entry(adaptor, "sysProcesses.process.config_system.processDef.0.executable.value")
            .getCurrentValue());
    assertEquals(
        "-quiet",
        entry(adaptor, "sysProcesses.process.config_system.processDef.0.params.0.value")
            .getCurrentValue());

    // Every new entry is Admin read-only; no raw secret leaks via list or redacted export.
    List<String> sources =
        List.of(
            ReadOnlyConfigDomains.SOURCE_DTS_REALM_PROPERTIES,
            ReadOnlyConfigDomains.SOURCE_DTS_REALM_XML,
            ReadOnlyConfigDomains.SOURCE_TOMCAT_USERS_XML,
            ReadOnlyConfigDomains.SOURCE_ADD_THUMBNAIL_URL_PROPERTIES,
            ReadOnlyConfigDomains.SOURCE_REQUEST_HANDLERS_XML,
            "activeassembly.xml",
            "agentmanager.xml",
            "compare.xml",
            "globaltemplates.xml",
            "jobhandler.xml",
            "storedActions.xml",
            "webservices.xml",
            ReadOnlyConfigDomains.SOURCE_MIMEMAP_PROPERTIES,
            ReadOnlyConfigDomains.SOURCE_SYS_PACKAGE_CONFIGURATION_XML,
            ReadOnlyConfigDomains.SOURCE_SYS_DEPENDENCY_MAP_XML,
            ReadOnlyConfigDomains.SOURCE_SYS_LIBRARY_LOADER_XML,
            ReadOnlyConfigDomains.SOURCE_CSMAPS_XML,
            ReadOnlyConfigDomains.SOURCE_RW_PROCESSES_XML,
            ReadOnlyConfigDomains.SOURCE_SYS_PROCESSES_XML);
    for (ConfigurationCatalogEntry e : adaptor.listEntries(null, null, null)) {
      if (sources.contains(e.getSourceFile())) {
        assertTrue(e.getReadOnly(), e.getKey());
        assertEquals("ADMIN", e.getVisibility(), e.getKey());
        assertNoFieldContains(e, RAW_REALM_PASSWORD);
        assertNoFieldContains(e, RAW_REALM_AUDITOR_PASSWORD);
        assertNoFieldContains(e, RAW_REALM_ALICE_PASSWORD);
        assertNoFieldContains(e, RAW_REALM_TOKEN);
        assertNoFieldContains(e, RAW_REALM_XML_PASSWORD);
        assertNoFieldContains(e, RAW_NESTED_REALM_PASSWORD);
        assertNoFieldContains(e, RAW_TOMCAT_USER_PASSWORD);
        assertNoFieldContains(e, RAW_TOMCAT_ADMIN_PASSWORD);
        assertNoFieldContains(e, RAW_PROCESS_PASSWORD);
        assertNoFieldContains(e, RAW_GROUP_PASSWORD);
      }
    }
    for (ConfigurationCatalogEntry e : adaptor.exportEntries(null, null, null).getEntries()) {
      assertNoFieldContains(e, RAW_REALM_PASSWORD);
      assertNoFieldContains(e, RAW_REALM_AUDITOR_PASSWORD);
      assertNoFieldContains(e, RAW_REALM_ALICE_PASSWORD);
      assertNoFieldContains(e, RAW_REALM_TOKEN);
      assertNoFieldContains(e, RAW_REALM_XML_PASSWORD);
      assertNoFieldContains(e, RAW_NESTED_REALM_PASSWORD);
      assertNoFieldContains(e, RAW_TOMCAT_USER_PASSWORD);
      assertNoFieldContains(e, RAW_TOMCAT_ADMIN_PASSWORD);
      assertNoFieldContains(e, RAW_PROCESS_PASSWORD);
      assertNoFieldContains(e, RAW_GROUP_PASSWORD);
    }
    for (String source : sources) {
      List<ConfigurationCatalogEntry> filtered = adaptor.listEntries(null, null, source);
      assertFalse(filtered.isEmpty(), source);
      assertTrue(filtered.stream().allMatch(e -> source.equals(e.getSourceFile())), source);
    }

    // Non-Admin callers never see the new domains.
    ConfigurationCatalogAdaptor designer =
        adaptor(false, combine(dtsDiscovery, routingDiscovery));
    for (String key :
        List.of(
            "dtsRealm.user.ps_manager.password",
            "dtsRealm.metadataLogin.set.name",
            "dtsUsers.user.0.password",
            "addThumbnailURL.123",
            "requestHandlers.agenthandler.className",
            "requestHandlerConfig.agentmanager.agent.aging.class",
            "mimeMap.entryCount",
            "packageConfiguration.dependency.AclDef.handlerClass",
            "dependencyMap.dependency.Community.guidType",
            "libraryLoader.traceEnabled",
            "csmaps.encoding.UTF8.stdName",
            "rwProcesses.process.start.type",
            "sysProcesses.process.config_system.type")) {
      assertNull(designer.findEntryByKey(key), key);
    }

    // Writes and rollbacks against the new read-only keys return 405.
    for (String key :
        List.of(
            "dtsRealm.user.ps_manager.password",
            "dtsRealm.metadataLogin.set.hotReload",
            "dtsUsers.user.0.password",
            "addThumbnailURL.123",
            "requestHandlers.agenthandler.className",
            "requestHandlerConfig.agentmanager.agent.aging.class",
            "mimeMap.entryCount",
            "packageConfiguration.dependency.AclDef.handlerClass",
            "dependencyMap.dependency.Community.guidType",
            "libraryLoader.traceEnabled",
            "csmaps.encoding.UTF8.stdName",
            "rwProcesses.process.start.type",
            "sysProcesses.process.config_system.type")) {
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

    // Import treats read-only entries as no-op: a differing proposed value is INVALID.
    ConfigurationCatalogImportRequest importRequest =
        new ConfigurationCatalogImportRequest("1", null, true, null);
    ConfigurationCatalogEntry tampered = new ConfigurationCatalogEntry();
    tampered.setKey("addThumbnailURL.123");
    tampered.setCurrentValue("999");
    importRequest.setEntries(List.of(tampered));
    var importResult = adaptor.importEntries(importRequest);
    assertTrue(importResult.getDryRun());
    assertFalse(importResult.getApplied());
    assertEquals(1, importResult.getInvalidCount());
    assertEquals(0, importResult.getAppliedCount());
    assertTrue(
        importResult.getRows().get(0).getValidationError().contains("read-only"),
        importResult.getRows().get(0).getValidationError());
    assertEquals("456", entry(adaptor, "addThumbnailURL.123").getCurrentValue());
  }

  @Test
  void xxeMalformedAndMissingFilesContributeNothing() throws Exception {
    // Every new file absent: empty discovery, no exception.
    assertTrue(ReadOnlyConfigDomains.discoverDtsRealm(ReadOnlyConfigDomains.DtsRealmConfigFiles.none())
        .definitions()
        .isEmpty());
    assertTrue(ReadOnlyConfigDomains.discoverDtsRealm(null).definitions().isEmpty());
    assertTrue(
        ReadOnlyConfigDomains.discoverDtsRealm(
                ReadOnlyConfigDomains.DtsRealmConfigFiles.under(
                    tempDir.resolve("absent-deployment").resolve("Server")))
            .definitions()
            .isEmpty());
    assertTrue(
        ReadOnlyConfigDomains.discoverSystemConfigRouting(
                ReadOnlyConfigDomains.SystemConfigRoutingFiles.none())
            .definitions()
            .isEmpty());
    assertTrue(ReadOnlyConfigDomains.discoverSystemConfigRouting(null).definitions().isEmpty());
    assertTrue(
        ReadOnlyConfigDomains.discoverSystemConfigRouting(
                ReadOnlyConfigDomains.SystemConfigRoutingFiles.under(tempDir.resolve("absent")))
            .definitions()
            .isEmpty());

    // XXE / malformed XML never yields entries from that file.
    String xxe =
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
            + "<!DOCTYPE root [ <!ENTITY xxe SYSTEM \"file:///etc/passwd\"> ]>\n"
            + "<root attr=\"&xxe;\"><child>&xxe;</child></root>\n";
    String xxeTomcat =
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
            + "<!DOCTYPE tomcat-users [ <!ENTITY xxe SYSTEM \"file:///etc/passwd\"> ]>\n"
            + "<tomcat-users><user name=\"&xxe;\" password=\"&xxe;\"/></tomcat-users>\n";
    Path dtsRoot = Files.createDirectories(tempDir.resolve("xxe-dts"));
    write(dtsRoot, ReadOnlyConfigDomains.SOURCE_DTS_REALM_XML, xxe);
    write(dtsRoot, ReadOnlyConfigDomains.SOURCE_TOMCAT_USERS_XML, xxeTomcat);
    ReadOnlyConfigDomains.Discovery dtsXxe =
        ReadOnlyConfigDomains.discoverDtsRealm(
            ReadOnlyConfigDomains.DtsRealmConfigFiles.of(null, dtsRoot.resolve(
                ReadOnlyConfigDomains.SOURCE_DTS_REALM_XML), dtsRoot.resolve(
                ReadOnlyConfigDomains.SOURCE_TOMCAT_USERS_XML)));
    assertTrue(dtsXxe.definitions().isEmpty());

    String xxeCompare =
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
            + "<!DOCTYPE Compare [ <!ENTITY xxe SYSTEM \"file:///etc/passwd\"> ]>\n"
            + "<Compare version=\"&xxe;\"><options><option name=\"dcGranularity\">&xxe;"
            + "</option></options></Compare>\n";
    Path badConfigDir = Files.createDirectories(tempDir.resolve("xxe-routing"));
    Path sysLibrary = write(
        badConfigDir,
        ReadOnlyConfigDomains.SOURCE_SYS_LIBRARY_LOADER_XML,
        xxe.replace("root", "LibraryLoader"));
    ReadOnlyConfigDomains.Discovery routingXxe =
        ReadOnlyConfigDomains.discoverSystemConfigRouting(
            ReadOnlyConfigDomains.SystemConfigRoutingFiles.of(
                null,
                write(badConfigDir, "bad-request-handlers.xml", "<RequestHandlerDefs>"),
                List.of(
                    write(badConfigDir, "storedActions.xml", "<StoredActions>"),
                    write(badConfigDir, "compare.xml", xxeCompare)),
                null,
                write(badConfigDir, "bad-package.xml", xxe.replace("root", "PSXPackageConfiguration")),
                write(badConfigDir, "bad-dependency.xml", xxe.replace("root", "PSXDependencyMap")),
                sysLibrary,
                write(badConfigDir, "bad-csmaps.xml", "<PSCharacterEncodings>"),
                write(badConfigDir, "bad-rw-processes.xml", xxe.replace("root", "Processes")),
                write(badConfigDir, "bad-sys-processes.xml", "<Processes>")));
    assertTrue(
        routingXxe.definitions().stream()
            .noneMatch(
                d ->
                    ReadOnlyConfigDomains.SOURCE_SYS_LIBRARY_LOADER_XML.equals(d.sourceFile())
                        || ReadOnlyConfigDomains.SOURCE_SYS_PACKAGE_CONFIGURATION_XML.equals(
                            d.sourceFile())
                        || ReadOnlyConfigDomains.SOURCE_SYS_DEPENDENCY_MAP_XML.equals(
                            d.sourceFile())
                        || ReadOnlyConfigDomains.SOURCE_CSMAPS_XML.equals(d.sourceFile())
                        || ReadOnlyConfigDomains.SOURCE_RW_PROCESSES_XML.equals(d.sourceFile())
                        || ReadOnlyConfigDomains.SOURCE_SYS_PROCESSES_XML.equals(d.sourceFile())
                        || "storedActions.xml".equals(d.sourceFile())
                        || "compare.xml".equals(d.sourceFile())),
        routingXxe.definitions().toString());

    // A bad XML file does not suppress valid sibling files.
    ReadOnlyConfigDomains.Discovery dtsMixed =
        ReadOnlyConfigDomains.discoverDtsRealm(
            ReadOnlyConfigDomains.DtsRealmConfigFiles.of(
                write(dtsRoot, "valid-dts-realm.properties", DTS_REALM_PROPERTIES),
                dtsRoot.resolve(ReadOnlyConfigDomains.SOURCE_DTS_REALM_XML),
                null));
    assertTrue(
        dtsMixed.definitions().stream()
            .anyMatch(d -> "dtsRealm.user.ps_manager.password".equals(d.key())));
    assertTrue(
        dtsMixed.definitions().stream()
            .noneMatch(d -> ReadOnlyConfigDomains.SOURCE_DTS_REALM_XML.equals(d.sourceFile())));

    ReadOnlyConfigDomains.Discovery routingMixed =
        ReadOnlyConfigDomains.discoverSystemConfigRouting(
            ReadOnlyConfigDomains.SystemConfigRoutingFiles.of(
                write(
                    badConfigDir,
                    ReadOnlyConfigDomains.SOURCE_ADD_THUMBNAIL_URL_PROPERTIES,
                    ADD_THUMBNAIL_URL_PROPERTIES),
                null,
                List.of(),
                null,
                null,
                null,
                sysLibrary,
                null,
                null,
                null));
    assertTrue(
        routingMixed.definitions().stream()
            .anyMatch(d -> "addThumbnailURL.123".equals(d.key())));
    assertTrue(
        routingMixed.definitions().stream()
            .noneMatch(
                d ->
                    ReadOnlyConfigDomains.SOURCE_SYS_LIBRARY_LOADER_XML.equals(d.sourceFile())));
  }

  @Test
  void configRecordsResolvePortableLayoutsAndProductionDeployedLayout() throws Exception {
    Path dtsRoot = Path.of("Deployment").resolve("Server");
    ReadOnlyConfigDomains.DtsRealmConfigFiles underDts =
        ReadOnlyConfigDomains.DtsRealmConfigFiles.under(dtsRoot);
    assertEquals(
        dtsRoot.resolve("etc").resolve(ReadOnlyConfigDomains.SOURCE_DTS_REALM_PROPERTIES),
        underDts.dtsRealmProperties());
    assertEquals(
        dtsRoot.resolve("etc").resolve(ReadOnlyConfigDomains.SOURCE_DTS_REALM_XML),
        underDts.dtsRealmXml());
    assertEquals(
        dtsRoot.resolve("conf").resolve(ReadOnlyConfigDomains.SOURCE_TOMCAT_USERS_XML),
        underDts.tomcatUsersXml());

    Path sourceConfig = Path.of("system").resolve("config");
    ReadOnlyConfigDomains.SystemConfigRoutingFiles underRouting =
        ReadOnlyConfigDomains.SystemConfigRoutingFiles.under(sourceConfig);
    assertEquals(7, underRouting.requestHandlerConfigs().size());
    assertEquals(
        sourceConfig.resolve("requestHandlers").resolve("activeassembly.xml"),
        underRouting.requestHandlerConfigs().get(0));
    assertEquals(
        sourceConfig.resolve("Deployer").resolve("sys_PackageConfiguration.xml"),
        underRouting.sysPackageConfigurationXml());
    assertEquals(
        sourceConfig.resolve("Deployment").resolve("sys_DependencyMap.xml"),
        underRouting.sysDependencyMapXml());

    // Production resolution of the deployed rxconfig/DTS layout.
    Path rxRoot = Files.createDirectories(tempDir.resolve("rxroot"));
    Path dtsServer = Files.createDirectories(rxRoot.resolve("Deployment").resolve("Server"));
    Path dtsRealmProps =
        write(
            dtsServer.resolve("etc"),
            ReadOnlyConfigDomains.SOURCE_DTS_REALM_PROPERTIES,
            DTS_REALM_PROPERTIES);
    Path dtsRealmXml =
        write(
            dtsServer.resolve("etc"),
            ReadOnlyConfigDomains.SOURCE_DTS_REALM_XML,
            DTS_REALM_XML);
    Path tomcatUsers =
        write(
            dtsServer.resolve("conf"),
            ReadOnlyConfigDomains.SOURCE_TOMCAT_USERS_XML,
            TOMCAT_USERS_XML);

    Path rxConfigServer = Files.createDirectories(rxRoot.resolve("rxconfig").resolve("Server"));
    Path thumbnail =
        write(
            rxConfigServer,
            ReadOnlyConfigDomains.SOURCE_ADD_THUMBNAIL_URL_PROPERTIES,
            ADD_THUMBNAIL_URL_PROPERTIES);
    Path requestHandlers =
        write(rxConfigServer, ReadOnlyConfigDomains.SOURCE_REQUEST_HANDLERS_XML, REQUEST_HANDLERS_XML);
    Path compare =
        write(
            rxConfigServer.resolve("requestHandlers"),
            "compare.xml",
            COMPARE_XML);
    Path mimeMap =
        write(rxConfigServer, ReadOnlyConfigDomains.SOURCE_MIMEMAP_PROPERTIES, MIMEMAP_PROPERTIES);
    Path packageConfig =
        write(
            rxRoot.resolve("sys_Packager").resolve("server").resolve("cfg"),
            ReadOnlyConfigDomains.SOURCE_SYS_PACKAGE_CONFIGURATION_XML,
            SYS_PACKAGE_CONFIGURATION_XML);
    Path dependencyMap =
        write(
            rxRoot.resolve("sys_MultiServerManager").resolve("server").resolve("cfg"),
            ReadOnlyConfigDomains.SOURCE_SYS_DEPENDENCY_MAP_XML,
            SYS_DEPENDENCY_MAP_XML);
    Path libraryLoader =
        write(
            rxConfigServer,
            ReadOnlyConfigDomains.SOURCE_SYS_LIBRARY_LOADER_XML,
            SYS_LIBRARY_LOADER_XML);
    Path csmaps = write(rxConfigServer, ReadOnlyConfigDomains.SOURCE_CSMAPS_XML, CSMAPS_XML);
    Path rwProcesses =
        write(rxConfigServer, ReadOnlyConfigDomains.SOURCE_RW_PROCESSES_XML, RW_PROCESSES_XML);
    Path sysProcesses =
        write(rxConfigServer, ReadOnlyConfigDomains.SOURCE_SYS_PROCESSES_XML, SYS_PROCESSES_XML);

    String previousRxDeployDir = System.getProperty("rxdeploydir");
    System.clearProperty("rxdeploydir");
    PathUtils.setThreadOnlyRxDir(rxRoot.toFile());
    try {
      ReadOnlyConfigDomains.DtsRealmConfigFiles resolvedDts =
          ReadOnlyConfigDomains.dtsRealmConfigFiles();
      assertEquals(dtsRealmProps.normalize(), resolvedDts.dtsRealmProperties().normalize());
      assertEquals(dtsRealmXml.normalize(), resolvedDts.dtsRealmXml().normalize());
      assertEquals(tomcatUsers.normalize(), resolvedDts.tomcatUsersXml().normalize());

      ReadOnlyConfigDomains.SystemConfigRoutingFiles resolvedRouting =
          ReadOnlyConfigDomains.systemConfigRoutingFiles();
      assertEquals(thumbnail.normalize(), resolvedRouting.addThumbnailUrlProperties().normalize());
      assertEquals(requestHandlers.normalize(), resolvedRouting.requestHandlersXml().normalize());
      assertEquals(1, resolvedRouting.requestHandlerConfigs().size());
      assertEquals(
          compare.normalize(), resolvedRouting.requestHandlerConfigs().get(0).normalize());
      assertEquals(mimeMap.normalize(), resolvedRouting.mimemapProperties().normalize());
      assertEquals(
          packageConfig.normalize(), resolvedRouting.sysPackageConfigurationXml().normalize());
      assertEquals(
          dependencyMap.normalize(), resolvedRouting.sysDependencyMapXml().normalize());
      assertEquals(
          libraryLoader.normalize(), resolvedRouting.sysLibraryLoaderXml().normalize());
      assertEquals(csmaps.normalize(), resolvedRouting.csmapsXml().normalize());
      assertEquals(rwProcesses.normalize(), resolvedRouting.rwProcessesXml().normalize());
      assertEquals(sysProcesses.normalize(), resolvedRouting.sysProcessesXml().normalize());
    } finally {
      PathUtils.unsetThreadOnlyRxDir(rxRoot.toFile());
      if (previousRxDeployDir != null) {
        System.setProperty("rxdeploydir", previousRxDeployDir);
      }
    }
  }
}
