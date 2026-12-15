/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import React, { useEffect, useMemo, useState } from "react";
import { coerceDisplayString, getSite, listSites } from "../api/developer/sitesApi";
import type { SiteDef } from "../api/developer/types";
import { CatalogHint, CatalogStatus, SimpleCatalogTable, type SimpleCatalogRow } from "./CatalogTable";
import { catalogColors, mutedCell, openButtonStyle } from "./catalogStyles";
import {
  formatMissingTargetNotice,
  matchTargetRow,
  useDeveloperObjectTarget,
} from "./developerObjectTarget";
import { panelErrMsg } from "./errors";
import { DEV_MSG } from "./messages";
import { SiteCreatePanel } from "./SiteCreatePanel";
import { SiteDetailPanel } from "./SiteDetailPanel";

function siteName(s: SiteDef): string {
  const n = coerceDisplayString(s.name);
  if (n) return n;
  const guid = s.guid;
  if (guid && typeof guid.stringValue === "string" && guid.stringValue.trim()) {
    return guid.stringValue.trim();
  }
  return "";
}

function siteFlags(s: SiteDef): string[] {
  const flags: string[] = [];
  if (s.pageBasedSite) flags.push(DEV_MSG.SITE_FLAG_PAGE);
  if (s.isCanonical ?? s.canonical) flags.push(DEV_MSG.SITE_FLAG_CANONICAL);
  return flags;
}

function siteNameCell(
  s: SiteDef,
  name: string,
  onSelect: (site: SiteDef) => void,
): React.ReactNode {
  return (
    <button
      key="open"
      type="button"
      data-testid="developer-site-open"
      aria-label={`Open ${name}`}
      onClick={(ev) => {
        ev.stopPropagation();
        onSelect(s);
      }}
      style={{ ...openButtonStyle, fontFamily: "monospace" }}
    >
      {name}
    </button>
  );
}

function toSiteCatalogRow(
  s: SiteDef,
  index: number,
  openSite: (site: SiteDef) => void,
  onSelect: (site: SiteDef) => void,
): SimpleCatalogRow {
  const name = siteName(s);
  const flags = siteFlags(s);
  return {
    key: `${name}-${index}`,
    onClick: () => openSite(s),
    cells: [
      siteNameCell(s, name, onSelect),
      <span key="d" style={mutedCell}>
        {s.description || ""}
      </span>,
      <span key="u" style={{ fontFamily: "monospace", fontSize: "0.85rem" }}>
        {s.baseUrl || "—"}
      </span>,
      <span key="f" style={{ fontSize: "0.85rem" }}>
        {flags.length ? flags.join(", ") : "—"}
      </span>,
    ],
  };
}

/**
 * P0.18 — site catalog browse (SY-04) via existing GET /services/sites.
 * Opening a row loads GET detail so workflowName survives a reload.
 */
