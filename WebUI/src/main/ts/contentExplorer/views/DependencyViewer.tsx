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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import React from "react";
import type { NodeRelationshipSummary } from "./dependencyModel";
import type {
  PSDependencyDetail,
  PSNodeRelationshipSummary,
} from "../../api/contentExplorer/relationship";
import { message } from "../../i18n/message";
import { EXPLORER_MSG } from "../messages";
import {
  composeFromServerSummary,
  type DependencyDimension,
  knownEdgeRows,
  labelFor,
  totalKnownEdges,
} from "./dependencyModel";
import { parseExplorerContentId } from "../../api/contentExplorer/pathItemId";
import {
  fetchDependencyDetails,
  fetchNodeSummary,
  type DependencyDetailDimension,
} from "../../api/contentExplorer/relationshipsApi";

export interface DependencyItem {
  id?: string;
  folderPath?: string;
  path?: string;
}

export interface DependencyViewerProps {
  /** The item whose dependencies are rendered. */
  item: DependencyItem;
  /**
   * AA-link count for the supplied item. Host computes this from the existing AA relationship
   * data on the existing `PSWidgetAssetRelationshipService`; defaults to 0 (the row renders the
   * empty count, never an unknown).
   */
  aaLinkCount?: number;
  /** Optional injection seam for tests: pre-loads the consolidated server summary. */
  loadServerSummary?: (itemId: string) => Promise<PSNodeRelationshipSummary>;
  /** Optional injection seam for tests: summarises server-shape with AA-link count. */
  composeSummary?: (
    item: DependencyItem,
    serverSummary: PSNodeRelationshipSummary,
    aaLinkCount: number,
  ) => NodeRelationshipSummary;
  /**
   * Item-level drill-down loader (#8114): rows behind one dimension. Defaults to
   * {@code GET …/relationships/{id}/details/{dimension}}.
   */
  loadDetails?: (
    itemId: string,
    dimension: DependencyDetailDimension,
  ) => Promise<PSDependencyDetail[]>;
  /** Open one drill-down row in the editor (wired by the Explorer shell). */
  onOpenItem?: (row: DependencyDetailTarget) => void;
  /** Reveal one drill-down row in the Explorer tree (wired by the Explorer shell). */
  onRevealItem?: (row: DependencyDetailTarget) => void;
  ariaLabel?: string;
  className?: string;
}

/** Operator-facing identity of one drill-down row for Open / Reveal navigation. */
export interface DependencyDetailTarget {
  contentId: number;
  title: string;
  path: string;
  type: string;
  state: string;
}

type DetailsState =
  | { kind: "loading" }
  | { kind: "ok"; rows: PSDependencyDetail[] }
  | { kind: "auth" }
  | { kind: "missing" }
  | { kind: "error"; message: string };

async function defaultLoadServerSummary(
  itemId: string,
): Promise<PSNodeRelationshipSummary> {
  return fetchNodeSummary(itemId);
}

function defaultComposeSummary(
  item: DependencyItem,
  server: PSNodeRelationshipSummary,
  aaLinkCount: number,
): NodeRelationshipSummary {
  return composeFromServerSummary(item, server, aaLinkCount);
}

/**
 * Modern Content Explorer's dependency view (US8 / T103).
 *
 * <p>Renders the 6 relationship dimensions for a single node. As of US8 all 6 dimensions are
 * authoritative — the morning "client-side preview" banner is removed; a transient loading
 * skeleton appears during the {@code fetchNodeSummary} round-trip.
 *
 * <p>Item-level drill-down (#8114): every non-zero dimension expands to the actual dependent
 * items (title, path, type, workflow state) with Open / Reveal navigation wired by the host.
 */
