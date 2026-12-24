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

import { describe, expect, it } from "vitest";
import {
  backButton,
  catalogColors,
  densityTokens,
  detailSectionGroup,
  detailTabList,
  emptyStateText,
  errorAlert,
  metaGrid,
  monoCell,
  mutedCell,
  mutedHintText,
  mutedMonoCell,
  mutedText,
  openButtonStyle,
  stickyDetailTabs,
  stickyToolbar,
  tableHeaderRow,
  tableRow,
} from "../../../main/ts/developer/catalogStyles";

describe("catalogColors tokens", () => {
  it("exposes the documented palette values", () => {
    expect(catalogColors).toEqual({
      muted: "#4a5568",
      empty: "#5b6b7c",
      headerBorder: "#e2e8f0",
      rowBorder: "#edf2f7",
      accent: "#00617f",
      error: "#b00020",
      softBorder: "#cbd5e0",
      disabled: "#a0aec0",
      text: "#2d3748",
      surface: "#fff",
    });
  });
});

describe("shared cell styles", () => {
  it("uses monospace for mono cells and theme colors for muted/error variants", () => {
    expect(monoCell).toEqual({ fontFamily: "monospace" });
    expect(mutedMonoCell).toEqual({
      fontFamily: "monospace",
      color: catalogColors.muted,
    });
    expect(mutedCell).toEqual({ color: catalogColors.muted });
    expect(mutedText).toEqual({ color: catalogColors.muted });
    expect(mutedHintText).toEqual({
      color: catalogColors.muted,
      fontSize: "0.9rem",
    });
    expect(emptyStateText).toEqual({ color: catalogColors.empty });
    expect(errorAlert).toEqual({ color: catalogColors.error });
  });

  it("styles table header/body rows with the theme borders", () => {
    expect(tableHeaderRow).toEqual({
      textAlign: "left",
      borderBottom: `2px solid ${catalogColors.headerBorder}`,
    });
    expect(tableRow).toEqual({
      borderBottom: `1px solid ${catalogColors.rowBorder}`,
    });
  });

  it("defines open-row button and metadata grid styles", () => {
    expect(openButtonStyle).toMatchObject({
      background: "none",
      border: "none",
      textDecoration: "underline",
      color: catalogColors.accent,
      cursor: "pointer",
    });
    expect(metaGrid).toMatchObject({
      display: "grid",
      gridTemplateColumns: "auto 1fr",
    });
    expect(backButton).toMatchObject({
      background: "transparent",
      border: `1px solid ${catalogColors.softBorder}`,
      borderRadius: "4px",
    });
  });
});

describe("catalog chrome styles", () => {
  it("borders detail groups and tab strips with the header border", () => {
    expect(detailSectionGroup).toMatchObject({
      border: `1px solid ${catalogColors.headerBorder}`,
      background: catalogColors.surface,
    });
    expect(detailTabList).toMatchObject({
      display: "flex",
      flexWrap: "wrap",
      borderBottom: `1px solid ${catalogColors.headerBorder}`,
    });
  });

  it("pins the toolbar to the surface background", () => {
    expect(stickyToolbar).toMatchObject({
      position: "sticky",
      top: 0,
      background: catalogColors.surface,
      borderBottom: `1px solid ${catalogColors.headerBorder}`,
      display: "flex",
      alignItems: "center",
    });
  });

  it("stickyDetailTabs extends detailTabList without mutating it", () => {
    expect(stickyDetailTabs).not.toBe(detailTabList);
    expect(stickyDetailTabs).toMatchObject(detailTabList);
    expect(stickyDetailTabs).toMatchObject({
      position: "sticky",
      top: 0,
      background: catalogColors.surface,
      paddingTop: "8px",
    });
    expect("position" in detailTabList).toBe(false);
  });
});

describe("densityTokens", () => {
  it("provides comfortable and compact spacing tokens", () => {
    expect(Object.keys(densityTokens).sort()).toEqual([
      "comfortable",
      "compact",
    ]);
    expect(densityTokens.comfortable).toEqual({
      cellPadding: "8px 12px",
      sectionGap: "16px",
      sectionPadding: "16px",
      panePadding: "16px",
      fontSize: "0.9rem",
    });
    expect(densityTokens.compact).toEqual({
      cellPadding: "4px 8px",
      sectionGap: "8px",
      sectionPadding: "8px",
      panePadding: "8px",
      fontSize: "0.85rem",
    });
  });

  it("keeps every token key present in both modes", () => {
    expect(Object.keys(densityTokens.compact).sort()).toEqual(
      Object.keys(densityTokens.comfortable).sort(),
    );
  });
});
