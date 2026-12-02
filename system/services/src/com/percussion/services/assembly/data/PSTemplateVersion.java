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
package com.percussion.services.assembly.data;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.Instant;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.Optional;

/**
 * Immutable snapshot of a single assembly-template version (#7546).
 *
 * <p>Assembly templates ({@link PSAssemblyTemplate}) carry an optimistic-lock {@code version} but
 * no version history: saves overwrite the row and the product cannot restore a previous template,
 * compare against one, or show who changed what. This value object is the foundation for template
 * versioning aligned with content versioning: one instance per saved template revision, holding
 * the design-XML definition plus the metadata needed for history, compare, and audit-trail views.
 *
 * <p>Instances are Jackson-serializable so a future REST/sitemanage read surface can expose them
 * without a mapping layer. The {@code versionNumber} mirrors the entity optimistic-lock version
 * when known (see {@code PSTemplateVersionRecorder}); the durable version store, restore, and
 * compare endpoints are follow-on slices recorded on #7546.
 */
public final class PSTemplateVersion {

  private final long templateId;
  private final String templateName;
  private final int versionNumber;
  private final String actor;
  private final String capturedAt;
  private final String designXml;
  private final String label;
  private final String assembler;
  private final String outputFormat;
  private final int bindingCount;
  private final int slotCount;
  private final int templateTextLength;

  /**
   * Create a snapshot with explicit fields. Prefer {@link #capture(PSAssemblyTemplate, int,
   * String, Instant)} for snapshots taken from a live template.
   */
  public PSTemplateVersion(
      long templateId,
      String templateName,
      int versionNumber,
      String actor,
      String capturedAt,
      String designXml,
      String label,
      String assembler,
      String outputFormat,
      int bindingCount,
      int slotCount,
      int templateTextLength) {
    if (versionNumber < 1) {
      throw new IllegalArgumentException("versionNumber must be >= 1");
    }
    this.templateId = templateId;
    this.templateName = templateName == null ? "" : templateName;
    this.versionNumber = versionNumber;
    this.actor = (actor == null || actor.isBlank()) ? "unknown" : actor.trim();
    this.capturedAt = capturedAt == null ? "" : capturedAt;
    this.designXml = designXml == null ? "" : designXml;
    this.label = label == null ? "" : label;
    this.assembler = assembler == null ? "" : assembler;
    this.outputFormat = outputFormat == null ? "" : outputFormat;
    this.bindingCount = Math.max(0, bindingCount);
    this.slotCount = Math.max(0, slotCount);
    this.templateTextLength = Math.max(0, templateTextLength);
  }

  /**
   * Capture a snapshot from a live template. Design-XML serialization is best-effort: when {@code
   * toXML()} fails the snapshot still records scalar metadata with an empty definition.
   *
   * @param template source template, never {@code null}
   * @param versionNumber 1-based per-template revision, must be {@code >= 1}
   * @param actor operator responsible for this revision; blank becomes {@code "unknown"}
   * @param capturedAt capture time; {@code null} becomes {@link Instant#now()}
   * @return snapshot, never {@code null}
   */
  public static PSTemplateVersion capture(
      PSAssemblyTemplate template, int versionNumber, String actor, Instant capturedAt) {
    Objects.requireNonNull(template, "template");
    String xml;
    try {
      xml = template.toXML();
    } catch (Exception e) {
      xml = "";
    }
    String text = template.getTemplate();
    int slots = 0;
    try {
      slots = template.getSlots().size();
    } catch (RuntimeException e) {
      slots = 0;
    }
    int bindings = 0;
    try {
      bindings = template.getBindings().size();
    } catch (RuntimeException e) {
      bindings = 0;
    }
    String format = "";
    try {
      var outputFormat = template.getOutputFormat();
      format = outputFormat == null ? "" : outputFormat.name();
    } catch (RuntimeException e) {
      format = "";
    }
    Instant at = capturedAt == null ? Instant.now() : capturedAt;
    long id = 0L;
    try {
      var guid = template.getGUID();
      id = guid == null ? 0L : guid.longValue();
    } catch (RuntimeException e) {
      id = 0L;
    }
    return new PSTemplateVersion(
        id,
        template.getName(),
        versionNumber,
        actor,
        DateTimeFormatter.ISO_INSTANT.format(at),
        xml,
        template.getLabel(),
        template.getAssembler(),
        format,
        bindings,
        slots,
        text == null ? 0 : text.length());
  }