export function DependencyViewer(
  props: DependencyViewerProps,
): React.JSX.Element {
  const {
    item,
    aaLinkCount = 0,
    loadServerSummary = defaultLoadServerSummary,
    loadDetails = fetchDependencyDetails,
    onOpenItem,
    onRevealItem,
    composeSummary,
    ariaLabel,
    className,
  } = props;
  const summarise = composeSummary ?? defaultComposeSummary;

  // REST /relationships/{id} needs a numeric content id. List rows often
  // carry host-type-uuid (1-101-708); last segment is the content id (#3571).
  // Unparseable ids must not fall back to the raw string (that 404s the REST
  // path); shell already gates on parseExplorerContentId.
  const parsedId = parseExplorerContentId(item.id);
  const itemId = parsedId != null ? String(parsedId) : "";
  const rawId = String(item.id ?? "").trim();
  const [state, setState] = React.useState<
    | { kind: "loading" }
    | { kind: "ok"; summary: PSNodeRelationshipSummary }
    | { kind: "auth" }
    | { kind: "missing" }
    | { kind: "error"; message: string }
  >({ kind: "loading" });
  const [expanded, setExpanded] = React.useState<
    Partial<Record<DependencyDimension, boolean>>
  >({});
  const [details, setDetails] = React.useState<
    Partial<Record<DependencyDimension, DetailsState>>
  >({});
  const aliveRef = React.useRef(true);
  React.useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);
  // Details fetches outlive the summary round-trip; drop a late response
  // when the selection moved on so stale rows never render under a new item.
  const itemIdRef = React.useRef(itemId);
  itemIdRef.current = itemId;

  React.useEffect(() => {
    let alive = true;
    if (!itemId && rawId) {
      setState({
        kind: "error",
        message: rawId,
      });
      return;
    }
    if (!itemId) {
      // No item id → don't fire a network round-trip; the rest endpoint
      // would 404 on the empty path segment. Render the auth placeholder
      // instead so the dependency view surfaces the no-access signal
      // cleanly (per the bot review on PR #1410).
      setState({ kind: "auth" });
      return;
    }
    setState({ kind: "loading" });
    setExpanded({});
    setDetails({});
    loadServerSummary(itemId)
      .then((summary) => {
        if (!alive) return;
        setState({ kind: "ok", summary });
      })
      .catch((err: unknown) => {
        if (!alive) return;
        if (err && typeof err === "object" && "status" in err) {
          const status = (err as { status: number }).status;
          if (status === 403) {
            setState({ kind: "auth" });
            return;
          }
          if (status === 404) {
            setState({ kind: "missing" });
            return;
          }
        }
        setState({
          kind: "error",
          message: err instanceof Error ? err.message : String(err),
        });
      });
    return () => {
      alive = false;
    };
  }, [itemId, rawId, loadServerSummary]);

  function statusOfDetails(err: unknown): number | undefined {
    if (err && typeof err === "object" && "status" in err) {
      const status = (err as { status: unknown }).status;
      return typeof status === "number" ? status : undefined;
    }
    return undefined;
  }

  function toggleDimension(dimension: DependencyDimension): void {
    if (!itemId) return;
    const isOpen = expanded[dimension] === true;
    if (isOpen) {
      setExpanded((prev) => ({ ...prev, [dimension]: false }));
      return;
    }
    setExpanded((prev) => ({ ...prev, [dimension]: true }));
    // A cached error is not sticky: collapsing and re-expanding retries the
    // load so a transient 500 does not blank the dimension for the session.
    setDetails((prev) => {
      const cached = prev[dimension];
      if (cached !== undefined && cached.kind !== "error") return prev;
      return { ...prev, [dimension]: { kind: "loading" } };
    });
    const cached = details[dimension];
    if (cached !== undefined && cached.kind !== "error") return;
    const requestedId = itemId;
    loadDetails(itemId, dimension)
      .then((rows) => {
        if (!aliveRef.current || itemIdRef.current !== requestedId) return;
        setDetails((prev) => ({ ...prev, [dimension]: { kind: "ok", rows } }));
      })
      .catch((err: unknown) => {
        if (!aliveRef.current || itemIdRef.current !== requestedId) return;
        const status = statusOfDetails(err);
        if (status === 403) {
          setDetails((prev) => ({ ...prev, [dimension]: { kind: "auth" } }));
          return;
        }
        if (status === 404) {
          setDetails((prev) => ({ ...prev, [dimension]: { kind: "missing" } }));
          return;
        }
        setDetails((prev) => ({
          ...prev,
          [dimension]: {
            kind: "error",
            message: err instanceof Error ? err.message : String(err),
          },
        }));
      });
  }

  function toActionTarget(row: PSDependencyDetail): DependencyDetailTarget {
    return {
      contentId: row.contentId,
      title: row.title,
      path: row.path,
      type: row.type,
      state: row.state,
    };
  }

  function renderDetails(
    dimension: DependencyDimension,
  ): React.JSX.Element | null {
    if (expanded[dimension] !== true) return null;
    const detail = details[dimension];
    if (detail === undefined || detail.kind === "loading") {
      return (
        <p
          aria-live="polite"
          data-testid={`dependency-details-${dimension}-loading`}
          style={{ margin: "4px 0 4px 1rem" }}
        >
          {message(EXPLORER_MSG.DEPENDENCY_DETAILS_LOADING)}
        </p>
      );
    }
    if (detail.kind === "auth") {
      return (
        <p
          role="status"
          data-testid={`dependency-details-${dimension}-auth`}
          style={{ margin: "4px 0 4px 1rem" }}
        >
          {message(EXPLORER_MSG.DEPENDENCY_DETAILS_AUTH)}
        </p>
      );
    }
    if (detail.kind === "missing") {
      return (
        <p
          role="alert"
          data-testid={`dependency-details-${dimension}-missing`}
          style={{ margin: "4px 0 4px 1rem" }}
        >
          {message(EXPLORER_MSG.DEPENDENCY_DETAILS_MISSING)}
        </p>
      );
    }
    if (detail.kind === "error") {
      return (
        <p
          role="alert"
          data-testid={`dependency-details-${dimension}-error`}
          style={{ margin: "4px 0 4px 1rem" }}
        >
          {message(EXPLORER_MSG.DEPENDENCY_DETAILS_ERROR)}: {detail.message}
        </p>
      );
    }
    if (detail.rows.length === 0) {
      return (
        <p
          role="status"
          data-testid={`dependency-details-${dimension}-empty`}
          style={{ margin: "4px 0 4px 1rem" }}
        >
          {message(EXPLORER_MSG.DEPENDENCY_DETAILS_EMPTY)}
        </p>
      );
    }
    return (
      <ul
        data-testid={`dependency-details-${dimension}`}
        style={{ listStyle: "none", padding: 0, margin: "4px 0 4px 1rem" }}
      >
        {detail.rows.map((row, index) => {
          const itemKey = row.contentId > 0 ? row.contentId : index;
          const key =
            row.contentId > 0
              ? `${dimension}-${row.contentId}`
              : `${dimension}-row-${index}`;
          const target = toActionTarget(row);
          return (
            <li
              key={key}
              data-testid={`dependency-detail-${dimension}-row-${itemKey}`}
              data-content-id={String(row.contentId)}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
                padding: "4px 0",
                borderBottom: "1px solid #f0f0f0",
              }}
            >
              <span>
                <strong>{row.title || row.path || `#${row.contentId}`}</strong>
                {row.path ? (
                  <span
                    data-testid={`dependency-detail-${dimension}-path-${itemKey}`}
                    style={{ color: "#555" }}
                  >
                    {" "}
                    · {row.path}
                  </span>
                ) : null}
                {row.type ? <span> · {row.type}</span> : null}
                {row.state ? <span> · {row.state}</span> : null}
              </span>
              <span style={{ display: "flex", gap: 4 }}>
                {onOpenItem && row.contentId > 0 ? (
                  <button
                    type="button"
                    data-testid={`dependency-detail-${dimension}-open-${row.contentId}`}
                    onClick={() => onOpenItem(target)}
                  >
                    {message(EXPLORER_MSG.DEPENDENCY_DETAIL_OPEN)}
                  </button>
                ) : null}
                {onRevealItem && row.path ? (
                  <button
                    type="button"
                    data-testid={`dependency-detail-${dimension}-reveal-${itemKey}`}
                    onClick={() => onRevealItem(target)}
                  >
                    {message(EXPLORER_MSG.DEPENDENCY_DETAIL_REVEAL)}
                  </button>
                ) : null}
              </span>
            </li>
          );
        })}
      </ul>
    );
  }

  if (state.kind === "loading") {
    return (
      <section
        role="region"
        aria-label={ariaLabel ?? message(EXPLORER_MSG.DEPENDENCY_TITLE)}
        data-testid="dependency-viewer"
        data-testid-state="loading"
        className={className}
        style={{ border: "1px solid #ccc", padding: 12, background: "#fff" }}
      >
        <p aria-live="polite">{message(EXPLORER_MSG.DEPENDENCY_LOADING)}</p>
      </section>
    );
  }
  if (state.kind === "auth") {
    return (
      <section
        role="region"
        aria-label={ariaLabel ?? message(EXPLORER_MSG.DEPENDENCY_TITLE)}
        data-testid="dependency-viewer"
        data-testid-state="auth"
        className={className}
        style={{ border: "1px solid #ccc", padding: 12, background: "#fff" }}
      >
        <p role="status" aria-live="polite">
          {message(EXPLORER_MSG.PERMISSION_DENIED)}
        </p>
      </section>
    );
  }
  if (state.kind === "missing") {
    return (
      <section
        role="region"
        aria-label={ariaLabel ?? message(EXPLORER_MSG.DEPENDENCY_TITLE)}
        data-testid="dependency-viewer"
        data-testid-state="missing"
        className={className}
        style={{ border: "1px solid #ccc", padding: 12, background: "#fff" }}
      >
        <p role="alert">{message(EXPLORER_MSG.DEPENDENCY_NOT_FOUND)}</p>
      </section>
    );
  }
  if (state.kind === "error") {
    return (
      <section
        role="region"
        aria-label={ariaLabel ?? message(EXPLORER_MSG.DEPENDENCY_TITLE)}
        data-testid="dependency-viewer"
        data-testid-state="error"
        className={className}
        style={{ border: "1px solid #ccc", padding: 12, background: "#fff" }}
      >
        <p role="alert">
          {message(EXPLORER_MSG.DEPENDENCY_ERROR)}: {state.message}
        </p>
      </section>
    );
  }

  const summary: NodeRelationshipSummary = summarise(
    item,
    state.summary,
    aaLinkCount,
  );
  const total = totalKnownEdges(summary);
  const edges = knownEdgeRows(state.summary, aaLinkCount);

  return (
    <section
      role="region"
      aria-label={ariaLabel ?? message(EXPLORER_MSG.DEPENDENCY_TITLE)}
      data-testid="dependency-viewer"
      data-testid-state="ok"
      className={className}
      style={{ border: "1px solid #ccc", padding: 12, background: "#fff" }}
    >
      <h2 style={{ fontSize: "1rem", margin: "0 0 8px 0" }}>
        {message(EXPLORER_MSG.DEPENDENCY_TITLE)}:{" "}
        <code style={{ fontSize: "0.85rem" }}>
          {summary.nodePath ?? summary.nodeId}
        </code>
      </h2>
      <p
        aria-live="polite"
        data-testid="dependency-total"
        style={{ color: "#333", margin: "0 0 8px 0" }}
      >
        Known edges: {total}
      </p>
      {edges.length === 0 ? (
        <p role="status" data-testid="dependency-empty">
          {message(EXPLORER_MSG.DEPENDENCY_EMPTY)}
        </p>
      ) : (
        <ul data-testid="dependency-edges" style={{ margin: "0 0 8px 1rem" }}>
          {edges.map((edge) => (
            <li key={edge.key} data-testid={`dependency-edge-${edge.dimension}`}>
              {edge.label}
            </li>
          ))}
        </ul>
      )}
      <ul
        data-testid="dependency-dimensions"
        style={{ listStyle: "none", padding: 0, margin: 0 }}
      >
        {summary.dimensions.map((d) => {
          const dimension = d.dimension as DependencyDimension;
          const expandable = !d.unknown && d.count > 0;
          const isOpen = expanded[dimension] === true;
          return (
            <li
              key={d.dimension}
              data-testid={`dependency-row-${d.dimension}`}
              style={{
                display: "flex",
                flexDirection: "column",
                padding: "4px 0",
                borderBottom: "1px solid #eee",
                color: d.unknown ? "#888" : "#222",
              }}
            >
              <span
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <span>{labelFor(dimension)}</span>
                <span>
                  {d.unknown ? "—" : d.label ? `${d.label}` : `${d.count}`}
                  {expandable ? (
                    <button
                      type="button"
                      data-testid={`dependency-details-toggle-${d.dimension}`}
                      aria-expanded={isOpen}
                      aria-label={`${isOpen ? message(EXPLORER_MSG.DEPENDENCY_DETAILS_COLLAPSE) : message(EXPLORER_MSG.DEPENDENCY_DETAILS_EXPAND)}: ${labelFor(dimension)}`}
                      onClick={() => toggleDimension(dimension)}
                      style={{ marginLeft: 8 }}
                    >
                      {isOpen
                        ? message(EXPLORER_MSG.DEPENDENCY_DETAILS_COLLAPSE)
                        : message(EXPLORER_MSG.DEPENDENCY_DETAILS_EXPAND)}
                    </button>
                  ) : null}
                </span>
              </span>
              {expandable ? renderDetails(dimension) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
