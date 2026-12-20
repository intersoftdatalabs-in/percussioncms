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
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.rest.Guid;
import com.percussion.rest.GuidList;
import com.percussion.rest.ObjectTypeEnum;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.security.IPSAcl;
import com.percussion.services.security.IPSAclService;
import com.percussion.services.security.PSServiceSecurityException;
import com.percussion.utils.guid.IPSGuid;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

/**
 * {@link AclAdaptor} community endpoints (#8673): {@code filterByCommunities} keeps only ACLs
 * whose objects are visible to the supplied communities, and {@code
 * findObjectsVisibleToCommunities} returns visible object GUIDs. Null/empty input yields an
 * empty list (never {@code null}); a {@code null} object type means all types.
 */
@Tag("UnitTest")
@ExtendWith(MockitoExtension.class)
class AclAdaptorCommunitiesTest {

  @Mock private IPSAclService aclService;

  private AclAdaptor adaptor;

  @BeforeEach
  void setUp() {
    adaptor = new AclAdaptor();
    adaptor.setAclService(aclService);
  }

  private static IPSAcl aclFor(IPSGuid objectGuid, IPSGuid aclGuid) {
    IPSAcl acl = mock(IPSAcl.class);
    // Lenient: filtered-out ACLs never have getGUID() called, which strict stubbing would flag.
    lenient().when(acl.getObjectGuid()).thenReturn(objectGuid);
    lenient().when(acl.getGUID()).thenReturn(aclGuid);
    return acl;
  }

  private static GuidList restGuids(IPSGuid... guids) {
    GuidList list = new GuidList();
    for (IPSGuid guid : guids) {
      list.add(new Guid(guid.toString()));
    }
    return list;
  }

  @Test
  void filterByCommunitiesKeepsOnlyVisibleObjects() throws Exception {
    IPSGuid visibleObject = new PSGuid(PSTypeEnum.TEMPLATE, 5);
    IPSGuid hiddenObject = new PSGuid(PSTypeEnum.TEMPLATE, 9);
    IPSAcl visibleAcl = aclFor(visibleObject, new PSGuid(PSTypeEnum.ACL, 7));
    IPSAcl hiddenAcl = aclFor(hiddenObject, new PSGuid(PSTypeEnum.ACL, 8));

    when(aclService.loadAcls(anyList())).thenReturn(List.of(visibleAcl, hiddenAcl));
    when(aclService.findObjectsVisibleToCommunities(eq(List.of("Default")), eq(null)))
        .thenReturn(List.of(visibleObject));

    GuidList out =
        adaptor.filterByCommunities(
            restGuids(new PSGuid(PSTypeEnum.ACL, 7), new PSGuid(PSTypeEnum.ACL, 8)),
            List.of("Default"));

    assertEquals(1, out.size());
    assertEquals(visibleAcl.getGUID().toString(), out.get(0).getStringValue());
  }

  @Test
  void filterByCommunitiesNullOrEmptyInputReturnsEmptyWithoutServiceCalls() throws Exception {
    assertTrue(adaptor.filterByCommunities(null, List.of("Default")).isEmpty());
    assertTrue(adaptor.filterByCommunities(new GuidList(), List.of("Default")).isEmpty());
    assertTrue(
        adaptor
            .filterByCommunities(restGuids(new PSGuid(PSTypeEnum.ACL, 7)), null)
            .isEmpty());
    assertTrue(
        adaptor.filterByCommunities(restGuids(new PSGuid(PSTypeEnum.ACL, 7)), List.of()).isEmpty());
    verify(aclService, never()).loadAcls(anyList());
    verify(aclService, never()).findObjectsVisibleToCommunities(any(), any());
  }

  @Test
  void filterByCommunitiesUnknownCommunityReturnsEmpty() throws Exception {
    IPSAcl acl = aclFor(new PSGuid(PSTypeEnum.TEMPLATE, 5), new PSGuid(PSTypeEnum.ACL, 7));
    when(aclService.loadAcls(anyList())).thenReturn(List.of(acl));
    when(aclService.findObjectsVisibleToCommunities(anyList(), eq(null))).thenReturn(List.of());

    GuidList out =
        adaptor.filterByCommunities(
            restGuids(new PSGuid(PSTypeEnum.ACL, 7)), List.of("NoSuchCommunity"));

    assertNotNull(out);
    assertTrue(out.isEmpty());
  }

  @Test
  void filterByCommunitiesWrapsServiceFailure() throws Exception {
    when(aclService.loadAcls(anyList()))
        .thenThrow(new PSServiceSecurityException(0, "denied"));

    assertThrows(
        RuntimeException.class,
        () ->
            adaptor.filterByCommunities(
                restGuids(new PSGuid(PSTypeEnum.ACL, 7)), List.of("Default")));
  }

  @Test
  void findObjectsVisibleToCommunitiesConvertsVisibleGuids() {
    IPSGuid template = new PSGuid(PSTypeEnum.TEMPLATE, 5);
    when(aclService.findObjectsVisibleToCommunities(eq(List.of("Default")), eq(PSTypeEnum.TEMPLATE)))
        .thenReturn(List.of(template));

    GuidList out =
        adaptor.findObjectsVisibleToCommunities(List.of("Default"), ObjectTypeEnum.TEMPLATE);

    assertEquals(1, out.size());
    assertEquals(template.toString(), out.get(0).getStringValue());
  }

  @Test
  void findObjectsVisibleToCommunitiesNullObjectTypeMeansAllTypes() {
    IPSGuid object = new PSGuid(PSTypeEnum.DISPLAY_FORMAT, 5);
    when(aclService.findObjectsVisibleToCommunities(eq(List.of("Default")), eq(null)))
        .thenReturn(List.of(object));

    GuidList out = adaptor.findObjectsVisibleToCommunities(List.of("Default"), null);

    assertEquals(1, out.size());
    assertEquals(object.toString(), out.get(0).getStringValue());
  }

  @Test
  void findObjectsVisibleToCommunitiesNullOrEmptyCommunitiesReturnsEmpty() {
    assertNotNull(adaptor.findObjectsVisibleToCommunities(null, ObjectTypeEnum.TEMPLATE));
    assertTrue(adaptor.findObjectsVisibleToCommunities(null, null).isEmpty());
    assertTrue(adaptor.findObjectsVisibleToCommunities(List.of(), null).isEmpty());
    verify(aclService, never()).findObjectsVisibleToCommunities(any(), any());
  }

  @Test
  void findObjectsVisibleToCommunitiesServiceNullReturnsEmpty() {
    when(aclService.findObjectsVisibleToCommunities(anyList(), any())).thenReturn(null);

    GuidList out = adaptor.findObjectsVisibleToCommunities(List.of("Default"), null);

    assertNotNull(out);
    assertTrue(out.isEmpty());
  }
}
