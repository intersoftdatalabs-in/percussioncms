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
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Read-only discovery of the remaining webapp/connector/macro config files (#9559): the CMS Jetty
 * webdefault {@code perc-webdefault.xml}, Jetty webapp descriptors {@code CI_Home.xml} / {@code
 * EI_Home.xml} / {@code Rhythmyx.xml} and the {@code CI_Home} / {@code EI_Home} {@code WEB-INF/web.xml}
 * descriptors, the DTS Tomcat 11 {@code web.xml}, the p13n IIS connector properties ({@code
 * rewrite.properties} / {@code uriworkermap.properties} / {@code workers.properties}), and {@code
 * sys_macros.xml}. Every entry must be read-only Admin, parsed XXE-safely, stable/collision-free
 * (including the shipped duplicate macro id), credential-named values masked, and absent optional
 * files degrade silently. All fixtures use synthetic secrets only.
 */
@Tag("UnitTest")
class ConfigurationCatalogWebappDefaults9559Test {

  private static final String RAW_JSP_PARAM_SECRET = "webdefault-jsp-synthetic-secret";
  private static final String RAW_JETTY_INIT_SECRET = "rhythmyx-init-param-synthetic-secret";
  private static final String RAW_PROPERTY_INIT_SECRET = "property-init-param-synthetic-secret";
  private static final String RAW_SYSPROP_INIT_SECRET =
      "systemproperty-init-param-synthetic-secret";
  private static final String RAW_ARGNAME_INIT_SECRET = "argname-init-param-synthetic-secret";
  private static final String RAW_ARGVALUE_INIT_SECRET = "argvalue-init-param-synthetic-secret";
  private static final String RAW_REF_INIT_SECRET = "ref-init-param-synthetic-secret";
  private static final String RAW_GET_INIT_SECRET = "get-init-param-synthetic-secret";
  private static final String RAW_WORKER_PWD = "iis-worker-synthetic-secret";

  private static final String WEB_DEFAULT_XML =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <web-app xmlns="http://xmlns.jcp.org/xml/ns/javaee" version="3.1"
        metadata-complete="false">
        <servlet>
          <servlet-name>default</servlet-name>
          <servlet-class>org.eclipse.jetty.ee11.servlet.ResourceServlet</servlet-class>
          <init-param>
            <param-name>dirAllowed</param-name>
            <param-value>false</param-value>
          </init-param>
          <init-param>
            <param-name>etags</param-name>
            <param-value>false</param-value>
          </init-param>
          <load-on-startup>0</load-on-startup>
        </servlet>
        <servlet-mapping>
          <servlet-name>default</servlet-name>
          <url-pattern>/</url-pattern>
        </servlet-mapping>
        <servlet id="jsp">
          <servlet-name>jsp</servlet-name>
          <servlet-class>org.eclipse.jetty.ee11.jsp.JettyJspServlet</servlet-class>
          <init-param>
            <param-name>compilerTargetVM</param-name>
            <param-value>25</param-value>
          </init-param>
          <init-param>
            <param-name>compilerSourceVM</param-name>
            <param-value>25</param-value>
          </init-param>
          <init-param>
            <param-name>jspPassword</param-name>
            <param-value>"""
          + RAW_JSP_PARAM_SECRET
          + """
          </param-value>
          </init-param>
          <load-on-startup>0</load-on-startup>
        </servlet>
        <servlet-mapping>
          <servlet-name>jsp</servlet-name>
          <url-pattern>*.jsp</url-pattern>
          <url-pattern>*.jspf</url-pattern>
        </servlet-mapping>
        <session-config>
          <session-timeout>30</session-timeout>
        </session-config>
        <welcome-file-list>
          <welcome-file>index.html</welcome-file>
          <welcome-file>index.htm</welcome-file>
        </welcome-file-list>
        <locale-encoding-mapping-list>
          <locale-encoding-mapping>
            <locale>ar</locale>
            <encoding>ISO-8859-6</encoding>
          </locale-encoding-mapping>
          <locale-encoding-mapping>
            <locale>de</locale>
            <encoding>ISO-8859-1</encoding>
          </locale-encoding-mapping>
        </locale-encoding-mapping-list>
        <security-constraint>
          <web-resource-collection>
            <web-resource-name>Disable TRACE</web-resource-name>
            <url-pattern>/</url-pattern>
            <http-method>TRACE</http-method>
          </web-resource-collection>
          <auth-constraint />
        </security-constraint>
      </web-app>
      """;

  private static final String CI_HOME_XML =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <Configure class="org.eclipse.jetty.ee11.webapp.WebAppContext">
        <Set name="contextPath">/CI_Home</Set>
        <Set name="war"><SystemProperty name="jetty.base" default="." />/webapps/CI_Home</Set>
      </Configure>
      """;

  private static final String EI_HOME_XML =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <Configure class="org.eclipse.jetty.ee11.webapp.WebAppContext">
        <Set name="contextPath">/EI_Home</Set>
        <Set name="war"><SystemProperty name="jetty.base" default="." />/webapps/EI_Home</Set>
      </Configure>
      """;

  private static final String RHYTHMYX_XML =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <Configure class="org.eclipse.jetty.ee11.webapp.WebAppContext">
        <Set name="contextPath">/</Set>
        <Set name="war"><SystemProperty name="jetty.base" default="." />/webapps/Rhythmyx</Set>
        <Call name="setInitParameter">
          <Arg>org.eclipse.jetty.servlet.Default.dirAllowed</Arg>
          <Arg>false</Arg>
        </Call>
        <Call name="setInitParameter">
          <Arg>org.example.apiPassword</Arg>
          <Arg>"""
          + RAW_JETTY_INIT_SECRET
          + """
          </Arg>
        </Call>
        <Get name="sessionHandler">
          <Get name="sessionCookieConfig">
            <Set name="httpOnly" type="boolean">true</Set>
            <Set name="secure" type="boolean">false</Set>
            <Call name="setAttribute">
              <Arg>SameSite</Arg>
              <Arg>Strict</Arg>
            </Call>
          </Get>
        </Get>
        <Get name="errorHandler">
          <Call name="addErrorPage">
            <Arg type="int">400</Arg>
            <Arg type="int">599</Arg>
            <Arg type="String">/ui/default-error.html</Arg>
          </Call>
        </Get>
      </Configure>
      """;

  // #9611: every non-text first-Arg form of setInitParameter. Indexes 0..5 are top-level Calls
  // (Call, Call-1, ...); index 6 nests a Property-backed Call under <Get> (addJettyCall path).
  private static final String RHYTHMYX_INIT_PARAM_FORMS_XML =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <Configure class="org.eclipse.jetty.ee11.webapp.WebAppContext">
        <Call name="setInitParameter">
          <Arg><Property name="org.example.apiPassword" /></Arg>
          <Arg>"""
          + RAW_PROPERTY_INIT_SECRET
          + """
          </Arg>
        </Call>
        <Call name="setInitParameter">
          <Arg><SystemProperty name="org.example.dbPassword" default="unused-default" /></Arg>
          <Arg>"""
          + RAW_SYSPROP_INIT_SECRET
          + """
          </Arg>
        </Call>
        <Call name="setInitParameter">
          <Arg><Property name="org.example.dirAllowed" /></Arg>
          <Arg>false</Arg>
        </Call>
        <Call name="setInitParameter">
          <Arg name="org.example.apiToken" />
          <Arg>"""
          + RAW_ARGNAME_INIT_SECRET
          + """
          </Arg>
        </Call>
        <Call name="setInitParameter">
          <Arg value="org.example.apiSecret" />
          <Arg>"""
          + RAW_ARGVALUE_INIT_SECRET
          + """
          </Arg>
        </Call>
        <Call name="setInitParameter">
          <Arg><Ref refid="someParamNameBean" /></Arg>
          <Arg>"""
          + RAW_REF_INIT_SECRET
          + """
          </Arg>
        </Call>
        <Get name="handler">
          <Call name="setInitParameter">
            <Arg><Property name="org.example.sessionPassword" /></Arg>
            <Arg>"""
          + RAW_GET_INIT_SECRET
          + """
          </Arg>
          </Call>
        </Get>
      </Configure>
      """;

  private static final String CI_HOME_WEB_XML =
      """
      <?xml version="1.0" encoding="ISO-8859-1"?>
      <web-app xmlns="http://java.sun.com/xml/ns/j2ee"
        xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
        xsi:schemaLocation="http://java.sun.com/xml/ns/j2ee http://java.sun.com/xml/ns/j2ee/web-app_2_4.xsd"
        version="2.4">
        <description>
          CI_Home
        </description>
        <display-name>CI_Home</display-name>
      </web-app>
      """;

  private static final String EI_HOME_WEB_XML = CI_HOME_WEB_XML.replace("CI_Home", "EI_Home");

  private static final String TOMCAT_WEB_XML =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <web-app xmlns="https://jakarta.ee/xml/ns/jakartaee" version="6.1">
        <request-character-encoding>UTF-8</request-character-encoding>
        <response-character-encoding>UTF-8</response-character-encoding>
        <servlet>
          <servlet-name>default</servlet-name>
          <servlet-class>org.apache.catalina.servlets.DefaultServlet</servlet-class>
          <init-param>
            <param-name>debug</param-name>
            <param-value>0</param-value>
          </init-param>
          <init-param>
            <param-name>listings</param-name>
            <param-value>false</param-value>
          </init-param>
          <load-on-startup>1</load-on-startup>
        </servlet>
        <servlet>
          <servlet-name>jsp</servlet-name>
          <servlet-class>org.apache.jasper.servlet.JspServlet</servlet-class>
          <init-param>
            <param-name>fork</param-name>
            <param-value>false</param-value>
          </init-param>
          <load-on-startup>3</load-on-startup>
        </servlet>
        <servlet-mapping>
          <servlet-name>default</servlet-name>
          <url-pattern>/</url-pattern>
        </servlet-mapping>
        <servlet-mapping>
          <servlet-name>jsp</servlet-name>
          <url-pattern>*.jsp</url-pattern>
          <url-pattern>*.jspx</url-pattern>
        </servlet-mapping>
        <session-config>
          <session-timeout>30</session-timeout>
        </session-config>
        <mime-mapping>
          <extension>html</extension>
          <mime-type>text/html</mime-type>
        </mime-mapping>
        <mime-mapping>
          <extension>zip</extension>
          <mime-type>application/zip</mime-type>
        </mime-mapping>
        <welcome-file-list>
          <welcome-file>index.html</welcome-file>
          <welcome-file>index.htm</welcome-file>
          <welcome-file>index.jsp</welcome-file>
        </welcome-file-list>
      </web-app>
      """;

  private static final String REWRITE_PROPERTIES =
      """
      # IIS rewrite rules: requested=replacement
      /servlets-examples/=/examples/servlets/
      /app/=/backend/
      """;

  private static final String URIWORKERMAP_PROPERTIES =
      """
      /P13N/*=worker1
      !/P13N/private/*=worker1
      #/examples/*=worker1
      """;

  private static final String WORKERS_PROPERTIES =
      """
      # Define 1 real worker using ajp13
      worker.list=worker1
      worker.worker1.type=ajp13
      worker.worker1.host=localhost
      worker.worker1.port=8009
      worker.worker1.password="""
          + RAW_WORKER_PWD
          + "\n";

  private static final String SYS_MACROS_XML =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <PSXMacroDefinitionSet>
        <PSXMacroDefinition id="1">
          <Name>$lastPublicRevision</Name>
          <Class>com.percussion.data.macro.PSLastPublicRevisionExtractor</Class>
          <Description>Retrieves the last public revision,
            returns -1 if the item has never been public.</Description>
        </PSXMacroDefinition>
        <PSXMacroDefinition id="2">
          <Name>$contextDependentRevision</Name>
          <Class>com.percussion.data.macro.PSContextDependentRevisionExtractor</Class>
          <Description>Extract the revision depending on the request context.</Description>
        </PSXMacroDefinition>
        <PSXMacroDefinition id="2">
          <Name>$backendDefaultDriverName</Name>
          <Class>com.percussion.data.macro.PSBackendDefaultDriverExtractor</Class>
          <Description>Extracts the driver name of the default backend database.</Description>
        </PSXMacroDefinition>
      </PSXMacroDefinitionSet>
      """;

  @TempDir Path tempDir;

  private Path write(String relativePath, String content) throws Exception {
    Path path = tempDir.resolve(relativePath);
    if (path.getParent() != null) {
      Files.createDirectories(path.getParent());
    }
    Files.writeString(path, content);
    return path;
  }

  private ReadOnlyConfigDomains.JettyWebappConfigFiles jettyWebappFiles() throws Exception {
    return ReadOnlyConfigDomains.JettyWebappConfigFiles.of(
        write("jetty/etc/perc-webdefault.xml", WEB_DEFAULT_XML),
        write("jetty/webapps/CI_Home.xml", CI_HOME_XML),
        write("jetty/webapps/EI_Home.xml", EI_HOME_XML),
        write("jetty/webapps/Rhythmyx.xml", RHYTHMYX_XML),
        write("jetty/webapps/CI_Home/WEB-INF/web.xml", CI_HOME_WEB_XML),
        write("jetty/webapps/EI_Home/WEB-INF/web.xml", EI_HOME_WEB_XML));
  }

  private ReadOnlyConfigDomains.DtsWebContainerConfigFiles dtsWebContainerFiles() throws Exception {
    return ReadOnlyConfigDomains.DtsWebContainerConfigFiles.of(
        write("dts/conf/web.xml", TOMCAT_WEB_XML),
        write("dts/conf/rewrite.properties", REWRITE_PROPERTIES),
        write("dts/conf/uriworkermap.properties", URIWORKERMAP_PROPERTIES),
        write("dts/conf/workers.properties", WORKERS_PROPERTIES));
  }

  private ReadOnlyConfigDomains.Discovery combinedDiscovery() throws Exception {
    ReadOnlyConfigDomains.Discovery jetty =
        ReadOnlyConfigDomains.discoverJettyWebapp(jettyWebappFiles());
    ReadOnlyConfigDomains.Discovery dts =
        ReadOnlyConfigDomains.discoverDtsWebContainer(dtsWebContainerFiles());
    ReadOnlyConfigDomains.Discovery macros =
        ReadOnlyConfigDomains.discoverSysMacros(write("sys_macros.xml", SYS_MACROS_XML));
    List<ConfigurationCatalog.Definition> definitions = new ArrayList<>();
    definitions.addAll(jetty.definitions());
    definitions.addAll(dts.definitions());
    definitions.addAll(macros.definitions());
    Map<String, String> rawValues = new LinkedHashMap<>(jetty.rawValues());
    rawValues.putAll(dts.rawValues());
    rawValues.putAll(macros.rawValues());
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
        Clock.fixed(Instant.parse("2026-12-30T00:00:00Z"), ZoneOffset.UTC),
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

  private static void assertMasked(ConfigurationCatalogEntry entry, String secret) {
    assertTrue(entry.getSecret(), entry.getKey());
    assertTrue(entry.getSecretConfigured(), entry.getKey());
    assertEquals("********", entry.getCurrentValue(), entry.getKey());
    assertNoFieldContains(entry, secret);
  }

  private static void assertAllReadOnlyAdminMasked(
      ConfigurationCatalogAdaptor adaptor, List<String> sources, List<String> secrets) {
    for (ConfigurationCatalogEntry e : adaptor.listEntries(null, null, null)) {
      if (sources.contains(e.getSourceFile())) {
        assertTrue(e.getReadOnly(), e.getKey());
        assertEquals("ADMIN", e.getVisibility(), e.getKey());
        for (String secret : secrets) {
          assertNoFieldContains(e, secret);
          assertFalse(e.getKey().contains(secret), e.getKey());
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
      assertTrue(filtered.stream().allMatch(e -> source.equals(e.getSourceFile())), source);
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
  void jettyWebappDefaultsAndDescriptorsAreDiscoveredReadOnlyAdminAndMasked() throws Exception {
    ReadOnlyConfigDomains.Discovery discovery =
        ReadOnlyConfigDomains.discoverJettyWebapp(jettyWebappFiles());
    ConfigurationCatalogAdaptor adaptor = adaptor(true, discovery);
    ConfigurationCatalogAdaptor designer = adaptor(false, discovery);

    // --- perc-webdefault.xml (default + JSP servlet, mappings, session, welcome, constraints) ---
    ConfigurationCatalogEntry version = entry(adaptor, "jetty.webdefault.version");
    assertEquals("3.1", version.getCurrentValue());
    assertEquals("HTTP/TLS", version.getCategory());
    assertEquals("perc-webdefault.xml", version.getSourceFile());
    assertTrue(version.getReadOnly());
    assertEquals("ADMIN", version.getVisibility());
    assertEquals("false", entry(adaptor, "jetty.webdefault.metadataComplete").getCurrentValue());
    assertEquals(
        "org.eclipse.jetty.ee11.servlet.ResourceServlet",
        entry(adaptor, "jetty.webdefault.servlet.default.class").getCurrentValue());
    assertEquals(
        "false",
        entry(adaptor, "jetty.webdefault.servlet.default.initParam.dirAllowed").getCurrentValue());
    assertEquals("0", entry(adaptor, "jetty.webdefault.servlet.default.loadOnStartup").getCurrentValue());
    assertEquals(
        "org.eclipse.jetty.ee11.jsp.JettyJspServlet",
        entry(adaptor, "jetty.webdefault.servlet.jsp.class").getCurrentValue());
    assertEquals(
        "25",
        entry(adaptor, "jetty.webdefault.servlet.jsp.initParam.compilerTargetVM").getCurrentValue());
    assertEquals(
        "25",
        entry(adaptor, "jetty.webdefault.servlet.jsp.initParam.compilerSourceVM").getCurrentValue());
    assertMasked(
        entry(adaptor, "jetty.webdefault.servlet.jsp.initParam.jspPassword"), RAW_JSP_PARAM_SECRET);
    assertEquals(
        "/", entry(adaptor, "jetty.webdefault.servletMapping.default.urlPattern.0").getCurrentValue());
    assertEquals(
        "*.jspf",
        entry(adaptor, "jetty.webdefault.servletMapping.jsp.urlPattern.1").getCurrentValue());
    assertEquals("30", entry(adaptor, "jetty.webdefault.sessionTimeout").getCurrentValue());
    assertEquals("index.htm", entry(adaptor, "jetty.webdefault.welcomeFile.1").getCurrentValue());
    assertEquals("2", entry(adaptor, "jetty.webdefault.localeEncodingMapping.count").getCurrentValue());
    assertEquals(
        "Disable TRACE",
        entry(adaptor, "jetty.webdefault.securityConstraint.0.webResource.0.name").getCurrentValue());
    assertEquals(
        "TRACE",
        entry(adaptor, "jetty.webdefault.securityConstraint.0.webResource.0.httpMethod.0")
            .getCurrentValue());
    assertEquals(
        "true",
        entry(adaptor, "jetty.webdefault.securityConstraint.0.authConstraintPresent")
            .getCurrentValue());

    // --- Jetty webapp context descriptors (CI_Home / EI_Home / Rhythmyx) ---
    assertEquals(
        "/CI_Home", entry(adaptor, "jetty.webapp.CI_Home.set.contextPath").getCurrentValue());
    assertTrue(
        entry(adaptor, "jetty.webapp.CI_Home.set.contextPath")
            .getDisplayName()
            .contains("contextPath"));
    assertEquals(
        "CI_Home.xml", entry(adaptor, "jetty.webapp.CI_Home.set.contextPath").getSourceFile());
    assertEquals(
        "/EI_Home", entry(adaptor, "jetty.webapp.EI_Home.set.contextPath").getCurrentValue());
    assertEquals("/", entry(adaptor, "jetty.webapp.Rhythmyx.set.contextPath").getCurrentValue());
    assertEquals(
        "jetty.base",
        entry(adaptor, "jetty.webapp.Rhythmyx.set.war.SystemProperty.name").getCurrentValue());
    assertEquals(
        "setInitParameter",
        entry(adaptor, "jetty.webapp.Rhythmyx.Call.name").getCurrentValue());
    assertEquals(
        "org.eclipse.jetty.servlet.Default.dirAllowed",
        entry(adaptor, "jetty.webapp.Rhythmyx.Call.Arg").getCurrentValue());
    assertEquals(
        "false", entry(adaptor, "jetty.webapp.Rhythmyx.Call.Arg-1").getCurrentValue());
    assertEquals(
        "org.example.apiPassword",
        entry(adaptor, "jetty.webapp.Rhythmyx.Call-3.Arg").getCurrentValue());
    assertMasked(
        entry(adaptor, "jetty.webapp.Rhythmyx.Call-3.Arg-1"), RAW_JETTY_INIT_SECRET);
    assertEquals(
        "sessionCookieConfig",
        entry(adaptor, "jetty.webapp.Rhythmyx.get.get-4.Get.name").getCurrentValue());
    assertEquals(
        "true", entry(adaptor, "jetty.webapp.Rhythmyx.get.get-4.Get.Set").getCurrentValue());
    assertEquals(
        "/ui/default-error.html",
        entry(adaptor, "jetty.webapp.Rhythmyx.get.get-5.call.addErrorPage.arg.2").getCurrentValue());

    // --- CI_Home / EI_Home WEB-INF/web.xml descriptors (distinct keys per app) ---
    assertEquals(
        "2.4", entry(adaptor, "jetty.webapp.CI_Home.webXml.version").getCurrentValue());
    assertEquals(
        "CI_Home", entry(adaptor, "jetty.webapp.CI_Home.webXml.description").getCurrentValue());
    assertEquals(
        "CI_Home", entry(adaptor, "jetty.webapp.CI_Home.webXml.displayName").getCurrentValue());
    assertEquals(
        "EI_Home", entry(adaptor, "jetty.webapp.EI_Home.webXml.description").getCurrentValue());
    assertEquals("web.xml", entry(adaptor, "jetty.webapp.EI_Home.webXml.description").getSourceFile());

    assertAllReadOnlyAdminMasked(
        adaptor,
        List.of(
            "perc-webdefault.xml", "CI_Home.xml", "EI_Home.xml", "Rhythmyx.xml", "web.xml"),
        List.of(RAW_JSP_PARAM_SECRET, RAW_JETTY_INIT_SECRET));
    assertDesignerAndWritesBlocked(
        adaptor,
        designer,
        List.of(
            "jetty.webdefault.version",
            "jetty.webdefault.servlet.jsp.initParam.jspPassword",
            "jetty.webapp.CI_Home.set.contextPath",
            "jetty.webapp.Rhythmyx.set.contextPath",
            "jetty.webapp.CI_Home.webXml.version"));
  }

  /**
   * #9611 regression: {@code setInitParameter} value args must mask by resolved parameter name for
   * every first-{@code Arg} form (nested {@code Property}/{@code SystemProperty} refs whose text
   * content is empty, {@code name}/{@code value} attributes), and must fail closed when the name
   * cannot be resolved (a {@code Ref}-backed first arg). A non-secret Property-backed name leaves
   * its value visible. List, detail ({@code findEntryByKey}), and export payloads are all scanned.
   */
  @Test
  void initParameterValueArgsMaskForPropertyAndSystemPropertyBackedNames() throws Exception {
    ReadOnlyConfigDomains.Discovery discovery =
        ReadOnlyConfigDomains.discoverJettyWebapp(
            ReadOnlyConfigDomains.JettyWebappConfigFiles.of(
                null,
                null,
                null,
                write("initparam-forms/Rhythmyx.xml", RHYTHMYX_INIT_PARAM_FORMS_XML),
                null,
                null));
    ConfigurationCatalogAdaptor adaptor = adaptor(true, discovery);
    ConfigurationCatalogAdaptor designer = adaptor(false, discovery);

    assertMasked(
        entry(adaptor, "jetty.webapp.Rhythmyx.Call.Arg-1"), RAW_PROPERTY_INIT_SECRET);
    assertMasked(
        entry(adaptor, "jetty.webapp.Rhythmyx.Call-1.Arg-1"), RAW_SYSPROP_INIT_SECRET);
    ConfigurationCatalogEntry nonSecret =
        entry(adaptor, "jetty.webapp.Rhythmyx.Call-2.Arg-1");
    assertFalse(nonSecret.getSecret(), nonSecret.getKey());
    assertEquals("false", nonSecret.getCurrentValue(), nonSecret.getKey());
    assertMasked(
        entry(adaptor, "jetty.webapp.Rhythmyx.Call-3.Arg-1"), RAW_ARGNAME_INIT_SECRET);
    assertMasked(
        entry(adaptor, "jetty.webapp.Rhythmyx.Call-4.Arg-1"), RAW_ARGVALUE_INIT_SECRET);
    assertMasked(entry(adaptor, "jetty.webapp.Rhythmyx.Call-5.Arg-1"), RAW_REF_INIT_SECRET);

    List<String> secrets =
        List.of(
            RAW_PROPERTY_INIT_SECRET,
            RAW_SYSPROP_INIT_SECRET,
            RAW_ARGNAME_INIT_SECRET,
            RAW_ARGVALUE_INIT_SECRET,
            RAW_REF_INIT_SECRET,
            RAW_GET_INIT_SECRET);
    // List + export scan (source-filtered), plus a detail-payload scan of every listed key
    // (covers the <Get>-nested addJettyCall path, whose key shape differs from the generic walk).
    assertAllReadOnlyAdminMasked(adaptor, List.of("Rhythmyx.xml"), secrets);
    for (ConfigurationCatalogEntry listed : adaptor.listEntries(null, null, null)) {
      ConfigurationCatalogEntry detail = entry(adaptor, listed.getKey());
      for (String secret : secrets) {
        assertNoFieldContains(detail, secret);
      }
      if ("Rhythmyx.xml".equals(listed.getSourceFile())) {
        assertNull(designer.findEntryByKey(listed.getKey()), listed.getKey());
      }
    }
  }

  @Test
  void tomcatWebXmlIisConnectorPropsAndSysMacrosAreDiscoveredReadOnlyAdminAndMasked()
      throws Exception {
    ReadOnlyConfigDomains.Discovery discovery = combinedDiscovery();
    ConfigurationCatalogAdaptor adaptor = adaptor(true, discovery);
    ConfigurationCatalogAdaptor designer = adaptor(false, discovery);

    // --- Tomcat 11 web.xml (bounded entries, MIME table summarized) ---
    ConfigurationCatalogEntry tomcatVersion = entry(adaptor, "dts.tomcat.webapp.version");
    assertEquals("6.1", tomcatVersion.getCurrentValue());
    assertEquals("Tomcat", tomcatVersion.getCategory());
    assertEquals("web.xml", tomcatVersion.getSourceFile());
    assertTrue(tomcatVersion.getReadOnly());
    assertEquals(
        "UTF-8", entry(adaptor, "dts.tomcat.webapp.requestCharacterEncoding").getCurrentValue());
    assertEquals(
        "org.apache.catalina.servlets.DefaultServlet",
        entry(adaptor, "dts.tomcat.webapp.servlet.default.class").getCurrentValue());
    assertEquals(
        "false",
        entry(adaptor, "dts.tomcat.webapp.servlet.default.initParam.listings").getCurrentValue());
    assertEquals(
        "1", entry(adaptor, "dts.tomcat.webapp.servlet.default.loadOnStartup").getCurrentValue());
    assertEquals(
        "3", entry(adaptor, "dts.tomcat.webapp.servlet.jsp.loadOnStartup").getCurrentValue());
    assertEquals(
        "*.jspx",
        entry(adaptor, "dts.tomcat.webapp.servletMapping.jsp.urlPattern.1").getCurrentValue());
    assertEquals("30", entry(adaptor, "dts.tomcat.webapp.sessionTimeout").getCurrentValue());
    assertEquals("2", entry(adaptor, "dts.tomcat.webapp.mimeMapping.count").getCurrentValue());
    assertEquals("index.jsp", entry(adaptor, "dts.tomcat.webapp.welcomeFile.2").getCurrentValue());
    assertNull(adaptor.findEntryByKey("dts.tomcat.webapp.localeEncodingMapping.count"));

    // --- IIS connector properties ---
    assertEquals(
        "/app/", entry(adaptor, "iis.tomcat.rewrite.0.requested").getCurrentValue());
    assertEquals(
        "/backend/", entry(adaptor, "iis.tomcat.rewrite.0.replacement").getCurrentValue());
    assertEquals(
        "/servlets-examples/", entry(adaptor, "iis.tomcat.rewrite.1.requested").getCurrentValue());
    assertEquals(
        "/examples/servlets/",
        entry(adaptor, "iis.tomcat.rewrite.1.replacement").getCurrentValue());
    // mod_jk exclusion mappings (!) are data, not Properties comments: both survive.
    assertEquals(
        "!/P13N/private/*",
        entry(adaptor, "iis.tomcat.uriworkermap.0.pattern").getCurrentValue());
    assertEquals(
        "/P13N/*", entry(adaptor, "iis.tomcat.uriworkermap.1.pattern").getCurrentValue());
    assertEquals("worker1", entry(adaptor, "iis.tomcat.uriworkermap.1.worker").getCurrentValue());
    ConfigurationCatalogEntry workerType =
        entry(adaptor, "iis.tomcat.workers.worker.worker1.type");
    assertEquals("ajp13", workerType.getCurrentValue());
    assertEquals("Tomcat", workerType.getCategory());
    assertEquals("workers.properties", workerType.getSourceFile());
    assertEquals(
        "8009", entry(adaptor, "iis.tomcat.workers.worker.worker1.port").getCurrentValue());
    assertMasked(
        entry(adaptor, "iis.tomcat.workers.worker.worker1.password"), RAW_WORKER_PWD);

    // --- sys_macros.xml (duplicate shipped id="2" stays collision-free by index) ---
    ConfigurationCatalogEntry macro0 = entry(adaptor, "sysMacros.macro.0.name");
    assertEquals("$lastPublicRevision", macro0.getCurrentValue());
    assertEquals("Server", macro0.getCategory());
    assertEquals("sys_macros.xml", macro0.getSourceFile());
    assertEquals(
        "com.percussion.data.macro.PSLastPublicRevisionExtractor",
        entry(adaptor, "sysMacros.macro.0.class").getCurrentValue());
    assertEquals(
        "Retrieves the last public revision, returns -1 if the item has never been public.",
        entry(adaptor, "sysMacros.macro.0.description").getCurrentValue());
    assertEquals(
        "$contextDependentRevision", entry(adaptor, "sysMacros.macro.1.name").getCurrentValue());
    assertEquals(
        "$backendDefaultDriverName", entry(adaptor, "sysMacros.macro.2.name").getCurrentValue());
    assertEquals(
        "com.percussion.data.macro.PSBackendDefaultDriverExtractor",
        entry(adaptor, "sysMacros.macro.2.class").getCurrentValue());
    assertEquals(
        9,
        adaptor.listEntries(null, null, "sys_macros.xml").size(),
        "three macros x name/class/description");

    assertAllReadOnlyAdminMasked(
        adaptor,
        List.of(
            "web.xml",
            "rewrite.properties",
            "uriworkermap.properties",
            "workers.properties",
            "sys_macros.xml"),
        List.of(RAW_WORKER_PWD, RAW_JSP_PARAM_SECRET));
    assertDesignerAndWritesBlocked(
        adaptor,
        designer,
        List.of(
            "dts.tomcat.webapp.version",
            "dts.tomcat.webapp.mimeMapping.count",
            "iis.tomcat.rewrite.0.requested",
            "iis.tomcat.uriworkermap.0.worker",
            "iis.tomcat.workers.worker.worker1.password",
            "sysMacros.macro.0.name"));
  }

  @Test
  void resolvedUnderLayoutsMatchProductionShapes() throws Exception {
    Path jettyBase = tempDir.resolve("jetty-base");
    ReadOnlyConfigDomains.JettyWebappConfigFiles jetty =
        ReadOnlyConfigDomains.JettyWebappConfigFiles.under(jettyBase);
    assertEquals(
        jettyBase.resolve("etc").resolve("perc-webdefault.xml"), jetty.webdefaultXml());
    assertEquals(
        jettyBase.resolve("webapps").resolve("CI_Home.xml"), jetty.ciHomeXml());
    assertEquals(
        jettyBase.resolve("webapps").resolve("EI_Home.xml"), jetty.eiHomeXml());
    assertEquals(
        jettyBase.resolve("webapps").resolve("Rhythmyx.xml"), jetty.rhythmyxXml());
    assertEquals(
        jettyBase.resolve("webapps").resolve("CI_Home").resolve("WEB-INF").resolve("web.xml"),
        jetty.ciHomeWebXml());
    assertEquals(
        jettyBase.resolve("webapps").resolve("EI_Home").resolve("WEB-INF").resolve("web.xml"),
        jetty.eiHomeWebXml());

    Path dtsRoot = tempDir.resolve("Deployment").resolve("Server");
    ReadOnlyConfigDomains.DtsWebContainerConfigFiles dts =
        ReadOnlyConfigDomains.DtsWebContainerConfigFiles.under(dtsRoot);
    assertEquals(dtsRoot.resolve("conf").resolve("web.xml"), dts.tomcatWebXml());
    assertEquals(
        dtsRoot.resolve("conf").resolve("rewrite.properties"), dts.iisRewriteProperties());
    assertEquals(
        dtsRoot.resolve("conf").resolve("uriworkermap.properties"),
        dts.iisUriworkermapProperties());
    assertEquals(
        dtsRoot.resolve("conf").resolve("workers.properties"), dts.iisWorkersProperties());
  }

  @Test
  void absentAndXxeFilesDegradeGracefully() throws Exception {
    assertTrue(
        ReadOnlyConfigDomains.discoverJettyWebapp(
                ReadOnlyConfigDomains.JettyWebappConfigFiles.none())
            .definitions()
            .isEmpty());
    assertTrue(
        ReadOnlyConfigDomains.discoverDtsWebContainer(
                ReadOnlyConfigDomains.DtsWebContainerConfigFiles.none())
            .definitions()
            .isEmpty());
    assertTrue(ReadOnlyConfigDomains.discoverSysMacros(null).definitions().isEmpty());
    assertTrue(
        ReadOnlyConfigDomains.discoverJettyWebapp(
                ReadOnlyConfigDomains.JettyWebappConfigFiles.none())
            .rawValues()
            .isEmpty());

    String xxeXml =
        """
        <?xml version="1.0" encoding="UTF-8"?>
        <!DOCTYPE web-app [
          <!ENTITY xxe SYSTEM "file:///etc/passwd">
        ]>
        <web-app version="3.1">
          <display-name>&xxe;</display-name>
        </web-app>
        """;
    String xxeMacros =
        """
        <?xml version="1.0" encoding="UTF-8"?>
        <!DOCTYPE PSXMacroDefinitionSet [
          <!ENTITY xxe SYSTEM "file:///etc/passwd">
        ]>
        <PSXMacroDefinitionSet>
          <PSXMacroDefinition id="1"><Name>&xxe;</Name></PSXMacroDefinition>
        </PSXMacroDefinitionSet>
        """;

    // A bad XML file contributes no entries for that file; a valid sibling still discovers.
    ReadOnlyConfigDomains.Discovery jettyMixed =
        ReadOnlyConfigDomains.discoverJettyWebapp(
            ReadOnlyConfigDomains.JettyWebappConfigFiles.of(
                write("xxe/perc-webdefault.xml", xxeXml),
                write(ReadOnlyConfigDomains.SOURCE_JETTY_WEBAPP_CI_HOME_XML, CI_HOME_XML),
                null,
                write("xxe/Rhythmyx.xml", "<Configure><Set name=\"contextPath\">/"),
                null,
                write("xxe/web.xml", xxeXml)));
    assertTrue(
        jettyMixed.definitions().stream()
            .anyMatch(d -> "jetty.webapp.CI_Home.set.contextPath".equals(d.key())));
    assertTrue(
        jettyMixed.definitions().stream()
            .noneMatch(d -> "perc-webdefault.xml".equals(d.sourceFile())));
    assertTrue(
        jettyMixed.definitions().stream()
            .noneMatch(d -> "Rhythmyx.xml".equals(d.sourceFile())));

    ReadOnlyConfigDomains.Discovery dtsMixed =
        ReadOnlyConfigDomains.discoverDtsWebContainer(
            ReadOnlyConfigDomains.DtsWebContainerConfigFiles.of(
                write("xxe/tomcat-web.xml", xxeXml),
                write("dts/conf/rewrite.properties", "# comments only\n"),
                write("dts/conf/uriworkermap.properties", "#/examples/*=worker1\n"),
                write("dts/conf/workers.properties", "worker.list=worker1\n")));
    assertTrue(
        dtsMixed.definitions().stream().anyMatch(d -> "iis.tomcat.workers.worker.list".equals(d.key())));
    assertTrue(
        dtsMixed.definitions().stream().noneMatch(d -> "web.xml".equals(d.sourceFile())));
    assertNull(dtsMixed.rawValues().get("iis.tomcat.rewrite.0.requested"));
    assertNull(dtsMixed.rawValues().get("iis.tomcat.uriworkermap.0.pattern"));

    assertTrue(
        ReadOnlyConfigDomains.discoverSysMacros(write("xxe-sys-macros.xml", xxeMacros))
            .definitions()
            .isEmpty());
    assertTrue(
        ReadOnlyConfigDomains.discoverSysMacros(write("malformed-sys-macros.xml", "<PSXMacroDefinitionSet>"))
            .definitions()
            .isEmpty());
  }
}
