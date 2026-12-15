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

import React, { lazy } from "react";
import { useParams, useSearchParams } from "react-router";
import { loadComponent } from "../../registry";
import { LazyRouteFrame } from "./RouteErrorBoundary";
import { RequireRole } from "./RequireRole";
import { normalizeAdminTab, normalizeAdminToolParam } from "../deepLinks/allowlists";

const AdminShellLazy = lazy(() =>
  loadComponent("AdminShell").then((C) => ({ default: C })),
);

/**
 * SPA Admin route — Admin only.
 * Unified shell: tasks, logs, notifications, tools, workflow, roles, users,
 * categories (#3088). The tools tab accepts a validated ?tool= deep-link
 * (e.g. server-console, #8266); unknown values fall back to the default.
 */
export function AdminRoute(): React.ReactElement {
  const { tab } = useParams();
  const [searchParams] = useSearchParams();
  // Mirror parseEntryQuery.buildAdminEntry: ?tool= only applies on the
  // tools tab, so a direct /admin/tasks?tool= visit does not leak a
  // preselect into a later tab switch.
  const initialTool =
    normalizeAdminTab(tab) === "tools"
      ? normalizeAdminToolParam(searchParams.get("tool"))
      : undefined;

  return (
    <RequireRole gate="admin">
      <LazyRouteFrame
        label="Admin"
        fallback={
          <div data-testid="route-admin-loading" style={{ padding: "1.5rem" }}>
            Loading Admin…
          </div>
        }
      >
        <AdminShellLazy embedded initialTab={tab} initialTool={initialTool} />
      </LazyRouteFrame>
    </RequireRole>
  );
}
