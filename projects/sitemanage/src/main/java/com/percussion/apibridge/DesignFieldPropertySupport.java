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

package com.percussion.apibridge;

import com.percussion.design.objectstore.PSControlRef;
import com.percussion.design.objectstore.PSDisplayMapper;
import com.percussion.design.objectstore.PSDisplayMapping;
import com.percussion.design.objectstore.PSDisplayText;
import com.percussion.design.objectstore.PSField;
import com.percussion.design.objectstore.PSSearchProperties;
import com.percussion.design.objectstore.PSTextLiteral;
import com.percussion.design.objectstore.PSUISet;
import com.percussion.rest.sharedfields.SharedFieldSummary;
import com.percussion.rest.systemdef.SystemDefFieldSummary;
import java.util.Objects;
import org.apache.commons.lang3.StringUtils;

/**
 * Shared field-property mapping and patch helpers for the shared-fields and system-definition
 * catalogs. These mirror {@code ContentTypeField} parity (CD-15 / CD-16) without depending on a
 * content type definition: display mapping label/control/mnemonic/error label, storage size,
 * default value, mime type mode/value, preview/clear-binary flags, and full-text search flags.
 */
final class DesignFieldPropertySupport {

  static final String DEFAULT_TEXT_CONTROL = "sys_EditBox";

  private DesignFieldPropertySupport() {}

  /** Build a default display UI set from supplied values, falling back to field name/control. */
  static PSUISet createDefaultUiSet(
      String fieldName, String rawLabel, String rawControl) {
    String label = normalizeLabel(StringUtils.isNotBlank(rawLabel) ? rawLabel : fieldName);
    String control =
        StringUtils.isNotBlank(rawControl) ? rawControl.trim() : DEFAULT_TEXT_CONTROL;
    PSUISet ui = new PSUISet();
    ui.setLabel(new PSDisplayText(label));
    ui.setErrorLabel(new PSDisplayText(label));
    ui.setControl(new PSControlRef(control));
    return ui;
  }

  /** Trim a supplied label and ensure the Workbench trailing colon. Blank is 400. */
  static String normalizeLabel(String rawLabel) {
    String trimmed = rawLabel == null ? "" : rawLabel.trim();
    if (trimmed.isEmpty()) {
      throw new IllegalArgumentException("label is required");
    }
    return trimmed.endsWith(":") ? trimmed : trimmed + ":";
  }

  /** Resolve or create the display UI set for a field. Missing mapper is 400. */
  static PSUISet ensureUiSet(PSDisplayMapper mapper, String fieldName) {
    if (mapper == null) {
      throw new IllegalArgumentException("Definition has no display mapper");
    }
    PSDisplayMapping mapping = ContentTypeAdaptor.findDisplayMapping(mapper, fieldName);
    if (mapping == null) {
      mapping = new PSDisplayMapping(fieldName, createDefaultUiSet(fieldName, null, null));
      mapper.add(mapping);
    }
    PSUISet ui = mapping.getUISet();
    if (ui == null) {
      ui = createDefaultUiSet(fieldName, null, null);
      mapping.setUISet(ui);
    }
    return ui;
  }

  /** Apply mnemonic and/or error-label add values onto a freshly created display UI set. */
  static void applyAddDisplayText(
      PSUISet ui, String fieldName, String mnemonic, String errorLabel) {
    if (mnemonic != null) {
      applyMnemonic(ui, fieldName, mnemonic);
    }
    if (errorLabel != null) {
      applyErrorLabel(ui, errorLabel);
    }
  }

  /**
   * Apply display-mapping properties (label, control, mnemonic, error label) when any is supplied.
   * Omitted (null) properties leave the stored value unchanged; blank clears label/mnemonic/error
   * label rules mirror ContentTypeField.
   */
  static void applyDisplayProperties(
      PSDisplayMapper mapper,
      PSField field,
      String label,
      String control,
      String mnemonic,
      String errorLabel) {
    if (label == null && control == null && mnemonic == null && errorLabel == null) {
      return;
    }
    String fieldName = field.getSubmitName();
    PSUISet ui = ensureUiSet(mapper, fieldName);
    if (label != null) {
      ui.setLabel(new PSDisplayText(normalizeLabel(label)));
    }
    if (control != null) {
      applyControl(ui, control);
    }
    if (mnemonic != null) {
      applyMnemonic(ui, fieldName, mnemonic);
    }
    if (errorLabel != null) {
      applyErrorLabel(ui, errorLabel);
    }
  }

