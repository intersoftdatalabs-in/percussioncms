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
package com.percussion.services.utils.jspel;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.percussion.services.assembly.IPSAssemblyTemplate;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.webservices.assembly.data.PSAssemblyTemplateWs;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/** Default Active Assembly template selection shared by servlet and REST adaptor. */
@Tag("UnitTest")
class PSActionPageSupportTest {

  private static PSAssemblyTemplateWs template(
      String name,
      IPSAssemblyTemplate.PublishWhen publishWhen,
      IPSAssemblyTemplate.OutputFormat outputFormat,
      int variantId) {
    IPSAssemblyTemplate t = mock(IPSAssemblyTemplate.class);
    when(t.getName()).thenReturn(name);
    when(t.getPublishWhen()).thenReturn(publishWhen);
    when(t.getOutputFormat()).thenReturn(outputFormat);
    IPSGuid guid = mock(IPSGuid.class);
    when(guid.getUUID()).thenReturn(variantId);
    when(t.getGUID()).thenReturn(guid);
    PSAssemblyTemplateWs ws = mock(PSAssemblyTemplateWs.class);
    when(ws.getTemplate()).thenReturn(t);
    return ws;
  }

  @Test
  void emptyListHasNoDefault() {
    assertNull(PSActionPageSupport.chooseDefaultTemplate(new ArrayList<>()));
    assertNull(PSActionPageSupport.chooseDefaultTemplate(null));
  }

  @Test
  void defaultPublishModeWins() {
    List<PSAssemblyTemplateWs> templates =
        List.of(
            template(
                "pageA", IPSAssemblyTemplate.PublishWhen.Always,
                IPSAssemblyTemplate.OutputFormat.Page, 1),
            template(
                "pageDefault", IPSAssemblyTemplate.PublishWhen.Default,
                IPSAssemblyTemplate.OutputFormat.Page, 2));

    assertEquals(2L, PSActionPageSupport.chooseDefaultTemplate(templates));
  }

  @Test
  void alwaysFallbackIsSortedByName() {
    List<PSAssemblyTemplateWs> templates =
        List.of(
            template(
                "zeta", IPSAssemblyTemplate.PublishWhen.Always,
                IPSAssemblyTemplate.OutputFormat.Snippet, 3),
            template(
                "Alpha", IPSAssemblyTemplate.PublishWhen.Always,
                IPSAssemblyTemplate.OutputFormat.Snippet, 4));

    assertEquals(4L, PSActionPageSupport.chooseDefaultTemplate(templates));
  }

  @Test
  void pageFallbackBeforeSnippet() {
    List<PSAssemblyTemplateWs> templates =
        List.of(
            template(
                "snip", IPSAssemblyTemplate.PublishWhen.Never,
                IPSAssemblyTemplate.OutputFormat.Snippet, 5),
            template(
                "page", IPSAssemblyTemplate.PublishWhen.Never,
                IPSAssemblyTemplate.OutputFormat.Page, 6));

    assertEquals(6L, PSActionPageSupport.chooseDefaultTemplate(templates));
  }

  @Test
  void snippetIsLastResort() {
    List<PSAssemblyTemplateWs> templates =
        List.of(
            template(
                "snip", IPSAssemblyTemplate.PublishWhen.Never,
                IPSAssemblyTemplate.OutputFormat.Snippet, 7));

    assertEquals(7L, PSActionPageSupport.chooseDefaultTemplate(templates));
  }
}
