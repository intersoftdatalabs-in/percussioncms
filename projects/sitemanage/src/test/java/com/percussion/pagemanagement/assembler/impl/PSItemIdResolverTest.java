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
package com.percussion.pagemanagement.assembler.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.pagemanagement.data.PSTemplate;
import com.percussion.pagemanagement.data.PSTemplateSummary;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.guidmgr.data.PSLegacyGuid;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.webservices.content.IPSContentDesignWs;
import org.junit.jupiter.api.Test;

/**
 * Page assembly resolves legacy content item revisions through {@link IPSContentDesignWs}; design
 * template GUIDs (read-only base templates) are not content items and must pass through untouched
 * (#8859).
 */
class PSItemIdResolverTest {

  @Test
  void legacyContentGuidStillResolvesRevisionedItemGuid() {
    var contentDesignWs = mock(IPSContentDesignWs.class);
    var idMapper = mock(IPSIdMapper.class);
    var resolver = new PSItemIdResolver(contentDesignWs, idMapper);
    var legacyGuid = new PSLegacyGuid(10003, -1);
    var revisionedGuid = new PSLegacyGuid(10003, 2);
    when(idMapper.getGuid("1-101-10003")).thenReturn(legacyGuid);
    when(contentDesignWs.getItemGuid(legacyGuid)).thenReturn(revisionedGuid);
    when(idMapper.getString(revisionedGuid)).thenReturn("2-101-10003");
    var page = new PSTemplate();
    page.setId("1-101-10003");

    assertEquals("2-101-10003", resolver.getId(page));
    verify(contentDesignWs).getItemGuid(legacyGuid);
  }

  @Test
  void updateItemIdLeavesDesignTemplateGuidUntouched() {
    var contentDesignWs = mock(IPSContentDesignWs.class);
    var idMapper = mock(IPSIdMapper.class);
    var resolver = new PSItemIdResolver(contentDesignWs, idMapper);
    IPSGuid designTemplateGuid = new PSGuid(PSTypeEnum.TEMPLATE, "0-4-1016");
    when(idMapper.getGuid("0-4-1016")).thenReturn(designTemplateGuid);
    when(idMapper.getString(designTemplateGuid)).thenReturn("0-4-1016");
    var template = new PSTemplate();
    template.setId("0-4-1016");

    resolver.updateItemId(template);

    assertEquals("0-4-1016", template.getId());
    verify(contentDesignWs, never()).getItemGuid(any());
  }

  @Test
  void plainLegacyContentPsGuidIsNormalizedBeforeResolving() {
    var contentDesignWs = mock(IPSContentDesignWs.class);
    var idMapper = mock(IPSIdMapper.class);
    var resolver = new PSItemIdResolver(contentDesignWs, idMapper);
    var plainLegacyGuid = new PSGuid(PSTypeEnum.LEGACY_CONTENT, 10003L);
    var revisionedGuid = new PSLegacyGuid(10003, 2);
    when(idMapper.getGuid("0-101-10003")).thenReturn(plainLegacyGuid);
    when(contentDesignWs.getItemGuid(any(PSLegacyGuid.class))).thenReturn(revisionedGuid);
    when(idMapper.getString(revisionedGuid)).thenReturn("2-101-10003");
    var page = new PSTemplateSummary();
    page.setId("0-101-10003");

    assertEquals("2-101-10003", resolver.getId(page));
    verify(contentDesignWs).getItemGuid(any(PSLegacyGuid.class));
  }
}
