/*
 * Copyright 1999-2025 Percussion Software, Inc.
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

// REFACTORED: CP-JAVA11
package com.percussion.sitemanage.service;

import com.fasterxml.jackson.annotation.JsonRootName;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.ArrayList;
import java.util.List;
import net.sf.oval.constraint.AssertValid;
import net.sf.oval.constraint.NotBlank;
import net.sf.oval.constraint.NotNull;

/** Represents all templates associated with a site, including creation, assignment, and import. */
@XmlRootElement(name = "SiteTemplates")
@JsonRootName("SiteTemplates")
public class PSSiteTemplates {

  @AssertValid private List<CreateTemplate> createTemplates = new ArrayList<>();

  @AssertValid private List<AssignTemplate> assignTemplates = new ArrayList<>();

  private ImportTemplate importTemplate = new ImportTemplate();

  public List<CreateTemplate> getCreateTemplates() {
    return createTemplates;
  }

  public void setCreateTemplates(List<CreateTemplate> createTemplates) {
    this.createTemplates = createTemplates;
  }

  public List<AssignTemplate> getAssignTemplates() {
    return assignTemplates;
  }

  public void setAssignTemplates(List<AssignTemplate> assignTemplates) {
    this.assignTemplates = assignTemplates;
  }

  public ImportTemplate getImportTemplate() {
    return importTemplate;
  }

  public void setImportTemplate(ImportTemplate importTemplate) {
    this.importTemplate = importTemplate;
  }

  /** Represents a template to be created for a site. */
  public static class CreateTemplate extends Template {

    // Constraints live on the fields: OVal (used by PSSiteTemplateService.validate) enforces
    // field annotations, while setter-parameter annotations were silently ignored, so blank
    // create entries passed validation and failed downstream (#9282).
    @NotBlank @NotNull private String name;

    @NotBlank @NotNull private String sourceTemplateId;

    public String getName() {
      return name;
    }

    public void setName(String name) {
      this.name = name;
    }

    public String getSourceTemplateId() {
      return sourceTemplateId;
    }

    public void setSourceTemplateId(String sourceTemplateId) {
      this.sourceTemplateId = sourceTemplateId;
    }
  }

  /** Represents a template to be imported for a site. */
  public static class ImportTemplate extends Template {
    private String url;

    public String getUrl() {
      return url;
    }

    public void setUrl(String url) {
      this.url = url;
    }
  }
}
