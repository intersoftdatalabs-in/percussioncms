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
package com.percussion.webui.util;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Preserves template selection when the retired {@code editTemplate} bridge routes to the SPA
 * Design shell (#8074).
 *
 * <p>Legacy template-editor bookmarks carry selection two ways: a direct {@code templateId} query
 * param, or the {@code memento} JSON produced by {@code PercNavigationManager.buildParams} ( {@code
 * {"templateName":…, "templateId":…, "pageId":…, "view":…, "tabId":…}} — see {@code
 * PercSiteTemplatesWidget.editTemplate}). Without translation, {@code ?view=editTemplate} lands on
 * an unselected Design template library.
 *
 * <p>The allowlist mirrors the SPA query contract ({@code normalizeId} in {@code
 * app/deepLinks/allowlists.ts}): {@code [A-Za-z0-9_-]{1,128}}. {@code pageId}/{@code view} are
 * legacy-catalog concepts (page variant inside the template's catalog view) with no slice-1 Design
 * shell equivalent and are intentionally dropped — the shell opens the template itself.
 */
public final class PSDesignDeepLink {

  /** SPA template-id charset: mirrors TS {@code normalizeId}. */
  private static final Pattern ID_TOKEN = Pattern.compile("^[A-Za-z0-9_-]{1,128}$");

  /**
   * Tolerant {@code "templateId"} member extractor for legacy memento JSON. Values are numeric CMS
   * ids from {@code JSON.stringify}, but quoted strings are accepted too; anything else must pass
   * {@link #parseTemplateId}.
   */
  private static final Pattern MEMENTO_TEMPLATE_ID =
      Pattern.compile("\"templateId\"\\s*:\\s*(?:\"([^\"]{1,256})\"|(\\d{1,32}))");

  private PSDesignDeepLink() {}

  /**
   * Allowlist a raw template id.
   *
   * @param raw may be null
   * @return trimmed id, or {@code null} when missing/invalid
   */
  public static String parseTemplateId(String raw) {
    if (raw == null) {
      return null;
    }
    String s = raw.trim();
    if (s.isEmpty() || "null".equalsIgnoreCase(s)) {
      return null;
    }
    return ID_TOKEN.matcher(s).matches() ? s : null;
  }

  /**
   * Extract the template id from a legacy memento JSON document.
   *
   * @param mementoJson {@code JSON.stringify} of the navigation memento; may be null
   * @return allowlisted template id, or {@code null} when absent/invalid
   */
  public static String parseMementoTemplateId(String mementoJson) {
    if (mementoJson == null || mementoJson.isEmpty()) {
      return null;
    }
    Matcher m = MEMENTO_TEMPLATE_ID.matcher(mementoJson);
    if (!m.find()) {
      return null;
    }
    String quoted = m.group(1);
    if (quoted != null) {
      return parseTemplateId(quoted);
    }
    return parseTemplateId(m.group(2));
  }

  /**
   * Resolve the Design template selection for a retired {@code editTemplate} bridge request.
   * Explicit params win over the memento document.
   *
   * @param templateIdParam direct {@code templateId} param; may be null
   * @param idParam legacy {@code id} param; may be null
   * @param mementoJson legacy {@code memento} JSON; may be null
   * @return allowlisted template id, or {@code null} when nothing usable was supplied
   */
  public static String resolveDesignTemplateId(
      String templateIdParam, String idParam, String mementoJson) {
    String direct = parseTemplateId(templateIdParam);
    if (direct != null) {
      return direct;
    }
    String legacy = parseTemplateId(idParam);
    if (legacy != null) {
      return legacy;
    }
    return parseMementoTemplateId(mementoJson);
  }
}
