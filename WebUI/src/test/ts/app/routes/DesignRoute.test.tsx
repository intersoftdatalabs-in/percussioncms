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

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DesignRoute } from "../../../../main/ts/app/routes/DesignRoute";

const bootstrapState = {
  isAdmin: false,
  isDesigner: true,
  isWidgetBuilderActive: false,
  userName: "Designer",
  locale: "en-us",
  entry: "design",
  allowExternalAvatarFetch: true,
};

vi.mock("../../../../main/ts/app/bootstrap/BootstrapContext", () => ({
  useSpaBootstrap: () => bootstrapState,
}));

vi.mock("../../../../main/ts/registry", () => ({
  loadComponent: async (name: string) => {
    if (name !== "DesignShell") {
      throw new Error(`unexpected component: ${name}`);
    }
    return function StubDesignShell(props: {
      embedded?: boolean;
      initialSection?: string;
      initialTemplateId?: string | null;
      initialPageTemplateName?: string | null;
      initialPageTemplateId?: string | null;
      initialBlogBaseOpen?: boolean;
    }): React.ReactElement {
      return (
        <div
          data-testid="design-shell-stub"
          data-embedded={String(props.embedded)}
          data-initial-section={props.initialSection ?? ""}
          data-initial-template-id={props.initialTemplateId ?? ""}
          data-initial-page-template-name={props.initialPageTemplateName ?? ""}
          data-initial-page-template-id={props.initialPageTemplateId ?? ""}
          data-blog-base={String(props.initialBlogBaseOpen)}
        />
      );
    };
  },
}));

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/design" element={<DesignRoute />} />
        <Route path="/design/:section" element={<DesignRoute />} />
        <Route path="/home" element={<div data-testid="home-redirect" />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("DesignRoute (#9278)", () => {
  beforeEach(() => {
    bootstrapState.isAdmin = false;
    bootstrapState.isDesigner = true;
  });

  afterEach(() => {
    cleanup();
  });

  it("mounts the design shell embedded for designers with section and template preselect", async () => {
    renderAt("/design/templates?templateId=tmpl-42&blogBase=1");
    await waitFor(() => {
      expect(screen.getByTestId("design-shell-stub")).toBeTruthy();
    });
    const shell = screen.getByTestId("design-shell-stub");
    expect(shell.getAttribute("data-embedded")).toBe("true");
    expect(shell.getAttribute("data-initial-section")).toBe("templates");
    expect(shell.getAttribute("data-initial-template-id")).toBe("tmpl-42");
    expect(shell.getAttribute("data-blog-base")).toBe("true");
  });

  it("forwards templateId as the page-template identity focus only on the page-templates section (#9802)", async () => {
    renderAt("/design/page-templates?templateName=FromPageTpl&templateId=tpl-99");
    await waitFor(() => {
      expect(screen.getByTestId("design-shell-stub")).toBeTruthy();
    });
    const shell = screen.getByTestId("design-shell-stub");
    expect(shell.getAttribute("data-initial-section")).toBe("page-templates");
    expect(shell.getAttribute("data-initial-page-template-name")).toBe(
      "FromPageTpl",
    );
    expect(shell.getAttribute("data-initial-page-template-id")).toBe("tpl-99");
  });

  it("does not forward an assembler templateId as a page-template focus (#9802)", async () => {
    renderAt("/design/templates?templateId=tmpl-42");
    await waitFor(() => {
      expect(screen.getByTestId("design-shell-stub")).toBeTruthy();
    });
    const shell = screen.getByTestId("design-shell-stub");
    expect(shell.getAttribute("data-initial-template-id")).toBe("tmpl-42");
    expect(shell.getAttribute("data-initial-page-template-id")).toBe("");
  });

  it("drops unsafe templateId values and treats blogBase values other than 1 as closed", async () => {
    renderAt("/design?templateId=bad%2Fid&blogBase=yes");
    await waitFor(() => {
      expect(screen.getByTestId("design-shell-stub")).toBeTruthy();
    });
    const shell = screen.getByTestId("design-shell-stub");
    expect(shell.getAttribute("data-initial-template-id")).toBe("");
    expect(shell.getAttribute("data-blog-base")).toBe("false");
  });

  it("redirects plain users home (admin-or-designer gate)", async () => {
    bootstrapState.isDesigner = false;
    renderAt("/design");
    await waitFor(() => {
      expect(screen.getByTestId("home-redirect")).toBeTruthy();
    });
    expect(screen.queryByTestId("design-shell-stub")).toBeNull();
  });
});
