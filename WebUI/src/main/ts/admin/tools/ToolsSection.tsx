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
import { message } from "../../i18n/message";
import { ADMIN_MSG } from "../messages";
import { AdminSectionErrorBoundary } from "../AdminSectionErrorBoundary";
import { AuthReadinessPanel } from "./AuthReadinessPanel";
import { ConsistencyChecker } from "./ConsistencyChecker";
import { SecurityAuditLogViewer } from "./SecurityAuditLogViewer";
import { DoctorPanel } from "./DoctorPanel";
import { VariantMigrationPanel } from "./VariantMigrationPanel";
import { ServerConsolePanel } from "./ServerConsolePanel";

export type AdminToolId =
  | "consistency"
  | "security-audit"
  | "auth-readiness"
  | "doctor"
  | "variant-migration"
  | "server-console";

const TOOLS: readonly AdminToolId[] = [
  "security-audit",
  "consistency",
  "doctor",
  "variant-migration",
  "auth-readiness",
  "server-console",
];

const TOOL_LABELS: Record<AdminToolId, string> = {
  "security-audit": ADMIN_MSG.TOOL_SECURITY_AUDIT,
  consistency: ADMIN_MSG.TOOL_CONSISTENCY,
  doctor: ADMIN_MSG.TOOL_DOCTOR,
  "variant-migration": ADMIN_MSG.TOOL_VARIANT_MIGRATION,
  "auth-readiness": ADMIN_MSG.TOOL_AUTH_READINESS,
  "server-console": ADMIN_MSG.TOOL_SERVER_CONSOLE,
};

/**
 * Normalize a tool token from deep links or query params. The retired
 * standalone {@code rxfix} tab maps to the unified {@code doctor} panel
 * (#8197) so old bookmarks keep working.
 */
export function normalizeAdminTool(
  raw: string | null | undefined,
): AdminToolId {
  if (raw == null || !raw.trim()) {
    return "security-audit";
  }
  const n = raw.trim().toLowerCase();
  if (
    n === "consistency" ||
    n === "security-audit" ||
    n === "auth-readiness" ||
    n === "doctor" ||
    n === "rxfix" ||
    n === "variant-migration" ||
    n === "variantmigration" ||
    n === "server-console" ||
    n === "serverconsole"
  ) {
    if (n === "rxfix") {
      return "doctor";
    }
    if (n === "variantmigration") {
      return "variant-migration";
    }
    if (n === "serverconsole") {
      return "server-console";
    }
    return n as AdminToolId;

  }
  return "security-audit";
}

export interface ToolsSectionProps {
  /** Optional initial tool (e.g. deep-link query). Defaults to security audit. */
  initialTool?: AdminToolId | string;
}

export const ToolsSection: React.FC<ToolsSectionProps> = ({
  initialTool = "security-audit",
}) => {
  const [activeTool, setActiveTool] = useState<AdminToolId>(() =>
    normalizeAdminTool(initialTool),
  );

  const tabStyle = (id: AdminToolId): React.CSSProperties => ({
    padding: "8px 16px",
    background: "none",
    border: "none",
    borderBottom:
      activeTool === id ? "2px solid #0284c7" : "2px solid transparent",
    fontWeight: activeTool === id ? 600 : 400,
    color: activeTool === id ? "#0284c7" : "#64748b",
    cursor: "pointer",
  });

  return (
    <div style={{ padding: "16px" }} data-testid="perc-tools-section">
      <div
        role="tablist"
        aria-label={message(ADMIN_MSG.TAB_TOOLS)}
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "8px 16px",
          borderBottom: "1px solid #e2e8f0",
          marginBottom: "16px",
        }}
        data-testid="perc-tools-tablist"
      >
        {TOOLS.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`tab-${id}`}
            aria-controls={`panel-${id}`}
            aria-selected={activeTool === id}
            onClick={() => setActiveTool(id)}
            style={tabStyle(id)}
            data-testid={`tool-tab-${id}`}
          >
            {message(TOOL_LABELS[id])}
          </button>
        ))}
      </div>

      {activeTool === "security-audit" && (
        <div
          role="tabpanel"
          id="panel-security-audit"
          aria-labelledby="tab-security-audit"
          data-testid="panel-security-audit"
        >
          <AdminSectionErrorBoundary
            label={message(ADMIN_MSG.TOOL_SECURITY_AUDIT)}
          >
            <SecurityAuditLogViewer />
          </AdminSectionErrorBoundary>
        </div>
      )}
      {activeTool === "consistency" && (
        <div
          role="tabpanel"
          id="panel-consistency"
          aria-labelledby="tab-consistency"
          data-testid="panel-consistency"
        >
          <AdminSectionErrorBoundary
            label={message(ADMIN_MSG.TOOL_CONSISTENCY)}
          >
            <ConsistencyChecker />
          </AdminSectionErrorBoundary>
        </div>
      )}
      {activeTool === "auth-readiness" && (
        <div
          role="tabpanel"
          id="panel-auth-readiness"
          aria-labelledby="tab-auth-readiness"
          data-testid="panel-auth-readiness"
        >
          <AdminSectionErrorBoundary
            label={message(ADMIN_MSG.TOOL_AUTH_READINESS)}
          >
            <AuthReadinessPanel />
          </AdminSectionErrorBoundary>
        </div>
      )}
      {activeTool === "doctor" && (
        <div
          role="tabpanel"
          id="panel-doctor"
          aria-labelledby="tab-doctor"
          data-testid="panel-doctor"
        >
          <AdminSectionErrorBoundary label={message(ADMIN_MSG.TOOL_DOCTOR)}>
            <DoctorPanel />
          </AdminSectionErrorBoundary>
        </div>
      )}
      {activeTool === "variant-migration" && (
        <div
          role="tabpanel"
          id="panel-variant-migration"
          aria-labelledby="tab-variant-migration"
          data-testid="panel-variant-migration"
        >
          <AdminSectionErrorBoundary
            label={message(ADMIN_MSG.TOOL_VARIANT_MIGRATION)}
          >
            <VariantMigrationPanel />
          </AdminSectionErrorBoundary>
        </div>
      )}
      {activeTool === "server-console" && (
        <div
          role="tabpanel"
          id="panel-server-console"
          aria-labelledby="tab-server-console"
          data-testid="panel-server-console"
        >
          <AdminSectionErrorBoundary
            label={message(ADMIN_MSG.TOOL_SERVER_CONSOLE)}
          >
            <ServerConsolePanel />
          </AdminSectionErrorBoundary>
        </div>
      )}
    </div>
  );
};
