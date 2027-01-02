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

import type { ContentTypeFieldSummary } from "../api/developer/types";
import type { ItemEditorField, ItemEditorFields } from "./itemFieldsApi";
import { numericMetaForSchema } from "./numericField";

export type EditorWidgetKind =
  | "text"
  | "longtext"
  | "html"
  | "file"
  | "image"
  | "keyword"
  | "community"
  | "date"
  | "datetime"
  | "number"
  | "yesno"
  | "link"
  | "table"
  | "singlechoice"
  | "multichoice"
  | "checkboxtree"
  | "hidden";

/** Presentation for a choice-catalog widget, derived from the control name. */
export type ChoiceControlVariant = "dropdown" | "radio" | "listbox" | "checkbox";

export interface EditorFieldRow extends ItemEditorField {
  label: string;
  readOnly: boolean;
  kind: EditorWidgetKind;
  required: boolean;
  /** Whole number ({@code integer} / {@code number} / {@code sys_Number}). */
  numericInteger?: boolean;
  numericMinimum?: string;
  numericMaximum?: string;
  /**
   * Choice presentation for {@code singlechoice} / {@code multichoice} rows
   * (dropdown, radio, listbox, or checkbox), derived from the control name.
   * Undefined for every other kind.
   */
  choiceVariant?: ChoiceControlVariant;
  /**
   * Zero-based content-type display order (#8204). Undefined when the
   * catalog omits it; {@link mergeEditorRows} sorts sequenced rows first and
   * falls back to the field name so the order is always deterministic.
   */
  sequence?: number;
  /**
   * Content-type default value literal (CD-05, #8204). Applied to the draft
   * when an item is created from the editor; never overwrites a stored value.
   */
  defaultValue?: string;
  /**
   * Content-type validation error label (CD-05, #8204). Prefixed to the
   * field's error message when the field is invalid.
   */
  errorLabel?: string;
  /**
   * Maximum input length parsed from the content-type {@code storageSize}
   * (CD-05, #8341). Populated whenever the catalog carries a positive
   * numeric storage size; only text-bearing controls consume it.
   * {@code maxtext}/{@code clob} and non-numeric formats leave it undefined.
   */
  maxLength?: number;
  /**
   * {@code showInPreview === false} hides the row in view/preview mode
   * (#8341). Undefined means the catalog omitted it (shown).
   */
  showInPreview?: boolean;
  /**
   * {@code showClearBinary === false} hides the binary Clear action on
   * file/image rows (#8341). Undefined means the catalog omitted it (shown).
   */
  showClearBinary?: boolean;
  /**
   * Computed by the editor host from the field's visibility rules for the
   * current draft (#8341). A rule-hidden row still round-trips its value on
   * save, exactly like a {@code hidden} control.
   */
  ruleHidden?: boolean;
  /**
   * Computed by the editor host from the field's read-only (editability)
   * rules for the current draft (#8341).
   */
  ruleReadOnly?: boolean;
}

function norm(value: string | undefined | null): string {
  return (value ?? "").trim().toLowerCase();
}

/** Content-type catalog: {@code required: true} or occurrence required / oneOrMore. */
export function isEditorFieldRequired(
  schema: ContentTypeFieldSummary | undefined | null,
): boolean {
  if (!schema) {
    return false;
  }
  if (schema.required === true) {
    return true;
  }
  const occurrence = (schema.occurrence ?? "").trim().toLowerCase();
  return occurrence === "required" || occurrence === "oneormore";
}

/**
 * Map a content-type control / field name onto a React editor widget.
 * Control names come from {@code GET /services/contenttypes/{type}}.
 *
 * Precedence is fixed (hidden > community > keyword > image > file >
 * datetime > date > html > number > yesno > table > link > longtext > text)
 * and each family helper below decides one step, so no helper branches on
 * another family's signals. Pure refactor of the former 41-branch classifier
 * (#7247); behavior is pinned by {@code controlKinds.test.ts}.
 */
export function classifyEditorControl(
  schema: ContentTypeFieldSummary | undefined,
  fieldName: string,
): EditorWidgetKind {
  const signals = controlSignals(schema, fieldName);
  return (
    hiddenKind(signals) ??
    communityKind(signals) ??
    keywordKind(signals) ??
    singleChoiceKind(signals) ??
    multiChoiceKind(signals) ??
    checkboxTreeKind(signals) ??
    imageKind(signals) ??
    fileKind(signals) ??
    dateTimeKind(signals) ??
    dateKind(signals) ??
    richTextKind(signals) ??
    numberKind(signals) ??
    yesNoKind(signals) ??
    tableKind(signals) ??
    linkKind(signals) ??
    longTextKind(signals) ??
    "text"
  );
}

