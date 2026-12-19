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

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  copyTemplate,
  TEMPLATE_COPY_ROOT,
  wrapTemplateCopyForWire,
} from "../../../../main/ts/api/developer/assemblyApi";
import { PATHS } from "../../../../main/ts/api/paths";

describe("copyTemplate (#8547)", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function jsonResponse(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), {
      status,
      statusText: status === 200 ? "OK" : "Error",
      headers: { "Content-Type": "application/json" },
    });
  }

  it("wraps the body under TemplateCopy and unwraps the copied detail", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        TemplateDetail: {
          name: "perc.page.copy",
          label: "Page copy",
          variant: true,
          assemblyUrl: "../assembler/render",
          styleSheet: "page.xsl",
        },
      }),
    );
    const copied = await copyTemplate("perc.page", "  perc.page.copy  ");
    expect(copied.name).toBe("perc.page.copy");
    expect(copied.variant).toBe(true);
    expect(copied.assemblyUrl).toBe("../assembler/render");
    expect(copied.styleSheet).toBe("page.xsl");
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(init.method).toBe("POST");
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain(
      `${PATHS.TEMPLATES}/perc.page/copy`,
    );
    expect(JSON.parse(String(init.body))).toEqual({
      [TEMPLATE_COPY_ROOT]: { name: "perc.page.copy" },
    });
  });

  it("wrapTemplateCopyForWire trims the name", () => {
    expect(wrapTemplateCopyForWire({ name: " a " })).toEqual({
      TemplateCopy: { name: "a" },
    });
  });

  it("surfaces duplicate 409", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ message: "Template already exists: perc.page.copy" }, 409),
    );
    await expect(copyTemplate("perc.page", "perc.page.copy")).rejects.toMatchObject({
      status: 409,
    });
  });
});