  /**
   * Field-level change notes from {@code older} to this snapshot, for "compare against a previous
   * template version" views. A {@code null} older snapshot yields a single "initial version" note.
   *
   * @param older previous revision of the same template, may be {@code null}
   * @return change notes, never {@code null} (empty when nothing observable changed)
   */
  public List<String> summarizeChangesSince(PSTemplateVersion older) {
    var notes = new ArrayList<String>();
    if (older == null) {
      notes.add("initial version (no previous version to compare)");
      return notes;
    }
    noteChange(notes, "name", older.templateName, templateName);
    noteChange(notes, "label", older.label, label);
    noteChange(notes, "assembler", older.assembler, assembler);
    noteChange(notes, "output format", older.outputFormat, outputFormat);
    noteCountChange(notes, "bindings", older.bindingCount, bindingCount);
    noteCountChange(notes, "slots", older.slotCount, slotCount);
    if (older.templateTextLength != templateTextLength) {
      notes.add(
          "template text changed ("
              + older.templateTextLength
              + " chars -> "
              + templateTextLength
              + " chars)");
    }
    if (!Objects.equals(older.designXml, designXml)
        && older.templateTextLength == templateTextLength
        && older.bindingCount == bindingCount) {
      notes.add("template definition changed");
    }
    return notes;
  }

  private static void noteChange(List<String> notes, String field, String before, String after) {
    if (!Objects.equals(before, after)) {
      notes.add(field + ": '" + before + "' -> '" + after + "'");
    }
  }

  private static void noteCountChange(List<String> notes, String field, int before, int after) {
    if (before != after) {
      notes.add(field + ": " + before + " -> " + after);
    }
  }

  /** Template row id ({@code TEMPLATE_ID}), {@code 0} when unknown. */
  @JsonProperty
  public long getTemplateId() {
    return templateId;
  }

  /** Template name at capture time. */
  @JsonProperty
  public String getTemplateName() {
    return templateName;
  }

  /** 1-based per-template revision. */
  @JsonProperty
  public int getVersionNumber() {
    return versionNumber;
  }

  /** Operator responsible for this revision ({@code "unknown"} when unresolved). */
  @JsonProperty
  public String getActor() {
    return actor;
  }

  /** Capture time, ISO-8601 instant string. */
  @JsonProperty
  public String getCapturedAt() {
    return capturedAt;
  }

  /** Full design-XML definition at capture time (may be empty when serialization failed). */
  @JsonProperty
  public String getDesignXml() {
    return designXml;
  }

  /** Template label at capture time. */
  @JsonProperty
  public String getLabel() {
    return label;
  }

  /** Assembler name at capture time. */
  @JsonProperty
  public String getAssembler() {
    return assembler;
  }

  /** Output format name at capture time. */
  @JsonProperty
  public String getOutputFormat() {
    return outputFormat;
  }

  /** Binding count at capture time. */
  @JsonProperty
  public int getBindingCount() {
    return bindingCount;
  }

  /** Slot count at capture time. */
  @JsonProperty
  public int getSlotCount() {
    return slotCount;
  }

  /** Template text length at capture time. */
  @JsonProperty
  public int getTemplateTextLength() {
    return templateTextLength;
  }

  /** Template name wrapped for safer access. */
  @JsonIgnore
  public Optional<String> getTemplateNameOptional() {
    return templateName.isEmpty() ? Optional.empty() : Optional.of(templateName);
  }

  @Override
  public boolean equals(Object obj) {
    if (this == obj) {
      return true;
    }
    if (!(obj instanceof PSTemplateVersion other)) {
      return false;
    }
    return templateId == other.templateId
        && versionNumber == other.versionNumber
        && bindingCount == other.bindingCount
        && slotCount == other.slotCount
        && templateTextLength == other.templateTextLength
        && Objects.equals(templateName, other.templateName)
        && Objects.equals(actor, other.actor)
        && Objects.equals(capturedAt, other.capturedAt)
        && Objects.equals(designXml, other.designXml)
        && Objects.equals(label, other.label)
        && Objects.equals(assembler, other.assembler)
        && Objects.equals(outputFormat, other.outputFormat);
  }

  @Override
  public int hashCode() {
    return Objects.hash(
        templateId,
        templateName,
        versionNumber,
        actor,
        capturedAt,
        designXml,
        label,
        assembler,
        outputFormat,
        bindingCount,
        slotCount,
        templateTextLength);
  }

  @Override
  public String toString() {
    return "PSTemplateVersion{templateId="
        + templateId
        + ", templateName='"
        + templateName
        + "', versionNumber="
        + versionNumber
        + ", actor='"
        + actor
        + "', capturedAt='"
        + capturedAt
        + "'}";
  }
}
