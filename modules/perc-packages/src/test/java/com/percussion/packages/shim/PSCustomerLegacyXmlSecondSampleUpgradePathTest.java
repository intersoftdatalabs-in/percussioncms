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
 * distributed under the License is distributed on an "AS IS" BASIS, WITHOUT
 * WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied. See the
 * License for the specific language governing permissions and limitations
 * under the License.
 */

package com.percussion.packages.shim;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.packages.gadgetxml.PSGadgetRegistryCompileResult;
import com.percussion.packages.gadgetxml.PSGadgetRegistryCompiler;
import com.percussion.packages.manifest.PSComponentPackageManifest;
import com.percussion.packages.manifest.PSComponentPackageManifestIo;
import com.percussion.packages.manifest.PSComponentPackageManifestValidator;
import com.percussion.packages.pagexml.PSPageXmlCompileResult;
import com.percussion.packages.pagexml.PSPageXmlCompiler;
import com.percussion.packages.pagexml.PSPageXmlModel;
import com.percussion.packages.pagexml.PSPageXmlParser;
import com.percussion.packages.widgetxml.PSWidgetXmlCompileResult;
import com.percussion.packages.widgetxml.PSWidgetXmlCompiler;
import com.percussion.packages.widgetxml.PSWidgetXmlModel;
import com.percussion.packages.widgetxml.PSWidgetXmlParser;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Second-sample customer legacy definition-XML upgrade-path verification (#7453, epic #2626).
 *
 * <p>The #6077 sample ({@link PSCustomerLegacyXmlUpgradePathTest}) pinned the convert → modern +
 * shim MODERN round trip on one legacy shape (zero-UserPref widget, single-region page, Welcome
 * gadget). One sample does not prove the runbook generalizes, so this class pins the same round
 * trip on a structurally different second sample: a multi-pref widget (enum + bool + string
 * UserPrefs, two CssPrefs), a three-region page templateDef, and a Deprecated-group gadget entry.
 *
 * <p>Filesystem APIs use {@link Path} / {@link Files} (portable Windows / Linux / macOS).
 */
class PSCustomerLegacyXmlSecondSampleUpgradePathTest {

  private static final String WIDGET_DEFINITION_ID = "customerSecondSampleWidget";
  private static final String WIDGET_FIXTURE = "/widgetxml/customerSecondSampleWidget.xml";

  private static final String PAGE_DEFINITION_ID = "customer.second.sample";
  private static final String PAGE_FIXTURE = "/pagexml/customer.second.sample.templateDef";

  private static final String GADGET_DEFINITION_ID = "perc_activity_gadget";
  private static final String GADGET_FIXTURE = "/gadgetxml/GadgetRegistry.xml";

  private static final String UNCONVERTED_DEFINITION_ID = "customerSecondSampleUnconverted";

  @TempDir Path tempDir;

  @Test
  void widgetSecondSample_compilesThroughNormalizedPath_resolvesModernSelection()
      throws Exception {
    PSWidgetXmlModel model =
        parseWidgetFixture(WIDGET_FIXTURE, WIDGET_DEFINITION_ID + ".xml");
    PSWidgetXmlCompileResult result = PSWidgetXmlCompiler.compile(model, null);
    PSComponentPackageManifest manifest = result.getManifest();
    assertEquals(WIDGET_DEFINITION_ID, manifest.getId());
    PSComponentPackageManifestValidator.validate(manifest);

    // Customer package root: converted modern package plus the retired legacy leftover.
    Path packageRoot = tempDir.resolve("secondSampleWidgets");
    Path modernDir = packageRoot.resolve("widgets").resolve(WIDGET_DEFINITION_ID);
    Files.createDirectories(modernDir);
    Path manifestPath = modernDir.resolve(PSLegacyDefinitionXmlShim.MODERN_MANIFEST_FILE_NAME);
    PSComponentPackageManifestIo.write(manifest, manifestPath);

    Path legacyWidgetsDir = packageRoot.resolve("rxconfig").resolve("Widgets");
    Files.createDirectories(legacyWidgetsDir);
    Files.writeString(
        legacyWidgetsDir.resolve(WIDGET_DEFINITION_ID + ".xml"),
        readFixture(WIDGET_FIXTURE),
        StandardCharsets.UTF_8);

    // The retired Widget XML leftover stays on disk but is never probed (#6440).
    PSDefinitionSourceSelection selection =
        PSLegacyDefinitionXmlShim.selectDefinition(WIDGET_DEFINITION_ID, List.of(packageRoot));
    assertEquals(PSDefinitionSourceKind.MODERN_COMPONENT_PACKAGE, selection.getKind());
    assertTrue(selection.isModern());
    assertEquals(manifestPath, selection.getPrimaryPath().orElseThrow());
    assertEquals(WIDGET_DEFINITION_ID, selection.getDefinitionId().orElseThrow());
  }

  @Test
  void pageSecondSample_compilesThroughNormalizedPath_resolvesModernSelection() throws Exception {
    PSPageXmlModel model = parsePageFixture(PAGE_FIXTURE, PAGE_DEFINITION_ID + ".templateDef");
    PSPageXmlCompileResult result = PSPageXmlCompiler.compile(model, null);
    PSComponentPackageManifest manifest = result.getManifest();
    assertEquals(PAGE_DEFINITION_ID, manifest.getId());
    PSComponentPackageManifestValidator.validate(manifest);

    Path packageRoot = tempDir.resolve("secondSamplePages");
    Path modernDir = packageRoot.resolve(PAGE_DEFINITION_ID);
    Files.createDirectories(modernDir);
    Path manifestPath = modernDir.resolve(PSLegacyDefinitionXmlShim.MODERN_MANIFEST_FILE_NAME);
    PSComponentPackageManifestIo.write(manifest, manifestPath);

    PSDefinitionSourceSelection selection =
        PSLegacyDefinitionXmlShim.selectDefinition(PAGE_DEFINITION_ID, List.of(modernDir));
    assertEquals(PSDefinitionSourceKind.MODERN_COMPONENT_PACKAGE, selection.getKind());
    assertTrue(selection.isModern());
    assertEquals(manifestPath, selection.getPrimaryPath().orElseThrow());
  }

  @Test
  void gadgetSecondSample_compilesThroughNormalizedPath_resolvesModernSelection() throws Exception {
    Path registryCopy = tempDir.resolve("GadgetRegistry.xml");
    Files.writeString(registryCopy, readFixture(GADGET_FIXTURE), StandardCharsets.UTF_8);
    PSGadgetRegistryCompileResult result =
        PSGadgetRegistryCompiler.compile(registryCopy, "8.2.0");
    PSComponentPackageManifest manifest = result.getGadgetPackage(GADGET_DEFINITION_ID);
    assertNotNull(manifest, "Activity gadget package must be present");
    PSComponentPackageManifestValidator.validate(manifest);

    Path packageRoot = tempDir.resolve("secondSampleGadgets");
    Path modernDir = packageRoot.resolve(GADGET_DEFINITION_ID);
    Files.createDirectories(modernDir);
    Path manifestPath = modernDir.resolve(PSLegacyDefinitionXmlShim.MODERN_MANIFEST_FILE_NAME);
    PSComponentPackageManifestIo.write(manifest, manifestPath);

    PSDefinitionSourceSelection selection =
        PSLegacyDefinitionXmlShim.selectDefinition(GADGET_DEFINITION_ID, List.of(modernDir));
    assertEquals(PSDefinitionSourceKind.MODERN_COMPONENT_PACKAGE, selection.getKind());
    assertTrue(selection.isModern());
    assertEquals(manifestPath, selection.getPrimaryPath().orElseThrow());
  }

  @Test
  void secondSampleUnconvertedId_throwsRetiredErrorNamingCompilerUpgradePath() {
    PSDefinitionSourceNotFoundException ex =
        assertThrows(
            PSDefinitionSourceNotFoundException.class,
            () ->
                PSLegacyDefinitionXmlShim.selectDefinition(
                    UNCONVERTED_DEFINITION_ID, List.of()));
    assertTrue(
        ex.getMessage().contains("compiler"),
        "retired error must point at the compiler upgrade path: " + ex.getMessage());
    assertFalse(
        ex.getMessage().contains(UNCONVERTED_DEFINITION_ID + ".xml"),
        "removed widget probe must not name the retired file: " + ex.getMessage());
  }

  private static PSWidgetXmlModel parseWidgetFixture(String resource, String fileName)
      throws Exception {
    try (InputStream in =
        PSCustomerLegacyXmlSecondSampleUpgradePathTest.class.getResourceAsStream(resource)) {
      assertNotNull(in, "missing test resource: " + resource);
      return PSWidgetXmlParser.parse(in, fileName);
    }
  }

  private static PSPageXmlModel parsePageFixture(String resource, String fileName)
      throws Exception {
    try (InputStream in =
        PSCustomerLegacyXmlSecondSampleUpgradePathTest.class.getResourceAsStream(resource)) {
      assertNotNull(in, "missing test resource: " + resource);
      return PSPageXmlParser.parse(in, fileName);
    }
  }

  private static String readFixture(String resource) throws Exception {
    try (InputStream in =
        PSCustomerLegacyXmlSecondSampleUpgradePathTest.class.getResourceAsStream(resource)) {
      assertNotNull(in, "missing test resource: " + resource);
      return new String(in.readAllBytes(), StandardCharsets.UTF_8);
    }
  }
}
