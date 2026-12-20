/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * you may obtain a copy of the License at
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
package com.percussion.rest.acls;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.rest.Guid;
import com.percussion.rest.GuidList;
import com.percussion.rest.JacksonContextResolver;
import com.percussion.rest.ObjectTypeEnum;
import com.percussion.rest.Status;
import com.percussion.security.IPSTypedPrincipal;
import jakarta.ws.rs.WebApplicationException;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

@Tag("UnitTest")
public class AclResourceTest {

  private IAclAdaptor adaptor;
  private AclResource resource;

  @BeforeEach
  public void setUp() {
    adaptor = mock(IAclAdaptor.class);
    resource = new AclResource();
    try {
      var f = AclResource.class.getDeclaredField("adaptor");
      f.setAccessible(true);
      f.set(resource, adaptor);
    } catch (ReflectiveOperationException e) {
      throw new RuntimeException(e);
    }
  }

  @Test
  public void saveAclsDelegatesAndReturnsOk() throws Exception {
    AclList list = new AclList();
    Acl acl = new Acl();
    acl.setName("By_Author ACL");
    list.add(acl);

    Status status = resource.persistAcls(list);
    assertEquals(200, status.getStatusCode());
    verify(adaptor).saveAcls(eq(list));
  }

  @Test
  public void saveAclsJsonParsesEnvelope() throws Exception {
    Status status =
        resource.saveAcls("{\"AclList\":[{\"name\":\"By_Author ACL\",\"objectType\":31}]}");
    assertEquals(200, status.getStatusCode());
    verify(adaptor).saveAcls(any(AclList.class));
  }

  @Test
  public void saveAclsJsonParsesBareArray() throws Exception {
    Status status = resource.saveAcls("[{\"name\":\"By_Author ACL\",\"objectType\":31}]");
    assertEquals(200, status.getStatusCode());
    verify(adaptor).saveAcls(any(AclList.class));
  }