  private static void applyControl(PSUISet ui, String rawControl) {
    String trimmed = rawControl.trim();
    if (trimmed.isEmpty()) {
      throw new IllegalArgumentException("control is required");
    }
    PSControlRef existing = ui.getControl();
    if (existing != null && trimmed.equals(existing.getName())) {
      return;
    }
    ui.setControl(new PSControlRef(trimmed));
  }

  private static void applyMnemonic(PSUISet ui, String fieldName, String rawMnemonic) {
    String trimmed = rawMnemonic.trim();
    if (trimmed.length() > 1) {
      throw new IllegalArgumentException(
          "Mnemonic must be at most 1 character for field " + fieldName);
    }
    ui.setAccessKey(trimmed);
  }

  private static void applyErrorLabel(PSUISet ui, String rawErrorLabel) {
    String trimmed = rawErrorLabel.trim();
    ui.setErrorLabel(trimmed.isEmpty() ? null : new PSDisplayText(trimmed));
  }

  /**
   * Apply PUT field-properties patch values. Display properties are applied through the mapper;
   * storage size accepts only the existing value (schema migration required to change it); blank
   * default value clears; mime mode/value follow ContentTypeField semantics.
   */
  static void applyPatchProperties(
      PSDisplayMapper mapper,
      PSField field,
      String label,
      String control,
      String storageSize,
      String defaultValue,
      String mimeTypeMode,
      String mimeTypeValue,
      String mnemonic,
      String errorLabel,
      Boolean showInPreview,
      Boolean showClearBinary) {
    applyDisplayProperties(mapper, field, label, control, mnemonic, errorLabel);
    if (storageSize != null) {
      applyStorageSizeOnUpdate(field, storageSize);
    }
    if (defaultValue != null) {
      field.setDefault(defaultValue.isEmpty() ? null : new PSTextLiteral(defaultValue));
    }
    if (mimeTypeMode != null || mimeTypeValue != null) {
      ContentTypeAdaptor.applyMimeTypeProperties(field, mimeTypeMode, mimeTypeValue);
    }
    if (showInPreview != null) {
      field.setShowInPreview(showInPreview);
    }
    if (showClearBinary != null) {
      field.setClearBinaryParam(showClearBinary);
    }
  }

  private static void applyStorageSizeOnUpdate(PSField field, String rawStorageSize) {
    String requested = StringUtils.trimToNull(rawStorageSize);
    String current = StringUtils.trimToNull(field.getDataFormat());
    if (!Objects.equals(current, requested)) {
      throw new IllegalArgumentException(
          "storageSize cannot be modified on an existing field without schema migration: "
              + field.getSubmitName());
    }
  }

  /** Apply add-time storage size, defaulting text fields to the legacy 50 size when omitted. */
  static void applyAddStorageSize(PSField field, String rawStorageSize) {
    if (StringUtils.isNotBlank(rawStorageSize)) {
      field.setDataFormat(rawStorageSize.trim());
    } else if (PSField.DT_TEXT.equals(field.getDataType())) {
      field.setDataFormat("50");
    }
  }

  /** Apply add-time shared-field properties (storage, default, mime, preview/clear flags). */
  static void applySharedAddFieldProperties(PSField field, SharedFieldSummary body) {
    applyAddFieldProperties(
        field,
        body != null ? body.getStorageSize() : null,
        body != null ? body.getDefaultValue() : null,
        body != null ? body.getMimeTypeMode() : null,
        body != null ? body.getMimeTypeValue() : null,
        body != null ? body.getShowInPreview() : null,
        body != null ? body.getShowClearBinary() : null);
  }

  /** Apply add-time system-definition field properties. */
  static void applySystemAddFieldProperties(PSField field, SystemDefFieldSummary body) {
    applyAddFieldProperties(
        field,
        body != null ? body.getStorageSize() : null,
        body != null ? body.getDefaultValue() : null,
        body != null ? body.getMimeTypeMode() : null,
        body != null ? body.getMimeTypeValue() : null,
        body != null ? body.getShowInPreview() : null,
        body != null ? body.getShowClearBinary() : null);
  }

