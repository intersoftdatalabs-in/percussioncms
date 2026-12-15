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

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { message } from "../../i18n/message";
import {
  choiceCatalogText,
  defaultLoadChoices,
  joinChoiceValues,
  splitChoiceValue,
  type ChoiceOption,
} from "../choiceField";
import type { ChoiceControlVariant } from "../controlKinds";
import { EDITOR_MSG } from "../messages";
import styles from "../EditorHost.module.css";

export interface MultiChoiceFieldWidgetProps {
  name: string;
  /**
   * Wire value: selected values joined on the multi-value separator (one
   * newline-joined string, mirroring the backend mapper).
   */
  value: string;
  readOnly: boolean;
  invalid?: boolean;
  /**
   * DOM id of the row's inline error text (#6933). Set only while the row
   * carries an error so {@code aria-describedby} never dangles.
   */
  describedById?: string;
  /**
   * DOM id of the row's visible label text. Set for grouped (checkbox)
   * rows, which render outside the implicit row label so the group can
   * name itself without nesting labels.
   */
  labelledById?: string;
  required?: boolean;
  /** Presentation from the content-type control (dropdown, checkbox, listbox). */
  variant?: ChoiceControlVariant;
  onChange: (value: string) => void;
  loadChoices?: () => Promise<ChoiceOption[]>;
  /**
   * Fired when a catalog request succeeds with at least one option. An
   * empty catalog falls back to a one-value-per-line textarea and publishes
   * nothing, so catalog-less fields never trip the outside-catalog save
   * gate. A rejected load publishes nothing either.
   */
  onChoices?: (options: ChoiceOption[]) => void;
}

/**
 * Multi-choice catalog widget (#8170): {@code sys_DropDownMultiple},
 * {@code sys_CheckBoxGroup}, and {@code sys_ListBoxMulti} render from the
 * CD-07 field choice catalog and fall back to a one-value-per-line textarea
 * (exactly the wire format) when the field defines no catalog.
 */
