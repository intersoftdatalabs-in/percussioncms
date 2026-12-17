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
 * Request for name-similarity mapper auto-mapping ("Guess", MAP-06). Both lists are optional:
 * {@code documentFields} supplies candidate document field names and {@code backendColumns}
 * supplies candidate backend columns. When {@code backendColumns} is empty the adaptor derives
 * live columns from the resource's datasource-bound SQL backend tank (or its existing {@code
 * COLUMN} mappings). The guess is a preview — nothing is persisted; callers save the returned
 * rows through {@code PUT .../mapper}.
 */
@XmlRootElement(name = "PipelineMapperGuessRequest")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Optional candidate lists for mapper Guess auto-mapping (MAP-06)")
public class PipelineMapperGuessRequest {

  /** Candidate document field names (for example {@code id}, {@code order/id}). */
  @Schema(description = "Candidate document field names")
  private List<String> documentFields = new ArrayList<>();

  /** Candidate backend columns (bare or {@code alias.COLUMN}); empty derives live metadata. */
  @Schema(description = "Candidate backend columns; empty derives from the resource backend tank")
  private List<String> backendColumns = new ArrayList<>();

  public List<String> getDocumentFields() {
    if (documentFields == null) {
      documentFields = new ArrayList<>();
    }
    return documentFields;
  }

  public void setDocumentFields(List<String> documentFields) {
    this.documentFields =
        documentFields != null ? new ArrayList<>(documentFields) : new ArrayList<>();
  }

  public List<String> getBackendColumns() {
    if (backendColumns == null) {
      backendColumns = new ArrayList<>();
    }
    return backendColumns;
  }

  public void setBackendColumns(List<String> backendColumns) {
    this.backendColumns =
        backendColumns != null ? new ArrayList<>(backendColumns) : new ArrayList<>();
  }
}
