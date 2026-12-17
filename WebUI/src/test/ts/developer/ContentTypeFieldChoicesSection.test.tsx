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
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ContentTypeFieldChoicesSection } from "../../../main/ts/developer/ContentTypeFieldChoicesSection";

describe("ContentTypeFieldChoicesSection lookup params (#8348)", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
  });

  it("adds and removes lookup URL parameters on an internalLookup catalog", () => {
    const onChange = vi.fn();
    render(
      <ContentTypeFieldChoicesSection
        catalog={{
          type: "internalLookup",
          lookupHref: "../sys_lookup/foo.xml",
          lookupParams: [{ name: "q", value: "abc" }],
        }}
        canEdit={true}
        onChange={onChange}
      />,
    );
    expect(screen.getByTestId("developer-ct-ch-lookup-param-0")).toBeTruthy();
    expect(
      (screen.getByTestId("developer-ct-ch-lookup-param-name-0") as HTMLInputElement).value,
    ).toBe("q");

    fireEvent.change(screen.getByTestId("developer-ct-ch-lookup-param-add-name"), {
      target: { value: "site" },
    });
    fireEvent.change(screen.getByTestId("developer-ct-ch-lookup-param-add-value"), {
      target: { value: "main" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-ch-lookup-param-add"));
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        lookupParams: [
          { name: "q", value: "abc" },
          { name: "site", value: "main" },
        ],
      }),
    );

    onChange.mockClear();
    fireEvent.click(screen.getByTestId("developer-ct-ch-lookup-param-remove-0"));
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ lookupParams: [] }),
    );
  });

  it("adds filter lookup URL parameters", () => {
    const onChange = vi.fn();
    render(
      <ContentTypeFieldChoicesSection
        catalog={{
          type: "lookup",
          lookupHref: "../sys_lookup/foo.xml",
          filter: {
            dependentFields: [{ fieldRef: "category", dependencyType: "optional" }],
            lookupHref: "../sys_lookup/filter.xml",
          },
        }}
        canEdit={true}
        onChange={onChange}
      />,
    );
    fireEvent.change(screen.getByTestId("developer-ct-ch-filter-param-add-name"), {
      target: { value: "lang" },
    });
    fireEvent.change(screen.getByTestId("developer-ct-ch-filter-param-add-value"), {
      target: { value: "en" },
    });
    fireEvent.click(screen.getByTestId("developer-ct-ch-filter-param-add"));
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        filter: expect.objectContaining({
          lookupParams: [{ name: "lang", value: "en" }],
        }),
      }),
    );
  });

  it("stays read-only when canEdit is false", () => {
    const onChange = vi.fn();
    render(
      <ContentTypeFieldChoicesSection
        catalog={{ type: "internalLookup", lookupHref: "../sys_lookup/foo.xml" }}
        canEdit={false}
        onChange={onChange}
      />,
    );
    expect(
      (screen.getByTestId("developer-ct-ch-lookup-param-add") as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
  });
});
