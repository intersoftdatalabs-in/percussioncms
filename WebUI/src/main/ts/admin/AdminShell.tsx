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

import React, { useState } from "react";
import { message } from "../i18n/message";
import { useSpaBootstrap } from "../app/bootstrap/BootstrapContext";
import { ADMIN_MSG } from "./messages";
import { WF_ADMIN_MSG } from "../workflowAdmin/messages";
import { TasksSection } from "./TasksSection";
import { TaskLogsSection } from "./TaskLogsSection";
import { TaskNotifications } from "./TaskNotifications";
import { AdminSectionErrorBoundary } from "./AdminSectionErrorBoundary";
import { ToolsSection, type AdminToolId } from "./tools/ToolsSection";
import { PackagesSection } from "./packages/PackagesSection";
import { WorkflowSection } from "../workflowAdmin/workflow/WorkflowSection";
import { RolesSection } from "../workflowAdmin/role/RolesSection";
import { UsersSection } from "../workflowAdmin/user/UsersSection";
import { CategoriesSection } from "../workflowAdmin/category/CategoriesSection";
import { SsoIdpSection } from "./sso/SsoIdpSection";
import { ScimProvisioningSection } from "./sso/ScimProvisioningSection";
import { ConfigurationCatalogSection } from "./configuration/ConfigurationCatalogSection";
import { replaceAdminTabUrl } from "./configuration/configurationCatalogUrl";
import styles from "./AdminChrome.module.css";

export { AdminSectionErrorBoundary };

/**
 * Unified Admin product shell tabs (#3088).
 * Former Workflow administration tabs (workflow / roles / users / categories)
 * live here alongside tasks, logs, notifications, and system tools.
 */
export type AdminTab =
  | "tasks"
  | "logs"
  | "notifications"
  | "tools"
  | "packages"
  | "workflow"
  | "roles"
  | "users"
  | "categories"
  | "sso"
  | "configuration";

const ADMIN_TABS: readonly AdminTab[] = [
  "tasks",
  "logs",
  "notifications",
  "tools",
  "packages",
  "workflow",
  "roles",
  "users",
  "categories",
  "sso",
  "configuration",
];

/**
 * Tabs a non-Admin (Designer) caller may see: only the Configuration Catalog, which is
 * role-aware read-only (#9653). Every other Admin tab remains Admin-only.
 */
const DESIGNER_ADMIN_TABS: readonly AdminTab[] = ["configuration"];

function adminTabLabel(tab: AdminTab): string {
  switch (tab) {
    case "tasks":
      return message(ADMIN_MSG.TAB_TASKS);
    case "logs":
      return message(ADMIN_MSG.TAB_LOGS);
    case "notifications":
      return message(ADMIN_MSG.TAB_NOTIFICATIONS);
    case "tools":
      return message(ADMIN_MSG.TAB_TOOLS);
    case "packages":
      return message(ADMIN_MSG.TAB_PACKAGES);
    case "workflow":
      return message(WF_ADMIN_MSG.TAB_WORKFLOW);
    case "roles":
      return message(WF_ADMIN_MSG.TAB_ROLES);
    case "users":
      return message(WF_ADMIN_MSG.TAB_USERS);
    case "categories":
      return message(WF_ADMIN_MSG.TAB_CATEGORIES);
    case "sso":
      return message(ADMIN_MSG.TAB_SSO);
    case "configuration":
    default:
      return message(ADMIN_MSG.TAB_CONFIGURATION);
  }
}

export function normalizeAdminShellTab(
  raw: string | null | undefined,
): AdminTab {
  if (raw == null || !raw.trim()) {
    return "tasks";
  }
  const n = raw.trim().toLowerCase();
  return (ADMIN_TABS as readonly string[]).includes(n)
    ? (n as AdminTab)
    : "tasks";
}

export interface AdminShellProps {
  initialTab?: AdminTab | string;
  /** Optional initial admin tool (e.g. ?tool= deep-link, #8266). */
  initialTool?: AdminToolId | string;
  /**
   * When true (SPA AppLayout), shell is under product chrome.
   * Reserved for layout tweaks; no BrandBar today.
   */
  embedded?: boolean;
}

