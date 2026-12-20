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

package com.percussion.services.pipeline.model;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** Value semantics for {@link PipelineExecuteRequest} request fields and trusted context. */
@DisplayName("PipelineExecuteRequest equals/hashCode")
class PipelineExecuteRequestTest {

  @Test
  @DisplayName("equals compares request fields and trusted context (#8498)")
  void equals_comparesAllFields() {
    PipelineExecuteRequest base = sample();
    assertEquals(base, sample());
    assertEquals(base.hashCode(), sample().hashCode());

    PipelineExecuteRequest otherOperation = sample();
    otherOperation.setOperation(PipelineExecuteRequest.OP_INSERT);
    assertNotEquals(base, otherOperation);

    PipelineExecuteRequest otherParams = sample();
    otherParams.setParams(Map.of("TYPE", "other"));
    assertNotEquals(base, otherParams);

    PipelineExecuteRequest otherPageSize = sample();
    otherPageSize.setPageSize(20);
    assertNotEquals(base, otherPageSize);

    PipelineExecuteRequest otherHeaders = sample();
    otherHeaders.setHeaders(Map.of("X-Test", "1"));
    assertNotEquals(base, otherHeaders);

    PipelineExecuteRequest otherTls = sample();
    otherTls.setTlsKeyBits(256);
    assertNotEquals(base, otherTls);
  }

  private static PipelineExecuteRequest sample() {
    PipelineExecuteRequest req = new PipelineExecuteRequest();
    req.setOperation(PipelineExecuteRequest.OP_UPDATE);
    req.setParams(Map.of("TYPE", "workflow"));
    req.setRows(List.of(Map.of("TYPE", "workflow", "NAME", "wf1")));
    req.setKeyColumns(List.of("TYPE", "NAME"));
    req.setRequestExtension(".html");
    req.setAccept("text/html");
    req.setPage(1);
    req.setPageSize(10);
    req.setUserContext(Map.of("name", "bob"));
    req.setHeaders(Map.of());
    req.setCookies(Map.of());
    req.setCmsItemStatus(Map.of());
    req.setSecureTransport(true);
    req.setTlsKeyBits(128);
    return req;
  }
}
