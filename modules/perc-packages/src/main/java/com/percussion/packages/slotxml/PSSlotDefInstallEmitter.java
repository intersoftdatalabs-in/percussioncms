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

package com.percussion.packages.slotxml;

import com.percussion.packages.manifest.PSComponentPackageManifest;
import com.percussion.packages.manifest.PSComponentPackageManifestException;
import com.percussion.packages.manifest.PSComponentPackageManifestIo;
import com.percussion.packages.manifest.PSComponentPackageManifestValidator;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.DirectoryStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Objects;

/**
 * Install-XML bridge for manifest-authored slots (issue #7389 / parent #2626).
 *
 * <p>Product packages no longer commit legacy {@code *.slotDef} install XML. Packages that carry
 * standalone assembly slots (first: {@code perc.nav} with its four nav slots) author a single
 * manifest at {@code slots/component-package.json} whose {@code slots[]} entries carry
 * install-fidelity fields (label, description, guid, finder, relationship, associations). This
 * emitter materializes the legacy {@code <name>.slotDef} files onto the package-build staging copy
 * so the deployer ({@code PSSlotDefDependencyHandler}) and the untouched {@code
 * *.mapping.properties} ({@code <name>.slotDef=SlotDef-N}) keep working byte-identically.
 *
 * <p>Mirrors {@code PSWidgetXmlInstallEmitter.materializeInstallWidgetXml} (batch A+B+C ship-exit
 * #2883/#2884/#2885): modern authoring wins only when no committed {@code *.slotDef} remains;
 * otherwise legacy sources are left alone and this emitter writes nothing.
 *
 * <p>Uses {@link Path#resolve(String)} / {@link Files} only — no hardcoded filesystem separators.
 */
public final class PSSlotDefInstallEmitter {

  /** Modern slot authoring directory under a product package root. */
  public static final String SLOTS_DIR_NAME = "slots";

  /** Manifest file name inside {@value #SLOTS_DIR_NAME}. */
  public static final String MANIFEST_FILE_NAME = "component-package.json";

  /** Legacy install file suffix (file name is {@code <slot name>.slotDef}). */
  public static final String SLOT_DEF_SUFFIX = ".slotDef";

  /**
   * First legacy {@code slot-type-association} row id. Legacy nav exports number association rows
   * from {@code 2}; the emitter reproduces that sequencing so materialized files match the retired
   * sources byte-for-byte.
   */
  static final int FIRST_ASSOCIATION_ROW_ID = 2;

  private PSSlotDefInstallEmitter() {
    // utility
  }

  /**
   * Whether the package root contains modern slot authoring sources under {@value
   * #SLOTS_DIR_NAME}.
   */
  public static boolean hasModernSlotSources(Path packageDir) {
    Objects.requireNonNull(packageDir, "packageDir");
    return Files.isRegularFile(packageDir.resolve(SLOTS_DIR_NAME).resolve(MANIFEST_FILE_NAME));
  }

  /**
   * Whether the package root still commits legacy {@code *.slotDef} install XML. When true, legacy
   * authoring wins and the emitter stays idle.
   */
  public static boolean hasCommittedSlotDef(Path packageDir) throws IOException {
    Objects.requireNonNull(packageDir, "packageDir");
    if (!Files.isDirectory(packageDir)) {
      return false;
    }
    try (DirectoryStream<Path> entries = Files.newDirectoryStream(packageDir)) {
      for (Path entry : entries) {
        if (Files.isRegularFile(entry)
            && entry.getFileName().toString().endsWith(SLOT_DEF_SUFFIX)) {
          return true;
        }
      }
    }
    return false;
  }

  /**
   * Materialize legacy {@code *.slotDef} install files from modern {@code slots/} sources.
   *
   * <p>Packages with committed {@code *.slotDef} are left alone (legacy authoring wins). Packages
   * without modern slot sources write nothing.
   *
   * @param packageDir product package source or staging copy (files are written beside the legacy
   *     location, i.e. the package root)
   * @return number of slotDef files written
   * @throws PSSlotDefException on missing/invalid manifest or unemittable slot data (fail closed)
   * @throws IOException on I/O failure
   */
  public static int materializeInstallSlotDefs(Path packageDir)
      throws PSSlotDefException, IOException {
    Objects.requireNonNull(packageDir, "packageDir");
    if (!Files.isDirectory(packageDir)) {
      return 0;
    }
    if (!hasModernSlotSources(packageDir)) {
      return 0;
    }
    // Packages with committed install slotDef XML are left alone (legacy leftovers).
    if (hasCommittedSlotDef(packageDir)) {
      return 0;
    }

    PSComponentPackageManifest manifest = readManifest(packageDir);
    List<String> errors = PSComponentPackageManifestValidator.validateCollecting(manifest);
    if (!errors.isEmpty()) {
      throw new PSSlotDefException(
          "Invalid slot manifest under " + packageDir + ": " + String.join("; ", errors));
    }
    List<PSComponentPackageManifest.SlotRef> slots = manifest.getSlots();
    if (slots == null || slots.isEmpty()) {
      throw new PSSlotDefException(
          "Slot manifest under " + packageDir + " carries no slots[] entries");
    }
    int written = 0;
    for (PSComponentPackageManifest.SlotRef slot : slots) {
      String fileName = slotFileName(slot);
      Path out = packageDir.resolve(fileName);
      Files.writeString(out, emitSlotDefXml(slot), StandardCharsets.UTF_8);
      written++;
    }
    return written;
  }

