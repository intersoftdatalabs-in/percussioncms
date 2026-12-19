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

import { beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();

vi.mock("@/api/client", () => ({
  get: (...args: unknown[]) => get(...args),
  del: vi.fn(),
  post: vi.fn(),
}));

import { isDefinitionDeployed } from "@/api/widgetbuilder/widgetBuilderApi";

describe("widgetBuilderApi.isDefinitionDeployed (#8542)", () => {
  beforeEach(() => {
    get.mockReset();
  });

  it("wraps GET /deployed/{definitionId} and parses text/plain true", async () => {
    get.mockResolvedValue("true");
    await expect(isDefinitionDeployed(42)).resolves.toBe(true);
    expect(String(get.mock.calls[0][0])).toContain("/deployed/42");
  });

  it("parses text/plain false", async () => {
    get.mockResolvedValue("false");
    await expect(isDefinitionDeployed(7)).resolves.toBe(false);
  });

  it("parses a boolean payload", async () => {
    get.mockResolvedValue(true);
    await expect(isDefinitionDeployed("9")).resolves.toBe(true);
  });
});
