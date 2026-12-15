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
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  normalizeAdminTool,
  ToolsSection,
} from "../../../main/ts/admin/tools/ToolsSection";

vi.mock("../../../main/ts/admin/tools/SecurityAuditLogViewer", () => ({
  SecurityAuditLogViewer: () => (
    <div data-testid="mock-security-audit">Security Audit</div>
  ),
}));

vi.mock("../../../main/ts/admin/tools/AuthReadinessPanel", () => ({
  AuthReadinessPanel: () => (
    <div data-testid="mock-auth-readiness">Auth Readiness</div>
  ),
}));

vi.mock("../../../main/ts/admin/tools/DoctorPanel", () => ({
  DoctorPanel: () => <div data-testid="mock-doctor">Doctor</div>,
}));

vi.mock("../../../main/ts/admin/tools/VariantMigrationPanel", () => ({
  VariantMigrationPanel: () => (
    <div data-testid="mock-variant-migration">Variant Migration</div>
  ),
}));

describe("ToolsSection", () => {
  it("normalizeAdminTool defaults to security-audit", () => {
    expect(normalizeAdminTool(undefined)).toBe("security-audit");
    expect(normalizeAdminTool("bogus")).toBe("security-audit");
    // Folded Consistency Checker deep link lands on the unified Doctor panel (#8207).
    expect(normalizeAdminTool("consistency")).toBe("doctor");
    expect(normalizeAdminTool("Consistency")).toBe("doctor");
    expect(normalizeAdminTool("auth-readiness")).toBe("auth-readiness");
    expect(normalizeAdminTool("doctor")).toBe("doctor");
    expect(normalizeAdminTool("rxfix")).toBe("doctor");
    expect(normalizeAdminTool("variant-migration")).toBe("variant-migration");
    expect(normalizeAdminTool("variantmigration")).toBe("variant-migration");
    // Residual nit (#8244): server-console aliases land on the Server Console panel.
    expect(normalizeAdminTool("server-console")).toBe("server-console");
    expect(normalizeAdminTool("serverconsole")).toBe("server-console");
    expect(normalizeAdminTool("ServerConsole")).toBe("server-console");
  });

  it("defaults to security audit tool", () => {
    render(<ToolsSection />);
    expect(screen.getByTestId("perc-tools-section")).toBeDefined();
    expect(screen.getByTestId("tool-tab-security-audit")).toBeDefined();
    expect(screen.getByTestId("mock-security-audit")).toBeDefined();
  });

  it("tabs expose aria-controls linked to tabpanel ids", () => {
    render(<ToolsSection />);
    const auditTab = screen.getByTestId("tool-tab-security-audit");
    expect(auditTab.getAttribute("aria-controls")).toBe("panel-security-audit");
    expect(auditTab.getAttribute("id")).toBe("tab-security-audit");
    expect(screen.getByTestId("panel-security-audit").getAttribute("role")).toBe(
      "tabpanel",
    );
    expect(
      screen.getByTestId("panel-security-audit").getAttribute("aria-labelledby"),
    ).toBe("tab-security-audit");

    fireEvent.click(screen.getByTestId("tool-tab-doctor"));
    const doctorTab = screen.getByTestId("tool-tab-doctor");
    expect(doctorTab.getAttribute("aria-controls")).toBe("panel-doctor");
    expect(screen.getByTestId("panel-doctor").getAttribute("role")).toBe(
      "tabpanel",
    );
  });

  it("consistency deep link renders the unified doctor panel (#8207)", () => {
    render(<ToolsSection initialTool="consistency" />);
    expect(screen.getByTestId("mock-doctor")).toBeDefined();
    expect(screen.queryByTestId("tool-tab-consistency")).toBeNull();
    expect(screen.queryByTestId("panel-consistency")).toBeNull();
  });

  it("switches to doctor panel", () => {
    render(<ToolsSection />);
    fireEvent.click(screen.getByTestId("tool-tab-doctor"));
    expect(screen.getByTestId("mock-doctor")).toBeDefined();
    expect(screen.queryByTestId("mock-security-audit")).toBeNull();
  });

  it("switches to auth readiness panel", () => {
    render(<ToolsSection />);
    fireEvent.click(screen.getByTestId("tool-tab-auth-readiness"));
    expect(screen.getByTestId("panel-auth-readiness").getAttribute("role")).toBe(
      "tabpanel",
    );
    expect(screen.getByTestId("mock-auth-readiness")).toBeDefined();
  });

  it("switches to the unified Doctor panel (#8197)", () => {
    render(<ToolsSection />);
    fireEvent.click(screen.getByTestId("tool-tab-doctor"));
    expect(screen.getByTestId("panel-doctor").getAttribute("role")).toBe(
      "tabpanel",
    );
    expect(screen.getByTestId("mock-doctor")).toBeDefined();
    expect(screen.queryByTestId("mock-security-audit")).toBeNull();
  });

  it("switches to the Variant Migration panel (#8176)", () => {
    render(<ToolsSection />);
    fireEvent.click(screen.getByTestId("tool-tab-variant-migration"));
    expect(
      screen.getByTestId("panel-variant-migration").getAttribute("role"),
    ).toBe("tabpanel");
    expect(screen.getByTestId("mock-variant-migration")).toBeDefined();
  });
});

