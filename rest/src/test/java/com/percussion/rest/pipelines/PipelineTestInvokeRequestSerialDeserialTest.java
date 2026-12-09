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
import com.percussion.services.pipeline.model.PipelineExecuteResult;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

/**
 * Wire contract for {@link PipelineTestInvokeRequest} under WRAP_ROOT_VALUE / UNWRAP_ROOT_VALUE
 * (Slice C part 2, parent #1690). The DTO deliberately carries {@code @JsonRootName} instead of
 * {@code @XmlRootElement}: JAXB cannot bind the {@code List<Map>} rows shape, so the request
 * must stay with the Jackson provider (cell-proven 400 before the switch).
 */
@Tag("UnitTest")
public class PipelineTestInvokeRequestSerialDeserialTest {

  private final ObjectMapper mapper =
      new JacksonContextResolver().getContext(PipelineTestInvokeRequest.class);

  @Test
  public void serializesUnderPipelineTestInvokeRequestRoot() {
    PipelineTestInvokeRequest request = new PipelineTestInvokeRequest();
    request.setConfirm(Boolean.FALSE);
    String json = mapper.writeValueAsString(request);
    assertTrue(json.contains("\"PipelineTestInvokeRequest\""), "expected WRAP_ROOT_VALUE: " + json);
    assertTrue(json.contains("\"confirm\""), json);
  }

  @Test
  public void deserializesWrappedBodyWithMapRows() {
    // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #7495,
    // same as #7457) — JSON wire payload literal; backslashes are Java string
    // escapes, not an OS path.
    String json =
        "{\"PipelineTestInvokeRequest\":{\"params\":{\"TYPE\":\"workflow\"},\"rows\":[{\"TYPE\":\"workflow\",\"NAME\":\"wf1\"}],\"operation\":\"insert\",\"confirm\":true}}";
    PipelineTestInvokeRequest req = mapper.readValue(json, PipelineTestInvokeRequest.class);
    assertEquals(Map.of("TYPE", "workflow"), req.getParams());
    assertEquals(List.of(Map.of("TYPE", "workflow", "NAME", "wf1")), req.getRows());
    assertEquals("insert", req.getOperation());
    assertEquals(Boolean.TRUE, req.getConfirm());
  }

  @Test
  public void deserializesWrappedBodyWithPaging() {
    String json =
        "{\"PipelineTestInvokeRequest\":{\"params\":{},\"page\":2,\"pageSize\":10}}";
    PipelineTestInvokeRequest req = mapper.readValue(json, PipelineTestInvokeRequest.class);
    assertEquals(Integer.valueOf(2), req.getPage());
    assertEquals(Integer.valueOf(10), req.getPageSize());
    String out = mapper.writeValueAsString(req);
    assertTrue(out.contains("\"page\""), out);
    assertTrue(out.contains("\"pageSize\""), out);
  }

  @Test
  public void resultSerializesPagingMeta() {
    com.percussion.services.pipeline.model.PipelinePagingMeta paging =
        new com.percussion.services.pipeline.model.PipelinePagingMeta();
    paging.setPage(1);
    paging.setPageSize(10);
    paging.setTotalCount(25);
    paging.setTotalPages(3);
    paging.setFirst(1);
    paging.setNext(2);
    paging.setLast(3);
    paging.setPages(List.of(1, 2, 3));
    PipelineExecuteResult paged = new PipelineExecuteResult();
    paged.setOperation("query");
    paged.setPaging(paging);
    PipelineTestInvokeResult wrapped = new PipelineTestInvokeResult();
    wrapped.setResult(paged);
    ObjectMapper resultMapper =
        new JacksonContextResolver().getContext(PipelineTestInvokeResult.class);
    String json = resultMapper.writeValueAsString(wrapped);
    assertTrue(json.contains("\"paging\""), json);
    assertTrue(json.contains("\"totalCount\""), json);
  }

  @Test
  public void resultSerializesUnderTestInvokeResultRoot() {
    PipelineExecuteResult result = new PipelineExecuteResult();
    result.setOperation("http-query");
    result.setRows(List.of(Map.of("sku", "SKU-1")));
    PipelineTestInvokeResult out = new PipelineTestInvokeResult();
    out.setResult(result);
    out.setTraceUri("pipelines/app/lastTrace");
    ObjectMapper resultMapper =
        new JacksonContextResolver().getContext(PipelineTestInvokeResult.class);
    String json = resultMapper.writeValueAsString(out);
    assertTrue(
        json.contains("\"PipelineTestInvokeResult\""), "expected WRAP_ROOT_VALUE: " + json);
    assertTrue(json.contains("\"http-query\""), json);
    assertTrue(json.contains("\"SKU-1\""), json);
    assertTrue(json.contains("pipelines/app/lastTrace"), json);
  }
}
