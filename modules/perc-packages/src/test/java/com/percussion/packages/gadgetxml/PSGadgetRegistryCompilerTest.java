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

package com.percussion.packages.gadgetxml;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.packages.manifest.PSComponentPackageManifest;
import com.percussion.packages.manifest.PSComponentPackageManifestIo;
import com.percussion.packages.manifest.PSComponentPackageManifestValidator;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Unit + golden parity tests for GadgetRegistry.xml → modern gadget catalog / component packages
 * (#2771 / ADR-004 Phase 3).
 */
class PSGadgetRegistryCompilerTest {

  private static final String FIXTURE_REGISTRY = "/gadgetxml/GadgetRegistry.xml";
  private static final String GOLDEN_WELCOME =
      "/gadgetxml/golden/cm1_welcome_gadget.component-package.json";
  private static final String GOLDEN_BLOGS =
      "/gadgetxml/golden/PercBlogsGadget.component-package.json";
  private static final String GOLDEN_ASSETS_BY_STATUS =
      "/gadgetxml/golden/PercAssetStatusGadget.component-package.json";
  private static final String GOLDEN_BULK_UPLOAD =
      "/gadgetxml/golden/perc_bulk_file_upload_gadget.component-package.json";
  private static final String GOLDEN_COMMENTS =
      "/gadgetxml/golden/perc_comments_gadget.component-package.json";
  private static final String GOLDEN_COOKIE_CONSENT =
      "/gadgetxml/golden/perc_cookie_consent_gadget.component-package.json";
  private static final String GOLDEN_FORMS_TRACKER =
      "/gadgetxml/golden/PercFormTrackerGadget.component-package.json";
  private static final String GOLDEN_GLOBAL_VARIABLES =
      "/gadgetxml/golden/PercGlobalVariablesGadget.component-package.json";
  private static final String GOLDEN_GOOGLE_SETUP =
      "/gadgetxml/golden/perc_google_setup_gadget.component-package.json";
  private static final String GOLDEN_IFRAME =
      "/gadgetxml/golden/perc_iframe_gadget.component-package.json";
  private static final String GOLDEN_PAGES_BY_STATUS =
      "/gadgetxml/golden/perc_workflow_status_gadget.component-package.json";
  private static final String GOLDEN_PROCESS_MONITOR =
      "/gadgetxml/golden/PercProcessorMonitorGadget.component-package.json";
  private static final String GOLDEN_REPORTS =
      "/gadgetxml/golden/perc_reports_gadget.component-package.json";
  private static final String GOLDEN_SEO_AUDIT =
      "/gadgetxml/golden/perc_seo_gadget.component-package.json";
  private static final String GOLDEN_SITEWIDE_FRAMEWORK =
      "/gadgetxml/golden/PercSiteFrameworkGadget.component-package.json";
  private static final String GOLDEN_TRAFFIC =
      "/gadgetxml/golden/perc_traffic_gadget.component-package.json";
  private static final String GOLDEN_WHATS_WORKING =
      "/gadgetxml/golden/perc_effectiveness_gadget.component-package.json";
  private static final String GOLDEN_ACTIVITY =
      "/gadgetxml/golden/perc_activity_gadget.component-package.json";
  private static final String GOLDEN_SITEIMPROVE =
      "/gadgetxml/golden/perc_site_improve_gadget.component-package.json";
  private static final String GOLDEN_MEMBERSHIP =
      "/gadgetxml/golden/perc_membership_gadget.component-package.json";
  private static final String GOLDEN_WIDGET_CONFIGURATION =
      "/gadgetxml/golden/PercWidgetConfigGadget.component-package.json";
  private static final String GOLDEN_CATALOG = "/gadgetxml/golden/gadget-catalog.json";
  private static final String PRODUCT_VERSION = "8.2.0";

  @TempDir Path tempDir;

  @Test
  void parseProductRegistry_populatesGroupsAndEntries() throws Exception {
    PSGadgetRegistryModel model = parseClasspath(FIXTURE_REGISTRY, "GadgetRegistry.xml");

    assertEquals(21, model.getGadgets().size(), "product registry has 21 gadgets");
    assertEquals("Percussion", model.toNameGroupMap().get("Welcome"));
    assertEquals("Deprecated", model.toNameGroupMap().get("Activity"));
    assertFalse(model.toNameGroupMap().containsKey("Redirect Management"));

    PSGadgetRegistryEntry welcome = model.findByName("Welcome");
    assertNotNull(welcome);
    assertEquals("cm1_welcome_gadget", welcome.gadgetId());
    assertEquals("/cm/gadgets/repository/cm1_welcome_gadget", welcome.getBaseUri());
    assertEquals("perc_welcome_gadget.xml", welcome.getLegacyDefinitionFile());
    assertFalse(welcome.isDeprecated());

    PSGadgetRegistryEntry activity = model.findById("perc_activity_gadget");
    assertNotNull(activity);
    assertTrue(activity.isDeprecated());
  }

  @Test
  void compileWelcome_matchesGoldenManifest() throws Exception {
    PSGadgetRegistryModel model = parseClasspath(FIXTURE_REGISTRY, "GadgetRegistry.xml");
    PSGadgetRegistryCompileResult result =
        PSGadgetRegistryCompiler.compile(model, PRODUCT_VERSION);

    PSComponentPackageManifest welcome = result.getGadgetPackage("cm1_welcome_gadget");
    assertNotNull(welcome, "Welcome gadget package must be present");
    PSComponentPackageManifestValidator.validate(welcome);

    String expectedJson = readClasspath(GOLDEN_WELCOME);
    PSComponentPackageManifest golden = PSComponentPackageManifestIo.parse(expectedJson);
    PSComponentPackageManifest reparsed =
        PSComponentPackageManifestIo.parse(PSComponentPackageManifestIo.toJson(welcome));

    assertEquals(golden.getSchemaVersion(), reparsed.getSchemaVersion());
    assertEquals(golden.getId(), reparsed.getId());
    assertEquals(golden.getName(), reparsed.getName());
    assertEquals(golden.getVersion(), reparsed.getVersion());
    assertEquals(golden.getDescription(), reparsed.getDescription());
    assertEquals(golden.getPublisher(), reparsed.getPublisher());
    assertEquals(golden.getCatalog(), reparsed.getCatalog());
    assertEquals(golden.getResources(), reparsed.getResources());
    assertEquals(
        PSComponentPackageManifestIo.parse(expectedJson),
        reparsed,
        "compiled Welcome gadget package must equal golden fixture");
  }

  @Test
  void compileBlogs_matchesGoldenManifest() throws Exception {
    PSGadgetRegistryModel model = parseClasspath(FIXTURE_REGISTRY, "GadgetRegistry.xml");
    PSGadgetRegistryCompileResult result =
        PSGadgetRegistryCompiler.compile(model, PRODUCT_VERSION);

    // Second migration vertical (issue #7645 / parent #2626): the Blogs kind
    // exercises the Perc*-cased id path (cf. cm1_* Welcome golden) — id from
    // the baseuri leaf, non-deprecated palette visibility, host-ref target.
    PSComponentPackageManifest blogs = result.getGadgetPackage("PercBlogsGadget");
    assertNotNull(blogs, "Blogs gadget package must be present");
    PSComponentPackageManifestValidator.validate(blogs);
    assertEquals(Boolean.TRUE, blogs.getCatalog().getPaletteVisible());

    String expectedJson = readClasspath(GOLDEN_BLOGS);
    PSComponentPackageManifest golden = PSComponentPackageManifestIo.parse(expectedJson);
    PSComponentPackageManifest reparsed =
        PSComponentPackageManifestIo.parse(PSComponentPackageManifestIo.toJson(blogs));

    assertEquals(golden.getSchemaVersion(), reparsed.getSchemaVersion());
    assertEquals(golden.getId(), reparsed.getId());
    assertEquals(golden.getName(), reparsed.getName());
    assertEquals(golden.getVersion(), reparsed.getVersion());
    assertEquals(golden.getDescription(), reparsed.getDescription());
    assertEquals(golden.getPublisher(), reparsed.getPublisher());
    assertEquals(golden.getCatalog(), reparsed.getCatalog());
    assertEquals(golden.getResources(), reparsed.getResources());
    assertEquals(
        PSComponentPackageManifestIo.parse(expectedJson),
        reparsed,
        "compiled Blogs gadget package must equal golden fixture");
  }

  @Test
  void compileAssetsByStatus_matchesGoldenManifest() throws Exception {
    PSGadgetRegistryModel model = parseClasspath(FIXTURE_REGISTRY, "GadgetRegistry.xml");
    PSGadgetRegistryCompileResult result =
        PSGadgetRegistryCompiler.compile(model, PRODUCT_VERSION);

    // Third migration vertical (issue #7659 / parent #2626): the Assets By
    // Status kind — the inventory-order head of the Percussion group (cf.
    // Welcome `cm1_*` and Blogs `Perc*` goldens). Same generic compile:
    // id from the baseuri leaf, group as catalog category, non-deprecated
    // palette visibility, host-ref target.
    PSComponentPackageManifest assetsByStatus =
        result.getGadgetPackage("PercAssetStatusGadget");
    assertNotNull(assetsByStatus, "Assets By Status gadget package must be present");
    PSComponentPackageManifestValidator.validate(assetsByStatus);
    assertEquals(Boolean.TRUE, assetsByStatus.getCatalog().getPaletteVisible());

    String expectedJson = readClasspath(GOLDEN_ASSETS_BY_STATUS);
    PSComponentPackageManifest golden = PSComponentPackageManifestIo.parse(expectedJson);
    PSComponentPackageManifest reparsed =
        PSComponentPackageManifestIo.parse(PSComponentPackageManifestIo.toJson(assetsByStatus));

    assertEquals(golden.getSchemaVersion(), reparsed.getSchemaVersion());
    assertEquals(golden.getId(), reparsed.getId());
    assertEquals(golden.getName(), reparsed.getName());
    assertEquals(golden.getVersion(), reparsed.getVersion());
    assertEquals(golden.getDescription(), reparsed.getDescription());
    assertEquals(golden.getPublisher(), reparsed.getPublisher());
    assertEquals(golden.getCatalog(), reparsed.getCatalog());
    assertEquals(golden.getResources(), reparsed.getResources());
    assertEquals(
        PSComponentPackageManifestIo.parse(expectedJson),
        reparsed,
        "compiled Assets By Status gadget package must equal golden fixture");
  }

  @Test
  void compileBulkUpload_matchesGoldenManifest() throws Exception {
    PSGadgetRegistryModel model = parseClasspath(FIXTURE_REGISTRY, "GadgetRegistry.xml");
    PSGadgetRegistryCompileResult result =
        PSGadgetRegistryCompiler.compile(model, PRODUCT_VERSION);

    // Fourth migration vertical (issue #7690 / parent #2626): the Bulk Upload
    // kind — first `lowercase_with_underscores` id in the golden set (cf.
    // Welcome `cm1_*`, Blogs/Assets `Perc*`). Same generic compile: id from
    // the baseuri leaf, group as catalog category, non-deprecated palette
    // visibility, host-ref target.
    PSComponentPackageManifest bulkUpload =
        result.getGadgetPackage("perc_bulk_file_upload_gadget");
    assertNotNull(bulkUpload, "Bulk Upload gadget package must be present");
    PSComponentPackageManifestValidator.validate(bulkUpload);
    assertEquals(Boolean.TRUE, bulkUpload.getCatalog().getPaletteVisible());

    String expectedJson = readClasspath(GOLDEN_BULK_UPLOAD);
    PSComponentPackageManifest golden = PSComponentPackageManifestIo.parse(expectedJson);
    PSComponentPackageManifest reparsed =
        PSComponentPackageManifestIo.parse(PSComponentPackageManifestIo.toJson(bulkUpload));

    assertEquals(golden.getSchemaVersion(), reparsed.getSchemaVersion());
    assertEquals(golden.getId(), reparsed.getId());
    assertEquals(golden.getName(), reparsed.getName());
    assertEquals(golden.getVersion(), reparsed.getVersion());
    assertEquals(golden.getDescription(), reparsed.getDescription());
    assertEquals(golden.getPublisher(), reparsed.getPublisher());
    assertEquals(golden.getCatalog(), reparsed.getCatalog());
    assertEquals(golden.getResources(), reparsed.getResources());
    assertEquals(
        PSComponentPackageManifestIo.parse(expectedJson),
        reparsed,
        "compiled Bulk Upload gadget package must equal golden fixture");
  }

  @Test
  void compileComments_matchesGoldenManifest() throws Exception {
    PSGadgetRegistryModel model = parseClasspath(FIXTURE_REGISTRY, "GadgetRegistry.xml");
    PSGadgetRegistryCompileResult result =
        PSGadgetRegistryCompiler.compile(model, PRODUCT_VERSION);

    // Fifth migration vertical (issue #7692 / parent #2626): the Comments
    // kind — next non-deprecated Percussion-group entry in registry order
    // after Bulk Upload (cf. Welcome `cm1_*`, Blogs/Assets `Perc*`, Bulk
    // Upload first `lowercase_with_underscores`). Same generic compile: id
    // from the baseuri leaf, group as catalog category, non-deprecated
    // palette visibility, host-ref target.
    PSComponentPackageManifest comments =
        result.getGadgetPackage("perc_comments_gadget");
    assertNotNull(comments, "Comments gadget package must be present");
    PSComponentPackageManifestValidator.validate(comments);
    assertEquals(Boolean.TRUE, comments.getCatalog().getPaletteVisible());

    String expectedJson = readClasspath(GOLDEN_COMMENTS);
    PSComponentPackageManifest golden = PSComponentPackageManifestIo.parse(expectedJson);
    PSComponentPackageManifest reparsed =
        PSComponentPackageManifestIo.parse(PSComponentPackageManifestIo.toJson(comments));

    assertEquals(golden.getSchemaVersion(), reparsed.getSchemaVersion());
    assertEquals(golden.getId(), reparsed.getId());
    assertEquals(golden.getName(), reparsed.getName());
    assertEquals(golden.getVersion(), reparsed.getVersion());
    assertEquals(golden.getDescription(), reparsed.getDescription());
    assertEquals(golden.getPublisher(), reparsed.getPublisher());
    assertEquals(golden.getCatalog(), reparsed.getCatalog());
    assertEquals(golden.getResources(), reparsed.getResources());
    assertEquals(
        PSComponentPackageManifestIo.parse(expectedJson),
        reparsed,
        "compiled Comments gadget package must equal golden fixture");
  }

  @Test
  void compileCookieConsent_matchesGoldenManifest() throws Exception {
    PSGadgetRegistryModel model = parseClasspath(FIXTURE_REGISTRY, "GadgetRegistry.xml");
    PSGadgetRegistryCompileResult result =
        PSGadgetRegistryCompiler.compile(model, PRODUCT_VERSION);

    // Sixth migration vertical (issue #7693 / parent #2626): the Cookie
    // Consent kind — next non-deprecated Percussion-group entry in registry
    // order after Comments (cf. Welcome `cm1_*`, Blogs/Assets `Perc*`, Bulk
    // Upload/Comments `lowercase_with_underscores`). Same generic compile:
    // id from the baseuri leaf, group as catalog category, non-deprecated
    // palette visibility, host-ref target.
    PSComponentPackageManifest cookieConsent =
        result.getGadgetPackage("perc_cookie_consent_gadget");
    assertNotNull(cookieConsent, "Cookie Consent gadget package must be present");
    PSComponentPackageManifestValidator.validate(cookieConsent);
    assertEquals(Boolean.TRUE, cookieConsent.getCatalog().getPaletteVisible());

    String expectedJson = readClasspath(GOLDEN_COOKIE_CONSENT);
    PSComponentPackageManifest golden = PSComponentPackageManifestIo.parse(expectedJson);
    PSComponentPackageManifest reparsed =
        PSComponentPackageManifestIo.parse(PSComponentPackageManifestIo.toJson(cookieConsent));

    assertEquals(golden.getSchemaVersion(), reparsed.getSchemaVersion());
    assertEquals(golden.getId(), reparsed.getId());
    assertEquals(golden.getName(), reparsed.getName());
    assertEquals(golden.getVersion(), reparsed.getVersion());
    assertEquals(golden.getDescription(), reparsed.getDescription());
    assertEquals(golden.getPublisher(), reparsed.getPublisher());
    assertEquals(golden.getCatalog(), reparsed.getCatalog());
    assertEquals(golden.getResources(), reparsed.getResources());
    assertEquals(
        PSComponentPackageManifestIo.parse(expectedJson),
        reparsed,
        "compiled Cookie Consent gadget package must equal golden fixture");
  }

  @Test
  void compileFormsTracker_matchesGoldenManifest() throws Exception {
    PSGadgetRegistryModel model = parseClasspath(FIXTURE_REGISTRY, "GadgetRegistry.xml");
    PSGadgetRegistryCompileResult result =
        PSGadgetRegistryCompiler.compile(model, PRODUCT_VERSION);

    // Seventh migration vertical (issue #7697 / parent #2626): the Forms
    // Tracker kind — next non-deprecated Percussion-group entry in registry
    // order after Cookie Consent (cf. Welcome `cm1_*`, Blogs/Assets `Perc*`,
    // Bulk Upload/Comments/Cookie Consent `lowercase_with_underscores`).
    // Same generic compile: id from the baseuri leaf, group as catalog
    // category, non-deprecated palette visibility, host-ref target.
    PSComponentPackageManifest formsTracker =
        result.getGadgetPackage("PercFormTrackerGadget");
    assertNotNull(formsTracker, "Forms Tracker gadget package must be present");
    PSComponentPackageManifestValidator.validate(formsTracker);
    assertEquals(Boolean.TRUE, formsTracker.getCatalog().getPaletteVisible());

    String expectedJson = readClasspath(GOLDEN_FORMS_TRACKER);
    PSComponentPackageManifest golden = PSComponentPackageManifestIo.parse(expectedJson);
    PSComponentPackageManifest reparsed =
        PSComponentPackageManifestIo.parse(PSComponentPackageManifestIo.toJson(formsTracker));

    assertEquals(golden.getSchemaVersion(), reparsed.getSchemaVersion());
    assertEquals(golden.getId(), reparsed.getId());
    assertEquals(golden.getName(), reparsed.getName());
    assertEquals(golden.getVersion(), reparsed.getVersion());
    assertEquals(golden.getDescription(), reparsed.getDescription());
    assertEquals(golden.getPublisher(), reparsed.getPublisher());
    assertEquals(golden.getCatalog(), reparsed.getCatalog());
    assertEquals(golden.getResources(), reparsed.getResources());
    assertEquals(
        PSComponentPackageManifestIo.parse(expectedJson),
        reparsed,
        "compiled Forms Tracker gadget package must equal golden fixture");
  }

  @Test
  void compileGlobalVariables_matchesGoldenManifest() throws Exception {
    PSGadgetRegistryModel model = parseClasspath(FIXTURE_REGISTRY, "GadgetRegistry.xml");
    PSGadgetRegistryCompileResult result =
        PSGadgetRegistryCompiler.compile(model, PRODUCT_VERSION);

    // Eighth migration vertical (issue #7698 / parent #2626): the Global
    // Variables kind — next non-deprecated Percussion-group entry in registry
    // order after Forms Tracker (cf. Welcome `cm1_*`, Blogs/Assets/Forms
    // Tracker `Perc*`, Bulk Upload/Comments/Cookie Consent
    // `lowercase_with_underscores`). Same generic compile: id from the
    // baseuri leaf, group as catalog category, non-deprecated palette
    // visibility, host-ref target.
    PSComponentPackageManifest globalVariables =
        result.getGadgetPackage("PercGlobalVariablesGadget");
    assertNotNull(globalVariables, "Global Variables gadget package must be present");
    PSComponentPackageManifestValidator.validate(globalVariables);
    assertEquals(Boolean.TRUE, globalVariables.getCatalog().getPaletteVisible());

    String expectedJson = readClasspath(GOLDEN_GLOBAL_VARIABLES);
    PSComponentPackageManifest golden = PSComponentPackageManifestIo.parse(expectedJson);
    PSComponentPackageManifest reparsed =
        PSComponentPackageManifestIo.parse(PSComponentPackageManifestIo.toJson(globalVariables));

    assertEquals(golden.getSchemaVersion(), reparsed.getSchemaVersion());
    assertEquals(golden.getId(), reparsed.getId());
    assertEquals(golden.getName(), reparsed.getName());
    assertEquals(golden.getVersion(), reparsed.getVersion());
    assertEquals(golden.getDescription(), reparsed.getDescription());
    assertEquals(golden.getPublisher(), reparsed.getPublisher());
    assertEquals(golden.getCatalog(), reparsed.getCatalog());
    assertEquals(golden.getResources(), reparsed.getResources());
    assertEquals(
        PSComponentPackageManifestIo.parse(expectedJson),
        reparsed,
        "compiled Global Variables gadget package must equal golden fixture");
  }

  @Test
  void compileGoogleSetup_matchesGoldenManifest() throws Exception {
    PSGadgetRegistryModel model = parseClasspath(FIXTURE_REGISTRY, "GadgetRegistry.xml");
    PSGadgetRegistryCompileResult result =
        PSGadgetRegistryCompiler.compile(model, PRODUCT_VERSION);

    // Ninth migration vertical (issue #7699 / parent #2626): the Google Setup
    // kind — next non-deprecated Percussion-group entry in registry order
    // after Global Variables (cf. Welcome `cm1_*`, Blogs/Assets/Forms
    // Tracker/Global Variables `Perc*`, Bulk Upload/Comments/Cookie Consent
    // `lowercase_with_underscores`). Same generic compile: id from the
    // baseuri leaf, group as catalog category, non-deprecated palette
    // visibility, host-ref target.
    PSComponentPackageManifest googleSetup =
        result.getGadgetPackage("perc_google_setup_gadget");
    assertNotNull(googleSetup, "Google Setup gadget package must be present");
    PSComponentPackageManifestValidator.validate(googleSetup);
    assertEquals(Boolean.TRUE, googleSetup.getCatalog().getPaletteVisible());

    String expectedJson = readClasspath(GOLDEN_GOOGLE_SETUP);
    PSComponentPackageManifest golden = PSComponentPackageManifestIo.parse(expectedJson);
    PSComponentPackageManifest reparsed =
        PSComponentPackageManifestIo.parse(PSComponentPackageManifestIo.toJson(googleSetup));

    assertEquals(golden.getSchemaVersion(), reparsed.getSchemaVersion());
    assertEquals(golden.getId(), reparsed.getId());
    assertEquals(golden.getName(), reparsed.getName());
    assertEquals(golden.getVersion(), reparsed.getVersion());
    assertEquals(golden.getDescription(), reparsed.getDescription());
    assertEquals(golden.getPublisher(), reparsed.getPublisher());
    assertEquals(golden.getCatalog(), reparsed.getCatalog());
    assertEquals(golden.getResources(), reparsed.getResources());
    assertEquals(
        PSComponentPackageManifestIo.parse(expectedJson),
        reparsed,
        "compiled Google Setup gadget package must equal golden fixture");
  }

  @Test
  void compileIframe_matchesGoldenManifest() throws Exception {
    PSGadgetRegistryModel model = parseClasspath(FIXTURE_REGISTRY, "GadgetRegistry.xml");
    PSGadgetRegistryCompileResult result =
        PSGadgetRegistryCompiler.compile(model, PRODUCT_VERSION);

    // Tenth migration vertical (issue #7724 / parent #2626): the Iframe
    // kind — next non-deprecated Percussion-group entry in registry order
    // after Google Setup (cf. Welcome `cm1_*`, Blogs/Assets/Forms
    // Tracker/Global Variables `Perc*`, Bulk Upload/Comments/Cookie Consent
    // `lowercase_with_underscores`). Same generic compile: id from the
    // baseuri leaf, group as catalog category, non-deprecated palette
    // visibility, host-ref target.
    PSComponentPackageManifest iframe = result.getGadgetPackage("perc_iframe_gadget");
    assertNotNull(iframe, "Iframe gadget package must be present");
    PSComponentPackageManifestValidator.validate(iframe);
    assertEquals(Boolean.TRUE, iframe.getCatalog().getPaletteVisible());

    String expectedJson = readClasspath(GOLDEN_IFRAME);
    PSComponentPackageManifest golden = PSComponentPackageManifestIo.parse(expectedJson);
    PSComponentPackageManifest reparsed =
        PSComponentPackageManifestIo.parse(PSComponentPackageManifestIo.toJson(iframe));

    assertEquals(golden.getSchemaVersion(), reparsed.getSchemaVersion());
    assertEquals(golden.getId(), reparsed.getId());
    assertEquals(golden.getName(), reparsed.getName());
    assertEquals(golden.getVersion(), reparsed.getVersion());
    assertEquals(golden.getDescription(), reparsed.getDescription());
    assertEquals(golden.getPublisher(), reparsed.getPublisher());
    assertEquals(golden.getCatalog(), reparsed.getCatalog());
    assertEquals(golden.getResources(), reparsed.getResources());
    assertEquals(
        PSComponentPackageManifestIo.parse(expectedJson),
        reparsed,
        "compiled Iframe gadget package must equal golden fixture");
  }

  @Test
  void compilePagesByStatus_matchesGoldenManifest() throws Exception {
    PSGadgetRegistryModel model = parseClasspath(FIXTURE_REGISTRY, "GadgetRegistry.xml");
    PSGadgetRegistryCompileResult result =
        PSGadgetRegistryCompiler.compile(model, PRODUCT_VERSION);

    // Eleventh migration vertical (issue #7755 / parent #2626): the Pages By
    // Status kind — next non-deprecated Percussion-group entry in registry
    // order after Iframe (cf. Welcome `cm1_*`, Blogs/Assets/Forms
    // Tracker/Global Variables `Perc*`, Bulk Upload/Comments/Cookie Consent
    // `lowercase_with_underscores`). Same generic compile: id from the
    // baseuri leaf, group as catalog category, non-deprecated palette
    // visibility, host-ref target.
    PSComponentPackageManifest pagesByStatus =
        result.getGadgetPackage("perc_workflow_status_gadget");
    assertNotNull(pagesByStatus, "Pages By Status gadget package must be present");
    PSComponentPackageManifestValidator.validate(pagesByStatus);
    assertEquals(Boolean.TRUE, pagesByStatus.getCatalog().getPaletteVisible());

    String expectedJson = readClasspath(GOLDEN_PAGES_BY_STATUS);
    PSComponentPackageManifest golden = PSComponentPackageManifestIo.parse(expectedJson);
    PSComponentPackageManifest reparsed =
        PSComponentPackageManifestIo.parse(
            PSComponentPackageManifestIo.toJson(pagesByStatus));

    assertEquals(golden.getSchemaVersion(), reparsed.getSchemaVersion());
    assertEquals(golden.getId(), reparsed.getId());
    assertEquals(golden.getName(), reparsed.getName());
    assertEquals(golden.getVersion(), reparsed.getVersion());
    assertEquals(golden.getDescription(), reparsed.getDescription());
    assertEquals(golden.getPublisher(), reparsed.getPublisher());
    assertEquals(golden.getCatalog(), reparsed.getCatalog());
    assertEquals(golden.getResources(), reparsed.getResources());
    assertEquals(
        PSComponentPackageManifestIo.parse(expectedJson),
        reparsed,
        "compiled Pages By Status gadget package must equal golden fixture");
  }

  @Test
  void compileProcessMonitor_matchesGoldenManifest() throws Exception {
    PSGadgetRegistryModel model = parseClasspath(FIXTURE_REGISTRY, "GadgetRegistry.xml");
    PSGadgetRegistryCompileResult result =
        PSGadgetRegistryCompiler.compile(model, PRODUCT_VERSION);

    // Twelfth migration vertical (issue #7756 / parent #2626): the Process
    // Monitor kind — next non-deprecated Percussion-group entry in registry
    // order after Pages By Status (cf. Welcome `cm1_*`, Blogs/Assets/Forms
    // Tracker/Global Variables/Process Monitor `Perc*`, Bulk
    // Upload/Comments/Cookie Consent `lowercase_with_underscores`). Same
    // generic compile: id from the baseuri leaf, group as catalog category,
    // non-deprecated palette visibility, host-ref target. Note the id keeps
    // the `Perc*` casing of the baseuri leaf (`PercProcessorMonitorGadget`),
    // which differs from both the display name and the legacy definition
    // file (`PercProcessorMonitorGadget.xml`).
    PSComponentPackageManifest processMonitor =
        result.getGadgetPackage("PercProcessorMonitorGadget");
    assertNotNull(processMonitor, "Process Monitor gadget package must be present");
    PSComponentPackageManifestValidator.validate(processMonitor);
    assertEquals(Boolean.TRUE, processMonitor.getCatalog().getPaletteVisible());

    String expectedJson = readClasspath(GOLDEN_PROCESS_MONITOR);
    PSComponentPackageManifest golden = PSComponentPackageManifestIo.parse(expectedJson);
    PSComponentPackageManifest reparsed =
        PSComponentPackageManifestIo.parse(
            PSComponentPackageManifestIo.toJson(processMonitor));

    assertEquals(golden.getSchemaVersion(), reparsed.getSchemaVersion());
    assertEquals(golden.getId(), reparsed.getId());
    assertEquals(golden.getName(), reparsed.getName());
    assertEquals(golden.getVersion(), reparsed.getVersion());
    assertEquals(golden.getDescription(), reparsed.getDescription());
    assertEquals(golden.getPublisher(), reparsed.getPublisher());
    assertEquals(golden.getCatalog(), reparsed.getCatalog());
    assertEquals(golden.getResources(), reparsed.getResources());
    assertEquals(
        PSComponentPackageManifestIo.parse(expectedJson),
        reparsed,
        "compiled Process Monitor gadget package must equal golden fixture");
  }

  @Test
  void compileReports_matchesGoldenManifest() throws Exception {
    PSGadgetRegistryModel model = parseClasspath(FIXTURE_REGISTRY, "GadgetRegistry.xml");
    PSGadgetRegistryCompileResult result =
        PSGadgetRegistryCompiler.compile(model, PRODUCT_VERSION);

    // Thirteenth migration vertical (issue #7766 / parent #2626): the Reports
    // kind — next non-deprecated Percussion-group entry in registry order
    // after Process Monitor (cf. Welcome `cm1_*`, Blogs/Assets/Forms
    // Tracker/Global Variables/Process Monitor `Perc*`, Bulk
    // Upload/Comments/Cookie Consent/Iframe/Pages By Status `lowercase_with_underscores`).
    // Same generic compile: id from the baseuri leaf, group as catalog
    // category, non-deprecated palette visibility, host-ref target. Single-word
    // display name carries through to name/title/description verbatim while the
    // id stays the `baseuri` leaf (`perc_reports_gadget`), exactly as the
    // Iframe kind.
    PSComponentPackageManifest reports = result.getGadgetPackage("perc_reports_gadget");
    assertNotNull(reports, "Reports gadget package must be present");
    PSComponentPackageManifestValidator.validate(reports);
    assertEquals(Boolean.TRUE, reports.getCatalog().getPaletteVisible());

    String expectedJson = readClasspath(GOLDEN_REPORTS);
    PSComponentPackageManifest golden = PSComponentPackageManifestIo.parse(expectedJson);
    PSComponentPackageManifest reparsed =
        PSComponentPackageManifestIo.parse(
            PSComponentPackageManifestIo.toJson(reports));

    assertEquals(golden.getSchemaVersion(), reparsed.getSchemaVersion());
    assertEquals(golden.getId(), reparsed.getId());
    assertEquals(golden.getName(), reparsed.getName());
    assertEquals(golden.getVersion(), reparsed.getVersion());
    assertEquals(golden.getDescription(), reparsed.getDescription());
    assertEquals(golden.getPublisher(), reparsed.getPublisher());
    assertEquals(golden.getCatalog(), reparsed.getCatalog());
    assertEquals(golden.getResources(), reparsed.getResources());
    assertEquals(
        PSComponentPackageManifestIo.parse(expectedJson),
        reparsed,
        "compiled Reports gadget package must equal golden fixture");
  }

  @Test
  void compileSeoAudit_matchesGoldenManifest() throws Exception {
    PSGadgetRegistryModel model = parseClasspath(FIXTURE_REGISTRY, "GadgetRegistry.xml");
    PSGadgetRegistryCompileResult result =
        PSGadgetRegistryCompiler.compile(model, PRODUCT_VERSION);

    // Fourteenth migration vertical (issue #7768 / parent #2626): the SEO
    // Audit kind — next non-deprecated Percussion-group entry in registry
    // order after Reports (cf. Pages By Status `perc_workflow_status_gadget`
    // and Process Monitor `PercProcessorMonitorGadget`, whose `baseuri`
    // leaves also differ from their display words). Same generic compile: id
    // from the baseuri leaf, group as catalog category, non-deprecated
    // palette visibility, host-ref target. The multi-word acronym display
    // name carries through to name/title/description verbatim while the id
    // stays the abbreviated `baseuri` leaf (`perc_seo_gadget`), which matches
    // neither the display words nor the legacy definition file
    // (`perc_seo_status_gadget.xml`).
    PSComponentPackageManifest seoAudit = result.getGadgetPackage("perc_seo_gadget");
    assertNotNull(seoAudit, "SEO Audit gadget package must be present");
    PSComponentPackageManifestValidator.validate(seoAudit);
    assertEquals(Boolean.TRUE, seoAudit.getCatalog().getPaletteVisible());

    String expectedJson = readClasspath(GOLDEN_SEO_AUDIT);
    PSComponentPackageManifest golden = PSComponentPackageManifestIo.parse(expectedJson);
    PSComponentPackageManifest reparsed =
        PSComponentPackageManifestIo.parse(
            PSComponentPackageManifestIo.toJson(seoAudit));

    assertEquals(golden.getSchemaVersion(), reparsed.getSchemaVersion());
    assertEquals(golden.getId(), reparsed.getId());
    assertEquals(golden.getName(), reparsed.getName());
    assertEquals(golden.getVersion(), reparsed.getVersion());
    assertEquals(golden.getDescription(), reparsed.getDescription());
    assertEquals(golden.getPublisher(), reparsed.getPublisher());
    assertEquals(golden.getCatalog(), reparsed.getCatalog());
    assertEquals(golden.getResources(), reparsed.getResources());
    assertEquals(
        PSComponentPackageManifestIo.parse(expectedJson),
        reparsed,
        "compiled SEO Audit gadget package must equal golden fixture");
  }

  @Test
  void compileSitewideFramework_matchesGoldenManifest() throws Exception {
    PSGadgetRegistryModel model = parseClasspath(FIXTURE_REGISTRY, "GadgetRegistry.xml");
    PSGadgetRegistryCompileResult result =
        PSGadgetRegistryCompiler.compile(model, PRODUCT_VERSION);

    // Fifteenth migration vertical (issue #7773 / parent #2626): the
    // Sitewide Framework kind — next non-deprecated Percussion-group entry
    // in registry order after SEO Audit (cf. Pages By Status
    // `perc_workflow_status_gadget` and Process Monitor
    // `PercProcessorMonitorGadget`, whose `baseuri` leaves also differ from
    // their display words). Same generic compile: id from the baseuri leaf,
    // group as catalog category, non-deprecated palette visibility, host-ref
    // target. The multi-word display name carries through to
    // name/title/description verbatim while the id stays the `Perc*`-cased
    // `baseuri` leaf (`PercSiteFrameworkGadget`), which matches neither the
    // display words nor the legacy definition file
    // (`perc_sitewide_framework_gadget.xml`).
    PSComponentPackageManifest sitewideFramework =
        result.getGadgetPackage("PercSiteFrameworkGadget");
    assertNotNull(sitewideFramework, "Sitewide Framework gadget package must be present");
    PSComponentPackageManifestValidator.validate(sitewideFramework);
    assertEquals(Boolean.TRUE, sitewideFramework.getCatalog().getPaletteVisible());

    String expectedJson = readClasspath(GOLDEN_SITEWIDE_FRAMEWORK);
    PSComponentPackageManifest golden = PSComponentPackageManifestIo.parse(expectedJson);
    PSComponentPackageManifest reparsed =
        PSComponentPackageManifestIo.parse(
            PSComponentPackageManifestIo.toJson(sitewideFramework));

    assertEquals(golden.getSchemaVersion(), reparsed.getSchemaVersion());
    assertEquals(golden.getId(), reparsed.getId());
    assertEquals(golden.getName(), reparsed.getName());
    assertEquals(golden.getVersion(), reparsed.getVersion());
    assertEquals(golden.getDescription(), reparsed.getDescription());
    assertEquals(golden.getPublisher(), reparsed.getPublisher());
    assertEquals(golden.getCatalog(), reparsed.getCatalog());
    assertEquals(golden.getResources(), reparsed.getResources());
    assertEquals(
        PSComponentPackageManifestIo.parse(expectedJson),
        reparsed,
        "compiled Sitewide Framework gadget package must equal golden fixture");
  }

  @Test
  void compileTraffic_matchesGoldenManifest() throws Exception {
    PSGadgetRegistryModel model = parseClasspath(FIXTURE_REGISTRY, "GadgetRegistry.xml");
    PSGadgetRegistryCompileResult result =
        PSGadgetRegistryCompiler.compile(model, PRODUCT_VERSION);

    // Sixteenth migration vertical (issue #7783 / parent #2626): the Traffic
    // kind — next non-deprecated Percussion-group entry in registry order
    // after Sitewide Framework. Same generic compile: id from the baseuri
    // leaf, group as catalog category, non-deprecated palette visibility,
    // host-ref target. The leaf, display name, and legacy definition file
    // all agree (`perc_traffic_gadget` / `Traffic` /
    // `perc_traffic_gadget.xml`), so the id matches the file stem while the
    // single-word display name carries through to name/title/description
    // verbatim, exactly as the Reports and Iframe kinds.
    PSComponentPackageManifest traffic = result.getGadgetPackage("perc_traffic_gadget");
    assertNotNull(traffic, "Traffic gadget package must be present");
    PSComponentPackageManifestValidator.validate(traffic);
    assertEquals(Boolean.TRUE, traffic.getCatalog().getPaletteVisible());

    String expectedJson = readClasspath(GOLDEN_TRAFFIC);
    PSComponentPackageManifest golden = PSComponentPackageManifestIo.parse(expectedJson);
    PSComponentPackageManifest reparsed =
        PSComponentPackageManifestIo.parse(
            PSComponentPackageManifestIo.toJson(traffic));

    assertEquals(golden.getSchemaVersion(), reparsed.getSchemaVersion());
    assertEquals(golden.getId(), reparsed.getId());
    assertEquals(golden.getName(), reparsed.getName());
    assertEquals(golden.getVersion(), reparsed.getVersion());
    assertEquals(golden.getDescription(), reparsed.getDescription());
    assertEquals(golden.getPublisher(), reparsed.getPublisher());
    assertEquals(golden.getCatalog(), reparsed.getCatalog());
    assertEquals(golden.getResources(), reparsed.getResources());
    assertEquals(
        PSComponentPackageManifestIo.parse(expectedJson),
        reparsed,
        "compiled Traffic gadget package must equal golden fixture");
  }

  @Test
  void compileWhatsWorking_matchesGoldenManifest() throws Exception {
    PSGadgetRegistryModel model = parseClasspath(FIXTURE_REGISTRY, "GadgetRegistry.xml");
    PSGadgetRegistryCompileResult result =
        PSGadgetRegistryCompiler.compile(model, PRODUCT_VERSION);

    // Seventeenth migration vertical (issue #7791 / parent #2626): the
    // What's Working kind — last non-deprecated Percussion-group entry in
    // registry order after Traffic. Same generic compile: id from the
    // baseuri leaf, group as catalog category, non-deprecated palette
    // visibility, host-ref target. The `baseuri` leaf agrees with the
    // legacy definition file (`perc_effectiveness_gadget` /
    // `perc_effectiveness_gadget.xml`) while the multi-word display name
    // with an apostrophe carries through to name/title/description
    // verbatim, exactly as the SEO Audit kind.
    PSComponentPackageManifest whatsWorking =
        result.getGadgetPackage("perc_effectiveness_gadget");
    assertNotNull(whatsWorking, "What's Working gadget package must be present");
    PSComponentPackageManifestValidator.validate(whatsWorking);
    assertEquals(Boolean.TRUE, whatsWorking.getCatalog().getPaletteVisible());

    String expectedJson = readClasspath(GOLDEN_WHATS_WORKING);
    PSComponentPackageManifest golden = PSComponentPackageManifestIo.parse(expectedJson);
    PSComponentPackageManifest reparsed =
        PSComponentPackageManifestIo.parse(
            PSComponentPackageManifestIo.toJson(whatsWorking));

    assertEquals(golden.getSchemaVersion(), reparsed.getSchemaVersion());
    assertEquals(golden.getId(), reparsed.getId());
    assertEquals(golden.getName(), reparsed.getName());
    assertEquals(golden.getVersion(), reparsed.getVersion());
    assertEquals(golden.getDescription(), reparsed.getDescription());
    assertEquals(golden.getPublisher(), reparsed.getPublisher());
    assertEquals(golden.getCatalog(), reparsed.getCatalog());
    assertEquals(golden.getResources(), reparsed.getResources());
    assertEquals(
        PSComponentPackageManifestIo.parse(expectedJson),
        reparsed,
        "compiled What's Working gadget package must equal golden fixture");
  }

  @Test
  void compileActivity_matchesGoldenManifest() throws Exception {
    PSGadgetRegistryModel model = parseClasspath(FIXTURE_REGISTRY, "GadgetRegistry.xml");
    PSGadgetRegistryCompileResult result =
        PSGadgetRegistryCompiler.compile(model, PRODUCT_VERSION);

    // Eighteenth migration vertical (issue #7789 / parent #2626): the
    // Activity kind — first Deprecated-group entry in registry order after
    // What's Working (last non-deprecated Percussion-group entry). Same
    // generic compile: id from the baseuri leaf, group as catalog category,
    // deprecated palette hiding, host-ref target. The `baseuri` leaf agrees
    // with the legacy definition file (`perc_activity_gadget` /
    // `perc_activity_gadget.xml`) while the single-word display name carries
    // through to name/title/description verbatim, exactly as the Welcome kind.
    PSComponentPackageManifest activity =
        result.getGadgetPackage("perc_activity_gadget");
    assertNotNull(activity, "Activity gadget package must be present");
    PSComponentPackageManifestValidator.validate(activity);
    assertEquals(Boolean.FALSE, activity.getCatalog().getPaletteVisible());

    String expectedJson = readClasspath(GOLDEN_ACTIVITY);
    PSComponentPackageManifest golden = PSComponentPackageManifestIo.parse(expectedJson);
    PSComponentPackageManifest reparsed =
        PSComponentPackageManifestIo.parse(
            PSComponentPackageManifestIo.toJson(activity));

    assertEquals(golden.getSchemaVersion(), reparsed.getSchemaVersion());
    assertEquals(golden.getId(), reparsed.getId());
    assertEquals(golden.getName(), reparsed.getName());
    assertEquals(golden.getVersion(), reparsed.getVersion());
    assertEquals(golden.getDescription(), reparsed.getDescription());
    assertEquals(golden.getPublisher(), reparsed.getPublisher());
    assertEquals(golden.getCatalog(), reparsed.getCatalog());
    assertEquals(golden.getResources(), reparsed.getResources());
    assertEquals(
        PSComponentPackageManifestIo.parse(expectedJson),
        reparsed,
        "compiled Activity gadget package must equal golden fixture");
  }

  @Test
  void compileSiteimprove_matchesGoldenManifest() throws Exception {
    PSGadgetRegistryModel model = parseClasspath(FIXTURE_REGISTRY, "GadgetRegistry.xml");
    PSGadgetRegistryCompileResult result =
        PSGadgetRegistryCompiler.compile(model, PRODUCT_VERSION);

    // Nineteenth migration vertical (issue #7799 / parent #2626): the
    // Siteimprove kind — second Deprecated-group entry in registry order
    // after Activity. Same generic compile: id from the baseuri leaf, group
    // as catalog category, deprecated palette hiding, host-ref target. The
    // `baseuri` leaf agrees with the legacy definition file
    // (`perc_site_improve_gadget` / `perc_site_improve_gadget.xml`) while the
    // single-word display name carries through to name/title/description
    // verbatim, exactly as the Activity kind.
    PSComponentPackageManifest siteimprove =
        result.getGadgetPackage("perc_site_improve_gadget");
    assertNotNull(siteimprove, "Siteimprove gadget package must be present");
    PSComponentPackageManifestValidator.validate(siteimprove);
    assertEquals(Boolean.FALSE, siteimprove.getCatalog().getPaletteVisible());

    String expectedJson = readClasspath(GOLDEN_SITEIMPROVE);
    PSComponentPackageManifest golden = PSComponentPackageManifestIo.parse(expectedJson);
    PSComponentPackageManifest reparsed =
        PSComponentPackageManifestIo.parse(
            PSComponentPackageManifestIo.toJson(siteimprove));

    assertEquals(golden.getSchemaVersion(), reparsed.getSchemaVersion());
    assertEquals(golden.getId(), reparsed.getId());
    assertEquals(golden.getName(), reparsed.getName());
    assertEquals(golden.getVersion(), reparsed.getVersion());
    assertEquals(golden.getDescription(), reparsed.getDescription());
    assertEquals(golden.getPublisher(), reparsed.getPublisher());
    assertEquals(golden.getCatalog(), reparsed.getCatalog());
    assertEquals(golden.getResources(), reparsed.getResources());
    assertEquals(
        PSComponentPackageManifestIo.parse(expectedJson),
        reparsed,
        "compiled Siteimprove gadget package must equal golden fixture");
  }

  @Test
  void compileMembership_matchesGoldenManifest() throws Exception {
    PSGadgetRegistryModel model = parseClasspath(FIXTURE_REGISTRY, "GadgetRegistry.xml");
    PSGadgetRegistryCompileResult result =
        PSGadgetRegistryCompiler.compile(model, PRODUCT_VERSION);

    // Twentieth migration vertical (issue #7805 / parent #2626): the
    // Membership kind — third Deprecated-group entry in registry order
    // after Activity and Siteimprove. Same generic compile: id from the
    // baseuri leaf, group as catalog category, deprecated palette hiding,
    // host-ref target. The `baseuri` leaf agrees with the legacy definition
    // file (`perc_membership_gadget` / `perc_membership_gadget.xml`) while
    // the single-word display name carries through to name/title/description
    // verbatim, exactly as the Activity and Siteimprove kinds.
    PSComponentPackageManifest membership =
        result.getGadgetPackage("perc_membership_gadget");
    assertNotNull(membership, "Membership gadget package must be present");
    PSComponentPackageManifestValidator.validate(membership);
    assertEquals(Boolean.FALSE, membership.getCatalog().getPaletteVisible());

    String expectedJson = readClasspath(GOLDEN_MEMBERSHIP);
    PSComponentPackageManifest golden = PSComponentPackageManifestIo.parse(expectedJson);
    PSComponentPackageManifest reparsed =
        PSComponentPackageManifestIo.parse(
            PSComponentPackageManifestIo.toJson(membership));

    assertEquals(golden.getSchemaVersion(), reparsed.getSchemaVersion());
    assertEquals(golden.getId(), reparsed.getId());
    assertEquals(golden.getName(), reparsed.getName());
    assertEquals(golden.getVersion(), reparsed.getVersion());
    assertEquals(golden.getDescription(), reparsed.getDescription());
    assertEquals(golden.getPublisher(), reparsed.getPublisher());
    assertEquals(golden.getCatalog(), reparsed.getCatalog());
    assertEquals(golden.getResources(), reparsed.getResources());
    assertEquals(
        PSComponentPackageManifestIo.parse(expectedJson),
        reparsed,
        "compiled Membership gadget package must equal golden fixture");
  }

  @Test
  void compileWidgetConfiguration_matchesGoldenManifest() throws Exception {
    PSGadgetRegistryModel model = parseClasspath(FIXTURE_REGISTRY, "GadgetRegistry.xml");
    PSGadgetRegistryCompileResult result =
        PSGadgetRegistryCompiler.compile(model, PRODUCT_VERSION);

    // Twenty-first migration vertical (issue #7806 / parent #2626): the
    // Widget Configuration kind — fourth and final Deprecated-group entry
    // in registry order after Activity, Siteimprove, and Membership, and
    // the last unmigrated kind in the registry. Same generic compile: id
    // from the baseuri leaf, group as catalog category, deprecated palette
    // hiding, host-ref target. The multi-word display name carries through
    // to name/title/description verbatim while the `Perc*` PascalCase
    // `baseuri` leaf (`PercWidgetConfigGadget`) agrees with the legacy
    // definition file (`PercWidgetConfigGadget.xml`), exactly as the Forms
    // Tracker, Global Variables, and Process Monitor kinds.
    PSComponentPackageManifest widgetConfiguration =
        result.getGadgetPackage("PercWidgetConfigGadget");
    assertNotNull(widgetConfiguration, "Widget Configuration gadget package must be present");
    PSComponentPackageManifestValidator.validate(widgetConfiguration);
    assertEquals(Boolean.FALSE, widgetConfiguration.getCatalog().getPaletteVisible());

    String expectedJson = readClasspath(GOLDEN_WIDGET_CONFIGURATION);
    PSComponentPackageManifest golden = PSComponentPackageManifestIo.parse(expectedJson);
    PSComponentPackageManifest reparsed =
        PSComponentPackageManifestIo.parse(
            PSComponentPackageManifestIo.toJson(widgetConfiguration));

    assertEquals(golden.getSchemaVersion(), reparsed.getSchemaVersion());
    assertEquals(golden.getId(), reparsed.getId());
    assertEquals(golden.getName(), reparsed.getName());
    assertEquals(golden.getVersion(), reparsed.getVersion());
    assertEquals(golden.getDescription(), reparsed.getDescription());
    assertEquals(golden.getPublisher(), reparsed.getPublisher());
    assertEquals(golden.getCatalog(), reparsed.getCatalog());
    assertEquals(golden.getResources(), reparsed.getResources());
    assertEquals(
        PSComponentPackageManifestIo.parse(expectedJson),
        reparsed,
        "compiled Widget Configuration gadget package must equal golden fixture");
  }

  @Test
  void compileProductRegistry_matchesGoldenCatalog() throws Exception {
    PSGadgetRegistryModel model = parseClasspath(FIXTURE_REGISTRY, "GadgetRegistry.xml");
    PSGadgetRegistryCompileResult result =
        PSGadgetRegistryCompiler.compile(model, PRODUCT_VERSION);

    PSGadgetCatalog catalog = result.getCatalog();
    assertEquals(21, catalog.getGadgets().size());
    assertEquals(PRODUCT_VERSION, catalog.getVersion());
    assertEquals("perc.gadgetCatalog", catalog.getId());

    String expectedJson = readClasspath(GOLDEN_CATALOG);
    PSGadgetCatalog golden = PSGadgetCatalogIo.parse(expectedJson);
    PSGadgetCatalog reparsed = PSGadgetCatalogIo.parse(PSGadgetCatalogIo.toJson(catalog));
    assertEquals(golden, reparsed, "compiled gadget catalog must equal golden fixture");

    // All packages validate; deprecated ones hide from palette.
    for (Map.Entry<String, PSComponentPackageManifest> e : result.getGadgetPackages().entrySet()) {
      PSComponentPackageManifestValidator.validate(e.getValue());
      assertEquals(
          PSGadgetRegistryCompiler.CATALOG_KIND_GADGET, e.getValue().getCatalog().getKind());
    }
    assertEquals(Boolean.FALSE, result.getGadgetPackage("perc_activity_gadget").getCatalog().getPaletteVisible());
    assertEquals(Boolean.TRUE, result.getGadgetPackage("cm1_welcome_gadget").getCatalog().getPaletteVisible());
  }

  @Test
  void writeArtifacts_roundTripsCatalogAndWelcomePackage() throws Exception {
    PSGadgetRegistryModel model = parseClasspath(FIXTURE_REGISTRY, "GadgetRegistry.xml");
    PSGadgetRegistryCompileResult result =
        PSGadgetRegistryCompiler.compile(model, PRODUCT_VERSION);

    Path out = tempDir.resolve("gadget-out");
    PSGadgetRegistryCompiler.writeArtifacts(result, out);

    Path catalogPath = out.resolve(PSGadgetCatalog.DEFAULT_CATALOG_FILE_NAME);
    assertTrue(Files.isRegularFile(catalogPath));
    PSGadgetCatalog loaded = PSGadgetCatalogIo.read(catalogPath);
    assertEquals(21, loaded.getGadgets().size());

    Path welcomeManifest =
        out.resolve("gadgets")
            .resolve("cm1_welcome_gadget")
            .resolve(PSComponentPackageManifest.DEFAULT_MANIFEST_FILE_NAME);
    assertTrue(Files.isRegularFile(welcomeManifest));
    PSComponentPackageManifest welcome = PSComponentPackageManifestIo.read(welcomeManifest);
    PSComponentPackageManifestValidator.validate(welcome);
    assertEquals("cm1_welcome_gadget", welcome.getId());

    Path hostRef =
        out.resolve("gadgets")
            .resolve("cm1_welcome_gadget")
            .resolve("resources")
            .resolve("host-ref.txt");
    assertTrue(Files.isRegularFile(hostRef));
    String hostBody = normalizeNewlines(Files.readString(hostRef, StandardCharsets.UTF_8)).trim();
    assertEquals("cm/gadgets/repository/cm1_welcome_gadget", hostBody);
  }

  @Test
  void parseEmptyRegistry_throws() {
    assertThrows(PSGadgetRegistryException.class, () -> PSGadgetRegistryParser.parse(""));
    assertThrows(
        PSGadgetRegistryException.class,
        () -> PSGadgetRegistryParser.parse("<gadgets></gadgets>"));
  }

  @Test
  void gadgetPackageWithoutTitle_failsValidation() {
    PSComponentPackageManifest m = new PSComponentPackageManifest();
    m.setSchemaVersion("1.0");
    m.setId("bad-gadget");
    m.setName("Bad");
    m.setVersion("1.0.0");
    PSComponentPackageManifest.Catalog cat = new PSComponentPackageManifest.Catalog();
    cat.setKind("gadget");
    // title missing
    m.setCatalog(cat);
    assertThrows(
        Exception.class, () -> PSComponentPackageManifestValidator.validate(m));
  }

  @Test
  void compileProductRegistry_emitsTmxNameKeys() throws Exception {
    PSGadgetRegistryModel model = parseClasspath(FIXTURE_REGISTRY, "GadgetRegistry.xml");
    PSGadgetRegistryCompileResult result =
        PSGadgetRegistryCompiler.compile(model, PRODUCT_VERSION);

    // Issue #6348: every product gadget id resolves to the same TMX key the React
    // gadgetsCatalog.ts uses, while the English name stays the wire fallback.
    for (PSGadgetCatalog.Entry entry : result.getCatalog().getGadgets()) {
      assertNotNull(entry.getNameKey(), "missing TMX nameKey for gadget id=" + entry.getId());
    }
    assertEquals(
        "perc.ui.gadgets.welcome@WELCOME",
        findEntry(result.getCatalog(), "cm1_welcome_gadget").getNameKey());
    assertEquals(
        "perc.ui.dashboard.modern@Blogs",
        findEntry(result.getCatalog(), "PercBlogsGadget").getNameKey());
    assertEquals(
        "Welcome", findEntry(result.getCatalog(), "cm1_welcome_gadget").getName(),
        "English name stays the wire fallback");
  }

  @Test
  void nameKeyFor_unknownIdIsNull() {
    assertEquals(null, PSGadgetRegistryCompiler.nameKeyFor("customer_gadget_xyz"));
    assertEquals(null, PSGadgetRegistryCompiler.nameKeyFor(null));
  }

  private static PSGadgetCatalog.Entry findEntry(PSGadgetCatalog catalog, String id) {
    return catalog.getGadgets().stream()
        .filter(e -> id.equals(e.getId()))
        .findFirst()
        .orElseThrow(() -> new AssertionError("missing catalog entry id=" + id));
  }

  private static PSGadgetRegistryModel parseClasspath(String resource, String sourceFileName)
      throws Exception {
    String xml = readClasspath(resource);
    PSGadgetRegistryModel model = PSGadgetRegistryParser.parse(xml);
    model.setSourceFileName(sourceFileName);
    return model;
  }

  private static String readClasspath(String resource) throws Exception {
    try (InputStream in = PSGadgetRegistryCompilerTest.class.getResourceAsStream(resource)) {
      assertNotNull(in, "missing classpath resource: " + resource);
      return new String(in.readAllBytes(), StandardCharsets.UTF_8);
    }
  }

  private static String normalizeNewlines(String s) {
    return s.replace("\r\n", "\n").replace('\r', '\n');
  }
}