interface ControlSignals {
  control: string;
  name: string;
  dataType: string;
  sibling: boolean;
}

function controlSignals(
  schema: ContentTypeFieldSummary | undefined,
  fieldName: string,
): ControlSignals {
  const name = norm(fieldName || schema?.name);
  return {
    control: norm(schema?.control),
    name,
    dataType: norm(schema?.dataType),
    sibling: /_(filename|ext|type|mime|size|width|height|alt)$/.test(name),
  };
}

/**
 * {@code sys_HiddenInput} renders as a hidden input: the value still round-trips
 * through save, but the operator never sees or edits it (#8204). Checked first:
 * a hidden control is hidden regardless of the field's data type.
 */
function hiddenKind({ control }: ControlSignals): EditorWidgetKind | null {
  if (control === "sys_hiddeninput") {
    return "hidden";
  }
  return null;
}

function communityKind({ control, name }: ControlSignals): EditorWidgetKind | null {
  if (name === "sys_communityid" || name.includes("community") || control.includes("community")) {
    return "community";
  }
  return null;
}

function keywordKind({ control, name }: ControlSignals): EditorWidgetKind | null {
  if (control.includes("keyword") || name.includes("keyword")) {
    return "keyword";
  }
  return null;
}

/**
 * Single-choice catalog controls (#8170): an explicit dropdown, radio group,
 * or list box. Runs before the file/image/date families so the control name
 * wins over a coincidental field-name token; community/keyword keep
 * precedence above (pinned by {@code controlKinds.test.ts}).
 */
function singleChoiceKind({ control }: ControlSignals): EditorWidgetKind | null {
  if (
    control.includes("dropdownsingle") ||
    control.includes("radiobutton") ||
    (control.includes("listbox") && !control.includes("listboxmulti"))
  ) {
    return "singlechoice";
  }
  return null;
}

/**
 * Multi-choice catalog controls (#8170): a multi dropdown, check-box group,
 * or multi list box. {@code sys_CheckBoxGroup} is excluded from the yes-no
 * widget by {@link isYesNoControl} and lands here instead.
 */
function multiChoiceKind({ control }: ControlSignals): EditorWidgetKind | null {
  if (
    control.includes("dropdownmultiple") ||
    control.includes("checkboxgroup") ||
    control.includes("listboxmulti")
  ) {
    return "multichoice";
  }
  return null;
}

/**
 * Taxonomy tree controls (#8341): {@code sys_CheckBoxTree} and
 * {@code sys_CheckBoxTreeJS} render the category tree with checkboxes. Runs
 * before the yes-no family, which explicitly excludes tree checkboxes
 * ({@link isYesNoControl}), so the tree never degrades to a plain checkbox.
 */
function checkboxTreeKind({ control }: ControlSignals): EditorWidgetKind | null {
  if (control.includes("checkboxtree") || control.includes("treecheckbox")) {
    return "checkboxtree";
  }
  return null;
}

/**
 * Presentation for a choice row, derived from the raw control name. Single
 * list boxes render as a sized select; the widget picks select vs
 * select-multiple from the row kind.
 */
export function choiceVariantForControl(
  control: string | undefined | null,
): ChoiceControlVariant {
  const normed = (control ?? "").trim().toLowerCase();
  if (normed.includes("radiobutton")) {
    return "radio";
  }
  if (normed.includes("checkboxgroup")) {
    return "checkbox";
  }
  if (normed.includes("listbox")) {
    return "listbox";
  }
  return "dropdown";
}

/**
 * Radio and checkbox choice presentations render one input per option, so
 * the row cannot use the implicit row {@code label} wrapper (a label must
 * not wrap several labelable elements, and an enclosing label does not name
 * a group role). Those rows render in a {@code div} with the visible label
 * text as the group's {@code aria-labelledby} target.
 */
export function isGroupedChoiceRow(
  kind: EditorWidgetKind,
  variant: ChoiceControlVariant | undefined,
): boolean {
  return (
    kind === "checkboxtree" ||
    (kind === "singlechoice" && variant === "radio") ||
    (kind === "multichoice" && variant === "checkbox")
  );
}

