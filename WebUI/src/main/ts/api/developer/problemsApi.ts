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

import { get } from "../client";
import { asJsonRecord, asObjectArray } from "../jsonList";
import { PATHS } from "../paths";
import {
  DEVELOPER_SECTIONS,
  type DeveloperSection,
} from "../../app/deepLinks/allowlists";

/**
 * Developer session design/validation problem (GET /services/problems).
 * Catalog tokens only — never filesystem paths or JDBC URLs.
 */
export type DesignProblem = {
  id: string;
  severity: "ERROR" | "WARNING";
  code?: string;
  message: string;
  objectType?: string;
  objectId?: string;
  objectName?: string;
  location?: string;
  navigateSection?: DeveloperSection;
};

/** Matches REST ProblemsAdaptor SAFE_FIXTURE. */
export const PROBLEMS_FIXTURE_RE = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;

/** Known invalid open-editor/session fixture (Workbench §12.4 increment). */
export const INVALID_SESSION_FIXTURE = "invalid-session";

/** Server-side severity filter values (GET /services/problems?severity=). */
export const PROBLEMS_SEVERITIES = ["ERROR", "WARNING"] as const;
export type ProblemsSeverity = (typeof PROBLEMS_SEVERITIES)[number];

/** Live design-problem list filters (all optional; blank disables). */
export type ProblemsFilter = {
  fixture?: string | null;
  severity?: string | null;
  domain?: string | null;
};

const NAVIGATE_SET = new Set<string>(DEVELOPER_SECTIONS);

/** Legacy/alternate spellings accepted by the server domain filter (mirrors ProblemsAdaptor). */
const PROBLEMS_DOMAIN_ALIASES: Record<string, DeveloperSection> = {
  contenttypes: "content-types",
  contenttype: "content-types",
  actionmenus: "action-menus",
  actionmenu: "action-menus",
};

/** Canonical Developer section for a domain token, or undefined when unknown. */
export function normalizeProblemsDomain(
  raw: string | null | undefined,
): DeveloperSection | undefined {
  if (raw == null) return undefined;
  const t = raw.trim().toLowerCase();
  if (!t) return undefined;
  if ((DEVELOPER_SECTIONS as readonly string[]).includes(t)) {
    return t as DeveloperSection;
  }
  return PROBLEMS_DOMAIN_ALIASES[t];
}

export function isSafeProblemsFixture(fixture: string): boolean {
  return PROBLEMS_FIXTURE_RE.test(fixture);
}

export function isDeveloperNavigateSection(section: string): section is DeveloperSection {
  return NAVIGATE_SET.has(section);
}

export function isSafeProblemsSeverity(severity: string): boolean {
  const t = (severity ?? "").trim().toUpperCase();
  return (PROBLEMS_SEVERITIES as readonly string[]).includes(t);
}

export function isSafeProblemsDomain(domain: string): boolean {
  return normalizeProblemsDomain(domain) !== undefined;
}

function parseNamedList(payload: unknown, names: readonly string[]): unknown[] {
  if (payload == null) return [];
  if (Array.isArray(payload)) return payload;
  const obj = asJsonRecord(payload);
  if (!obj) {
    return [];
  }
  for (const key of names) {
    const raw = obj[key];
    if (raw == null) continue;
    if (Array.isArray(raw)) return raw;
    if (typeof raw === "object") return [raw];
  }
  if (typeof obj.id === "string" || typeof obj.message === "string") {
    return [obj];
  }
  return asObjectArray(payload);
}

function asOptionalString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

export function unwrapDesignProblems(payload: unknown): DesignProblem[] {
  const raw = parseNamedList(payload, ["DesignProblem", "designProblem", "problems"]);
  const out: DesignProblem[] = [];
  for (const item of raw) {
    const rec = asJsonRecord(item);
    if (!rec) continue;
    const id = typeof rec.id === "string" ? rec.id.trim() : "";
    if (!id || !isSafeProblemsFixture(id)) continue;
    const message = typeof rec.message === "string" ? rec.message.trim() : "";
    if (!message) continue;
    const sevRaw = typeof rec.severity === "string" ? rec.severity.trim().toUpperCase() : "";
    const severity = sevRaw === "WARNING" ? "WARNING" : sevRaw === "ERROR" ? "ERROR" : null;
    if (!severity) continue;
    const navRaw = asOptionalString(rec.navigateSection);
    const navigateSection =
      navRaw && isDeveloperNavigateSection(navRaw) ? navRaw : undefined;
    out.push({
      id,
      severity,
      code: asOptionalString(rec.code),
      message,
      objectType: asOptionalString(rec.objectType),
      objectId: asOptionalString(rec.objectId),
      objectName: asOptionalString(rec.objectName),
      location: asOptionalString(rec.location),
      navigateSection,
    });
  }
  return out;
}

export function problemsListUrl(
  fixtureOrFilter?: string | null | ProblemsFilter,
  severity?: string | null,
  domain?: string | null,
): string {
  let fixture: string | null | undefined;
  let sev: string | null | undefined;
  let dom: string | null | undefined;
  if (fixtureOrFilter != null && typeof fixtureOrFilter === "object") {
    fixture = fixtureOrFilter.fixture;
    sev = fixtureOrFilter.severity;
    dom = fixtureOrFilter.domain;
  } else {
    fixture = fixtureOrFilter as string | null | undefined;
    sev = severity;
    dom = domain;
  }
  const params = new URLSearchParams();
  const token = (fixture ?? "").trim();
  if (token) {
    if (!isSafeProblemsFixture(token)) {
      throw new Error("Invalid Problems fixture");
    }
    params.set("fixture", token);
  }
  const sevToken = (sev ?? "").trim().toUpperCase();
  if (sevToken) {
    if (!isSafeProblemsSeverity(sevToken)) {
      throw new Error("Invalid Problems severity");
    }
    params.set("severity", sevToken);
  }
  const domToken = (dom ?? "").trim().toLowerCase();
  if (domToken) {
    const canonical = normalizeProblemsDomain(domToken);
    if (!canonical) {
      throw new Error("Invalid Problems domain");
    }
    params.set("domain", canonical);
  }
  const qs = params.toString();
  return qs ? `${PATHS.PROBLEMS}?${qs}` : PATHS.PROBLEMS;
}

/** GET /services/problems — Admin live design problems with optional filters. */
export async function listDesignProblems(
  fixtureOrFilter?: string | null | ProblemsFilter,
  severity?: string | null,
  domain?: string | null,
): Promise<DesignProblem[]> {
  return unwrapDesignProblems(await get<unknown>(problemsListUrl(fixtureOrFilter, severity, domain)));
}
