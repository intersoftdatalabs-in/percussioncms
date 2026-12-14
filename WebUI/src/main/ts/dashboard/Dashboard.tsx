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

/**
 * Main Dashboard component.
 *
 * <p>Replaces the retired Apache Shindig 3.0.0-beta4 gadget container with
 * a modern React/TypeScript implementation. Loads user's saved dashboard
 * layout and renders widgets accordingly.</p>
 *
 * <p>Features fallback to the SPA Home route via feature flag (URL param
 * {@code ?legacyDashboard=true}); the retired {@code dashboard.jsp} host 301s
 * there as well (#8074).</p>
 */

import React, { useEffect, useState, useCallback, useMemo } from "react";
import { DashboardLayout, type DashboardWidget } from "./DashboardLayout";
import { AddGadgetModal } from "./AddGadgetModal";
import { GadgetSettingsModal, type GadgetSettings } from "./GadgetSettingsModal";
import { useDashboardConfig, type WidgetConfig } from "./hooks/useDashboardConfig";
import {
  GADGET_CATALOG,
  loadPreferredGadgetIds,
  PREFERRED_GADGETS_EVENT,
  type GadgetCatalogEntry,
} from "./gadgetsCatalog";
import { message, MSG } from "../i18n/message";
import { formatApiError } from "../api/home/homeApi";
import { WelcomeWidget } from "./WelcomeWidget";
import { ActivityWidget } from "./ActivityWidget";
import { WorkflowStatusWidget } from "./WorkflowStatusWidget";
import { ProcessMonitorWidget } from "./ProcessMonitorWidget";
import { EffectivenessWidget } from "./EffectivenessWidget";
import { AssetsStatusWidget } from "./AssetsStatusWidget";
import { BulkUploadWidget } from "./BulkUploadWidget";
import { ReportsWidget } from "./ReportsWidget";
import { TrafficWidget } from "./TrafficWidget";
import { BlogsWidget } from "./BlogsWidget";
import { CommentsWidget } from "./CommentsWidget";
import { FormsTrackerWidget } from "./FormsTrackerWidget";
import { CookieConsentWidget } from "./CookieConsentWidget";
import { SEOAuditWidget } from "./SEOAuditWidget";
import { GoogleSetupWidget } from "./GoogleSetupWidget";
import { MembershipWidget } from "./MembershipWidget";
import { SitewideFrameworkWidget } from "./SitewideFrameworkWidget";
import { SiteimproveWidget } from "./SiteimproveWidget";
import { IframeWidget } from "./IframeWidget";
import { GlobalVariablesWidget } from "./GlobalVariablesWidget";
import { WidgetConfigurationWidget } from "./WidgetConfigurationWidget";

/**
 * Available gadgets registry for the dashboard.
 *
 * <p>Names + descriptions are sourced from
 * {@link GADGET_CATALOG} and rendered through
 * {@link message} at use sites so locale switches re-render.</p>
 */
interface GadgetInfo {
  id: string;
  /** TMX key for the localized name. */
  nameKey: string;
  /** English fallback shown by tests / when TMX is unavailable. */
  name: string;
  component: React.ComponentType<any>;
  /** TMX key for the localized description. */
  descriptionKey: string;
  /** English fallback description. */
  description: string;
  category: string;
}

/**
 * Component lookup. Names + descriptions live in
 * {@link GADGET_CATALOG} so headers / descriptions stay in sync
 * with the gadgets catalog.
 */
