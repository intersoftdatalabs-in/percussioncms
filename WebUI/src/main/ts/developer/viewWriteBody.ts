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

/**
 * Pure write-body assembly for {@code ViewDetailPanel} saves (residual #9413).
 * Extracted from the panel's local {@code writeBody} closure so the
 * cognitive/cyclomatic complexity stays under the budget while every rule
 * remains directly unit-tested.
 */
import type { ViewFieldSummary } from "../api/developer/types";
import {
  canonicalViewType,
  isCustomViewType,
  normalizeViewName,
  normalizeViewUrl,
  parseViewMaxResultsText,
  type ViewParentCategoryValue,
  type ViewWriteBody,
} from "../api/developer/viewsApi";
import { applyFtsOptions, type FtsOptionValues } from "./ftsOptions";

export interface ViewWriteBodyInput {
  isNew: boolean;
  name: string;
  /** Existing detail name used on PUT; ignored for create. */
  detailName?: string | null;
  label?: string | null;
  description?: string | null;
  type: string;
  parentCategory: ViewParentCategoryValue;
  displayFormatId?: string | null;
  maxResultsText: string;
  maxResultsDirty: boolean;
  caseSensitive: boolean;
  loadedCaseSensitive: boolean;
  userCustomizable: boolean;
  loadedUserCustomizable: boolean;
  useExternalSearch: boolean;
  loadedUseExternalSearch: boolean;
  customUrl: boolean;
  optionsDirty: boolean;
  ftsOptions: FtsOptionValues;
  url: string;
  hideFieldEditor: boolean;
  fieldsDirty: boolean;
  draftFields: ViewFieldSummary[];
}

/**
 * Apply result-size and boolean search settings: create always sends them;
 * update sends only changed values. {@code useExternalSearch} is skipped for
 * custom URL views.
 */
function applyViewSettings(body: ViewWriteBody, input: ViewWriteBodyInput): void {
  const maxResults = parseViewMaxResultsText(input.maxResultsText);
  if (maxResults !== undefined && (input.isNew || input.maxResultsDirty)) {
    body.maximumResultSize = maxResults;
  }
  if (input.isNew || input.caseSensitive !== input.loadedCaseSensitive) {
    body.caseSensitive = input.caseSensitive;
  }
  if (input.isNew || input.userCustomizable !== input.loadedUserCustomizable) {
    body.userCustomizable = input.userCustomizable;
  }
  if (
    !input.customUrl &&
    (input.isNew || input.useExternalSearch !== input.loadedUseExternalSearch)
  ) {
    body.useExternalSearch = input.useExternalSearch;
  }
}

/**
 * Custom views write the normalized URL; standard views write draft field
 * criteria on update when edited and the field editor is shown.
 */
function applyViewTypeSpecifics(body: ViewWriteBody, input: ViewWriteBodyInput): void {
  if (isCustomViewType(input.type)) {
    body.customView = true;
    body.url = normalizeViewUrl(input.url);
  } else if (!input.isNew && !input.hideFieldEditor && input.fieldsDirty) {
    body.fields = input.draftFields;
  }
}

/**
 * Build the POST/PUT {@code ViewDef} write body from the panel's editor state.
 * Behavior matches the former inline closure: identity fields always present,
 * display format trimmed (omitted when blank), settings and FTS options
 * included by create/dirty rules, and type-specific URL or fields last.
 */
export function buildViewWriteBody(input: ViewWriteBodyInput): ViewWriteBody {
  const df = input.displayFormatId == null ? "" : String(input.displayFormatId);
  const body: ViewWriteBody = {
    name: input.isNew
      ? normalizeViewName(input.name)
      : input.detailName || normalizeViewName(input.name),
    label: input.label == null ? "" : String(input.label),
    description: input.description == null ? "" : String(input.description),
    type: canonicalViewType(input.type),
    parentCategory: input.parentCategory,
  };
  if (df.trim()) {
    body.displayFormatId = df.trim();
  }
  applyViewSettings(body, input);
  applyFtsOptions(body, input.optionsDirty, input.ftsOptions);
  applyViewTypeSpecifics(body, input);
  return body;
}
