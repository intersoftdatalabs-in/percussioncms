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
 * Resolved-target preview for managed-link rows in the React Content Editor
 * (#8204, parent #4530).
 *
 * <p>A link field stores a content id, a hyphenated content GUID, or a
 * repository path. Paths already say where they point, so they render as-is.
 * Ids resolve through the same sitemanage inline render-link preview the
 * TipTap content picker uses ({@code fetchInlineRenderLink}), so the editor
 * shows the target title/URL the classic adv-link dialog showed instead of a
 * bare number. A failed resolve is silence, never an error: manual entry
 * stays valid.</p>
 */

import { fetchInlineRenderLink } from "../api/contentExplorer/renderLinkApi";

const CONTENT_ID = /^[0-9]{1,18}$/;
const CONTENT_GUID = /^[0-9]+-[0-9]+-[0-9]+$/;

/** Content id from a numeric id or the numeric tail of a content GUID. */
export function linkTargetContentId(value: string): string | null {
  const text = (value ?? "").trim();
  if (CONTENT_ID.test(text)) {
    return text;
  }
  if (CONTENT_GUID.test(text)) {
    return text.substring(text.lastIndexOf("-") + 1);
  }
  return null;
}

/**
 * Immediate preview text for a link value: the trimmed path/id, or
 * {@code null} for a blank value. Ids read better once resolved (see
 * {@link resolveLinkPreview}).
 */
export function linkPreviewText(value: string): string | null {
  const text = (value ?? "").trim();
  return text === "" ? null : text;
}

/**
 * Resolve a link value to display text. Paths return themselves; content ids
 * resolve to {@code title (url)} (or whichever the preview carries). Returns
 * {@code null} for a blank value or a failed/empty resolve.
 */
export async function resolveLinkPreview(
  value: string,
  fetchLink: typeof fetchInlineRenderLink = fetchInlineRenderLink,
): Promise<string | null> {
  const text = (value ?? "").trim();
  if (text === "") {
    return null;
  }
  const contentId = linkTargetContentId(text);
  if (contentId == null) {
    // A repository path is already the resolved target.
    return text;
  }
  try {
    const link = await fetchLink(contentId);
    const title = String(link?.title ?? "").trim();
    const url = String(link?.url ?? "").trim();
    if (title && url) {
      return `${title} (${url})`;
    }
    return title || url || null;
  } catch {
    return null;
  }
}
