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

import { describe, expect, it } from "vitest";
import {
  choiceCatalogText,
  choiceContainsNul,
  choiceOptionsForCatalog,
  choiceOutsideCatalogMessage,
  choiceValueOutsideCatalog,
  choiceValuesOutsideCatalog,
  collectChoiceNulFieldErrors,
  collectChoiceOutsideCatalogErrors,
  joinChoiceValues,
  MULTI_VALUE_SEPARATOR,
  splitChoiceValue,
} from "../../../main/ts/editor/choiceField";

describe("choiceField (#8170)", () => {
  it("splits and joins the newline wire format", () => {
    expect(MULTI_VALUE_SEPARATOR).toBe("\n");
    expect(splitChoiceValue(null)).toEqual([]);
    expect(splitChoiceValue("")).toEqual([]);
    expect(splitChoiceValue("red")).toEqual(["red"]);
    expect(splitChoiceValue("news\nevents")).toEqual(["news", "events"]);
    expect(joinChoiceValues([])).toBe("");
    expect(joinChoiceValues(["red"])).toBe("red");
    expect(joinChoiceValues(["news", "events"])).toBe("news\nevents");
  });

  it("flattens catalog entries to options", () => {
    expect(choiceOptionsForCatalog(null)).toEqual([]);
    expect(choiceOptionsForCatalog(undefined)).toEqual([]);
    const options = choiceOptionsForCatalog({
      type: "local",
      entries: [
        { value: "news", label: "News" },
        { value: "events", label: "" },
        { value: "", label: "Blank" },
        { value: "news", label: "Duplicate" },
      ],
    });
    expect(options).toEqual([
      { value: "news", label: "News" },
      { value: "events", label: "events" },
    ]);
  });

  it("leaves null-entry labels out of the selectable options", () => {
    // The widgets render their own empty choice; injecting { value: "" }
    // would duplicate the empty select option and create a self-clearing
    // multi checkbox.
    expect(
      choiceOptionsForCatalog({
        type: "local",
        nullEntry: { value: "", label: "-- none --" },
        entries: [{ value: "news", label: "News" }],
      }),
    ).toEqual([{ value: "news", label: "News" }]);
  });

  it("detects values outside the loaded catalog", () => {
    const choices = [
      { value: "news", label: "News" },
      { value: "events", label: "Events" },
    ];
    expect(choiceValueOutsideCatalog("", choices)).toBe(false);
    expect(choiceValueOutsideCatalog("news", choices)).toBe(false);
    expect(choiceValueOutsideCatalog("sports", choices)).toBe(true);
    // No loaded catalog is not an error: the field falls back to free text.
    expect(choiceValueOutsideCatalog("sports", undefined)).toBe(false);
    expect(choiceValuesOutsideCatalog("news\nevents", choices)).toBe(false);
    expect(choiceValuesOutsideCatalog("news\nsports", choices)).toBe(true);
    expect(choiceValuesOutsideCatalog("", choices)).toBe(false);
  });

  it("collects NUL errors for choice kinds only", () => {
    const rows = [
      { name: "color", kind: "singlechoice", value: "a\u0000b" },
      { name: "tags", kind: "multichoice", value: "ok" },
      { name: "title", kind: "text", value: "a\u0000b" },
    ];
    expect(collectChoiceNulFieldErrors(rows, "bad")).toEqual({ color: "bad" });
    expect(choiceContainsNul("a\u0000b")).toBe(true);
    expect(choiceContainsNul("fine")).toBe(false);
  });

  it("collects outside-catalog errors naming the field label", () => {
    const messageFor = (label: string) => `picked ${label} wrong`;
    const rows = [
      { name: "color", kind: "singlechoice", label: "Color", value: "sports" },
      { name: "tags", kind: "multichoice", label: "Tags", value: "news\nsports" },
      { name: "title", kind: "text", label: "Title", value: "sports" },
      { name: "size", kind: "singlechoice", label: "Size", value: "" },
    ];
    expect(
      collectChoiceOutsideCatalogErrors(
        rows,
        {
          color: [{ value: "red", label: "Red" }],
          tags: [{ value: "news", label: "News" }],
        },
        messageFor,
      ),
    ).toEqual({ color: "picked Color wrong", tags: "picked Tags wrong" });
  });

  it("keeps the {0} substitution fallback for unformatted messages", () => {
    expect(choiceOutsideCatalogMessage((text) => `bad ${text}`, "Color")).toBe(
      "bad Color",
    );
    expect(choiceOutsideCatalogMessage(() => "{0} stays", "Color")).toBe(
      "Color stays",
    );
    expect(choiceCatalogText(7)).toBe("7");
  });
});
