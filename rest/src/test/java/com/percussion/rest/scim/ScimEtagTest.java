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

package com.percussion.rest.scim;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/** Strong ETag / meta.version derivation for SCIM users and groups (#9194). */
@Tag("UnitTest")
public class ScimEtagTest {

  private static ScimUser alice() {
    ScimUser user = new ScimUser();
    user.setId("alice");
    user.setUserName("alice");
    user.setDisplayName("alice");
    user.setActive(Boolean.TRUE);
    user.setEmails(List.of(new ScimEmail("alice@example.com", "work", Boolean.TRUE)));
    user.setGroups(List.of(new ScimGroupRef("Editors")));
    return user;
  }

  @Test
  public void userEtagIsStrongQuotedAndStableForSameState() {
    String first = ScimEtag.forUser(alice());
    String second = ScimEtag.forUser(alice());

    assertEquals(first, second);
    assertTrue(first.startsWith("\"") && first.endsWith("\""), first);
    assertTrue(first.length() > 2, first);
  }

  @Test
  public void userEtagChangesWhenStateChanges() {
    String base = ScimEtag.forUser(alice());

    ScimUser emailChanged = alice();
    emailChanged.setEmails(List.of(new ScimEmail("other@example.com", "work", Boolean.TRUE)));
    assertNotEquals(base, ScimEtag.forUser(emailChanged));

    ScimUser inactive = alice();
    inactive.setActive(Boolean.FALSE);
    assertNotEquals(base, ScimEtag.forUser(inactive));

    ScimUser groupsChanged = alice();
    groupsChanged.setGroups(List.of(new ScimGroupRef("Editors"), new ScimGroupRef("Authors")));
    assertNotEquals(base, ScimEtag.forUser(groupsChanged));
  }

  @Test
  public void userEtagIsIndependentOfGroupOrder() {
    ScimUser one = alice();
    one.setGroups(List.of(new ScimGroupRef("Editors"), new ScimGroupRef("Authors")));
    ScimUser two = alice();
    two.setGroups(List.of(new ScimGroupRef("Authors"), new ScimGroupRef("Editors")));

    assertEquals(ScimEtag.forUser(one), ScimEtag.forUser(two));
  }

  @Test
  public void groupEtagChangesWithMembershipAndIsOrderIndependent() {
    ScimGroup group = new ScimGroup();
    group.setId("Editors");
    group.setDisplayName("Editors");
    group.setMembers(List.of(new ScimGroupRef("alice"), new ScimGroupRef("bob")));

    String base = ScimEtag.forGroup(group);
    assertTrue(base.startsWith("\"") && base.endsWith("\""), base);

    ScimGroup reordered = new ScimGroup();
    reordered.setId("Editors");
    reordered.setDisplayName("Editors");
    reordered.setMembers(List.of(new ScimGroupRef("bob"), new ScimGroupRef("alice")));
    assertEquals(base, ScimEtag.forGroup(reordered));

    ScimGroup changed = new ScimGroup();
    changed.setId("Editors");
    changed.setDisplayName("Editors");
    changed.setMembers(List.of(new ScimGroupRef("alice")));
    assertNotEquals(base, ScimEtag.forGroup(changed));
  }

  @Test
  public void etagChangesWhenLastModifiedChanges() {
    ScimUser original = alice();
    original.setMeta(new ScimMeta("User", null));
    original.getMeta().setLastModified("2026-01-01T00:00:00Z");
    ScimUser touched = alice();
    touched.setMeta(new ScimMeta("User", null));
    touched.getMeta().setLastModified("2026-02-01T00:00:00Z");
    assertNotEquals(ScimEtag.forUser(original), ScimEtag.forUser(touched));

    ScimGroup group = new ScimGroup();
    group.setId("Editors");
    group.setDisplayName("Editors");
    group.setMeta(new ScimMeta("Group", null));
    group.getMeta().setLastModified("2026-01-01T00:00:00Z");
    ScimGroup touchedGroup = new ScimGroup();
    touchedGroup.setId("Editors");
    touchedGroup.setDisplayName("Editors");
    touchedGroup.setMeta(new ScimMeta("Group", null));
    touchedGroup.getMeta().setLastModified("2026-02-01T00:00:00Z");
    assertNotEquals(ScimEtag.forGroup(group), ScimEtag.forGroup(touchedGroup));
  }

  @Test
  public void userEtagChangesWhenEnterpriseExtensionChanges() {
    String base = ScimEtag.forUser(alice());

    ScimUser withEnterprise = alice();
    ScimEnterpriseUser enterprise = new ScimEnterpriseUser();
    enterprise.setEmployeeNumber("E-100");
    enterprise.setDepartment("Engineering");
    ScimEnterpriseManager manager = new ScimEnterpriseManager("boss");
    manager.setDisplayName("Boss Person");
    enterprise.setManager(manager);
    withEnterprise.setEnterpriseUser(enterprise);
    assertNotEquals(base, ScimEtag.forUser(withEnterprise));

    ScimUser departmentChanged = alice();
    ScimEnterpriseUser other = new ScimEnterpriseUser();
    other.setEmployeeNumber("E-100");
    other.setDepartment("Operations");
    other.setManager(manager);
    departmentChanged.setEnterpriseUser(other);
    assertNotEquals(ScimEtag.forUser(withEnterprise), ScimEtag.forUser(departmentChanged));

    // An all-blank extension is canonically absent: same ETag as no extension.
    ScimUser blank = alice();
    blank.setEnterpriseUser(new ScimEnterpriseUser());
    assertEquals(base, ScimEtag.forUser(blank));
  }

  @Test
  public void nullResourcesHaveNoEtag() {
    assertNull(ScimEtag.forUser(null));
    assertNull(ScimEtag.forGroup(null));
  }
}
