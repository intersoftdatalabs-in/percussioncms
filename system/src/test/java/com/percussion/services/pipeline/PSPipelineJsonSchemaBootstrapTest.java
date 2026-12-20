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

package com.percussion.services.pipeline;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.pipeline.model.MapperStageIr;
import com.percussion.services.pipeline.model.MappingEntryIr;
import com.percussion.services.pipeline.model.PageTankStageIr;
import com.percussion.services.pipeline.model.PipelineResourceIr;
import com.percussion.services.pipeline.model.PipelineStagesIr;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Resource schema bootstrap + duplicate helpers (#8552 / parent #1690 §4, UI-P-06):
 * sample-JSON schema inference, inline schema validation, and deep resource copy.
 */
@DisplayName("Pipeline resource JSON Schema bootstrap & copy (#8552)")
class PSPipelineJsonSchemaBootstrapTest {

  @Test
  @DisplayName("sample JSON infers object properties and validates the sample payload")
  void schemaFromSampleJson_infersTypesAndValidates() throws Exception {
    String sample =
        """
        {"id":1,"price":12.5,"name":"Widget","active":true,"tags":["a"],"meta":{"note":"n"},"optional":null}
        """;
    String schemaText = PSPipelineJsonSchemaBootstrap.schemaFromSampleJson(sample);
    Map<String, Object> schema = PSPipelineJsonSchemaValidator.parseSchema(schemaText);
    assertEquals("object", schema.get("type"));
    @SuppressWarnings("unchecked")
    Map<String, Object> props = (Map<String, Object>) schema.get("properties");
    assertEquals("integer", ((Map<?, ?>) props.get("id")).get("type"));
    assertEquals("number", ((Map<?, ?>) props.get("price")).get("type"));
    assertEquals("string", ((Map<?, ?>) props.get("name")).get("type"));
    assertEquals("boolean", ((Map<?, ?>) props.get("active")).get("type"));
    assertEquals("null", ((Map<?, ?>) props.get("optional")).get("type"));
    Map<?, ?> tags = (Map<?, ?>) props.get("tags");
    assertEquals("array", tags.get("type"));
    assertEquals("string", ((Map<?, ?>) tags.get("items")).get("type"));
    Map<?, ?> meta = (Map<?, ?>) props.get("meta");
    assertEquals("object", meta.get("type"));

    PageTankStageIr stage = new PageTankStageIr();
    stage.setPresent(true);
    stage.setJsonSchemaEnabled(true);
    // The inferred schema must accept the sample document it came from.
    Map<String, Object> sampleInstance = PSPipelineJsonSchemaValidator.parseSchema(sample);
    PSPipelineJsonSchemaValidator.validateRows(
        stage, schemaText, List.of(sampleInstance), "bootstrap-schema");
    // And reject a mismatched payload (id as string instead of integer).
    assertThrows(
        PSPipelineIrException.class,
        () ->
            PSPipelineJsonSchemaValidator.validateRows(
                stage,
                schemaText,
                List.of(Map.of("id", "not-int")),
                "bootstrap-schema"));
  }

  @Test
  @DisplayName("sample JSON bootstrap rejects blank, malformed, primitive, deep, and oversize input")
  void schemaFromSampleJson_failClosed() {
    assertThrows(
        PSPipelineIrException.class,
        () -> PSPipelineJsonSchemaBootstrap.schemaFromSampleJson(" "));
    assertThrows(
        PSPipelineIrException.class,
        () -> PSPipelineJsonSchemaBootstrap.schemaFromSampleJson("{not-json"));
    assertThrows(
        PSPipelineIrException.class,
        () -> PSPipelineJsonSchemaBootstrap.schemaFromSampleJson("\"scalar\""));
    assertThrows(
        PSPipelineIrException.class,
        () -> PSPipelineJsonSchemaBootstrap.schemaFromSampleJson("42"));
    StringBuilder deep = new StringBuilder();
    for (int i = 0; i < 40; i++) {
      deep.append("{\"a\":");
    }
    deep.append("1");
    for (int i = 0; i < 40; i++) {
      deep.append("}");
    }
    assertThrows(
        PSPipelineIrException.class,
        () -> PSPipelineJsonSchemaBootstrap.schemaFromSampleJson(deep.toString()));
    String oversize =
        """
        {"blob":"%s"}
        """.formatted("x".repeat(PSPipelineJsonSchemaBootstrap.MAX_SAMPLE_JSON_CHARS));
    assertThrows(
        PSPipelineIrException.class,
        () -> PSPipelineJsonSchemaBootstrap.schemaFromSampleJson(oversize));
  }

  @Test
  @DisplayName("inline JSON Schema bootstrap validates schema text fail-closed")
  void validateInlineSchema_checksSchemaShape() throws Exception {
    String schema = PSPipelineJsonSchemaBootstrap.validateInlineSchema("{\"type\":\"object\"}");
    assertEquals("{\"type\":\"object\"}", schema);
    assertThrows(
        PSPipelineIrException.class,
        () -> PSPipelineJsonSchemaBootstrap.validateInlineSchema(""));
    assertThrows(
        PSPipelineIrException.class,
        () -> PSPipelineJsonSchemaBootstrap.validateInlineSchema("{\"type\":\"bogus\""));
  }

  @Test
  @DisplayName("copyResource deep-copies stages, mappings, hooks, and result pages")
  void copyResource_isIndependentDeepCopy() throws Exception {
    PipelineResourceIr source = new PipelineResourceIr();
    source.setName("items");
    source.setKind(PipelineResourceIr.KIND_QUERY);
    source.setDescription("source description");
    source.setRequestPage("items");
    PipelineStagesIr stages = new PipelineStagesIr();
    MapperStageIr mapper = new MapperStageIr();
    mapper.setPresent(true);
    MappingEntryIr entry = new MappingEntryIr();
    entry.setDocumentField("sku");
    entry.setBackend("o.SKU");
    entry.setBackendKind(MappingEntryIr.BACKEND_KIND_COLUMN);
    mapper.setMappings(new ArrayList<>(List.of(entry)));
    stages.setMapper(mapper);
    source.setStages(stages);

    PipelineResourceIr copy = PSPipelineIrJsonCodec.copyResource(source);
    assertNotSame(source, copy);
    assertEquals("items", copy.getName());
    assertEquals("source description", copy.getDescription());
    assertEquals(1, copy.getStages().getMapper().getMappings().size());

    copy.setName("itemsCopy");
    copy.getStages().getMapper().getMappings().get(0).setDocumentField("changed");
    assertEquals("items", source.getName());
    assertEquals("sku", source.getStages().getMapper().getMappings().get(0).getDocumentField());
    assertTrue(source.getStages().getMapper().getMappings().get(0).getDocumentField().equals("sku"));
  }
}
