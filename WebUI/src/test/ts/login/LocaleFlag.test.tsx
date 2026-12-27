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

import { cleanup, render, screen } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { LocaleFlag } from "../../../main/ts/login/LocaleFlag";
import { localeFlagEmoji } from "../../../main/ts/login/localeLabels";

describe("LocaleFlag (#9278)", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders an SVG flag (no emoji fallback) for a full locale tag", () => {
    const { container } = render(<LocaleFlag locale="fr-fr" />);
    expect(container.querySelector("svg")).not.toBeNull();
    expect(screen.queryByTestId("perc-locale-flag-fallback")).toBeNull();
    // Default accessible title is the resolved region code.
    expect(container.querySelector("svg title")?.textContent).toBe("FR");
  });

  it("resolves language-only tags to their default-region flag", () => {
    const { container } = render(<LocaleFlag locale="es" />);
    expect(container.querySelector("svg title")?.textContent).toBe("ES");
  });

  it("applies explicit title and className to the SVG flag", () => {
    const { container } = render(
      <LocaleFlag locale="en-us" title="United States" className="extra-flag" />,
    );
    const svg = container.querySelector("svg");
    expect(svg?.querySelector("title")?.textContent).toBe("United States");
    expect(svg?.getAttribute("class") ?? "").toContain("extra-flag");
    expect(svg?.getAttribute("aria-hidden")).toBe("true");
  });

  it("falls back to the regional-indicator emoji for a known region without an SVG", () => {
    render(<LocaleFlag locale="zz-zz" />);
    const fallback = screen.getByTestId("perc-locale-flag-fallback");
    expect(fallback.textContent).toBe(localeFlagEmoji("zz-zz"));
    expect(fallback.getAttribute("aria-hidden")).toBe("true");
  });

  it("falls back to the globe glyph when no region can be resolved", () => {
    render(<LocaleFlag locale="xx" />);
    expect(screen.getByTestId("perc-locale-flag-fallback").textContent).toBe("🌐");
  });

  it("falls back to the globe glyph for an empty locale, keeping custom classes", () => {
    render(<LocaleFlag locale="" className="plain" />);
    const fallback = screen.getByTestId("perc-locale-flag-fallback");
    expect(fallback.textContent).toBe("🌐");
    expect(fallback.getAttribute("class") ?? "").toContain("plain");
  });
});
