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

package com.percussion.rest.communities;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.percussion.rest.Guid;
import com.percussion.rest.GuidList;
import com.percussion.rest.ObjectSummary;
import com.percussion.rest.ObjectSummaryList;
import com.percussion.rest.ObjectTypeEnum;
import jakarta.ws.rs.WebApplicationException;
import java.lang.reflect.Field;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

/** Issue #8245 — POST /services/communities/visibility accepts the bare GUID array shape. */
@Tag("UnitTest")
public class CommunityResourceVisibilityTest {

  private ICommunityAdaptor adaptor;
  private CommunityResource resource;

  @BeforeEach
  public void setUp() throws Exception {
    adaptor = mock(ICommunityAdaptor.class);
    resource = new CommunityResource();
    Field f = CommunityResource.class.getDeclaredField("adaptor");
    f.setAccessible(true);
    f.set(resource, adaptor);
  }

  private static CommunityVisibilityList oneRow() {
    CommunityVisibilityList out = new CommunityVisibilityList();
    Guid guid = new Guid();
    guid.setStringValue("0-13-1003");
    ObjectSummaryList rows = new ObjectSummaryList();
    ObjectSummary row = new ObjectSummary();
    rows.add(row);
    out.add(new CommunityVisibility(1003L, guid, rows));
    return out;
  }

  @Test
  public void visibilityBareArrayParses() throws Exception {
    when(adaptor.getVisibilityByCommunity(any(GuidList.class), eq(null))).thenReturn(oneRow());
    // Exact wire shape from #8245: the Developer navigator posts a bare GUID array.
    String json =
        "[{\"hostId\":0,\"longValue\":1003,\"stringValue\":\"0-13-1003\","
            + "\"type\":13,\"untypedString\":\"0-1003\",\"uuid\":1003}]";
    CommunityVisibilityList out = resource.getVisibilityByCommunityJson(json, null, null);
    assertEquals(1, out.size());
    ArgumentCaptor<GuidList> captor = ArgumentCaptor.forClass(GuidList.class);
    org.mockito.Mockito.verify(adaptor)
        .getVisibilityByCommunity(captor.capture(), eq(null));
    assertEquals(1, captor.getValue().size());
    assertEquals("0-13-1003", captor.getValue().get(0).getStringValue());
  }

  @Test
  public void visibilityEnvelopeStillParses() throws Exception {
    when(adaptor.getVisibilityByCommunity(any(GuidList.class), eq(null))).thenReturn(oneRow());
    String json =
        "{\"GuidList\":[{\"hostId\":0,\"longValue\":1003,\"stringValue\":\"0-13-1003\","
            + "\"type\":13,\"untypedString\":\"0-1003\",\"uuid\":1003}]}";
    assertEquals(1, resource.getVisibilityByCommunityJson(json, null, null).size());
    ArgumentCaptor<GuidList> captor = ArgumentCaptor.forClass(GuidList.class);
    org.mockito.Mockito.verify(adaptor)
        .getVisibilityByCommunity(captor.capture(), eq(null));
    assertEquals(1, captor.getValue().size());
    assertEquals("0-13-1003", captor.getValue().get(0).getStringValue());
  }

  @Test
  public void visibilityPreferredHeaderWins() throws Exception {
    when(adaptor.getVisibilityByCommunity(any(GuidList.class), eq(ObjectTypeEnum.NODEDEF)))
        .thenReturn(oneRow());
    String json = "[{\"stringValue\":\"0-13-1003\"}]";
    assertEquals(
        1,
        resource
            .getVisibilityByCommunityJson(json, ObjectTypeEnum.NODEDEF, ObjectTypeEnum.TEMPLATE)
            .size());
  }

  @Test
  public void visibilityLegacyHeaderUsedWhenPreferredAbsent() throws Exception {
    when(adaptor.getVisibilityByCommunity(any(GuidList.class), eq(ObjectTypeEnum.TEMPLATE)))
        .thenReturn(oneRow());
    String json = "[{\"stringValue\":\"0-13-1003\"}]";
    assertEquals(
        1, resource.getVisibilityByCommunityJson(json, null, ObjectTypeEnum.TEMPLATE).size());
  }

  @Test
  public void visibilityInvalidJsonIs400() {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.getVisibilityByCommunityJson("not json", null, null));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void visibilityAdaptorFailureIs500() throws Exception {
    when(adaptor.getVisibilityByCommunity(any(GuidList.class), any()))
        .thenThrow(new RuntimeException("db down"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.getVisibilityByCommunityJson("[{\"stringValue\":\"0-13-1003\"}]", null, null));
    assertEquals(500, ex.getResponse().getStatus());
  }

  @Test
  public void visibilityEmptyBodyYieldsEmptyList() throws Exception {
    when(adaptor.getVisibilityByCommunity(any(GuidList.class), eq(null)))
        .thenReturn(new CommunityVisibilityList());
    assertTrue(resource.getVisibilityByCommunityJson("[]", null, null).isEmpty());
  }
}
