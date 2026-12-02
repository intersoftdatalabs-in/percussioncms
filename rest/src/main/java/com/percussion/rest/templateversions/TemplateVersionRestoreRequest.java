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
package com.percussion.rest.templateversions;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonRootName;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;

/**
 * Wire DTO for a template version restore request (#7569): which recorded revision becomes the
 * new head revision (written via {@code IPSTemplateService.saveTemplate} so the audit trail stays
 * append-only).
 */
@XmlRootElement(name = "TemplateVersionRestoreRequest")
@JsonRootName("TemplateVersionRestoreRequest")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Restore a template to a previously recorded revision")
public class TemplateVersionRestoreRequest {

  @Schema(description = "Recorded revision to restore (1-based)", minimum = "1")
  private int revision;

  public TemplateVersionRestoreRequest() {}

  public TemplateVersionRestoreRequest(int revision) {
    this.revision = revision;
  }

  public int getRevision() {
    return revision;
  }

  public void setRevision(int revision) {
    this.revision = revision;
  }
}
