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

/**
 * Request to promote a page widget's local asset to a shared asset (Spec 998 Phase 4 / #8969,
 * gap G1).
 *
 * <p>The page and widget are identified by the request path ({@code
 * /pages/{id}/widgets/{widgetId}/asset/promote}); this payload carries only the widget definition
 * type the server needs to rebuild the asset-widget relationship plus the name and folder for the
 * new shared asset. {@code folderPath} is a CMS logical repository path in finder form without a
 * leading slash (for example {@code Assets/mysite/shared}), never an OS filesystem path.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
@XmlRootElement(name = "WidgetAssetPromoteRequest")
@Schema(
    name = "WidgetAssetPromoteRequest",
    description = "Promote a page widget local asset to a shared asset.")
public class WidgetAssetPromoteRequest {

  @Schema(
      name = "widgetType",
      description = "Widget definition id/type of the widget carrying the local asset.")
  private String widgetType;

  @Schema(name = "name", description = "Name for the new shared asset.")
  private String name;

  @Schema(
      name = "folderPath",
      description =
          "CMS logical folder path for the new shared asset, without a leading slash"
              + " (for example Assets/mysite/shared).")
  private String folderPath;

  public String getWidgetType() {
    return widgetType;
  }

  public void setWidgetType(String widgetType) {
    this.widgetType = widgetType;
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

  @Override
  public String toString() {
    return "WidgetAssetPromoteRequest [widgetType="
        + widgetType
        + ", name="
        + name
        + ", folderPath="
        + folderPath
        + "]";
  }
}
