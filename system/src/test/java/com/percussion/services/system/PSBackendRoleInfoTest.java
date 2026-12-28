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
package com.percussion.services.system;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.when;

import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.PSGuidManagerLocator;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.guidmgr.impl.PSGuidManager;
import com.percussion.services.security.IPSBackEndRoleMgr;
import com.percussion.services.security.PSRoleMgrLocator;
import com.percussion.services.security.data.PSBackEndRole;
import com.percussion.services.security.data.PSCommunityRoleAssociation;
import com.percussion.services.system.PSAssignmentTypeHelper.PSBackendRoleInfo;
import com.percussion.utils.guid.IPSGuid;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.apache.commons.collections.CollectionUtils;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;

/**
 * Hermetic salvage of {@code PSAssignmentTypeHelperTest#testBackEndRoleInfo} in #9324.
 *
 * <p>The original test exercised {@link PSBackendRoleInfo}'s role-name/id and community-role
 * caching against backend roles persisted by the live Spring/Hibernate stack. The caching logic
 * under test is pure in-memory translation, so the role-manager and GUID-manager locators are
 * stubbed here: the GUID manager is a real {@link PSGuidManager} (GUID construction is pure) and
 * the back-end role manager is a Mockito fake serving the same fixture data the live test relied
 * on (roles Admin/Editor/Author and the EI/CI community-member roles mapped to communities
 * 1001/1002/1003). The DB-backed assignment flows of the original class remain archived under
 * {@code system/src/test/legacy-batch3-9324/} with integration coverage tracked by #9451.
 */
public class PSBackendRoleInfoTest {

  /** Role name to fixture role id, mirroring the seeded roles the live test assumed. */
  private static final Map<String, Long> ROLE_IDS =
      Map.of(
          "Admin", 1L,
          "Editor", 2L,
          "Author", 3L,
          "EI_Admin_Members", 4L,
          "EI_Members", 5L,
          "CI_Members", 6L);

  /** Fixture role id to community id for the community-member roles. */
  private static final Map<Long, Long> ROLE_COMMUNITIES =
      Map.of(4L, 1001L, 5L, 1002L, 6L, 1003L);

  /**
   * Tests the {@link PSBackendRoleInfo} inner class of the {@link PSAssignmentTypeHelper} class.
   * Assertions are carried over verbatim from the archived live test.
   */
  @Test
  public void testBackEndRoleInfo() {
    IPSBackEndRoleMgr roleMgr = mock(IPSBackEndRoleMgr.class);
    when(roleMgr.findRolesByName(any(String.class)))
        .thenAnswer(
            invocation -> {
              String name = invocation.getArgument(0);
              Long id = ROLE_IDS.get(name);
              if (id == null) {
                return List.of();
              }
              PSBackEndRole role = new PSBackEndRole();
              role.setId(id);
              role.setName(name);
              return List.of(role);
            });
    when(roleMgr.findCommunitiesByRole(any()))
        .thenAnswer(
            invocation -> {
              List<IPSGuid> roleGuids = invocation.getArgument(0);
              List<PSCommunityRoleAssociation> associations = new ArrayList<>();
              for (IPSGuid roleGuid : roleGuids) {
                Long communityId = ROLE_COMMUNITIES.get(roleGuid.longValue());
                if (communityId != null) {
                  associations.add(
                      new PSCommunityRoleAssociation(
                          new PSGuid(PSTypeEnum.COMMUNITY_DEF, communityId),
                          new PSGuid(PSTypeEnum.ROLE, roleGuid.longValue())));
                }
              }
              return associations;
            });

    PSGuidManager guidManager = new PSGuidManager();
    try (MockedStatic<PSGuidManagerLocator> guidLocator = mockStatic(PSGuidManagerLocator.class);
        MockedStatic<PSRoleMgrLocator> roleLocator = mockStatic(PSRoleMgrLocator.class)) {
      guidLocator.when(PSGuidManagerLocator::getGuidMgr).thenReturn(guidManager);
      roleLocator.when(PSRoleMgrLocator::getBackEndRoleManager).thenReturn(roleMgr);

      PSBackendRoleInfo roleInfo = new PSBackendRoleInfo();
      List<IPSGuid> commIds = new ArrayList<>();
      List<String> roleNames = new ArrayList<>();

      // test empty
      doRoleInfoTest(roleInfo, roleNames, commIds, guidManager);

      roleNames.add("Admin");
      roleNames.add("Editor");
      doRoleInfoTest(roleInfo, roleNames, commIds, guidManager);

      // ensure cache is ok
      doRoleInfoTest(roleInfo, roleNames, commIds, guidManager);

      // now add and test mix of cached and new
      roleNames.add(1, "Author");
      doRoleInfoTest(roleInfo, roleNames, commIds, guidManager);

      // do the same for community roles
      roleNames.add(1, "EI_Admin_Members");
      commIds.add(guidManager.makeGuid(1001, PSTypeEnum.COMMUNITY_DEF));
      roleNames.add("EI_Members");
      commIds.add(guidManager.makeGuid(1002, PSTypeEnum.COMMUNITY_DEF));
      doRoleInfoTest(roleInfo, roleNames, commIds, guidManager);

      roleNames.add("CI_Members");
      commIds.add(guidManager.makeGuid(1003, PSTypeEnum.COMMUNITY_DEF));
      doRoleInfoTest(roleInfo, roleNames, commIds, guidManager);
      // ensure cache is ok
      doRoleInfoTest(roleInfo, roleNames, commIds, guidManager);

      // now test with everything coming from the cache
      roleNames.clear();
      roleNames.add("EI_Admin_Members");
      roleNames.add("EI_Members");
      roleNames.add("CI_Members");
      doRoleInfoTest(roleInfo, roleNames, commIds, guidManager);
    }
  }

  /**
   * Test that the supplied {@link PSBackendRoleInfo} instance can translate the supplied {@code
   * roleNames} to role ids and back as well as load community relationships.
   *
   * @param roleInfo The role info class to use
   * @param roleNames The list of names to check, assumed not {@code null}, may be empty.
   * @param commIds The list of communities that the roles should be associated with, assumed not
   *     {@code null}, may be empty.
   * @param guidManager GUID manager used to build fixture GUIDs, never {@code null}
   */
  private void doRoleInfoTest(
      PSBackendRoleInfo roleInfo,
      List<String> roleNames,
      List<IPSGuid> commIds,
      PSGuidManager guidManager) {
    Set<Long> roleIds = roleInfo.getBackendRoleIds(roleNames);
    assertEquals(roleNames.size(), roleIds.size());
    assertTrue(CollectionUtils.isEqualCollection(roleNames, roleInfo.getBackendRoleNames(roleIds)));
    List<IPSGuid> roleGuids = new ArrayList<>();
    for (Long roleId : roleIds) {
      roleGuids.add(guidManager.makeGuid(roleId, PSTypeEnum.ROLE));
    }

    if (!roleGuids.isEmpty()) {
      List<IPSGuid> assocCommIds = new ArrayList<>();
      for (PSCommunityRoleAssociation cra : roleInfo.getCommunityRoleAssociations(roleGuids)) {
        assocCommIds.add(guidManager.makeGuid(cra.getCommunityId(), PSTypeEnum.COMMUNITY_DEF));
      }
      assertTrue(CollectionUtils.isEqualCollection(commIds, assocCommIds));
    }
  }
}
