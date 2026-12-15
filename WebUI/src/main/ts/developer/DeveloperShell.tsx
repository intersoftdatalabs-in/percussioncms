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

import React, { useEffect, useState } from "react";
import {
  normalizeDeveloperSection as normalizeFromAllowlist,
  type DeveloperSection,
} from "../app/deepLinks/allowlists";
import { ActionMenusPanel } from "./ActionMenusPanel";
import { ApiKeysPanel } from "./ApiKeysPanel";
import { CommunitiesPanel } from "./CommunitiesPanel";
import { CommunityVisibilityNavigatorPanel } from "./CommunityVisibilityNavigatorPanel";
import { ContentTypesPanel } from "./ContentTypesPanel";
import { ControlsPanel } from "./ControlsPanel";
import { DeveloperPreferencesPanel } from "./DeveloperPreferencesPanel";
import { ExtensionsPanel } from "./ExtensionsPanel";
import { DisplayFormatsPanel } from "./DisplayFormatsPanel";
import { ItemFiltersPanel } from "./ItemFiltersPanel";
import { KeywordsPanel } from "./KeywordsPanel";
import { LocalesPanel } from "./LocalesPanel";
import { DEV_MSG } from "./messages";
import { PipelinesPanel } from "./PipelinesPanel";
import { RelationshipTypesPanel } from "./RelationshipTypesPanel";
import { RolesPanel } from "./RolesPanel";
import { SearchesPanel } from "./SearchesPanel";
import { ApplicationFilesPanel } from "./ApplicationFilesPanel";
import { FileExplorerPanel } from "./FileExplorerPanel";
import { DatabaseExplorerPanel } from "./DatabaseExplorerPanel";
import { ObjectSorterPanel } from "./ObjectSorterPanel";
import { ProblemsPanel } from "./ProblemsPanel";
import { ServerConfigsPanel } from "./ServerConfigsPanel";
import { SharedFieldsPanel } from "./SharedFieldsPanel";
import { SitesPanel } from "./SitesPanel";
import { SystemDefPanel } from "./SystemDefPanel";
import { SlotsPanel } from "./SlotsPanel";
import { TemplatesPanel } from "./TemplatesPanel";
import { ViewsPanel } from "./ViewsPanel";
import { WorkflowsPanel } from "./WorkflowsPanel";
import { catalogColors, densityTokens, type DeveloperDensity } from "./catalogStyles";
import { DeveloperDomainTree } from "./DeveloperDomainTree";
import { domainLabel, domainOf } from "./developerDomains";
import { DeveloperRelatedLinks } from "./DeveloperRelatedLinks";
import { DeveloperSectionErrorBoundary } from "./DeveloperSectionErrorBoundary";
import {
  DeveloperShellProvider,
  useDeveloperShellContext,
} from "./DeveloperShellContext";
import { normalizeObjectTargetId } from "./developerObjectTarget";

export type { DeveloperSection };

const SECTION_LABEL: Record<DeveloperSection, string> = {
  "content-types": DEV_MSG.TAB_CONTENT_TYPES,
  templates: DEV_MSG.TAB_TEMPLATES,
  slots: DEV_MSG.TAB_SLOTS,
  keywords: DEV_MSG.TAB_KEYWORDS,
  locales: DEV_MSG.TAB_LOCALES,
  "shared-fields": DEV_MSG.TAB_SHARED_FIELDS,
  "system-def": DEV_MSG.TAB_SYSTEM_DEF,
  "item-filters": DEV_MSG.TAB_ITEM_FILTERS,
  "display-formats": DEV_MSG.TAB_DISPLAY_FORMATS,
  "action-menus": DEV_MSG.TAB_ACTION_MENUS,
  searches: DEV_MSG.TAB_SEARCHES,
  views: DEV_MSG.TAB_VIEWS,
  extensions: DEV_MSG.TAB_EXTENSIONS,
  "relationship-types": DEV_MSG.TAB_RELATIONSHIP_TYPES,
  workflows: DEV_MSG.TAB_WORKFLOWS,
  "server-configs": DEV_MSG.TAB_SERVER_CONFIGS,
  "application-files": DEV_MSG.TAB_APPLICATION_FILES,
  "file-explorer": DEV_MSG.TAB_FILE_EXPLORER,
  "database-explorer": DEV_MSG.TAB_DATABASE_EXPLORER,
  problems: DEV_MSG.TAB_PROBLEMS,
  "object-sorter": DEV_MSG.TAB_OBJECT_SORTER,
  "ce-controls": DEV_MSG.TAB_CE_CONTROLS,
  sites: DEV_MSG.TAB_SITES,
  communities: DEV_MSG.TAB_COMMUNITIES,
  roles: DEV_MSG.TAB_ROLES,
  "api-keys": DEV_MSG.TAB_API_KEYS,
  "community-visibility": DEV_MSG.TAB_COMMUNITY_VISIBILITY,
  pipelines: DEV_MSG.TAB_PIPELINES,
  preferences: DEV_MSG.TAB_PREFERENCES,
};

