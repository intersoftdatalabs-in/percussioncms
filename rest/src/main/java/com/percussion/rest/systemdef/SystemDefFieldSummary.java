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

package com.percussion.rest.systemdef;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;

/**
 * Field row from the content-editor system definition. GET catalog; PUT patches field properties
 * on existing fields. POST {@code /systemdef/fields} uses {@code name} (required) plus optional
 * {@code dataType}, {@code searchable}, occurrence / required, and field properties. {@code
 * readOnly} is read-only.
 *
 * <p>Field properties mirror {@code ContentTypeField}: display label / control / mnemonic / error
 * label, storage size (set on add; unchanged on PUT), default value, mime type mode/value,
 * preview/clear-binary flags, and full-text search flags.
 */
@XmlRootElement(name = "SystemDefField")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "System definition field summary")
public class SystemDefFieldSummary {

  private String name;
  private String dataType;
  private Boolean searchable;
  private Boolean required;
  private Boolean readOnly;
  private String occurrence;

  @Schema(description = "Display label when resolved from the display mapping")
  private String label;

  @Schema(description = "Control name when resolved from the display mapping")
  private String control;

  @Schema(
      description =
          "Backend storage size / data format (e.g. 255, max). Set on add; PUT accepts only the"
              + " existing value (a schema migration is required to change it).")
  private String storageSize;

  @Schema(description = "Default value literal text. Blank clears on PUT detail.")
  private String defaultValue;

  @Schema(
      description =
          "Mime type mode: default | fromSelection | fromExtField | fromMimeTypeField.",
      allowableValues = {"default", "fromSelection", "fromExtField", "fromMimeTypeField"})
  private String mimeTypeMode;

  @Schema(
      description =
          "Mime type string (for fromSelection) or field name (for fromExtField /"
              + " fromMimeTypeField).")
  private String mimeTypeValue;

  @Schema(description = "Single-character ALT shortcut mnemonic (access key). Blank clears.")
  private String mnemonic;

  @Schema(description = "Validation error label text. Blank clears.")
  private String errorLabel;

  @Schema(description = "True when the field is shown in preview")
  private Boolean showInPreview;

  @Schema(description = "True when a binary field shows the clear-field checkbox")
  private Boolean showClearBinary;

  @Schema(
      description =
          "True when the field is included in the full-text multi-field query (visible to the"
              + " global query). Mirrors visibleToGlobalQuery; when both are supplied,"
              + " visibleToGlobalQuery wins.")
  private Boolean includeInMultiFieldQuery;

  @Schema(
      description =
          "True when the field is visible to the full-text global (multi-field) query on"
              + " PSSearchProperties. Explicit alias of includeInMultiFieldQuery; GET returns both"
              + " with the same value.")
  private Boolean visibleToGlobalQuery;

  @Schema(
      description =
          "True when search transformation is enabled for the field. Enabling also marks the"
              + " field visible to the global query. A lock-forced value (binary data types) is"
              + " 400 when a patch changes it.")
  private Boolean enableTransformation;

  @Schema(description = "True when field content is tokenized as a single search token")
  private Boolean tokenizeSearchContent;

  public SystemDefFieldSummary() {}

  public String getName() {
    return name;
  }

  public void setName(String name) {
    this.name = name;
  }

  public String getDataType() {
    return dataType;
  }

  public void setDataType(String dataType) {
    this.dataType = dataType;
  }

  public Boolean getSearchable() {
    return searchable;
  }

  public void setSearchable(Boolean searchable) {
    this.searchable = searchable;
  }

  public Boolean getRequired() {
    return required;
  }

  public void setRequired(Boolean required) {
    this.required = required;
  }

  public Boolean getReadOnly() {
    return readOnly;
  }

  public void setReadOnly(Boolean readOnly) {
    this.readOnly = readOnly;
  }

  public String getOccurrence() {
    return occurrence;
  }

  public void setOccurrence(String occurrence) {
    this.occurrence = occurrence;
  }

  public String getLabel() {
    return label;
  }

  public void setLabel(String label) {
    this.label = label;
  }

  public String getControl() {
    return control;
  }

  public void setControl(String control) {
    this.control = control;
  }

  public String getStorageSize() {
    return storageSize;
  }

  public void setStorageSize(String storageSize) {
    this.storageSize = storageSize;
  }

  public String getDefaultValue() {
    return defaultValue;
  }

  public void setDefaultValue(String defaultValue) {
    this.defaultValue = defaultValue;
  }

  public String getMimeTypeMode() {
    return mimeTypeMode;
  }

  public void setMimeTypeMode(String mimeTypeMode) {
    this.mimeTypeMode = mimeTypeMode;
  }

  public String getMimeTypeValue() {
    return mimeTypeValue;
  }

  public void setMimeTypeValue(String mimeTypeValue) {
    this.mimeTypeValue = mimeTypeValue;
  }

  public String getMnemonic() {
    return mnemonic;
  }

  public void setMnemonic(String mnemonic) {
    this.mnemonic = mnemonic;
  }

  public String getErrorLabel() {
    return errorLabel;
  }

  public void setErrorLabel(String errorLabel) {
    this.errorLabel = errorLabel;
  }

  public Boolean getShowInPreview() {
    return showInPreview;
  }

  public void setShowInPreview(Boolean showInPreview) {
    this.showInPreview = showInPreview;
  }

  public Boolean getShowClearBinary() {
    return showClearBinary;
  }

  public void setShowClearBinary(Boolean showClearBinary) {
    this.showClearBinary = showClearBinary;
  }

  public Boolean getIncludeInMultiFieldQuery() {
    return includeInMultiFieldQuery;
  }

  public void setIncludeInMultiFieldQuery(Boolean includeInMultiFieldQuery) {
    this.includeInMultiFieldQuery = includeInMultiFieldQuery;
  }

  public Boolean getVisibleToGlobalQuery() {
    return visibleToGlobalQuery;
  }

  public void setVisibleToGlobalQuery(Boolean visibleToGlobalQuery) {
    this.visibleToGlobalQuery = visibleToGlobalQuery;
  }

  public Boolean getEnableTransformation() {
    return enableTransformation;
  }

  public void setEnableTransformation(Boolean enableTransformation) {
    this.enableTransformation = enableTransformation;
  }

  public Boolean getTokenizeSearchContent() {
    return tokenizeSearchContent;
  }

  public void setTokenizeSearchContent(Boolean tokenizeSearchContent) {
    this.tokenizeSearchContent = tokenizeSearchContent;
  }
}
