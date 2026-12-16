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

import type { RestGuid, TemplateDetail } from "../api/developer/types";

/** Canonical wire values matching {@code IPSAssemblyTemplate} enums. */
export const TEMPLATE_TYPE_VALUES = ["Shared", "Local"] as const;
export const TEMPLATE_OUTPUT_FORMAT_VALUES = [
  "Snippet",
  "Page",
  "Binary",
  "Database",
  "Global",
] as const;
export const TEMPLATE_AA_TYPE_VALUES = ["Normal", "AutoIndex", "NonHtml"] as const;
export const TEMPLATE_PUBLISH_WHEN_VALUES = [
  "Unspecified",
  "Default",
  "Always",
  "Never",
] as const;
export const TEMPLATE_GLOBAL_USAGE_VALUES = [
  "None",
  "Default",
  "Defined",
  "Legacy",
] as const;

/** Template names: start with a letter; letters, digits, '.', '_' or '-'; no spaces. */
const TEMPLATE_NAME_RE = /^[A-Za-z][A-Za-z0-9._-]*$/;

/** True when the trimmed name matches the server {@code TemplateAdaptor.validateCreateName}. */
export function isValidTemplateName(raw: string | null | undefined): boolean {
  const name = (raw ?? "").trim();
  return TEMPLATE_NAME_RE.test(name);
}

/** Typed global template GUID string from a detail or Guid wire shape. */
export function globalTemplateValue(
  detail:
    | Pick<TemplateDetail, "globalTemplate">
    | { globalTemplate?: RestGuid | null }
    | null
    | undefined,
): string {
  const g = detail?.globalTemplate;
  if (!g) return "";
  const sv = (g.stringValue ?? "").trim();
  if (sv) return sv;
  if (g.uuid != null && g.uuid > 0) return `${g.hostId ?? 0}-4-${g.uuid}`;
  return "";
}

/** Options for a select: catalog values plus any out-of-catalog current value. */
export function enumOptions(
  values: readonly string[],
  current: string,
): string[] {
  const cur = (current ?? "").trim();
  if (cur && !values.includes(cur)) {
    return [cur, ...values];
  }
  return [...values];
}
