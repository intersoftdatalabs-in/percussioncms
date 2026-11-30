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

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * Behavioral parity coverage for {@link PSComponentPackageManifestValidator#validateCollecting}.
 *
 * <p>Companion to the issue #7423 extract-method refactor: the validator was split from one
 * high-complexity method into section helpers with no behavior change. These tests pin each
 * helper's error strings, index shapes, and the cross-section error ordering so a reorder or
 * dropped branch fails loudly.
 */
class PSComponentPackageManifestValidatorParityTest {

  @Test
  void schemaVersion_malformedReportsFormatBeforeUnsupported() {
    PSComponentPackageManifest manifest = validBase();
    manifest.setSchemaVersion("bad");

    List<String> errors = PSComponentPackageManifestValidator.validateCollecting(manifest);

    int format = indexOf(errors, "schemaVersion must be major.minor");
    int unsupported = indexOf(errors, "unsupported schemaVersion");
    assertTrue(format >= 0, () -> "expected format error, got: " + errors);
    assertTrue(unsupported >= 0, () -> "expected unsupported error, got: " + errors);
    assertTrue(format < unsupported, () -> "format must precede unsupported, got: " + errors);
  }

  @Test
  void publisher_blankNameBlankUrlAndBackslashUrl() {
    PSComponentPackageManifest manifest = validBase();
    PSComponentPackageManifest.Publisher publisher = new PSComponentPackageManifest.Publisher();
    publisher.setName("  ");
    publisher.setUrl("");
    manifest.setPublisher(publisher);

    List<String> blankErrors = PSComponentPackageManifestValidator.validateCollecting(manifest);
    assertTrue(
        blankErrors.stream().anyMatch(e -> e.contains("publisher.name must not be blank")),
        () -> "expected publisher.name error, got: " + blankErrors);
    assertTrue(
        blankErrors.stream()
            .anyMatch(e -> e.contains("publisher.url must not be blank when present")),
        () -> "expected blank publisher.url error, got: " + blankErrors);

    publisher.setName("Percussion");
    publisher.setUrl("https:\\example.com\\logo.png");
    List<String> slashErrors = PSComponentPackageManifestValidator.validateCollecting(manifest);
    assertTrue(
        slashErrors.stream().anyMatch(e -> e.contains("publisher.url must not contain backslash")),
        () -> "expected backslash publisher.url error, got: " + slashErrors);
  }

  @Test
  void dependencies_nullEntryAndBlankNameCarryIndex() {
    PSComponentPackageManifest manifest = validBase();
    PSComponentPackageManifest.Dependency blank = new PSComponentPackageManifest.Dependency();
    blank.setName(" ");
    manifest.setDependencies(new ArrayList<>(Arrays.asList(null, blank)));

    List<String> errors = PSComponentPackageManifestValidator.validateCollecting(manifest);

    assertTrue(
        errors.stream().anyMatch(e -> e.contains("dependencies[0] is null")),
        () -> "expected dependencies[0] null, got: " + errors);
    assertTrue(
        errors.stream().anyMatch(e -> e.contains("dependencies[1].name is required")),
        () -> "expected dependencies[1].name required, got: " + errors);
  }

  @Test
  void catalog_gadgetKindRequiresTitleAndValidatesPaths() {
    PSComponentPackageManifest manifest = validBase();
    PSComponentPackageManifest.Catalog catalog = new PSComponentPackageManifest.Catalog();
    catalog.setKind("Gadget");
    catalog.setThumbnail("/etc/passwd");
    catalog.setIcon("assets\\icon.png");
    manifest.setCatalog(catalog);

    List<String> errors = PSComponentPackageManifestValidator.validateCollecting(manifest);

    assertTrue(
        errors.stream().anyMatch(e -> e.contains("catalog.title is required")),
        () -> "expected gadget catalog.title error, got: " + errors);
    assertTrue(
        errors.stream().anyMatch(e -> e.contains("catalog.thumbnail")),
        () -> "expected catalog.thumbnail error, got: " + errors);
    assertTrue(
        errors.stream().anyMatch(e -> e.contains("catalog.icon")),
        () -> "expected catalog.icon error, got: " + errors);

    // Title present + gadget kind exempts the installable-material check (issue #2771).
    catalog.setTitle("Dashboard gadget");
    catalog.setThumbnail("assets/thumb.png");
    catalog.setIcon("assets/icon.png");
    manifest.setContentTypes(null);
    List<String> gadgetOk = PSComponentPackageManifestValidator.validateCollecting(manifest);
    assertTrue(gadgetOk.isEmpty(), () -> "expected gadget without CT to pass, got: " + gadgetOk);
  }

  @Test
  void catalog_nonGadgetDoesNotRequireTitle() {
    PSComponentPackageManifest manifest = validBase();
    PSComponentPackageManifest.Catalog catalog = new PSComponentPackageManifest.Catalog();
    catalog.setKind("component");
    manifest.setCatalog(catalog);

    List<String> errors = PSComponentPackageManifestValidator.validateCollecting(manifest);

    assertTrue(
        errors.stream().noneMatch(e -> e.contains("catalog.title")),
        () -> "non-gadget must not require catalog.title, got: " + errors);
  }

  @Test
  void contentTypes_nullEntryBlankNameAndBadRef() {
    PSComponentPackageManifest manifest = validBase();
    PSComponentPackageManifest.ContentTypeRef bad = new PSComponentPackageManifest.ContentTypeRef();
    bad.setName(" ");
    bad.setRef("../evil");
    manifest.setContentTypes(new ArrayList<>(Arrays.asList(null, bad)));

    List<String> errors = PSComponentPackageManifestValidator.validateCollecting(manifest);

    assertTrue(
        errors.stream().anyMatch(e -> e.contains("contentTypes[0] is null")),
        () -> "expected contentTypes[0] null, got: " + errors);
    assertTrue(
        errors.stream().anyMatch(e -> e.contains("contentTypes[1].name is required")),
        () -> "expected contentTypes[1].name required, got: " + errors);
    assertTrue(
        errors.stream().anyMatch(e -> e.contains("contentTypes[1].ref")),
        () -> "expected contentTypes[1].ref path error, got: " + errors);
  }

  @Test
  void templates_nullEntryBlankNameBadSourceRefAndBindings() {
    PSComponentPackageManifest manifest = validBase();
    PSComponentPackageManifest.TemplateRef tpl = new PSComponentPackageManifest.TemplateRef();
    tpl.setName(" ");
    tpl.setSourceRef("/etc/passwd");
    PSComponentPackageManifest.Binding blankBinding = new PSComponentPackageManifest.Binding();
    blankBinding.setVariable("  ");
    tpl.setBindings(new ArrayList<>(Arrays.asList(null, blankBinding)));
    manifest.setTemplates(new ArrayList<>(Arrays.asList(null, tpl)));

    List<String> errors = PSComponentPackageManifestValidator.validateCollecting(manifest);

    assertTrue(
        errors.stream().anyMatch(e -> e.contains("templates[0] is null")),
        () -> "expected templates[0] null, got: " + errors);
    assertTrue(
        errors.stream().anyMatch(e -> e.contains("templates[1].name is required")),
        () -> "expected templates[1].name required, got: " + errors);
    assertTrue(
        errors.stream().anyMatch(e -> e.contains("templates[1].sourceRef")),
        () -> "expected templates[1].sourceRef path error, got: " + errors);
    assertTrue(
        errors.stream().anyMatch(e -> e.contains("templates[1].bindings[0] is null")),
        () -> "expected templates[1].bindings[0] null, got: " + errors);
    assertTrue(
        errors.stream()
            .anyMatch(e -> e.contains("templates[1].bindings[1].variable is required")),
        () -> "expected templates[1].bindings[1].variable required, got: " + errors);
  }

  @Test
  void slots_nullEntryBlankNameAndBadAssociations() {
    PSComponentPackageManifest manifest = validBase();
    PSComponentPackageManifest.SlotRef slot = new PSComponentPackageManifest.SlotRef();
    slot.setName(" ");
    PSComponentPackageManifest.SlotAssociation bad = new PSComponentPackageManifest.SlotAssociation();
    bad.setSlotId(0);
    bad.setTemplateId(-1);
    bad.setContentTypeId(0);
    slot.setAssociations(new ArrayList<>(Arrays.asList(null, bad)));
    manifest.setSlots(new ArrayList<>(Arrays.asList(null, slot)));

    List<String> errors = PSComponentPackageManifestValidator.validateCollecting(manifest);

    assertTrue(
        errors.stream().anyMatch(e -> e.contains("slots[0] is null")),
        () -> "expected slots[0] null, got: " + errors);
    assertTrue(
        errors.stream().anyMatch(e -> e.contains("slots[1].name is required")),
        () -> "expected slots[1].name required, got: " + errors);
    assertTrue(
        errors.stream().anyMatch(e -> e.contains("slots[1].associations[0] is null")),
        () -> "expected slots[1].associations[0] null, got: " + errors);
    assertTrue(
        errors.stream().anyMatch(e -> e.contains("associations[1].slotId must be positive")),
        () -> "expected slotId positive error, got: " + errors);
    assertTrue(
        errors.stream().anyMatch(e -> e.contains("associations[1].templateId must be positive")),
        () -> "expected templateId positive error, got: " + errors);
    assertTrue(
        errors.stream().anyMatch(e -> e.contains("associations[1].contentTypeId must be positive")),
        () -> "expected contentTypeId positive error, got: " + errors);
  }

  @Test
  void resources_nullEntryBadPathAndBadTarget() {
    PSComponentPackageManifest manifest = validBase();
    PSComponentPackageManifest.ResourceRef res = new PSComponentPackageManifest.ResourceRef();
    res.setPath("assets\\evil.css");
    res.setTarget("../outside.css");
    manifest.setResources(new ArrayList<>(Arrays.asList(null, res)));

    List<String> errors = PSComponentPackageManifestValidator.validateCollecting(manifest);

    assertTrue(
        errors.stream().anyMatch(e -> e.contains("resources[0] is null")),
        () -> "expected resources[0] null, got: " + errors);
    assertTrue(
        errors.stream().anyMatch(e -> e.contains("resources[1].path")),
        () -> "expected resources[1].path error, got: " + errors);
    assertTrue(
        errors.stream().anyMatch(e -> e.contains("resources[1].target")),
        () -> "expected resources[1].target error, got: " + errors);
  }

  @Test
  void resources_blankPathReportsRequiredOnly() {
    PSComponentPackageManifest manifest = validBase();
    PSComponentPackageManifest.ResourceRef res = new PSComponentPackageManifest.ResourceRef();
    res.setPath("  ");
    manifest.setResources(Collections.singletonList(res));

    List<String> errors = PSComponentPackageManifestValidator.validateCollecting(manifest);

    assertTrue(
        errors.stream().anyMatch(e -> e.contains("resources[0].path is required")),
        () -> "expected resources[0].path required, got: " + errors);
  }

  @Test
  void preferences_nullEntriesAndBlankNames() {
    PSComponentPackageManifest manifest = validBase();
    PSComponentPackageManifest.UserPreference userPref =
        new PSComponentPackageManifest.UserPreference();
    userPref.setName(" ");
    manifest.setUserPreferences(new ArrayList<>(Arrays.asList(null, userPref)));
    PSComponentPackageManifest.CssPreference cssPref =
        new PSComponentPackageManifest.CssPreference();
    cssPref.setName("");
    manifest.setCssPreferences(new ArrayList<>(Arrays.asList(null, cssPref)));

    List<String> errors = PSComponentPackageManifestValidator.validateCollecting(manifest);

    assertTrue(
        errors.stream().anyMatch(e -> e.contains("userPreferences[0] is null")),
        () -> "expected userPreferences[0] null, got: " + errors);
    assertTrue(
        errors.stream().anyMatch(e -> e.contains("userPreferences[1].name is required")),
        () -> "expected userPreferences[1].name required, got: " + errors);
    assertTrue(
        errors.stream().anyMatch(e -> e.contains("cssPreferences[0] is null")),
        () -> "expected cssPreferences[0] null, got: " + errors);
    assertTrue(
        errors.stream().anyMatch(e -> e.contains("cssPreferences[1].name is required")),
        () -> "expected cssPreferences[1].name required, got: " + errors);
  }

  @Test
  void installableMaterial_slotOnlyPassesWithoutTemplates() {
    // Issue #7389: slot packages (e.g. perc.nav/slots) carry installable slots[] and no templates.
    PSComponentPackageManifest manifest = validBase();
    manifest.setContentTypes(null);
    manifest.setTemplates(null);
    PSComponentPackageManifest.SlotRef slot = new PSComponentPackageManifest.SlotRef();
    slot.setName("titleContent");
    manifest.setSlots(Collections.singletonList(slot));

    List<String> errors = PSComponentPackageManifestValidator.validateCollecting(manifest);

    assertTrue(errors.isEmpty(), () -> "slot-only manifest must pass, got: " + errors);
  }

  @Test
  void installableMaterial_emptyManifestRequiresArtifacts() {
    PSComponentPackageManifest manifest = validBase();
    manifest.setContentTypes(null);
    manifest.setTemplates(null);
    manifest.setSlots(null);

    List<String> errors = PSComponentPackageManifestValidator.validateCollecting(manifest);

    assertTrue(
        errors.stream().anyMatch(e -> e.contains("at least one contentTypes")),
        () -> "expected installable-material error, got: " + errors);
  }

  @Test
  void errorOrdering_followsSectionSequence() {
    PSComponentPackageManifest manifest = validBase();
    manifest.setSchemaVersion("bad");
    manifest.setId(" ");
    PSComponentPackageManifest.Publisher publisher = new PSComponentPackageManifest.Publisher();
    publisher.setName("  ");
    manifest.setPublisher(publisher);
    manifest.setDependencies(Collections.singletonList(null));

    List<String> errors = PSComponentPackageManifestValidator.validateCollecting(manifest);

    int schema = indexOf(errors, "schemaVersion must be major.minor");
    int id = indexOf(errors, "id is required");
    int publisherError = indexOf(errors, "publisher.name must not be blank");
    int dep = indexOf(errors, "dependencies[0] is null");
    assertTrue(
        schema >= 0 && id >= 0 && publisherError >= 0 && dep >= 0,
        () -> "expected all section errors, got: " + errors);
    assertTrue(
        schema < id && id < publisherError && publisherError < dep,
        () -> "section order must be schema < identity < publisher < dependencies, got: " + errors);
  }

  @Test
  void validate_throwsWithJoinedMessage() {
    PSComponentPackageManifest manifest = new PSComponentPackageManifest();

    PSComponentPackageManifestException thrown =
        assertThrows(
            PSComponentPackageManifestException.class,
            () -> PSComponentPackageManifestValidator.validate(manifest));
    assertTrue(
        thrown.getMessage().contains("Invalid component package manifest"),
        () -> "unexpected message: " + thrown.getMessage());
  }

  @Test
  void validate_passesForValidBase() throws PSComponentPackageManifestException {
    PSComponentPackageManifestValidator.validate(validBase());
  }

  private static PSComponentPackageManifest validBase() {
    PSComponentPackageManifest manifest = new PSComponentPackageManifest();
    manifest.setSchemaVersion("1.0");
    manifest.setId("test.package");
    manifest.setName("Test");
    manifest.setVersion("1.0");
    PSComponentPackageManifest.ContentTypeRef ct = new PSComponentPackageManifest.ContentTypeRef();
    ct.setName("percTitle");
    ct.setRef("contentTypes/percTitle");
    manifest.setContentTypes(Collections.singletonList(ct));
    return manifest;
  }

  private static int indexOf(List<String> errors, String needle) {
    for (int i = 0; i < errors.size(); i++) {
      if (errors.get(i).contains(needle)) {
        return i;
      }
    }
    return -1;
  }
}
