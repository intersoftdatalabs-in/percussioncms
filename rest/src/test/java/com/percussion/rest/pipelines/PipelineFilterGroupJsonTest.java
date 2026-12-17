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

import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.SerializationFeature;
import tools.jackson.databind.json.JsonMapper;

/**
 * #8351: the {@code PipelineFilterGroup} wire shape carries expanded right-operand bindings
 * ({@code rightValues} for COLLECTION IN/NOT IN, {@code valueType} typed-literal coercion)
 * through the same WRAP/UNWRAP_ROOT_VALUE envelope the REST layer uses.
 */
@DisplayName("PipelineFilterGroup JSON expanded value bindings (#8351)")
class PipelineFilterGroupJsonTest {

  private static final ObjectMapper MAPPER =
      JsonMapper.builder()
          .enable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
          .enable(DeserializationFeature.UNWRAP_ROOT_VALUE)
          .disable(SerializationFeature.WRAP_ROOT_VALUE)
          .build();

  @Test
  @DisplayName("wrapped collection predicate deserializes rightValues and valueType")
  void wrappedCollectionPredicate_deserializesExpandedFields() throws Exception {
    // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #8351,
    // same as #7457/#7495) — JSON wire payload literal; backslashes are Java string
    // escapes, not an OS path.
    String json =
        "{\"PipelineFilterGroup\":{\"type\":\"GROUP\",\"op\":\"AND\",\"children\":[{\"type\":\"PREDICATE\",\"leftKind\":\"COLUMN\",\"left\":\"sku\",\"operator\":\"IN\",\"rightKind\":\"COLLECTION\",\"rightValues\":[\"SKU-1\",\"SKU-9\"],\"valueType\":\"STRING\"}]}}";

    PipelineFilterGroup body = MAPPER.readValue(json, PipelineFilterGroup.class);

    PipelineFilterGroup pred = body.getChildren().get(0);
    assertEquals("COLLECTION", pred.getRightKind());
    assertEquals(List.of("SKU-1", "SKU-9"), pred.getRightValues());
    assertEquals("STRING", pred.getValueType());
  }
}
