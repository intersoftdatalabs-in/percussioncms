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

/**
 * Directory lookup for folder-security principals (#9848, parent #4530).
 *
 * <p>Backed by the existing REST endpoints only (no new server surface):</p>
 * <ul>
 *   <li>USER: {@code GET /services/users/list/{pattern}}
 *       ({@code UsersResource.findUsers} → {@code getUserNames}, which
 *       converts a {@code *} filter to the {@code %} LIKE wildcard)</li>
 *   <li>ROLE: {@code GET /services/roles/list/{pattern}}
 *       ({@code RolesResource.findRoles}; the server currently ignores
 *       the pattern and returns every role)</li>
 * </ul>
 *
 * <p>The segment sent is {@code *}, deliberately NOT {@code %}: Jetty
 * rejects an encoded {@code %25} path segment with HTTP 400
 * "Ambiguous URI path encoding" (live-proven on the QA cell, #9848),
 * while {@code *} is legal in a path segment and is the server's own
 * all-match filter. Results are therefore filtered client-side by the
 * typed fragment ({@link filterPrincipalNames}).</p>
 *
 * <p>Wire shapes are unwrapped defensively: CXF/Jackson WRAP_ROOT list
 * envelopes ({@code RoleList} / {@code Role} / {@code string}), bare
 * arrays, single-item objects, and {@code {name}} entries are all
 * accepted (same posture as {@code rolesApi} / {@code jsonList}).</p>
 */

import { get } from "../client";
import { asJsonRecord } from "../jsonList";
import { PATHS } from "../paths";
import type { PSPrincipal } from "./types";

/** Lookup a principal directory returns names for one principal type. */
export type PrincipalLookup = (
  type: PSPrincipal["type"],
  pattern: string,
) => Promise<string[]>;

const WRAPPER_KEYS = [
  // UsersResource.findUsers returns a bare ArrayList; with Jackson
  // WRAP_ROOT_VALUE the live wire shape is {"ArrayList": [...]} (#9848).
  "ArrayList",
  "RoleList",
  "roleList",
  "roles",
  "Roles",
  "Role",
  "role",
  "users",
  "Users",
  "user",
  "User",
  "string",
  "String",
  "item",
  "items",
] as const;

/**
 * Path segment sent to the list endpoints: {@code *} (all-match).
 * See the module doc for why a literal {@code %} segment is not used.
 */
export function principalDirectorySegment(): string {
  return "*";
}

/** Directory-list URL for one principal type (all-match segment). */
export function principalDirectoryUrl(type: PSPrincipal["type"]): string {
  const base = type === "ROLE" ? PATHS.ROLES_LIST : PATHS.USERS_LIST;
  return `${base}/${encodeURIComponent(principalDirectorySegment())}`;
}

/**
 * Unwrap a users/roles list payload to trimmed, case-insensitively
 * de-duplicated names. Unknown/error bodies yield {@code []} — never
 * invented names.
 */
export function unwrapPrincipalNames(payload: unknown): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const name of collectPrincipalNames(payload, 0)) {
    const trimmed = name.trim();
    const key = trimmed.toLowerCase();
    if (!trimmed || seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

function collectPrincipalNames(raw: unknown, depth: number): string[] {
  if (depth > 5 || raw == null) return [];
  if (typeof raw === "string") return [raw];
  if (Array.isArray(raw)) {
    return raw.flatMap((entry) => collectPrincipalNames(entry, depth + 1));
  }
  const obj = asJsonRecord(raw);
  if (!obj) return [];
  // A name-bearing object is a directory entry (Role/User summary):
  // Role objects also carry a `users` member list, so `name` must win
  // over wrapper keys or members would be returned as role names
  // (codex r3 [P1], #9848). Pure envelopes have no string `name`.
  if (typeof obj.name === "string" && obj.name.trim()) return [obj.name];
  for (const key of WRAPPER_KEYS) {
    if (key in obj) return collectPrincipalNames(obj[key], depth + 1);
  }
  return [];
}

/**
 * Filter directory names to the typed fragment (case-insensitive
 * substring; prefix matches first), capped for the suggestion list.
 * Needed for ROLEs because {@code RolesResource.findRoles} ignores
 * the pattern server-side and returns the full catalog.
 */
export function filterPrincipalNames(
  names: readonly string[],
  rawPattern: string,
  cap = 10,
): string[] {
  const needle = rawPattern.trim().toLowerCase();
  if (!needle) return names.slice(0, cap);
  const matches = names.filter((name) =>
    name.toLowerCase().includes(needle),
  );
  matches.sort((a, b) => {
    const aPrefix = a.toLowerCase().startsWith(needle) ? 0 : 1;
    const bPrefix = b.toLowerCase().startsWith(needle) ? 0 : 1;
    if (aPrefix !== bPrefix) return aPrefix - bPrefix;
    return a.localeCompare(b, undefined, { sensitivity: "base" });
  });
  return matches.slice(0, cap);
}

/**
 * GET the principal directory for {@code type} matching {@code pattern}.
 * Blank patterns are not fetched (returns {@code []} without a request).
 */
export async function searchPrincipalDirectory(
  type: PSPrincipal["type"],
  pattern: string,
): Promise<string[]> {
  const trimmed = pattern.trim();
  if (!trimmed) return [];
  const payload = await get<unknown>(principalDirectoryUrl(type));
  return filterPrincipalNames(unwrapPrincipalNames(payload), trimmed);
}