function imageKind({ control, name, sibling }: ControlSignals): EditorWidgetKind | null {
  if (sibling) {
    return null;
  }
  if (
    control.includes("image") ||
    control.includes("webimage") ||
    name === "img" ||
    name.includes("image")
  ) {
    return "image";
  }
  return null;
}

function fileKind({ control, name, sibling }: ControlSignals): EditorWidgetKind | null {
  if (sibling) {
    return null;
  }
  if (
    control === "sys_file" ||
    control.includes("sys_file") ||
    control.endsWith("_file") ||
    name === "item_file_attachment" ||
    (name.includes("file") && !name.includes("profile"))
  ) {
    return "file";
  }
  return null;
}

function dateTimeKind({ control, dataType }: ControlSignals): EditorWidgetKind | null {
  if (
    control.includes("datetime") ||
    dataType === "datetime" ||
    dataType.includes("timestamp")
  ) {
    return "datetime";
  }
  return null;
}

function dateKind({ control, dataType }: ControlSignals): EditorWidgetKind | null {
  if (
    control.includes("calendar") ||
    control.includes("sys_date") ||
    (control.includes("date") && !control.includes("update")) ||
    dataType === "date"
  ) {
    return "date";
  }
  return null;
}

function richTextKind({ control, dataType }: ControlSignals): EditorWidgetKind | null {
  // #6834 rename: the new emitted name maps to html; the legacy tinymce
  // alias keeps working until the installer upgrade task migrates stored types.
  // #7873: sys_eWebEditPro is the pre-EditLive rich-text control still stored
  // on ancient content types; it renders rich text in the legacy editor too.
  if (
    control === "sys_default_richtext_editor" ||
    control.includes("tinymce") ||
    control.includes("editlive") ||
    control.includes("ewebedit") ||
    control.includes("html") ||
    dataType === "html"
  ) {
    return "html";
  }
  return null;
}

function numberKind({ control, dataType }: ControlSignals): EditorWidgetKind | null {
  // sys_EditBox stays a single-line input unless the catalog data type is maxtext
  // (CLOB / long text). sys_TextArea and other textarea controls are always long text.
  if (
    dataType === "integer" ||
    dataType === "number" ||
    dataType === "float" ||
    control === "sys_number"
  ) {
    return "number";
  }
  return null;
}

function yesNoKind({ control, dataType }: ControlSignals): EditorWidgetKind | null {
  if (isYesNoControl(control, dataType)) {
    return "yesno";
  }
  return null;
}

function tableKind({ control, dataType }: ControlSignals): EditorWidgetKind | null {
  if (isTableControl(control, dataType)) {
    return "table";
  }
  return null;
}

function linkKind({ control, name, dataType }: ControlSignals): EditorWidgetKind | null {
  if (isLinkControl(control, name, dataType)) {
    return "link";
  }
  return null;
}

function longTextKind({ control, dataType }: ControlSignals): EditorWidgetKind | null {
  if (control.includes("textarea") || dataType === "maxtext") {
    return "longtext";
  }
  return null;
}

/** {@code sys_SingleCheckBox}. Group and tree checkboxes stay off this widget. */
function isYesNoControl(control: string, dataType: string): boolean {
  if (dataType === "boolean") {
    return true;
  }
  if (control.includes("group") || control.includes("tree")) {
    return false;
  }
  return control === "sys_singlecheckbox" || control.includes("singlecheckbox");
}

/** {@code sys_Table} grid. Related-content tables stay off this widget. */
function isTableControl(control: string, dataType: string): boolean {
  if (control.includes("related")) {
    return false;
  }
  if (dataType === "table") {
    return true;
  }
  return control === "sys_table" || control.includes("sys_table");
}

function isLinkControl(control: string, name: string, dataType: string): boolean {
  if (control.includes("related")) {
    return false;
  }
  if (dataType === "link") {
    return true;
  }
  const tokens = ["pagelink", "managedlink", "rxhyperlink", "sys_link", "sys_url"];
  return tokens.some((token) => control === token || control.includes(token) || name === token);
}

function numericRowFields(
  schema: ContentTypeFieldSummary | undefined,
  kind: EditorWidgetKind,
): Pick<EditorFieldRow, "numericInteger" | "numericMinimum" | "numericMaximum"> {
  if (kind !== "number") {
    return {};
  }
  const meta = numericMetaForSchema(schema);
  if (!meta) {
    return { numericInteger: true };
  }
  return {
    numericInteger: meta.integer,
    numericMinimum: meta.minimum,
    numericMaximum: meta.maximum,
  };
}

