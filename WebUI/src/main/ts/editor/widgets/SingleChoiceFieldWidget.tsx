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

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { message } from "../../i18n/message";
import {
  choiceCatalogText,
  defaultLoadChoices,
  type ChoiceOption,
} from "../choiceField";
import type { ChoiceControlVariant } from "../controlKinds";
import { EDITOR_MSG } from "../messages";
import styles from "../EditorHost.module.css";

export interface SingleChoiceFieldWidgetProps {
  name: string;
  value: string;
  readOnly: boolean;
  invalid?: boolean;
  /**
   * DOM id of the row's inline error text (#6933). Set only while the row
   * carries an error so {@code aria-describedby} never dangles.
   */
  describedById?: string;
  /**
   * DOM id of the row's visible label text. Set for grouped (radio) rows,
   * which render outside the implicit row label so the group can name
   * itself without nesting labels.
   */
  labelledById?: string;
  required?: boolean;
  /** Presentation from the content-type control (dropdown, radio, listbox). */
  variant?: ChoiceControlVariant;
  onChange: (value: string) => void;
  loadChoices?: () => Promise<ChoiceOption[]>;
  /**
   * Fired when a catalog request succeeds with at least one option. An
   * empty catalog falls back to a free-text input and publishes nothing, so
   * catalog-less fields never trip the outside-catalog save gate. A
   * rejected load publishes nothing either.
   */
  onChoices?: (options: ChoiceOption[]) => void;
}

/**
 * Single-choice catalog widget (#8170): {@code sys_DropDownSingle},
 * {@code sys_RadioButtons}, and {@code sys_ListBox} render from the CD-07
 * field choice catalog and fall back to a text input when the field defines
 * no catalog, so authors can still type a value.
 */
export function SingleChoiceFieldWidget({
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
}: SingleChoiceFieldWidgetProps): React.ReactElement {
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

  const selected = choiceCatalogText(value);
  const showClear = loaded && !readOnly && selected.length > 0;
  const clearButton = showClear ? (
    <button
      type="button"
      className={styles.button}
      data-testid={`editor-singlechoice-clear-${name}`}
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
          data-editor-kind="singlechoice"
          name={name}
          value=""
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
        <input
          className={`${styles.input} ${readOnly ? styles.readonly : ""}`}
          data-testid={`editor-field-${name}`}
          data-editor-kind="singlechoice"
          data-choice-fallback="text"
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

  if (variant === "radio") {
    const known = new Set(options.map((opt) => opt.value));
    const draft = selected.length > 0 && !known.has(selected) ? selected : null;
    return (
      <div className={styles.linkRow}>
        <div
          role="radiogroup"
          className={styles.choiceGroup}
          data-testid={`editor-field-${name}`}
          data-editor-kind="singlechoice"
          aria-labelledby={labelledById}
          aria-invalid={invalid ? true : undefined}
          aria-required={required ? true : undefined}
          aria-describedby={describedById}
        >
          {options.map((opt) => (
            <label key={opt.value} className={styles.choiceLabel}>
              <input
                type="radio"
                name={name}
                value={opt.value}
                checked={selected === opt.value}
                disabled={readOnly}
                onChange={() => onChange(opt.value)}
              />
              {opt.label}
            </label>
          ))}
          {draft != null ? (
            <label key={`draft-${draft}`} className={styles.choiceLabel}>
              <input
                type="radio"
                name={name}
                value={draft}
                checked
                disabled={readOnly}
                onChange={() => onChange(draft)}
              />
              {draft}
            </label>
          ) : null}
        </div>
        {clearButton}
      </div>
    );
  }

  const known = new Set(options.map((opt) => opt.value));
  return (
    <div className={styles.linkRow}>
      <select
        className={`${styles.input} ${readOnly ? styles.readonly : ""}`}
        data-testid={`editor-field-${name}`}
        data-editor-kind="singlechoice"
        name={name}
        value={selected}
        size={variant === "listbox" ? Math.min(Math.max(options.length + 1, 2), 8) : undefined}
        disabled={readOnly}
        aria-invalid={invalid ? true : undefined}
        aria-required={required ? true : undefined}
        aria-describedby={describedById}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">{message(EDITOR_MSG.CHOICE_EMPTY)}</option>
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
        {!known.has(selected) && selected.length > 0 ? (
          <option value={selected}>{selected}</option>
        ) : null}
      </select>
      {clearButton}
    </div>
  );
}
