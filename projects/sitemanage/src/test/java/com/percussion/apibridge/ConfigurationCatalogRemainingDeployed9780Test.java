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
 * Read-only discovery of the remaining deployed configuration files (#9780): the FOP config,
 * Categories default/tree XML, ContentEditorSystemDef, installer package lists,
 * sys_DatabaseFunctionDefs, and the live Velocity properties/tools files surface as {@code
 * readOnly=true}, Admin-only catalog entries; credential-bearing values mask, commented/template
 * content is not reported as live configuration, absent/malformed files degrade gracefully, and
 * writes/rollbacks are rejected without touching disk.
 */
@Tag("UnitTest")
class ConfigurationCatalogRemainingDeployed9780Test {

  private static final String RAW_BACKEND_PASSWORD = "backend-credential-secret";

  private static final String FOP_CONFIG =
      """
      <?xml version="1.0"?>
      <fop version="1.0">
        <base>.</base>
        <source-resolution>72</source-resolution>
        <target-resolution>96</target-resolution>
        <default-page-settings height="11in" width="8.26in"/>
        <renderers>
          <renderer mime="application/pdf">
            <filterList>
              <value>flate</value>
              <!-- <value>ascii-85</value> -->
            </filterList>
            <fonts>
              <!-- <font metrics-url="commented.xml" embed-url="commented.ttf"/> -->
              <font metrics-url="arial.xml" kerning="yes" embed-url="arial.ttf">
                <font-triplet name="Arial" style="normal" weight="normal"/>
              </font>
            </fonts>
          </renderer>
          <renderer mime="image/svg+xml">
            <format type="paginated"/>
            <link value="true"/>
          </renderer>
        </renderers>
      </fop>
      """;

  private static final String CATEGORIES_DEFAULT =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <CategoryConfig>
        <tree url="../rx_resources/category/category.xml" />
      </CategoryConfig>
      """;

  private static final String CATEGORIES_TREE =
      """
      <Tree label="Categories">
        <Node id="generic" label="Generic">
          <Node id="a" label="Aaaa" selectable="yes" />
        </Node>
        <Node id="special" label="Special" selectable="yes" />
      </Tree>
      """;

  private static final String CONTENT_EDITOR_SYSTEM_DEF =
      """
      <?xml version="1.0" encoding="utf-8"?>
      <ContentEditorSystemDef cacheTimeout="15">
        <SystemLocator>
          <PSXContainerLocator>
            <PSXTableSet>
              <PSXTableLocator>
                <PSXBackEndCredential id="0">
                  <alias>systemCredential</alias>
                  <comment />
                  <datasource>jdbc/system</datasource>
                  <password>"""
          + RAW_BACKEND_PASSWORD
          + """
      </password>
                </PSXBackEndCredential>
              </PSXTableLocator>
              <PSXTableRef alias="RXLOOKUP" name="RXLOOKUP" />
              <PSXTableRef alias="CONTENTSTATUS" name="CONTENTSTATUS" />
              <PSXTableRef alias="CONTENTSTATUS" name="CONTENTSTATUS" />
            </PSXTableSet>
          </PSXContainerLocator>
        </SystemLocator>
        <PSXCommandHandlerStylesheets>
          <CommandHandler name="preview">
            <PSXConditionalStylesheet>
              <PSXStylesheet>
                <PSXUrlRequest>
                  <Href>file:../sys_resources/stylesheets/activeEdit.xsl</Href>
                </PSXUrlRequest>
              </PSXStylesheet>
            </PSXConditionalStylesheet>
            <PSXStylesheet>
              <PSXUrlRequest>
                <Href>file:../sys_resources/stylesheets/contentEdit.xsl</Href>
              </PSXUrlRequest>
            </PSXStylesheet>
          </CommandHandler>
        </PSXCommandHandlerStylesheets>
        <PSXApplicationFlow>
          <CommandHandler name="relate" />
          <CommandHandler name="clone" />
        </PSXApplicationFlow>
        <SectionLinkList>
          <PSXUrlRequest name="ComponentLookupURL">
            <PSXExtensionCall id="0">
              <name>Java/global/percussion/generic/sys_MakeIntLink</name>
              <PSXExtensionParamValue id="0">
                <value>
                  <PSXTextLiteral id="0">
                    <text>../sys_ComponentSupport/componentsupport.xml</text>
                  </PSXTextLiteral>
                </value>
              </PSXExtensionParamValue>
            </PSXExtensionCall>
          </PSXUrlRequest>
        </SectionLinkList>
        <CommandHandlerExits commandName="preview">
          <InputDataExits>
            <PSXExtensionCallSet id="1">
              <PSXExtensionCall id="2">
                <name>Java/global/percussion/communities/sys_commAuthenticateUser</name>
              </PSXExtensionCall>
            </PSXExtensionCallSet>
          </InputDataExits>
        </CommandHandlerExits>
        <InitParams>
          <CommandName>preview</CommandName>
          <PSXParam name="com.percussion.defaultSummaryViewCtl">
            <DataLocator>
              <PSXTextLiteral id="267">
                <text>sys_Table</text>
              </PSXTextLiteral>
            </DataLocator>
          </PSXParam>
        </InitParams>
        <PSXFieldSet name="systemFieldset" repeatability="zeroOrMore" type="parent">
          <PSXField name="sys_assignees" type="system" />
          <PSXField name="sys_title" type="system" />
        </PSXFieldSet>
        <PSXUIDefinition>
          <PSXDisplayMapper fieldSetRef="systemFieldset" id="282">
            <PSXDisplayMapping>
              <FieldRef>sys_title</FieldRef>
            </PSXDisplayMapping>
          </PSXDisplayMapper>
        </PSXUIDefinition>
      </ContentEditorSystemDef>
      """;

  private static final String INSTALL_PACKAGES =
      """
      <?xml version="1.0" encoding="utf-8" ?>
      <PackageFileList>
        <PackageFileEntry>
          <packageName>perc.workflow</packageName>
          <status>PENDING</status>
        </PackageFileEntry>
        <PackageFileEntry>
          <packageName>perc.widget.jquery</packageName>
          <status>PENDING</status>
        </PackageFileEntry>
        <PackageFileEntry>
          <packageName>perc.widget.jquery</packageName>
          <status>UNINSTALL</status>
        </PackageFileEntry>
      </PackageFileList>
      """;

  private static final String INSTALL_PACKAGES_UPGRADE =
      """
      <?xml version="1.0" encoding="utf-8" ?>
      <PackageFileList>
        <PackageFileEntry>
          <packageName>perc.workflow</packageName>
          <status>PENDING</status>
        </PackageFileEntry>
        <PackageFileEntry>
          <packageName>perc.Baseline</packageName>
          <status>REVERT</status>
        </PackageFileEntry>
      </PackageFileList>
      """;

  private static final String SYS_DATABASE_FUNCTION_DEFS =
      """
      <?xml version="1.0" encoding="UTF-8"?>
      <PSXDatabaseFunctionsColl>
        <PSXDatabaseFunction standardFunctionName="LEFT">
          <PSXDatabaseFunctionDef standardFunctionName="LEFT" driver="*">
            <Body>LEFT({0}, {1})</Body>
            <Param name="source">
              <Description>Required.</Description>
            </Param>
            <Param name="length" type="number">
              <Description>Required.</Description>
            </Param>
          </PSXDatabaseFunctionDef>
          <PSXDatabaseFunctionDef standardFunctionName="LEFT" driver="oracle:thin">
            <Body>SUBSTR({0}, {1})</Body>
          </PSXDatabaseFunctionDef>
        </PSXDatabaseFunction>
      </PSXDatabaseFunctionsColl>
      """;

  private static final String VELOCITY_PROPERTIES =
      """
      # Velocity engine settings
      parser.space_gobbling = structured
      directive.if.empty_check = false
      directive.foreach.max_loops=100000
      resource.default_encoding=UTF-8
      """;

  private static final String VELOCITY_PRECOMPILE_PROPERTIES =
      """
      # Velocity precompile autocorrect
      autocorrect=true
      pattern.1 = \\\\$velocityCount
      replace.1 = \\\\$foreach.count
      """;

  private static final String VELOCITY_TOOLS =
      """
      <?xml version="1.0"?>
      <tools>
        <data key="version" type="number" value="2.0" />
        <toolbox scope="request">
          <tool key="context" class="org.apache.velocity.tools.generic.ContextTool" />
        </toolbox>
        <toolbox scope="application">
          <tool key="math" class="org.apache.velocity.tools.generic.MathTool" />
          <tool key="list" class="com.percussion.extension.PSVelocityListTool" />
        </toolbox>
      </tools>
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
        Clock.fixed(Instant.parse("2026-12-31T00:00:00Z"), ZoneOffset.UTC),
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

  private static ReadOnlyConfigDomains.Discovery merge(
      ReadOnlyConfigDomains.Discovery... discoveries) {
    List<ConfigurationCatalog.Definition> definitions = new ArrayList<>();
    Map<String, String> rawValues = new LinkedHashMap<>();
    for (ReadOnlyConfigDomains.Discovery discovery : discoveries) {
      definitions.addAll(discovery.definitions());
      rawValues.putAll(discovery.rawValues());
    }
    return new ReadOnlyConfigDomains.Discovery(definitions, rawValues);
  }

  private ReadOnlyConfigDomains.Discovery remainingDiscovery() throws Exception {
    Path contentEditor =
        write(ReadOnlyConfigDomains.SOURCE_CONTENT_EDITOR_SYSTEM_DEF_XML, CONTENT_EDITOR_SYSTEM_DEF);
    Path installPackages =
        write(ReadOnlyConfigDomains.SOURCE_INSTALL_PACKAGES_XML, INSTALL_PACKAGES);
    Path installPackagesUpgrade =
        write(
            ReadOnlyConfigDomains.SOURCE_INSTALL_PACKAGES_UPGRADE_XML,
            INSTALL_PACKAGES_UPGRADE);
    return ReadOnlyConfigDomains.discoverRemainingDeployed(
        ReadOnlyConfigDomains.RemainingDeployedConfigFiles.of(
            write(ReadOnlyConfigDomains.SOURCE_FOP_CONFIG, FOP_CONFIG),
            write(ReadOnlyConfigDomains.SOURCE_CATEGORIES_DEFAULT_XML, CATEGORIES_DEFAULT),
            write(ReadOnlyConfigDomains.SOURCE_CATEGORIES_TREE_XML, CATEGORIES_TREE),
            contentEditor,
            installPackages,
            installPackagesUpgrade,
            write(
                ReadOnlyConfigDomains.SOURCE_SYS_DATABASE_FUNCTION_DEFS_XML,
                SYS_DATABASE_FUNCTION_DEFS),
            write(ReadOnlyConfigDomains.SOURCE_VELOCITY_PROPERTIES, VELOCITY_PROPERTIES),
            write(
                ReadOnlyConfigDomains.SOURCE_VELOCITY_PRECOMPILE_PROPERTIES,
                VELOCITY_PRECOMPILE_PROPERTIES),
            write(ReadOnlyConfigDomains.SOURCE_VELOCITY_TOOLS_XML, VELOCITY_TOOLS)));
  }

  @Test
  void fopCategoriesAndContentEditorFilesAreDiscoveredReadOnlyAdmin() throws Exception {
    ReadOnlyConfigDomains.Discovery discovery = remainingDiscovery();
    ConfigurationCatalogAdaptor adaptor = adaptor(true, discovery);

    // --- fop.config (category Publishing; commented examples not enabled) ---
    ConfigurationCatalogEntry fopVersion = entry(adaptor, "fop.version");
    assertEquals("1.0", fopVersion.getCurrentValue());
    assertEquals("Publishing", fopVersion.getCategory());
    assertEquals("fop.config", fopVersion.getSourceFile());
    assertEquals(".", entry(adaptor, "fop.base").getCurrentValue());
    ConfigurationCatalogEntry sourceResolution = entry(adaptor, "fop.sourceResolution");
    assertEquals("72", sourceResolution.getCurrentValue());
    assertEquals("integer", sourceResolution.getDataType());
    assertEquals("96", entry(adaptor, "fop.targetResolution").getCurrentValue());
    assertEquals("11in", entry(adaptor, "fop.defaultPageSettings.height").getCurrentValue());
    assertEquals("8.26in", entry(adaptor, "fop.defaultPageSettings.width").getCurrentValue());
    ConfigurationCatalogEntry filterList =
        entry(adaptor, "fop.renderer.application-pdf.filterList");
    assertEquals("flate", filterList.getCurrentValue());
    assertEquals("list", filterList.getDataType());
    assertEquals(
        "arial.ttf",
        entry(adaptor, "fop.renderer.application-pdf.font.0.embedUrl").getCurrentValue());
    assertEquals(
        "arial.xml",
        entry(adaptor, "fop.renderer.application-pdf.font.0.metricsUrl").getCurrentValue());
    assertEquals(
        "Arial:normal:normal",
        entry(adaptor, "fop.renderer.application-pdf.font.0.triplets").getCurrentValue());
    assertNull(adaptor.findEntryByKey("fop.renderer.application-pdf.font.1.embedUrl"));
    assertEquals(
        "paginated",
        entry(adaptor, "fop.renderer.image-svg-xml.format.type").getCurrentValue());
    ConfigurationCatalogEntry link = entry(adaptor, "fop.renderer.image-svg-xml.link.value");
    assertEquals("true", link.getCurrentValue());
    assertEquals("boolean", link.getDataType());

    // --- Categories default.xml + legacy tree.xml (category Server) ---
    ConfigurationCatalogEntry treeUrl = entry(adaptor, "categories.default.treeUrl");
    assertEquals("../rx_resources/category/category.xml", treeUrl.getCurrentValue());
    assertEquals("Server", treeUrl.getCategory());
    assertEquals("default.xml", treeUrl.getSourceFile());
    ConfigurationCatalogEntry treeLabel = entry(adaptor, "categories.tree.label");
    assertEquals("Categories", treeLabel.getCurrentValue());
    assertEquals("tree.xml", treeLabel.getSourceFile());
    assertEquals("3", entry(adaptor, "categories.tree.nodeCount").getCurrentValue());
    assertEquals("generic", entry(adaptor, "categories.tree.node.0.id").getCurrentValue());
    assertEquals("Aaaa", entry(adaptor, "categories.tree.node.1.label").getCurrentValue());
    assertEquals("yes", entry(adaptor, "categories.tree.node.2.selectable").getCurrentValue());

    // --- ContentEditorSystemDef.xml (bounded semantic discovery, category Server) ---
    ConfigurationCatalogEntry cacheTimeout = entry(adaptor, "contentEditorSystemDef.cacheTimeout");
    assertEquals("15", cacheTimeout.getCurrentValue());
    assertEquals("integer", cacheTimeout.getDataType());
    assertEquals(
        "systemFieldset",
        entry(adaptor, "contentEditorSystemDef.fieldSet.name").getCurrentValue());
    assertEquals("2", entry(adaptor, "contentEditorSystemDef.fieldSet.fieldCount").getCurrentValue());
    ConfigurationCatalogEntry fields =
        entry(adaptor, "contentEditorSystemDef.fieldSet.fields");
    assertEquals("sys_assignees,sys_title", fields.getCurrentValue());
    assertEquals("list", fields.getDataType());
    assertEquals(
        "systemCredential",
        entry(adaptor, "contentEditorSystemDef.systemLocator.backend.0.alias").getCurrentValue());
    assertEquals(
        "jdbc/system",
        entry(adaptor, "contentEditorSystemDef.systemLocator.backend.0.datasource")
            .getCurrentValue());
    ConfigurationCatalogEntry backendPwd =
        entry(adaptor, "contentEditorSystemDef.systemLocator.backend.0.password");
    assertTrue(backendPwd.getSecret());
    assertEquals("********", backendPwd.getCurrentValue());
    assertEquals(
        "RXLOOKUP",
        entry(adaptor, "contentEditorSystemDef.systemLocator.tableRef.RXLOOKUP.name")
            .getCurrentValue());
    assertEquals(
        "CONTENTSTATUS",
        entry(adaptor, "contentEditorSystemDef.systemLocator.tableRef.CONTENTSTATUS.name")
            .getCurrentValue());
    assertEquals(
        "CONTENTSTATUS",
        entry(adaptor, "contentEditorSystemDef.systemLocator.tableRef.CONTENTSTATUS-2.name")
            .getCurrentValue());
    assertEquals(
        "file:../sys_resources/stylesheets/activeEdit.xsl,"
            + "file:../sys_resources/stylesheets/contentEdit.xsl",
        entry(adaptor, "contentEditorSystemDef.commandHandler.preview.stylesheets")
            .getCurrentValue());
    assertEquals(
        "relate,clone",
        entry(adaptor, "contentEditorSystemDef.applicationFlow.handlers").getCurrentValue());
    assertEquals(
        "Java/global/percussion/generic/sys_MakeIntLink",
        entry(adaptor, "contentEditorSystemDef.sectionLink.ComponentLookupURL.extension")
            .getCurrentValue());
    assertEquals(
        "../sys_ComponentSupport/componentsupport.xml",
        entry(adaptor, "contentEditorSystemDef.sectionLink.ComponentLookupURL.target")
            .getCurrentValue());
    assertEquals(
        "Java/global/percussion/communities/sys_commAuthenticateUser",
        entry(adaptor, "contentEditorSystemDef.exits.preview.input").getCurrentValue());
    assertEquals(
        "sys_Table",
        entry(
                adaptor,
                "contentEditorSystemDef.initParams.preview.com.percussion.defaultSummaryViewCtl")
            .getCurrentValue());
    assertEquals(
        "systemFieldset",
        entry(adaptor, "contentEditorSystemDef.displayMapper.fieldSetRef").getCurrentValue());
    assertEquals(
        "1", entry(adaptor, "contentEditorSystemDef.displayMapper.mappingCount").getCurrentValue());
    assertEquals(
        "sys_title",
        entry(adaptor, "contentEditorSystemDef.displayMapper.fields").getCurrentValue());

    // Every discovered entry is read-only Admin; the raw backend password never leaks.
    List<String> sources =
        List.of(
            ReadOnlyConfigDomains.SOURCE_FOP_CONFIG,
            ReadOnlyConfigDomains.SOURCE_CATEGORIES_DEFAULT_XML,
            ReadOnlyConfigDomains.SOURCE_CATEGORIES_TREE_XML,
            ReadOnlyConfigDomains.SOURCE_CONTENT_EDITOR_SYSTEM_DEF_XML,
            ReadOnlyConfigDomains.SOURCE_INSTALL_PACKAGES_XML,
            ReadOnlyConfigDomains.SOURCE_INSTALL_PACKAGES_UPGRADE_XML,
            ReadOnlyConfigDomains.SOURCE_SYS_DATABASE_FUNCTION_DEFS_XML,
            ReadOnlyConfigDomains.SOURCE_VELOCITY_PROPERTIES,
            ReadOnlyConfigDomains.SOURCE_VELOCITY_PRECOMPILE_PROPERTIES,
            ReadOnlyConfigDomains.SOURCE_VELOCITY_TOOLS_XML);
    for (ConfigurationCatalogEntry e : adaptor.listEntries(null, null, null)) {
      if (sources.contains(e.getSourceFile())) {
        assertTrue(e.getReadOnly(), e.getKey());
        assertEquals("ADMIN", e.getVisibility(), e.getKey());
        assertNoFieldContains(e, RAW_BACKEND_PASSWORD);
      }
    }
    for (ConfigurationCatalogEntry e : adaptor.exportEntries(null, null, null).getEntries()) {
      assertNoFieldContains(e, RAW_BACKEND_PASSWORD);
    }
  }

  @Test
  void installerPackagesDatabaseFunctionsAndVelocityAreDiscoveredReadOnlyAdmin() throws Exception {
    ReadOnlyConfigDomains.Discovery discovery = remainingDiscovery();
    ConfigurationCatalogAdaptor adaptor = adaptor(true, discovery);

    // --- InstallPackages.xml + deployed InstallPackages.upgrade.xml ---
    ConfigurationCatalogEntry count = entry(adaptor, "installPackages.entryCount");
    assertEquals("3", count.getCurrentValue());
    assertEquals("integer", count.getDataType());
    assertEquals("Server", count.getCategory());
    assertEquals("InstallPackages.xml", count.getSourceFile());
    assertEquals(
        "PENDING",
        entry(adaptor, "installPackages.entry.perc.workflow.status").getCurrentValue());
    ConfigurationCatalogEntry jquery =
        entry(adaptor, "installPackages.entry.perc.widget.jquery.status");
    assertEquals("PENDING", jquery.getCurrentValue());
    ConfigurationCatalogEntry jqueryDuplicate =
        entry(adaptor, "installPackages.entry.perc.widget.jquery-2.status");
    assertEquals("UNINSTALL", jqueryDuplicate.getCurrentValue());
    assertEquals("InstallPackages.xml", jqueryDuplicate.getSourceFile());
    assertEquals(
        "PENDING",
        entry(adaptor, "installPackagesUpgrade.entry.perc.workflow.status").getCurrentValue());
    assertEquals(
        "REVERT",
        entry(adaptor, "installPackagesUpgrade.entry.perc.Baseline.status").getCurrentValue());
    assertEquals(
        "InstallPackages.upgrade.xml",
        entry(adaptor, "installPackagesUpgrade.entryCount").getSourceFile());

    // --- sys_DatabaseFunctionDefs.xml (category Datasources; "*" keyed "any") ---
    ConfigurationCatalogEntry drivers = entry(adaptor, "sysDatabaseFunction.LEFT.drivers");
    assertEquals("*,oracle:thin", drivers.getCurrentValue());
    assertEquals("list", drivers.getDataType());
    assertEquals("Datasources", drivers.getCategory());
    assertEquals("sys_DatabaseFunctionDefs.xml", drivers.getSourceFile());
    ConfigurationCatalogEntry anyBody = entry(adaptor, "sysDatabaseFunction.LEFT.any.body");
    assertEquals("LEFT({0}, {1})", anyBody.getCurrentValue());
    assertEquals("Datasources", anyBody.getCategory());
    assertEquals(
        "source,length",
        entry(adaptor, "sysDatabaseFunction.LEFT.any.params").getCurrentValue());
    assertEquals(
        "SUBSTR({0}, {1})",
        entry(adaptor, "sysDatabaseFunction.LEFT.oracle-thin.body").getCurrentValue());
    assertNull(adaptor.findEntryByKey("sysDatabaseFunction.LEFT.oracle-thin.params"));

    // --- Velocity live properties + tools.xml (category Server) ---
    ConfigurationCatalogEntry spaceGobbling = entry(adaptor, "velocity.parser.space_gobbling");
    assertEquals("structured", spaceGobbling.getCurrentValue());
    assertEquals("Server", spaceGobbling.getCategory());
    assertEquals("velocity.properties", spaceGobbling.getSourceFile());
    assertEquals(
        "false", entry(adaptor, "velocity.directive.if.empty_check").getCurrentValue());
    ConfigurationCatalogEntry maxLoops = entry(adaptor, "velocity.directive.foreach.max_loops");
    assertEquals("100000", maxLoops.getCurrentValue());
    assertEquals("integer", maxLoops.getDataType());
    assertEquals("UTF-8", entry(adaptor, "velocity.resource.default_encoding").getCurrentValue());
    assertEquals(
        "true", entry(adaptor, "velocityPrecompile.autocorrect").getCurrentValue());
    assertEquals(
        "velocity-precompile.properties",
        entry(adaptor, "velocityPrecompile.autocorrect").getSourceFile());
    ConfigurationCatalogEntry pattern = entry(adaptor, "velocityPrecompile.pattern.1");
    assertTrue(pattern.getCurrentValue().contains("$velocityCount"));
    ConfigurationCatalogEntry toolsVersion = entry(adaptor, "velocityTools.data.version");
    assertEquals("2.0", toolsVersion.getCurrentValue());
    assertEquals("tools.xml", toolsVersion.getSourceFile());
    assertEquals(
        "org.apache.velocity.tools.generic.ContextTool",
        entry(adaptor, "velocityTools.request.context.class").getCurrentValue());
    ConfigurationCatalogEntry listTool =
        entry(adaptor, "velocityTools.application.list.class");
    assertEquals("com.percussion.extension.PSVelocityListTool", listTool.getCurrentValue());
    assertEquals("Server", listTool.getCategory());
  }

  @Test
  void combinedDomainsHideFromDesignerRejectWritesAndDegradeWhenMissingOrMalformed()
      throws Exception {
    ReadOnlyConfigDomains.Discovery discovery = remainingDiscovery();
    ConfigurationCatalogAdaptor adaptor = adaptor(true, discovery);
    List<String> sampleKeys =
        List.of(
            "fop.sourceResolution",
            "fop.renderer.application-pdf.filterList",
            "categories.default.treeUrl",
            "contentEditorSystemDef.cacheTimeout",
            "contentEditorSystemDef.systemLocator.backend.0.alias",
            "installPackages.entry.perc.workflow.status",
            "sysDatabaseFunction.LEFT.any.body",
            "velocity.parser.space_gobbling",
            "velocityPrecompile.autocorrect",
            "velocityTools.application.list.class");
    for (String key : sampleKeys) {
      assertNotNull(adaptor.findEntryByKey(key), key);
    }

    // Non-Admin callers never see the remaining deployed domains.
    ConfigurationCatalogAdaptor designer = adaptor(false, discovery);
    for (String key : sampleKeys) {
      assertNull(designer.findEntryByKey(key), key);
    }

    // Writes and rollbacks against read-only keys return 405 and change nothing.
    for (String key : sampleKeys) {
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
    assertEquals(
        "72", entry(adaptor, "fop.sourceResolution").getCurrentValue());

    // Import: a differing read-only value is INVALID in the dry-run diff and never applied.
    ConfigurationCatalogImportRequest importRequest =
        new ConfigurationCatalogImportRequest("1", null, true, null);
    ConfigurationCatalogEntry tampered = new ConfigurationCatalogEntry();
    tampered.setKey("fop.sourceResolution");
    tampered.setCurrentValue("150");
    importRequest.setEntries(List.of(tampered));
    var importResult = adaptor.importEntries(importRequest);
    assertTrue(importResult.getDryRun());
    assertFalse(importResult.getApplied());
    assertEquals(1, importResult.getInvalidCount());
    assertEquals(0, importResult.getAppliedCount());
    assertTrue(
        importResult.getRows().get(0).getValidationError().contains("read-only"),
        importResult.getRows().get(0).getValidationError());

    // Every file absent: empty discovery, no exception.
    assertTrue(
        ReadOnlyConfigDomains.discoverRemainingDeployed(
                ReadOnlyConfigDomains.RemainingDeployedConfigFiles.none())
            .definitions()
            .isEmpty());

    // Malformed and entity-bearing XML files contribute no entries and never throw.
    String xxe =
        "<?xml version=\"1.0\"?><!DOCTYPE foo [<!ENTITY xxe SYSTEM "
            + "\"file:///etc/passwd\">]><fop version=\"1.0\"><base>&xxe;</base></fop>";
    ReadOnlyConfigDomains.Discovery malformed =
        ReadOnlyConfigDomains.discoverRemainingDeployed(
            ReadOnlyConfigDomains.RemainingDeployedConfigFiles.of(
                write("malformed-fop.config", xxe),
                write("malformed-default.xml", "<CategoryConfig>"),
                write("malformed-tree.xml", "<Tree label=\"Categories\">"),
                write("malformed-cedef.xml", "<ContentEditorSystemDef>"),
                write("malformed-ip.xml", "<PackageFileList>"),
                write("malformed-ipu.xml", "<PackageFileList>"),
                write("malformed-db.xml", "<PSXDatabaseFunctionsColl>"),
                null,
                null,
                write("malformed-tools.xml", "<tools>")));
    assertTrue(
        malformed.definitions().isEmpty(),
        "malformed/XXE XML files must contribute no entries");
  }

  @Test
  void underResolvesDeployedLayoutsPortablyAndBoundsCategoryNodes() throws Exception {
    Path installRoot = tempDir.resolve("install");
    Path rxConfig = installRoot.resolve("rxconfig");
    Path serverConfig = rxConfig.resolve("Server");
    Files.createDirectories(serverConfig.resolve("ContentEditors"));
    Files.createDirectories(rxConfig.resolve("Categories"));
    Files.createDirectories(rxConfig.resolve("Installer"));
    Files.createDirectories(installRoot.resolve("web_resources").resolve("categories"));
    Path webappConfig =
        installRoot
            .resolve("jetty")
            .resolve("base")
            .resolve("webapps")
            .resolve("Rhythmyx")
            .resolve("WEB-INF")
            .resolve("config")
            .resolve("velocity");
    Files.createDirectories(webappConfig);

    Files.writeString(serverConfig.resolve("fop.config"), FOP_CONFIG);
    Files.writeString(rxConfig.resolve("Categories").resolve("default.xml"), CATEGORIES_DEFAULT);
    StringBuilder boundedTree = new StringBuilder("<Tree label=\"Categories\">\n");
    for (int i = 0; i < 105; i++) {
      boundedTree.append("  <Node id=\"n").append(i).append("\" label=\"Node ").append(i)
          .append("\" />\n");
    }
    boundedTree.append("</Tree>\n");
    Files.writeString(
        installRoot.resolve("web_resources").resolve("categories").resolve("tree.xml"),
        boundedTree.toString());
    Files.writeString(
        serverConfig.resolve("ContentEditors").resolve("ContentEditorSystemDef.xml"),
        CONTENT_EDITOR_SYSTEM_DEF);
    Files.writeString(
        rxConfig.resolve("Installer").resolve("InstallPackages.xml"), INSTALL_PACKAGES);
    Files.writeString(
        rxConfig.resolve("Installer").resolve("InstallPackages.upgrade.xml"),
        INSTALL_PACKAGES_UPGRADE);
    Files.writeString(
        serverConfig.resolve("sys_DatabaseFunctionDefs.xml"), SYS_DATABASE_FUNCTION_DEFS);
    Files.writeString(serverConfig.resolve("velocity.properties"), VELOCITY_PROPERTIES);
    Files.writeString(
        serverConfig.resolve("velocity-precompile.properties"),
        VELOCITY_PRECOMPILE_PROPERTIES);
    Files.writeString(webappConfig.resolve("tools.xml"), VELOCITY_TOOLS);

    ReadOnlyConfigDomains.RemainingDeployedConfigFiles files =
        ReadOnlyConfigDomains.RemainingDeployedConfigFiles.under(installRoot);
    ReadOnlyConfigDomains.Discovery discovery =
        ReadOnlyConfigDomains.discoverRemainingDeployed(files);

    List<String> sampleKeys =
        List.of(
            "fop.sourceResolution",
            "fop.renderer.application-pdf.filterList",
            "categories.default.treeUrl",
            "categories.tree.nodeCount",
            "contentEditorSystemDef.cacheTimeout",
            "installPackages.entryCount",
            "installPackagesUpgrade.entry.perc.Baseline.status",
            "sysDatabaseFunction.LEFT.any.body",
            "velocity.parser.space_gobbling",
            "velocityPrecompile.autocorrect",
            "velocityTools.application.list.class");
    for (String key : sampleKeys) {
      assertTrue(
          discovery.definitions().stream().anyMatch(d -> key.equals(d.key())),
          "missing discovered key: " + key);
    }
    // Bounded node detail: the full count is reported, but only 100 nodes are surfaced.
    assertTrue(
        discovery.definitions().stream()
            .anyMatch(
                d -> "categories.tree.nodeCount".equals(d.key()) && "105".equals(
                    discovery.rawValues().get(d.key()))));
    assertTrue(
        discovery.definitions().stream()
            .anyMatch(d -> "categories.tree.node.99.id".equals(d.key())));
    assertTrue(
        discovery.definitions().stream()
            .noneMatch(d -> "categories.tree.node.100.id".equals(d.key())));
  }
}
