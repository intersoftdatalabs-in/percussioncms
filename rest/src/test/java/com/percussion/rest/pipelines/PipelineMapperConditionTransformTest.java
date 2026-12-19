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

package com.percussion.rest.pipelines;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

/**
 * MAP-04/MAP-05 wire shape: per-mapping condition + safe built-in transform/args validate at the
 * REST layer (parent #1690).
 */
@DisplayName("PipelineMapper condition/transform validation")
class PipelineMapperConditionTransformTest {

  private static PipelineMapperEntry row() {
    PipelineMapperEntry row = new PipelineMapperEntry();
    row.setDocumentField("itemSku");
    row.setBackend("sku");
    row.setBackendKind("COLUMN");
    return row;
  }

  private static PipelineMapper bodyWith(PipelineMapperEntry row) {
    PipelineMapper body = new PipelineMapper();
    body.setMappings(List.of(row));
    return body;
  }

  @Test
  @DisplayName("valid condition + transform with args passes")
  void validConditionTransform_passes() {
    PipelineMapperEntry row = row();
    row.setCondition("qty > 5");
    row.setTransform("prefix");
    row.setTransformArgs(List.of("PRE-"));
    bodyWith(row).requireWriteFields();
  }

  @Test
  @DisplayName("blank condition/transform passes (identity, always apply)")
  void blankConditionTransform_passes() {
    PipelineMapperEntry row = row();
    row.setCondition(" ");
    row.setTransform("identity");
    row.setTransformArgs(List.of());
    bodyWith(row).requireWriteFields();
  }

  @Test
  @DisplayName("malformed condition is a 400-class error naming the row")
  void malformedCondition_fails() {
    PipelineMapperEntry row = row();
    row.setCondition("qty >> 5");
    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> bodyWith(row).requireWriteFields());
    assertTrue(ex.getMessage().contains("Mapping row 1"), ex.getMessage());
    assertTrue(ex.getMessage().contains("condition"), ex.getMessage());
  }

  @Test
  @DisplayName("unknown transform is rejected fail-closed")
  void unknownTransform_fails() {
    PipelineMapperEntry row = row();
    row.setTransform("runAnything");
    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> bodyWith(row).requireWriteFields());
    assertTrue(ex.getMessage().contains("Mapping row 1"), ex.getMessage());
  }

  @Test
  @DisplayName("transform argument-count mismatches are rejected")
  void transformArgMismatch_fails() {
    PipelineMapperEntry missing = row();
    missing.setTransform("default");
    missing.setTransformArgs(List.of());
    assertThrows(
        IllegalArgumentException.class, () -> bodyWith(missing).requireWriteFields());

    PipelineMapperEntry extra = row();
    extra.setTransform("upper");
    extra.setTransformArgs(List.of("x"));
    assertThrows(IllegalArgumentException.class, () -> bodyWith(extra).requireWriteFields());

    PipelineMapperEntry replaceShort = row();
    replaceShort.setTransform("replace");
    replaceShort.setTransformArgs(List.of("only-one"));
    assertThrows(
        IllegalArgumentException.class, () -> bodyWith(replaceShort).requireWriteFields());
  }

  @Test
  @DisplayName("argument-driven transforms and Value-system operands pass (#8551)")
  void argumentDrivenTransformsAndValueOperands_pass() {
    PipelineMapperEntry row = row();
    row.setTransform("multiply");
    row.setTransformArgs(List.of("field:qty", "field:price"));
    bodyWith(row).requireWriteFields();

    PipelineMapperEntry concat = row();
    concat.setTransform("concat");
    concat.setTransformArgs(
        List.of("field:sku", "literal:-", "param:code", "user:name", "cms:CONTENTSTATUS.STATEID"));
    bodyWith(concat).requireWriteFields();

    PipelineMapperEntry divide = row();
    divide.setTransform("divide");
    divide.setTransformArgs(List.of("param:total", "param:count"));
    bodyWith(divide).requireWriteFields();
  }

  @Test
  @DisplayName("malformed Value-system operand tokens are rejected (#8551)")
  void malformedValueSystemOperands_fail() {
    PipelineMapperEntry emptyOperand = row();
    emptyOperand.setTransform("concat");
    emptyOperand.setTransformArgs(List.of("field:"));
    assertThrows(
        IllegalArgumentException.class, () -> bodyWith(emptyOperand).requireWriteFields());

    PipelineMapperEntry badCms = row();
    badCms.setTransform("concat");
    badCms.setTransformArgs(List.of("cms:BOGUS.COLUMN"));
    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class, () -> bodyWith(badCms).requireWriteFields());
    assertTrue(ex.getMessage().contains("CMS"), ex.getMessage());

    PipelineMapperEntry badArity = row();
    badArity.setTransform("multiply");
    badArity.setTransformArgs(List.of("field:qty"));
    assertThrows(
        IllegalArgumentException.class, () -> bodyWith(badArity).requireWriteFields());
  }

  @Test
  @DisplayName("wrapped JSON carries condition/transform/args in order")
  void wrappedJson_roundTrips() throws Exception {
    ObjectMapper mapper =
        JsonMapper.builder()
            .enable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
            .enable(DeserializationFeature.UNWRAP_ROOT_VALUE)
            .build();
    String json =
        "{\"PipelineMapper\":{\"allowEmptyDocReturn\":false,\"mappings\":[{\"documentField\":\"premiumSku\",\"backend\":\"sku\",\"backendKind\":\"COLUMN\",\"condition\":\"qty > 5\",\"transform\":\"prefix\",\"transformArgs\":[\"PRE-\"]}]}}";

    PipelineMapper body = mapper.readValue(json, PipelineMapper.class);

    assertEquals(1, body.getMappings().size());
    PipelineMapperEntry row = body.getMappings().get(0);
    assertEquals("premiumSku", row.getDocumentField());
    assertEquals("qty > 5", row.getCondition());
    assertEquals("prefix", row.getTransform());
    assertEquals(List.of("PRE-"), row.getTransformArgs());
    body.requireWriteFields();
  }
}