const GADGET_COMPONENTS: Record<string, React.ComponentType<any>> = {
  welcome: WelcomeWidget,
  workflow: WorkflowStatusWidget,
  activity: ActivityWidget,
  "process-monitor": ProcessMonitorWidget,
  effectiveness: EffectivenessWidget,
  "assets-status": AssetsStatusWidget,
  "bulk-upload": BulkUploadWidget,
  reports: ReportsWidget,
  traffic: TrafficWidget,
  blogs: BlogsWidget,
  comments: CommentsWidget,
  "forms-tracker": FormsTrackerWidget,
  "cookie-consent": CookieConsentWidget,
  "seo-audit": SEOAuditWidget,
  "google-setup": GoogleSetupWidget,
  membership: MembershipWidget,
  "sitewide-framework": SitewideFrameworkWidget,
  siteimprove: SiteimproveWidget,
  iframe: IframeWidget,
  "global-variables": GlobalVariablesWidget,
  "widget-configuration": WidgetConfigurationWidget,
};

function catalogToGadgetInfo(entry: GadgetCatalogEntry): GadgetInfo {
  return {
    id: entry.id,
    nameKey: entry.nameKey,
    name: entry.name,
    component: GADGET_COMPONENTS[entry.id] ?? (() => null),
    descriptionKey: entry.descriptionKey,
    description: entry.description,
    category: entry.category,
  };
}

const AVAILABLE_GADGETS: GadgetInfo[] = GADGET_CATALOG.map(catalogToGadgetInfo);

/**
 * Default Home Gadgets layout — verified CMS/DTS APIs only.
 * Delivery-backed gadgets (Comments, Cookie Consent, Membership) and SEO /
 * Siteimprove are available via Add Gadget; shells without REST peers stay
 * honest "not available" placeholders.
 */
const DEFAULT_GADGET_IDS = [
  "welcome",
  "blogs",
  "workflow",
  "activity",
  "assets-status",
  "process-monitor",
  "google-setup",
  "traffic",
  "effectiveness",
  "forms-tracker",
  "comments",
  "global-variables",
  "cookie-consent",
];

const DEFAULT_GADGETS: DashboardWidget[] = (() => {
  const leftIds = new Set([
    "welcome",
    "blogs",
    "workflow",
    "google-setup",
    "forms-tracker",
    "global-variables",
  ]);
  let leftOrder = 0;
  let rightOrder = 0;
  return DEFAULT_GADGET_IDS.map((id) => {
    const info = AVAILABLE_GADGETS.find((g) => g.id === id);
    const isLeft = leftIds.has(id);
    const order = isLeft ? leftOrder++ : rightOrder++;
    return {
      id,
      name: info?.name ?? id,
      component: info?.component ?? (() => null),
      props: id === "welcome" ? { userName: message(MSG.USER_DEFAULT_NAME) } : {},
      position: {
        column: (isLeft ? "left" : "right") as "left" | "right",
        order,
      },
    } satisfies DashboardWidget;
  });
})();

/** Build layout tiles from preferred catalog ids (session layout prefs). */
function buildGadgetsFromIds(ids: string[]): DashboardWidget[] {
  const out: DashboardWidget[] = [];
  ids.forEach((id, index) => {
    const info = AVAILABLE_GADGETS.find((g) => g.id === id);
    if (!info) return;
    out.push({
      id: info.id,
      name: info.name,
      component: info.component,
      props: {},
      position: {
        column: index % 2 === 0 ? "left" : "right",
        order: Math.floor(index / 2),
      },
    });
  });
  return out.length > 0 ? out : DEFAULT_GADGETS;
}

function initialGadgets(): DashboardWidget[] {
  const preferred = loadPreferredGadgetIds();
  if (preferred && preferred.length > 0) {
    return buildGadgetsFromIds(preferred);
  }
  return DEFAULT_GADGETS;
}

export interface DashboardProps {
  legacyDashboardUrl?: string;
  userId?: string;
  /**
   * When true (Home Gadgets section), avoid full-viewport loading chrome and
   * treat this as an embedded panel rather than a standalone page.
   */
  embedded?: boolean;
}

