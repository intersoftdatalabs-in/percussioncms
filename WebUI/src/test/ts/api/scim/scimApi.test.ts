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
  clearScimDeactivatedUser,
  createScimToken,
  fetchScimAdminConfig,
  fetchScimDeactivatedUsers,
  revokeScimToken,
  rotateScimToken,
  ScimForbiddenError,
  scimDiscoveryUrls,
  setScimEnabled,
  updateScimToken,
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

describe("scimApi (#9124, #9366)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("maps the wrapped config and named token summaries without token material", async () => {
    vi.mocked(client.get).mockResolvedValue({
      ScimAdminConfig: {
        enabled: true,
        tokenConfigured: true,
        tokens: [
          {
            id: "tok1",
            name: "Okta connector",
            scopes: ["users:read", "users:write"],
            createdAt: "2026-01-01T00:00:00Z",
            expiresAt: "2026-01-31T00:00:00Z",
            lastUsedAt: "2026-01-02T00:00:00Z",
            // A server must never send these, but even if present they are dropped.
            token: "should-not-surface",
            tokenHash: "hash-should-not-surface",
          },
          {
            id: "tok2",
            name: "Directory auditor",
            scopes: ["users:read"],
            createdAt: "2026-01-02T00:00:00Z",
          },
        ],
        basePath: "/services/scim/v2",
      },
    });

    const out = await fetchScimAdminConfig();

    expect(out.enabled).toBe(true);
    expect(out.tokenConfigured).toBe(true);
    expect(out.tokens).toHaveLength(2);
    expect(out.tokens[0]).toEqual({
      id: "tok1",
      name: "Okta connector",
      scopes: ["users:read", "users:write"],
      createdAt: "2026-01-01T00:00:00Z",
      expiresAt: "2026-01-31T00:00:00Z",
      lastUsedAt: "2026-01-02T00:00:00Z",
    });
    expect(JSON.stringify(out)).not.toContain("should-not-surface");
    expect(JSON.stringify(out)).not.toContain("hash-should-not-surface");
    expect(client.get).toHaveBeenCalledWith(expect.stringContaining("/scim/admin/config"));
  });

  it("PUTs the flat enable body the SCIM mapper reads", async () => {
    vi.mocked(client.put).mockResolvedValue({
      enabled: true,
      tokenConfigured: false,
      tokens: [],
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

  it("creates a named scoped token with expiry via POST /scim/admin/tokens", async () => {
    vi.mocked(client.post).mockResolvedValue({
      ScimTokenResult: {
        token: "fresh-plaintext-value",
        tokenId: "tok9",
        name: "Okta connector",
        scopes: ["users:read", "bulk"],
        createdAt: "2026-01-02T00:00:00Z",
        expiresAt: "2026-02-01T00:00:00Z",
      },
    });

    const issued = await createScimToken({
      name: "Okta connector",
      scopes: ["users:read", "bulk"],
      expiresInDays: 30,
    });

    expect(issued.token).toBe("fresh-plaintext-value");
    expect(issued.tokenId).toBe("tok9");
    expect(issued.name).toBe("Okta connector");
    expect(issued.scopes).toEqual(["users:read", "bulk"]);
    expect(issued.expiresAt).toBe("2026-02-01T00:00:00Z");
    const [url, body] = vi.mocked(client.post).mock.calls[0] as unknown as [
      string,
      Record<string, unknown>,
    ];
    expect(url).toMatch(/\/scim\/admin\/tokens$/);
    expect(body).toEqual({
      name: "Okta connector",
      scopes: ["users:read", "bulk"],
      expiresInDays: 30,
    });
  });

  it("omits expiresInDays when creating a non-expiring token", async () => {
    vi.mocked(client.post).mockResolvedValue({
      token: "fresh-plaintext-value",
      tokenId: "tok9",
      name: "Directory auditor",
      scopes: ["users:read"],
      createdAt: "2026-01-02T00:00:00Z",
    });

    const issued = await createScimToken({
      name: "Directory auditor",
      scopes: ["users:read"],
    });

    expect(issued.expiresAt).toBeUndefined();
    const [, body] = vi.mocked(client.post).mock.calls[0] as unknown as [
      string,
      Record<string, unknown>,
    ];
    expect(body).toEqual({ name: "Directory auditor", scopes: ["users:read"] });
    expect(body).not.toHaveProperty("expiresInDays");
  });

  it("revokes one named token via DELETE /scim/admin/tokens/{encoded id}", async () => {
    vi.mocked(client.del).mockResolvedValue(undefined);

    await revokeScimToken("tok/1");

    expect(client.del).toHaveBeenCalledWith(
      expect.stringContaining("/scim/admin/tokens/tok%2F1"),
    );
  });

  it("updates token metadata via PUT /scim/admin/tokens/{encoded id} without rotating (#9910)", async () => {
    vi.mocked(client.put).mockResolvedValue({
      ScimTokenSummary: {
        id: "tok/1",
        name: "Okta renamed",
        scopes: ["users:read", "groups:read"],
        createdAt: "2026-01-01T00:00:00Z",
        expiresAt: "2026-02-01T00:00:00Z",
      },
    });

    const updated = await updateScimToken("tok/1", {
      name: "Okta renamed",
      scopes: ["users:read", "groups:read"],
      expiresInDays: 30,
    });

    expect(updated).toEqual({
      id: "tok/1",
      name: "Okta renamed",
      scopes: ["users:read", "groups:read"],
      createdAt: "2026-01-01T00:00:00Z",
      expiresAt: "2026-02-01T00:00:00Z",
      lastUsedAt: undefined,
    });
    const [url, body] = vi.mocked(client.put).mock.calls[0] as unknown as [
      string,
      Record<string, unknown>,
    ];
    expect(url).toContain("/scim/admin/tokens/tok%2F1");
    expect(body).toEqual({
      name: "Okta renamed",
      scopes: ["users:read", "groups:read"],
      expiresInDays: 30,
    });
  });

  it("sends clearExpiry and omits expiresInDays when clearing token expiry (#9910)", async () => {
    vi.mocked(client.put).mockResolvedValue({
      id: "tok1",
      name: "Okta",
      scopes: ["users:read"],
      createdAt: "2026-01-01T00:00:00Z",
    });

    const updated = await updateScimToken("tok1", {
      name: "Okta",
      scopes: ["users:read"],
      clearExpiry: true,
    });

    expect(updated.expiresAt).toBeUndefined();
    const [, body] = vi.mocked(client.put).mock.calls[0] as unknown as [
      string,
      Record<string, unknown>,
    ];
    expect(body).toEqual({ name: "Okta", scopes: ["users:read"], clearExpiry: true });
    expect(body).not.toHaveProperty("expiresInDays");
  });

  it("omits expiry fields when keeping current expiry and falls back on a stripped summary (#9910)", async () => {
    vi.mocked(client.put).mockResolvedValue({});

    const updated = await updateScimToken("tok1", {
      name: "Okta renamed",
      scopes: ["users:read"],
    });

    expect(updated).toEqual({ id: "tok1", name: "Okta renamed", scopes: ["users:read"] });
    const [, body] = vi.mocked(client.put).mock.calls[0] as unknown as [
      string,
      Record<string, unknown>,
    ];
    expect(body).toEqual({ name: "Okta renamed", scopes: ["users:read"] });
    expect(body).not.toHaveProperty("clearExpiry");
    expect(body).not.toHaveProperty("expiresInDays");
  });

  it("rotates a named token via POST /scim/admin/tokens/{encoded id}/rotate (#9910)", async () => {
    vi.mocked(client.post).mockResolvedValue({
      ScimTokenResult: {
        token: "rotated-plaintext-value",
        tokenId: "tok/1",
        name: "Okta connector",
        scopes: ["users:read"],
        createdAt: "2026-01-02T00:00:00Z",
        expiresAt: "2026-02-01T00:00:00Z",
      },
    });

    const rotated = await rotateScimToken("tok/1", { overlapMinutes: 15 });

    expect(rotated).toEqual({
      token: "rotated-plaintext-value",
      tokenId: "tok/1",
      name: "Okta connector",
      scopes: ["users:read"],
      createdAt: "2026-01-02T00:00:00Z",
      expiresAt: "2026-02-01T00:00:00Z",
    });
    const [url, body] = vi.mocked(client.post).mock.calls[0] as unknown as [
      string,
      Record<string, unknown>,
    ];
    expect(url).toContain("/scim/admin/tokens/tok%2F1/rotate");
    expect(body).toEqual({ overlapMinutes: 15 });
  });

  it("sends an empty rotate body by default and maps 403 to ScimForbiddenError (#9910)", async () => {
    vi.mocked(client.post).mockResolvedValue({
      token: "rotated-plaintext-value",
      tokenId: "tok1",
      name: "Okta",
      scopes: ["users:read"],
      createdAt: "2026-01-02T00:00:00Z",
    });

    const rotated = await rotateScimToken("tok1");

    expect(rotated.token).toBe("rotated-plaintext-value");
    const [, body] = vi.mocked(client.post).mock.calls[0] as unknown as [
      string,
      Record<string, unknown>,
    ];
    expect(body).toEqual({});

    vi.mocked(client.post).mockRejectedValue({ status: 403 });
    await expect(rotateScimToken("tok1")).rejects.toBeInstanceOf(ScimForbiddenError);

    vi.mocked(client.put).mockRejectedValue({ status: 403 });
    await expect(
      updateScimToken("tok1", { name: "Okta", scopes: ["users:read"] }),
    ).rejects.toBeInstanceOf(ScimForbiddenError);
  });

  it("lists SCIM-deactivated users from flat or wrapped payloads (#9660)", async () => {
    vi.mocked(client.get).mockResolvedValueOnce({
      users: [{ userName: "alice" }, { userName: "bob" }],
      count: 2,
    });

    const flat = await fetchScimDeactivatedUsers();

    expect(flat).toEqual({
      users: [{ userName: "alice" }, { userName: "bob" }],
      count: 2,
    });
    expect(client.get).toHaveBeenCalledWith(
      expect.stringContaining("/scim/admin/deactivated-users"),
    );

    vi.mocked(client.get).mockResolvedValueOnce({
      ScimDeactivatedUsers: { users: [{ userName: "carol" }], count: 1 },
    });
    const wrapped = await fetchScimDeactivatedUsers();
    expect(wrapped.users).toEqual([{ userName: "carol" }]);
    expect(wrapped.count).toBe(1);
  });

  it("clears one deactivated user via DELETE with an encoded user name (#9660)", async () => {
    vi.mocked(client.del).mockResolvedValue(undefined);

    await clearScimDeactivatedUser("jane.doe@example.com");

    expect(client.del).toHaveBeenCalledWith(
      expect.stringContaining("/scim/admin/deactivated-users/jane.doe%40example.com"),
    );
  });

  it("maps 403 on the deactivated-user endpoints to ScimForbiddenError (#9660)", async () => {
    vi.mocked(client.get).mockRejectedValue({ status: 403 });
    await expect(fetchScimDeactivatedUsers()).rejects.toBeInstanceOf(ScimForbiddenError);

    vi.mocked(client.del).mockRejectedValue({ status: 403 });
    await expect(clearScimDeactivatedUser("alice")).rejects.toBeInstanceOf(ScimForbiddenError);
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
