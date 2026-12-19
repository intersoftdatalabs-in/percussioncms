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

package com.percussion.services.pipeline.http;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.server.PSServer;
import com.percussion.services.pipeline.PSPipelineIrException;
import com.percussion.util.PSProperties;
import java.lang.reflect.Field;
import java.net.URL;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Guard-clause behavior of {@link PSPipelineHttpUrl#requireSafe(String, String)} (#8608
 * behavior-preserving extraction pins): required/NUL/URI/scheme/userinfo checks fail closed with
 * label-aware messages before host allow-list evaluation.
 */
@DisplayName("Pipeline HTTP URL guard (requireSafe)")
class PSPipelineHttpUrlTest {

  private PSProperties previousProps;
  private Field propsField;

  @BeforeEach
  void setUp() throws Exception {
    propsField = PSServer.class.getDeclaredField("ms_serverProps");
    propsField.setAccessible(true);
    previousProps = (PSProperties) propsField.get(null);
    propsField.set(null, new PSProperties());
  }

  @AfterEach
  void restoreServerProps() throws Exception {
    if (propsField != null) {
      propsField.set(null, previousProps);
    }
  }

  @Test
  @DisplayName("missing URL reports default or trimmed label noun")
  void requireSafe_reportsMissingUrlWithLabel() {
    PSPipelineIrException defaultNoun =
        assertThrows(PSPipelineIrException.class, () -> PSPipelineHttpUrl.requireSafe("   ", null));
    assertEquals("HTTP URL is required", defaultNoun.getMessage());

    PSPipelineIrException blankLabel =
        assertThrows(PSPipelineIrException.class, () -> PSPipelineHttpUrl.requireSafe(null, "  "));
    assertEquals("HTTP URL is required", blankLabel.getMessage());

    PSPipelineIrException customLabel =
        assertThrows(
            PSPipelineIrException.class, () -> PSPipelineHttpUrl.requireSafe("", " Datasource "));
    assertEquals("Datasource is required", customLabel.getMessage());
  }

  @Test
  @DisplayName("NUL byte is rejected before URI parsing")
  void requireSafe_rejectsNulByte() {
    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineHttpUrl.requireSafe("http://127.0.0.1/a\0b", "Webhook URL"));
    assertEquals("Webhook URL must not contain NUL", ex.getMessage());
  }

  @Test
  @DisplayName("syntactically invalid URI and malformed authority are rejected")
  void requireSafe_rejectsInvalidUriAndMalformedUrl() {
    PSPipelineIrException uriError =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineHttpUrl.requireSafe("http://[::1", "Datasource URL"));
    assertTrue(uriError.getMessage().contains("is not a valid URL"), uriError.getMessage());

    PSPipelineIrException urlError =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineHttpUrl.requireSafe("http://host:notaport/x"));
    assertTrue(urlError.getMessage().contains("is not a valid URL"), urlError.getMessage());
  }

  @Test
  @DisplayName("missing scheme and non-http(s) schemes are rejected")
  void requireSafe_rejectsUnsupportedScheme() {
    PSPipelineIrException relative =
        assertThrows(
            PSPipelineIrException.class, () -> PSPipelineHttpUrl.requireSafe("127.0.0.1/a"));
    assertTrue(
        relative.getMessage().contains("must be http or https"), relative.getMessage());

    PSPipelineIrException ftp =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineHttpUrl.requireSafe("ftp://127.0.0.1/a"));
    assertTrue(ftp.getMessage().contains("must be http or https"), ftp.getMessage());
  }

  @Test
  @DisplayName("userinfo is rejected even for a loopback host")
  void requireSafe_rejectsUserInfoOnLoopback() {
    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineHttpUrl.requireSafe("http://user@127.0.0.1/items"));
    assertTrue(ex.getMessage().toLowerCase().contains("userinfo"), ex.getMessage());
  }

  @Test
  @DisplayName("trimmed loopback URLs pass validation")
  void requireSafe_acceptsLoopbackUrls() throws Exception {
    URL padded = PSPipelineHttpUrl.requireSafe("  http://127.0.0.1/pipeline-http-fixture  ");
    assertEquals("http", padded.getProtocol());
    assertEquals("127.0.0.1", padded.getHost());
    assertEquals("/pipeline-http-fixture", padded.getPath());

    URL labelled =
        PSPipelineHttpUrl.requireSafe("http://localhost:8080/items", "Datasource URL");
    assertEquals("localhost", labelled.getHost());
    assertEquals(8080, labelled.getPort());
  }
}
