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

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadSpaBootstrap } from "../../../../main/ts/app/bootstrap/loadBootstrap";
import { DEFAULT_SPA_BOOTSTRAP } from "../../../../main/ts/app/bootstrap/types";

function setBootstrapElement(text: string | null, id = "perc-bootstrap"): void {
  document.body.innerHTML = "";
  const el = document.createElement("script");
  el.id = id;
  // Non-JS script type (as in spa.jsp) so jsdom does not try to execute the JSON.
  el.type = "application/json";
  if (text != null) {
    el.textContent = text;
  }
  document.body.appendChild(el);
}

describe("loadSpaBootstrap (#9278)", () => {
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });

  it("returns defaults when the bootstrap element is missing, without logging", () => {
    document.body.innerHTML = "";
    expect(loadSpaBootstrap()).toEqual(DEFAULT_SPA_BOOTSTRAP);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("returns defaults when the element exists but has no text", () => {
    setBootstrapElement(null);
    expect(loadSpaBootstrap()).toEqual(DEFAULT_SPA_BOOTSTRAP);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("returns a copy so mutating the result cannot poison later loads", () => {
    const first = loadSpaBootstrap();
    first.userName = "Mutated";
    first.isAdmin = true;
    expect(loadSpaBootstrap().userName).toBe("");
    expect(loadSpaBootstrap().isAdmin).toBe(false);
    expect(DEFAULT_SPA_BOOTSTRAP.userName).toBe("");
  });

  it("parses a full bootstrap payload", () => {
    setBootstrapElement(
      JSON.stringify({
        userName: "Admin",
        locale: "fr-fr",
        entry: "explorer",
        isAdmin: true,
        isDesigner: true,
        isWidgetBuilderActive: true,
        allowExternalAvatarFetch: false,
      }),
    );
    expect(loadSpaBootstrap()).toEqual({
      userName: "Admin",
      locale: "fr-fr",
      entry: "explorer",
      isAdmin: true,
      isDesigner: true,
      isWidgetBuilderActive: true,
      allowExternalAvatarFetch: false,
    });
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("normalizes entry casing/whitespace and maps the legacy widgetbuilder alias", () => {
    setBootstrapElement(JSON.stringify({ entry: "  EXPLORER " }));
    expect(loadSpaBootstrap().entry).toBe("explorer");

    setBootstrapElement(JSON.stringify({ entry: "WidgetBuilder" }));
    expect(loadSpaBootstrap().entry).toBe("widget-builder");
  });

  it("falls back to home for unknown, missing, blank, or non-string entries", () => {
    for (const payload of [
      { entry: "no-such-entry" },
      { entry: "" },
      { entry: "   " },
      { entry: 42 },
      { entry: null },
      {},
    ]) {
      setBootstrapElement(JSON.stringify(payload));
      expect(loadSpaBootstrap().entry).toBe("home");
    }
  });

  it("coerces non-string userName/locale and non-strict-true flags to defaults", () => {
    setBootstrapElement(
      JSON.stringify({
        userName: 42,
        locale: null,
        isAdmin: "true",
        isDesigner: 1,
        isWidgetBuilderActive: "yes",
      }),
    );
    const loaded = loadSpaBootstrap();
    expect(loaded.userName).toBe("");
    expect(loaded.locale).toBe("en-us");
    expect(loaded.isAdmin).toBe(false);
    expect(loaded.isDesigner).toBe(false);
    expect(loaded.isWidgetBuilderActive).toBe(false);
  });

  it("defaults allowExternalAvatarFetch to true unless explicitly false", () => {
    setBootstrapElement(JSON.stringify({}));
    expect(loadSpaBootstrap().allowExternalAvatarFetch).toBe(true);

    setBootstrapElement(JSON.stringify({ allowExternalAvatarFetch: false }));
    expect(loadSpaBootstrap().allowExternalAvatarFetch).toBe(false);

    // Only the literal boolean false disables it (older spa.jsp omits the prop).
    setBootstrapElement(JSON.stringify({ allowExternalAvatarFetch: 0 }));
    expect(loadSpaBootstrap().allowExternalAvatarFetch).toBe(true);
  });

  it("honors a custom element id", () => {
    setBootstrapElement(JSON.stringify({ userName: "Custom" }), "my-bootstrap");
    expect(loadSpaBootstrap("my-bootstrap").userName).toBe("Custom");
    expect(loadSpaBootstrap().userName).toBe("");
  });

  it("returns defaults and logs once when the JSON is malformed", () => {
    setBootstrapElement("{not json");
    expect(loadSpaBootstrap()).toEqual(DEFAULT_SPA_BOOTSTRAP);
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(String(errorSpy.mock.calls[0][0])).toContain("#perc-bootstrap");
  });

  it("names the failing element id in the parse-error log", () => {
    setBootstrapElement("[broken", "other-id");
    loadSpaBootstrap("other-id");
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(String(errorSpy.mock.calls[0][0])).toContain("#other-id");
  });
});
