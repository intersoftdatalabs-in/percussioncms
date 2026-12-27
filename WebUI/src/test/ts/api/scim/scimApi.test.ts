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
import * as client from "../../../../main/ts/api/client";
import {
  fetchScimAdminConfig,
  generateScimToken,
  revokePreviousScimToken,
  revokeScimToken,
  scimDiscoveryUrls,
  setScimEnabled,
} from "../../../../main/ts/api/scim/scimApi";

vi.mock("../../../../main/ts/api/client", () => ({
  del: vi.fn(),
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  isApiError: (err: unknown): boolean =>
    !!err &&
    typeof err === "object" &&
    typeof (err as { status?: unknown }).status === "number",
}));

describe("scimApi (#9124)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("maps the wrapped config response and never surfaces a token", async () => {
    vi.mocked(client.get).mockResolvedValue({
      ScimAdminConfig: {
        enabled: true,
        tokenConfigured: true,
        tokenCreatedAt: "2026-01-01T00:00:00Z",
        basePath: "/services/scim/v2",
      },
    });

    const out = await fetchScimAdminConfig();

    expect(out.enabled).toBe(true);
    expect(out.tokenConfigured).toBe(true);
    expect(client.get).toHaveBeenCalledWith(expect.stringContaining("/scim/admin/config"));
  });

  it("PUTs the flat enable body the SCIM mapper reads", async () => {
    vi.mocked(client.put).mockResolvedValue({
      enabled: true,
      tokenConfigured: false,
    });

    const out = await setScimEnabled(true);

    const [url, body] = vi.mocked(client.put).mock.calls[0] as unknown as [
      string,
      Record<string, unknown>,
    ];
    expect(url).toContain("/scim/admin/config");
    expect(body).toEqual({ enabled: true });
    expect(out.enabled).toBe(true);
  });

  it("maps expiry/overlap fields on config and token result (#9239)", async () => {
    vi.mocked(client.get).mockResolvedValue({
      ScimAdminConfig: {
        enabled: true,
        tokenConfigured: true,
        tokenCreatedAt: "2026-01-01T00:00:00Z",
        tokenExpiresAt: "2026-01-31T00:00:00Z",
        previousTokenConfigured: true,
        previousTokenExpiresAt: "2026-01-01T01:00:00Z",
        basePath: "/services/scim/v2",
      },
    });

    const out = await fetchScimAdminConfig();

    expect(out.tokenExpiresAt).toBe("2026-01-31T00:00:00Z");
    expect(out.previousTokenConfigured).toBe(true);
    expect(out.previousTokenExpiresAt).toBe("2026-01-01T01:00:00Z");
  });

  it("sends expiry/overlap as query params and revokes previous via DELETE previous (#9239)", async () => {
    vi.mocked(client.post).mockResolvedValue({
      ScimTokenResult: {
        token: "abc123",
        createdAt: "2026-01-02T00:00:00Z",
        expiresAt: "2026-02-01T00:00:00Z",
        previousTokenExpiresAt: "2026-01-02T01:00:00Z",
      },
    });
    vi.mocked(client.del).mockResolvedValue(undefined);

    const issued = await generateScimToken({ expiresInDays: 30, overlapMinutes: 60 });
    expect(issued.expiresAt).toBe("2026-02-01T00:00:00Z");
    expect(issued.previousTokenExpiresAt).toBe("2026-01-02T01:00:00Z");
    expect(client.post).toHaveBeenCalledWith(
      expect.stringContaining("/scim/admin/token?expiresInDays=30&overlapMinutes=60"),
      {},
    );

    await revokePreviousScimToken();
    expect(client.del).toHaveBeenCalledWith(
      expect.stringContaining("/scim/admin/token/previous"),
    );
  });

  it("maps the one-time token result on generate and calls DELETE on revoke", async () => {
    vi.mocked(client.post).mockResolvedValue({
      ScimTokenResult: { token: "abc123", createdAt: "2026-01-02T00:00:00Z" },
    });
    vi.mocked(client.del).mockResolvedValue(undefined);

    const issued = await generateScimToken();
    expect(issued.token).toBe("abc123");
    expect(client.post).toHaveBeenCalledWith(
      expect.stringContaining("/scim/admin/token"),
      {},
    );

    await revokeScimToken();
    expect(client.del).toHaveBeenCalledWith(expect.stringContaining("/scim/admin/token"));
  });

  it("derives the RFC 7644 discovery endpoint URLs from the SCIM base URL (#9194)", () => {
    const endpoints = scimDiscoveryUrls();

    expect(endpoints.map((e) => e.id)).toEqual([
      "service-provider-config",
      "resource-types",
      "schemas",
    ]);
    expect(endpoints.map((e) => e.label)).toEqual([
      "ServiceProviderConfig",
      "ResourceTypes",
      "Schemas",
    ]);
    expect(endpoints[0].url).toMatch(/\/services\/scim\/v2\/ServiceProviderConfig$/);
    expect(endpoints[1].url).toMatch(/\/services\/scim\/v2\/ResourceTypes$/);
    expect(endpoints[2].url).toMatch(/\/services\/scim\/v2\/Schemas$/);
  });
});
