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

import { del, get, isApiError, post, put } from "../client";
import { PATHS } from "../paths";
import type {
  ScimAdminConfig,
  ScimCreateTokenOptions,
  ScimDeactivatedUser,
  ScimDeactivatedUsers,
  ScimRotateTokenOptions,
  ScimTokenResult,
  ScimTokenSummary,
  ScimUpdateTokenOptions,
} from "./types";

export class ScimForbiddenError extends Error {
  readonly status = 403;
  constructor(message = "Admin role required to manage SCIM provisioning") {
    super(message);
    this.name = "ScimForbiddenError";
  }
}

/** True when the error is the typed SCIM Admin 403 (safe to show in the panel). */
export function isScimForbiddenError(err: unknown): boolean {
  return err instanceof ScimForbiddenError;
}

function rethrowIfForbidden(err: unknown): never {
  if (isApiError(err) && err.status === 403) {
    throw new ScimForbiddenError();
  }
  throw err;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value != null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function unwrapOne(raw: unknown): Record<string, unknown> | null {
  const rec = asRecord(raw);
  if (!rec) {
    return null;
  }
  for (const key of [
    "ScimAdminConfig",
    "ScimTokenResult",
    "ScimTokenSummary",
    "ScimDeactivatedUsers",
  ]) {
    const inner = asRecord(rec[key]);
    if (inner) {
      return inner;
    }
  }
  return rec;
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

function asBoolean(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}

function asStringList(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((entry): entry is string => typeof entry === "string");
}

function mapTokenSummary(raw: unknown): ScimTokenSummary | null {
  const rec = asRecord(raw);
  if (!rec) {
    return null;
  }
  const id = asString(rec.id);
  const name = asString(rec.name);
  if (!id || !name) {
    return null;
  }
  return {
    id,
    name,
    scopes: asStringList(rec.scopes),
    createdAt: asString(rec.createdAt),
    expiresAt: asString(rec.expiresAt),
    lastUsedAt: asString(rec.lastUsedAt),
  };
}

function mapConfig(raw: unknown): ScimAdminConfig {
  const rec = unwrapOne(raw) ?? {};
  const tokens = Array.isArray(rec.tokens)
    ? rec.tokens
        .map(mapTokenSummary)
        .filter((token): token is ScimTokenSummary => token !== null)
    : [];
  return {
    enabled: asBoolean(rec.enabled) ?? false,
    tokenConfigured: asBoolean(rec.tokenConfigured) ?? tokens.length > 0,
    tokens,
    basePath: asString(rec.basePath),
  };
}

function mapTokenResult(raw: unknown): ScimTokenResult {
  const rec = unwrapOne(raw) ?? {};
  return {
    token: typeof rec.token === "string" ? rec.token : "",
    tokenId: asString(rec.tokenId),
    name: asString(rec.name),
    scopes: asStringList(rec.scopes),
    createdAt: asString(rec.createdAt),
    expiresAt: asString(rec.expiresAt),
  };
}

/** GET /scim/admin/config — Admin only; token values are never included. */
export async function fetchScimAdminConfig(): Promise<ScimAdminConfig> {
  try {
    return mapConfig(await get<unknown>(PATHS.SCIM_ADMIN_CONFIG));
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

/**
 * PUT /scim/admin/config — enable or disable SCIM provisioning (Admin). The SCIM mapper reads
 * flat bodies (no root wrap; see JacksonContextResolver SCIM branch), so the enable flag is sent
 * unwrapped — wrapping it would be ignored as an unknown property and always save {@code false}.
 */
export async function setScimEnabled(enabled: boolean): Promise<ScimAdminConfig> {
  try {
    const raw = await put<unknown>(PATHS.SCIM_ADMIN_CONFIG, { enabled });
    return mapConfig(raw);
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

/**
 * POST /scim/admin/tokens — create one named, scoped bearer token (#9366). The plaintext is
 * returned exactly once; the named token summary appears in subsequent config reads.
 */
export async function createScimToken(
  options: ScimCreateTokenOptions,
): Promise<ScimTokenResult> {
  try {
    const body: Record<string, unknown> = {
      name: options.name,
      scopes: options.scopes,
    };
    if (options.expiresInDays != null) {
      body.expiresInDays = options.expiresInDays;
    }
    const raw = await post<unknown>(PATHS.SCIM_ADMIN_TOKENS, body);
    return mapTokenResult(raw);
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

/**
 * PUT /scim/admin/tokens/{id} — update one named token's metadata (name, scopes, optional
 * expiry) without rotating its secret (#9910). When neither expiry field is sent the token's
 * current expiry is kept.
 */
export async function updateScimToken(
  tokenId: string,
  options: ScimUpdateTokenOptions,
): Promise<ScimTokenSummary> {
  try {
    const body: Record<string, unknown> = {
      name: options.name,
      scopes: options.scopes,
    };
    if (options.clearExpiry) {
      body.clearExpiry = true;
    } else if (options.expiresInDays != null) {
      body.expiresInDays = options.expiresInDays;
    }
    const raw = await put<unknown>(PATHS.scimAdminToken(tokenId), body);
    const summary = mapTokenSummary(unwrapOne(raw));
    if (summary) {
      return summary;
    }
    // Tolerate a stripped response body: the request fields describe the saved metadata.
    return {
      id: tokenId,
      name: options.name,
      scopes: [...options.scopes],
    };
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

/**
 * POST /scim/admin/tokens/{id}/rotate — mint a new secret for one named token, preserving its
 * id, name, and scopes (#9910). With {@code overlapMinutes > 0} the old secret stays valid as a
 * temporary expiring "previous" token until the grace deadline; otherwise the old secret stops
 * working immediately. The new plaintext is returned exactly once.
 */
export async function rotateScimToken(
  tokenId: string,
  options: ScimRotateTokenOptions = {},
): Promise<ScimTokenResult> {
  try {
    const body: Record<string, unknown> = {};
    if (options.overlapMinutes != null) {
      body.overlapMinutes = options.overlapMinutes;
    }
    if (options.expiresInDays != null) {
      body.expiresInDays = options.expiresInDays;
    }
    const raw = await post<unknown>(PATHS.scimAdminTokenRotate(tokenId), body);
    return mapTokenResult(raw);
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

/** DELETE /scim/admin/tokens/{id} — revoke one named token immediately (Admin). */
export async function revokeScimToken(tokenId: string): Promise<void> {
  try {
    await del<unknown>(PATHS.scimAdminToken(tokenId));
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

function mapDeactivatedUsers(raw: unknown): ScimDeactivatedUsers {
  const rec = unwrapOne(raw) ?? {};
  const entries = Array.isArray(rec.users) ? rec.users : [];
  const users: ScimDeactivatedUser[] = [];
  for (const entry of entries) {
    if (typeof entry === "string" && entry.trim()) {
      users.push({ userName: entry });
      continue;
    }
    const obj = asRecord(entry);
    const userName = obj ? asString(obj.userName) : undefined;
    if (userName) {
      users.push({ userName });
    }
  }
  return { users, count: users.length };
}

/** GET /scim/admin/deactivated-users — Admin only; lists users SCIM deactivated. */
export async function fetchScimDeactivatedUsers(): Promise<ScimDeactivatedUsers> {
  try {
    return mapDeactivatedUsers(await get<unknown>(PATHS.SCIM_ADMIN_DEACTIVATED_USERS));
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

/** DELETE /scim/admin/deactivated-users/{userName} — clear/reactivate one entry (Admin). */
export async function clearScimDeactivatedUser(userName: string): Promise<void> {
  try {
    await del<unknown>(PATHS.scimAdminDeactivatedUser(userName));
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

/**
 * Absolute SCIM base URL to configure in the identity provider: the current origin plus the
 * services-relative {@code /scim/v2} path.
 */
export function scimBaseUrl(): string {
  const path = PATHS.SCIM_BASE;
  if (/^https?:\/\//i.test(path)) {
    return path;
  }
  const origin =
    typeof window !== "undefined" && window.location ? window.location.origin : "";
  return `${origin}${path.startsWith("/") ? path : `/${path}`}`;
}

export interface ScimDiscoveryEndpoint {
  /** Stable test-id suffix: service-provider-config, resource-types, schemas. */
  id: string;
  /** RFC 7644 endpoint identifier shown to the administrator (technical name, not prose). */
  label: string;
  url: string;
}

/**
 * RFC 7644 discovery endpoint URLs derived from the SCIM base URL (#9194): ServiceProviderConfig,
 * ResourceTypes and Schemas. The endpoint names are RFC-defined identifiers, so they are shown
 * verbatim rather than translated.
 */
export function scimDiscoveryUrls(): ScimDiscoveryEndpoint[] {
  const base = scimBaseUrl().replace(/\/+$/, "");
  return [
    {
      id: "service-provider-config",
      label: "ServiceProviderConfig",
      url: `${base}/ServiceProviderConfig`,
    },
    {
      id: "resource-types",
      label: "ResourceTypes",
      url: `${base}/ResourceTypes`,
    },
    {
      id: "schemas",
      label: "Schemas",
      url: `${base}/Schemas`,
    },
  ];
}
