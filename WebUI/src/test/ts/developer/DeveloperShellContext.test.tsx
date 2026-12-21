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

import { act, render, screen } from "@testing-library/react";
import React from "react";
import { describe, expect, it } from "vitest";
import {
  DeveloperShellProvider,
  useDeveloperDetailActive,
  useDeveloperShellContext,
  type DeveloperShellContextValue,
} from "../../../main/ts/developer/DeveloperShellContext";

let latest: DeveloperShellContextValue | null = null;

function Probe(): React.ReactElement {
  const ctx = useDeveloperShellContext();
  latest = ctx;
  return (
    <div data-testid="probe">
      {ctx
        ? `${ctx.detailOpen ? "open" : "closed"}|${
            ctx.objectTarget
              ? `${ctx.objectTarget.section}:${ctx.objectTarget.objectId}:${ctx.objectTarget.nonce}`
              : "none"
          }`
        : "no-context"}
    </div>
  );
}

function DetailProbe({ active }: { active: boolean }): null {
  useDeveloperDetailActive(active);
  return null;
}

describe("DeveloperShellContext", () => {
  it("returns null outside a provider and renders safely", () => {
    latest = null;
    render(<Probe />);
    expect(screen.getByTestId("probe").textContent).toBe("no-context");
    expect(latest).toBeNull();
  });

  it("starts with catalog rail state and no pending object target", () => {
    latest = null;
    render(
      <DeveloperShellProvider>
        <Probe />
      </DeveloperShellProvider>,
    );
    expect(screen.getByTestId("probe").textContent).toBe("closed|none");
    expect(latest?.detailOpen).toBe(false);
    expect(latest?.objectTarget).toBeNull();
  });

  it("tracks detailOpen transitions through setDetailOpen", () => {
    render(
      <DeveloperShellProvider>
        <Probe />
      </DeveloperShellProvider>,
    );
    act(() => latest?.setDetailOpen(true));
    expect(screen.getByTestId("probe").textContent).toBe("open|none");
    act(() => latest?.setDetailOpen(false));
    expect(screen.getByTestId("probe").textContent).toBe("closed|none");
  });

  it("navigates with trimmed ids, increments nonces, and ignores blank ids", () => {
    render(
      <DeveloperShellProvider>
        <Probe />
      </DeveloperShellProvider>,
    );
    act(() => latest?.navigateToObject("workflows", "  Flow A  "));
    expect(screen.getByTestId("probe").textContent).toBe(
      "closed|workflows:Flow A:1",
    );

    act(() => latest?.navigateToObject("workflows", "   "));
    expect(screen.getByTestId("probe").textContent).toBe(
      "closed|workflows:Flow A:1",
    );

    act(() => latest?.navigateToObject("content-types", "Page"));
    expect(screen.getByTestId("probe").textContent).toBe(
      "closed|content-types:Page:2",
    );
  });

  it("consumes and clears pending object targets", () => {
    render(
      <DeveloperShellProvider>
        <Probe />
      </DeveloperShellProvider>,
    );
    act(() => latest?.navigateToObject("templates", "Base"));
    expect(screen.getByTestId("probe").textContent).toBe(
      "closed|templates:Base:1",
    );
    act(() => latest?.consumeObjectTarget());
    expect(screen.getByTestId("probe").textContent).toBe("closed|none");

    act(() => latest?.navigateToObject("slots", "Header"));
    expect(screen.getByTestId("probe").textContent).toBe("closed|slots:Header:2");
    act(() => latest?.clearObjectTarget());
    expect(screen.getByTestId("probe").textContent).toBe("closed|none");
  });

  it("seeds a trimmed initialObjectTarget at mount and ignores blank ones", () => {
    render(
      <DeveloperShellProvider
        initialObjectTarget={{ section: "content-types", objectId: "  Page  " }}
      >
        <Probe />
      </DeveloperShellProvider>,
    );
    expect(screen.getByTestId("probe").textContent).toBe(
      "closed|content-types:Page:0",
    );
    act(() => latest?.navigateToObject("content-types", "Article"));
    expect(screen.getByTestId("probe").textContent).toBe(
      "closed|content-types:Article:1",
    );
  });

  it("ignores a blank initialObjectTarget", () => {
    render(
      <DeveloperShellProvider
        initialObjectTarget={{ section: "workflows", objectId: "   " }}
      >
        <Probe />
      </DeveloperShellProvider>,
    );
    expect(screen.getByTestId("probe").textContent).toBe("closed|none");
  });

  it("signals the shell rail while a detail panel is active and resets on unmount", () => {
    const { rerender } = render(
      <DeveloperShellProvider>
        <Probe />
        <DetailProbe active={true} />
      </DeveloperShellProvider>,
    );
    expect(screen.getByTestId("probe").textContent).toBe("open|none");

    rerender(
      <DeveloperShellProvider>
        <Probe />
        <DetailProbe active={false} />
      </DeveloperShellProvider>,
    );
    expect(screen.getByTestId("probe").textContent).toBe("closed|none");

    rerender(
      <DeveloperShellProvider>
        <Probe />
        <DetailProbe active={true} />
      </DeveloperShellProvider>,
    );
    expect(screen.getByTestId("probe").textContent).toBe("open|none");

    rerender(
      <DeveloperShellProvider>
        <Probe />
      </DeveloperShellProvider>,
    );
    expect(screen.getByTestId("probe").textContent).toBe("closed|none");
  });

  it("treats useDeveloperDetailActive as a no-op outside a provider", () => {
    expect(() => render(<DetailProbe active={true} />)).not.toThrow();
  });
});