/** Shell default when raw section is missing/unknown (allowlist returns undefined). */
export function normalizeDeveloperSection(
  raw: string | null | undefined,
): DeveloperSection {
  return normalizeFromAllowlist(raw) ?? "content-types";
}

export interface DeveloperShellProps {
  initialSection?: DeveloperSection | string;
  /**
   * Deep-link object hand-off (`?object=` from the Developer route): the peer
   * panel for the initial section auto-selects and opens this catalog token
   * once, or surfaces a missing-object notice.
   */
  initialObjectId?: string | null;
  /**
   * When true (SPA AppLayout), shell is under product chrome — tighter padding.
   */
  embedded?: boolean;
}

/**
 * Right detail rail for the 3-pane shell (#7498).
 *
 * Shell chrome only: domain breadcrumb + section context. All section panels
 * (including database-explorer / problems / object-sorter) render in the
 * center catalog pane — the rail never renders panel content itself.
 */
const DeveloperDetailRail: React.FC<{
  active: DeveloperSection;
  density: DeveloperDensity;
}> = ({ active, density }) => {
  const tokens = densityTokens[density];
  return (
    <aside
      className="perc-developer-detail-rail"
      data-testid="perc-developer-detail-rail"
      aria-label={DEV_MSG.SHELL_DETAIL_TITLE}
      style={{
        borderLeft: `1px solid ${catalogColors.headerBorder}`,
        padding: tokens.panePadding,
        fontSize: tokens.fontSize,
        overflowY: "auto",
        minHeight: 0,
      }}
    >
      <h2
        data-testid="developer-detail-title"
        style={{ margin: "0 0 4px", fontSize: "1rem" }}
      >
        {SECTION_LABEL[active]}
      </h2>
      <p
        data-testid="developer-detail-breadcrumb"
        style={{ margin: "0 0 12px", color: catalogColors.muted }}
      >
        {domainLabel(domainOf(active))}
        {" / "}
        {SECTION_LABEL[active]}
      </p>
      <p style={{ margin: 0, color: catalogColors.muted }}>
        {DEV_MSG.SHELL_RAIL_HINT}
      </p>
    </aside>
  );
};

/**
 * Developer module shell — 3-pane IA (#7498): left domain tree
 * (Content/Assembly/UI/Security/System + Pipeline Apps), center catalog
 * (existing section panels; testids + deep links stable), right detail rail.
 */
