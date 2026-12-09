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

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createTranslations,
  listItemTranslationVariants,
  unwrapCreateTranslationsResult,
  unwrapItemTranslationVariants,
} from "../../../../main/ts/api/contentExplorer/translationsApi";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("translationsApi envelope unwrap (#7976)", () => {
  it("unwraps the ItemTranslationVariants root envelope from the live wire", () => {
    const result = unwrapItemTranslationVariants({
      ItemTranslationVariants: {
        itemId: 551,
        locale: "en-us",
        variants: {
          contentId: 551,
          locale: "en-us",
          revision: 8,
          role: "source",
        },
      },
    });
    expect(result.itemId).toBe(551);
    expect(result.locale).toBe("en-us");
    expect(result.variants).toHaveLength(1);
    expect(result.variants?.[0]).toMatchObject({
      contentId: 551,
      role: "source",
    });
  });

  it("passes the flat shape through unchanged", () => {
    const result = unwrapItemTranslationVariants({
      itemId: 553,
      locale: "fr-fr",
      variants: [{ contentId: 553, locale: "fr-fr", role: "source" }],
    });
    expect(result.itemId).toBe(553);
    expect(result.locale).toBe("fr-fr");
    expect(result.variants).toHaveLength(1);
  });

  it("normalizes missing variants to an empty list", () => {
    const result = unwrapItemTranslationVariants({
      ItemTranslationVariants: { itemId: 1, locale: "en-us" },
    });
    expect(result.variants).toEqual([]);
  });

  it("unwraps the CreateTranslationsResult envelope and single-object created", () => {
    const result = unwrapCreateTranslationsResult({
      CreateTranslationsResult: {
        created: { contentId: 901, locale: "fr-fr", role: "translation" },
      },
    });
    expect(result.created).toHaveLength(1);
    expect(result.created?.[0]).toMatchObject({
      contentId: 901,
      locale: "fr-fr",
    });
  });

  it("listItemTranslationVariants GETs the full item key and unwraps", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ItemTranslationVariants: {
            itemId: 551,
            locale: "en-us",
            variants: {
              contentId: 551,
              locale: "en-us",
              revision: 8,
              role: "source",
            },
          },
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      ),
    );
    const result = await listItemTranslationVariants("16777215-101-551");
    expect(result.locale).toBe("en-us");
    expect(result.variants).toHaveLength(1);
    expect(String(global.fetch.mock.calls[0]?.[0] ?? "")).toContain(
      "content-explorer/translations/16777215-101-551",
    );
  });

  it("createTranslations POSTs and unwraps the result envelope", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          CreateTranslationsResult: {
            created: [{ contentId: 901, locale: "fr-fr" }],
          },
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      ),
    );
    const result = await createTranslations({
      itemIds: [551],
      locales: ["fr-fr"],
    });
    expect(result.created).toHaveLength(1);
    const init = global.fetch.mock.calls[0]?.[1] as RequestInit;
    expect(init.method).toBe("POST");
  });
});
