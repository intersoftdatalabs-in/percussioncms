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
 * Metadata panel row renderer for the Active Assembly visual editor
 * (spec 998 T016, extracted from AssemblyHost for #9385). Controlled inputs
 * bound to the metadata draft: yes-no rows render a select, long-text/HTML
 * rows a textarea, and every other kind falls back to a text input so every
 * known value stays editable.
 */

import React from "react";
import type { EditorFieldRow } from "../editor/controlKinds";
import { message } from "../i18n/message";
import styles from "./AssemblyHost.module.css";
import { ASSEMBLY_MSG } from "./messages";

export interface AssemblyMetadataRowProps {
  readonly row: EditorFieldRow;
  readonly metadataDraft: Readonly<Record<string, string>>;
  readonly error: string | undefined;
  readonly recycleBusy: boolean;
  readonly onValueChange: (row: EditorFieldRow, value: string) => void;
}

type MetadataChangeEvent = React.ChangeEvent<
  HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
>;

interface MetadataControlProps {
  readonly row: EditorFieldRow;
  readonly value: string;
  readonly error: string | undefined;
  readonly recycleBusy: boolean;
  readonly onChange: (event: MetadataChangeEvent) => void;
}

function MetadataRowLabel({
  row,
}: {
  readonly row: EditorFieldRow;
}): React.ReactElement {
  return (
    <span className={styles.label}>
      {row.label}
      {row.required ? " *" : null}
    </span>
  );
}

function MetadataRowError({
  name,
  error,
}: {
  readonly name: string;
  readonly error: string | undefined;
}): React.ReactElement | null {
  if (!error) {
    return null;
  }
  return (
    <span
      className={styles.fieldError}
      role="alert"
      data-testid={`assembly-metadata-error-${name}`}
    >
      {error}
    </span>
  );
}

function YesNoMetadataControl({
  row,
  value,
  error,
  recycleBusy,
  onChange,
}: MetadataControlProps): React.ReactElement {
  return (
    <select
      className={styles.metadataInput}
      data-testid={`assembly-metadata-field-${row.name}`}
      value={value}
      disabled={row.readOnly || recycleBusy}
      aria-label={row.label}
      aria-required={row.required ? true : undefined}
      aria-invalid={error ? true : undefined}
      onChange={onChange}
    >
      <option value="">{message(ASSEMBLY_MSG.YESNO_EMPTY)}</option>
      <option value="yes">{message(ASSEMBLY_MSG.YESNO_YES)}</option>
      <option value="no">{message(ASSEMBLY_MSG.YESNO_NO)}</option>
    </select>
  );
}

function LongTextMetadataControl({
  row,
  value,
  error,
  recycleBusy,
  onChange,
}: MetadataControlProps): React.ReactElement {
  return (
    <textarea
      className={styles.metadataInput}
      rows={3}
      data-testid={`assembly-metadata-field-${row.name}`}
      value={value}
      disabled={row.readOnly || recycleBusy}
      aria-label={row.label}
      aria-required={row.required ? true : undefined}
      aria-invalid={error ? true : undefined}
      spellCheck={false}
      onChange={onChange}
    />
  );
}

function PlainTextMetadataControl({
  row,
  value,
  error,
  recycleBusy,
  onChange,
}: MetadataControlProps): React.ReactElement {
  return (
    <input
      className={styles.metadataInput}
      type="text"
      data-testid={`assembly-metadata-field-${row.name}`}
      value={value}
      disabled={row.readOnly || recycleBusy}
      aria-label={row.label}
      aria-required={row.required ? true : undefined}
      aria-invalid={error ? true : undefined}
      spellCheck={false}
      autoComplete="off"
      onChange={onChange}
    />
  );
}

function MetadataRowControl(props: MetadataControlProps): React.ReactElement {
  if (props.row.kind === "yesno") {
    return <YesNoMetadataControl {...props} />;
  }
  if (props.row.kind === "longtext" || props.row.kind === "html") {
    return <LongTextMetadataControl {...props} />;
  }
  return <PlainTextMetadataControl {...props} />;
}

export function AssemblyMetadataRow({
  row,
  metadataDraft,
  error,
  recycleBusy,
  onValueChange,
}: AssemblyMetadataRowProps): React.ReactElement {
  const value = Object.prototype.hasOwnProperty.call(metadataDraft, row.name)
    ? (metadataDraft[row.name] ?? "")
    : row.value;
  const onChange = (event: MetadataChangeEvent): void =>
    onValueChange(row, event.target.value);
  return (
    <label
      key={row.name}
      className={styles.metadataRow}
      data-testid={`assembly-metadata-row-${row.name}`}
    >
      <MetadataRowLabel row={row} />
      <MetadataRowControl
        row={row}
        value={value}
        error={error}
        recycleBusy={recycleBusy}
        onChange={onChange}
      />
      <MetadataRowError name={row.name} error={error} />
    </label>
  );
}