function DeveloperShellInner({
  initialSection = "content-types",
  embedded = false,
}: DeveloperShellProps): React.ReactElement {
  const [active, setActive] = useState<DeveloperSection>(() =>
    normalizeDeveloperSection(initialSection),
  );
  const [density, setDensity] = useState<DeveloperDensity>("comfortable");
  const [railOverride, setRailOverride] = useState<boolean | null>(null);
  const shellCtx = useDeveloperShellContext();
  const detailOpen = shellCtx?.detailOpen ?? false;
  const tokens = densityTokens[density];

  useEffect(() => {
    setRailOverride(null);
  }, [detailOpen, active]);

  const railVisible = railOverride ?? !detailOpen;

  /**
   * Cross-panel object deep link (#8179): switch to the peer tab and hand it
   * the targeted object id. The peer panel consumes the hand-off once
   * (auto-select + open, or a missing-object notice).
   */
  const handleNavigateToObject = (section: DeveloperSection, objectId: string): void => {
    shellCtx?.navigateToObject(section, objectId);
    setActive(section);
  };

  /** Manual domain-tree navigation drops any pending object hand-off. */
  const handleSelectSection = (section: DeveloperSection): void => {
    shellCtx?.clearObjectTarget();
    setActive(section);
  };

  return (
    <div
      className="perc-developer-shell"
      data-testid="perc-developer-shell"
      data-embedded={embedded ? "true" : "false"}
      data-density={density}
      style={{
        fontFamily: "var(--perc-font-family, sans-serif)",
        padding: embedded ? "8px 12px 20px" : "20px",
        maxWidth: "100%",
        margin: "0 auto",
      }}
    >
      <header style={{ marginBottom: "12px" }}>
        <h1 style={{ marginBottom: "8px" }}>{DEV_MSG.TITLE}</h1>
        <p style={{ margin: 0, color: catalogColors.muted, maxWidth: "48rem" }}>
          {DEV_MSG.INTRO}
        </p>
        <DeveloperRelatedLinks />
      </header>

      <div
        className="perc-developer-shell-panes"
        data-testid="perc-developer-shell-panes"
        style={{
          display: "grid",
          gridTemplateColumns: railVisible
            ? "240px minmax(320px, 1fr) 260px"
            : "240px minmax(0, 1fr)",
          gap: "0",
          border: `1px solid ${catalogColors.headerBorder}`,
          borderRadius: "8px",
          overflowX: "auto",
          minHeight: "60vh",
        }}
      >
        <nav
          className="perc-domain-nav"
          aria-label={DEV_MSG.TREE_LABEL}
          style={{
            borderRight: `1px solid ${catalogColors.headerBorder}`,
            padding: "12px 8px",
            overflowY: "auto",
            minHeight: 0,
            background: catalogColors.surface,
          }}
        >
          <DeveloperDomainTree
            active={active}
            sectionLabels={SECTION_LABEL}
            onSelect={handleSelectSection}
          />
        </nav>

        <div
          className="perc-catalog-pane"
          data-testid="perc-developer-catalog-pane"
          style={{
            padding: tokens.panePadding,
            minWidth: 0,
            overflowY: "auto",
            fontSize: tokens.fontSize,
            "--perc-catalog-cell-padding": tokens.cellPadding,
            "--perc-catalog-font-size": tokens.fontSize,
          } as React.CSSProperties}
        >
          <div
            role="toolbar"
            aria-label={DEV_MSG.SHELL_DETAIL_TITLE}
            data-testid="developer-shell-toolbar"
            style={{
              position: "sticky",
              top: 0,
              zIndex: 2,
              background: catalogColors.surface,
              borderBottom: `1px solid ${catalogColors.headerBorder}`,
              padding: "8px 0",
              marginBottom: "12px",
              display: "flex",
              alignItems: "center",
              gap: "8px",
            }}
          >
            <span
              id="developer-shell-section-title"
              style={{ fontWeight: 600 }}
            >
              {SECTION_LABEL[active]}
            </span>
            <span style={{ flex: 1 }} />
            <label
              htmlFor="developer-density-select"
              style={{ color: catalogColors.muted, fontSize: "0.85rem" }}
            >
              {DEV_MSG.SHELL_DENSITY_LABEL}
            </label>
            <select
              id="developer-density-select"
              data-testid="developer-density-select"
              value={density}
              onChange={(e) =>
                setDensity(e.target.value as DeveloperDensity)
              }
              style={{
                border: `1px solid ${catalogColors.softBorder}`,
                borderRadius: "4px",
                padding: "4px 8px",
                fontSize: "0.85rem",
              }}
            >
              <option value="comfortable">
                {DEV_MSG.SHELL_DENSITY_COMFORTABLE}
              </option>
              <option value="compact">{DEV_MSG.SHELL_DENSITY_COMPACT}</option>
            </select>
            <button
              type="button"
              data-testid="developer-rail-toggle"
              aria-pressed={railVisible}
              onClick={() => setRailOverride(!railVisible)}
              style={{
                border: `1px solid ${catalogColors.softBorder}`,
                borderRadius: "4px",
                padding: "4px 8px",
                fontSize: "0.85rem",
                background: railVisible ? "#ebf8ff" : "transparent",
                color: catalogColors.text,
                cursor: "pointer",
              }}
            >
              {railVisible ? DEV_MSG.SHELL_RAIL_HIDE : DEV_MSG.SHELL_RAIL_SHOW}
            </button>
          </div>
          <div
            role="tabpanel"
            id={`panel-developer-${active}`}
            aria-labelledby="developer-shell-section-title"
            data-testid={`panel-developer-${active}`}
          >
            <DeveloperSectionErrorBoundary
              key={active}
              label={SECTION_LABEL[active]}
            >
              {active === "content-types" ? (
            <ContentTypesPanel />
          ) : active === "templates" ? (
            <TemplatesPanel />
          ) : active === "slots" ? (
            <SlotsPanel />
          ) : active === "keywords" ? (
            <KeywordsPanel />
          ) : active === "locales" ? (
            <LocalesPanel />
          ) : active === "shared-fields" ? (
            <SharedFieldsPanel />
          ) : active === "system-def" ? (
            <SystemDefPanel />
          ) : active === "item-filters" ? (
            <ItemFiltersPanel />
          ) : active === "display-formats" ? (
            <DisplayFormatsPanel />
          ) : active === "action-menus" ? (
            <ActionMenusPanel />
          ) : active === "searches" ? (
            <SearchesPanel />
          ) : active === "views" ? (
            <ViewsPanel />
          ) : active === "extensions" ? (
            <ExtensionsPanel />
          ) : active === "relationship-types" ? (
            <RelationshipTypesPanel />
          ) : active === "workflows" ? (
            <WorkflowsPanel />
          ) : active === "server-configs" ? (
            <ServerConfigsPanel />
          ) : active === "application-files" ? (
            <ApplicationFilesPanel />
          ) : active === "file-explorer" ? (
            <FileExplorerPanel />
          ) : active === "database-explorer" ? (
            <DatabaseExplorerPanel />
          ) : active === "problems" ? (
            <ProblemsPanel
              onNavigateToSource={handleSelectSection}
              onNavigateToObject={handleNavigateToObject}
            />
          ) : active === "object-sorter" ? (
            <ObjectSorterPanel />
          ) : active === "ce-controls" ? (
            <ControlsPanel />
          ) : active === "sites" ? (
            <SitesPanel />
          ) : active === "communities" ? (
            <CommunitiesPanel />
          ) : active === "roles" ? (
            <RolesPanel />
          ) : active === "api-keys" ? (
            <ApiKeysPanel />
          ) : active === "community-visibility" ? (
            <CommunityVisibilityNavigatorPanel
              onNavigateToObject={handleNavigateToObject}
            />
          ) : active === "pipelines" ? (
            <PipelinesPanel />
          ) : (
            <DeveloperPreferencesPanel />
          )}
            </DeveloperSectionErrorBoundary>
          </div>
        </div>

        {railVisible ? (
          <DeveloperDetailRail active={active} density={density} />
        ) : null}
      </div>
    </div>
  );
}

/**
 * Developer module shell — 3-pane IA (#7498): left domain tree
 * (Content/Assembly/UI/Security/System + Pipeline Apps), center catalog
 * (existing section panels; testids + deep links stable), collapsible right detail rail.
 */
export const DeveloperShell: React.FC<DeveloperShellProps> = ({
  initialSection,
  initialObjectId,
  embedded,
}) => {
  const section = normalizeDeveloperSection(initialSection ?? "content-types");
  const targetObjectId = normalizeObjectTargetId(initialObjectId);
  const initialObjectTarget =
    targetObjectId != null ? { section, objectId: targetObjectId } : null;
  return (
    <DeveloperShellProvider initialObjectTarget={initialObjectTarget}>
      <DeveloperShellInner initialSection={section} embedded={embedded} />
    </DeveloperShellProvider>
  );
};
