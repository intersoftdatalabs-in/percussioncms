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
  ScimGenerateTokenOptions,
  ScimTokenResult,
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
  for (const key of ["ScimAdminConfig", "ScimTokenResult"]) {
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

function mapConfig(raw: unknown): ScimAdminConfig {
  const rec = unwrapOne(raw) ?? {};
  return {
    enabled: asBoolean(rec.enabled) ?? false,
    tokenConfigured: asBoolean(rec.tokenConfigured) ?? false,
    tokenCreatedAt: asString(rec.tokenCreatedAt),
    tokenExpiresAt: asString(rec.tokenExpiresAt),
    previousTokenConfigured: asBoolean(rec.previousTokenConfigured) ?? false,
    previousTokenExpiresAt: asString(rec.previousTokenExpiresAt),
    basePath: asString(rec.basePath),
  };
}

function mapTokenResult(raw: unknown): ScimTokenResult {
  const rec = unwrapOne(raw) ?? {};
  return {
    token: typeof rec.token === "string" ? rec.token : "",
    createdAt: asString(rec.createdAt),
    expiresAt: asString(rec.expiresAt),
    previousTokenExpiresAt: asString(rec.previousTokenExpiresAt),
  };
}

/** GET /scim/admin/config — Admin only; the bearer token is never included. */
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
 * POST /scim/admin/token — generate or rotate the bearer token (Admin). The plaintext is
 * returned exactly once. Optional expiry/overlap parameters (#9239) ride as query parameters:
 * {@code expiresInDays} bounds the new token's lifetime and {@code overlapMinutes} keeps the
 * previous token valid for a bounded grace window (zero-downtime rotation); omitting both keeps
 * the legacy immediate-invalidation behavior.
 */
export async function generateScimToken(
  options: ScimGenerateTokenOptions = {},
): Promise<ScimTokenResult> {
  try {
    const params = new URLSearchParams();
    if (options.expiresInDays != null) {
      params.set("expiresInDays", String(options.expiresInDays));
    }
    if (options.overlapMinutes != null) {
      params.set("overlapMinutes", String(options.overlapMinutes));
    }
    const query = params.toString();
    const url = query ? `${PATHS.SCIM_ADMIN_TOKEN}?${query}` : PATHS.SCIM_ADMIN_TOKEN;
    const raw = await post<unknown>(url, {});
    return mapTokenResult(raw);
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

/**
 * DELETE /scim/admin/token/previous — revoke only the previous overlap token (#9239), leaving
 * the current token valid. The previous token stops authenticating immediately.
 */
export async function revokePreviousScimToken(): Promise<void> {
  try {
    await del<unknown>(`${PATHS.SCIM_ADMIN_TOKEN}/previous`);
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

/** DELETE /scim/admin/token — revoke the bearer token immediately (Admin). */
export async function revokeScimToken(): Promise<void> {
  try {
    await del<unknown>(PATHS.SCIM_ADMIN_TOKEN);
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
