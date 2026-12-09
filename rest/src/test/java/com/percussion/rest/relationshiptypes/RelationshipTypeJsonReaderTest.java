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

package com.percussion.rest.relationshiptypes;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

/** #4470: empty cloneOverrides array is clear, not omit. */
class RelationshipTypeJsonReaderTest {

  @Test
  void parse_emptyCloneOverridesArrayIsEmptyListNotNull() {
    RelationshipType t =
        RelationshipTypeJsonReader.parse(
            "{\"RelationshipType\":{\"label\":\"With overrides\",\"cloneOverrides\":[]}}");
    assertEquals("With overrides", t.getLabel());
    assertNotNull(t.getCloneOverrides());
    assertTrue(t.getCloneOverrides().isEmpty());
  }

  @Test
  void parse_omittedCloneOverridesStaysNull() {
    RelationshipType t =
        RelationshipTypeJsonReader.parse("{\"RelationshipType\":{\"label\":\"No list\"}}");
    assertEquals("No list", t.getLabel());
    assertNull(t.getCloneOverrides());
  }

  @Test
  void parse_singleObjectNotArray() {
    RelationshipType t =
        RelationshipTypeJsonReader.parse(
            "{\"RelationshipType\":{\"cloneOverrides\":{\"fieldName\":\"sys_title\","
                // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #7926, same as #7920) - slashes are the CMS extension-ref logical path, not an OS path.
                + "\"extensionRef\":\"Java/global/percussion/generic/sys_Literal\","
                // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #7926, same as #7920) - slashes are the CMS extension-ref logical path, not an OS path.
                + "\"extensionParams\":\"cloned\"}}}");
    assertEquals(1, t.getCloneOverrides().size());
    assertEquals("sys_title", t.getCloneOverrides().get(0).getFieldName());
    assertEquals(java.util.List.of("cloned"), t.getCloneOverrides().get(0).getExtensionParams());
  }

  @Test
  void parse_arrayRoundTrip() {
    RelationshipType t =
        RelationshipTypeJsonReader.parse(
            "{\"RelationshipType\":{\"cloneOverrides\":[{\"fieldName\":\"sys_title\","
                // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #7926, same as #7920) - slashes are the CMS extension-ref logical path, not an OS path.
                + "\"extensionRef\":\"Java/x\",\"extensionParams\":[\"a\",\"b\"]}]}}");
    assertEquals(1, t.getCloneOverrides().size());
    assertEquals(java.util.List.of("a", "b"), t.getCloneOverrides().get(0).getExtensionParams());
  }

  @Test
  void parse_emptyObjectCloneOverridesIsEmptyListNotPhantom() {
    RelationshipType t =
        RelationshipTypeJsonReader.parse(
            "{\"RelationshipType\":{\"label\":\"Cleared\",\"cloneOverrides\":{}}}");
    assertNotNull(t.getCloneOverrides());
    assertTrue(t.getCloneOverrides().isEmpty());
  }

  @Test
  void parse_jaxbWrapperEmptyArrayIsEmptyList() {
    RelationshipType t =
        RelationshipTypeJsonReader.parse(
            "{\"RelationshipType\":{\"cloneOverrides\":{\"RelationshipTypeCloneOverride\":[]}}}");
    assertNotNull(t.getCloneOverrides());
    assertTrue(t.getCloneOverrides().isEmpty());
  }

  @Test
  void parse_clearCloneOverridesFlagBindsTrue() {
    RelationshipType t =
        RelationshipTypeJsonReader.parse(
            "{\"RelationshipType\":{\"label\":\"Cleared\",\"clearCloneOverrides\":true}}");
    assertEquals(Boolean.TRUE, t.getClearCloneOverrides());
    assertNull(t.getCloneOverrides());
  }

  @Test
  void parse_jaxbWrapperEmptyObjectIsEmptyList() {
    RelationshipType t =
        RelationshipTypeJsonReader.parse(
            "{\"RelationshipType\":{\"cloneOverrides\":{\"RelationshipTypeCloneOverride\":{}}}}");
    assertNotNull(t.getCloneOverrides());
    assertTrue(t.getCloneOverrides().isEmpty());
  }

