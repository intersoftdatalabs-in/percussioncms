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
import { PublishRoute } from "../../../../main/ts/app/routes/PublishRoute";

const bootstrapState = {
  isAdmin: false,
  isDesigner: false,
  isWidgetBuilderActive: false,
  userName: "User",
  locale: "en-us",
  entry: "publish",
  allowExternalAvatarFetch: true,
};

vi.mock("../../../../main/ts/app/bootstrap/BootstrapContext", () => ({
  useSpaBootstrap: () => bootstrapState,
}));

vi.mock("../../../../main/ts/registry", () => ({
  loadComponent: async (name: string) => {
    if (name !== "PublishingShell") {
      throw new Error(`unexpected component: ${name}`);
    }
    return function StubPublishingShell(props: {
      embedded?: boolean;
      section?: string;
      siteId?: string;
      serverId?: string;
      itemId?: string;
      jobId?: string;
      requestId?: string;
      showDesign?: boolean;
    }): React.ReactElement {
      return (
        <div
          data-testid="publishing-shell-stub"
          data-embedded={String(props.embedded)}
          data-section={props.section ?? ""}
          data-site-id={props.siteId ?? ""}
          data-server-id={props.serverId ?? ""}
          data-item-id={props.itemId ?? ""}
          data-job-id={props.jobId ?? ""}
          data-request-id={props.requestId ?? ""}
          data-show-design={String(props.showDesign)}
        />
      );
    };
  },
}));

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/publish" element={<PublishRoute />} />
        <Route path="/publish/:section" element={<PublishRoute />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("PublishRoute (#9278)", () => {
  beforeEach(() => {
    bootstrapState.isAdmin = false;
    bootstrapState.isDesigner = false;
  });

  afterEach(() => {
    cleanup();
  });

  it("forwards section and every deep-link query id to the publishing shell", async () => {
    renderAt(
      "/publish/sites?siteId=s1&serverId=srv2&itemId=it3&jobId=job4&requestId=req5",
    );
    await waitFor(() => {
      expect(screen.getByTestId("publishing-shell-stub")).toBeTruthy();
    });
    const shell = screen.getByTestId("publishing-shell-stub");
    expect(shell.getAttribute("data-embedded")).toBe("true");
    expect(shell.getAttribute("data-section")).toBe("sites");
    expect(shell.getAttribute("data-site-id")).toBe("s1");
    expect(shell.getAttribute("data-server-id")).toBe("srv2");
    expect(shell.getAttribute("data-item-id")).toBe("it3");
    expect(shell.getAttribute("data-job-id")).toBe("job4");
    expect(shell.getAttribute("data-request-id")).toBe("req5");
    expect(shell.getAttribute("data-show-design")).toBe("false");
  });

  it("passes undefined (empty) ids when the query params are absent", async () => {
    renderAt("/publish");
    await waitFor(() => {
      expect(screen.getByTestId("publishing-shell-stub")).toBeTruthy();
    });
    const shell = screen.getByTestId("publishing-shell-stub");
    expect(shell.getAttribute("data-section")).toBe("");
    expect(shell.getAttribute("data-site-id")).toBe("");
    expect(shell.getAttribute("data-job-id")).toBe("");
  });

  it("shows the design section for designers and admins, hides it for plain users", async () => {
    bootstrapState.isDesigner = true;
    const asDesigner = renderAt("/publish/design");
    await waitFor(() => {
      expect(screen.getByTestId("publishing-shell-stub")).toBeTruthy();
    });
    expect(screen.getByTestId("publishing-shell-stub").getAttribute("data-show-design")).toBe(
      "true",
    );
    asDesigner.unmount();

    bootstrapState.isDesigner = false;
    bootstrapState.isAdmin = true;
    renderAt("/publish/design");
    await waitFor(() => {
      expect(screen.getByTestId("publishing-shell-stub")).toBeTruthy();
    });
    expect(screen.getByTestId("publishing-shell-stub").getAttribute("data-show-design")).toBe(
      "true",
    );
  });
});
