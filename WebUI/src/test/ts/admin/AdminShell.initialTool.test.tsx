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

import React from "react";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { AdminShell } from "../../../main/ts/admin/AdminShell";
import { BootstrapProvider } from "../../../main/ts/app/bootstrap/BootstrapContext";

const ADMIN_BOOTSTRAP = {
  userName: "Admin",
  locale: "en-us",
  entry: "admin",
  isAdmin: true,
  isDesigner: false,
  isWidgetBuilderActive: false,
  allowExternalAvatarFetch: true,
};

// Mock child components; ToolsSection captures the forwarded initialTool.
vi.mock("../../../main/ts/admin/TasksSection", () => ({
  TasksSection: () => <div data-testid="mock-tasks-section">Tasks Content</div>,
}));

vi.mock("../../../main/ts/admin/TaskLogsSection", () => ({
  TaskLogsSection: () => <div data-testid="mock-logs-section">Logs Content</div>,
}));

vi.mock("../../../main/ts/admin/TaskNotifications", () => ({
  TaskNotifications: () => (
    <div data-testid="mock-notifications-section">Notifications Content</div>
  ),
}));

vi.mock("../../../main/ts/admin/tools/ToolsSection", () => ({
  ToolsSection: ({ initialTool }: { initialTool?: string }) => (
    <div data-testid="mock-tools-section" data-initial-tool={initialTool}>
      Tools Content
    </div>
  ),
}));

vi.mock("../../../main/ts/admin/packages/PackagesSection", () => ({
  PackagesSection: () => (
    <div data-testid="mock-packages-section">Packages Content</div>
  ),
}));

vi.mock("../../../main/ts/workflowAdmin/workflow/WorkflowSection", () => ({
  WorkflowSection: () => (
    <div data-testid="mock-workflow-section">Workflow Content</div>
  ),
}));

vi.mock("../../../main/ts/workflowAdmin/role/RolesSection", () => ({
  RolesSection: () => <div data-testid="perc-roles-section">Roles Content</div>,
}));

vi.mock("../../../main/ts/workflowAdmin/user/UsersSection", () => ({
  UsersSection: () => <div data-testid="perc-users-section">Users Content</div>,
}));

vi.mock("../../../main/ts/workflowAdmin/category/CategoriesSection", () => ({
  CategoriesSection: () => (
    <div data-testid="perc-categories-section">Categories Content</div>
  ),
}));

describe("AdminShell initialTool (?tool= deep-link, #8266)", () => {
  it("forwards initialTool to ToolsSection on the tools tab", () => {
    render(
      <MemoryRouter basename="/cm/app" initialEntries={["/cm/app/admin/tools"]}>
        <BootstrapProvider value={ADMIN_BOOTSTRAP}>
          <AdminShell initialTab="tools" initialTool="server-console" />
        </BootstrapProvider>
      </MemoryRouter>,
    );
    const tools = screen.getByTestId("mock-tools-section");
    expect(tools.getAttribute("data-initial-tool")).toBe("server-console");
  });

  it("defaults initialTool to security-audit when absent", () => {
    render(
      <MemoryRouter basename="/cm/app" initialEntries={["/cm/app/admin/tools"]}>
        <BootstrapProvider value={ADMIN_BOOTSTRAP}>
          <AdminShell initialTab="tools" />
        </BootstrapProvider>
      </MemoryRouter>,
    );
    const tools = screen.getByTestId("mock-tools-section");
    expect(tools.getAttribute("data-initial-tool")).toBe("security-audit");
  });
});
