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

import { afterEach, describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { WelcomeWidget } from "@/dashboard/WelcomeWidget";
import { message, MSG } from "@/i18n/message";

describe("WelcomeWidget", () => {
  afterEach(() => {
    delete (window as { I18N?: unknown }).I18N;
  });

  it("renders the default greeting heading when no title is set (issue #8020)", () => {
    render(<WelcomeWidget userName="Admin" />);
    expect(screen.getByText(message(MSG.GADGET_WELCOME))).toBeDefined();
    expect(screen.getByText("Admin")).toBeDefined();
  });

  it("renders a custom title from gadget settings instead of the default (issue #8020)", () => {
    render(<WelcomeWidget userName="Admin" title="My Start Page" />);
    expect(screen.getByText("My Start Page")).toBeDefined();
    expect(screen.queryByText(message(MSG.GADGET_WELCOME))).toBeNull();
    // Greeting body still renders alongside the custom heading.
    expect(screen.getByText("Admin")).toBeDefined();
  });

  it("localizes default title via I18N when key resolves", () => {
    (window as unknown as { I18N: { message: (k: string) => string } }).I18N = {
      message: (k: string) => (k === MSG.GADGET_WELCOME ? "स्वागत" : k),
    };
    render(<WelcomeWidget userName="Admin" />);
    expect(screen.getByText("स्वागत")).toBeDefined();
  });

  it("points quick links at live SPA routes, not retired hosts (issue #8174)", () => {
    const { container } = render(<WelcomeWidget userName="Admin" />);
    const hrefs = Array.from(container.querySelectorAll("a")).map((a) =>
      a.getAttribute("href"),
    );
    // Retired legacy hosts must not be linked.
    expect(hrefs).not.toContain("/cm/app/sitemanage");
    expect(hrefs).not.toContain("/cm/app/webmgt");
    // Site Management → modern Publishing entry; Web Management → Editor host (#8074).
    expect(hrefs).toContain("/cm/app/spa.jsp?entry=publish");
    expect(hrefs).toContain("/cm/app/spa.jsp?entry=editor");
  });

  it("prefixes SPA routes with the /Rhythmyx context when served under it", () => {
    window.history.pushState({}, "", "/Rhythmyx/cm/app/spa.jsp?entry=home");
    try {
      const { container } = render(<WelcomeWidget userName="Admin" />);
      const hrefs = Array.from(container.querySelectorAll("a")).map((a) =>
        a.getAttribute("href"),
      );
      expect(hrefs).toContain("/Rhythmyx/cm/app/spa.jsp?entry=publish");
      expect(hrefs).toContain("/Rhythmyx/cm/app/spa.jsp?entry=editor");
      expect(hrefs).toContain(
        "/Rhythmyx/cm/app/spa.jsp?entry=admin&tab=tools&tool=server-console",
      );
    } finally {
      window.history.pushState({}, "", "/");
    }
  });

  it("deep-links the admin console entry to the Server Console tool (#8266)", () => {
    const { container } = render(<WelcomeWidget userName="Admin" />);
    const hrefs = Array.from(container.querySelectorAll("a")).map((a) =>
      a.getAttribute("href"),
    );
    expect(hrefs).toContain(
      "/cm/app/spa.jsp?entry=admin&tab=tools&tool=server-console",
    );
  });
});
