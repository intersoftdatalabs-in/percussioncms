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

import type { DeveloperSection } from "../app/deepLinks/allowlists";
import { DEV_MSG } from "./messages";

/**
 * Developer shell domain grouping (#7498, parent #1690).
 *
 * Backend design objects cluster as content / assembly / ui / security /
 * system (workbench-functional-inventory §17); the flat tab strip hides that
 * structure. Domains are a pure view-model over {@link DeveloperSection} —
 * deep links, section slugs, and catalog testids are unchanged.
 */

/** Stable domain id for the left domain tree. */
export type DeveloperDomainId =
  | "content"
  | "assembly"
  | "ui"
  | "security"
  | "system"
  | "pipelines";

export interface DeveloperDomain {
  id: DeveloperDomainId;
  /** i18n label key — resolved via DEV_MSG so TMX stays the single source. */
  label: string;
  sections: DeveloperSection[];
}

/** Section → domain membership; every DEVELOPER_SECTIONS entry appears once. */
const DOMAIN_MEMBERSHIP: Record<DeveloperDomainId, DeveloperSection[]> = {
  content: [
    "content-types",
    "shared-fields",
    "keywords",
    "item-filters",
    "searches",
    "views",
    "relationship-types",
    "system-def",
  ],
  assembly: [
    "templates",
    "slots",
    "display-formats",
    "action-menus",
    "ce-controls",
  ],
  ui: ["locales", "sites", "communities", "community-visibility"],
  security: ["roles", "api-keys"],
  system: [
    "server-configs",
    "application-files",
    "file-explorer",
    "database-explorer",
    "problems",
    "object-sorter",
    "extensions",
    "workflows",
    "preferences",
  ],
  pipelines: ["pipelines"],
};

const DOMAIN_LABEL_KEY: Record<DeveloperDomainId, string> = {
  content: "DOMAIN_CONTENT",
  assembly: "DOMAIN_ASSEMBLY",
  ui: "DOMAIN_UI",
  security: "DOMAIN_SECURITY",
  system: "DOMAIN_SYSTEM",
  pipelines: "DOMAIN_PIPELINES",
};

/** Ordered domains for the left tree. */
export const DEVELOPER_DOMAINS: DeveloperDomainId[] = [
  "content",
  "assembly",
  "ui",
  "security",
  "system",
  "pipelines",
];

/** Resolve the display label for a domain through the TMX catalog. */
export function domainLabel(id: DeveloperDomainId): string {
  const key = DOMAIN_LABEL_KEY[id];
  const viaProxy = (DEV_MSG as unknown as Record<string, string>)[key];
  return viaProxy ?? key;
}

/** Sections belonging to a domain, in catalog order. */
export function domainSections(id: DeveloperDomainId): DeveloperSection[] {
  return [...DOMAIN_MEMBERSHIP[id]];
}

/** Inverse lookup: which domain owns a section. */
export function domainOf(section: DeveloperSection): DeveloperDomainId {
  for (const id of DEVELOPER_DOMAINS) {
    if ((DOMAIN_MEMBERSHIP[id] as readonly string[]).includes(section)) {
      return id;
    }
  }
  return "system";
}

/** Full domain view-models (label resolved) for tree rendering. */
export function developerDomains(): DeveloperDomain[] {
  return DEVELOPER_DOMAINS.map((id) => ({
    id,
    label: domainLabel(id),
    sections: domainSections(id),
  }));
}

/**
 * Per-domain search filter (reuses the #5995 catalog-filter pattern at tree
 * scope): matches against the section slug and its display label.
 */
export function filterDomainSections(
  sections: DeveloperSection[],
  labels: Record<DeveloperSection, string>,
  query: string,
): DeveloperSection[] {
  const q = query.trim().toLowerCase();
  if (!q) {
    return [...sections];
  }
  return sections.filter(
    (s) =>
      s.toLowerCase().includes(q) ||
      (labels[s] ?? "").toLowerCase().includes(q),
  );
}