  @Test
  void parse_overrideConditionsBindVariableOperatorValue() {
    RelationshipType t =
        RelationshipTypeJsonReader.parse(
            "{\"RelationshipType\":{\"cloneOverrides\":[{\"fieldName\":\"sys_title\","
                // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #7920) - slashes are the CMS extension-ref logical path, not an OS path.
                + "\"extensionRef\":\"Java/x\",\"conditions\":[{\"variable\":\"sys_title\","
                // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #7920) - slashes are the CMS extension-ref logical path, not an OS path.
                + "\"operator\":\"=\",\"value\":\"yes\",\"booleanOperator\":\"AND\"}]}]}}");
    assertEquals(1, t.getCloneOverrides().size());
    assertNotNull(t.getCloneOverrides().get(0).getConditions());
    assertEquals(1, t.getCloneOverrides().get(0).getConditions().size());
    assertEquals("sys_title", t.getCloneOverrides().get(0).getConditions().get(0).getVariable());
    assertEquals("=", t.getCloneOverrides().get(0).getConditions().get(0).getOperator());
    assertEquals("yes", t.getCloneOverrides().get(0).getConditions().get(0).getValue());
    assertEquals(
        "AND", t.getCloneOverrides().get(0).getConditions().get(0).getBooleanOperator());
  }

  @Test
  void parse_overrideEmptyConditionsArrayIsEmptyListNotNull() {
    RelationshipType t =
        RelationshipTypeJsonReader.parse(
            "{\"RelationshipType\":{\"cloneOverrides\":[{\"fieldName\":\"sys_title\","
                // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #7920) - slashes are the CMS extension-ref logical path, not an OS path.
                + "\"extensionRef\":\"Java/x\",\"conditions\":[]}]}}");
    assertEquals(1, t.getCloneOverrides().size());
    assertNotNull(t.getCloneOverrides().get(0).getConditions());
    assertTrue(t.getCloneOverrides().get(0).getConditions().isEmpty());
  }

  @Test
  void parse_omittedOverrideConditionsStaysNull() {
    RelationshipType t =
        RelationshipTypeJsonReader.parse(
            "{\"RelationshipType\":{\"cloneOverrides\":[{\"fieldName\":\"sys_title\","
                // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #7920) - slashes are the CMS extension-ref logical path, not an OS path.
                + "\"extensionRef\":\"Java/x\"}]}}");
    assertEquals(1, t.getCloneOverrides().size());
    assertNull(t.getCloneOverrides().get(0).getConditions());
    assertNull(t.getCloneOverrides().get(0).getClearConditions());
  }

  @Test
  void parse_overrideClearConditionsFlagBindsTrue() {
    RelationshipType t =
        RelationshipTypeJsonReader.parse(
            "{\"RelationshipType\":{\"cloneOverrides\":[{\"fieldName\":\"sys_title\","
                // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #7920) - slashes are the CMS extension-ref logical path, not an OS path.
                + "\"extensionRef\":\"Java/x\",\"clearConditions\":true}]}}");
    assertEquals(1, t.getCloneOverrides().size());
    assertEquals(Boolean.TRUE, t.getCloneOverrides().get(0).getClearConditions());
  }

  @Test
  void parse_effectAddRemoveAndFunctionParamsBind() {
    RelationshipType t =
        RelationshipTypeJsonReader.parse(
            // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #7920) - slashes are the CMS extension-ref logical path, not an OS path.
            "{\"RelationshipType\":{\"effects\":[{\"extensionRef\":\"Java/x\","
                // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #7920) - slashes are the CMS extension-ref logical path, not an OS path.
                + "\"addEffect\":true,\"functionParams\":[\"p1\"]},"
                // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #7920) - slashes are the CMS extension-ref logical path, not an OS path.
                + "{\"extensionRef\":\"Java/y\",\"removeEffect\":true}]}}");
    assertNotNull(t.getEffects());
    assertEquals(2, t.getEffects().size());
    assertEquals(Boolean.TRUE, t.getEffects().get(0).getAddEffect());
    assertEquals(java.util.List.of("p1"), t.getEffects().get(0).getFunctionParams());
    assertEquals(Boolean.TRUE, t.getEffects().get(1).getRemoveEffect());
  }
}
