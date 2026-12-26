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

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DatabaseDriverFields } from "@/publishing/components/drivers/DatabaseDriverFields";

/**
 * Direct branch coverage for DatabaseDriverFields (#9199): driver casing,
 * unknown drivers, secret masking, required markers, and stored values.
 * Canonical-key coverage lives in databaseDriverFields.test.tsx.
 */
describe("DatabaseDriverFields driver switching (#9199)", () => {
  it("matches the driver case-insensitively (lowercase mssql keeps owner)", () => {
    render(
      <DatabaseDriverFields driver="mssql" properties={{}} onChange={vi.fn()} />,
    );
    expect(screen.getByTestId("driver-db-mssql")).toBeTruthy();
    expect(document.getElementById("db-owner")).not.toBeNull();
    expect(document.getElementById("db-database")).not.toBeNull();
  });

  it("matches the mixed-case 'Oracle' catalog value", () => {
    render(
      <DatabaseDriverFields driver="Oracle" properties={{}} onChange={vi.fn()} />,
    );
    expect(screen.getByTestId("driver-db-oracle")).toBeTruthy();
    expect(document.getElementById("db-sid")).not.toBeNull();
    expect(document.getElementById("db-schema")).not.toBeNull();
    expect(document.getElementById("db-database")).toBeNull();
    expect(document.getElementById("db-owner")).toBeNull();
  });

  it("renders only the common fields for an unknown database driver", () => {
    const onChange = vi.fn();
    render(
      <DatabaseDriverFields driver="POSTGRES" properties={{}} onChange={onChange} />,
    );
    expect(screen.getByTestId("driver-db-postgres")).toBeTruthy();
    for (const id of ["db-server", "db-port", "db-userid", "db-password"]) {
      expect(document.getElementById(id)).not.toBeNull();
    }
    for (const id of ["db-database", "db-sid", "db-owner", "db-schema"]) {
      expect(document.getElementById(id)).toBeNull();
    }
  });

  it("masks the password input and marks common fields required", () => {
    render(
      <DatabaseDriverFields driver="MYSQL" properties={{}} onChange={vi.fn()} />,
    );
    const password = document.getElementById("db-password") as HTMLInputElement;
    expect(password.type).toBe("password");
    const server = document.getElementById("db-server") as HTMLInputElement;
    expect(server.getAttribute("aria-required")).toBe("true");
    expect(server.closest("div")?.textContent).toContain("*");
  });

  it("shows stored property values and writes edits under the same keys", () => {
    const onChange = vi.fn();
    render(
      <DatabaseDriverFields
        driver="MYSQL"
        properties={{ server: "db.local", port: "3306", database: "appdb" }}
        onChange={onChange}
      />,
    );
    expect(
      (document.getElementById("db-server") as HTMLInputElement).value,
    ).toBe("db.local");
    expect(
      (document.getElementById("db-database") as HTMLInputElement).value,
    ).toBe("appdb");
    fireEvent.change(document.getElementById("db-port") as HTMLInputElement, {
      target: { value: "3307" },
    });
    expect(onChange).toHaveBeenCalledWith("port", "3307");
  });
});
