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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

package com.percussion.rest.pages;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.ArrayList;
import java.util.List;

/**
 * Cross-page usage/impact of a page widget's asset (Spec 998 Phase 4 / #8969, gap G6).
 *
 * <p>Backs the visual editor's asset usage drawer: {@code usageCount} counts the referencing
 * pages and templates ({@code referencingPages} + {@code referencingTemplates}), so editing a
 * shared asset used elsewhere can warn before the change is made. {@code folderPath} is a CMS
 * logical repository path, never an OS filesystem path.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
@XmlRootElement(name = "WidgetAssetUsage")
@Schema(
    name = "WidgetAssetUsage",
    description = "Cross-page usage/impact of a page widget asset.")
public class WidgetAssetUsage {

  @Schema(name = "assetId", description = "Id of the widget asset item.")
  private String assetId;

  @Schema(name = "name", description = "Name of the widget asset.")
  private String name;

  @Schema(
      name = "folderPath",
      description = "CMS logical folder path of the widget asset, if it has one.")
  private String folderPath;

  @Schema(
      name = "scope",
      description = "Asset scope as attached to the widget: shared or local.")
  private String scope;

  @Schema(
      name = "usageCount",
      description = "Total referencing pages and templates (pages + templates).")
  private int usageCount;

  @Schema(
      name = "referencingPages",
      description = "Names of pages that reference this asset, never null.")
  private List<String> referencingPages = new ArrayList<>();

  @Schema(
      name = "referencingTemplates",
      description = "Names of templates that reference this asset, never null.")
  private List<String> referencingTemplates = new ArrayList<>();

  public String getAssetId() {
    return assetId;
  }

  public void setAssetId(String assetId) {
    this.assetId = assetId;
  }

  public String getName() {
    return name;
  }

  public void setName(String name) {
    this.name = name;
  }

  public String getFolderPath() {
    return folderPath;
  }

  public void setFolderPath(String folderPath) {
    this.folderPath = folderPath;
  }

  public String getScope() {
    return scope;
  }

  public void setScope(String scope) {
    this.scope = scope;
  }

  public int getUsageCount() {
    return usageCount;
  }

  public void setUsageCount(int usageCount) {
    this.usageCount = usageCount;
  }

  public List<String> getReferencingPages() {
    return referencingPages;
  }

  public void setReferencingPages(List<String> referencingPages) {
    this.referencingPages = referencingPages == null ? new ArrayList<>() : referencingPages;
  }

  public List<String> getReferencingTemplates() {
    return referencingTemplates;
  }

  public void setReferencingTemplates(List<String> referencingTemplates) {
    this.referencingTemplates =
        referencingTemplates == null ? new ArrayList<>() : referencingTemplates;
  }

  @Override
  public String toString() {
    return "WidgetAssetUsage [assetId="
        + assetId
        + ", name="
        + name
        + ", folderPath="
        + folderPath
        + ", scope="
        + scope
        + ", usageCount="
        + usageCount
        + ", referencingPages="
        + referencingPages
        + ", referencingTemplates="
        + referencingTemplates
        + "]";
  }
}
