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

import { templateAssemblerShortId } from "../developer/templateAssembler";

/**
 * Short assembler ids that mark a template as legacy-backed for Design-UI
 * deprecation surfacing (parent #2626 shim-6, issue #7611).
 *
 * <p>Only the compatibility XSL path qualifies. Modern text assemblers
 * (HTML-first, Markdown, Velocity), purpose assemblers (Page, Binary,
 * Dispatch, Database), and unknown custom extensions are not legacy-backed:
 * the banner must not fire for templates that are already on a supported
 * path or that the catalog cannot classify.
 */
export const LEGACY_BACKED_ASSEMBLER_IDS: readonly string[] = [
  "legacyAssembler",
];

/**
 * Runbook pointers surfaced by the legacy-backed banner. The Design SPA
 * cannot deep-link the product-docs site, so the banner names the stable
 * page ids / titles the operator opens in help.
 */
export const LEGACY_RUNBOOK_PAGE_ID = "admin-legacy-definition-xml-upgrade-path";
export const LEGACY_RUNBOOK_PAGE_TITLE = "Legacy definition XML upgrade path";
export const LEGACY_XSL_PAGE_ID = "admin-xsl-legacy-assembler";
export const LEGACY_XSL_PAGE_TITLE = "XSL and legacyAssembler support";

/**
 * True when a raw template-detail assembler value resolves to a
 * legacy-backed assembler. Blank, missing, non-string, and non-legacy
 * values yield {@code false}.
 */
export function isLegacyBackedAssembler(raw: unknown): boolean {
  const shortId = templateAssemblerShortId(raw);
  if (shortId == null) {
    return false;
  }
  return (LEGACY_BACKED_ASSEMBLER_IDS as readonly string[]).includes(shortId);
}

/**
 * True when a template detail is legacy-backed (deprecation banner applies).
 * Nullish details yield {@code false} so the banner never fires before the
 * editor load completes.
 */
export function isLegacyBackedTemplate(
  detail: { assembler?: string } | null | undefined,
): boolean {
  if (detail == null) {
    return false;
  }
  return isLegacyBackedAssembler(detail.assembler);
}
