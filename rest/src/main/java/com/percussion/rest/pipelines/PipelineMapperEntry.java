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

package com.percussion.rest.pipelines;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.ArrayList;
import java.util.List;

/**
 * One document ↔ backend mapping row for a native pipeline mapper write (MAP-01 / MAP-02 /
 * MAP-04 / MAP-05 / MAP-09). The ordered list on {@link PipelineMapper} is the replace unit:
 * order is preserved, rows can be added, removed, or reordered. Each row may carry a {@link
 * #condition} and a safe built-in {@link #transform} with {@link #transformArgs}.
 */
@XmlRootElement(name = "PipelineMapperEntry")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "One document field to backend field mapping row")
public class PipelineMapperEntry {

  /** Document-side field (JSON path / response property). Required, non-blank. */
  @Schema(
      description = "Document-side field projected by execute",
      requiredMode = Schema.RequiredMode.REQUIRED)
  private String documentField;

  /** Backend-side field (column, extension output, or adapter field). Required, non-blank. */
  @Schema(
      description = "Backend-side source field",
      requiredMode = Schema.RequiredMode.REQUIRED)
  private String backend;

  /**
   * Backend source kind: {@code COLUMN}, {@code EXTENSION}, or {@code OTHER}. Blank normalizes
   * to {@code OTHER} on persist; anything else is a 400.
   */
  @Schema(description = "Backend source kind (COLUMN, EXTENSION, or OTHER)")
  private String backendKind;

  /**
   * Optional single-predicate condition over the source row (MAP-05 / CND-01..02), e.g. {@code
   * qty > 5}. Blank/null means the mapping always applies; a false condition omits the document
   * field for that row at execute time. Grammar: {@code subject operator [operand]} with
   * {@code exists}, {@code notExists}, {@code ==}, {@code !=}, {@code >}, {@code >=}, {@code <},
   * {@code <=}, {@code contains}.
   */
  @Schema(description = "Optional per-mapping condition over the source row (blank = always apply)")
  private String condition;

  /**
   * Optional safe built-in transform, registered custom UDF (FN-02; extension-backed {@code
   * IPSUdfProcessor} or in-code registration), or identity applied to the backend value after it
   * is read (MAP-04 / FN-01..03, #8551): {@code identity}, {@code upper}, {@code lower}, {@code
   * trim}, {@code title}, {@code slug}, {@code length}, {@code default}, {@code prefix}, {@code
   * suffix}, {@code replace}, {@code coalesce}, {@code concat}, {@code multiply}, {@code add},
   * {@code subtract}, {@code divide}. Blank/null means identity. Unknown names and wrong
   * argument counts are a 400.
   */
  @Schema(description = "Optional safe built-in transform or registered UDF name (blank = identity)")
  private String transform;

  /**
   * Ordered transform arguments (FN-03, VAL-07): literal text, or Value-system operand tokens
   * {@code field:NAME} (source row), {@code param:NAME}, {@code user:NAME}, {@code header:NAME},
   * {@code cookie:NAME}, {@code cms:TABLE.COLUMN}, or {@code literal:TEXT}; empty when the
   * transform takes none.
   */
  @Schema(description = "Ordered transform arguments (literal text or Value-system operands)")
  private List<String> transformArgs = new ArrayList<>();

  public String getDocumentField() {
    return documentField;
  }

  public void setDocumentField(String documentField) {
    this.documentField = documentField;
  }

  public String getBackend() {
    return backend;
  }

  public void setBackend(String backend) {
    this.backend = backend;
  }

  public String getBackendKind() {
    return backendKind;
  }

  public void setBackendKind(String backendKind) {
    this.backendKind = backendKind;
  }

  public String getCondition() {
    return condition;
  }

  public void setCondition(String condition) {
    this.condition = condition;
  }

  public String getTransform() {
    return transform;
  }

  public void setTransform(String transform) {
    this.transform = transform;
  }

  public List<String> getTransformArgs() {
    return transformArgs;
  }

  public void setTransformArgs(List<String> transformArgs) {
    this.transformArgs = transformArgs != null ? transformArgs : new ArrayList<>();
  }
}
