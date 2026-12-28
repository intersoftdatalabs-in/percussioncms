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
  VIEW_PARENT_CATEGORY_DEFAULT,
  VIEW_TYPE_CUSTOM,
  VIEW_TYPE_STANDARD,
} from "../../../main/ts/api/developer/viewsApi";
import type { FtsOptionValues } from "../../../main/ts/developer/ftsOptions";
import {
  buildViewWriteBody,
  type ViewWriteBodyInput,
} from "../../../main/ts/developer/viewWriteBody";

const emptyFts = (overrides: Partial<FtsOptionValues> = {}): FtsOptionValues => ({
  searchEngineType: "",
  searchMode: "",
  fullTextQuery: "",
  queryType: "",
  expansionLevel: "",
  bodyFilter: "",
  folderPath: "",
  includeSubFolders: null,
  ...overrides,
});

const baseInput = (overrides: Partial<ViewWriteBodyInput> = {}): ViewWriteBodyInput => ({
  isNew: true,
  name: "My View",
  label: "My Label",
  description: "My description",
  type: VIEW_TYPE_STANDARD,
  parentCategory: VIEW_PARENT_CATEGORY_DEFAULT,
  displayFormatId: "",
  maxResultsText: "",
  maxResultsDirty: false,
  caseSensitive: false,
  loadedCaseSensitive: false,
  userCustomizable: false,
  loadedUserCustomizable: false,
  useExternalSearch: false,
  loadedUseExternalSearch: false,
  customUrl: false,
  optionsDirty: false,
  ftsOptions: emptyFts(),
  url: "",
  hideFieldEditor: false,
  fieldsDirty: false,
  draftFields: [],
  ...overrides,
});