export function MultiChoiceFieldWidget({
  name,
  value,
  readOnly,
  invalid,
  describedById,
  labelledById,
  required,
  variant = "dropdown",
  onChange,
  loadChoices = defaultLoadChoices,
  onChoices,
}: MultiChoiceFieldWidgetProps): React.ReactElement {
  const [options, setOptions] = useState<ChoiceOption[]>([]);
  const [loaded, setLoaded] = useState(false);
  const onChoicesRef = useRef(onChoices);
  onChoicesRef.current = onChoices;

  useEffect(() => {
    let cancelled = false;
    setLoaded(false);
    void loadChoices()
      .then((rows) => {
        if (!cancelled) {
          setOptions(rows);
          setLoaded(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setOptions([]);
          setLoaded(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [loadChoices]);

  // Same commit as the option nodes. A passive effect can run after Save
  // already sees those options and would PUT a value outside the catalog.
  useLayoutEffect(() => {
    if (loaded && options.length > 0) {
      onChoicesRef.current?.(options);
    }
  }, [loaded, options]);

  // Normalized once with the family's existing choiceCatalogText trim
  // (#8267): surrounding whitespace is not significant, matching the
  // single-choice widget (`selected = choiceCatalogText(value)`) and the
  // outside-catalog save gate (per-part trim). Without this, a stored part
  // like " events " missed the trimmed catalog set, rendering a spurious
  // draft while the gate reported the value in-catalog.
  const selected = useMemo(
    () => splitChoiceValue(value).map((part) => choiceCatalogText(part)),
    [value],
  );
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const known = useMemo(() => new Set(options.map((opt) => opt.value)), [options]);
  // Stored values outside the catalog stay visible (and checked) instead of
  // silently dropping, mirroring the single-choice draft option. The save
  // gate names the field; picking catalog choices clears the error.
  // Deduped so repeated unknown values cannot collide on React keys.
  // Parts arrive pre-normalized (see above), so the known check needs no
  // second trim and whitespace-only variants of catalog values never
  // surface as drafts.
  const drafts = useMemo(
    () => [...new Set(selected.filter((part) => part.length > 0 && !known.has(part)))],
    [selected, known],
  );

  function toggle(target: string, checked: boolean): void {
    const next = selected.filter((part) => part !== target);
    if (checked) {
      next.push(target);
    }
    onChange(joinChoiceValues(next));
  }

  const showClear = loaded && !readOnly && selected.length > 0;
  const clearButton = showClear ? (
    <button
      type="button"
      className={styles.button}
      data-testid={`editor-multichoice-clear-${name}`}
      aria-label={message(EDITOR_MSG.CHOICE_CLEAR)}
      onClick={() => onChange("")}
    >
      {message(EDITOR_MSG.CHOICE_CLEAR)}
    </button>
  ) : null;

  if (!loaded) {
    return (
      <div className={styles.linkRow}>
        <select
          className={`${styles.input} ${readOnly ? styles.readonly : ""}`}
          data-testid={`editor-field-${name}`}
          data-editor-kind="multichoice"
          name={name}
          multiple
          value={[]}
          disabled
          aria-labelledby={labelledById}
          aria-invalid={invalid ? true : undefined}
          aria-required={required ? true : undefined}
          aria-describedby={describedById}
          onChange={() => {}}
        >
          <option value="">{message(EDITOR_MSG.CHOICE_EMPTY)}</option>
        </select>
        {clearButton}
      </div>
    );
  }

  if (options.length === 0) {
    return (
      <div className={styles.linkRow}>
        <textarea
          className={`${styles.textarea} ${readOnly ? styles.readonly : ""}`}
          data-testid={`editor-field-${name}`}
          data-editor-kind="multichoice"
          data-choice-fallback="textarea"
          name={name}
          value={value}
          readOnly={readOnly}
          aria-labelledby={labelledById}
          aria-invalid={invalid ? true : undefined}
          aria-required={required ? true : undefined}
          aria-describedby={describedById}
          onChange={(e) => onChange(e.target.value)}
        />
        {clearButton}
      </div>
    );
  }

  if (variant === "checkbox") {
    return (
      <div className={styles.linkRow}>
        <div
          role="group"
          className={styles.choiceGroup}
          data-testid={`editor-field-${name}`}
          data-editor-kind="multichoice"
          aria-labelledby={labelledById}
          aria-invalid={invalid ? true : undefined}
          aria-describedby={describedById}
        >
          {options.map((opt) => (
            <label key={opt.value} className={styles.choiceLabel}>
              <input
                type="checkbox"
                name={name}
                value={opt.value}
                checked={selectedSet.has(opt.value)}
                disabled={readOnly}
                onChange={(e) => toggle(opt.value, e.target.checked)}
              />
              {opt.label}
            </label>
          ))}
          {drafts.map((part) => (
            <label key={`draft-${part}`} className={styles.choiceLabel}>
              <input
                type="checkbox"
                name={name}
                value={part}
                checked
                disabled={readOnly}
                onChange={(e) => toggle(part, e.target.checked)}
              />
              {part}
            </label>
          ))}
        </div>
        {clearButton}
      </div>
    );
  }

  return (
    <div className={styles.linkRow}>
      <select
        className={`${styles.input} ${readOnly ? styles.readonly : ""}`}
        data-testid={`editor-field-${name}`}
        data-editor-kind="multichoice"
        name={name}
        multiple
        size={variant === "listbox" ? Math.min(Math.max(options.length + 1, 2), 8) : Math.min(Math.max(options.length, 2), 4)}
        value={selected}
        disabled={readOnly}
        aria-invalid={invalid ? true : undefined}
        aria-required={required ? true : undefined}
        aria-describedby={describedById}
        onChange={(e) => {
          const next = Array.from(e.target.selectedOptions, (opt) => opt.value);
          onChange(joinChoiceValues(next));
        }}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
        {drafts.map((part) => (
          <option key={`draft-${part}`} value={part}>
            {part}
          </option>
        ))}
      </select>
      {clearButton}
    </div>
  );
}
