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

import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  convertVariants,
  listVariants,
  VARIANT_CONVERSION_REQUEST_ROOT,
  VariantMigrationForbiddenError,
} from "../../../../main/ts/api/admintools/variantMigrationApi";
import { PATHS } from "../../../../main/ts/api/paths";
import * as client from "../../../../main/ts/api/client";

vi.mock("../../../../main/ts/api/client", async () => {
  const actual = await vi.importActual<typeof import("../../../../main/ts/api/client")>(
    "../../../../main/ts/api/client",
  );
  return {
    ...actual,
    get: vi.fn(),
    post: vi.fn(),
  };
});

const variant = {
  name: "legacy.variant",
  resource: "../rxs_Shared/legacy",
  stylesheet: "P_Legacy.xsl",
  contentTypes: [301, 302],
  processed: false,
  newTemplateName: "legacy.variant_v",
  errors: [],
};

describe("variantMigrationApi (#8176)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("listVariants unwraps the ArrayList envelope", async () => {
    vi.mocked(client.get).mockResolvedValue({ ArrayList: [variant] });
    const out = await listVariants();
    expect(client.get).toHaveBeenCalledWith(PATHS.VARIANT_MIGRATION_VARIANTS);
    expect(out[0]?.name).toBe("legacy.variant");
    expect(out[0]?.contentTypes).toEqual([301, 302]);
  });

  it("convertVariants posts the wrapped VariantConversionRequest body", async () => {
    vi.mocked(client.post).mockResolvedValue({
      ArrayList: [{ ...variant, processed: true, newTemplateName: "legacy.variant_v1" }],
    });
    const out = await convertVariants([
      { name: "legacy.variant", newTemplateName: "legacy.variant_v1" },
    ]);
    expect(client.post).toHaveBeenCalledWith(PATHS.VARIANT_MIGRATION_CONVERT, {
      [VARIANT_CONVERSION_REQUEST_ROOT]: {
        variants: [{ name: "legacy.variant", newTemplateName: "legacy.variant_v1" }],
      },
    });
    expect(out[0]?.processed).toBe(true);
    expect(out[0]?.newTemplateName).toBe("legacy.variant_v1");
  });

  it("maps 403 to VariantMigrationForbiddenError", async () => {
    vi.mocked(client.get).mockRejectedValue({ status: 403, statusText: "Forbidden", body: "" });
    await expect(listVariants()).rejects.toBeInstanceOf(VariantMigrationForbiddenError);
  });
});
