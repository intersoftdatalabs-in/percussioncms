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

package com.percussion.packages.manifest;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Behavioral parity for {@link PSComponentPackageManifestIo} collection normalization
 * (issue #7422 residual: extract-method refactor of {@code normalizeCollections}, no behavior
 * change).
 */
class PSComponentPackageManifestIoParityTest {

  @TempDir Path tempDir;

  private static PSComponentPackageManifest parseFixture(String name) throws Exception {
    try (InputStream in =
        PSComponentPackageManifestIoParityTest.class.getResourceAsStream(
            "/manifests/" + name)) {
      assertNotNull(in, "classpath fixture missing: " + name);
      String json = new String(in.readAllBytes(), StandardCharsets.UTF_8);
      // Normalize any accidental Windows line endings from the fixture checkout.
      json = json.replace("\r\n", "\n");
      return PSComponentPackageManifestIo.parse(json);
    }
  }

  @Test
  void parseExplicitNullCollections_normalizesToEmpty() throws Exception {
    PSComponentPackageManifest manifest =
        parseFixture("io-explicit-null-collections.json");

    assertNotNull(manifest.getDependencies());
    assertNotNull(manifest.getContentTypes());
    assertNotNull(manifest.getTemplates());
    assertNotNull(manifest.getSlots());
    assertNotNull(manifest.getResources());
    assertNotNull(manifest.getUserPreferences());
    assertNotNull(manifest.getCssPreferences());
    assertTrue(manifest.getDependencies().isEmpty());
    assertTrue(manifest.getTemplates().isEmpty());
  }

  @Test
  void parseNestedNullCollections_normalizesChildren() throws Exception {
    PSComponentPackageManifest manifest = parseFixture("io-nested-null-collections.json");

    assertEquals(2, manifest.getTemplates().size());
    assertNotNull(manifest.getTemplates().get(0).getBindings());
    assertTrue(manifest.getTemplates().get(0).getBindings().isEmpty());

    assertEquals(2, manifest.getSlots().size());
    PSComponentPackageManifest.SlotRef slot = manifest.getSlots().get(0);
    assertNotNull(slot.getAllowedContentTypes());
    assertNotNull(slot.getLayout());
    assertNotNull(slot.getStyles());
    assertNotNull(slot.getAssociations());

    assertEquals(2, manifest.getUserPreferences().size());
    assertNotNull(manifest.getUserPreferences().get(0).getEnumValues());
  }

  @Test
  void toJsonWithNullCollections_normalizesBeforeSerialize() throws Exception {
    PSComponentPackageManifest manifest = new PSComponentPackageManifest();
    manifest.setDependencies(null);
    manifest.setContentTypes(null);
    manifest.setTemplates(null);
    manifest.setSlots(null);
    manifest.setResources(null);
    manifest.setUserPreferences(null);
    manifest.setCssPreferences(null);

    String json = PSComponentPackageManifestIo.toJson(manifest);

    PSComponentPackageManifest reparsed = PSComponentPackageManifestIo.parse(json);
    assertNotNull(reparsed.getDependencies());
    assertNotNull(reparsed.getContentTypes());
    assertNotNull(reparsed.getTemplates());
    assertNotNull(reparsed.getSlots());
    assertNotNull(reparsed.getResources());
    assertNotNull(reparsed.getUserPreferences());
    assertNotNull(reparsed.getCssPreferences());
  }

  @Test
  void toJsonPreservesNonEmptyCollections() {
    PSComponentPackageManifest manifest = new PSComponentPackageManifest();
    PSComponentPackageManifest.TemplateRef tpl = new PSComponentPackageManifest.TemplateRef();
    tpl.setName("t");
    manifest.setTemplates(new ArrayList<>(Arrays.asList(tpl, null)));

    String json = PSComponentPackageManifestIo.toJson(manifest);

    assertTrue(json.contains("\"t\""));
    assertNotNull(manifest.getTemplates().get(0).getBindings());
  }

  @Test
  void writeReadRoundTrip_normalizesAndPreserves() throws Exception {
    PSComponentPackageManifest manifest = new PSComponentPackageManifest();
    manifest.setId("parity.io");
    manifest.setDependencies(null);
    PSComponentPackageManifest.SlotRef slot = new PSComponentPackageManifest.SlotRef();
    slot.setName("s");
    manifest.setSlots(new ArrayList<>(Arrays.asList(slot)));

    Path file = tempDir.resolve("nested/manifest.json");
    PSComponentPackageManifestIo.write(manifest, file);
    assertTrue(Files.exists(file));

    PSComponentPackageManifest reread = PSComponentPackageManifestIo.read(file);
    assertEquals("parity.io", reread.getId());
    assertNotNull(reread.getDependencies());
    assertEquals(1, reread.getSlots().size());
    assertNotNull(reread.getSlots().get(0).getAllowedContentTypes());
    assertNotNull(reread.getSlots().get(0).getLayout());
    assertNotNull(reread.getSlots().get(0).getStyles());
    assertNotNull(reread.getSlots().get(0).getAssociations());
  }
}
