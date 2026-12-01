/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { describe, expect, it, vi } from "vitest";
import type { DeveloperSection } from "../../../main/ts/app/deepLinks/allowlists";
import { DeveloperDomainTree } from "../../../main/ts/developer/DeveloperDomainTree";

const LABELS = {
  "content-types": "Content Types",
  templates: "Templates",
  slots: "Slots",
  keywords: "Keywords",
  locales: "Locales",
  "shared-fields": "Shared Fields",
  "system-def": "System Def",
  "item-filters": "Item Filters",
  "display-formats": "Display Formats",
  "action-menus": "Action Menus",
  searches: "Searches",
  views: "Views",
  extensions: "Extensions",
  "relationship-types": "Relationship Types",
  workflows: "Workflows",
  "server-configs": "Server Configs",
  "application-files": "Application Files",
  "file-explorer": "File Explorer",
  "database-explorer": "Database Explorer",
  problems: "Problems",
  "object-sorter": "Object Sorter",
  "ce-controls": "CE Controls",
  sites: "Sites",
  communities: "Communities",
  roles: "Roles",
  "api-keys": "API Keys",
  "community-visibility": "Community Visibility",
  pipelines: "Pipelines",
  preferences: "Preferences",
} as Record<DeveloperSection, string>;

function renderTree(active: DeveloperSection = "content-types") {
  const onSelect = vi.fn();
  render(
    <DeveloperDomainTree
      active={active}
      sectionLabels={LABELS}
      onSelect={onSelect}
    />,
  );
  return { onSelect };
}

describe("DeveloperDomainTree", () => {
  it("keeps legacy tab testids and aria-selected for back-compat", () => {
    renderTree("templates");
    const item = screen.getByTestId("tab-developer-templates");
    expect(item.getAttribute("aria-selected")).toBe("true");
    expect(screen.getByTestId("tab-developer-content-types").getAttribute("aria-selected")).toBe(
      "false",
    );
  });

  it("selects on click and on Enter", () => {
    const { onSelect } = renderTree();
    fireEvent.click(screen.getByTestId("tab-developer-slots"));
    expect(onSelect).toHaveBeenCalledWith("slots");
    const locales = screen.getByTestId("tab-developer-locales");
    locales.focus();
    fireEvent.keyDown(locales, { key: "Enter" });
    expect(onSelect).toHaveBeenCalledWith("locales");
  });

  it("moves focus with ArrowDown / ArrowUp", () => {
    renderTree();
    const first = screen.getByTestId("tab-developer-content-types");
    first.focus();
    fireEvent.keyDown(first, { key: "ArrowDown" });
    expect(document.activeElement?.getAttribute("data-testid")).toBe(
      "tab-developer-shared-fields",
    );
    const second = screen.getByTestId("tab-developer-shared-fields");
    fireEvent.keyDown(second, { key: "ArrowUp" });
    expect(document.activeElement?.getAttribute("data-testid")).toBe(
      "tab-developer-content-types",
    );
  });

  it("collapses a domain and hides its sections until expanded", () => {
    renderTree("templates");
    const header = screen.getByTestId("developer-domain-content");
    fireEvent.click(header);
    expect(screen.queryByTestId("tab-developer-keywords")).toBeNull();
    fireEvent.click(header);
    expect(screen.getByTestId("tab-developer-keywords")).toBeTruthy();
  });

  it("filters sections through the domain search box", () => {
    renderTree();
    fireEvent.change(screen.getByTestId("developer-domain-filter"), {
      target: { value: "template" },
    });
    expect(screen.getByTestId("tab-developer-templates")).toBeTruthy();
    expect(screen.queryByTestId("tab-developer-keywords")).toBeNull();
  });

  it("returns focus to the pre-tree element on Escape", () => {
    renderTree();
    const outside = document.createElement("button");
    outside.setAttribute("data-testid", "outside-btn");
    document.body.appendChild(outside);
    outside.focus();
    try {
      const item = screen.getByTestId("tab-developer-content-types");
      // Real Tab navigation: relatedTarget is the previously focused element
      // while activeElement already points inside the tree.
      fireEvent.focusIn(item, { relatedTarget: outside });
      item.focus();
      fireEvent.keyDown(item, { key: "Escape" });
      expect(document.activeElement).toBe(outside);
    } finally {
      outside.remove();
    }
  });

  it("leaves filter-input editing keys alone", () => {
    const { onSelect } = renderTree();
    const filter = screen.getByTestId("developer-domain-filter");
    filter.focus();
    fireEvent.keyDown(filter, { key: "Home" });
    fireEvent.keyDown(filter, { key: "ArrowDown" });
    fireEvent.keyDown(filter, { key: "Enter" });
    expect(document.activeElement).toBe(filter);
    expect(onSelect).not.toHaveBeenCalled();
  });
});