  private static void applyAddFieldProperties(
      PSField field,
      String storageSize,
      String defaultValue,
      String mimeTypeMode,
      String mimeTypeValue,
      Boolean showInPreview,
      Boolean showClearBinary) {
    applyAddStorageSize(field, storageSize);
    applyAddDefaultValue(field, defaultValue);
    if (mimeTypeMode != null || mimeTypeValue != null) {
      ContentTypeAdaptor.applyMimeTypeProperties(field, mimeTypeMode, mimeTypeValue);
    }
    if (showInPreview != null) {
      field.setShowInPreview(showInPreview);
    }
    if (showClearBinary != null) {
      field.setClearBinaryParam(showClearBinary);
    }
  }

  /** Build and store add-time shared-field search properties from supplied FTS flags. */
  static void applySharedAddSearchProperties(
      PSField field, SharedFieldSummary body, boolean searchable) {
    PSSearchProperties searchProps = new PSSearchProperties(searchable);
    if (body != null) {
      applySearchPropertyFlags(
          field,
          searchProps,
          body.getIncludeInMultiFieldQuery(),
          body.getVisibleToGlobalQuery(),
          body.getEnableTransformation(),
          body.getTokenizeSearchContent());
    }
    field.setSearchProperties(searchProps);
  }

  /** Build and store add-time system-definition search properties from supplied FTS flags. */
  static void applySystemAddSearchProperties(
      PSField field, SystemDefFieldSummary body, boolean searchable) {
    PSSearchProperties searchProps = new PSSearchProperties(searchable);
    if (body != null) {
      applySearchPropertyFlags(
          field,
          searchProps,
          body.getIncludeInMultiFieldQuery(),
          body.getVisibleToGlobalQuery(),
          body.getEnableTransformation(),
          body.getTokenizeSearchContent());
    }
    field.setSearchProperties(searchProps);
  }

  /** Apply add-time default value literal; omitted leaves null, empty clears. */
  static void applyAddDefaultValue(PSField field, String defaultValue) {
    if (defaultValue == null) {
      return;
    }
    field.setDefault(defaultValue.isEmpty() ? null : new PSTextLiteral(defaultValue));
  }

  /**
   * Apply the PSSearchProperties FTS flags from a PUT patch. Omitted flags leave stored values
   * unchanged; visibleToGlobalQuery wins over includeInMultiFieldQuery when both are supplied.
   */
  static void applySearchPropertyFlags(
      PSField field,
      Boolean includeInMultiFieldQuery,
      Boolean visibleToGlobalQuery,
      Boolean enableTransformation,
      Boolean tokenizeSearchContent) {
    if (includeInMultiFieldQuery == null
        && visibleToGlobalQuery == null
        && enableTransformation == null
        && tokenizeSearchContent == null) {
      return;
    }
    PSSearchProperties searchProps = field.getSearchProperties();
    if (searchProps == null) {
      searchProps = new PSSearchProperties(field.isUserSearchable());
    }
    applySearchPropertyFlags(
        field,
        searchProps,
        includeInMultiFieldQuery,
        visibleToGlobalQuery,
        enableTransformation,
        tokenizeSearchContent);
    field.setSearchProperties(searchProps);
  }

  /** Add-time variant: mutate the freshly constructed search properties before storing them. */
  static void applySearchPropertyFlags(
      PSField field,
      PSSearchProperties searchProps,
      Boolean includeInMultiFieldQuery,
      Boolean visibleToGlobalQuery,
      Boolean enableTransformation,
      Boolean tokenizeSearchContent) {
    if (enableTransformation != null) {
      ContentTypeAdaptor.applyEnableTransformation(field, searchProps, enableTransformation);
    }
    if (tokenizeSearchContent != null) {
      searchProps.setTokenizeSearchContent(tokenizeSearchContent);
    }
    Boolean visible =
        visibleToGlobalQuery != null ? visibleToGlobalQuery : includeInMultiFieldQuery;
    if (visible != null) {
      searchProps.setVisibleToGlobalQuery(visible);
    }
  }

