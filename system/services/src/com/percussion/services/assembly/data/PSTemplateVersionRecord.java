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

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Lob;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import java.io.Serializable;
import java.util.Date;
import java.util.Objects;

/**
 * Durable row for one assembly-template version (#7569, parent #7546).
 *
 * <p>Slice 1 (#7568) captured in-memory {@link PSTemplateVersion} snapshots and durable DESN
 * lifecycle audit rows, but snapshots were never persisted: history died with the JVM and two saves
 * could share an optimistic-lock revision number. This entity is the durable version store:
 * one row per saved template revision with a canonical gap-free per-template {@code REVISION}
 * sequence ({@code MAX(REVISION)+1} assigned at save time by {@code PSTemplateVersionStore}),
 * independent of the entity {@code @Version} and of the audit log.
 *
 * <p>Physical DDL lives in {@code cmsTableDef.xml} ({@code PSX_TEMPLATE_VERSION}); this entity
 * is auto-discovered via {@code packagesToScan=com.percussion}.
 */
@Entity
@Table(
    name = "PSX_TEMPLATE_VERSION",
    uniqueConstraints = @UniqueConstraint(
        name = "UQ_TEMPLATE_VERSION_REVISION",
        columnNames = {"TEMPLATE_ID", "REVISION"}))
public class PSTemplateVersionRecord implements Serializable {

  private static final long serialVersionUID = 1L;

  @Id
  @Column(name = "VERSION_ID", nullable = false, length = 36)
  private String versionId;

  @Column(name = "TEMPLATE_ID", nullable = false)
  private long templateId;

  /** Canonical 1-based per-template revision assigned by the store (gap-free, unique). */
  @Column(name = "REVISION", nullable = false)
  private int revision;

  @Column(name = "TEMPLATE_NAME", length = 100)
  private String templateName;

  @Column(name = "ACTOR", length = 255)
  private String actor;

  @Column(name = "CAPTURED_AT", nullable = false)
  private Date capturedAt;

  @Lob
  @Column(name = "DESIGN_XML")
  private String designXml;

  @Column(name = "LABEL", length = 100)
  private String label;

  @Column(name = "ASSEMBLER", length = 256)
  private String assembler;

  @Column(name = "OUTPUT_FORMAT", length = 64)
  private String outputFormat;

  @Column(name = "BINDING_COUNT", nullable = false)
  private int bindingCount;

  @Column(name = "SLOT_COUNT", nullable = false)
  private int slotCount;

  @Column(name = "TEMPLATE_TEXT_LENGTH", nullable = false)
  private int templateTextLength;

  /** JPA only. */
  protected PSTemplateVersionRecord() {}

  /**
   * Build a durable row from a captured snapshot and its canonical revision.
   *
   * @param versionId row id (UUID string), never {@code null}
   * @param snapshot captured version snapshot, never {@code null}
   * @param revision canonical per-template revision ({@code >= 1})
   */
  public PSTemplateVersionRecord(String versionId, PSTemplateVersion snapshot, int revision) {
    this.versionId = Objects.requireNonNull(versionId, "versionId");
    Objects.requireNonNull(snapshot, "snapshot");
    if (revision < 1) {
      throw new IllegalArgumentException("revision must be >= 1");
    }
    this.templateId = snapshot.getTemplateId();
    this.revision = revision;
    this.templateName = emptyToNull(snapshot.getTemplateName());
    this.actor = emptyToNull(snapshot.getActor());
    this.capturedAt = parseCapturedAt(snapshot.getCapturedAt());
    this.designXml = emptyToNull(snapshot.getDesignXml());
    this.label = emptyToNull(snapshot.getLabel());
    this.assembler = emptyToNull(snapshot.getAssembler());
    this.outputFormat = emptyToNull(snapshot.getOutputFormat());
    this.bindingCount = snapshot.getBindingCount();
    this.slotCount = snapshot.getSlotCount();
    this.templateTextLength = snapshot.getTemplateTextLength();
  }

  /**
   * Convert back to the in-memory snapshot shape (revision becomes the canonical number).
   *
   * @return snapshot view of this row, never {@code null}
   */
  public PSTemplateVersion toSnapshot() {
    String at = capturedAt == null ? "" : capturedAt.toInstant().toString();
    return new PSTemplateVersion(
        templateId,
        orEmpty(templateName),
        revision,
        orEmpty(actor),
        at,
        orEmpty(designXml),
        orEmpty(label),
        orEmpty(assembler),
        orEmpty(outputFormat),
        bindingCount,
        slotCount,
        templateTextLength);
  }

  public String getVersionId() {
    return versionId;
  }

  public long getTemplateId() {
    return templateId;
  }

  public int getRevision() {
    return revision;
  }

  public String getTemplateName() {
    return templateName;
  }

  public String getActor() {
    return actor;
  }

  public Date getCapturedAt() {
    return capturedAt == null ? null : new Date(capturedAt.getTime());
  }

  public String getDesignXml() {
    return designXml;
  }

  public String getLabel() {
    return label;
  }

  public String getAssembler() {
    return assembler;
  }

  public String getOutputFormat() {
    return outputFormat;
  }

  public int getBindingCount() {
    return bindingCount;
  }

  public int getSlotCount() {
    return slotCount;
  }

  public int getTemplateTextLength() {
    return templateTextLength;
  }

  private static String emptyToNull(String value) {
    return (value == null || value.isEmpty()) ? null : value;
  }

  private static String orEmpty(String value) {
    return value == null ? "" : value;
  }

  private static Date parseCapturedAt(String capturedAt) {
    if (capturedAt == null || capturedAt.isBlank()) {
      return new Date();
    }
    try {
      return Date.from(java.time.Instant.parse(capturedAt.trim()));
    } catch (RuntimeException e) {
      return new Date();
    }
  }
}