export function isSchemaInjectedKind(kind: EditorWidgetKind): boolean {
  return (
    kind === "file" ||
    kind === "image" ||
    kind === "community" ||
    kind === "keyword" ||
    kind === "singlechoice" ||
    kind === "multichoice" ||
    kind === "checkboxtree" ||
    kind === "html" ||
    kind === "date" ||
    kind === "datetime"
  );
}

/**
 * Merge itemmanagement scalar fields with content-type controls.
 * Schema-only file/image/community/keyword/choice/html rows are injected so
 * binary, sys_* community, and catalog-backed choice controls still render
 * when omitted from GET fields.
 *
 * <p>Rows are returned in content-type {@code sequence} order (#8204): a
 * sequenced row sorts before an unsequenced one, unsequenced rows keep the
 * incoming order, and the field name breaks ties between sequenced peers.</p>
 */
export function mergeEditorRows(
  payload: ItemEditorFields,
  schemaFields: ContentTypeFieldSummary[],
): EditorFieldRow[] {
  const byName = new Map(schemaFields.map((f) => [f.name ?? "", f]));
  const seen = new Set<string>();
  const rows: EditorFieldRow[] = [];

  for (const field of payload.fields) {
    const schema = byName.get(field.name);
    const kind = classifyEditorControl(schema, field.name);
    seen.add(field.name);
    rows.push({
      ...field,
      label: schema?.label || field.name,
      readOnly: schema?.readOnly === true,
      required: isEditorFieldRequired(schema),
      kind,
      ...numericRowFields(schema, kind),
      ...choiceRowFields(schema, kind),
      ...orderAndErrorFields(schema),
      ...schemaFidelityFields(schema),
    });
  }

  for (const schema of schemaFields) {
    const name = (schema.name ?? "").trim();
    if (!name || seen.has(name)) {
      continue;
    }
    const kind = classifyEditorControl(schema, name);
    if (!isSchemaInjectedKind(kind)) {
      continue;
    }
    rows.push({
      name,
      value: "",
      label: schema.label || name,
      readOnly: schema.readOnly === true,
      required: isEditorFieldRequired(schema),
      kind,
      ...choiceRowFields(schema, kind),
      ...orderAndErrorFields(schema),
      ...schemaFidelityFields(schema),
    });
  }
  return rows.sort(compareEditorRows);
}

/**
 * Content-type display order and validation error label (#8204). Blank
 * catalog strings resolve to no extra fields so row shapes stay unchanged.
 */
function orderAndErrorFields(
  schema: ContentTypeFieldSummary | undefined,
): Pick<EditorFieldRow, "sequence" | "defaultValue" | "errorLabel"> {
  const out: Pick<EditorFieldRow, "sequence" | "defaultValue" | "errorLabel"> = {};
  const sequence = schema?.sequence;
  if (typeof sequence === "number" && Number.isFinite(sequence)) {
    out.sequence = sequence;
  }
  // CXF/JAXB JSON can emit numeric-looking DTO strings as JSON numbers
  // (e.g. percPage auto_generate_summary defaultValue 1, #9827) — coerce
  // before trimming, mirroring maxLengthFromStorageSize below.
  const defaultValue = String(schema?.defaultValue ?? "");
  if (defaultValue.trim() !== "") {
    out.defaultValue = defaultValue;
  }
  const errorLabel = String(schema?.errorLabel ?? "");
  if (errorLabel.trim() !== "") {
    out.errorLabel = errorLabel;
  }
  return out;
}

/**
 * Maximum text length implied by a content-type {@code storageSize}
 * (CD-05, #8341). The catalog echoes the field's backend data format, which
 * is a positive integer for sized text columns and a symbolic token
 * ({@code maxtext}, {@code clob}, {@code long}, {@code blob}, ...) for
 * unbounded ones. A number embedded in a sized format
 * ({@code varchar(255)}, {@code 255}) wins; symbolic/unbounded formats and
 * blanks resolve to undefined so the input stays unlimited.
 */
