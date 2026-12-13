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

import React, { useCallback, useEffect, useMemo, useState } from "react";
import type { DeveloperSection } from "../app/deepLinks/allowlists";
import { DEVELOPER_SECTIONS } from "../app/deepLinks/allowlists";
import { listDesignProblems, type DesignProblem } from "../api/developer/problemsApi";
import { CatalogHint, CatalogStatus, SimpleCatalogTable } from "./CatalogTable";
import { catalogColors, mutedCell, openButtonStyle } from "./catalogStyles";
import { panelErrMsg } from "./errors";
import { DEV_MSG } from "./messages";

export interface ProblemsPanelProps {
  /** Navigate-to-source when the problem names a peer Developer section. */
  onNavigateToSource?: (section: DeveloperSection) => void;
  /** Navigate to the offending object (section + object id) when provided. */
  onNavigateToObject?: (section: DeveloperSection, objectId: string) => void;
}

function sourceLabel(row: DesignProblem): string {
  return row.objectName?.trim() || row.objectId?.trim() || row.objectType?.trim() || "—";
}

/**
 * Developer Problems — live server-side design validation (#8119 / Workbench §12.4).
 * Server filters by severity + object type; client re-sorts ERROR-first.
 * Distinct from pipeline application Problems on the Pipelines detail page.
 */
export function ProblemsPanel({
  onNavigateToSource,
  onNavigateToObject,
}: ProblemsPanelProps): React.ReactElement {
  const [rows, setRows] = useState<DesignProblem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [severity, setSeverity] = useState<string>("");
  const [domain, setDomain] = useState<string>("");
  const [refreshing, setRefreshing] = useState<boolean>(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      const list = await listDesignProblems({
        severity: severity || null,
        domain: domain || null,
      });
      setRows(list);
    } catch (e: unknown) {
      setError(panelErrMsg(e, DEV_MSG.PROB_ERROR));
    } finally {
      setRefreshing(false);
    }
  }, [severity, domain]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const list = await listDesignProblems({
          severity: severity || null,
          domain: domain || null,
        });
        if (!cancelled) setRows(list);
      } catch (e: unknown) {
        if (!cancelled) setError(panelErrMsg(e, DEV_MSG.PROB_ERROR));
      }
    })();
    return () => {
      cancelled = true;
    };
    // Initial mount only; filter changes go through Refresh/re-scan + selects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sorted = useMemo(() => {
    if (!rows) return [];
    return [...rows].sort((a, b) => {
      if (a.severity !== b.severity) return a.severity === "ERROR" ? -1 : 1;
      return a.message.localeCompare(b.message, undefined, { sensitivity: "base" });
    });
  }, [rows]);

  if (error) {
    return (
      <CatalogStatus testId="developer-prob-error" error>
        {error}
      </CatalogStatus>
    );
  }
  if (rows == null) {
    return (
      <CatalogStatus testId="developer-prob-loading">{DEV_MSG.PROB_LOADING}</CatalogStatus>
    );
  }

  const handleNavigate = (row: DesignProblem) => {
    if (!row.navigateSection) return;
    const section = row.navigateSection as DeveloperSection;
    if (row.objectId && onNavigateToObject) {
      onNavigateToObject(section, row.objectId);
      return;
    }
    onNavigateToSource?.(section);
  };

  return (
    <div data-testid="developer-prob-panel">
      <CatalogHint>{DEV_MSG.PROB_HINT}</CatalogHint>
      <div
        data-testid="developer-prob-filters"
        style={{ display: "flex", gap: "0.75rem", alignItems: "center", margin: "0.5rem 0" }}
      >
        <label htmlFor="developer-prob-severity">
          {DEV_MSG.PROB_FILTER_SEVERITY}
        </label>
        <select
          id="developer-prob-severity"
          data-testid="developer-prob-severity-filter"
          value={severity}
          onChange={(ev) => setSeverity(ev.target.value)}
        >
          <option value="">{DEV_MSG.PROB_FILTER_SEVERITY_ALL}</option>
          <option value="ERROR">{DEV_MSG.PROB_SEV_ERROR}</option>
          <option value="WARNING">{DEV_MSG.PROB_SEV_WARNING}</option>
        </select>
        <label htmlFor="developer-prob-domain">{DEV_MSG.PROB_FILTER_DOMAIN}</label>
        <select
          id="developer-prob-domain"
          data-testid="developer-prob-domain-filter"
          value={domain}
          onChange={(ev) => setDomain(ev.target.value)}
        >
          <option value="">{DEV_MSG.PROB_FILTER_DOMAIN_ALL}</option>
          {DEVELOPER_SECTIONS.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <button
          type="button"
          data-testid="developer-prob-refresh"
          onClick={() => void load()}
          disabled={refreshing}
          style={openButtonStyle}
        >
          {refreshing ? DEV_MSG.PROB_REFRESHING : DEV_MSG.PROB_REFRESH}
        </button>
      </div>
      {sorted.length === 0 ? (
        <CatalogStatus testId="developer-prob-empty">{DEV_MSG.PROB_EMPTY}</CatalogStatus>
      ) : (
        <SimpleCatalogTable
          tableTestId="developer-prob-table"
          rowTestId="developer-prob-row"
          columns={[
            DEV_MSG.PROB_COL_SEVERITY,
            DEV_MSG.PROB_COL_SOURCE,
            DEV_MSG.PROB_COL_MESSAGE,
            DEV_MSG.PROB_COL_LOCATION,
            "",
          ]}
          rows={sorted.map((row) => ({
            key: row.id,
            dataAttrs: {
              "data-prob-id": row.id,
              "data-prob-severity": row.severity,
              "data-prob-domain": row.objectType ?? "",
            },
            cells: [
              <span key="sev" data-testid="developer-prob-severity" style={mutedCell}>
                {row.severity === "WARNING" ? DEV_MSG.PROB_SEV_WARNING : DEV_MSG.PROB_SEV_ERROR}
              </span>,
              <span key="src" data-testid="developer-prob-source" style={mutedCell}>
                {sourceLabel(row)}
              </span>,
              <span key="msg" data-testid="developer-prob-message">
                {row.message}
              </span>,
              <span key="loc" style={mutedCell}>
                {row.location ?? "—"}
              </span>,
              row.navigateSection && (onNavigateToSource || onNavigateToObject) ? (
                <button
                  key="nav"
                  type="button"
                  data-testid="developer-prob-navigate"
                  data-prob-navigate={row.navigateSection}
                  data-prob-object={row.objectId ?? ""}
                  aria-label={`${DEV_MSG.PROB_NAVIGATE} ${sourceLabel(row)}`}
                  onClick={(ev) => {
                    ev.stopPropagation();
                    handleNavigate(row);
                  }}
                  style={openButtonStyle}
                >
                  {DEV_MSG.PROB_NAVIGATE}
                </button>
              ) : (
                <span key="nav" style={{ color: catalogColors.muted }}>
                  —
                </span>
              ),
            ],
          }))}
        />
      )}
    </div>
  );
}
