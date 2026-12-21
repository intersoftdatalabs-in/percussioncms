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

import React, { useCallback, useEffect, useRef, useState } from "react";
import { message } from "../../i18n/message";
import { ADMIN_MSG } from "../messages";
import { formatApiError, isSessionRedirectError } from "../../api/client";
import {
  convertVariants,
  listVariants,
  VariantMigrationForbiddenError,
} from "../../api/admintools";
import type { VariantSelection, VariantSummary } from "../../api/admintools";
import { SimpleCatalogTable } from "../../components/CatalogTable";

function errorLabel(err: unknown): string {
  if (err instanceof VariantMigrationForbiddenError) {
    return message(ADMIN_MSG.VARIANT_FORBIDDEN);
  }
  return formatApiError(err, message(ADMIN_MSG.ERROR_GENERIC));
}

/**
 * Admin &rarr; System Tools &rarr; Variant Migration panel (#8176).
 *
 * <p>Replaces the retired {@code ConvertVariant.jsp}/{@code ConvertVariantResult.jsp}
 * JSF flow: select variant sets, optionally rename the target template, convert,
 * then review the result rows. Every request is Admin-gated server-side; a 403
 * renders the forbidden state.
 */
export const VariantMigrationPanel: React.FC = () => {
  const [variants, setVariants] = useState<VariantSummary[]>([]);
  const [selected, setSelected] = useState<Map<string, string>>(new Map());
  const [results, setResults] = useState<VariantSummary[] | null>(null);
  const [busy, setBusy] = useState<boolean>(false);
  const [loaded, setLoaded] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const isMountedRef = useRef<boolean>(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const found = await listVariants();
      if (isMountedRef.current) {
        setVariants(found);
      }
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      if (isMountedRef.current) {
        setError(errorLabel(err));
      }
    } finally {
      if (isMountedRef.current) {
        setBusy(false);
        setLoaded(true);
      }
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const toggle = (variant: VariantSummary): void => {
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(variant.name)) {
        next.delete(variant.name);
      } else {
        next.set(variant.name, variant.newTemplateName ?? "");
      }
      return next;
    });
  };

  const updateTemplateName = (name: string, value: string): void => {
    setSelected((prev) => {
      if (!prev.has(name)) {
        return prev;
      }
      const next = new Map(prev);
      next.set(name, value);
      return next;
    });
  };

  const convert = async (): Promise<void> => {
    if (selected.size === 0) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const selections: VariantSelection[] = Array.from(selected.entries()).map(
        ([name, newTemplateName]) => ({ name, newTemplateName }),
      );
      const converted = await convertVariants(selections);
      if (isMountedRef.current) {
        setResults(converted);
      }
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      if (isMountedRef.current) {
        setError(errorLabel(err));
      }
    } finally {
      if (isMountedRef.current) {
        setBusy(false);
      }
    }
  };

  const reset = (): void => {
    setResults(null);
    setSelected(new Map());
    setError(null);
    // Reload so converted variants show "Already Processed" from fresh server
    // state. Already-processed rows stay selectable (legacy ConvertVariant.jsp
    // parity — re-conversion is a server-accepted no-op, not a UI lockout),
    // so this refresh is about accurate status labels, not preventing re-picks.
    void load();
  };

  const convertDisabled = busy || selected.size === 0;

  return (
    <div style={{ padding: "16px" }} data-testid="perc-variant-migration-panel">
      <div style={{ marginBottom: "16px" }}>
        <h2 style={{ fontSize: "18px", fontWeight: 600, margin: 0 }}>
          {message(ADMIN_MSG.VARIANT_TITLE)}
        </h2>
        <p style={{ color: "#64748b", margin: "4px 0 0 0", fontSize: "13px" }}>
          {message(ADMIN_MSG.VARIANT_DESCRIPTION)}
        </p>
      </div>

      {error && (
        <div
          role="alert"
          style={{
            padding: "12px",
            background: "#fef2f2",
            color: "#991b1b",
            borderRadius: "4px",
            marginBottom: "16px",
          }}
          data-testid="variant-migration-error"
        >
          {error}
        </div>
      )}

      {results === null && (
        <div>
          {!loaded ? (
            <p style={{ color: "#64748b" }} data-testid="variant-migration-loading">
              {message(ADMIN_MSG.LOADING)}
            </p>
          ) : variants.length === 0 ? (
            error ? null : (
              <p style={{ color: "#64748b" }} data-testid="variant-migration-empty">
                {message(ADMIN_MSG.VARIANT_EMPTY)}
              </p>
            )
          ) : (
            <SimpleCatalogTable
              tableTestId="variant-migration-list"
              tableStyle={{ marginBottom: "16px" }}
              wrapInScrollContainer={false}
              rowTestId="variant-migration-row"
              columns={[
                {
                  label: message(ADMIN_MSG.VARIANT_COL_SELECTED),
                  style: { textAlign: "left", padding: "6px 8px", borderBottom: "1px solid #e2e8f0" },
                },
                {
                  label: message(ADMIN_MSG.VARIANT_COL_NAME),
                  style: { textAlign: "left", padding: "6px 8px", borderBottom: "1px solid #e2e8f0" },
                },
                {
                  label: message(ADMIN_MSG.VARIANT_COL_TEMPLATE),
                  style: { textAlign: "left", padding: "6px 8px", borderBottom: "1px solid #e2e8f0" },
                },
                {
                  label: message(ADMIN_MSG.VARIANT_COL_RESOURCE),
                  style: { textAlign: "left", padding: "6px 8px", borderBottom: "1px solid #e2e8f0" },
                },
                {
                  label: message(ADMIN_MSG.VARIANT_COL_CONTENT_TYPES),
                  style: { textAlign: "left", padding: "6px 8px", borderBottom: "1px solid #e2e8f0" },
                },
                {
                  label: message(ADMIN_MSG.VARIANT_COL_STATUS),
                  style: { textAlign: "left", padding: "6px 8px", borderBottom: "1px solid #e2e8f0" },
                },
              ]}
              rows={variants.map((variant, index) => {
                const isSelected = selected.has(variant.name);
                return {
                  key: variant.name,
                  cells: [
                    {
                      content: (
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggle(variant)}
                          aria-label={message(ADMIN_MSG.VARIANT_ROW_SELECT, [
                            variant.name,
                          ])}
                          data-testid={`variant-migration-checkbox-${index}`}
                        />
                      ),
                      style: { padding: "6px 8px" },
                    },
                    {
                      content: variant.name,
                      style: { padding: "6px 8px", fontSize: "13px" },
                    },
                    {
                      content: (
                        <input
                          type="text"
                          value={isSelected ? selected.get(variant.name) ?? "" : variant.newTemplateName}
                          disabled={!isSelected}
                          onChange={(e) => updateTemplateName(variant.name, e.target.value)}
                          aria-label={`${message(ADMIN_MSG.VARIANT_COL_TEMPLATE)} ${variant.name}`}
                          data-testid={`variant-migration-template-${index}`}
                          style={{ padding: "4px 6px", fontSize: "12px", minWidth: "160px" }}
                        />
                      ),
                      style: { padding: "6px 8px" },
                    },
                    {
                      content: variant.resource,
                      style: { padding: "6px 8px", fontSize: "12px" },
                    },
                    {
                      content: variant.contentTypes.join(", "),
                      style: { padding: "6px 8px", fontSize: "12px" },
                    },
                    {
                      content: variant.processed ? message(ADMIN_MSG.VARIANT_PROCESSED) : "",
                      style: { padding: "6px 8px", fontSize: "12px" },
                    },
                  ],
                };
              })}
            />
          )}

          <button
            type="button"
            onClick={() => void convert()}
            disabled={convertDisabled}
            style={{
              padding: "8px 16px",
              borderRadius: "4px",
              border: "none",
              backgroundColor: "#0284c7",
              color: "#ffffff",
              cursor: convertDisabled ? "not-allowed" : "pointer",
              opacity: convertDisabled ? 0.6 : 1,
            }}
            data-testid="variant-migration-convert-btn"
          >
            {message(ADMIN_MSG.VARIANT_CONVERT)}
          </button>
        </div>
      )}

      {results !== null && (
        <div data-testid="variant-migration-results">
          <h3 style={{ fontSize: "14px", fontWeight: 600, margin: "0 0 12px 0" }}>
            {message(ADMIN_MSG.VARIANT_RESULTS)}
          </h3>
          {results.length === 0 ? (
            <p style={{ color: "#64748b" }} data-testid="variant-migration-results-empty">
              {message(ADMIN_MSG.VARIANT_NO_RESULTS)}
            </p>
          ) : (
            results.map((result, index) => (
              <div
                key={`${result.name}-${index}`}
                style={{
                  background: "#f8fafc",
                  border: "1px solid #e2e8f0",
                  borderRadius: "8px",
                  padding: "12px",
                  marginBottom: "12px",
                }}
                data-testid={`variant-migration-result-${index}`}
              >
                <div style={{ fontSize: "13px", fontWeight: 600 }}>{result.name}</div>
                <div style={{ fontSize: "12px", color: "#475569", marginTop: "4px" }}>
                  {message(ADMIN_MSG.VARIANT_COL_TEMPLATE)}: {result.newTemplateName}
                </div>
                <div style={{ fontSize: "12px", color: "#475569" }}>
                  {message(ADMIN_MSG.VARIANT_COL_RESOURCE)}: {result.resource}
                </div>
                {result.errors.length > 0 && (
                  <ul style={{ color: "#991b1b", fontSize: "12px", margin: "8px 0 0 0" }}>
                    {result.errors.map((e, eIndex) => (
                      <li key={eIndex}>{e}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))
          )}
          <button
            type="button"
            onClick={reset}
            style={{
              padding: "8px 16px",
              borderRadius: "4px",
              border: "1px solid #cbd5e1",
              backgroundColor: "#ffffff",
              color: "#334155",
              cursor: "pointer",
            }}
            data-testid="variant-migration-reset-btn"
          >
            {message(ADMIN_MSG.VARIANT_BACK)}
          </button>
        </div>
      )}
    </div>
  );
};
