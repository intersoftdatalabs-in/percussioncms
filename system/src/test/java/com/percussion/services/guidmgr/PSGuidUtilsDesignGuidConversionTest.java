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
package com.percussion.services.guidmgr;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.data.PSDesignGuid;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.guidmgr.data.PSLegacyGuid;
import com.percussion.utils.guid.IPSGuid;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * Pins the pre-Java 11 design-GUID conversion contracts restored for issue #9515:
 *
 * <ul>
 *   <li>{@link PSGuidUtils#toGuidList(long[])} returns {@link PSDesignGuid} instances preserving the
 *       embedded object type, not {@code PSLegacyGuid}s.
 *   <li>{@link PSGuidUtils#toLongArray(java.util.Collection)} returns complete GUID values (UUID,
 *       type and host) instead of host-0 UUID-only values so SOAP response builders round-trip.
 * </ul>
 */
class PSGuidUtilsDesignGuidConversionTest {

  private static final long PACKED_NODEDEF_1001 = 8_589_935_593L;

  @Test
  void toGuidListPreservesEmbeddedDesignTypes() {
    long nodeDef = new PSDesignGuid(PSTypeEnum.NODEDEF, 1001L).getValue();
    long site = new PSDesignGuid(PSTypeEnum.SITE, 301L).getValue();
    assertEquals(PACKED_NODEDEF_1001, nodeDef);

    List<IPSGuid> guids = PSGuidUtils.toGuidList(new long[] {nodeDef, site});

    assertEquals(2, guids.size());
    assertInstanceOf(PSDesignGuid.class, guids.get(0));
    assertInstanceOf(PSDesignGuid.class, guids.get(1));
    assertEquals(PSTypeEnum.NODEDEF.getOrdinal(), guids.get(0).getType());
    assertEquals(PSTypeEnum.SITE.getOrdinal(), guids.get(1).getType());
    assertEquals(1001L, guids.get(0).getUUID());
    assertEquals(301L, guids.get(1).getUUID());
    assertEquals(nodeDef, new PSDesignGuid(guids.get(0)).getValue());
    assertEquals(site, new PSDesignGuid(guids.get(1)).getValue());
  }

  @Test
  void toGuidListRejectsLongsWithoutEmbeddedType() {
    assertThrows(IllegalArgumentException.class, () -> PSGuidUtils.toGuidList(new long[] {301L}));
  }

  @Test
  void toGuidListHandlesNullAndEmpty() {
    assertTrue(PSGuidUtils.toGuidList((long[]) null).isEmpty());
    assertTrue(PSGuidUtils.toGuidList(new long[0]).isEmpty());
  }

  @Test
  void toLongArrayCollectionReturnsCompleteValuesForHostZeroGuids() {
    IPSGuid nodeDef = new PSGuid(PSTypeEnum.NODEDEF, 1001L);
    assertEquals(0, nodeDef.getHostId());
    assertEquals(1001L, nodeDef.longValue());

    Long[] values = PSGuidUtils.toLongArray(List.of(nodeDef));

    assertEquals(1, values.length);
    assertEquals(PACKED_NODEDEF_1001, values[0]);
    assertNotEquals(nodeDef.longValue(), values[0]);
  }

  @Test
  void toLongArrayCollectionPreservesHostWhenPresent() {
    IPSGuid hosted = new PSGuid(12L, PSTypeEnum.NODEDEF, 1001L);

    Long[] values = PSGuidUtils.toLongArray(List.of(hosted));

    assertEquals(hosted.longValue(), values[0]);
    assertEquals(new PSDesignGuid(hosted).getValue(), values[0]);
  }

  @Test
  void toLongArrayCollectionKeepsLegacyGuidTypeBits() {
    PSLegacyGuid legacy = new PSLegacyGuid(1234, 0);
    assertEquals(0, legacy.getHostId());
    assertEquals(1234L, legacy.longValue());

    Long[] values = PSGuidUtils.toLongArray(List.of(legacy));

    assertEquals(new PSDesignGuid(legacy).getValue(), values[0]);
    assertEquals(PSTypeEnum.LEGACY_CONTENT.getOrdinal(), new PSDesignGuid(values[0]).getType());
    assertEquals(1234L, new PSDesignGuid(values[0]).getUUID());
    assertNotEquals(legacy.longValue(), values[0]);
  }

  @Test
  void toLongArrayCollectionKeepsEmptyResult() {
    assertEquals(0, PSGuidUtils.toLongArray(List.<IPSGuid>of()).length);
  }
}
