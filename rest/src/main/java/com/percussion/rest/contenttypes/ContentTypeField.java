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

package com.percussion.rest.contenttypes;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.List;

/**
 * Field summary for a content type (Developer module design view). GET catalog rows are read-only
 * except searchable/occurrence and <strong>local</strong> display {@code label} on PUT detail.
 * Create uses POST {@code /contenttypes/{idOrName}/fields} (held design lock); include
 * system/shared uses POST {@code .../fields/include}; delete uses DELETE {@code
 * .../fields/{fieldName}}. Parent display order is {@code sequence} on PUT detail.
 */
@XmlRootElement(name = "ContentTypeField")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(
    description =
        "Content type field summary; POST .../fields creates a local field;"
            + " POST .../fields/include includes an existing system or shared field")
public class ContentTypeField {

  @Schema(description = "Field submit name (system name)")
  private String name;

  @Schema(
      description =
          "Display label when known. Writable on PUT content-type detail for local fields"
              + " (held design lock). Blank is 400. System/shared labels are 400.")
  private String label;

  @Schema(
      description =
          "Field origin: local | system | shared | unknown. POST .../fields always creates"
              + " local. POST .../fields/include requires system or shared")
  private String fieldType;

  @Schema(description = "Storage / data type (text, integer, date, binary, …)")
  private String dataType;

  @Schema(description = "True when field participates in search indexing")
  private Boolean searchable;

  @Schema(description = "True for required fields when known")
  private Boolean required;

  @Schema(description = "True when the field is read-only in the content editor")
  private Boolean readOnly;

  @Schema(
      description =
          "Occurrence dimension: optional | required | oneOrMore | zeroOrMore | count | unknown")
  private String occurrence;

  @Schema(description = "True when field validation rules are defined")
  private Boolean hasValidation;

  @Schema(description = "True when visibility rules are defined")
  private Boolean hasVisibilityRules;

  @Schema(description = "True when an input translation is defined")
  private Boolean hasInputTranslation;

  @Schema(description = "True when an output translation is defined")
  private Boolean hasOutputTranslation;

  @Schema(description = "Control name when resolved from display mapping")
  private String control;

  @Schema(
      description =
          "Summary of field validation rule expressions (conditionals / extensions)."
              + " Null when no validation rules are defined. Writable via PUT"
              + " .../fields/{fieldName}/ruleExpressions (held design lock), not PUT detail.")
  private String validationExpression;

  @Schema(
      description =
          "Summary of visibility rule expressions. Null when none defined. Writable via PUT"
              + " .../fields/{fieldName}/ruleExpressions, not PUT detail.")
  private String visibilityExpression;

  @Schema(
      description =
          "Summary of input translation extension calls. Null when none. Writable via PUT"
              + " .../fields/{fieldName}/ruleExpressions, not PUT detail.")
  private String inputTranslationExpression;

  @Schema(
      description =
          "Summary of output translation extension calls. Null when none. Writable via PUT"
              + " .../fields/{fieldName}/ruleExpressions, not PUT detail.")
  private String outputTranslationExpression;

  @Schema(
      description =
          "Control property / parameter names from the display mapping. Null or omitted when none."
              + " Prefer controlProperties for name+value. Not writable via PUT detail.")
  private List<String> controlPropertyNames;

  @Schema(
      description =
          "Control property name/value pairs from the display mapping. Null or omitted when none."
              + " Writable via PUT .../fields/{fieldName}/controlProperties (held design lock).")
  private List<ContentTypeControlProperty> controlProperties;

  @Schema(
      description =
          "Child field-set name when this field is nested; null for parent fields. On POST"
              + " .../fields, omit to add to the parent set; a missing name creates a named"
              + " complex child field set")
  private String fieldSet;

  @Schema(
      description =
          "Zero-based order among the field's own set: parent display mappings when fieldSet"
              + " is blank, otherwise the named complex child's nested display mappings. GET"
              + " returns it when a mapping exists. PUT detail (held lock) reorders when any"
              + " sequence is set; child patches require fieldSet. Omitted leaves order"
              + " unchanged.")
  private Integer sequence;

  @Schema(
      description =
          "Backend storage size / data format (e.g. 255, max). Writable on PUT detail for local"
              + " fields (held design lock). Blank clears.")
  private String storageSize;

  @Schema(
      description =
          "Default value literal text. Writable on PUT detail for local fields (held design"
              + " lock). Blank clears.")
  private String defaultValue;

  @Schema(
      description =
          "Mime type mode: default | fromSelection | fromExtField | fromMimeTypeField. Writable"
              + " on PUT detail for local fields (held design lock).",
      allowableValues = {"default", "fromSelection", "fromExtField", "fromMimeTypeField"})
  private String mimeTypeMode;

  @Schema(
      description =
          "Mime type string (for fromSelection) or field name (for fromExtField /"
              + " fromMimeTypeField). Writable on PUT detail for local fields (held design lock).")
  private String mimeTypeValue;

  @Schema(
      description =
          "Single-character ALT shortcut mnemonic (access key). Writable on PUT detail for local"
              + " fields (held design lock). Blank clears.")
  private String mnemonic;

  @Schema(
      description =
          "Validation error label text. Writable on PUT detail for local fields (held design"
              + " lock). Blank clears.")
  private String errorLabel;

