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

/** Admin SCIM provisioning configuration wire types (#9124). The token is never read back. */

export interface ScimAdminConfig {
  enabled: boolean;
  tokenConfigured: boolean;
  tokenCreatedAt?: string;
  /** ISO-8601 expiry of the primary bearer token (#9239); absent = never expires (incl. legacy). */
  tokenExpiresAt?: string;
  /** Whether a previous token is accepted inside its overlap grace window (#9239). */
  previousTokenConfigured: boolean;
  /** ISO-8601 end of the previous token's overlap window (#9239). */
  previousTokenExpiresAt?: string;
  basePath?: string;
}

export interface ScimTokenResult {
  /** Plaintext bearer token, returned only by the generate/rotate call that created it. */
  token: string;
  createdAt?: string;
  /** ISO-8601 expiry of the new token (#9239); absent = never expires. */
  expiresAt?: string;
  /** ISO-8601 end of the previous token's overlap window (#9239); absent = no overlap. */
  previousTokenExpiresAt?: string;
}

/** Optional generation parameters for token rotation (#9239). */
export interface ScimGenerateTokenOptions {
  /** Days until the new token expires; omit for a token that never expires. */
  expiresInDays?: number;
  /** Minutes the previous token stays valid alongside the new one; omit/0 = immediate. */
  overlapMinutes?: number;
}
