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
package com.percussion.apibridge;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.rest.Guid;
import com.percussion.rest.GuidList;
import com.percussion.rest.ObjectTypeEnum;
import com.percussion.rest.communities.CommunityVisibilityList;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.security.data.PSCommunityVisibility;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.utils.request.PSRequestInfo;
import com.percussion.webservices.security.IPSSecurityDesignWs;
import java.lang.reflect.Field;
import java.util.HashMap;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

/**
 * Issue #8245 — {@link CommunityAdaptor#getVisibilityByCommunity} passes a {@code null} filter
 * through (all object types, what the Developer navigator sends) instead of NPE-ing in {@link
 * ApiUtils#convertObjectTypeEnum}.
 */
@Tag("UnitTest")
class CommunityAdaptorVisibilityTest {

  private IPSSecurityDesignWs securityDesignWs;
  private CommunityAdaptor adaptor;

  @BeforeEach
  void setUp() throws Exception {
    PSRequestInfo.resetRequestInfo();
    PSRequestInfo.initRequestInfo(new HashMap<String, Object>());
    PSRequestInfo.setRequestInfo(PSRequestInfo.KEY_JSESSIONID, "test-session");
    PSRequestInfo.setRequestInfo(PSRequestInfo.KEY_USER, "Admin");
    securityDesignWs = mock(IPSSecurityDesignWs.class);
    adaptor = new CommunityAdaptor();
    Field field = CommunityAdaptor.class.getDeclaredField("securityDesignWs");
    field.setAccessible(true);
    field.set(adaptor, securityDesignWs);
  }

  @AfterEach
  void tearDown() {
    PSRequestInfo.resetRequestInfo();
  }

  private static GuidList ids() {
    GuidList ids = new GuidList();
    Guid g = new Guid();
    g.setHostId(0);
    g.setType((short) 13);
    g.setUuid(1003);
    g.setStringValue("0-13-1003");
    ids.add(g);
    return ids;
  }

  private static IPSGuid communityGuid() {
    IPSGuid g = mock(IPSGuid.class);
    when(g.getHostId()).thenReturn(0L);
    when(g.getType()).thenReturn((short) 13);
    when(g.getUUID()).thenReturn(1003);
    when(g.longValue()).thenReturn(1003L);
    when(g.toString()).thenReturn("0-13-1003");
    when(g.toStringUntyped()).thenReturn("0-1003");
    return g;
  }

  @Test
  void nullTypeMeansAllObjectTypes() throws Exception {
    PSCommunityVisibility row = new PSCommunityVisibility(communityGuid());
    when(securityDesignWs.getVisibilityByCommunity(
            anyList(), isNull(), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(row));

    CommunityVisibilityList out = adaptor.getVisibilityByCommunity(ids(), null);

    assertEquals(1, out.size());
    assertEquals(1003L, out.get(0).getId());
    assertTrue(out.get(0).getVisibleObjects().isEmpty());
    @SuppressWarnings("unchecked")
    ArgumentCaptor<List<IPSGuid>> idsCaptor = ArgumentCaptor.forClass(List.class);
    verify(securityDesignWs)
        .getVisibilityByCommunity(idsCaptor.capture(), isNull(), eq("test-session"), eq("Admin"));
    assertEquals(1, idsCaptor.getValue().size());
  }

  @Test
  void typedFilterConvertsToPSType() throws Exception {
    when(securityDesignWs.getVisibilityByCommunity(
            anyList(), eq(PSTypeEnum.NODEDEF), eq("test-session"), eq("Admin")))
        .thenReturn(List.of());

    CommunityVisibilityList out =
        adaptor.getVisibilityByCommunity(ids(), ObjectTypeEnum.NODEDEF);

    assertTrue(out.isEmpty());
    verify(securityDesignWs)
        .getVisibilityByCommunity(anyList(), eq(PSTypeEnum.NODEDEF), eq("test-session"), eq("Admin"));
  }

  @Test
  void convertObjectTypeEnumNullReturnsNull() {
    assertNull(ApiUtils.convertObjectTypeEnum(null));
    assertEquals(PSTypeEnum.NODEDEF, ApiUtils.convertObjectTypeEnum(ObjectTypeEnum.NODEDEF));
  }
}