export function maxLengthFromStorageSize(
  storageSize: string | number | undefined | null,
): number | undefined {
  // CXF/JAXB JSON can emit numeric-looking DTO strings as JSON numbers.
  const raw = String(storageSize ?? "").trim().toLowerCase();
  if (!raw) {
    return undefined;
  }
  if (/(maxtext|clob|long|blob|unlimited|max)/.test(raw)) {
    return undefined;
  }
  const match = raw.match(/-?\d+/);
  if (!match) {
    return undefined;
  }
  const size = Number(match[0]);
  return Number.isInteger(size) && size > 0 ? size : undefined;
}

/**
 * Remaining CD-05 field-schema metadata honored by the editor (#8341):
 * storage size, preview visibility, and the binary Clear flag. Optional
 * fields are emitted only when the catalog sets a limiting value, so rows
 * without the metadata keep their existing shape (defaults are "show").
 */
function schemaFidelityFields(
  schema: ContentTypeFieldSummary | undefined,
): Pick<EditorFieldRow, "maxLength" | "showInPreview" | "showClearBinary"> {
  const out: Pick<
    EditorFieldRow,
    "maxLength" | "showInPreview" | "showClearBinary"
  > = {};
  const maxLength = maxLengthFromStorageSize(schema?.storageSize);
  if (maxLength !== undefined) {
    out.maxLength = maxLength;
  }
  if (schema?.showInPreview === false) {
    out.showInPreview = false;
  }
  if (schema?.showClearBinary === false) {
    out.showClearBinary = false;
  }
  return out;
}

/**
 * Deterministic display order (#8204): content-type sequence first,
 * unsequenced rows last, field name as the stable tie-break between sequenced
 * peers. When neither row is sequenced the comparator is equal, so the stable
 * sort keeps the incoming (server) order instead of reshuffling it.
 */
export function compareEditorRows(a: EditorFieldRow, b: EditorFieldRow): number {
  const aSequence = a.sequence;
  const bSequence = b.sequence;
  if (aSequence === undefined && bSequence === undefined) {
    return 0;
  }
  if (aSequence === undefined) {
    return 1;
  }
  if (bSequence === undefined) {
    return -1;
  }
  if (aSequence !== bSequence) {
    return aSequence - bSequence;
  }
  return a.name.localeCompare(b.name);
}

/**
 * Seed content-type default values into an editor draft (#8204). Only empty
 * draft slots are filled: a stored value always wins, so this is safe on any
 * load and only visibly changes a new item. Read-only rows and binary rows are
 * skipped (a read-only field has no editable slot; a text default means
 * nothing for a file/image upload). Returns the same object when nothing
 * changed so callers can avoid a re-render.
 */
export function applyContentTypeDefaults(
  draft: Readonly<Record<string, string>>,
  schemaFields: readonly ContentTypeFieldSummary[],
  childFieldSets: readonly string[] = [],
): Record<string, string> {
  const childSets = new Set(
    childFieldSets.map((name) => (name ?? "").trim()).filter(Boolean),
  );
  let next: Record<string, string> | null = null;
  for (const schema of schemaFields) {
    const name = (schema.name ?? "").trim();
    // Numeric-looking catalog defaults arrive as JSON numbers (#9827).
    const defaultValue = String(schema.defaultValue ?? "");
    if (!name || defaultValue.trim() === "") {
      continue;
    }
    // A read-only field is never user-editable: seeding its default only
    // pollutes the draft (rows, dirty tracking, and save ignore it anyway).
    if (schema.readOnly === true) {
      continue;
    }
    // A complex-child column is edited in its repeatable grid, never as a
    // scalar draft slot: its default must not pollute the scalar form.
    if (childSets.has((schema.fieldSet ?? "").trim())) {
      continue;
    }
    if ((draft[name] ?? "") !== "") {
      continue;
    }
    const kind = classifyEditorControl(schema, name);
    if (kind === "file" || kind === "image") {
      continue;
    }
    next ??= { ...draft };
    next[name] = defaultValue;
  }
  return next ?? (draft as Record<string, string>);
}

/**
 * Attach the choice presentation for single/multi-choice rows. Every other
 * kind resolves to no extra fields so row shapes stay unchanged.
 */
function choiceRowFields(
  schema: ContentTypeFieldSummary | undefined,
  kind: EditorWidgetKind,
): Pick<EditorFieldRow, "choiceVariant"> {
  if (kind !== "singlechoice" && kind !== "multichoice") {
    return {};
  }
  return { choiceVariant: choiceVariantForControl(schema?.control) };
}
