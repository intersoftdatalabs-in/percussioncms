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

package com.percussion.rest.pipelines;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.JacksonContextResolver;
import java.util.List;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

/**
 * Wire contract for the #8550 diagnostics/notifier-test DTOs under WRAP_ROOT_VALUE /
 * UNWRAP_ROOT_VALUE: the WebUI unwrappers consume the same root names.
 */
@Tag("UnitTest")
public class PipelineHttpDiagnosticsJsonTest {

  private final ObjectMapper diagMapper =
      new JacksonContextResolver().getContext(PipelineHttpDiagnostics.class);
  private final ObjectMapper testMapper =
      new JacksonContextResolver().getContext(PipelineNotifierTestResult.class);

  @Test
  public void diagnosticsRoundTripUnderRoot() {
    PipelineHttpDiagnostics diag = new PipelineHttpDiagnostics();
    diag.setConfigured(true);
    diag.setLoopbackOnly(false);
    diag.setAllowedHosts(List.of("erp.example", "10.0.0.0/8"));
    diag.setInvalidEntries(List.of("0.0.0.0/0"));
    diag.setEvaluatedTarget("https://erp.example/api");
    diag.setEvaluatedAllowed(true);
    diag.setEvaluatedReason("allow-listed by erp.example");

    String json = diagMapper.writeValueAsString(diag);
    assertTrue(json.contains("\"PipelineHttpDiagnostics\""), json);
    assertTrue(json.contains("\"allowedHosts\""), json);
    assertTrue(json.contains("\"evaluatedAllowed\""), json);

    PipelineHttpDiagnostics back = diagMapper.readValue(json, PipelineHttpDiagnostics.class);
    assertEquals(Boolean.TRUE, back.getConfigured());
    assertEquals(List.of("erp.example", "10.0.0.0/8"), back.getAllowedHosts());
    assertEquals(Boolean.TRUE, back.getEvaluatedAllowed());
  }

  @Test
  public void notifierTestResultRoundTripUnderRoot() {
    PipelineNotifierTestResult result = new PipelineNotifierTestResult();
    result.setStatus("failed");
    result.setAppName("myApp");
    result.setServer("127.0.0.1");
    result.setRecipientCount(1);
    result.setReason("connect refused");
    result.setTestedAt("2026-12-19T00:00:00Z");

    String json = testMapper.writeValueAsString(result);
    assertTrue(json.contains("\"PipelineNotifierTestResult\""), json);
    assertTrue(json.contains("\"failed\""), json);

    PipelineNotifierTestResult back = testMapper.readValue(json, PipelineNotifierTestResult.class);
    assertEquals("failed", back.getStatus());
    assertEquals(Integer.valueOf(1), back.getRecipientCount());
    assertEquals("connect refused", back.getReason());
  }
}
