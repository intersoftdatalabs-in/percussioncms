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

import { del, get } from "../client";
import { PATHS } from "../paths";
import type { SsoProviderType } from "./types";

/** One linked external identity for the signed-in user (#8981). */
export interface SsoAccountLink {
  providerId: string;
  providerType?: SsoProviderType;
  subject: string;
  linkedAtEpochMs?: number;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value != null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function unwrapList(raw: unknown): unknown[] {
  if (Array.isArray(raw)) {
    return raw;
  }
  const rec = asRecord(raw);
  if (!rec) {
    return [];
  }
  // CXF WRAP_ROOT_VALUE uses the runtime class name ("ArrayList") for list roots.
  for (const key of ["ArrayList", "SsoLinkedIdentity", "ssoLinkedIdentity", "items"]) {
    const wrapped = rec[key];
    if (Array.isArray(wrapped)) {
      return wrapped;
    }
  }
  return [];
}

function mapLink(raw: unknown): SsoAccountLink | null {
  const rec = asRecord(asRecord(raw)?.SsoLinkedIdentity) ?? asRecord(raw);
  if (!rec || typeof rec.providerId !== "string" || typeof rec.subject !== "string") {
    return null;
  }
  const type = rec.providerType;
  return {
    providerId: rec.providerId,
    providerType: type === "SAML" || type === "OIDC" ? type : undefined,
    subject: rec.subject,
    linkedAtEpochMs:
      typeof rec.linkedAtEpochMs === "number" ? rec.linkedAtEpochMs : undefined,
  };
}

/** GET /sso/account-links — the signed-in user's own links. */
export async function fetchMySsoLinks(): Promise<SsoAccountLink[]> {
  const raw = await get<unknown>(PATHS.SSO_ACCOUNT_LINKS);
  return unwrapList(raw)
    .map(mapLink)
    .filter((l): l is SsoAccountLink => l != null);
}

/** DELETE /sso/account-links/{providerId}?subject=... — unlink one of the caller's links. */
export async function unlinkMySsoLink(
  providerId: string,
  subject: string,
): Promise<void> {
  await del<unknown>(PATHS.ssoAccountLink(providerId, subject));
}
