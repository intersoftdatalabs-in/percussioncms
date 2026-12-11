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

import type React from "react";
import { isApiError } from "../api/client";
import { isValidContentTypeName } from "../api/developer/contentTypesApi";
import type { NamedObjectRef } from "../api/developer/types";
import { catalogColors } from "./catalogStyles";
import { DEV_MSG } from "./messages";

/** Canonical Percussion GUID shape: type-host-uuid (three numeric groups). */
export const PERC_GUID_RE = /^\d+-\d+-\d+$/;

export const detailInputStyle: React.CSSProperties = {
  padding: "8px",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  font: "inherit",
  width: "100%",
  boxSizing: "border-box",
};

export const detailSmallBtnStyle: React.CSSProperties = {
  background: "transparent",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  padding: "4px 10px",
  font: "inherit",
};

export const detailPrimaryBtnStyle: React.CSSProperties = {
  background: catalogColors.accent,
  color: "#fff",
  border: "none",
  borderRadius: "4px",
  padding: "8px 14px",
  font: "inherit",
};

export function isAllowedContentTypeInput(raw: string): boolean {
  return isValidContentTypeName(raw) || PERC_GUID_RE.test(raw);
}

export function hasContentTypeEntry(
  contentTypes: NamedObjectRef[],
  trimmed: string,
): boolean {
  const lower = trimmed.toLowerCase();
  return contentTypes.some(
    (r) =>
      r.guid?.stringValue === trimmed ||
      (r.name || "").toLowerCase() === lower,
  );
}

export function buildContentTypeRef(trimmed: string): NamedObjectRef {
  if (PERC_GUID_RE.test(trimmed)) {
    return { guid: { stringValue: trimmed }, name: trimmed, label: trimmed };
  }
  return { name: trimmed };
}

export function parseRoleNames(raw: string): string[] {
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function detailLoadErrorFallback(err: unknown): string {
  if (!isApiError(err)) {
    return DEV_MSG.WF_DETAIL_ERROR;
  }
  if (err.status === 404) {
    return DEV_MSG.WF_NOT_FOUND;
  }
  if (err.status === 403) {
    return DEV_MSG.WF_FORBIDDEN;
  }
  return DEV_MSG.WF_DETAIL_ERROR;
}

export function descriptionSaveErrorFallback(err: unknown): string {
  if (!isApiError(err)) {
    return DEV_MSG.WF_DETAIL_SAVE_ERROR;
  }
  if (err.status === 400) {
    return DEV_MSG.WF_DETAIL_NAME_MISMATCH;
  }
  if (err.status === 404) {
    return DEV_MSG.WF_DETAIL_ERROR;
  }
  if (err.status === 403) {
    return DEV_MSG.WF_FORBIDDEN;
  }
  return DEV_MSG.WF_DETAIL_SAVE_ERROR;
}

export function renameErrorFallback(err: unknown): string {
  if (!isApiError(err)) {
    return DEV_MSG.WF_RENAME_ERROR;
  }
  const byStatus: Record<number, string> = {
    409: DEV_MSG.WF_DUPLICATE,
    400: DEV_MSG.WF_INVALID_NAME,
    403: DEV_MSG.WF_RENAME_PACKAGED,
    404: DEV_MSG.WF_NOT_FOUND,
  };
  return byStatus[err.status] ?? DEV_MSG.WF_RENAME_ERROR;
}

export function workflowDeleteErrorFallback(err: unknown): string {
  if (!isApiError(err)) {
    return DEV_MSG.WF_DETAIL_DELETE_ERROR;
  }
  if (err.status === 404) {
    return DEV_MSG.WF_DETAIL_ERROR;
  }
  if (err.status === 403) {
    return DEV_MSG.WF_FORBIDDEN;
  }
  if (err.status === 409) {
    const raw = typeof err.body === "string" ? err.body : "";
    const msg = (raw || err.statusText || "").toLowerCase();
    return msg.includes("system")
      ? DEV_MSG.WF_DETAIL_DELETE_SYSTEM
      : DEV_MSG.WF_DETAIL_DELETE_HAS_ITEMS;
  }
  return DEV_MSG.WF_DETAIL_DELETE_ERROR;
}

export function stepSaveErrorFallback(err: unknown): string {
  if (!isApiError(err)) {
    return DEV_MSG.WF_STEP_ERROR;
  }
  if (err.status === 400) {
    return DEV_MSG.WF_STEP_INVALID;
  }
  if (err.status === 403) {
    const raw = typeof err.body === "string" ? err.body : "";
    const msg = (raw || err.statusText || "").toLowerCase();
    return msg.includes("packaged") || msg.includes("default")
      ? DEV_MSG.WF_STEP_PACKAGED
      : DEV_MSG.WF_STEP_FORBIDDEN;
  }
  return DEV_MSG.WF_STEP_ERROR;
}
