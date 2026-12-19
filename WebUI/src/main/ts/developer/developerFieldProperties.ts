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

/**
 * Workbench field property drafts shared by Developer Shared Fields and System Def
 * chrome (#8546 / CD-15 / CD-16). Mirrors ContentTypeField field-property parity:
 * label, control, storage size, default value, mime type mode/value, mnemonic,
 * error label, preview/clear-binary flags, and full-text search flags.
 */
export interface DesignFieldPropertyDraft {
  label: string;
  control: string;
  storageSize: string;
  defaultValue: string;
  mimeTypeMode: string;
  mimeTypeValue: string;
  mnemonic: string;
  errorLabel: string;
  showInPreview: boolean;
  showClearBinary: boolean;
  includeInMultiFieldQuery: boolean;
  visibleToGlobalQuery: boolean;
  enableTransformation: boolean;
  tokenizeSearchContent: boolean;
}

export interface DesignFieldPropertySource {
  label?: string;
  control?: string;
  storageSize?: string | number;
  defaultValue?: string;
  mimeTypeMode?: string;
  mimeTypeValue?: string;
  mnemonic?: string;
  errorLabel?: string;
  showInPreview?: boolean;
  showClearBinary?: boolean;
  includeInMultiFieldQuery?: boolean;
  visibleToGlobalQuery?: boolean;
  enableTransformation?: boolean;
  tokenizeSearchContent?: boolean;
}

export interface DesignFieldPropertyPatch {
  label?: string;
  control?: string;
  storageSize?: string;
  defaultValue?: string;
  mimeTypeMode?: string;
  mimeTypeValue?: string;
  mnemonic?: string;
  errorLabel?: string;
  showInPreview?: boolean;
  showClearBinary?: boolean;
  includeInMultiFieldQuery?: boolean;
  visibleToGlobalQuery?: boolean;
  enableTransformation?: boolean;
  tokenizeSearchContent?: boolean;
}

export function draftFromFieldProperties(
  field: DesignFieldPropertySource | undefined,
): DesignFieldPropertyDraft {
  const ftsVisible = field?.visibleToGlobalQuery ?? field?.includeInMultiFieldQuery;
  return {
    label: field?.label || "",
    control: field?.control || "",
    storageSize: field?.storageSize == null ? "" : String(field.storageSize),
    defaultValue: field?.defaultValue || "",
    mimeTypeMode: field?.mimeTypeMode || "default",
    mimeTypeValue: field?.mimeTypeValue || "",
    mnemonic: field?.mnemonic || "",
    errorLabel: field?.errorLabel || "",
    showInPreview: !!field?.showInPreview,
    showClearBinary: !!field?.showClearBinary,
    includeInMultiFieldQuery: !!ftsVisible,
    visibleToGlobalQuery: !!ftsVisible,
    enableTransformation: !!field?.enableTransformation,
    tokenizeSearchContent: !!field?.tokenizeSearchContent,
  };
}

/**
 * Build a sparse PUT patch containing only properties that differ from the
 * originally loaded field. Both FTS visibility aliases travel together.
 */
export function fieldPropertyPatch(
  initial: DesignFieldPropertyDraft,
  draft: DesignFieldPropertyDraft,
): DesignFieldPropertyPatch {
  const patch: DesignFieldPropertyPatch = {};
  if (initial.label !== draft.label) {
    patch.label = draft.label.trim();
  }
  if (initial.control !== draft.control) {
    patch.control = draft.control;
  }
  if (initial.defaultValue !== draft.defaultValue) {
    patch.defaultValue = draft.defaultValue;
  }
  if (
    initial.mimeTypeMode !== draft.mimeTypeMode ||
    initial.mimeTypeValue !== draft.mimeTypeValue
  ) {
    patch.mimeTypeMode = draft.mimeTypeMode;
    patch.mimeTypeValue = draft.mimeTypeValue;
  }
  if (initial.mnemonic !== draft.mnemonic) {
    patch.mnemonic = draft.mnemonic;
  }
  if (initial.errorLabel !== draft.errorLabel) {
    patch.errorLabel = draft.errorLabel;
  }
  if (initial.showInPreview !== draft.showInPreview) {
    patch.showInPreview = draft.showInPreview;
  }
  if (initial.showClearBinary !== draft.showClearBinary) {
    patch.showClearBinary = draft.showClearBinary;
  }
  if (
    initial.includeInMultiFieldQuery !== draft.includeInMultiFieldQuery ||
    initial.visibleToGlobalQuery !== draft.visibleToGlobalQuery
  ) {
    patch.includeInMultiFieldQuery = draft.includeInMultiFieldQuery;
    patch.visibleToGlobalQuery = draft.visibleToGlobalQuery;
  }
  if (initial.enableTransformation !== draft.enableTransformation) {
    patch.enableTransformation = draft.enableTransformation;
  }
  if (initial.tokenizeSearchContent !== draft.tokenizeSearchContent) {
    patch.tokenizeSearchContent = draft.tokenizeSearchContent;
  }
  return patch;
}

export function draftDirty(
  initial: DesignFieldPropertyDraft,
  draft: DesignFieldPropertyDraft,
): boolean {
  return Object.keys(fieldPropertyPatch(initial, draft)).length > 0;
}

/** Update both FTS visibility aliases together so explicit visible flag matches. */
export function withMultiFieldQuery(
  draft: DesignFieldPropertyDraft,
  checked: boolean,
): DesignFieldPropertyDraft {
  return {
    ...draft,
    includeInMultiFieldQuery: checked,
    visibleToGlobalQuery: checked,
  };
}
