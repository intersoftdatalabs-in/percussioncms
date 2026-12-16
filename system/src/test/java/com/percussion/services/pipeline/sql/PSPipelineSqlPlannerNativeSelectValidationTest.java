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

package com.percussion.services.pipeline.sql;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.pipeline.PSPipelineIrException;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Pins the shared native-selector validation used by execution and the save-time authoring
 * endpoint (parent #1690, SEL-05). A statement that passes here must be a single SELECT/WITH
 * statement with no mutation keyword outside string literals, so persisted authoring input always
 * plans.
 */
@DisplayName("PSPipelineSqlPlanner native select validation")
class PSPipelineSqlPlannerNativeSelectValidationTest {

  @Test
  void validate_acceptsSingleSelectAndTrims() throws Exception {
    assertEquals(
        "SELECT contentid FROM CONTENTSTATUS WHERE contentid = :id",
        PSPipelineSqlPlanner.validateNativeSelectStatement(
            "  SELECT contentid FROM CONTENTSTATUS WHERE contentid = :id  "));
  }

  @Test
  void validate_acceptsWithCte() throws Exception {
    String sql = "WITH q AS (SELECT contentid FROM CONTENTSTATUS) SELECT * FROM q";
    assertEquals(sql, PSPipelineSqlPlanner.validateNativeSelectStatement(sql));
  }

  @Test
  void validate_acceptsMutationKeywordInsideStringLiteral() throws Exception {
    String sql = "SELECT contentid FROM CONTENTSTATUS WHERE title = 'EXEC sp_update'";
    assertEquals(sql, PSPipelineSqlPlanner.validateNativeSelectStatement(sql));
  }

  @Test
  void validate_rejectsBlank() {
    assertThrows(
        PSPipelineIrException.class, () -> PSPipelineSqlPlanner.validateNativeSelectStatement(null));
    assertThrows(
        PSPipelineIrException.class, () -> PSPipelineSqlPlanner.validateNativeSelectStatement("   "));
  }

  @Test
  void validate_rejectsMultiStatement() {
    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () ->
                PSPipelineSqlPlanner.validateNativeSelectStatement(
                    "SELECT 1 FROM DUAL; DELETE FROM CONTENTSTATUS"));
    assertTrue(ex.getMessage().contains("multi-statement"), ex.getMessage());
  }

  @Test
  void validate_rejectsNonSelect() {
    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineSqlPlanner.validateNativeSelectStatement("DELETE FROM CONTENTSTATUS"));
    assertTrue(ex.getMessage().contains("SELECT/WITH"), ex.getMessage());
    assertThrows(
        PSPipelineIrException.class,
        () -> PSPipelineSqlPlanner.validateNativeSelectStatement("UPDATE CONTENTSTATUS SET x = 1"));
  }

  @Test
  void validate_rejectsMutationKeywordOutsideLiterals() {
    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () ->
                PSPipelineSqlPlanner.validateNativeSelectStatement(
                    "SELECT * FROM CONTENTSTATUS WHERE 1=1 UNION DELETE FROM CONTENTSTATUS"));
    assertTrue(ex.getMessage().contains("unsafe keyword"), ex.getMessage());
    assertThrows(
        PSPipelineIrException.class,
        () -> PSPipelineSqlPlanner.validateNativeSelectStatement("SELECT * FROM x DROP TABLE y"));
  }

  @Test
  void validate_rejectsSelectInto() {
    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () ->
                PSPipelineSqlPlanner.validateNativeSelectStatement(
                    "SELECT contentid INTO new_table FROM CONTENTSTATUS"));
    assertTrue(ex.getMessage().contains("unsafe keyword"), ex.getMessage());
    // MySQL writes a server-side file from a SELECT that still starts with SELECT.
    assertThrows(
        PSPipelineIrException.class,
        () ->
            PSPipelineSqlPlanner.validateNativeSelectStatement(
                "SELECT contentid INTO OUTFILE 'dump.txt' FROM CONTENTSTATUS"));
  }

  @Test
  void validate_acceptsIntoInsideStringLiteral() throws Exception {
    String sql = "SELECT contentid FROM CONTENTSTATUS WHERE title = 'INTO the void'";
    assertEquals(sql, PSPipelineSqlPlanner.validateNativeSelectStatement(sql));
  }
}
