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
 * Deep-link builder for the chrome-less Active Assembly window.
 *
 * <p>Server entry stays on the query contract
 * {@code /cm/app/spa.jsp?entry=assembly&contentId=&templateId=}. The SPA
 * rewrites that to {@code /cm/app/assembly?…}.</p>
 */

import { withCmsContextPrefix } from "../api/paths";

export const ASSEMBLY_WINDOW_FEATURES =
  "popup=yes,width=1280,height=900,scrollbars=yes,resizable=yes";

/** Re-export so existing assembly/editor callers stay unchanged. */
export { withCmsContextPrefix };

export function parsePositiveInt(raw: string | null | undefined): number | null {
  if (raw == null || !String(raw).trim()) {
    return null;
  }
  const n = Number(String(raw).trim());
  return Number.isFinite(n) && n > 0 ? Math.trunc(n) : null;
}

/**
 * Named-window URL for Explorer Active Assembly. {@code templateId} is
 * optional — the host loads {@code isAA} page/snippet templates when omitted.
 */
export function buildAssemblyHostUrl(
  contentId: number,
  templateId?: number | null,
): string {
  const q = new URLSearchParams();
  q.set("entry", "assembly");
  q.set("contentId", String(contentId));
  if (templateId != null && templateId > 0) {
    q.set("templateId", String(templateId));
  }
  return withCmsContextPrefix(`/cm/app/spa.jsp?${q.toString()}`);
}

/**
 * SPA path URL that opens the Design Page Templates section focused on
 * one pagemanagement template (the create-from-page "open template"
 * landing, #9802). The Design route seeds its page-template focus from
 * the {@code templateId} query value when present: duplicate checking
 * on the server is site-scoped, so a same-named template can exist
 * under another site and a name alone can select the wrong template.
 * The name is carried for display/legacy fallback only.
 */
export function buildDesignPageTemplateUrl(
  templateName: string,
  templateId?: string | number | null,
): string {
  const q = new URLSearchParams();
  const name = (templateName ?? "").trim();
  if (name) {
    q.set("templateName", name);
  }
  const id = templateId == null ? "" : String(templateId).trim();
  if (id) {
    q.set("templateId", id);
  }
  return withCmsContextPrefix(`/cm/app/design/page-templates?${q.toString()}`);
}

export function assemblyWindowName(contentId: number): string {
  return `percAssembly_${contentId}`;
}

/**
 * Named-window URL for the React Assembly Compare view. Same query contract
 * as the assembly host ({@code entry=assembly}) with {@code mode=compare} and
 * the two revisions. Legacy {@code cm/app/compare.jsp} redirects here.
 */
export function buildAssemblyCompareUrl(
  contentId: number,
  rev1?: number | null,
  rev2?: number | null,
  templateId?: number | null,
): string {
  const q = new URLSearchParams();
  q.set("entry", "assembly");
  q.set("mode", "compare");
  q.set("contentId", String(contentId));
  if (rev1 != null && rev1 > 0) {
    q.set("rev1", String(rev1));
  }
  if (rev2 != null && rev2 > 0) {
    q.set("rev2", String(rev2));
  }
  if (templateId != null && templateId > 0) {
    q.set("templateId", String(templateId));
  }
  return withCmsContextPrefix(`/cm/app/spa.jsp?${q.toString()}`);
}

export function assemblyCompareWindowName(contentId: number): string {
  return `percAssemblyCompare_${contentId}`;
}
