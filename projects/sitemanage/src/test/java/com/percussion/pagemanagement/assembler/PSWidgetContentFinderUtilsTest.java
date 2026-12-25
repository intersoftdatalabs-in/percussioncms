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

package com.percussion.pagemanagement.assembler;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.services.guidmgr.data.PSLegacyGuid;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.utils.guid.IPSGuid;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Live-cell defect #9099: {@code getItemGuid} only resolves legacy-content guids, so resolving a
 * template owner (guid type 4, for example {@code 0-4-1016}) for relationship lookup threw {@code
 * IllegalArgumentException: id must be an instance of PSLegacyGuid} and broke every PageAdaptor
 * widget-asset / layout-override read ({@code PSPreviewPageUtils.getUsedPageAssets} routes here).
 * {@link PSWidgetContentFinderUtils#resolveOwnerGuid(String, IPSIdMapper)} must fall back to an
 * equivalent legacy guid (undefined revision) for those ids while leaving legacy-content
 * resolution untouched.
 */
@Tag("UnitTest")
class PSWidgetContentFinderUtilsTest {

  @Test
  void resolveOwnerGuid_legacyContentDelegatesToGetItemGuid() {
    IPSIdMapper idMapper = mock(IPSIdMapper.class);
    PSLegacyGuid expected = new PSLegacyGuid(55, 2);
    when(idMapper.getItemGuid("1-101-55")).thenReturn(expected);

    IPSGuid result = PSWidgetContentFinderUtils.resolveOwnerGuid("1-101-55", idMapper);

    assertSame(expected, result);
    verify(idMapper, never()).getGuid("1-101-55");
  }

  @Test
  void resolveOwnerGuid_templateGuidFallsBackToLegacyGuidWithUndefinedRevision() {
    IPSIdMapper idMapper = mock(IPSIdMapper.class);
    when(idMapper.getItemGuid("0-4-1016"))
        .thenThrow(new IllegalArgumentException("id must be an instance of PSLegacyGuid."));
    IPSGuid parsed = mock(IPSGuid.class);
    when(parsed.getUUID()).thenReturn(1016);
    when(idMapper.getGuid("0-4-1016")).thenReturn(parsed);

    IPSGuid result = PSWidgetContentFinderUtils.resolveOwnerGuid("0-4-1016", idMapper);

    assertTrue(result instanceof PSLegacyGuid);
    PSLegacyGuid legacy = (PSLegacyGuid) result;
    assertEquals(1016, legacy.getContentId());
    assertEquals(-1, legacy.getRevision());
  }
}
