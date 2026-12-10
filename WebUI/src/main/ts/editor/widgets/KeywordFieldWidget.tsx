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
import { listKeywords } from "../../api/developer/keywordsApi";
import type { KeywordChoiceSummary, KeywordSummary } from "../../api/developer/types";
import { message } from "../../i18n/message";
import { EDITOR_MSG } from "../messages";
import styles from "../EditorHost.module.css";

export interface KeywordOption {
  value: string;
  label: string;
}

/**
 * Coerce keyword catalog JSON (string, number, or nested object) so `.trim`
 * never throws. REST may emit numeric {@code value} fields.
 */
export function catalogText(raw: unknown): string {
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
      return catalogText(nested);
    }
  }
  return String(raw).trim();
}

export function keywordChoicesForField(
  keywords: KeywordSummary[],
  fieldName: string,
): KeywordOption[] {
  const want = catalogText(fieldName).toLowerCase();
  const match = keywords.find((k) => {
    const value = catalogText(k.value).toLowerCase();
    const label = catalogText(k.label).toLowerCase();
    return value === want || label === want;
  });
  const source: KeywordChoiceSummary[] = match?.choices?.length
    ? match.choices
    : keywords.flatMap((k) => k.choices ?? []);
  const seen = new Set<string>();
  const options: KeywordOption[] = [];
  for (const choice of source) {
    const value = catalogText(choice.value);
    if (!value || seen.has(value)) {
      continue;
    }
    seen.add(value);
    const label = catalogText(choice.label) || value;
    options.push({ value, label });
  }
  return options;
}

/**
 * Empty draft is an allowed clear (not this check). A value is outside the
 * catalog only after choices have loaded and none match.
 */
export function keywordValueOutsideCatalog(
  value: string,
  choices: readonly KeywordOption[] | undefined,
): boolean {
  if (!choices) {
    return false;
  }
  const text = catalogText(value);
  if (!text) {
    return false;
  }
  return !choices.some((choice) => choice.value === text);
}

/**
 * A NUL cannot be stored in item field XML / JDBC text (#5525).
 * Required-empty keyword stays in the required-field gate.
 * Catalog membership stays in {@link collectKeywordOutsideCatalogErrors}.
 */
export function keywordContainsNul(value: string): boolean {
  return (value ?? "").includes("\u0000");
}

/** NUL only. Empty required keyword stays in the required-field gate. */
export function collectKeywordNulFieldErrors(
  rows: readonly { name: string; kind: string; value: string }[],
  invalidMessage: string,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const row of rows) {
    if (row.kind !== "keyword") {
      continue;
    }
    if (keywordContainsNul(row.value)) {
      out[row.name] = invalidMessage;
    }
  }
  return out;
}

export function collectKeywordOutsideCatalogErrors(
  rows: readonly { name: string; kind: string; label: string; value: string }[],
  choicesByField: Readonly<Record<string, readonly KeywordOption[] | undefined>>,
  messageFor: (fieldLabel: string) => string,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const row of rows) {
    if (row.kind !== "keyword") {
      continue;
    }
    if (!keywordValueOutsideCatalog(row.value, choicesByField[row.name])) {
      continue;
    }
    const label = catalogText(row.label) || row.name;
    out[row.name] = messageFor(label);
  }
  return out;
}

/** Substitute {@code {0}} when the TMX runtime did not format arguments. */
export function keywordOutsideCatalogMessage(fieldLabel: string): string {
  const raw = message(EDITOR_MSG.KEYWORD_NOT_IN_CATALOG, [fieldLabel]);
  return raw.includes("{0}") ? raw.split("{0}").join(fieldLabel) : raw;
}

export interface KeywordFieldWidgetProps {
  name: string;
  value: string;
  readOnly: boolean;
  invalid?: boolean;
  /**
   * DOM id of the row's inline error text (#6933). Set only while the row
   * carries an error so {@code aria-describedby} never dangles.
   */
  describedById?: string;
  required?: boolean;
  onChange: (value: string) => void;
  loadKeywords?: () => Promise<KeywordSummary[]>;
  /**
   * Fired when a catalog request succeeds, including an empty catalog.
   * A rejected load does not publish choices.
   */
  onChoices?: (options: KeywordOption[]) => void;
}

/**
 * Stable default catalog loader (#7986). A destructured inline arrow would
 * be a new function identity on every render, re-triggering the
 * `useEffect(..., [loadKeywords])` fetch below into a render → fetch →
 * render loop (thousands of `GET /services/keywords` per editor open).
 * A module-level reference keeps the default identity stable, matching
 * {@code CommunityFieldWidget}'s `loadCommunities = listCommunities`.
 */
function defaultLoadKeywords(): Promise<KeywordSummary[]> {
  return listKeywords(true);
}

export function KeywordFieldWidget({
  name,
  value,
  readOnly,
  invalid,
  describedById,
  required,
  onChange,
  loadKeywords = defaultLoadKeywords,
  onChoices,
}: KeywordFieldWidgetProps): React.ReactElement {
  const [keywords, setKeywords] = useState<KeywordSummary[]>([]);
  const [loaded, setLoaded] = useState(false);
  const onChoicesRef = useRef(onChoices);
  onChoicesRef.current = onChoices;

  useEffect(() => {
    let cancelled = false;
    setLoaded(false);
    void loadKeywords()
      .then((rows) => {
        if (!cancelled) {
          setKeywords(rows);
          setLoaded(true);
        }
      })
      .catch(() => {
        // A failed load is not an empty catalog. Leave choices unpublished
        // so Save is not blocked for values that could not be checked.
        if (!cancelled) {
          setKeywords([]);
          setLoaded(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [loadKeywords]);

  const options = useMemo(
    () => keywordChoicesForField(keywords, name),
    [keywords, name],
  );

  // Same commit as the <option> nodes. A passive effect can run after Save
  // already sees those options and would PUT a value outside the catalog.
  useLayoutEffect(() => {
    if (loaded) {
      onChoicesRef.current?.(options);
    }
  }, [loaded, options]);
  const selected = catalogText(value);
  const showClear = !readOnly && selected.length > 0;

  return (
    <div className={styles.linkRow}>
      <select
        className={`${styles.input} ${readOnly ? styles.readonly : ""}`}
        data-testid={`editor-field-${name}`}
        data-editor-kind="keyword"
        name={name}
        value={selected}
        disabled={readOnly}
        aria-invalid={invalid ? true : undefined}
        aria-required={required ? true : undefined}
        aria-describedby={describedById}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">{message(EDITOR_MSG.KEYWORD_EMPTY)}</option>
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      {showClear ? (
        <button
          type="button"
          className={styles.button}
          data-testid={`editor-keyword-clear-${name}`}
          aria-label={message(EDITOR_MSG.KEYWORD_CLEAR)}
          onClick={() => onChange("")}
        >
          {message(EDITOR_MSG.KEYWORD_CLEAR)}
        </button>
      ) : null}
    </div>
  );
}
