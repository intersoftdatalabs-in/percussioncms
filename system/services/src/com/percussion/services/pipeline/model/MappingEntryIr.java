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

package com.percussion.services.pipeline.model;

import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

/**
 * One document ↔ backend mapping row.
 *
 * <p>Conditional mappings (MAP-05 / CND-01..02, parent #1690): {@link #condition} is a
 * single-predicate expression over the source row (same grammar as hook conditions); blank
 * means the mapping always applies. Mapper transforms (MAP-04 / FN-01..03, VAL-07): {@link
 * #transform} names a safe built-in function from {@code PSPipelineMappingEvaluator}, a
 * registered custom UDF from {@code PSPipelineUdfRegistry} (extension-backed or in-code), or
 * identity; {@link #transformArgs} carries ordered literal or Value-system operand tokens
 * ({@code field:}, {@code param:}, {@code user:}, {@code header:}, {@code cookie:}, {@code
 * cms:}, {@code literal:}). Both are executed at runtime: in the HTTP adapter's row mapping and
 * in the SQL post-projection step.
 */
public class MappingEntryIr {

  public static final String BACKEND_KIND_COLUMN = "COLUMN";
  public static final String BACKEND_KIND_EXTENSION = "EXTENSION";
  public static final String BACKEND_KIND_OTHER = "OTHER";

  private String documentField;
  private String backend;
  private String backendKind = BACKEND_KIND_OTHER;
  private String condition;
  private String transform;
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
    this.backendKind = backendKind != null ? backendKind : BACKEND_KIND_OTHER;
  }

  /**
   * Optional single-predicate condition over the source row (e.g. {@code qty > 5}); {@code null}
   * or blank means the mapping always applies.
   */
  public String getCondition() {
    return condition;
  }

  public void setCondition(String condition) {
    this.condition = condition;
  }

  /** Optional safe built-in/UDF transform name (see {@code PSPipelineMappingEvaluator}). */
  public String getTransform() {
    return transform;
  }

  public void setTransform(String transform) {
    this.transform = transform;
  }

  /** Ordered literal transform arguments; never {@code null}, empty when the transform takes none. */
  public List<String> getTransformArgs() {
    return transformArgs;
  }

  public void setTransformArgs(List<String> transformArgs) {
    this.transformArgs = transformArgs != null ? new ArrayList<>(transformArgs) : new ArrayList<>();
  }

  @Override
  public boolean equals(Object o) {
    if (this == o) {
      return true;
    }
    if (!(o instanceof MappingEntryIr that)) {
      return false;
    }
    return Objects.equals(documentField, that.documentField)
        && Objects.equals(backend, that.backend)
        && Objects.equals(backendKind, that.backendKind)
        && Objects.equals(condition, that.condition)
        && Objects.equals(transform, that.transform)
        && Objects.equals(transformArgs, that.transformArgs);
  }

  @Override
  public int hashCode() {
    return Objects.hash(documentField, backend, backendKind, condition, transform, transformArgs);
  }
}
