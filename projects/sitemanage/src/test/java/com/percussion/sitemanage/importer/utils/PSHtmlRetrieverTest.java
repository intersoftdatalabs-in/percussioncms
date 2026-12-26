/*
 * Copyright 1999-2025 Percussion Software, Inc.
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
// REFACTORED: CP-JAVA11
package com.percussion.sitemanage.importer.utils;

import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.percussion.sitemanage.importer.IPSConnectivity;
import java.io.IOException;
import org.jsoup.Jsoup;
import org.jsoup.nodes.Document;
import org.junit.jupiter.api.Test;

/**
 * Hermetic unit tests for {@link PSHtmlRetriever} (issue #9200).
 *
 * <p>The previous version of this test was a disabled annotation because it fetched live documents
 * from {@code samples.percussion.com} over the network. {@code PSHtmlRetriever} only depends on
 * the {@link IPSConnectivity} seam, so the same three behaviors are now exercised with an
 * in-memory stub: a successful fetch returns the document, an "Unhandled content type"
 * {@link IOException} (the exception JSoup raises for non-HTML payloads) is converted to {@code
 * null}, and any other {@link IOException} propagates to the caller.
 */
class PSHtmlRetrieverTest {

  @Test
  void getHtmlDocumentReturnsDocumentFromConnectivity() throws Exception {
    Document expected =
        Jsoup.parse("<html><head><title>T</title></head><body>hi</body></html>", "http://127.0.0.1/");
    var retriever = new PSHtmlRetriever(new StubConnectivity(expected, null));

    Document actual = retriever.getHtmlDocument();

    assertNotNull(actual);
    assertSame(expected, actual);
  }

  @Test
  void getHtmlDocumentReturnsNullForUnhandledContentType() throws Exception {
    var retriever =
        new PSHtmlRetriever(
            new StubConnectivity(null, new IOException("Unhandled content type: image/png")));

    assertNull(retriever.getHtmlDocument());
  }

  @Test
  void getHtmlDocumentPropagatesOtherIoExceptions() {
    var failure = new IOException("HTTP status 404");
    var retriever = new PSHtmlRetriever(new StubConnectivity(null, failure));

    IOException thrown = assertThrows(IOException.class, retriever::getHtmlDocument);
    assertSame(failure, thrown);
  }

  @Test
  void constructorRejectsNullConnectivity() {
    assertThrows(NullPointerException.class, () -> new PSHtmlRetriever(null));
  }

  /** In-memory {@link IPSConnectivity} stub; no network access. */
  private static final class StubConnectivity implements IPSConnectivity {
    private final Document document;
    private final IOException failure;

    private StubConnectivity(Document document, IOException failure) {
      this.document = document;
      this.failure = failure;
    }

    @Override
    public Document get() throws IOException {
      if (failure != null) {
        throw failure;
      }
      return document;
    }

    @Override
    public int getResponseStatusCode() {
      return failure == null ? 200 : 404;
    }

    @Override
    public String getResponseUrl() {
      return "http://127.0.0.1/";
    }
  }
}
