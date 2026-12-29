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
import jakarta.ws.rs.WebApplicationException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Read-only discovery of the DTS realm/Tomcat-users files and the remaining {@code system/config}
 * routing/operational files (#9399): {@code dts-realm.properties} (Jetty {@code username:
 * password[,roles]} lines), {@code dts-realm.xml} ({@code HashLoginService} beans), {@code
 * tomcat-users.xml}, {@code addThumbnailURL.properties}, {@code RequestHandlers.xml} plus the
 * seven {@code requestHandlers/*.xml} files, {@code mimemap.properties}, the Deployer/Deployment
 * dependency maps, {@code sys_library_loader.xml}, {@code csmaps.xml}, and {@code rw_processes.xml}
 * / {@code sys_processes.xml} surface as {@code readOnly=true}, Admin-only catalog entries.
 * Realm/user passwords and every other credential-named value are strictly masked (never returned
 * raw in list/detail/export output); XML with an external DTD declaration still parses (the DTD is
 * never fetched), while entity-bearing XXE and malformed files contribute no entries, and missing
 * files degrade gracefully.
 */
@Tag("UnitTest")
class ConfigurationCatalogDtsSystemRouting9399Test {

  private static final String RAW_REALM_PWD = "realm-line-secret";
  private static final String RAW_REALM_PWD2 = "auditor-line-secret";
  private static final String RAW_REALM_PWD3 = "dotted-user-secret";
  private static final String RAW_REALM_PWD4 = "dashed-user-secret";
  private static final String RAW_PROP_PWD = "property-default-secret";
  private static final String RAW_XML_PWD = "realm-set-secret";
  private static final String RAW_XML_APIKEY = "realm-apikey-secret";
  private static final String RAW_TOMCAT_PWD = "tomcat-user-secret";
  private static final String RAW_TOMCAT_STD_PWD = "tomcat-standard-secret";
  private static final String RAW_NESTED_POOL_PWD = "nested-pool-secret";
  private static final String RAW_NESTED_PROP_PWD = "nested-prop-secret";
  private static final String RAW_TOMCAT_DIGEST = "0123456789abcdef0123456789abcdef01234567";
  private static final String RAW_COMPARE_SECRET = "compare-token-secret";
  private static final String RAW_JOB_PWD = "job-param-secret";
  private static final String RAW_ROOT_JOB_PWD = "root-job-param-secret";
  private static final String RAW_PROC_PWD = "process-param-secret";

  private static final String DTS_REALM_PROPERTIES =
      """
      # Locked shipped realm (#8220): no active user lines in production.
      # Example shape (comment only, never parsed): ps_manager: <your-secret>,deliverymanager
      ps_manager: """
          + RAW_REALM_PWD
          + """
      ,deliverymanager
      auditor:"""
          + RAW_REALM_PWD2
          + """
      ,reader
      first.last:"""
          + RAW_REALM_PWD3
          + """
      ,reader
      first-last:"""
          + RAW_REALM_PWD4
          + """
      ,reader
      """;

  private static final String DTS_REALM_XML =
      """
      <?xml version="1.0"?>
      <Configure id="Server" class="org.eclipse.jetty.server.Server">
        <Call name="addBean">
          <Arg>
            <New id="metadataLogin" class="org.eclipse.jetty.security.HashLoginService">
              <Set name="name">metadata</Set>
              <Set name="config"><SystemProperty name="config.home" default="." />dts-realm.properties</Set>
              <Set name="hotReload">true</Set>
            </New>
            <New id="cachingLogin" class="org.eclipse.jetty.security.HashLoginService">
              <Set name="name">caching</Set>
              <Set name="config"><SystemProperty name="config.home" default="." />dts-realm.properties</Set>
              <Set name="hotReload">false</Set>
            </New>
            <New id="pwProbe" class="com.example.PwProbe">
              <Set name="pw"><SystemProperty name="example.login" default=\""""
          + RAW_PROP_PWD
          + """
      " /></Set>
            </New>
            <New id="secretProbe" class="com.example.SecretProbe">
              <Set name="password">"""
          + RAW_XML_PWD
          + """
      </Set>
              <Set name="apiKey">"""
          + RAW_XML_APIKEY
          + """
      </Set>
            </New>
            <New id="svcDb" class="com.example.SvcDb">
              <Set name="dataSource">jdbc:postgresql://db.internal:5432/app<New id="pool" class="com.example.Pool"><Set name="url">jdbc:postgresql://db.internal:5432/app2</Set><Set name="password">"""
          + RAW_NESTED_POOL_PWD
          + """
      </Set><Set name="apiToken"><SystemProperty name="svc.token" default=\""""
          + RAW_NESTED_PROP_PWD
          + """
      " /></Set></New></Set>
            </New>
          </Arg>
        </Call>
      </Configure>
      """;

  private static final String TOMCAT_USERS_XML =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <tomcat-users>
        <role rolename="deliverymanager"/>
        <role rolename="manager-script"/>
        <user name="ps_manager" password=\""""
          + RAW_TOMCAT_PWD
          + """
      " roles="deliverymanager"/>
        <user name="admin" password="" roles="manager-script"/>
        <user name="svc" digest=\""""
          + RAW_TOMCAT_DIGEST
          + """
      " roles="reader"/>
        <user username="standardSvc" password=\""""
          + RAW_TOMCAT_STD_PWD
          + """
      " roles="reader"/>
      </tomcat-users>
      """;

  private static final String ADD_THUMBNAIL_URL_PROPERTIES =
      """
      # sys_AddThumbnailURL.properties: contenttypeid=variantid mappings.
      MyContentType=thumb-variant
      12345=small-thumb
      """;

  private static final String REQUEST_HANDLERS_XML =
      """
      <?xml version='1.0' encoding='UTF-8' standalone='no'?>
      <RequestHandlerDefs>
        <RequestHandlerDef handlerName="agenthandler"
          className="com.percussion.server.agent.PSAgentRequestHandler"
          configFile="agentmanager.xml">
          <RequestRoots>
            <RequestRoot baseName="sys_agentManager">
              <RequestType>POST</RequestType>
              <RequestType>GET</RequestType>
            </RequestRoot>
            <RequestRoot baseName="sys_agentAlt">
              <RequestType>GET</RequestType>
            </RequestRoot>
          </RequestRoots>
        </RequestHandlerDef>
        <RequestHandlerDef handlerName="compareHandler"
          className="com.percussion.server.compare.PSCompareRequestHandler"
          configFile="compare.xml" />
      </RequestHandlerDefs>
      """;

  private static final String AGENTMANAGER_XML =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <agentlist>
        <agent name="aging" servicetype="scheduled">
          <class>com.percussion.server.agent.PSAging</class>
          <schedule delay="600" interval="600" />
        </agent>
        <agent name="servertime">
          <class>com.percussion.server.agent.PSServerTime</class>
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
          <option name="apiToken">"""
          + RAW_COMPARE_SECRET
          + """
      </option>
        </options>
      </Compare>
      """;

  private static final String GLOBALTEMPLATES_XML =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <GlobalTemplateHandlerConfig>
        <Option name="GlobalTemplateApp">rxs_GlobalTemplates</Option>
        <Option name="TouchVariants">yes</Option>
      </GlobalTemplateHandlerConfig>
      """;

  private static final String JOBHANDLER_XML =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <PSXJobHandlerConfiguration>
        <InitParams>
          <InitParam name="handlerRole" value="handler-admin" />
          <InitParam name="password" value=\""""
          + RAW_ROOT_JOB_PWD
          + """
      " />
        </InitParams>
        <Categories>
          <Category name="deploy">
            <InitParams>
              <InitParam name="role" value="admin" />
              <InitParam name="password" value=\""""
          + RAW_JOB_PWD
          + """
      " />
            </InitParams>
            <Jobs>
              <Job jobType="export" className="com.percussion.deployer.server.PSExportJob">
                <InitParams />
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
          <Action name="checkout" ignoreError="yes">
            <PSXParam name="sys_command" />
            <PSXParam name="WFAction" />
          </Action>
        </ActionSet>
        <ActionSet name="checkin">
          <Action name="checkin" />
        </ActionSet>
      </StoredActions>
      """;

  private static final String EMPTY_HANDLER_XML =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <!-- not being used now and meant for future use -->
      <root />
      """;

  private static final String MIMEMAP_PROPERTIES =
      """
      # mime types to be used with the server
      123=application/vnd.lotus-1-2-3
      aif=audio/aiff
      html=text/html
      """;

  private static final String PACKAGE_CONFIGURATION_XML =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <PSXPackageConfiguration>
        <PSXDependencyMap>
          <PSXDependencyDef objectType="AclDef" objectTypeName="Acl Definition"
            handlerClass="com.percussion.deployer.server.dependencies.PSAclDefDependencyHandler"
            isDeployableElement="no" guidType="ACL" />
          <PSXDependencyDef objectType="Workflow" objectTypeName="Workflow"
            handlerClass="com.percussion.deployer.server.dependencies.PSWorkflowDependencyHandler"
            isDeployableElement="yes" guidType="WORKFLOW" />
        </PSXDependencyMap>
        <PkgDeployOrder>
          <PkgElement objectType="Schema" parentType="Custom" />
          <PkgElement objectType="Workflow" />
        </PkgDeployOrder>
        <UninstallIgnoreTypes>
          <Object type="WORKFLOW_STATE" />
        </UninstallIgnoreTypes>
      </PSXPackageConfiguration>
      """;

  private static final String DEPENDENCY_MAP_XML =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <PSXDependencyMap>
        <PSXDependencyDef objectType="Community" objectTypeName="Community"
          handlerClass="com.percussion.deployer.server.dependencies.PSCommunityDependencyHandler"
          isDeployableElement="yes" guidType="COMMUNITY_DEF" />
      </PSXDependencyMap>
      """;

  private static final String LIBRARY_LOADER_XML =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <LibraryLoader traceEnabled="no">
        <NativeLibs os="win">
          <NativeLib name="msvcrt.dll" location="bin" />
          <NativeLib name="PSJS.dll" location="bin" />
        </NativeLibs>
        <NativeLibs os="linux">
        </NativeLibs>
      </LibraryLoader>
      """;

  private static final String CSMAPS_XML =
      """
      <?xml version='1.0' encoding='ISO-8859-1'?>
      <PSCharacterEncodings>
        <PSEncoding stdName="UTF-8" javaName="UTF8" desc="">
          <Alias name="UNICODE-1-1-UTF-8" />
        </PSEncoding>
        <PSEncoding stdName="" javaName="" ref="">
          <Alias name="" />
        </PSEncoding>
        <PSEncoding stdName="ISO-8859-1" javaName="ISO8859_1" desc="">
          <Alias name="8859_1" />
          <Alias name="CP819" />
        </PSEncoding>
      </PSCharacterEncodings>
      """;

  private static final String RW_PROCESSES_XML =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <Processes>
        <PSXProcess name="sindex_compress" type="com.percussion.process.PSSimpleProcess">
          <PSXProcessDef os="win">
            <executable resolver="com.percussion.process.PSPathResolver" value="{INSTALL_DIR}/bin/indexdmp" />
            <params>
              <PSXParam resolver="com.percussion.process.PSPathResolver" value="{CONFIG_DIR}/rware.cfg" />
              <PSXParam name="temp" />
              <PSXParam name="password" value=\""""
          + RAW_PROC_PWD
          + """
      " />
              <group>
                <PSXParam value="{TEMP_DIR}" />
              </group>
            </params>
          </PSXProcessDef>
        </PSXProcess>
      </Processes>
      """;

  private static final String SYS_PROCESSES_XML =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <Processes>
        <PSXProcess name="config_system" type="com.percussion.process.PSSimpleProcess">
          <PSXProcessDef os="solaris, linux">
            <dir resolver="com.percussion.process.PSEnvironmentResolver" value="$USER_INSTALL_DIR$/bin" />
            <executable value="config_system.bin" />
            <params>
              <PSXParam value="-quiet" />
            </params>
          </PSXProcessDef>
        </PSXProcess>
      </Processes>
      """;

  @TempDir Path tempDir;

  private Path write(String fileName, String content) throws Exception {
    Path path = tempDir.resolve(fileName);
    if (path.getParent() != null) {
      Files.createDirectories(path.getParent());
    }
    Files.writeString(path, content);
    return path;
  }

  private ReadOnlyConfigDomains.DtsConfigFiles dtsRealmFiles() throws Exception {
    return ReadOnlyConfigDomains.DtsConfigFiles.of(
        null,
        null,
        List.of(),
        null,
        null,
        null,
        null,
        write(ReadOnlyConfigDomains.SOURCE_DTS_REALM_PROPERTIES, DTS_REALM_PROPERTIES),
        write(ReadOnlyConfigDomains.SOURCE_DTS_REALM_XML, DTS_REALM_XML),
        write(ReadOnlyConfigDomains.SOURCE_TOMCAT_USERS_XML, TOMCAT_USERS_XML));
  }

  private ReadOnlyConfigDomains.SystemRoutingConfigFiles systemRoutingFiles() throws Exception {
    List<Path> handlerFiles = new ArrayList<>();
    handlerFiles.add(
        write("requestHandlers/activeassembly.xml", EMPTY_HANDLER_XML));
    handlerFiles.add(write("requestHandlers/agentmanager.xml", AGENTMANAGER_XML));
    handlerFiles.add(write("requestHandlers/compare.xml", COMPARE_XML));
    handlerFiles.add(write("requestHandlers/globaltemplates.xml", GLOBALTEMPLATES_XML));
    handlerFiles.add(write("requestHandlers/jobhandler.xml", JOBHANDLER_XML));
    handlerFiles.add(write("requestHandlers/storedActions.xml", STORED_ACTIONS_XML));
    handlerFiles.add(write("requestHandlers/webservices.xml", EMPTY_HANDLER_XML));
    return ReadOnlyConfigDomains.SystemRoutingConfigFiles.of(
        write(
            ReadOnlyConfigDomains.SOURCE_ADD_THUMBNAIL_URL_PROPERTIES,
            ADD_THUMBNAIL_URL_PROPERTIES),
        write(ReadOnlyConfigDomains.SOURCE_REQUEST_HANDLERS_XML, REQUEST_HANDLERS_XML),
        handlerFiles,
        write(ReadOnlyConfigDomains.SOURCE_MIMEMAP_PROPERTIES, MIMEMAP_PROPERTIES),
        write(
            ReadOnlyConfigDomains.SOURCE_SYS_PACKAGE_CONFIGURATION_XML,
            PACKAGE_CONFIGURATION_XML),
        write(ReadOnlyConfigDomains.SOURCE_SYS_DEPENDENCY_MAP_XML, DEPENDENCY_MAP_XML),
        write(ReadOnlyConfigDomains.SOURCE_SYS_LIBRARY_LOADER_XML, LIBRARY_LOADER_XML),
        write(ReadOnlyConfigDomains.SOURCE_CSMAPS_XML, CSMAPS_XML),
        write(ReadOnlyConfigDomains.SOURCE_RW_PROCESSES_XML, RW_PROCESSES_XML),
        write(ReadOnlyConfigDomains.SOURCE_SYS_PROCESSES_XML, SYS_PROCESSES_XML));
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

  private static void assertAllReadOnlyAdminMasked(
      ConfigurationCatalogAdaptor adaptor, List<String> sources, List<String> secrets) {
    for (ConfigurationCatalogEntry e : adaptor.listEntries(null, null, null)) {
      if (sources.contains(e.getSourceFile())) {
        assertTrue(e.getReadOnly(), e.getKey());
        assertEquals("ADMIN", e.getVisibility(), e.getKey());
        for (String secret : secrets) {
          assertNoFieldContains(e, secret);
        }
      }
    }
    for (ConfigurationCatalogEntry e : adaptor.exportEntries(null, null, null).getEntries()) {
      for (String secret : secrets) {
        assertNoFieldContains(e, secret);
      }
    }
    for (String source : sources) {
      List<ConfigurationCatalogEntry> filtered = adaptor.listEntries(null, null, source);
      assertFalse(filtered.isEmpty(), source);
      assertTrue(
          filtered.stream().allMatch(e -> source.equals(e.getSourceFile())), source);
    }
  }

  private static void assertDesignerAndWritesBlocked(
      ConfigurationCatalogAdaptor adaptor,
      ConfigurationCatalogAdaptor designer,
      List<String> sampleKeys) {
    for (String key : sampleKeys) {
      assertNull(designer.findEntryByKey(key), key);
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

  @Test
  void dtsRealmAndTomcatUsersAreDiscoveredReadOnlyAdminAndMasked() throws Exception {
    ReadOnlyConfigDomains.Discovery discovery =
        ReadOnlyConfigDomains.discoverDts(dtsRealmFiles());
    ConfigurationCatalogAdaptor adaptor = adaptor(true, discovery);
    ConfigurationCatalogAdaptor designer = adaptor(false, discovery);

    // --- dts-realm.properties: every user line is force-secret (password + roles value) ---
    ConfigurationCatalogEntry realmUser =
        entry(adaptor, "dts.realm.properties.ps_manager");
    assertTrue(realmUser.getSecret());
    assertTrue(realmUser.getSecretConfigured());
    assertEquals("********", realmUser.getCurrentValue());
    assertEquals("Security", realmUser.getCategory());
    assertEquals("dts-realm.properties", realmUser.getSourceFile());
    ConfigurationCatalogEntry auditor = entry(adaptor, "dts.realm.properties.auditor");
    assertTrue(auditor.getSecret());
    assertEquals("********", auditor.getCurrentValue());
    // The commented example line never becomes an entry.
    assertNull(
        adaptor.findEntryByKey("dts.realm.properties.-Locked-shipped-realm--8220--no-active-user"));
    assertEquals(
        4,
        adaptor.listEntries(null, null, "dts-realm.properties").size(),
        "only the four active operator user lines are discovered");
    // Codex P2 (#9399): first.last and first-last normalize to the same token — both accounts
    // must survive discovery (second is disambiguated) instead of silently colliding.
    ConfigurationCatalogEntry dashed = entry(adaptor, "dts.realm.properties.first-last");
    ConfigurationCatalogEntry dottedCollided =
        entry(adaptor, "dts.realm.properties.first-last-2");
    assertTrue(dashed.getSecret());
    assertTrue(dottedCollided.getSecret());
    assertEquals("********", dashed.getCurrentValue());
    assertEquals("********", dottedCollided.getCurrentValue());

    // --- dts-realm.xml: HashLoginService beans ---
    assertEquals(
        "org.eclipse.jetty.security.HashLoginService",
        entry(adaptor, "dts.realm.metadataLogin.class").getCurrentValue());
    ConfigurationCatalogEntry realmConfig =
        entry(adaptor, "dts.realm.metadataLogin.set.config");
    assertEquals("dts-realm.properties", realmConfig.getCurrentValue());
    assertFalse(realmConfig.getSecret());
    assertEquals("Security", realmConfig.getCategory());
    assertEquals("dts-realm.xml", realmConfig.getSourceFile());
    assertEquals(
        "config.home",
        entry(adaptor, "dts.realm.metadataLogin.set.config.systemProperty.name")
            .getCurrentValue());
    assertEquals(
        ".",
        entry(adaptor, "dts.realm.metadataLogin.set.config.systemProperty.default")
            .getCurrentValue());
    assertEquals(
        "true", entry(adaptor, "dts.realm.metadataLogin.set.hotReload").getCurrentValue());
    assertEquals(
        "false", entry(adaptor, "dts.realm.cachingLogin.set.hotReload").getCurrentValue());
    ConfigurationCatalogEntry xmlPwd = entry(adaptor, "dts.realm.secretProbe.set.password");
    assertTrue(xmlPwd.getSecret());
    assertEquals("********", xmlPwd.getCurrentValue());
    assertTrue(xmlPwd.getSecretConfigured());
    ConfigurationCatalogEntry xmlKey = entry(adaptor, "dts.realm.secretProbe.set.apiKey");
    assertTrue(xmlKey.getSecret());
    assertEquals("********", xmlKey.getCurrentValue());
    // Codex P1 (#9399): a credential-named set carries secret context to its nested
    // <SystemProperty> default (key ends .default, so leaf classification alone would leak it).
    ConfigurationCatalogEntry propDefault =
        entry(adaptor, "dts.realm.pwProbe.set.pw.systemProperty.default");
    assertTrue(propDefault.getSecret());
    assertEquals("********", propDefault.getCurrentValue());
    assertTrue(propDefault.getSecretConfigured());
    // Erlang P1 (#9442): a credential nested under a Set bean (dataSource > New pool >
    // password/apiToken) must not flatten into the non-secret parent set entry; the
    // parent direct text is masked too and every nested credential entry is masked.
    ConfigurationCatalogEntry dataSourceParent =
        entry(adaptor, "dts.realm.svcDb.set.dataSource");
    assertTrue(dataSourceParent.getSecret());
    assertTrue(dataSourceParent.getSecretConfigured());
    assertEquals("********", dataSourceParent.getCurrentValue());
    assertNoFieldContains(dataSourceParent, RAW_NESTED_POOL_PWD);
    assertNoFieldContains(dataSourceParent, RAW_NESTED_PROP_PWD);
    ConfigurationCatalogEntry nestedPwd =
        entry(adaptor, "dts.realm.svcDb.set.dataSource.new.pool.set.password");
    assertTrue(nestedPwd.getSecret());
    assertEquals("********", nestedPwd.getCurrentValue());
    assertTrue(nestedPwd.getSecretConfigured());
    ConfigurationCatalogEntry nestedProp =
        entry(
            adaptor,
            "dts.realm.svcDb.set.dataSource.new.pool.set.apiToken.systemProperty.default");
    assertTrue(nestedProp.getSecret());
    assertEquals("********", nestedProp.getCurrentValue());
    assertNoFieldContains(nestedPwd, RAW_NESTED_POOL_PWD);
    assertNoFieldContains(nestedProp, RAW_NESTED_PROP_PWD);
    // The nested bean is also discovered as its own realm bean (global New walk); that
    // emitted key must be masked as well.
    ConfigurationCatalogEntry poolPwd = entry(adaptor, "dts.realm.pool.set.password");
    assertTrue(poolPwd.getSecret());
    assertEquals("********", poolPwd.getCurrentValue());

    // --- tomcat-users.xml: roles/names visible, passwords/digests always masked ---
    assertEquals(
        "deliverymanager",
        entry(adaptor, "dts.tomcatUsers.role.0.rolename").getCurrentValue());
    assertEquals(
        "manager-script",
        entry(adaptor, "dts.tomcatUsers.role.1.rolename").getCurrentValue());
    assertEquals(
        "ps_manager", entry(adaptor, "dts.tomcatUsers.user.0.name").getCurrentValue());
    assertEquals(
        "deliverymanager", entry(adaptor, "dts.tomcatUsers.user.0.roles").getCurrentValue());
    ConfigurationCatalogEntry tomcatPwd = entry(adaptor, "dts.tomcatUsers.user.0.password");
    assertTrue(tomcatPwd.getSecret());
    assertTrue(tomcatPwd.getSecretConfigured());
    assertEquals("********", tomcatPwd.getCurrentValue());
    assertEquals("Security", tomcatPwd.getCategory());
    assertEquals("tomcat-users.xml", tomcatPwd.getSourceFile());
    // Shipped empty password: still discovered as an (unconfigured) secret entry.
    ConfigurationCatalogEntry emptyPwd = entry(adaptor, "dts.tomcatUsers.user.1.password");
    assertTrue(emptyPwd.getSecret());
    assertEquals(Boolean.FALSE, emptyPwd.getSecretConfigured());
    assertNull(emptyPwd.getCurrentValue());
    ConfigurationCatalogEntry digest = entry(adaptor, "dts.tomcatUsers.user.2.digest");
    assertTrue(digest.getSecret());
    assertEquals("********", digest.getCurrentValue());
    // Erlang P2 (#9442): the standard Tomcat username= identity stays visible (not the
    // generic exact-token classifier) and names the entry; its password stays masked.
    ConfigurationCatalogEntry standardUser =
        entry(adaptor, "dts.tomcatUsers.user.3.username");
    assertFalse(standardUser.getSecret());
    assertEquals("standardSvc", standardUser.getCurrentValue());
    assertTrue(
        standardUser.getDisplayName().contains("standardSvc"), standardUser.getDisplayName());
    assertEquals(
        "reader", entry(adaptor, "dts.tomcatUsers.user.3.roles").getCurrentValue());
    ConfigurationCatalogEntry standardPwd =
        entry(adaptor, "dts.tomcatUsers.user.3.password");
    assertTrue(standardPwd.getSecret());
    assertTrue(standardPwd.getSecretConfigured());
    assertEquals("********", standardPwd.getCurrentValue());
    assertTrue(
        standardPwd.getDisplayName().contains("standardSvc"), standardPwd.getDisplayName());
    assertNoFieldContains(standardPwd, RAW_TOMCAT_STD_PWD);

    assertAllReadOnlyAdminMasked(
        adaptor,
        List.of("dts-realm.properties", "dts-realm.xml", "tomcat-users.xml"),
        List.of(
            RAW_REALM_PWD, RAW_REALM_PWD2, RAW_REALM_PWD3, RAW_REALM_PWD4, RAW_PROP_PWD,
            RAW_XML_PWD, RAW_XML_APIKEY, RAW_TOMCAT_PWD, RAW_TOMCAT_DIGEST, RAW_TOMCAT_STD_PWD,
            RAW_NESTED_POOL_PWD, RAW_NESTED_PROP_PWD));
    assertDesignerAndWritesBlocked(
        adaptor,
        designer,
        List.of(
            "dts.realm.properties.ps_manager",
            "dts.realm.metadataLogin.set.config",
            "dts.tomcatUsers.user.0.password"));
  }

  @Test
  void systemRoutingFilesAreDiscoveredReadOnlyAdminAndMasked() throws Exception {
    ReadOnlyConfigDomains.Discovery discovery =
        ReadOnlyConfigDomains.discoverSystemRouting(systemRoutingFiles());
    ConfigurationCatalogAdaptor adaptor = adaptor(true, discovery);
    ConfigurationCatalogAdaptor designer = adaptor(false, discovery);

    // --- addThumbnailURL.properties + mimemap.properties (flat mappings) ---
    assertEquals(
        "thumb-variant",
        entry(adaptor, "thumbnailUrl.MyContentType").getCurrentValue());
    assertEquals(
        "addThumbnailURL.properties",
        entry(adaptor, "thumbnailUrl.MyContentType").getSourceFile());
    assertEquals(
        "audio/aiff", entry(adaptor, "mimemap.aif").getCurrentValue());
    assertEquals("text/html", entry(adaptor, "mimemap.html").getCurrentValue());
    assertEquals(
        "application/vnd.lotus-1-2-3", entry(adaptor, "mimemap.123").getCurrentValue());

    // --- RequestHandlers.xml routing definitions ---
    ConfigurationCatalogEntry handlerName =
        entry(adaptor, "requestHandlers.handler.0.handlerName");
    assertEquals("agenthandler", handlerName.getCurrentValue());
    assertEquals("Server", handlerName.getCategory());
    assertEquals("RequestHandlers.xml", handlerName.getSourceFile());
    assertEquals(
        "agentmanager.xml",
        entry(adaptor, "requestHandlers.handler.0.configFile").getCurrentValue());
    assertEquals(
        "sys_agentManager",
        entry(adaptor, "requestHandlers.handler.0.requestRoot.0.baseName").getCurrentValue());
    assertEquals(
        "POST",
        entry(adaptor, "requestHandlers.handler.0.requestRoot.0.requestType.0")
            .getCurrentValue());
    assertEquals(
        "sys_agentAlt",
        entry(adaptor, "requestHandlers.handler.0.requestRoot.1.baseName").getCurrentValue());
    assertEquals(
        "compare.xml",
        entry(adaptor, "requestHandlers.handler.1.configFile").getCurrentValue());

    // --- requestHandlers/agentmanager.xml ---
    assertEquals(
        "aging", entry(adaptor, "requestHandler.agentmanager.agent.0.name").getCurrentValue());
    assertEquals(
        "600",
        entry(adaptor, "requestHandler.agentmanager.agent.0.schedule.delay").getCurrentValue());
    assertEquals(
        "com.percussion.server.agent.PSAging",
        entry(adaptor, "requestHandler.agentmanager.agent.0.class").getCurrentValue());
    assertEquals(
        "Diagnostics",
        entry(adaptor, "requestHandler.agentmanager.agent.0.name").getCategory());

    // --- requestHandlers/compare.xml (external DTD tolerated, never fetched) ---
    assertEquals(
        "20", entry(adaptor, "requestHandler.compare.option.dcGranularity").getCurrentValue());
    ConfigurationCatalogEntry compareSecret =
        entry(adaptor, "requestHandler.compare.option.apiToken");
    assertTrue(compareSecret.getSecret());
    assertEquals("********", compareSecret.getCurrentValue());

    // --- requestHandlers/globaltemplates.xml ---
    assertEquals(
        "rxs_GlobalTemplates",
        entry(adaptor, "requestHandler.globaltemplates.option.GlobalTemplateApp")
            .getCurrentValue());

    // --- requestHandlers/jobhandler.xml ---
    // Erlang P2 (#9442): root-level InitParams are handler params merged into every
    // category/job context by PSJobHandlerConfiguration; they must be catalogued (masked).
    assertEquals(
        "handlerRole",
        entry(adaptor, "requestHandler.jobhandler.handler.initParam.0.name").getCurrentValue());
    assertEquals(
        "handler-admin",
        entry(adaptor, "requestHandler.jobhandler.handler.initParam.0.value").getCurrentValue());
    ConfigurationCatalogEntry rootJobPwd =
        entry(adaptor, "requestHandler.jobhandler.handler.initParam.1.value");
    assertTrue(rootJobPwd.getSecret());
    assertTrue(rootJobPwd.getSecretConfigured());
    assertEquals("********", rootJobPwd.getCurrentValue());
    assertEquals("Diagnostics", rootJobPwd.getCategory());
    assertEquals("jobhandler.xml", rootJobPwd.getSourceFile());
    assertEquals(
        "deploy",
        entry(adaptor, "requestHandler.jobhandler.category.0.name").getCurrentValue());
    assertEquals(
        "admin",
        entry(adaptor, "requestHandler.jobhandler.category.0.initParam.0.value")
            .getCurrentValue());
    ConfigurationCatalogEntry jobPwd =
        entry(adaptor, "requestHandler.jobhandler.category.0.initParam.1.value");
    assertTrue(jobPwd.getSecret());
    assertEquals("********", jobPwd.getCurrentValue());
    assertEquals(
        "export",
        entry(adaptor, "requestHandler.jobhandler.category.0.job.0.jobType").getCurrentValue());

    // --- requestHandlers/storedActions.xml (bounded: count + set/action/param names) ---
    assertEquals(
        "2",
        entry(adaptor, "requestHandler.storedActions.actionSetCount").getCurrentValue());
    assertEquals(
        "checkoutedit",
        entry(adaptor, "requestHandler.storedActions.actionSet.0.name").getCurrentValue());
    assertEquals(
        "checkout",
        entry(adaptor, "requestHandler.storedActions.actionSet.0.action.0.name")
            .getCurrentValue());
    assertEquals(
        "sys_command",
        entry(adaptor, "requestHandler.storedActions.actionSet.0.action.0.param.0.name")
            .getCurrentValue());
    // The empty future-use handler files contribute no entries.
    assertTrue(adaptor.listEntries(null, null, "activeassembly.xml").isEmpty());
    assertTrue(adaptor.listEntries(null, null, "webservices.xml").isEmpty());

    // --- Deployer / Deployment dependency maps ---
    ConfigurationCatalogEntry aclDef =
        entry(adaptor, "deployer.packageConfiguration.dependencyDef.0.objectType");
    assertEquals("AclDef", aclDef.getCurrentValue());
    assertEquals("Publishing", aclDef.getCategory());
    assertEquals("sys_PackageConfiguration.xml", aclDef.getSourceFile());
    assertEquals(
        "ACL",
        entry(adaptor, "deployer.packageConfiguration.dependencyDef.0.guidType")
            .getCurrentValue());
    assertEquals(
        "Workflow",
        entry(adaptor, "deployer.packageConfiguration.deployOrder.1.objectType")
            .getCurrentValue());
    assertEquals(
        "WORKFLOW_STATE",
        entry(adaptor, "deployer.packageConfiguration.uninstallIgnoreType.0.type")
            .getCurrentValue());
    assertEquals(
        "Community",
        entry(adaptor, "deployment.dependencyMap.dependencyDef.0.objectType").getCurrentValue());

    // --- sys_library_loader.xml ---
    assertEquals(
        "no", entry(adaptor, "libraryLoader.traceEnabled").getCurrentValue());
    assertEquals(
        "win", entry(adaptor, "libraryLoader.nativeLibs.0.os").getCurrentValue());
    assertEquals(
        "msvcrt.dll",
        entry(adaptor, "libraryLoader.nativeLibs.0.nativeLib.0.name").getCurrentValue());
    assertEquals(
        "bin",
        entry(adaptor, "libraryLoader.nativeLibs.0.nativeLib.0.location").getCurrentValue());

    // --- csmaps.xml (blank encoding emits nothing; indices stay positional) ---
    assertEquals(
        "UTF-8", entry(adaptor, "csmaps.encoding.0.stdName").getCurrentValue());
    assertEquals(
        "UNICODE-1-1-UTF-8", entry(adaptor, "csmaps.encoding.0.alias.0.name").getCurrentValue());
    assertNull(adaptor.findEntryByKey("csmaps.encoding.1.stdName"));
    assertEquals(
        "ISO-8859-1", entry(adaptor, "csmaps.encoding.2.stdName").getCurrentValue());
    assertEquals(
        "CP819", entry(adaptor, "csmaps.encoding.2.alias.1.name").getCurrentValue());

    // --- rw_processes.xml / sys_processes.xml ---
    assertEquals(
        "sindex_compress", entry(adaptor, "rwProcesses.process.0.name").getCurrentValue());
    assertEquals(
        "{INSTALL_DIR}/bin/indexdmp",
        entry(adaptor, "rwProcesses.process.0.processDef.0.executable.value").getCurrentValue());
    assertEquals(
        "temp",
        entry(adaptor, "rwProcesses.process.0.processDef.0.param.1.name").getCurrentValue());
    assertEquals(
        "{TEMP_DIR}",
        entry(adaptor, "rwProcesses.process.0.processDef.0.param.3.value").getCurrentValue());
    ConfigurationCatalogEntry procPwd =
        entry(adaptor, "rwProcesses.process.0.processDef.0.param.2.value");
    assertTrue(procPwd.getSecret());
    assertEquals("********", procPwd.getCurrentValue());
    assertEquals(
        "config_system.bin",
        entry(adaptor, "sysProcesses.process.0.processDef.0.executable.value").getCurrentValue());
    assertEquals(
        "$USER_INSTALL_DIR$/bin",
        entry(adaptor, "sysProcesses.process.0.processDef.0.dir.value").getCurrentValue());

    assertAllReadOnlyAdminMasked(
        adaptor,
        List.of(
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
            "sys_processes.xml"),
        List.of(RAW_COMPARE_SECRET, RAW_JOB_PWD, RAW_ROOT_JOB_PWD, RAW_PROC_PWD));
    assertDesignerAndWritesBlocked(
        adaptor,
        designer,
        List.of(
            "thumbnailUrl.MyContentType",
            "requestHandlers.handler.0.handlerName",
            "requestHandler.compare.option.dcGranularity",
            "mimemap.aif",
            "csmaps.encoding.0.stdName"));
  }

  @Test
  void xxeAndMalformedFilesContributeNoEntriesAndMissingFilesDegrade() throws Exception {
    String xxeTomcatUsers =
        """
        <?xml version="1.0"?>
        <!DOCTYPE tomcat-users [ <!ENTITY xxe SYSTEM "file:///etc/passwd"> ]>
        <tomcat-users><user name="&xxe;" password="&xxe;" roles="reader"/></tomcat-users>
        """;
    String xxeStoredActions =
        """
        <?xml version="1.0"?>
        <!DOCTYPE StoredActions [ <!ENTITY xxe SYSTEM "file:///etc/passwd"> ]>
        <StoredActions><ActionSet name="&xxe;"><Action name="a" /></ActionSet></StoredActions>
        """;
    ReadOnlyConfigDomains.Discovery xxeDiscovery =
        ReadOnlyConfigDomains.discoverDts(
            ReadOnlyConfigDomains.DtsConfigFiles.of(
                null,
                null,
                List.of(),
                null,
                write(ReadOnlyConfigDomains.SOURCE_TOMCAT_CONTEXT_XML, "<Context><Valve"),
                null,
                null,
                write(
                    ReadOnlyConfigDomains.SOURCE_DTS_REALM_PROPERTIES,
                    "onlyuser:realm-secret-value,reader\n"),
                write(ReadOnlyConfigDomains.SOURCE_DTS_REALM_XML, "<Configure><New"),
                write(ReadOnlyConfigDomains.SOURCE_TOMCAT_USERS_XML, xxeTomcatUsers)));
    // Malformed realm XML contributes nothing; the XXE users file leaks no file content;
    // the valid sibling realm-properties file is still discovered (and masked).
    assertTrue(
        xxeDiscovery.definitions().stream()
            .noneMatch(d -> ReadOnlyConfigDomains.SOURCE_DTS_REALM_XML.equals(d.sourceFile())));
    assertTrue(
        xxeDiscovery.rawValues().values().stream()
            .filter(java.util.Objects::nonNull)
            .noneMatch(v -> v.contains("root:")),
        "XXE payload must never resolve into a catalog value");
    ConfigurationCatalogAdaptor xxeAdaptor = adaptor(true, xxeDiscovery);
    ConfigurationCatalogEntry onlyUser =
        entry(xxeAdaptor, "dts.realm.properties.onlyuser");
    assertTrue(onlyUser.getSecret());
    assertEquals("********", onlyUser.getCurrentValue());
    assertNoFieldContains(onlyUser, "realm-secret-value");
    for (ConfigurationCatalogEntry e : xxeAdaptor.listEntries(null, null, null)) {
      assertNoFieldContains(e, "root:");
    }

    // XXE storedActions + malformed compare contribute nothing; valid mimemap sibling survives.
    ReadOnlyConfigDomains.Discovery mixed =
        ReadOnlyConfigDomains.discoverSystemRouting(
            ReadOnlyConfigDomains.SystemRoutingConfigFiles.of(
                null,
                write(ReadOnlyConfigDomains.SOURCE_REQUEST_HANDLERS_XML, "<RequestHandlerDefs>"),
                List.of(
                    write("requestHandlers/storedActions.xml", xxeStoredActions),
                    write("requestHandlers/compare.xml", "<Compare><options>")),
                write(ReadOnlyConfigDomains.SOURCE_MIMEMAP_PROPERTIES, MIMEMAP_PROPERTIES),
                null,
                null,
                null,
                null,
                null,
                null));
    assertTrue(
        mixed.definitions().stream()
            .noneMatch(d -> "storedActions.xml".equals(d.sourceFile())));
    assertTrue(
        mixed.definitions().stream().noneMatch(d -> "compare.xml".equals(d.sourceFile())));
    assertTrue(
        mixed.definitions().stream().anyMatch(d -> "mimemap.aif".equals(d.key())));
    assertTrue(
        mixed.rawValues().values().stream()
            .filter(java.util.Objects::nonNull)
            .noneMatch(v -> v.contains("root:")));

    // Every new file absent: empty discovery, no exception (both entry points).
    assertTrue(
        ReadOnlyConfigDomains.discoverDts(ReadOnlyConfigDomains.DtsConfigFiles.none())
            .definitions()
            .isEmpty());
    assertTrue(
        ReadOnlyConfigDomains.discoverSystemRouting(
                ReadOnlyConfigDomains.SystemRoutingConfigFiles.none())
            .definitions()
            .isEmpty());
    assertTrue(
        ReadOnlyConfigDomains.discoverDts(ReadOnlyConfigDomains.DtsConfigFiles.none())
            .rawValues()
            .isEmpty());
  }

  @Test
  void dtsRootPrecedenceWinsOverAlternativeLayouts() throws Exception {
    // Codex P2 (#9399): production roots are tried across every supported layout before
    // staging roots, so staging's etc/ file never beats production's resources/etc/ file.
    Path production = tempDir.resolve("prod");
    Path staging = tempDir.resolve("staging");
    Path prodRealm = production.resolve("resources").resolve("etc").resolve("dts-realm.xml");
    Path stagingRealm = staging.resolve("etc").resolve("dts-realm.xml");
    Files.createDirectories(prodRealm.getParent());
    Files.createDirectories(stagingRealm.getParent());
    Files.writeString(prodRealm, "<prod/>");
    Files.writeString(stagingRealm, "<staging/>");

    Path found =
        ReadOnlyConfigDomains.firstExistingUnderAny(
            List.of(production, staging),
            List.of(
                List.of("etc", "dts-realm.xml"),
                List.of("resources", "etc", "dts-realm.xml")));
    assertEquals(prodRealm, found);

    // With no production file at all, the staging layout is still found.
    Files.delete(prodRealm);
    assertEquals(
        stagingRealm,
        ReadOnlyConfigDomains.firstExistingUnderAny(
            List.of(production, staging),
            List.of(
                List.of("etc", "dts-realm.xml"),
                List.of("resources", "etc", "dts-realm.xml"))));
  }

  @Test
  void deployedDependencyMapLocationsAreSearchedBeforeSourceFallbacks() throws Exception {
    // Erlang P2 (#9442): on an installed CMS the installer copies the dependency maps to
    // sys_Packager/server/cfg/ and sys_MultiServerManager/server/cfg/ (installDistributionFiles.xml);
    // production discovery must find them at those deployed locations.
    Path installed = tempDir.resolve("installed");
    Path deployedPackage =
        installed
            .resolve("sys_Packager")
            .resolve("server")
            .resolve("cfg")
            .resolve(ReadOnlyConfigDomains.SOURCE_SYS_PACKAGE_CONFIGURATION_XML);
    Path deployedDependencyMap =
        installed
            .resolve("sys_MultiServerManager")
            .resolve("server")
            .resolve("cfg")
            .resolve(ReadOnlyConfigDomains.SOURCE_SYS_DEPENDENCY_MAP_XML);
    Files.createDirectories(deployedPackage.getParent());
    Files.createDirectories(deployedDependencyMap.getParent());
    Files.writeString(deployedPackage, PACKAGE_CONFIGURATION_XML);
    Files.writeString(deployedDependencyMap, DEPENDENCY_MAP_XML);

    assertEquals(
        deployedPackage,
        ReadOnlyConfigDomains.findDeployedSysPackageConfiguration(List.of(installed)));
    assertEquals(
        deployedDependencyMap,
        ReadOnlyConfigDomains.findDeployedSysDependencyMap(List.of(installed)));
    // Deployed hits short-circuit the source-tree fallbacks.
    assertEquals(
        deployedPackage,
        ReadOnlyConfigDomains.resolveSysPackageConfiguration(List.of(installed)));
    assertEquals(
        deployedDependencyMap,
        ReadOnlyConfigDomains.resolveSysDependencyMap(List.of(installed)));
    // Absent deployed files: the deployed search itself finds nothing (fallback still applies
    // in production resolution, exercised via the short-circuit above when present).
    Path emptyRoot = tempDir.resolve("installed-empty");
    Files.createDirectories(emptyRoot);
    assertNull(ReadOnlyConfigDomains.findDeployedSysPackageConfiguration(List.of(emptyRoot)));
    assertNull(ReadOnlyConfigDomains.findDeployedSysDependencyMap(List.of(emptyRoot)));

    // Behavioral: files discovered from the deployed locations produce Publishing entries.
    ReadOnlyConfigDomains.Discovery discovery =
        ReadOnlyConfigDomains.discoverSystemRouting(
            ReadOnlyConfigDomains.SystemRoutingConfigFiles.of(
                null,
                null,
                List.of(),
                null,
                deployedPackage,
                deployedDependencyMap,
                null,
                null,
                null,
                null));
    ConfigurationCatalogAdaptor deployedAdaptor = adaptor(true, discovery);
    assertEquals(
        "AclDef",
        entry(deployedAdaptor, "deployer.packageConfiguration.dependencyDef.0.objectType")
            .getCurrentValue());
    assertEquals(
        "Community",
        entry(deployedAdaptor, "deployment.dependencyMap.dependencyDef.0.objectType")
            .getCurrentValue());
  }

  @Test
  void jobHandlerRootInitParamsAreDiscoveredAndMasked() throws Exception {
    // Erlang P2 (#9442): PSJobHandlerConfiguration merges root-level InitParams into every
    // category/job context; the read-only catalog must surface them (credentials masked)
    // under a key prefix distinct from the category/job params.
    String jobHandlerXml =
        """
        <?xml version="1.0" encoding="UTF-8"?>
        <PSXJobHandlerConfiguration>
          <InitParams>
            <InitParam name="globalTimeout" value="30" />
            <InitParam name="apiPassword" value=\""""
            + RAW_ROOT_JOB_PWD
            + """
        " />
          </InitParams>
          <Categories>
            <Category name="deploy">
              <InitParams />
              <Jobs>
                <Job jobType="export"
                  className="com.percussion.deployer.server.PSExportJob">
                  <InitParams />
                </Job>
              </Jobs>
            </Category>
          </Categories>
        </PSXJobHandlerConfiguration>
        """;
    ReadOnlyConfigDomains.Discovery discovery =
        ReadOnlyConfigDomains.discoverSystemRouting(
            ReadOnlyConfigDomains.SystemRoutingConfigFiles.of(
                null,
                null,
                List.of(write("requestHandlers/jobhandler.xml", jobHandlerXml)),
                null,
                null,
                null,
                null,
                null,
                null,
                null));
    ConfigurationCatalogAdaptor rootAdaptor = adaptor(true, discovery);
    assertEquals(
        "globalTimeout",
        entry(rootAdaptor, "requestHandler.jobhandler.handler.initParam.0.name")
            .getCurrentValue());
    assertEquals(
        "30",
        entry(rootAdaptor, "requestHandler.jobhandler.handler.initParam.0.value")
            .getCurrentValue());
    assertFalse(
        entry(rootAdaptor, "requestHandler.jobhandler.handler.initParam.0.value").getSecret());
    ConfigurationCatalogEntry rootSecret =
        entry(rootAdaptor, "requestHandler.jobhandler.handler.initParam.1.value");
    assertTrue(rootSecret.getSecret());
    assertTrue(rootSecret.getSecretConfigured());
    assertEquals("********", rootSecret.getCurrentValue());
    assertNoFieldContains(rootSecret, RAW_ROOT_JOB_PWD);
    // Category entries are unaffected by the handler-level params.
    assertEquals(
        "deploy",
        entry(rootAdaptor, "requestHandler.jobhandler.category.0.name").getCurrentValue());
  }

  @Test
  void nestedRealmCredentialUnderSetBeanIsMaskedInAllEmittedKeys() throws Exception {
    // Erlang P1 (#9442): getTextContent() on a <Set> holding a nested bean flattened the
    // nested password into the non-secret parent entry (set.dataSource). Every emitted
    // key carrying a nested realm credential must now be masked, in list and export.
    ConfigurationCatalogAdaptor nestedAdaptor =
        adaptor(true, ReadOnlyConfigDomains.discoverDts(dtsRealmFiles()));
    ConfigurationCatalogEntry parent = entry(nestedAdaptor, "dts.realm.svcDb.set.dataSource");
    assertTrue(parent.getSecret(), parent.getKey());
    assertEquals("********", parent.getCurrentValue(), parent.getKey());
    for (String key :
        List.of(
            "dts.realm.svcDb.set.dataSource.new.pool.set.password",
            "dts.realm.svcDb.set.dataSource.new.pool.set.apiToken.systemProperty.default",
            "dts.realm.pool.set.password",
            "dts.realm.pool.set.apiToken.systemProperty.default")) {
      ConfigurationCatalogEntry nested = entry(nestedAdaptor, key);
      assertTrue(nested.getSecret(), key);
      assertTrue(nested.getSecretConfigured(), key);
      assertEquals("********", nested.getCurrentValue(), key);
    }
    for (ConfigurationCatalogEntry emitted :
        nestedAdaptor.listEntries(null, null, "dts-realm.xml")) {
      assertNoFieldContains(emitted, RAW_NESTED_POOL_PWD);
      assertNoFieldContains(emitted, RAW_NESTED_PROP_PWD);
    }
    for (ConfigurationCatalogEntry exported :
        nestedAdaptor.exportEntries(null, null, "dts-realm.xml").getEntries()) {
      assertNoFieldContains(exported, RAW_NESTED_POOL_PWD);
      assertNoFieldContains(exported, RAW_NESTED_PROP_PWD);
    }
    // Non-credential nested values are still discovered (recursion, not suppression).
    assertNotNull(
        nestedAdaptor.findEntryByKey(
            "dts.realm.svcDb.set.dataSource.new.pool.set.url"));
  }

  @Test
  void tomcatStandardUsernameAttributeIsVisibleWhilePasswordMasked() throws Exception {
    // Erlang P2 (#9442): standard Tomcat <user username=...> must stay visible per the
    // documented tomcat-users contract (the shipped DTS file's name= already was), with
    // the user name as the stable label; the password remains force-secret.
    ConfigurationCatalogAdaptor tomcatAdaptor =
        adaptor(true, ReadOnlyConfigDomains.discoverDts(dtsRealmFiles()));
    ConfigurationCatalogEntry username =
        entry(tomcatAdaptor, "dts.tomcatUsers.user.3.username");
    assertFalse(username.getSecret());
    assertEquals("standardSvc", username.getCurrentValue());
    assertTrue(username.getDisplayName().contains("standardSvc"), username.getDisplayName());
    ConfigurationCatalogEntry password =
        entry(tomcatAdaptor, "dts.tomcatUsers.user.3.password");
    assertTrue(password.getSecret());
    assertTrue(password.getSecretConfigured());
    assertEquals("********", password.getCurrentValue());
    assertTrue(password.getDisplayName().contains("standardSvc"), password.getDisplayName());
    assertNoFieldContains(password, RAW_TOMCAT_STD_PWD);
    assertEquals(
        "reader", entry(tomcatAdaptor, "dts.tomcatUsers.user.3.roles").getCurrentValue());
    // The legacy name= identity remains visible as before.
    ConfigurationCatalogEntry legacy =
        entry(tomcatAdaptor, "dts.tomcatUsers.user.0.name");
    assertFalse(legacy.getSecret());
    assertEquals("ps_manager", legacy.getCurrentValue());
  }

  @Test
  void collidingRealmBeanIdsAreDisambiguatedAndStableAcrossParses() throws Exception {
    // Residual (#9450): distinct realm bean ids that normalize to the same token
    // (realm.one vs realm-one) must not share a dts.realm.<token> prefix — the
    // accumulator's putIfAbsent would silently drop the second bean's class/set entries.
    String collidingRealmXml =
        """
        <?xml version="1.0"?>
        <Configure id="Server" class="org.eclipse.jetty.server.Server">
          <Call name="addBean">
            <Arg>
              <New id="realm.one" class="org.eclipse.jetty.security.HashLoginService">
                <Set name="name">dotted</Set>
                <Set name="hotReload">true</Set>
              </New>
              <New id="realm-one" class="com.example.SecondRealm">
                <Set name="name">dashed</Set>
                <Set name="hotReload">false</Set>
              </New>
            </Arg>
          </Call>
        </Configure>
        """;
    Path realmXml = write(ReadOnlyConfigDomains.SOURCE_DTS_REALM_XML, collidingRealmXml);
    // Parse twice: the first-wins identity and the disambiguated suffix are deterministic.
    for (int parse = 0; parse < 2; parse++) {
      ConfigurationCatalogAdaptor collidingAdaptor =
          adaptor(
              true,
              ReadOnlyConfigDomains.discoverDts(
                  ReadOnlyConfigDomains.DtsConfigFiles.of(
                      null, null, List.of(), null, null, null, null, null, realmXml, null)));
      assertEquals(
          "org.eclipse.jetty.security.HashLoginService",
          entry(collidingAdaptor, "dts.realm.realm-one.class").getCurrentValue());
      assertEquals(
          "true",
          entry(collidingAdaptor, "dts.realm.realm-one.set.hotReload").getCurrentValue());
      assertEquals(
          "com.example.SecondRealm",
          entry(collidingAdaptor, "dts.realm.realm-one-1.class").getCurrentValue());
      assertEquals(
          "dashed",
          entry(collidingAdaptor, "dts.realm.realm-one-1.set.name").getCurrentValue());
      assertEquals(
          "false",
          entry(collidingAdaptor, "dts.realm.realm-one-1.set.hotReload").getCurrentValue());
      // Both beans' class and two sets survive discovery (no silent omission).
      assertEquals(
          6, collidingAdaptor.listEntries(null, null, "dts-realm.xml").size());
    }
  }
}