  @Test
  public void saveAclsWrapsAdaptorFailure() throws Exception {
    AclList list = new AclList();
    doThrow(new RuntimeException("denied")).when(adaptor).saveAcls(any());

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.persistAcls(list));
    assertEquals(500, ex.getResponse().getStatus());
  }

  @Test
  public void loadAclForObjectDelegates() {
    Guid guid = new Guid();
    guid.setStringValue("0-31-5");
    Acl acl = new Acl();
    acl.setName("By_Author ACL");
    when(adaptor.loadAclForObject(any(Guid.class))).thenReturn(acl);

    Acl out = resource.loadAclForObject("0-31-5");
    assertSame(acl, out);
    verify(adaptor).loadAclForObject(any(Guid.class));
  }

  @Test
  public void jacksonWritesAclEntriesOnGetShape() {
    Acl acl = new Acl();
    acl.setId(7);
    acl.setName("By_Author ACL");
    acl.setObjectType(31);
    acl.setObjectId(5);
    Guid objectGuid = new Guid();
    objectGuid.setStringValue("0-31-5");
    acl.setObjectGuid(objectGuid);
    AclEntryList entries = new AclEntryList();
    entries.add(namedEntry("Default"));
    entries.add(namedEntry("AnyCommunity"));
    entries.add(namedEntry("Admin"));
    acl.setAclEntries(entries);

    String json = new JacksonContextResolver().getContext(Acl.class).writeValueAsString(acl);
    assertTrue(json.contains("Default"), json);
    assertTrue(json.contains("AnyCommunity"), json);
    assertTrue(json.contains("Admin"), json);
    assertTrue(json.contains("By_Author ACL"), json);
    assertTrue(json.contains("aclEntries") || json.contains("AclEntries"), json);
  }

  @Test
  public void loadAclForObjectReturnsDefaultAnyCommunityAndUserAfterSave() {
    Acl acl = new Acl();
    acl.setId(7);
    acl.setName("By_Author ACL");
    acl.setObjectType(31);
    acl.setObjectId(5);
    Guid objectGuid = new Guid();
    objectGuid.setStringValue("0-31-5");
    acl.setObjectGuid(objectGuid);
    AclEntryList entries = new AclEntryList();
    entries.add(namedEntry("Default"));
    entries.add(namedEntry("AnyCommunity"));
    entries.add(namedEntry("Admin"));
    acl.setAclEntries(entries);
    when(adaptor.loadAclForObject(any(Guid.class))).thenReturn(acl);

    Acl out = resource.loadAclForObject("0-31-5");
    assertEquals(3, out.getAclEntries().size());
    assertEquals("Default", out.getAclEntries().get(0).getName());
    assertEquals("AnyCommunity", out.getAclEntries().get(1).getName());
    assertEquals("Admin", out.getAclEntries().get(2).getName());
    assertEquals(31, out.getObjectType());
    assertEquals(5, out.getObjectId());
  }

  private static AclEntry namedEntry(String name) {
    AclEntry entry = new AclEntry();
    entry.setName(name);
    entry.setType(new TypedPrincipal(name, IPSTypedPrincipal.PrincipalTypes.USER));
    return entry;
  }

  @Test
  public void createAclDelegates() {
    CreateAclRequest request = new CreateAclRequest();
    Guid guid = new Guid();
    guid.setStringValue("0-31-5");
    request.setObjectGuid(guid);
    request.setOwner(new TypedPrincipal("Admin", IPSTypedPrincipal.PrincipalTypes.USER));
    Acl created = new Acl();
    created.setName("new");
    when(adaptor.createAcl(any(Guid.class), any(TypedPrincipal.class))).thenReturn(created);

    assertSame(created, resource.createAcl(request));
    verify(adaptor).createAcl(eq(guid), eq(request.getOwner()));
  }

  private static GuidList guidListOf(String... stringValues) {
    GuidList guids = new GuidList();
    for (String value : stringValues) {
      Guid guid = new Guid();
      guid.setStringValue(value);
      guids.add(guid);
    }
    return guids;
  }

  @Test
  public void filterByCommunitiesDelegatesToAdaptor() {
    GuidList requested = guidListOf("0-17-7", "0-17-8");
    GuidList visible = guidListOf("0-17-7");
    when(adaptor.filterByCommunities(eq(requested), eq(List.of("Default")))).thenReturn(visible);

    GuidList out = resource.filterByCommunities(requested, List.of("Default"));

    assertSame(visible, out);
    verify(adaptor).filterByCommunities(eq(requested), eq(List.of("Default")));
  }

  @Test
  public void filterByCommunitiesNullOrEmptyInputReturnsEmptyList() {
    assertNotNull(resource.filterByCommunities(null, List.of("Default")));
    assertTrue(resource.filterByCommunities(null, List.of("Default")).isEmpty());
    assertTrue(resource.filterByCommunities(guidListOf("0-17-7"), List.of()).isEmpty());
    assertTrue(resource.filterByCommunities(guidListOf("0-17-7"), null).isEmpty());
    assertTrue(resource.filterByCommunities(new GuidList(), List.of("Default")).isEmpty());
    verify(adaptor, never()).filterByCommunities(any(), any());
  }

  @Test
  public void filterByCommunitiesAdaptorNullReturnsEmptyList() {
    GuidList requested = guidListOf("0-17-7");
    when(adaptor.filterByCommunities(any(GuidList.class), any())).thenReturn(null);

    GuidList out = resource.filterByCommunities(requested, List.of("UnknownCommunity"));

    assertNotNull(out);
    assertTrue(out.isEmpty());
  }

  @Test
  public void filterByCommunitiesWrapsAdaptorFailure() {
    GuidList requested = guidListOf("0-17-7");
    when(adaptor.filterByCommunities(any(GuidList.class), any()))
        .thenThrow(new RuntimeException("denied"));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.filterByCommunities(requested, List.of("Default")));
    assertEquals(500, ex.getResponse().getStatus());
  }

  @Test
  public void findObjectsVisibleToCommunitiesDelegatesToAdaptor() {
    GuidList visible = guidListOf("0-4-5");
    when(adaptor.findObjectsVisibleToCommunities(eq(List.of("Default")), eq(ObjectTypeEnum.TEMPLATE)))
        .thenReturn(visible);

    GuidList out =
        resource.findObjectsVisibleToCommunities(List.of("Default"), ObjectTypeEnum.TEMPLATE);

    assertSame(visible, out);
    verify(adaptor)
        .findObjectsVisibleToCommunities(eq(List.of("Default")), eq(ObjectTypeEnum.TEMPLATE));
  }

  @Test
  public void findObjectsVisibleToCommunitiesWithoutCommunitiesReturnsEmptyList() {
    assertNotNull(resource.findObjectsVisibleToCommunities(null, null));
    assertTrue(resource.findObjectsVisibleToCommunities(null, null).isEmpty());
    assertTrue(resource.findObjectsVisibleToCommunities(List.of(), ObjectTypeEnum.TEMPLATE).isEmpty());
    verify(adaptor, never()).findObjectsVisibleToCommunities(any(), any());
  }

  @Test
  public void findObjectsVisibleToCommunitiesAdaptorNullReturnsEmptyList() {
    when(adaptor.findObjectsVisibleToCommunities(any(), any())).thenReturn(null);

    GuidList out =
        resource.findObjectsVisibleToCommunities(List.of("UnknownCommunity"), null);

    assertNotNull(out);
    assertTrue(out.isEmpty());
  }

  @Test
  public void findObjectsVisibleToCommunitiesWrapsAdaptorFailure() {
    when(adaptor.findObjectsVisibleToCommunities(any(), any()))
        .thenThrow(new RuntimeException("denied"));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.findObjectsVisibleToCommunities(List.of("Default"), null));
    assertEquals(500, ex.getResponse().getStatus());
  }
}