  /**
   * Legacy install file name for a manifest slot ({@code <name>.slotDef}).
   *
   * @throws PSSlotDefException when the slot has no usable name (fail closed)
   */
  public static String slotFileName(PSComponentPackageManifest.SlotRef slot)
      throws PSSlotDefException {
    Objects.requireNonNull(slot, "slot");
    String name = slot.getName();
    if (name == null || name.isBlank()) {
      throw new PSSlotDefException("Cannot emit install slotDef XML without slot name");
    }
    return name.strip() + SLOT_DEF_SUFFIX;
  }

  /**
   * Emit legacy {@code template-slot} install XML for one manifest slot, matching the retired
   * {@code *.slotDef} export shape (element order, indentation, empty-element forms) so nav install
   * stays byte-identical.
   *
   * @throws PSSlotDefException when install-identity fields are missing (fail closed)
   */
  public static String emitSlotDefXml(PSComponentPackageManifest.SlotRef slot)
      throws PSSlotDefException {
    Objects.requireNonNull(slot, "slot");
    requireText(slot.getName(), "slot name");
    // Install identity: the deployer keys slots by guid/finder/relationship, so a slots/
    // manifest that omits them cannot reinstall — fail closed instead of guessing.
    requireText(slot.getGuid(), "slots[].guid (deployer wire ID, e.g. 0-5-510)");
    requireText(slot.getFinderName(), "slots[].finderName");
    requireText(slot.getRelationshipName(), "slots[].relationshipName");

    int slotType = slot.getSlotType() != null ? slot.getSlotType() : 0;
    boolean systemSlot = slot.getSystemSlot() != null && slot.getSystemSlot();
    int version = slot.getVersion() != null ? slot.getVersion() : 2;

    StringBuilder xml = new StringBuilder();
    xml.append("<?xml version=\"1.0\" encoding=\"utf-8\"?>  <template-slot id=\"1\">\n");
    xml.append("    <guid>").append(escapeXml(slot.getGuid().strip())).append("</guid>\n");
    appendTextOrEmpty(xml, "description", slot.getDescription());
    appendTextOrEmpty(xml, "finder-arguments", slot.getFinderArguments());
    appendTextOrEmpty(xml, "finder-name", slot.getFinderName());
    appendTextOrEmpty(xml, "label", slot.getLabel());
    xml.append("    <name>").append(escapeXml(slot.getName().strip())).append("</name>\n");
    xml.append("    <relationship-name>")
        .append(escapeXml(slot.getRelationshipName().strip()))
        .append("</relationship-name>\n");
    appendAssociations(xml, slot.getAssociations());
    xml.append("    <slottype>").append(slotType).append("</slottype>\n");
    xml.append("    <system-slot>").append(systemSlot).append("</system-slot>\n");
    xml.append("    <version>").append(version).append("</version>\n");
    xml.append("  </template-slot>\n");
    return xml.toString();
  }

  private static void appendAssociations(
      StringBuilder xml, List<PSComponentPackageManifest.SlotAssociation> associations)
      throws PSSlotDefException {
    if (associations == null || associations.isEmpty()) {
      xml.append("    <slot-type-associations/>\n");
      return;
    }
    xml.append("    <slot-type-associations>\n");
    int rowId = FIRST_ASSOCIATION_ROW_ID;
    for (PSComponentPackageManifest.SlotAssociation assoc : associations) {
      if (assoc == null) {
        throw new PSSlotDefException("slots[].associations[] entry is null");
      }
      if (assoc.getSlotId() <= 0 || assoc.getTemplateId() <= 0 || assoc.getContentTypeId() <= 0) {
        throw new PSSlotDefException(
            "slots[].associations[] entry must carry positive deployer wire IDs");
      }
      xml.append("      <slot-type-association id=\"").append(rowId).append("\">\n");
      xml.append("        <slotid>").append(assoc.getSlotId()).append("</slotid>\n");
      xml.append("        <templateid>").append(assoc.getTemplateId()).append("</templateid>\n");
      xml.append("        <contenttypeid>")
          .append(assoc.getContentTypeId())
          .append("</contenttypeid>\n");
      xml.append("      </slot-type-association>\n");
      rowId++;
    }
    xml.append("    </slot-type-associations>\n");
  }

  private static void appendTextOrEmpty(StringBuilder xml, String element, String value) {
    if (value == null || value.isBlank()) {
      xml.append("    <").append(element).append("/>\n");
    } else {
      xml.append("    <")
          .append(element)
          .append(">")
          .append(escapeXml(value.strip()))
          .append("</")
          .append(element)
          .append(">\n");
    }
  }

  private static void requireText(String value, String field) throws PSSlotDefException {
    if (value == null || value.isBlank()) {
      throw new PSSlotDefException("Cannot emit install slotDef XML without " + field);
    }
  }

  private static PSComponentPackageManifest readManifest(Path packageDir)
      throws PSSlotDefException {
    Path manifestPath = packageDir.resolve(SLOTS_DIR_NAME).resolve(MANIFEST_FILE_NAME);
    try {
      return PSComponentPackageManifestIo.read(manifestPath);
    } catch (PSComponentPackageManifestException | IOException e) {
      throw new PSSlotDefException(
          "Cannot read slot manifest " + manifestPath + ": " + e.getMessage(), e);
    }
  }

  /** Minimal text-node escaping for emitter-controlled install XML. */
  static String escapeXml(String value) {
    StringBuilder out = new StringBuilder(value.length());
    for (int i = 0; i < value.length(); i++) {
      char c = value.charAt(i);
      switch (c) {
        case '&' -> out.append("&amp;");
        case '<' -> out.append("&lt;");
        case '>' -> out.append("&gt;");
        default -> out.append(c);
      }
    }
    return out.toString();
  }
}
