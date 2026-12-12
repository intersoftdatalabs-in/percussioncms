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

import type React from "react";

/**
 * Shared color tokens for Developer catalog tables and detail panels.
 * Prefer these over inlining hex so theme tweaks stay in one place (UI-STYLE-01).
 */
export const catalogColors = {
  /** Secondary / muted body text (#4a5568). */
  muted: "#4a5568",
  /** Empty-state and placeholder text (#5b6b7c: 5.5:1 on white, 5.2:1 on
   *  #f7fafc source-viewer fill — WCAG AA normal text, issue #8094). */
  empty: "#5b6b7c",
  /** Table header bottom border (#e2e8f0). */
  headerBorder: "#e2e8f0",
  /** Table body row bottom border (#edf2f7). */
  rowBorder: "#edf2f7",
  /** Open-link / accent / active chrome (#00617f: 7.0:1 on white, 6.4:1 on
   *  the #ebf8ff selected-tree fill and 6.6:1 on #f7fafc — WCAG AA normal
   *  text, issue #8094). */
  accent: "#00617f",
  /** Error / alert text (#b00020). */
  error: "#b00020",
  /** Soft control borders (#cbd5e0). */
  softBorder: "#cbd5e0",
  /** Disabled / inactive primary button fill (#a0aec0). */
  disabled: "#a0aec0",
  /** Default body text for inactive chrome (#2d3748). */
  text: "#2d3748",
  /** Panel / sticky toolbar fill so chrome matches the catalog surface (#fff). */
  surface: "#fff",
} as const;

/** Shared cell styles for Developer catalog tables. */
export const monoCell: React.CSSProperties = {
  fontFamily: "monospace",
};

export const mutedMonoCell: React.CSSProperties = {
  fontFamily: "monospace",
  color: catalogColors.muted,
};

export const mutedCell: React.CSSProperties = {
  color: catalogColors.muted,
};

export const mutedText: React.CSSProperties = {
  color: catalogColors.muted,
};

export const mutedHintText: React.CSSProperties = {
  color: catalogColors.muted,
  fontSize: "0.9rem",
};

export const emptyStateText: React.CSSProperties = {
  color: catalogColors.empty,
};

export const errorAlert: React.CSSProperties = {
  color: catalogColors.error,
};

export const backButton: React.CSSProperties = {
  marginBottom: "12px",
  background: "transparent",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  padding: "6px 12px",
  cursor: "pointer",
};

export const metaGrid: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "auto 1fr",
  gap: "4px 16px",
  marginTop: "12px",
  fontSize: "0.9rem",
};

/** Text-button style for opening a catalog row detail. */
export const openButtonStyle: React.CSSProperties = {
  background: "none",
  border: "none",
  padding: 0,
  color: catalogColors.accent,
  cursor: "pointer",
  font: "inherit",
  textAlign: "left",
  textDecoration: "underline",
};

/** Catalog table header row (left-aligned, 2px header border). */
export const tableHeaderRow: React.CSSProperties = {
  textAlign: "left",
  borderBottom: `2px solid ${catalogColors.headerBorder}`,
};

/** Catalog table body row (1px row border). */
export const tableRow: React.CSSProperties = {
  borderBottom: `1px solid ${catalogColors.rowBorder}`,
};

/**
 * Density tokens for the Developer shell + detail surfaces (#7498 IA shell).
 * Detail panels use grouped sections/tabs instead of a single column; both
 * panes read spacing from here so comfortable/compact stay in lockstep.
 */
export type DeveloperDensity = "comfortable" | "compact";

export const densityTokens: Record<
  DeveloperDensity,
  {
    /** Catalog table cell padding. */
    cellPadding: string;
    /** Gap between grouped detail sections. */
    sectionGap: string;
    /** Grouped detail section padding. */
    sectionPadding: string;
    /** Shell pane padding. */
    panePadding: string;
    /** Base font size for dense surfaces. */
    fontSize: string;
  }
> = {
  comfortable: {
    cellPadding: "8px 12px",
    sectionGap: "16px",
    sectionPadding: "16px",
    panePadding: "16px",
    fontSize: "0.9rem",
  },
  compact: {
    cellPadding: "4px 8px",
    sectionGap: "8px",
    sectionPadding: "8px",
    panePadding: "8px",
    fontSize: "0.85rem",
  },
};

/** Grouped detail section card (detail panels render groups, not one column). */
export const detailSectionGroup: React.CSSProperties = {
  border: `1px solid ${catalogColors.headerBorder}`,
  borderRadius: "6px",
  background: catalogColors.surface,
};

/** Detail panel tab strip (grouped tabs within a detail surface). */
export const detailTabList: React.CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  gap: "4px",
  borderBottom: `1px solid ${catalogColors.headerBorder}`,
  marginBottom: "12px",
};

/**
 * Sticky toolbar shared by the catalog (center) and detail (right) panes —
 * chrome matches the catalog surface so scrolling content slides under it.
 */
export const stickyToolbar: React.CSSProperties = {
  position: "sticky",
  top: 0,
  zIndex: 2,
  background: catalogColors.surface,
  borderBottom: `1px solid ${catalogColors.headerBorder}`,
  padding: "8px 12px",
  display: "flex",
  alignItems: "center",
  gap: "8px",
};

/** Sticky variant of the grouped detail tab strip. */
export const stickyDetailTabs: React.CSSProperties = {
  ...detailTabList,
  position: "sticky",
  top: 0,
  zIndex: 2,
  background: catalogColors.surface,
  paddingTop: "8px",
};
