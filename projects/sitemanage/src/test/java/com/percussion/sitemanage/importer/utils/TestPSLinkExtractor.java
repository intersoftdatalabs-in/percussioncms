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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package com.percussion.sitemanage.importer.utils;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.sitemanage.importer.IPSSiteImportLogger.PSLogObjectType;
import com.percussion.sitemanage.importer.PSSiteImportLogger;
import org.jsoup.Jsoup;
import org.jsoup.nodes.Document;
import org.junit.jupiter.api.Test;

/**
 * Hermetic unit tests for {@link PSLinkExtractor} (issue #9200).
 *
 * <p>This file was previously a a disabled migration stub placeholder. All
 * fixtures are parsed locally with a fixed base URI and every anchor carries visible text (or an
 * image uses a relative {@code src}), so {@code PSLinkExtractor.getLinkText} never needs to fetch
 * a remote page: anchors return early on their title/text, and the relative image source fails
 * JSoup's URL parse locally and falls back to the file-name-derived text.
 */
class TestPSLinkExtractor {

  private static final String BASE_URI = "http://example.com/";
  private static final String SITE_URL = "http://example.com";

  @Test
  void getLinksForDocumentKeepsOnlySameRootNonFragmentLinks() {
    Document doc =
        Jsoup.parse(
            "<html><body>"
                + "<a href=\"/about\">About Us</a>"
                + "<a href=\"/docs/guide.html\">Guide</a>"
                + "<a href=\"http://other.example.org/page\">External</a>"
                + "<a href=\"#section\">Fragment</a>"
                + "<a href=\"http://example.com/\">Root</a>"
                + "</body></html>",
            BASE_URI);
    var logger = new PSSiteImportLogger(PSLogObjectType.SITE);

    var links = PSLinkExtractor.getLinksForDocument(doc, logger, null, SITE_URL);

    assertEquals(2, links.size());
    assertEquals("http://example.com/about", links.get(0).getAbsoluteLink());
    assertEquals("About Us", links.get(0).getLinkText());
    assertEquals("about", links.get(0).getPageName());
    assertEquals("http://example.com/docs/guide.html", links.get(1).getAbsoluteLink());
    assertEquals("Guide", links.get(1).getLinkText());
    assertEquals("guide.html", links.get(1).getPageName());
    assertEquals("/docs/", links.get(1).getLinkPath());
  }

  @Test
  void getLinksForDocumentRewritesHrefToRelativePathWithFileName() {
    Document doc =
        Jsoup.parse(
            "<html><body><a href=\"/docs/guide.html\">Guide</a></body></html>", BASE_URI);
    var logger = new PSSiteImportLogger(PSLogObjectType.SITE);

    var links = PSLinkExtractor.getLinksForDocument(doc, logger, null, SITE_URL);

    assertEquals(1, links.size());
    assertEquals("/docs/guide.html", links.get(0).getElement().attr("href"));
  }

  @Test
  void getLinksForDocumentPrefersTitleAttributeOverLinkText() {
    Document doc =
        Jsoup.parse(
            "<html><body><a href=\"/docs/guide.html\" title=\"Guide Title\">Guide</a></body></html>",
            BASE_URI);
    var logger = new PSSiteImportLogger(PSLogObjectType.SITE);

    var links = PSLinkExtractor.getLinksForDocument(doc, logger, null, SITE_URL);

    assertEquals(1, links.size());
    assertEquals("Guide Title", links.get(0).getLinkText());
  }

  @Test
  void getLinksForDocumentUsesQueryStringTokenForTextlessQueryLinks() {
    Document doc =
        Jsoup.parse("<html><body><a href=\"/search?q=percussion\"></a></body></html>", BASE_URI);
    var logger = new PSSiteImportLogger(PSLogObjectType.SITE);

    var links = PSLinkExtractor.getLinksForDocument(doc, logger, null, SITE_URL);

    assertEquals(1, links.size());
    assertEquals(PSLinkExtractor.QUERY_STRING_LINK_TEXT_TOKEN, links.get(0).getLinkText());
  }

  @Test
  void getImagesForDocumentExtractsRelativeImageSources() {
    Document doc =
        Jsoup.parse(
            "<html><body>"
                + "<img src=\"images/photo.png\">"
                + "<img src=\"/assets/banner.jpg\">"
                + "</body></html>",
            BASE_URI);
    var logger = new PSSiteImportLogger(PSLogObjectType.SITE);

    var images = PSLinkExtractor.getImagesForDocument(doc, logger);

    assertEquals(2, images.size());
    // Relative sources cannot be fetched by JSoup, so the link text falls back to the
    // file name with its extension stripped.
    assertEquals("photo", images.get(0).getLinkText());
    assertEquals("banner", images.get(1).getLinkText());
    assertEquals("img", images.get(0).getElement().tagName());
  }

  @Test
  void hasTrailingSlashHandlesEmptyAndSlashTerminatedStrings() {
    assertFalse(PSLinkExtractor.hasTrailingSlash(""));
    assertFalse(PSLinkExtractor.hasTrailingSlash("docs/guide.html"));
    assertTrue(PSLinkExtractor.hasTrailingSlash("docs/"));
  }
}
