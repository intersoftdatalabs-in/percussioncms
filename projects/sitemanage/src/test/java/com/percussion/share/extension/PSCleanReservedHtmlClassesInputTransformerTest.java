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
package com.percussion.share.extension;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.extension.PSParameterMismatchException;
import com.percussion.server.IPSRequestContext;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

/**
 * Behavioral tests for {@link PSCleanReservedHtmlClassesInputTransformer} (restored #9326 from a
 * disabled placeholder): reserved class stripping, empty-iframe placeholder text and request
 * parameter handling.
 */
class PSCleanReservedHtmlClassesInputTransformerTest {

  private final PSCleanReservedHtmlClassesInputTransformer transformer =
      new PSCleanReservedHtmlClassesInputTransformer();

  @Test
  void processContentRemovesReservedClassesAndKeepsOtherClasses() throws Exception {
    String input =
        "<div class=\"keep-me perc-widget\"><span class=\"perc-region another\">x</span></div>";

    String result = transformer.processContent(input);

    assertFalse(result.contains("perc-widget"));
    assertFalse(result.contains("perc-region"));
    assertTrue(result.contains("keep-me"));
    assertTrue(result.contains("another"));
    assertTrue(result.contains(">x<"));
  }

  @Test
  void processContentReturnsOriginalWhenNothingChanges() throws Exception {
    String input = "<div class=\"keep-me\">hello <b>world</b></div>";

    assertEquals(input, transformer.processContent(input));
  }

  @Test
  void processContentAddsPlaceholderTextToEmptyIframe() throws Exception {
    String result = transformer.processContent("<iframe src=\"sample.html\"></iframe>");

    assertTrue(result.contains(PSCleanReservedHtmlClassesInputTransformer.EMPTY_IFRAME_TEXT));
  }

  @Test
  void processContentKeepsNonEmptyIframeText() throws Exception {
    String input = "<iframe src=\"sample.html\">fallback text</iframe>";

    assertEquals(input, transformer.processContent(input));
  }

  @Test
  void preProcessRequestReplacesParameterWithCleanedContent() throws Exception {
    IPSRequestContext request = mock(IPSRequestContext.class);
    when(request.getParameter("html"))
        .thenReturn("<div class=\"perc-widget\">body</div>");

    transformer.preProcessRequest(new Object[] {"html"}, request);

    ArgumentCaptor<String> captor = ArgumentCaptor.forClass(String.class);
    verify(request).setParameter(eq("html"), captor.capture());
    assertFalse(captor.getValue().contains("perc-widget"));
    assertTrue(captor.getValue().contains("body"));
  }

  @Test
  void preProcessRequestSkipsBlankParameterValue() throws Exception {
    IPSRequestContext request = mock(IPSRequestContext.class);
    when(request.getParameter("html")).thenReturn("   ");

    transformer.preProcessRequest(new Object[] {"html"}, request);

    verify(request, never()).setParameter(anyString(), anyString());
  }

  @Test
  void preProcessRequestRejectsMissingOrBlankFieldName() throws Exception {
    IPSRequestContext request = mock(IPSRequestContext.class);

    assertThrows(
        PSParameterMismatchException.class,
        () -> transformer.preProcessRequest(new Object[0], request));
    assertThrows(
        PSParameterMismatchException.class,
        () -> transformer.preProcessRequest(new Object[] {"  "}, request));
    assertThrows(
        PSParameterMismatchException.class,
        () -> transformer.preProcessRequest(new Object[] {null}, request));
  }
}