function tabPanel(tab: AdminTab, node: React.ReactNode): React.ReactElement {
  return (
    <AdminSectionErrorBoundary label={tab}>{node}</AdminSectionErrorBoundary>
  );
}

export const AdminShell: React.FC<AdminShellProps> = ({
  initialTab = "tasks",
  initialTool = "security-audit",
}) => {
  // Role-aware tab visibility (#9653): Designer callers reach the Admin shell only for the
  // read-only Configuration Catalog; all other Admin tabs stay Admin-only.
  const { isAdmin } = useSpaBootstrap();
  const visibleTabs: readonly AdminTab[] = isAdmin ? ADMIN_TABS : DESIGNER_ADMIN_TABS;
  const [activeTab, setActiveTab] = useState<AdminTab>(() => {
    const requested = normalizeAdminShellTab(initialTab);
    return visibleTabs.includes(requested) ? requested : visibleTabs[0];
  });

  const tabClass = (tab: AdminTab): string =>
    activeTab === tab ? `${styles.tab} ${styles.tabActive}` : styles.tab;

  /**
   * Tab switch with catalog URL reset (#9795/#9832 review): {@code AdminRoute}
   * derives the initial tab from the pathname, so entering Configuration must
   * canonicalize the pathname to {@code …/admin/configuration} (tab-button
   * entry otherwise leaves it at {@code /admin} or another tab's path and
   * shared links reopen the wrong tab), and leaving Configuration must strip
   * the catalog params + reset the pathname to the target tab so a reload
   * restores the tab actually shown. Other switches keep local-state-only
   * behavior. The URL reset runs before the state flip so the unmounting
   * catalog section cannot overwrite it with a stale sync.
   */
  const selectTab = (tab: AdminTab): void => {
    if (tab === "configuration" || activeTab === "configuration") {
      replaceAdminTabUrl(tab);
    }
    setActiveTab(tab);
  };

  return (
    <div
      className={`perc-admin-shell ${styles.shell}`}
      data-testid="perc-admin-shell"
    >
      <header className={styles.header}>
        <div className={styles.headerRow}>
          <h1 data-testid="perc-admin-shell-title">
            {message(ADMIN_MSG.ADMIN_TITLE)}
          </h1>
        </div>
      </header>

      <nav
        className={`perc-tab-nav ${styles.tabNav}`}
        role="tablist"
        data-testid="perc-admin-tablist"
      >
        {visibleTabs.map((tab) => (
          <button
            key={tab}
            type="button"
            role="tab"
            id={`tab-${tab}`}
            aria-selected={activeTab === tab}
            aria-controls={`panel-${tab}`}
            onClick={() => selectTab(tab)}
            className={tabClass(tab)}
            data-testid={`tab-${tab}`}
          >
            {adminTabLabel(tab)}
          </button>
        ))}
      </nav>

      <main
        className={`perc-tab-content ${styles.tabContent}`}
        role="tabpanel"
        id={`panel-${activeTab}`}
        aria-labelledby={`tab-${activeTab}`}
      >
        {activeTab === "tasks" && tabPanel("tasks", <TasksSection />)}
        {activeTab === "logs" && tabPanel("logs", <TaskLogsSection />)}
        {activeTab === "notifications" &&
          tabPanel("notifications", <TaskNotifications />)}
        {activeTab === "tools" &&
          tabPanel(
            "tools",
            <ToolsSection
              initialTool={initialTool}
              onOpenSsoConfig={() => setActiveTab("sso")}
            />,
          )}
        {activeTab === "packages" &&
          tabPanel("packages", <PackagesSection />)}
        {activeTab === "workflow" && tabPanel("workflow", <WorkflowSection />)}
        {activeTab === "roles" && tabPanel("roles", <RolesSection />)}
        {activeTab === "users" && tabPanel("users", <UsersSection />)}
        {activeTab === "categories" &&
          tabPanel("categories", <CategoriesSection />)}
        {activeTab === "sso" &&
          tabPanel(
            "sso",
            <>
              <SsoIdpSection />
              <ScimProvisioningSection />
            </>,
          )}
        {activeTab === "configuration" &&
          tabPanel("configuration", <ConfigurationCatalogSection />)}
      </main>
    </div>
  );
};
