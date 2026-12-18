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

package com.percussion.services.pipeline.http;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.pipeline.model.MapperStageIr;
import com.percussion.services.pipeline.model.MappingEntryIr;
import com.percussion.services.pipeline.model.PipelineResourceIr;
import com.percussion.services.pipeline.model.PipelineStagesIr;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** HTTP nested document projection + backend extraction (#8405, PDT-02/MAP-02). */
class PSPipelineHttpAdapterNestedJsonTest {

  private static MappingEntryIr mapping(String documentField, String backend) {
    MappingEntryIr entry = new MappingEntryIr();
    entry.setDocumentField(documentField);
    entry.setBackend(backend);
    return entry;
  }

  private static PipelineResourceIr resource(List<MappingEntryIr> mappings) {
    PipelineResourceIr res = new PipelineResourceIr();
    res.setName("items");
    PipelineStagesIr stages = new PipelineStagesIr();
    MapperStageIr mapper = new MapperStageIr();
    mapper.setPresent(true);
    mapper.setMappings(mappings);
    stages.setMapper(mapper);
    res.setStages(stages);
    return res;
  }

  @Test
  void parseRows_keepsNestedDocumentsStructured() throws Exception {
    List<Map<String, Object>> rows =
        PSPipelineHttpAdapter.parseRows(
            "[{\"sku\":\"BK-1\",\"address\":{\"city\":\"Austin\",\"zip\":\"78701\"}}]");
    assertEquals(1, rows.size());
    Object address = rows.get(0).get("address");
    assertTrue(address instanceof Map<?, ?>, String.valueOf(address));
    assertEquals("Austin", ((Map<?, ?>) address).get("city"));
  }

  @Test
  void mapRows_nestedBackendIntoNestedDocumentField() throws Exception {
    PipelineResourceIr res =
        resource(
            List.of(
                mapping("sku", "sku"),
                mapping("address/city", "address.city"),
                mapping("$.address.zip", "$.address.zip")));
    List<Map<String, Object>> raw =
        PSPipelineHttpAdapter.parseRows(
            "[{\"sku\":\"BK-1\",\"address\":{\"city\":\"Austin\",\"zip\":\"78701\"}}]");

    List<Map<String, Object>> out = PSPipelineHttpAdapter.mapRows(res, raw);

    assertEquals(1, out.size());
    assertEquals("BK-1", out.get(0).get("sku"));
    assertEquals(Map.of("city", "Austin", "zip", "78701"), out.get(0).get("address"));
  }

  @Test
  void mapRows_classicAtFieldKeepsLegacyFlatKeyAndFallback() throws Exception {
    // Classic link/@url mapping against a JSON document without a url key at top level:
    // legacy behavior falls back to the raw fetched rows (no nested regrouping).
    PipelineResourceIr res = resource(List.of(mapping("link/@url", "url")));
    List<Map<String, Object>> raw =
        PSPipelineHttpAdapter.parseRows("[{\"sku\":\"BK-1\"}]");
    List<Map<String, Object>> out = PSPipelineHttpAdapter.mapRows(res, raw);
    assertEquals(raw, out);
  }

  @Test
  void mapRows_flatFieldsRemainFlat() throws Exception {
    PipelineResourceIr res =
        resource(List.of(mapping("sku", "sku"), mapping("name", "name")));
    List<Map<String, Object>> raw =
        PSPipelineHttpAdapter.parseRows("[{\"sku\":\"BK-1\",\"name\":\"Book\"}]");
    List<Map<String, Object>> out = PSPipelineHttpAdapter.mapRows(res, raw);
    assertEquals(Map.of("sku", "BK-1", "name", "Book"), out.get(0));
  }
}
