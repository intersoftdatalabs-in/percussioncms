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

/** Admin SCIM provisioning wire types (#9124, #9366). Token values are never read back. */

/** Allowlisted SCIM bearer-token scopes (wire identifiers, never localized). */
export const SCIM_SCOPES = [
  "users:read",
  "users:write",
  "groups:read",
  "groups:write",
  "bulk",
] as const;

export type ScimScope = (typeof SCIM_SCOPES)[number];

/** Non-secret admin summary of one named SCIM bearer token (#9366). */
export interface ScimTokenSummary {
  id: string;
  name: string;
  scopes: string[];
  createdAt?: string;
  /** ISO-8601 expiry; absent = never expires. */
  expiresAt?: string;
  /** ISO-8601 time the token last authenticated a request; absent = never used. */
  lastUsedAt?: string;
}

export interface ScimAdminConfig {
  enabled: boolean;
  tokenConfigured: boolean;
  /** Named token summaries (never token values or hashes). */
  tokens: ScimTokenSummary[];
  basePath?: string;
}

export interface ScimTokenResult {
  /** Plaintext bearer token, returned only by the create call that issued it. */
  token: string;
  tokenId?: string;
  name?: string;
  scopes?: string[];
  createdAt?: string;
  /** ISO-8601 expiry of the new token (#9366); absent = never expires. */
  expiresAt?: string;
}

/** Parameters for creating one named, scoped SCIM bearer token (#9366). */
export interface ScimCreateTokenOptions {
  name: string;
  scopes: string[];
  /** Days until the new token expires; omit for a token that never expires. */
  expiresInDays?: number;
}

/**
 * Parameters for updating one named SCIM bearer token's metadata without rotating its secret
 * (#9910). Omitting both expiry fields keeps the token's current expiry.
 */
export interface ScimUpdateTokenOptions {
  name: string;
  scopes: string[];
  /** New lifetime in days (1..3650) from now; mutually exclusive with {@code clearExpiry}. */
  expiresInDays?: number;
  /** When true, clears the token expiry (never expires). */
  clearExpiry?: boolean;
}

/** Parameters for rotating one named SCIM bearer token's secret (#9910). */
export interface ScimRotateTokenOptions {
  /** Minutes the old secret stays valid (0..10080); 0 or omitted revokes it immediately. */
  overlapMinutes?: number;
  /** Optional new lifetime in days (1..3650) from now; omitted keeps the current expiry. */
  expiresInDays?: number;
}

/** One user name SCIM marked deactivated (active=false) awaiting reactivation (#9660). */
export interface ScimDeactivatedUser {
  /** Normalized (lowercased) CMS user name stored in the SCIM deactivation registry. */
  userName: string;
}

/** Admin view of the SCIM deactivated-user registry (GET /scim/admin/deactivated-users). */
export interface ScimDeactivatedUsers {
  users: ScimDeactivatedUser[];
  count: number;
}