describe("buildViewWriteBody", () => {
  it("builds create identity fields and trims the display format", () => {
    const body = buildViewWriteBody(
      baseInput({
        isNew: true,
        name: "  My View  ",
        label: " Label ",
        description: "Desc",
        type: "standard",
        parentCategory: 2,
        displayFormatId: "  DF-1  ",
      }),
    );
    expect(body).toEqual({
      name: "My View",
      label: " Label ",
      description: "Desc",
      type: VIEW_TYPE_STANDARD,
      parentCategory: 2,
      displayFormatId: "DF-1",
      caseSensitive: false,
      userCustomizable: false,
      useExternalSearch: false,
    });
  });

  it("defaults null label/description to empty strings and omits a blank display format", () => {
    const body = buildViewWriteBody(
      baseInput({
        label: null,
        description: null,
        displayFormatId: "   ",
      }),
    );
    expect(body.label).toBe("");
    expect(body.description).toBe("");
    expect(body.displayFormatId).toBeUndefined();
  });

  it("uses the stored detail name on update and falls back to the normalized name", () => {
    const stored = buildViewWriteBody(
      baseInput({ isNew: false, name: "  New Name ", detailName: "Stored Name" }),
    );
    expect(stored.name).toBe("Stored Name");

    const fallback = buildViewWriteBody(
      baseInput({ isNew: false, name: "  New Name ", detailName: "" }),
    );
    expect(fallback.name).toBe("New Name");
  });

  it("sends the maximum result size on create or when edited, otherwise omits it", () => {
    const created = buildViewWriteBody(baseInput({ maxResultsText: "42" }));
    expect(created.maximumResultSize).toBe(42);

    const createdUnlimited = buildViewWriteBody(baseInput({ maxResultsText: "-1" }));
    expect(createdUnlimited.maximumResultSize).toBe(-1);

    const unchangedUpdate = buildViewWriteBody(
      baseInput({ isNew: false, maxResultsText: "42", maxResultsDirty: false }),
    );
    expect(unchangedUpdate.maximumResultSize).toBeUndefined();

    const dirtyUpdate = buildViewWriteBody(
      baseInput({ isNew: false, maxResultsText: "42", maxResultsDirty: true }),
    );
    expect(dirtyUpdate.maximumResultSize).toBe(42);

    const blankUpdate = buildViewWriteBody(
      baseInput({ isNew: false, maxResultsText: "", maxResultsDirty: true }),
    );
    expect(blankUpdate.maximumResultSize).toBeUndefined();
  });

  it("sends boolean settings on create and only changed values on update", () => {
    const created = buildViewWriteBody(
      baseInput({
        isNew: true,
        caseSensitive: true,
        userCustomizable: true,
        useExternalSearch: true,
      }),
    );
    expect(created.caseSensitive).toBe(true);
    expect(created.userCustomizable).toBe(true);
    expect(created.useExternalSearch).toBe(true);

    const update = buildViewWriteBody(
      baseInput({
        isNew: false,
        caseSensitive: false,
        loadedCaseSensitive: true,
        userCustomizable: false,
        loadedUserCustomizable: false,
        useExternalSearch: true,
        loadedUseExternalSearch: false,
      }),
    );
    expect(update.caseSensitive).toBe(false);
    expect(update.userCustomizable).toBeUndefined();
    expect(update.useExternalSearch).toBe(true);
  });

  it("omits useExternalSearch for custom URL views", () => {
    const created = buildViewWriteBody(
      baseInput({
        isNew: true,
        customUrl: true,
        useExternalSearch: true,
      }),
    );
    expect(created.useExternalSearch).toBeUndefined();

    const updated = buildViewWriteBody(
      baseInput({
        isNew: false,
        customUrl: true,
        useExternalSearch: true,
        loadedUseExternalSearch: false,
      }),
    );
    expect(updated.useExternalSearch).toBeUndefined();
  });

  it("writes every non-null FTS option when dirty and only non-empty values otherwise", () => {
    const dirtyOptions = emptyFts({
      searchEngineType: "internal",
      fullTextQuery: "",
      includeSubFolders: null,
    });
    const dirty = buildViewWriteBody(
      baseInput({ optionsDirty: true, ftsOptions: dirtyOptions }),
    );
    expect(dirty.searchEngineType).toBe("internal");
    expect(dirty.fullTextQuery).toBe("");
    expect(dirty.folderPath).toBe("");
    expect(dirty.includeSubFolders).toBeUndefined();

    const cleanOptions = emptyFts({
      searchEngineType: "external",
      fullTextQuery: "",
      folderPath: "301",
      includeSubFolders: false,
    });
    const clean = buildViewWriteBody(
      baseInput({ optionsDirty: false, ftsOptions: cleanOptions }),
    );
    expect(clean.searchEngineType).toBe("external");
    expect(clean.fullTextQuery).toBeUndefined();
    expect(clean.folderPath).toBe("301");
    expect(clean.includeSubFolders).toBe(false);
  });

  it("writes the trimmed URL for custom view types and never writes fields", () => {
    const body = buildViewWriteBody(
      baseInput({
        isNew: false,
        type: "custom",
        url: "  ../custom/page.html  ",
        fieldsDirty: true,
        draftFields: [{ fieldName: "sys_title", operator: "=", fieldValue: "a" }],
      }),
    );
    expect(body.type).toBe(VIEW_TYPE_CUSTOM);
    expect(body.customView).toBe(true);
    expect(body.url).toBe("../custom/page.html");
    expect(body.fields).toBeUndefined();
  });

  it("writes draft fields on standard view updates only when edited and the editor is visible", () => {
    const fields = [{ fieldName: "sys_title", operator: "=", fieldValue: "a" }];
    const edited = buildViewWriteBody(
      baseInput({
        isNew: false,
        fieldsDirty: true,
        draftFields: fields,
      }),
    );
    expect(edited.fields).toEqual(fields);

    const hidden = buildViewWriteBody(
      baseInput({
        isNew: false,
        fieldsDirty: true,
        hideFieldEditor: true,
        draftFields: fields,
      }),
    );
    expect(hidden.fields).toBeUndefined();

    const unchanged = buildViewWriteBody(
      baseInput({
        isNew: false,
        fieldsDirty: false,
        draftFields: fields,
      }),
    );
    expect(unchanged.fields).toBeUndefined();

    const created = buildViewWriteBody(
      baseInput({
        isNew: true,
        fieldsDirty: true,
        draftFields: fields,
      }),
    );
    expect(created.fields).toBeUndefined();
  });
});
