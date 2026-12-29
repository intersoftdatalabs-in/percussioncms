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

package com.percussion.rest.pages;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.percussion.rest.assets.Asset;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.List;

/**
 * Represents a Widget. Sunny Sal: "Widget ka hero, content ka zero!"
 *
 * <p>Wire getters return plain types (not {@code Optional}) so Jackson/CXF JSON emits widget
 * fields when set instead of Optional-bean {@code empty}/{@code present} keys.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
@XmlRootElement(name = "Widget")
@Schema(name = "Widget", description = "Represents a Widget.")
public class Widget implements Cloneable {

  public static final String SCOPE_LOCAL = "local";
  public static final String SCOPE_SHARED = "shared";

  @Schema(name = "id", description = "Id of the widget.")
  private String id;

  @Schema(name = "name", description = "Name of the widget.")
  private String name;

  @Schema(name = "type", description = "Type of widget.")
  private String type;

  @Schema(name = "scope", description = "Scope of the widget.", allowableValues = "local,shared")
  private String scope;

  @Schema(name = "editable", description = "Denotes if widget is editable.")
  private Boolean editable;

  @Schema(
      name = "description",
      description =
          "Widget instance description (#9488); applied on save only for widgets in"
              + " unlocked page regions. Null leaves the stored description unchanged.")
  private String description;

  @Schema(
      name = "properties",
      description =
          "Key/value widget properties as JSON-value rows (#9488); applied on save only"
              + " for widgets in unlocked page regions. Null leaves stored properties"
              + " unchanged; an empty list clears them.")
  private List<WidgetProperty> properties;

  @Schema(
      name = "cssProperties",
      description =
          "Key/value CSS properties as JSON-value rows (#9488); applied on save only for"
              + " widgets in unlocked page regions. Null leaves stored CSS properties"
              + " unchanged; an empty list clears them.")
  private List<WidgetProperty> cssProperties;

  @Schema(name = "asset", description = "Asset within the widget.")
  private Asset asset;

  @Schema(
      name = "duplicateOfId",
      description =
          "Id of the existing widget this id-less widget duplicates (#9370); the server"
              + " clones its configuration (properties, CSS properties, description) onto"
              + " the new instance. Ignored when id is present.")
  private String duplicateOfId;

  public Widget() {
    // Required for JSON
  }

  /** Gets the widget id. */
  public String getId() {
    return id;
  }

  public void setId(String id) {
    this.id = id;
  }

  /** Gets the widget name. */
  public String getName() {
    return name;
  }

  public void setName(String name) {
    this.name = name;
  }

  /** Gets the widget type. */
  public String getType() {
    return type;
  }

  public void setType(String type) {
    this.type = type;
  }

  /** Gets the widget scope. */
  public String getScope() {
    return scope;
  }

  public void setScope(String scope) {
    this.scope = scope;
  }

  /** Gets whether the widget is editable. */
  public Boolean getEditable() {
    return editable;
  }

  public void setEditable(Boolean editable) {
    this.editable = editable;
  }

  /** Gets the asset within the widget. */
  public Asset getAsset() {
    return asset;
  }

  public void setAsset(Asset asset) {
    this.asset = asset;
  }

  /** Gets the widget description (#9488). */
  public String getDescription() {
    return description;
  }

  public void setDescription(String description) {
    this.description = description;
  }

  /** Gets the key/value widget properties (#9488). */
  public List<WidgetProperty> getProperties() {
    return properties;
  }

  public void setProperties(List<WidgetProperty> properties) {
    this.properties = properties;
  }

  /** Gets the key/value CSS properties (#9488). */
  public List<WidgetProperty> getCssProperties() {
    return cssProperties;
  }

  public void setCssProperties(List<WidgetProperty> cssProperties) {
    this.cssProperties = cssProperties;
  }

  /** Gets the duplicate-of widget id (#9370). */
  public String getDuplicateOfId() {
    return duplicateOfId;
  }

  public void setDuplicateOfId(String duplicateOfId) {
    this.duplicateOfId = duplicateOfId;
  }

  @Override
  protected Widget clone() throws CloneNotSupportedException {
    return (Widget) super.clone();
  }
}
