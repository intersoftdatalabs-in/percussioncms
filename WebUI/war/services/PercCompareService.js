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
 * Explorer revision compare — opens the React Assembly Compare view.
 *
 * <p>Issue #8117 retired {@code cm/app/compare.jsp} and its htmldiff window.
 * Compare is now the React Assembly route
 * ({@code spa.jsp?entry=assembly&mode=compare}), which loads the revision
 * list, template list, field/slot diff, and both assembler renders from
 * {@code GET /services/assembly/revision-compare}.</p>
 */

(function ($) {
  $.percCompareServiceInstance = null;
  var params = null;
  $.PercCompareService = function () {
    if ($.percCompareServiceInstance == null) {
      $.percCompareServiceInstance = PercCompareService();
    }
    return $.percCompareServiceInstance;
  };

  class CompareParams {
    constructor() {
      this.revision1 = null;
      this.revision2 = null;
      this.allRevisions = null;
      this.itemId = null;
      this.title = null;
      this.siteId = null;
      this.folderId = null;
      this.compareWindow = null;
      this.assemblerRenderer = false;
      this.templates = null;
      this.selectedTemplate = null;
      this.openNewWindow = true;
    }
  }

  function PercCompareService() {
    var params = new CompareParams();

    return {
      openComparisonWindow: openComparisonWindow,
      params: params,
      buildCompareUrl: buildCompareUrl,
    };

    /** React Assembly Compare deep link; legacy query params are not used. */
    function buildCompareUrl() {
      var contentId = trailingContentId(params.itemId);
      var url =
        "/cm/app/spa.jsp?entry=assembly&mode=compare&contentId=" +
        encodeURIComponent(contentId);
      if (params.revision1) {
        url += "&rev1=" + encodeURIComponent(params.revision1);
      }
      if (params.revision2) {
        url += "&rev2=" + encodeURIComponent(params.revision2);
      }
      if (params.assemblerRenderer && params.selectedTemplate) {
        url += "&templateId=" + encodeURIComponent(params.selectedTemplate);
      }
      return url;
    }

    /**
     * Legacy callers pass a content GUID (for example 16777215-101-505); the
     * React route takes the numeric content id from the trailing segment.
     */
    function trailingContentId(itemId) {
      var raw = String(itemId == null ? "" : itemId).trim();
      var match = raw.match(/([0-9]+)$/);
      return match ? match[1] : "";
    }

    function openComparisonWindow() {
      params.compareWindow = window.open(buildCompareUrl());
    }
  }
})(jQuery);