export function SitesPanel(): React.ReactElement {
  const [items, setItems] = useState<SiteDef[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<SiteDef | "new" | null>(null);

  function reload(): void {
    setError(null);
    listSites()
      .then((list) => {
        setItems(list);
      })
      .catch((e: unknown) => {
        setError(panelErrMsg(e, DEV_MSG.SITE_ERROR));
      });
  }

  useEffect(() => {
    let cancelled = false;
    listSites()
      .then((list) => {
        if (!cancelled) setItems(list);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setError(panelErrMsg(e, DEV_MSG.SITE_ERROR));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function openSite(row: SiteDef): void {
    setSelected(row);
    const name = siteName(row);
    if (!name) return;
    getSite(name)
      .then((detail) => {
        setSelected((current) => {
          if (!current || current === "new" || siteName(current) !== name) return current;
          return detail;
        });
      })
      .catch(() => {
        /* list row remains usable when detail is unavailable */
      });
  }

  function handleCreated(created: SiteDef): void {
    reload();
    setSelected(created);
  }

  function handleDeleted(): void {
    setSelected(null);
    reload();
  }

  /** Pending cross-panel deep-link hand-off (#8179): match by site name. */
  const objectTarget = useDeveloperObjectTarget("sites");
  const [targetNotice, setTargetNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!objectTarget || items == null) return;
    const match = matchTargetRow(items, objectTarget.objectId, siteName);
    if (match && siteName(match)) {
      openSite(match);
    } else {
      setTargetNotice(formatMissingTargetNotice(objectTarget.objectId));
    }
    objectTarget.consume();
    // openSite is a hoisted function declaration; the hand-off is gone after
    // consume() so a re-run is a harmless early return.
  }, [objectTarget, items]);

  /**
   * Rename changes the catalog key: replace the previous-name row, reselect
   * under the renamed site, then reload so Back shows the fresh catalog
   * (#8125).
   */
  function handleRenamed(previousName: string, renamed: SiteDef): void {
    const prevKey = (previousName || "").trim().toLowerCase();
    setItems((prev) =>
      (prev ?? []).map((s) =>
        siteName(s).toLowerCase() === prevKey ? renamed : s,
      ),
    );
    setSelected(renamed);
    reload();
  }

  const sorted = useMemo(() => {
    if (!items) return [];
    return [...items]
      .filter((s) => siteName(s).length > 0)
      .sort((a, b) =>
        siteName(a).localeCompare(siteName(b), undefined, { sensitivity: "base" }),
      );
  }, [items]);

  if (selected === "new") {
    return (
      <SiteCreatePanel onBack={() => setSelected(null)} onCreated={handleCreated} />
    );
  }

  if (selected) {
    return (
      <SiteDetailPanel
        site={selected}
        onBack={() => setSelected(null)}
        onDeleted={handleDeleted}
        onUpdated={(s) => setSelected(s)}
        onRenamed={handleRenamed}
      />
    );
  }

  if (error)
    return (
      <CatalogStatus testId="developer-site-error" error>
        {error}
      </CatalogStatus>
    );
  if (items == null)
    return (
      <CatalogStatus testId="developer-site-loading">{DEV_MSG.SITE_LOADING}</CatalogStatus>
    );

  const newButton = (
    <button
      type="button"
      data-testid="developer-site-new"
      onClick={() => setSelected("new")}
      style={{
        padding: "8px 14px",
        background: catalogColors.accent,
        color: "#fff",
        border: "none",
        borderRadius: "4px",
        cursor: "pointer",
      }}
    >
      {DEV_MSG.SITE_NEW}
    </button>
  );

  if (items.length === 0) {
    return (
      <div data-testid="developer-site-empty">
        {targetNotice ? (
          <CatalogStatus testId="developer-object-target-notice">
            {targetNotice}
          </CatalogStatus>
        ) : null}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "12px",
            flexWrap: "wrap",
            marginBottom: "12px",
          }}
        >
          <CatalogStatus testId="developer-site-empty-msg">{DEV_MSG.SITE_EMPTY}</CatalogStatus>
          {newButton}
        </div>
      </div>
    );
  }

  if (sorted.length === 0)
    return (
      <CatalogStatus testId="developer-site-error" error>
        {DEV_MSG.SITE_BIND_ERROR}
      </CatalogStatus>
    );

  return (
    <div data-testid="developer-site-panel">
      {targetNotice ? (
        <CatalogStatus testId="developer-object-target-notice">
          {targetNotice}
        </CatalogStatus>
      ) : null}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: "12px",
          gap: "12px",
          flexWrap: "wrap",
        }}
      >
        <CatalogHint>{DEV_MSG.SITE_HINT}</CatalogHint>
        {newButton}
      </div>
      <SimpleCatalogTable
        tableTestId="developer-site-table"
        rowTestId="developer-site-row"
        columns={[
          DEV_MSG.SITE_COL_NAME,
          DEV_MSG.SITE_COL_DESC,
          DEV_MSG.SITE_COL_URL,
          DEV_MSG.SITE_COL_FLAGS,
        ]}
        rows={sorted.map((s, index) => toSiteCatalogRow(s, index, openSite, setSelected))}
      />
    </div>
  );
}
