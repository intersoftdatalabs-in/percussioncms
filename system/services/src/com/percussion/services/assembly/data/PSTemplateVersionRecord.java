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
import java.util.Objects;
import java.util.UUID;

/**
 * JPA entity for {@code PSX_TEMPLATE_VERSIONS} — the durable template version store (#7546,
 * #7569).
 *
 * <p>Slice 1 (#7546) captured in-memory {@link PSTemplateVersion} snapshots and queryable DESN
 * audit rows, but history lived only in the audit log and the revision number mirrored the
 * optimistic-lock {@code @Version} (which can repeat across no-op merges). This entity persists
 * one row per template revision with a canonical gap-free per-template {@code REVISION_NO}
 * assigned by {@code PSTemplateVersionStore} (max + 1 in the write transaction), so history
 * survives restarts independently of the audit log and restore/compare endpoints have a stable
 * backing store.
 *
 * <p>Table DDL lives in {@code cmsTableDef.xml} ({@code PSX_TEMPLATE_VERSIONS},
 * {@code allowSchemaChanges="y"}); the unique {@code (TEMPLATE_ID, REVISION_NO)} constraint
 * guards against concurrent-save races (recording stays best-effort — a violation is
 * debug-logged, never fails the template save).
 */
@Entity
@Table(
    name = "PSX_TEMPLATE_VERSIONS",
    uniqueConstraints =
        @UniqueConstraint(
            name = "UQ_TPLVER_TEMPLATE_REV",
            columnNames = {"TEMPLATE_ID", "REVISION_NO"}))
public class PSTemplateVersionRecord implements Serializable {

  private static final long serialVersionUID = 1L;

  @Id
  @Column(name = "VERSION_ID", nullable = false, length = 36)
  private String versionId;

  @Column(name = "TEMPLATE_ID", nullable = false)
  private long templateId;

  @Column(name = "REVISION_NO", nullable = false)
  private int revision;

  @Column(name = "TEMPLATE_NAME", length = 255)
  private String templateName;

  @Column(name = "ACTOR", length = 255)
  private String actor;

  @Column(name = "CAPTURED_AT", length = 40)
  private String capturedAt;

  @Lob
  @Column(name = "DESIGN_XML")
  private String designXml;

  @Column(name = "LABEL", length = 512)
  private String label;

  @Column(name = "ASSEMBLER", length = 255)
  private String assembler;

  @Column(name = "OUTPUT_FORMAT", length = 64)
  private String outputFormat;

  @Column(name = "BINDING_COUNT", nullable = false)
  private int bindingCount;

  @Column(name = "SLOT_COUNT", nullable = false)
  private int slotCount;

  @Column(name = "TEMPLATE_TEXT_LENGTH", nullable = false)
  private int templateTextLength;

  /** JPA / reflective use only. */
  public PSTemplateVersionRecord() {}

  /**
   * Persist a captured snapshot under a store-assigned canonical revision.
   *
   * @param snapshot captured snapshot, never {@code null}
   * @param revision canonical gap-free per-template revision, must be {@code >= 1}
   * @return record, never {@code null}
   */
  public static PSTemplateVersionRecord from(PSTemplateVersion snapshot, int revision) {
    Objects.requireNonNull(snapshot, "snapshot");
    if (revision < 1) {
      throw new IllegalArgumentException("revision must be >= 1");
    }
    PSTemplateVersionRecord record = new PSTemplateVersionRecord();
    record.versionId = UUID.randomUUID().toString();
    record.templateId = snapshot.getTemplateId();
    record.revision = revision;
    record.templateName = snapshot.getTemplateName();
    record.actor = snapshot.getActor();
    record.capturedAt = snapshot.getCapturedAt();
    record.designXml = snapshot.getDesignXml();
    record.label = snapshot.getLabel();
    record.assembler = snapshot.getAssembler();
    record.outputFormat = snapshot.getOutputFormat();
    record.bindingCount = snapshot.getBindingCount();
    record.slotCount = snapshot.getSlotCount();
    record.templateTextLength = snapshot.getTemplateTextLength();
    return record;
  }

  /**
   * Back to the immutable snapshot view (canonical revision from this row).
   *
   * @return snapshot, never {@code null}
   */
  public PSTemplateVersion toSnapshot() {
    return new PSTemplateVersion(
        templateId,
        templateName,
        revision,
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

  public String getCapturedAt() {
    return capturedAt;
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
}
