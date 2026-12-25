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
  fetchMySsoLinks,
  unlinkMySsoLink,
} from "../../../../main/ts/api/sso/ssoAccountLinksApi";
import { PATHS } from "../../../../main/ts/api/paths";

vi.mock("../../../../main/ts/api/client", () => ({
  del: vi.fn(),
  get: vi.fn(),
}));

const VALID_ROW = {
  providerId: "okta",
  providerType: "SAML",
  subject: "alice@example.com",
  linkedAtEpochMs: 1795065000000,
};

describe("fetchMySsoLinks (#9128 direct behavioral tests)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("GETs the account-links endpoint and maps a bare array payload", async () => {
    vi.mocked(client.get).mockResolvedValue([
      VALID_ROW,
      { providerId: "azure", providerType: "OIDC", subject: "bob" },
    ]);

    const links = await fetchMySsoLinks();

    expect(client.get).toHaveBeenCalledTimes(1);
    expect(client.get).toHaveBeenCalledWith(PATHS.SSO_ACCOUNT_LINKS);
    expect(links).toEqual([
      {
        providerId: "okta",
        providerType: "SAML",
        subject: "alice@example.com",
        linkedAtEpochMs: 1795065000000,
      },
      {
        providerId: "azure",
        providerType: "OIDC",
        subject: "bob",
        linkedAtEpochMs: undefined,
      },
    ]);
  });

  it("unwraps each CXF/Jackson list envelope key", async () => {
    for (const key of [
      "ArrayList",
      "SsoLinkedIdentity",
      "ssoLinkedIdentity",
      "items",
    ]) {
      vi.mocked(client.get).mockResolvedValue({ [key]: [VALID_ROW] });
      const links = await fetchMySsoLinks();
      expect(links).toHaveLength(1);
      expect(links[0]?.providerId).toBe("okta");
    }
  });

  it("unwraps a per-row SsoLinkedIdentity wrapper object", async () => {
    vi.mocked(client.get).mockResolvedValue([
      { SsoLinkedIdentity: VALID_ROW },
    ]);

    const links = await fetchMySsoLinks();

    expect(links).toEqual([
      {
        providerId: "okta",
        providerType: "SAML",
        subject: "alice@example.com",
        linkedAtEpochMs: 1795065000000,
      },
    ]);
  });

  it("drops rows that lack a string providerId or subject", async () => {
    vi.mocked(client.get).mockResolvedValue([
      VALID_ROW,
      { subject: "no-provider" },
      { providerId: "no-subject" },
      { providerId: 42, subject: "numeric-id" },
      { providerId: "ok-subject", subject: 7 },
      null,
      "row-as-string",
    ]);

    const links = await fetchMySsoLinks();

    expect(links.map((l) => l.providerId)).toEqual(["okta"]);
  });

  it("keeps only SAML/OIDC provider types and numeric linkedAt values", async () => {
    vi.mocked(client.get).mockResolvedValue([
      {
        providerId: "unknown-type",
        providerType: "oauth2",
        subject: "carol",
        linkedAtEpochMs: "yesterday",
      },
      {
        providerId: "lower-type",
        providerType: "saml",
        subject: "dave",
        linkedAtEpochMs: 123,
      },
    ]);

    const links = await fetchMySsoLinks();

    expect(links).toEqual([
      {
        providerId: "unknown-type",
        providerType: undefined,
        subject: "carol",
        linkedAtEpochMs: undefined,
      },
      {
        providerId: "lower-type",
        providerType: undefined,
        subject: "dave",
        linkedAtEpochMs: 123,
      },
    ]);
  });

  it("returns an empty list for null, scalar, and envelope-less payloads", async () => {
    for (const payload of [null, "links", 42, {}, { ArrayList: "nope" }]) {
      vi.mocked(client.get).mockResolvedValue(payload);
      await expect(fetchMySsoLinks()).resolves.toEqual([]);
    }
  });

  it("propagates request failures to the caller", async () => {
    const failure = new Error("account-links unavailable");
    vi.mocked(client.get).mockRejectedValue(failure);

    await expect(fetchMySsoLinks()).rejects.toBe(failure);
  });
});

describe("unlinkMySsoLink (#9128 direct behavioral tests)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("DELETEs the encoded provider/subject path built by PATHS", async () => {
    vi.mocked(client.del).mockResolvedValue(undefined);

    await unlinkMySsoLink("okta prod", "alice+tag@example.com");

    expect(client.del).toHaveBeenCalledTimes(1);
    expect(client.del).toHaveBeenCalledWith(
      PATHS.ssoAccountLink("okta prod", "alice+tag@example.com"),
    );
    const [url] = vi.mocked(client.del).mock.calls[0] as unknown as [string];
    expect(url).toContain("/sso/account-links/okta%20prod");
    expect(url).toContain("subject=alice%2Btag%40example.com");
  });

  it("propagates unlink failures to the caller", async () => {
    const failure = new Error("link not found");
    vi.mocked(client.del).mockRejectedValue(failure);

    await expect(
      unlinkMySsoLink("okta", "alice@example.com"),
    ).rejects.toBe(failure);
  });
});