  /** Populate shared-field GET properties from the persisted field and display mapping. */
  static void populateShared(SharedFieldSummary out, PSField field, PSDisplayMapper mapper) {
    String name = field.getSubmitName();
    PSDisplayMapping mapping =
        mapper != null ? ContentTypeAdaptor.findDisplayMapping(mapper, name) : null;
    PSUISet ui = mapping != null ? mapping.getUISet() : null;
    out.setLabel(displayLabel(ui, name));
    out.setControl(displayControl(ui));
    out.setStorageSize(StringUtils.trimToNull(field.getDataFormat()));
    out.setDefaultValue(defaultValue(field));
    PSField.PSMimeTypeModeEnum mode = field.getMimeTypeMode();
    out.setMimeTypeMode(mode != null ? ContentTypeAdaptor.mapMimeTypeMode(mode) : "default");
    out.setMimeTypeValue(StringUtils.trimToNull(field.getMimeTypeValue()));
    out.setMnemonic(displayMnemonic(ui));
    out.setErrorLabel(displayErrorLabel(ui));
    out.setShowInPreview(field.isShowInPreview());
    out.setShowClearBinary(field.getClearBinaryParam() != null);
    PSSearchProperties searchProps = field.getSearchProperties();
    boolean visible = searchProps != null && searchProps.isVisibleToGlobalQuery();
    out.setIncludeInMultiFieldQuery(visible);
    out.setVisibleToGlobalQuery(visible);
    out.setEnableTransformation(searchProps != null && searchProps.isEnableTransformation());
    out.setTokenizeSearchContent(searchProps != null && searchProps.isTokenizeSearchContent());
  }

  /** Populate system-definition GET properties from the persisted field and display mapping. */
  static void populateSystem(SystemDefFieldSummary out, PSField field, PSDisplayMapper mapper) {
    String name = field.getSubmitName();
    PSDisplayMapping mapping =
        mapper != null ? ContentTypeAdaptor.findDisplayMapping(mapper, name) : null;
    PSUISet ui = mapping != null ? mapping.getUISet() : null;
    out.setLabel(displayLabel(ui, name));
    out.setControl(displayControl(ui));
    out.setStorageSize(StringUtils.trimToNull(field.getDataFormat()));
    out.setDefaultValue(defaultValue(field));
    PSField.PSMimeTypeModeEnum mode = field.getMimeTypeMode();
    out.setMimeTypeMode(mode != null ? ContentTypeAdaptor.mapMimeTypeMode(mode) : "default");
    out.setMimeTypeValue(StringUtils.trimToNull(field.getMimeTypeValue()));
    out.setMnemonic(displayMnemonic(ui));
    out.setErrorLabel(displayErrorLabel(ui));
    out.setShowInPreview(field.isShowInPreview());
    out.setShowClearBinary(field.getClearBinaryParam() != null);
    PSSearchProperties searchProps = field.getSearchProperties();
    boolean visible = searchProps != null && searchProps.isVisibleToGlobalQuery();
    out.setIncludeInMultiFieldQuery(visible);
    out.setVisibleToGlobalQuery(visible);
    out.setEnableTransformation(searchProps != null && searchProps.isEnableTransformation());
    out.setTokenizeSearchContent(searchProps != null && searchProps.isTokenizeSearchContent());
  }

  private static String displayLabel(PSUISet ui, String fieldName) {
    if (ui != null && ui.getLabel() != null && StringUtils.isNotBlank(ui.getLabel().getText())) {
      return ui.getLabel().getText().trim();
    }
    return fieldName;
  }

  private static String displayControl(PSUISet ui) {
    if (ui == null || ui.getControl() == null || StringUtils.isBlank(ui.getControl().getName())) {
      return null;
    }
    return ui.getControl().getName().trim();
  }

  private static String displayMnemonic(PSUISet ui) {
    if (ui == null || StringUtils.isBlank(ui.getAccessKey())) {
      return null;
    }
    return ui.getAccessKey().trim();
  }

  private static String displayErrorLabel(PSUISet ui) {
    if (ui == null
        || ui.getErrorLabel() == null
        || StringUtils.isBlank(ui.getErrorLabel().getText())) {
      return null;
    }
    return ui.getErrorLabel().getText().trim();
  }

  private static String defaultValue(PSField field) {
    return field.getDefault() != null ? field.getDefault().getValueText() : null;
  }
}
