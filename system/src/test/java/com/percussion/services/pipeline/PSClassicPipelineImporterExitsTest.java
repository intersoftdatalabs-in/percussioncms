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
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.pipeline.model.PipelineHookIr;
import com.percussion.services.pipeline.model.PipelineHookParamIr;
import com.percussion.services.pipeline.model.PipelineHooksIr;
import com.percussion.services.pipeline.model.PipelineIrDocument;
import com.percussion.services.pipeline.model.PipelineResourceIr;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** Classic input/result data exits import as ordered pre/post lifecycle hooks (HOK-01/02/03). */
@DisplayName("Classic pipeline data exits -> lifecycle hooks import")
class PSClassicPipelineImporterExitsTest {

  private static final String CLASSIC_XML =
      """
      <?xml version="1.0" encoding="utf-8"?>
      <PSXApplication id="0" enabled="yes" hidden="no" startPriority="0" version="2.0">
        <name>classic_exits_app</name>
        <requestRoot>classic_exits_app</requestRoot>
        <PSXDataSet id="1">
          <name>items</name>
          <PSXQueryPipe id="2">
            <name>qpipe</name>
            <InputDataExits>
              <PSXExtensionCallSet id="10">
                <PSXExtensionCall id="11">
                  <name>Java/global/percussion/system/sys_emptyDoc</name>
                  <PSXExtensionParamValue id="12">
                    <value>
                      <PSXTextLiteral id="13">
                        <text>PSXContentType</text>
                      </PSXTextLiteral>
                    </value>
                  </PSXExtensionParamValue>
                  <PSXExtensionParamValue id="14">
                    <value>
                      <PSXHtmlParameter id="15">
                        <name>sys_key</name>
                      </PSXHtmlParameter>
                    </value>
                  </PSXExtensionParamValue>
                </PSXExtensionCall>
                <PSXExtensionCall id="16">
                  <name>Java/global/percussion/system/second_pre</name>
                </PSXExtensionCall>
              </PSXExtensionCallSet>
            </InputDataExits>
            <ResultDataExits>
              <PSXExtensionCallSet id="20">
                <PSXExtensionCall id="21">
                  <name>Java/global/percussion/system/sys_result</name>
                  <PSXExtensionParamValue id="22">
                    <value>
                      <PSXTextLiteral id="23">
                        <text>out</text>
                      </PSXTextLiteral>
                    </value>
                  </PSXExtensionParamValue>
                </PSXExtensionCall>
              </PSXExtensionCallSet>
            </ResultDataExits>
            <PSXDataSelector id="30" method="whereClause" unique="no">
              <WhereClauses/>
              <Sorting/>
              <nativeStatement/>
              <Caching enabled="no"/>
            </PSXDataSelector>
          </PSXQueryPipe>
        </PSXDataSet>
      </PSXApplication>
      """;

  @Test
  @DisplayName("input data exits import as ordered pre hooks; result exits as ordered post hooks")
  void importClassic_mapsInputAndResultExits() throws Exception {
    PipelineIrDocument doc =
        PSClassicPipelineImporter.importFromXml(
            new ByteArrayInputStream(CLASSIC_XML.getBytes(StandardCharsets.UTF_8)));

    PipelineResourceIr res = doc.findResource("items");
    assertNotNull(res);
    PipelineHooksIr hooks = res.getHooks();
    assertNotNull(hooks);
    assertTrue(hooks.isPresent());

    List<PipelineHookIr> pre = hooks.getPre();
    assertEquals(2, pre.size());
    assertEquals("Java/global/percussion/system/sys_emptyDoc", pre.get(0).getExtensionRef());
    assertEquals(PipelineHookIr.ON_ERROR_FAIL, pre.get(0).resolvedOnError());
    assertNull(pre.get(0).getCondition());
    List<PipelineHookParamIr> params = pre.get(0).getParameters();
    assertEquals(2, params.size());
    assertEquals("param0", params.get(0).getName());
    assertEquals("PSXContentType", params.get(0).getValue());
    assertEquals(PipelineHookParamIr.SOURCE_LITERAL, params.get(0).resolvedSource());
    assertEquals("param1", params.get(1).getName());
    assertEquals("sys_key", params.get(1).getValue());
    assertEquals(PipelineHookParamIr.SOURCE_REQUEST_PARAM, params.get(1).resolvedSource());
    assertEquals("Java/global/percussion/system/second_pre", pre.get(1).getExtensionRef());
    assertTrue(pre.get(1).getParameters().isEmpty());

    List<PipelineHookIr> post = hooks.getPost();
    assertEquals(1, post.size());
    assertEquals("Java/global/percussion/system/sys_result", post.get(0).getExtensionRef());
    assertEquals(1, post.get(0).getParameters().size());
    assertEquals("out", post.get(0).getParameters().get(0).getValue());
    assertTrue(res.presentStageInventory().contains("hooks"));

    String json = PSPipelineIrJsonCodec.toJson(doc);
    PipelineIrDocument decoded = PSPipelineIrJsonCodec.fromJson(json);
    assertEquals(doc, decoded);
  }

  @Test
  @DisplayName("pipe without classic exits imports no hooks stage")
  void importClassic_withoutExitsLeavesHooksNull() throws Exception {
    String xml =
        """
        <?xml version="1.0" encoding="utf-8"?>
        <PSXApplication id="0" enabled="yes" hidden="no" startPriority="0" version="2.0">
          <name>classic_no_exits</name>
          <requestRoot>classic_no_exits</requestRoot>
          <PSXDataSet id="1">
            <name>items</name>
            <PSXQueryPipe id="2">
              <name>qpipe</name>
              <PSXDataSelector id="30" method="whereClause" unique="no">
                <WhereClauses/>
                <Sorting/>
                <nativeStatement/>
                <Caching enabled="no"/>
              </PSXDataSelector>
            </PSXQueryPipe>
          </PSXDataSet>
        </PSXApplication>
        """;
    PipelineIrDocument doc =
        PSClassicPipelineImporter.importFromXml(
            new ByteArrayInputStream(xml.getBytes(StandardCharsets.UTF_8)));
    assertNull(doc.findResource("items").getHooks());
  }
}
