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
 * Result of a widget asset scope change (promote local-to-shared or detach shared-to-local, Spec
 * 998 Phase 4 / #8969, gaps G1/G2).
 *
 * <p>{@code scope} is {@code shared} after a promote and {@code local} after a detach, matching
 * {@link Widget#getScope()} values. {@code folderPath} is a CMS logical repository path (never an
 * OS filesystem path) and may be {@code null} for a detached local asset that has no folder.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
@XmlRootElement(name = "WidgetAssetScopeChange")
@Schema(
    name = "WidgetAssetScopeChange",
    description = "Resulting widget asset after a promote/detach scope change.")
public class WidgetAssetScopeChange {

  /** Scope of a shared (template-level) widget asset. */
  public static final String SCOPE_SHARED = "shared";

  /** Scope of a local (page-owned inline) widget asset. */
  public static final String SCOPE_LOCAL = "local";

  @Schema(name = "assetId", description = "Id of the resulting asset item.")
  private String assetId;

  @Schema(name = "name", description = "Name of the resulting asset.")
  private String name;

  @Schema(
      name = "folderPath",
      description = "CMS logical folder path of the resulting asset, if it has one.")
  private String folderPath;

  @Schema(name = "type", description = "Content type name of the resulting asset.")
  private String type;

  @Schema(
      name = "scope",
      description = "Resulting asset scope: shared after promote, local after detach.")
  private String scope;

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

  public String getType() {
    return type;
  }

  public void setType(String type) {
    this.type = type;
  }

  public String getScope() {
    return scope;
  }

  public void setScope(String scope) {
    this.scope = scope;
  }

  @Override
  public String toString() {
    return "WidgetAssetScopeChange [assetId="
        + assetId
        + ", name="
        + name
        + ", folderPath="
        + folderPath
        + ", type="
        + type
        + ", scope="
        + scope
        + "]";
  }
}
