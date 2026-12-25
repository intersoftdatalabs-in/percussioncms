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
 * Request to detach a page widget's shared asset to a new local asset (Spec 998 Phase 4 / #8969,
 * gap G2). The page and widget are identified by the request path ({@code
 * /pages/{id}/widgets/{widgetId}/asset/detach}); this payload carries only the widget definition
 * type the server needs to rebuild the asset-widget relationship.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
@XmlRootElement(name = "WidgetAssetDetachRequest")
@Schema(
    name = "WidgetAssetDetachRequest",
    description = "Detach a page widget shared asset to a local asset.")
public class WidgetAssetDetachRequest {

  @Schema(
      name = "widgetType",
      description = "Widget definition id/type of the widget carrying the shared asset.")
  private String widgetType;

  public String getWidgetType() {
    return widgetType;
  }

  public void setWidgetType(String widgetType) {
    this.widgetType = widgetType;
  }

  @Override
  public String toString() {
    return "WidgetAssetDetachRequest [widgetType=" + widgetType + "]";
  }
}