  @Schema(
      description =
          "True when child field is shown in summary. Writable on PUT detail for local fields"
              + " (held design lock).")
  private Boolean showInSummary;

  @Schema(
      description =
          "True when field is shown in preview. Writable on PUT detail for local fields (held"
              + " design lock).")
  private Boolean showInPreview;

  @Schema(
      description =
          "True when binary field shows the clear-field checkbox. Writable on PUT detail for"
              + " local fields (held design lock).")
  private Boolean showClearBinary;

  @Schema(
      description =
          "True when field is included in full-text multi-field query (visible to global query)."
              + " Writable on PUT detail (held design lock). Mirrors {@code visibleToGlobalQuery}"
              + " (#8348); when both are supplied on PUT, {@code visibleToGlobalQuery} wins.")
  private Boolean includeInMultiFieldQuery;

  @Schema(
      description =
          "True when the field is visible to the full-text global (multi-field) query on"
              + " {@code PSSearchProperties}. GET always returns it alongside"
              + " {@code includeInMultiFieldQuery} (same value). Writable on PUT detail (held"
              + " design lock); omitted leaves unchanged.")
  private Boolean visibleToGlobalQuery;

  @Schema(
      description =
          "True when search transformation is enabled for the field ({@code PSSearchProperties}"
              + " enableTransformation). Enabling also marks the field visible to the global"
              + " query. Writable on PUT detail (held design lock); omitted leaves unchanged."
              + " A lock-forced value (binary data types) is 400 when the patch changes it.")
  private Boolean enableTransformation;

  @Schema(
      description =
          "True when field content is tokenized as a single search token (punctuation is not a"
              + " word separator) on {@code PSSearchProperties}. Writable on PUT detail (held"
              + " design lock); omitted leaves unchanged.")
  private Boolean tokenizeSearchContent;

  @Schema(
      description =
          "True when the field search properties are user customizable on"
              + " {@code PSSearchProperties}. Writable on PUT detail (held design lock); omitted"
              + " leaves unchanged.")
  private Boolean userCustomizable;

  public ContentTypeField() {}

  public String getName() {
    return name;
  }

  public void setName(String name) {
    this.name = name;
  }

  public String getLabel() {
    return label;
  }

  public void setLabel(String label) {
    this.label = label;
  }

  public String getFieldType() {
    return fieldType;
  }

  public void setFieldType(String fieldType) {
    this.fieldType = fieldType;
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

  public Boolean getHasValidation() {
    return hasValidation;
  }

  public void setHasValidation(Boolean hasValidation) {
    this.hasValidation = hasValidation;
  }

  public Boolean getHasVisibilityRules() {
    return hasVisibilityRules;
  }

  public void setHasVisibilityRules(Boolean hasVisibilityRules) {
    this.hasVisibilityRules = hasVisibilityRules;
  }

  public Boolean getHasInputTranslation() {
    return hasInputTranslation;
  }

  public void setHasInputTranslation(Boolean hasInputTranslation) {
    this.hasInputTranslation = hasInputTranslation;
  }

  public Boolean getHasOutputTranslation() {
    return hasOutputTranslation;
  }

  public void setHasOutputTranslation(Boolean hasOutputTranslation) {
    this.hasOutputTranslation = hasOutputTranslation;
  }

  public String getControl() {
    return control;
  }

  public void setControl(String control) {
    this.control = control;
  }

  public String getValidationExpression() {
    return validationExpression;
  }

  public void setValidationExpression(String validationExpression) {
    this.validationExpression = validationExpression;
  }

  public String getVisibilityExpression() {
    return visibilityExpression;
  }

  public void setVisibilityExpression(String visibilityExpression) {
    this.visibilityExpression = visibilityExpression;
  }

  public String getInputTranslationExpression() {
    return inputTranslationExpression;
  }

  public void setInputTranslationExpression(String inputTranslationExpression) {
    this.inputTranslationExpression = inputTranslationExpression;
  }

  public String getOutputTranslationExpression() {
    return outputTranslationExpression;
  }

  public void setOutputTranslationExpression(String outputTranslationExpression) {
    this.outputTranslationExpression = outputTranslationExpression;
  }

  public List<String> getControlPropertyNames() {
    return controlPropertyNames;
  }

  public void setControlPropertyNames(List<String> controlPropertyNames) {
    this.controlPropertyNames = controlPropertyNames;
  }

  public List<ContentTypeControlProperty> getControlProperties() {
    return controlProperties;
  }

  public void setControlProperties(List<ContentTypeControlProperty> controlProperties) {
    this.controlProperties = controlProperties;
  }

  public String getFieldSet() {
    return fieldSet;
  }

  public void setFieldSet(String fieldSet) {
    this.fieldSet = fieldSet;
  }

  public Integer getSequence() {
    return sequence;
  }

  public void setSequence(Integer sequence) {
    this.sequence = sequence;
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

  public Boolean getShowInSummary() {
    return showInSummary;
  }

  public void setShowInSummary(Boolean showInSummary) {
    this.showInSummary = showInSummary;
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

  public Boolean getUserCustomizable() {
    return userCustomizable;
  }

  public void setUserCustomizable(Boolean userCustomizable) {
    this.userCustomizable = userCustomizable;
  }
}
