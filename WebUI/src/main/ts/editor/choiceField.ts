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

import { getFieldControlProperties } from "../api/developer/contentTypesApi";
import type { ContentTypeChoiceCatalog } from "../api/developer/types";
import type { EditorWidgetKind } from "./controlKinds";

/**
 * Choice-catalog & multi-value field controls (#8170): {@code sys_DropDownSingle},
 * {@code sys_RadioButtons}, {@code sys_DropDownMultiple}, {@code sys_CheckBoxGroup},
 * and {@code sys_ListBox}.
 *
 * <p>Wire contract mirrors the backend
 * ({@code PSItemEditorFieldsMapper.MULTI_VALUE_SEPARATOR}): a multi-value field
 * travels as one newline-joined string. Single values never gain a separator,
 * so scalar-shaped rows keep their historical store.
 */
export const MULTI_VALUE_SEPARATOR = "\n";

export interface ChoiceOption {
  value: string;
  label: string;
}

/**
 * Stable default catalog loader (#8170, #7986 pattern). A destructured
 * inline arrow default (`loadChoices = async () => []`) would be a new
 * function identity on every render, re-triggering the
 * `useEffect(..., [loadChoices])` fetch in the choice widgets into a
 * render → fetch → render loop for callers that omit the prop. A
 * module-level reference keeps the default identity stable.
 */
export async function defaultLoadChoices(): Promise<ChoiceOption[]> {
  return [];
}

/**
 * Coerce catalog JSON (string, number, or nested object) so option matching
 * never throws. REST may emit numeric {@code value} fields.
 */
export function choiceCatalogText(raw: unknown): string {
  if (raw == null) {
    return "";
  }
  if (typeof raw === "string" || typeof raw === "number" || typeof raw === "boolean") {
    return String(raw).trim();
  }
  if (typeof raw === "object") {
    const rec = raw as Record<string, unknown>;
    const nested = rec.value ?? rec.label ?? rec.Value ?? rec.Label;
    if (nested != null && nested !== raw) {
      return choiceCatalogText(nested);
    }
  }
  return String(raw).trim();
}

/** Split a wire value into selected values. Blank is no selection. */
export function splitChoiceValue(value: string | null | undefined): string[] {
  if (value == null || value === "") {
    return [];
  }
  return value.split(MULTI_VALUE_SEPARATOR);
}

/** Join selected values for the wire. No selection is the empty string. */
export function joinChoiceValues(values: readonly string[]): string {
  return values.join(MULTI_VALUE_SEPARATOR);
}

/**
 * Flatten a CD-07 choice catalog to widget options. Entries keep catalog
 * order, deduped by value. A null-entry is intentionally NOT a selectable
 * option: the widgets render their own empty choice ("Select a choice" /
 * clear), so injecting `{ value: "" }` would duplicate the empty select
 * option and create a self-clearing checkbox in multi widgets.
 */
export function choiceOptionsForCatalog(
  catalog: ContentTypeChoiceCatalog | null | undefined,
): ChoiceOption[] {
  if (!catalog) {
    return [];
  }
  const seen = new Set<string>();
  const options: ChoiceOption[] = [];
  for (const entry of catalog.entries ?? []) {
    const value = choiceCatalogText(entry?.value);
    if (!value || seen.has(value)) {
      continue;
    }
    seen.add(value);
    options.push({ value, label: choiceCatalogText(entry?.label) || value });
  }
  return options;
}

/** Default catalog loader: CD-07 controlProperties for one type field. */
export async function fetchFieldChoiceCatalog(
  contentType: string,
  fieldName: string,
): Promise<ChoiceOption[]> {
  const type = (contentType ?? "").trim();
  const field = (fieldName ?? "").trim();
  if (!type || !field) {
    return [];
  }
  const props = await getFieldControlProperties(type, field);
  return choiceOptionsForCatalog(props?.choices);
}

/** A NUL cannot be stored in item field text. */
export function choiceContainsNul(value: string): boolean {
  return (value ?? "").includes("\u0000");
}

/**
 * Empty draft is an allowed clear (not this check). A value is outside the
 * catalog only after choices have loaded and none match.
 */
export function choiceValueOutsideCatalog(
  value: string,
  choices: readonly ChoiceOption[] | undefined,
): boolean {
  if (!choices) {
    return false;
  }
  const text = choiceCatalogText(value);
  if (!text) {
    return false;
  }
  return !choices.some((choice) => choice.value === text);
}

/** Every selected value of a multi-choice row must come from its catalog. */
export function choiceValuesOutsideCatalog(
  value: string,
  choices: readonly ChoiceOption[] | undefined,
): boolean {
  if (!choices) {
    return false;
  }
  return splitChoiceValue(value).some((part) => {
    const text = choiceCatalogText(part);
    return text.length > 0 && !choices.some((choice) => choice.value === text);
  });
}

interface ChoiceRow {
  name: string;
  kind: string;
  label: string;
  value: string;
}

function isChoiceKind(kind: string): boolean {
  return (kind as EditorWidgetKind) === "singlechoice" || (kind as EditorWidgetKind) === "multichoice";
}

/** Substitute {@code {0}} when the TMX runtime did not format arguments. */
export function choiceOutsideCatalogMessage(
  format: (fieldLabel: string) => string,
  fieldLabel: string,
): string {
  const label = choiceCatalogText(fieldLabel);
  const raw = format(label);
  return raw.includes("{0}") ? raw.split("{0}").join(label) : raw;
}

/** NUL only. Empty required choices stay in the required-field gate. */
export function collectChoiceNulFieldErrors(
  rows: readonly { name: string; kind: string; value: string }[],
  invalidMessage: string,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const row of rows) {
    if (!isChoiceKind(row.kind)) {
      continue;
    }
    if (choiceContainsNul(row.value)) {
      out[row.name] = invalidMessage;
    }
  }
  return out;
}

export function collectChoiceOutsideCatalogErrors(
  rows: readonly ChoiceRow[],
  choicesByField: Readonly<Record<string, readonly ChoiceOption[] | undefined>>,
  messageFor: (fieldLabel: string) => string,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const row of rows) {
    if (!isChoiceKind(row.kind)) {
      continue;
    }
    const choices = choicesByField[row.name];
    const outside =
      (row.kind as EditorWidgetKind) === "multichoice"
        ? choiceValuesOutsideCatalog(row.value, choices)
        : choiceValueOutsideCatalog(row.value, choices);
    if (!outside) {
      continue;
    }
    const label = choiceCatalogText(row.label) || row.name;
    out[row.name] = choiceOutsideCatalogMessage(messageFor, label);
  }
  return out;
}
