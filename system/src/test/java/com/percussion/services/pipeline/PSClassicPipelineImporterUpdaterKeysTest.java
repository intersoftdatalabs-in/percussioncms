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

package com.percussion.services.pipeline;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.pipeline.model.PipelineIrDocument;
import com.percussion.services.pipeline.model.PipelineResourceIr;
import com.percussion.services.pipeline.model.UpdaterStageIr;
import java.io.InputStream;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** UPD-02: classic PSDataSynchronizer key columns import as ordered updater key names. */
@DisplayName("Classic pipeline updater key-column import (UPD-02)")
class PSClassicPipelineImporterUpdaterKeysTest {

  private static final String FIXTURE =
      "/com/percussion/services/pipeline/fixtures/updaterKeysImport.xml";

  @Test
  @DisplayName("import records ordered key columns and skips updateable-only columns")
  void importClassic_mapsUpdaterKeyColumnsInOrder() throws Exception {
    PipelineIrDocument ir;
    try (InputStream in = openFixture()) {
      ir = PSClassicPipelineImporter.importFromXml(in);
    }

    assertEquals("pipe_updaterKeysImport", ir.getApp().getName());
    PipelineResourceIr res = ir.findResource("DatasetUpdate");
    assertNotNull(res, "expected DatasetUpdate resource");
    assertEquals(PipelineResourceIr.KIND_UPDATE, res.getKind());

    UpdaterStageIr updater = res.getStages().getUpdater();
    assertNotNull(updater, "update pipe must carry an updater stage");
    assertTrue(updater.isPresent());
    assertTrue(updater.isAllowInsert());
    assertTrue(updater.isAllowUpdate());
    assertEquals(3, updater.getUpdateColumnCount());
    assertEquals(List.of("TYPE", "NAME"), updater.getKeyColumns());
  }

  @Test
  @DisplayName("IR JSON round-trip preserves ordered key columns")
  void jsonRoundTrip_preservesUpdaterKeyColumns() throws Exception {
    PipelineIrDocument ir;
    try (InputStream in = openFixture()) {
      ir = PSClassicPipelineImporter.importFromXml(in);
    }

    String json = PSPipelineIrJsonCodec.toJson(ir);
    PipelineIrDocument decoded = PSPipelineIrJsonCodec.fromJson(json);

    assertEquals(ir, decoded);
    UpdaterStageIr updater = decoded.findResource("DatasetUpdate").getStages().getUpdater();
    assertNotNull(updater);
    assertEquals(List.of("TYPE", "NAME"), updater.getKeyColumns());
  }

  private static InputStream openFixture() {
    InputStream in =
        PSClassicPipelineImporterUpdaterKeysTest.class.getResourceAsStream(FIXTURE);
    assertNotNull(in, "missing classpath fixture " + FIXTURE);
    return in;
  }
}