/**
 * Dashboard gadget host — React widgets formerly shown on the peer dash page.
 * Product placement is Home → Gadgets (PR-7); this component remains reusable.
 * The retired {@code dashboard.jsp} bookmark 301s to SPA Home (#8074), so the
 * legacy fallback below resolves to the SPA Home route, never a shipped JSP.
 *
 * @param legacyDashboardUrl - Optional fallback URL (defaults to SPA Home)
 * @param userId - Optional user ID for loading/saving dashboard configuration
 * @param embedded - Home section embed (compact loading, no peer-page framing)
 */
export const Dashboard: React.FC<DashboardProps> = ({
  legacyDashboardUrl = "/cm/app/home",
  userId,
  embedded = false,
}) => {
  const [gadgets, setGadgets] = useState<DashboardWidget[]>(() => initialGadgets());
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [settingsGadgetId, setSettingsGadgetId] = useState<string | null>(null);
  const [, setIsSaving] = useState(false);
  /**
   * Last failed gadget mutation, rendered as an accessible banner with
   * Retry (re-invokes the failed op) and Dismiss. Cleared on the next
   * mutation attempt.
   */
  const [actionError, setActionError] = useState<{
    message: string;
    retry: () => void;
  } | null>(null);

  // Load dashboard configuration from server
  const { config, isLoading, error: configError, addWidget, removeWidget, updateWidget, saveConfig } =
    useDashboardConfig(userId, true /* autoRefresh */);

  // Session layout prefs from Widget Configuration gadget
  useEffect(() => {
    const onPreferred = (ev: Event) => {
      const detail = (ev as CustomEvent<{ ids?: string[] }>).detail;
      const ids = detail?.ids ?? loadPreferredGadgetIds();
      if (ids && ids.length > 0) {
        setGadgets(buildGadgetsFromIds(ids));
      }
    };
    window.addEventListener(PREFERRED_GADGETS_EVENT, onPreferred);
    return () => window.removeEventListener(PREFERRED_GADGETS_EVENT, onPreferred);
  }, []);

  // Convert WidgetConfig to DashboardWidget format
  const convertToDashboardWidget = useCallback(
    (widgetConfig: WidgetConfig): DashboardWidget | null => {
      const gadgetInfo = AVAILABLE_GADGETS.find((g) => g.id === widgetConfig.widgetKey);
      if (!gadgetInfo) return null;

      return {
        id: widgetConfig.widgetKey,
        name: gadgetInfo.name,
        component: gadgetInfo.component,
        props: widgetConfig.settings || {},
        position: widgetConfig.position,
      };
    },
    []
  );

  // Convert DashboardWidget to WidgetConfig format
  const convertToWidgetConfig = useCallback((dashboardWidget: DashboardWidget): WidgetConfig => {
    return {
      widgetKey: dashboardWidget.id,
      widgetType: dashboardWidget.id,
      position: dashboardWidget.position,
      settings: dashboardWidget.props,
    };
  }, []);

  /**
   * True when the server config maps onto rendered tiles. Classic Shindig
   * configs (labpixies URLs, #8074) map to zero tiles, so the layout effect
   * falls back to {@code DEFAULT_GADGETS} — persisting through
   * {@code addWidget}/{@code removeWidget} would be clobbered by that
   * fallback on the next config propagation. Seed + {@code saveConfig}
   * instead (same pattern as gadget settings, issue #8011).
   */
  const serverCoversRendered = (config?.widgets ?? [])
    .map(convertToDashboardWidget)
    .some((w) => w !== null);

  /** Persist the rendered tile list when the server config cannot (above). */
  const persistRenderedGadgets = useCallback(
    async (list: DashboardWidget[]) => {
      if (!userId) {
        return;
      }
      const seedWidgets = list.map(convertToWidgetConfig);
      const now = new Date().toISOString();
      await saveConfig({
        ...(config ?? {}),
        userId,
        widgets: seedWidgets,
        createdAt: config?.createdAt ?? now,
        updatedAt: now,
      });
    },
    [config, convertToWidgetConfig, saveConfig, userId],
  );

  // Load configuration from server on mount
  useEffect(() => {
    if (config && userId) {
      const dashboardWidgets = config.widgets
        .map(convertToDashboardWidget)
        .filter((w) => w !== null) as DashboardWidget[];

      if (dashboardWidgets.length > 0) {
        setGadgets(dashboardWidgets);
      } else {
        // If config exists but is empty, fallback to defaults and save
        setGadgets(DEFAULT_GADGETS);
      }
    } else if (!userId) {
      // No user ID — preferred session layout or product defaults
      setGadgets(initialGadgets());
    }
  }, [config, userId, convertToDashboardWidget]);

  // Get active gadget IDs for the modal
  const activeGadgetIds = useMemo(() => new Set(gadgets.map((g) => g.id)), [gadgets]);

  // Get available gadgets that aren't already active
  const availableGadgetsForModal: Parameters<typeof AddGadgetModal>[0]["availableGadgets"] = useMemo(
    () =>
      AVAILABLE_GADGETS.map((gadget) => ({
        id: gadget.id,
        name: gadget.name,
        nameKey: gadget.nameKey,
        description: gadget.description,
        descriptionKey: gadget.descriptionKey,
        category: gadget.category,
      })),
    []
  );

  // Check for feature flag to reload SPA Home (retired dashboard.jsp
  // bookmarks 301 here as well — #8074).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("legacyDashboard") === "true") {
      console.log("Legacy dashboard flag detected, redirecting...");
      window.location.href = legacyDashboardUrl;
    }
  }, [legacyDashboardUrl]);

  /**
   * Handle adding a new gadget to the dashboard.
   */
  const handleAddGadget = async (gadgetId: string) => {
    // Find the gadget info
    const gadgetInfo = AVAILABLE_GADGETS.find((g) => g.id === gadgetId);
    if (!gadgetInfo) return;

    try {
      setIsSaving(true);
      setActionError(null);

      // Calculate next order for the left column
      const leftGadgets = gadgets.filter((g) => g.position.column === "left");
      const nextOrder = leftGadgets.length;

      // Create new gadget widget
      const newGadget: DashboardWidget = {
        id: gadgetId,
        name: gadgetInfo.name,
        component: gadgetInfo.component,
        props: {},
        position: { column: "left", order: nextOrder },
      };

      // Add to local state
      setGadgets([...gadgets, newGadget]);

      // Save to server if userId is present
      if (userId) {
        if (serverCoversRendered && addWidget) {
          const widgetConfig = convertToWidgetConfig(newGadget);
          await addWidget(widgetConfig);
        } else {
          await persistRenderedGadgets([...gadgets, newGadget]);
        }
      }

      // Close modal
      setIsModalOpen(false);
    } catch (err) {
      console.error("Failed to add gadget:", err);
      setActionError({
        message: formatApiError(err, message(MSG.DASHBOARD_ACTION_ERROR_ADD)),
        retry: () => {
          void handleAddGadget(gadgetId);
        },
      });
    } finally {
      setIsSaving(false);
    }
  };

  /**
   * Handle removing a gadget from the dashboard.
   */
  const handleRemoveGadget = async (gadgetId: string) => {
    try {
      setIsSaving(true);
      setActionError(null);

      // Remove from local state
      const remaining = gadgets.filter((g) => g.id !== gadgetId);
      setGadgets(remaining);

      // Remove from server if userId is present
      if (userId) {
        if (serverCoversRendered && removeWidget) {
          await removeWidget(gadgetId);
        } else {
          await persistRenderedGadgets(remaining);
        }
      }
    } catch (err) {
      console.error("Failed to remove gadget:", err);
      setActionError({
        message: formatApiError(
          err,
          message(MSG.DASHBOARD_ACTION_ERROR_REMOVE),
        ),
        retry: () => {
          void handleRemoveGadget(gadgetId);
        },
      });
    } finally {
      setIsSaving(false);
    }
  };

  /**
   * Handle saving gadget settings from the Edit Settings dialog.
   *
   * <p>The dialog only edits schema fields, so the persisted settings merge
   * over the tile's current props — non-editable keys (e.g. Activity's
   * {@code durationType}, {@code refreshInterval}) survive a save instead of
   * being silently discarded when tiles rebuild from config. A cleared dialog
   * field arrives as {@code undefined} (explicit reset, issue #8011) and the
   * old prop is removed so the gadget falls back to its default.</p>
   *
   * <p>When the dashboard GET returns an empty configuration, the UI renders
   * the {@code DEFAULT_GADGETS} fallback while {@code config.widgets} stays
   * empty — a bare {@code updateWidget} would no-op on the empty array and
   * the sync effect would then restore defaults, discarding the just-saved
   * settings. The config is seeded with the rendered fallback widgets before
   * applying the update (issue #8011).</p>
   */
  const handleSaveGadgetSettings = async (gadgetId: string, settings: GadgetSettings) => {
    try {
      setIsSaving(true);
      setActionError(null);

      const current = gadgets.find((g) => g.id === gadgetId);
      const merged: Record<string, unknown> = {
        ...((current?.props as Record<string, unknown>) ?? {}),
        ...settings,
      };
      // Explicit reset (issue #8011): cleared fields arrive as undefined —
      // remove the old prop instead of persisting undefined.
      for (const key of Object.keys(settings)) {
        if (settings[key] === undefined) {
          delete merged[key];
        }
      }

      // Merge into local state so the gadget re-renders with new props
      setGadgets((prev) =>
        prev.map((g) => (g.id === gadgetId ? { ...g, props: merged } : g)),
      );

      // Persist to server if userId is present
      if (userId && updateWidget) {
        const configWidgets = config?.widgets ?? [];
        const needsSeed =
          !config ||
          configWidgets.length === 0 ||
          !configWidgets.some((w) => w.widgetKey === gadgetId);
        if (needsSeed) {
          // Seed the empty (or missing-widget) config with the rendered
          // fallback widgets before applying the update.
          const seedWidgets = gadgets.map(convertToWidgetConfig);
          let seeded = seedWidgets.map((w) =>
            w.widgetKey === gadgetId ? { ...w, settings: merged } : w,
          );
          if (!seeded.some((w) => w.widgetKey === gadgetId)) {
            const fallback = current
              ? convertToWidgetConfig({ ...current, props: merged })
              : null;
            if (fallback) {
              seeded = [...seeded, fallback];
            }
          }
          const now = new Date().toISOString();
          await saveConfig({
            ...(config ?? {}),
            userId,
            widgets: seeded,
            createdAt: config?.createdAt ?? now,
            updatedAt: now,
          });
        } else {
          await updateWidget(gadgetId, { settings: merged });
        }
      }

      setSettingsGadgetId(null);
    } catch (err) {
      console.error("Failed to save gadget settings:", err);
      setActionError({
        message: formatApiError(
          err,
          message(MSG.DASHBOARD_ACTION_ERROR_SETTINGS),
        ),
        retry: () => {
          void handleSaveGadgetSettings(gadgetId, settings);
        },
      });
    } finally {
      setIsSaving(false);
    }
  };

  const settingsGadget = settingsGadgetId
    ? gadgets.find((g) => g.id === settingsGadgetId) ?? null
    : null;

  // Show loading state while fetching configuration (never block forever on error)
  if (isLoading && userId) {
    return (
      <div
        data-testid="dashboard-loading"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          minHeight: embedded ? "12rem" : "100vh",
          color: "#999",
        }}
      >
        <p>{message(MSG.DASHBOARD_LOADING)}</p>
      </div>
    );
  }

  return (
    <div style={{ width: "100%" }} data-testid="dashboard-root" data-embedded={embedded ? "1" : "0"}>
      {/* Soft config warning — still show default gadgets */}
      {configError && userId ? (
        <div
          data-testid="dashboard-config-warning"
          role="alert"
          style={{
            padding: "10px 16px",
            color: "#664d03",
            backgroundColor: "#fff3cd",
            borderBottom: "1px solid #ffecb5",
            fontSize: "0.9rem",
          }}
        >
          <span style={{ fontWeight: 600 }}>
            {message(MSG.DASHBOARD_LAYOUT_WARNING_TITLE)}:{" "}
          </span>
          {message(MSG.DASHBOARD_LAYOUT_WARNING_PREFIX)} ({configError}).{" "}
          <a href={legacyDashboardUrl}>{message(MSG.DASHBOARD_LEGACY_LINK)}</a>
        </div>
      ) : null}

      {/* Failed gadget mutation — accessible banner with Retry */}
      {actionError ? (
        <div
          data-testid="dashboard-action-error"
          role="alert"
          style={{
            padding: "10px 16px",
            color: "#842029",
            backgroundColor: "#f8d7da",
            borderBottom: "1px solid #f5c2c7",
            fontSize: "0.9rem",
            display: "flex",
            alignItems: "center",
            gap: 12,
          }}
        >
          <span style={{ flex: 1 }}>{actionError.message}</span>
          <button
            type="button"
            data-testid="dashboard-action-retry"
            onClick={actionError.retry}
            style={{
              backgroundColor: "#842029",
              color: "white",
              border: "none",
              padding: "6px 12px",
              borderRadius: "4px",
              cursor: "pointer",
              fontSize: "0.85em",
            }}
          >
            {message(MSG.RETRY)}
          </button>
          <button
            type="button"
            data-testid="dashboard-action-dismiss"
            onClick={() => setActionError(null)}
            style={{
              background: "none",
              border: "1px solid #842029",
              color: "#842029",
              padding: "5px 12px",
              borderRadius: "4px",
              cursor: "pointer",
              fontSize: "0.85em",
            }}
          >
            {message(MSG.DASHBOARD_ACTION_DISMISS)}
          </button>
        </div>
      ) : null}

      {/* Dashboard Header */}
      <div
        style={{
          padding: "16px 20px",
          borderBottom: "1px solid #e0e0e0",
          backgroundColor: "#f5f5f5",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <h1 style={{ margin: 0, fontSize: embedded ? "1.15em" : "1.5em", color: "#333" }}>
          {message(embedded ? MSG.DASHBOARD_EMBEDDED_TITLE : MSG.DASHBOARD_TITLE)}
        </h1>
        <button
          type="button"
          data-testid="dashboard-add-gadget"
          onClick={() => setIsModalOpen(true)}
          style={{
            backgroundColor: "#2196f3",
            color: "white",
            border: "none",
            padding: "8px 16px",
            borderRadius: "4px",
            cursor: "pointer",
            fontSize: "0.95em",
          }}
        >
          + {message(MSG.DASHBOARD_ADD_GADGET)}
        </button>
      </div>

      {/* Dashboard Layout */}
      <DashboardLayout
        widgets={gadgets}
        onRemoveGadget={handleRemoveGadget}
        onSettingsGadget={setSettingsGadgetId}
      />

      {/* Gadget Settings Modal */}
      <GadgetSettingsModal
        isOpen={settingsGadget !== null}
        gadgetId={settingsGadget?.id ?? ""}
        gadgetName={settingsGadget?.name ?? ""}
        initialSettings={(settingsGadget?.props as Record<string, unknown>) ?? {}}
        onSave={(settings) => {
          if (settingsGadget) {
            void handleSaveGadgetSettings(settingsGadget.id, settings);
          }
        }}
        onClose={() => setSettingsGadgetId(null)}
      />

      {/* Add Gadget Modal */}
      <AddGadgetModal
        isOpen={isModalOpen}
        availableGadgets={availableGadgetsForModal}
        activeGadgetIds={activeGadgetIds}
        onAdd={handleAddGadget}
        onClose={() => setIsModalOpen(false)}
      />
    </div>
  );
};
