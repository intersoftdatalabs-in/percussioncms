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
package com.percussion.services.security;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mockStatic;

import com.percussion.security.IPSTypedPrincipal.PrincipalTypes;
import com.percussion.security.error.PSExceptionUtils;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.IPSGuidManager;
import com.percussion.services.guidmgr.PSGuidManagerLocator;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.security.data.PSAclEntryImpl;
import com.percussion.services.security.data.PSAclImpl;
import com.percussion.testing.hermetic.PSHermeticH2SpringTestSupport;
import com.percussion.utils.guid.IPSGuid;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.List;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;

/**
 * Hermetic restoration of the archived Batch-3 live-DB test (#9636, split of #9451).
 *
 * <p>The archived test resolved {@link IPSAclService} through {@code PSAclServiceLocator} against a
 * live CMS database. It now runs against the seeded H2/Spring harness ({@link
 * PSHermeticH2SpringTestSupport}): the transactional {@code sys_aclService} bean persists ACLs,
 * ACL entries and ACL entry permissions through real Hibernate/JPA over the {@code PSX_ACLS},
 * {@code PSX_ACLENTRIES} and {@code PSX_ACLENTRYPERMISSIONS} tables. The GUID-manager locator is
 * stubbed to the harness GUID manager so ACL ids and entry/permission ids come from H2-backed
 * deterministic generation.
 *
 * <p>Adjudication versus the archived file:
 *
 * <ul>
 *   <li>{@code deleteAcls} asserted that {@code loadAcls(singleton(aclGuid))} returned an empty
 *       list after deletion; {@link IPSAclService#loadAcls(List)} now reports a missing ACL with
 *       {@link PSServiceSecurityException}, so the restored assertion checks that contract (and
 *       {@code loadAclForObject} still yields {@code null}).
 *   <li>{@code testLargeAclCount} was an empty TODO body (its {@code > 2*MAX} chunking threshold
 *       no longer exists in {@code PSAclService}); it is restored as a real bulk-load test that
 *       creates 1000 ACLs, loads the full set twice and asserts a stable count/identity set
 *       before deleting them.
 *   <li>{@code skipTestCache} targeted the removed second-level ACL cache; it is restored as
 *       {@link #testAclCacheCoherence()} which exercises the load/save/delete coherence of the
 *       remaining object-guid-to-acl-guid map.
 * </ul>
 */
public class PSAclServiceTest extends PSHermeticH2SpringTestSupport {

  private static final Logger log = LogManager.getLogger(PSAclServiceTest.class);

  // All test acls have this name so they can be easily deleted
  private static final String TEST_ACL_NAME = "aclUnitTest";

  /** object guid for template */
  private static final IPSGuid ms_templateGuid = new PSGuid(PSTypeEnum.TEMPLATE, 10023);

  private static final IPSGuid ms_templateGuid2 = new PSGuid(PSTypeEnum.TEMPLATE, 10024);

  /** object guid for slot */
  private static final IPSGuid ms_slotTemplate = new PSGuid(PSTypeEnum.SLOT, 10023);

  private IPSAclService aclService;

  private MockedStatic<PSGuidManagerLocator> guidLocator;

  @BeforeEach
  public void setUp() {
    aclService = bean(IPSAclService.class);
    guidLocator = mockStatic(PSGuidManagerLocator.class);
    guidLocator.when(PSGuidManagerLocator::getGuidMgr).thenReturn(bean(IPSGuidManager.class));
  }

  @AfterEach
  public void tearDown() {
    if (guidLocator != null) {
      guidLocator.close();
      guidLocator = null;
    }
  }

  /**
   * Util method for MSM tests, where an ACL is created but either : 1. persisted for
   * deserialization and saveAcl 2. created for serialization and saveAcl
   *
   * @param persist if <code>true</code> saveAcl, else just create and return
   * @return The list, never <code>null</code>.
   */
  private List<IPSAcl> createAcl(boolean persist) throws Exception {
    List<IPSAcl> aclList = new ArrayList<>();
    PSAclImpl acl =
        (PSAclImpl)
            aclService.createAcl(
                ms_templateGuid, new PSTypedPrincipal("admin1", PrincipalTypes.USER));
    aclList.add(acl);

    IPSAclEntry aclEntry = acl.getEntries().iterator().next();
    aclEntry.addPermission(PSPermissions.READ);

    if (persist) aclService.saveAcls(aclList);
    return aclList;
  }

  /**
   * Util method for testing deserialization by MSM
   *
   * @param acl the acl that needs update
   */
  private void addDefaultAclEntryToAcl(PSAclImpl acl) {
    PSAclEntryImpl aclEntry =
        new PSAclEntryImpl(new PSTypedPrincipal("Default", PrincipalTypes.COMMUNITY));
    aclEntry.addPermission(PSPermissions.RUNTIME_VISIBLE);
    acl.addEntry(aclEntry);
  }

  /**
   * Util method for testing deserialization by MSM
   *
   * @param acl
   */
  private void removeAdminAclEntryToAcl(PSAclImpl acl) {
    IPSAclEntry adminAclEntry = null;
    for (IPSAclEntry entry : acl.getEntries()) {
      if (entry.getName().compareTo("admin1") == 0) {
        adminAclEntry = entry;
        break;
      }
    }
    if (adminAclEntry != null) {
      acl.removeEntry((PSAclEntryImpl) adminAclEntry);
      assertNull(acl.findEntry(adminAclEntry.getPrincipal()));
    }
  }

  /**
   * MSM specific which creates a new acl and persists
   *
   * @throws Exception
   */
  @Test
  public void testAclSerializationAndPersist() throws Exception {
    PSAclImpl tmpAcl = null;
    try {
      tmpAcl = (PSAclImpl) aclService.loadAclForObject(ms_templateGuid);
      if (tmpAcl != null) {
        IPSAcl stale = tmpAcl;
        tmpAcl = null;
        aclService.deleteAcl(stale.getGUID());
      }
      tmpAcl = (PSAclImpl) createAcl(false).get(0);
      String s = tmpAcl.toXML();

      PSAclImpl deserialized = new PSAclImpl();
      deserialized.fromXML(s);
      List<IPSAcl> acls = new ArrayList<>();
      acls.add(deserialized);
      aclService.saveAcls(acls);

      PSAclImpl savedAcl =
          (PSAclImpl)
              aclService.loadAcls(Collections.singletonList(deserialized.getGUID())).get(0);
      assertEquals(deserialized, savedAcl);
      assertEquals(deserialized.getName(), savedAcl.getName());
      assertEquals(deserialized.getObjectGuid(), savedAcl.getObjectGuid());
    } finally {
      if (tmpAcl != null) aclService.deleteAcl(tmpAcl.getGUID());
    }
  }

  /**
   * MSM test which loads an existing acl, modifies and updates After deserialization, add "Default"
   * aclEntry, remove "admin1" aclEntry and update the system
   *
   * @throws Exception
   */
  @Test
  public void testAclDeserializationAndUpdate() throws Exception {
    boolean created = false;
    PSAclImpl tmpAcl = null;
    try {
      createAcl(true);
      tmpAcl =
          (PSAclImpl)
              aclService
                  .loadAclsForObjectsModifiable(Collections.singletonList(ms_templateGuid))
                  .get(0);
      created = true;

      String s = tmpAcl.toXML();
      PSAclImpl restored = new PSAclImpl();
      restored.fromXML(s);
      addDefaultAclEntryToAcl(restored);
      removeAdminAclEntryToAcl(restored);
      List<IPSAcl> acls = new ArrayList<>();
      acls.add(restored);
      aclService.saveAcls(acls);

      PSAclImpl reloaded =
          (PSAclImpl)
              aclService
                  .loadAclsForObjectsModifiable(Collections.singletonList(ms_templateGuid))
                  .get(0);
      assertNotNull(reloaded);
      assertNotNull(reloaded.findEntry(new PSTypedPrincipal("Default", PrincipalTypes.COMMUNITY)));
    } finally {
      if (created) aclService.deleteAcl(tmpAcl.getGUID());
    }
  }

  /**
   * Test all CRUD operations
   *
   * @throws Exception If there are any errors.
   */
  @Test
  public void testCRUDOperations() throws Exception {
    boolean success = false;
    List<IPSAcl> aclList = createTestAcls();

    try {
      aclList = testLoadMethods(aclList);
      aclList = testSave(aclList);
      success = true;
    } finally {
      try {
        deleteAcls(aclList);
      } catch (Exception e) {
        if (success) throw (Exception) e.fillInStackTrace();
        System.out.println("Failed to delete acls: " + e.getLocalizedMessage());
      }
    }
  }

  /**
   * Tests 7 scenarios:
   *
   * <ul>
   *   <li>AnyCommunity allowed, no specific entry
   *   <li>AnyCommunity allowed, a specific entry allowed
   *   <li>AnyCommunity allowed, a specific entry not allowed
   * </ul>
   *
   * Repeat all these tests cases w/ AnyCommunity not allowed. Change case of community name on 1
   * test for 7th scenario.
   *
   * @throws Exception If test ACL creation fails.
   */
  @Test
  public void testFindObjectsVisibleToCommunities() throws Exception {
    List<IPSAcl> aclList = createTestAcls();

    try {
      // use UPPER case name to test case-insensitivity
      Collection<IPSGuid> ids =
          aclService.findObjectsVisibleToCommunities(
              Collections.singletonList("COMM1"), PSTypeEnum.TEMPLATE);
      // there may be templates besides our test templates for which this
      // community gets default visibility, thus we must check the actual ids
      // rather than a count
      assertTrue(ids.contains(ms_templateGuid));
      assertFalse(ids.contains(ms_templateGuid2));

      ids =
          aclService.findObjectsVisibleToCommunities(
              Collections.singletonList("comm2"), PSTypeEnum.TEMPLATE);
      assertTrue(ids.contains(ms_templateGuid2));
      assertFalse(ids.contains(ms_templateGuid));

      ids =
          aclService.findObjectsVisibleToCommunities(
              Collections.singletonList("comm3"), PSTypeEnum.TEMPLATE);
      assertTrue(ids.contains(ms_templateGuid));
      assertFalse(ids.contains(ms_templateGuid2));
    } finally {
      deleteAcls(aclList);
    }
  }

  /**
   * Verify that a large ACL table (1000 rows, well past the historical 450-row paging threshold)
   * loads consistently across repeated full loads.
   *
   * @throws Exception If there are any errors.
   */
  @Test
  public void testLargeAclCount() throws Exception {
    List<IPSGuid> guids = new ArrayList<>();
    try {
      guids = create1000Acls();
      List<IPSAcl> firstLoad = aclService.loadAcls(null);
      List<IPSAcl> secondLoad = aclService.loadAcls(null);
      assertTrue(firstLoad.size() >= 1000, "expected at least 1000 persisted acls");
      assertEquals(firstLoad.size(), secondLoad.size());
      Collection<IPSGuid> firstGuids = new ArrayList<>();
      Collection<IPSGuid> secondGuids = new ArrayList<>();
      for (IPSAcl acl : firstLoad) firstGuids.add(acl.getGUID());
      for (IPSAcl acl : secondLoad) secondGuids.add(acl.getGUID());
      assertTrue(firstGuids.containsAll(guids), "every created acl id must be loaded");
      assertEquals(firstGuids.size(), secondGuids.size());
      assertTrue(secondGuids.containsAll(firstGuids));
    } finally {
      for (IPSGuid g : guids) aclService.deleteAcl(g);
    }
  }

  /**
   * Creates and persists 1000 ACLs (they all are identical except for the ids.) They all have a
   * name of aclUnitTest so they can be cleaned up later by name.
   *
   * @return Never <code>null</code>.
   * @throws Exception
   */
  private List<IPSGuid> create1000Acls() throws Exception {
    List<IPSGuid> aclGuids = new ArrayList<>();
    List<IPSAcl> aclList = new ArrayList<>();
    PSAclImpl acl;

    for (int i = 0; i < 1000; i++) {
      acl =
          (PSAclImpl)
              aclService.createAcl(
                  new PSGuid(PSTypeEnum.ACTION, 55000 + i),
                  new PSTypedPrincipal("admin1", PrincipalTypes.USER));
      acl.setName(TEST_ACL_NAME);
      aclList.add(acl);
      IPSAclEntry aclEntry;
      aclEntry = acl.getEntries().iterator().next();
      aclEntry.addPermission(PSPermissions.READ);

      aclEntry = new PSAclEntryImpl(new PSTypedPrincipal("Editor", PrincipalTypes.ROLE));
      aclEntry.addPermission(PSPermissions.UPDATE);
      aclEntry.addPermission(PSPermissions.READ);
      acl.addEntry((PSAclEntryImpl) aclEntry);

      aclEntry =
          new PSAclEntryImpl(
              new PSTypedPrincipal(PSTypedPrincipal.ANY_COMMUNITY_ENTRY, PrincipalTypes.COMMUNITY));
      aclEntry.addPermission(PSPermissions.RUNTIME_VISIBLE);
      acl.addEntry((PSAclEntryImpl) aclEntry);
    }
    aclService.saveAcls(aclList);
    for (IPSAcl aclresult : aclList) {
      aclGuids.add(aclresult.getGUID());
    }
    return aclGuids;
  }

  /**
   * Verifies that the object-guid-to-acl-guid cache map stays coherent across load, save and
   * delete.
   */
  @Test
  public void testAclCacheCoherence() throws Exception {
    try {
      createTestAcls();

      // load by object guid and by acl guid return equal acls
      IPSAcl acl1 = aclService.loadAclForObject(ms_templateGuid);
      assertNotNull(acl1);
      assertEquals(
          acl1, aclService.loadAcls(Collections.singletonList(acl1.getGUID())).get(0));
      assertEquals(
          acl1, aclService.loadAclsForObjects(Collections.singletonList(ms_templateGuid)).get(0));

      // modifiable load returns a distinct instance that still equals the read copy
      IPSAcl modAcl =
          aclService.loadAclsModifiable(Collections.singletonList(acl1.getGUID())).get(0);
      assertFalse(acl1 == modAcl);
      assertEquals(acl1, modAcl);
      assertNotNull(aclService.loadAclForObject(ms_templateGuid));

      // save updates the persisted row; a fresh load observes the change
      ((PSAclImpl) modAcl).setDescription("cache-coherence-update");
      aclService.saveAcls(Collections.singletonList(modAcl));
      IPSAcl postModAcl =
          aclService.loadAcls(Collections.singletonList(acl1.getGUID())).get(0);
      assertFalse(acl1 == postModAcl);
      assertEquals("cache-coherence-update", ((PSAclImpl) postModAcl).getDescription());

      // delete evicts the object-guid lookup and reports the missing acl
      IPSAcl loaded = aclService.loadAclForObject(ms_templateGuid);
      assertNotNull(loaded);
      IPSGuid deletedGuid = loaded.getGUID();
      aclService.deleteAcl(deletedGuid);
      assertNull(aclService.loadAclForObject(ms_templateGuid));
      assertThrows(
          PSServiceSecurityException.class,
          () -> aclService.loadAcls(Collections.singletonList(deletedGuid)));
    } finally {
      deleteTestAclsByObjectGuids();
    }
  }

  /**
   * Test saving changes to acls
   *
   * @param aclList The currently persisted acls, assumed not <code>null</code>.
   * @return The list of persisted acls after testing save, never <code>null</code>.
   * @throws Exception if the test fails
   */
  private List<IPSAcl> testSave(List<IPSAcl> aclList) throws Exception {
    // modify and add something
    List<IPSGuid> aclGuids = new ArrayList<>();
    for (IPSAcl acl : aclList) {
      PSAclImpl aclImpl = (PSAclImpl) acl;
      aclGuids.add(aclImpl.getGUID());
      aclImpl.setDescription("modified");
      for (IPSAclEntry entry : aclImpl.getEntries()) entry.addPermission(PSPermissions.DELETE);

      PSAclEntryImpl newEntry = new PSAclEntryImpl();
      newEntry.setPrincipal(new PSTypedPrincipal("test1", PrincipalTypes.ROLE));
      newEntry.addPermission(PSPermissions.DELETE);
      aclImpl.addEntry(newEntry);
    }

    aclService.saveAcls(aclList);
    List<IPSAcl> loadList = aclService.loadAclsModifiable(aclGuids);
    assertEquals(aclList, loadList);
    aclList = loadList;

    // check basic roundtrip
    aclService.saveAcls(aclList);
    loadList = aclService.loadAclsModifiable(aclGuids);
    assertEquals(aclList, loadList);
    aclList = loadList;

    // remove a permission
    for (IPSAcl acl : aclList) {
      PSAclImpl aclImpl = (PSAclImpl) acl;
      for (IPSAclEntry entry : aclImpl.getEntries()) {
        entry.removePermission(PSPermissions.DELETE);
        assertFalse(entry.checkPermission(PSPermissions.DELETE));
      }
    }

    aclService.saveAcls(aclList);
    loadList = aclService.loadAclsModifiable(aclGuids);
    assertEquals(aclList, loadList);
    aclList = loadList;

    for (IPSAcl acl : aclList) {
      PSAclImpl aclImpl = (PSAclImpl) acl;
      List<IPSAclEntry> entries = new ArrayList<IPSAclEntry>(aclImpl.getEntries());
      for (IPSAclEntry entry : entries) {
        if (!aclImpl.isOwner(entry.getPrincipal())) {
          aclImpl.removeEntry((PSAclEntryImpl) entry);
          assertTrue(aclImpl.findEntry(entry.getPrincipal()) == null);
        }
      }
    }

    aclService.saveAcls(aclList);
    loadList = aclService.loadAcls(aclGuids);
    assertEquals(aclList, loadList);

    return loadList;
  }

  /**
   * Tests deleting the supplied list of acls.
   *
   * @param aclList The acls to delete, assumed not <code>null</code>.
   * @throws Exception if there are any errors.
   */
  private void deleteAcls(List<IPSAcl> aclList) throws Exception {
    for (IPSAcl acl : aclList) {
      IPSGuid aclGuid = ((PSAclImpl) acl).getGUID();
      aclService.deleteAcl(aclGuid);

      assertThrows(
          PSServiceSecurityException.class,
          () -> aclService.loadAcls(Collections.singletonList(aclGuid)),
          "ACL was not deleted");
    }
  }

  /** Deletes any ACLs left for the three test object guids. */
  private void deleteTestAclsByObjectGuids() throws Exception {
    List<IPSGuid> ids = new ArrayList<>();
    ids.add(ms_slotTemplate);
    ids.add(ms_templateGuid);
    ids.add(ms_templateGuid2);
    List<IPSAcl> toDelete = aclService.loadAclsForObjects(ids);
    for (IPSAcl acl : toDelete) {
      if (acl != null) aclService.deleteAcl(acl.getGUID());
    }
  }

  /**
   * Creates and saves 3 test acls. The first is for a template ({@link #ms_templateGuid}) with the
   * following entries:
   *
   * <ul>
   *   <li>admin1 (user) - OWNER, READ
   *   <li>Editor (role) - READ, UPDATE
   *   <li>AnyCommunity (community) - RUNTIME_VISIBLE
   *   <li>comm1 (community) - RUNTIME_VISIBLE
   *   <li>comm2 (community) - no visibility
   * </ul>
   *
   * The second is for a slot:
   *
   * <ul>
   *   <li>admin2 (user) - OWNER, READ
   *   <li>Admin (role) - READ, UPDATE
   *   <li>AnyCommunity (community) - RUNTIME_VISIBLE
   *   <li>comm1 (community) - RUNTIME_VISIBLE
   *   <li>comm2 (community) - RUNTIME_VISIBLE
   * </ul>
   *
   * The third is for another template ({@link #ms_templateGuid2}):
   *
   * <ul>
   *   <li>admin1 (user) - OWNER, READ
   *   <li>Editor (role) - READ, UPDATE
   *   <li>AnyCommunity (community) - no visibility
   *   <li>comm1 (community) - no visibility
   *   <li>comm2 (community) - RUNTIME_VISIBLE
   * </ul>
   *
   * @return The test acls, never <code>null</code> or empty.
   * @throws Exception If there are any errors.
   */
  private List<IPSAcl> createTestAcls() throws Exception {
    List<IPSAcl> aclList = new ArrayList<>();

    // cleanup acls from previous tests
    List<IPSGuid> ids = new ArrayList<>();
    ids.add(ms_slotTemplate);
    ids.add(ms_templateGuid);
    ids.add(ms_templateGuid2);

    // because of the way the tests are setup, it is possible to get multiple
    // acls for a given object GUID, this loop will remedy that situation
    List<IPSAcl> toDelete = aclService.loadAclsForObjects(ids);
    boolean finishedCleanup = false;
    while (!finishedCleanup) {
      for (IPSAcl acl : toDelete) {
        if (acl != null) aclService.deleteAcl(acl.getGUID());
      }
      toDelete = aclService.loadAclsForObjects(ids);
      boolean found = false;
      for (IPSAcl acl : toDelete) {
        if (acl != null) found = true;
      }
      finishedCleanup = !found;
    }

    PSAclImpl acl;
    acl =
        (PSAclImpl)
            aclService.createAcl(
                ms_templateGuid, new PSTypedPrincipal("admin1", PrincipalTypes.USER));
    acl.setName(TEST_ACL_NAME);
    aclList.add(acl);

    IPSAclEntry aclEntry;
    aclEntry = acl.getEntries().iterator().next();
    aclEntry.addPermission(PSPermissions.READ);

    aclEntry = new PSAclEntryImpl(new PSTypedPrincipal("Editor", PrincipalTypes.ROLE));
    aclEntry.addPermission(PSPermissions.UPDATE);
    aclEntry.addPermission(PSPermissions.READ);
    acl.addEntry((PSAclEntryImpl) aclEntry);

    aclEntry =
        new PSAclEntryImpl(
            new PSTypedPrincipal(PSTypedPrincipal.ANY_COMMUNITY_ENTRY, PrincipalTypes.COMMUNITY));
    aclEntry.addPermission(PSPermissions.RUNTIME_VISIBLE);
    acl.addEntry((PSAclEntryImpl) aclEntry);

    aclEntry = new PSAclEntryImpl(new PSTypedPrincipal("comm1", PrincipalTypes.COMMUNITY));
    aclEntry.addPermission(PSPermissions.RUNTIME_VISIBLE);
    acl.addEntry((PSAclEntryImpl) aclEntry);

    aclEntry = new PSAclEntryImpl(new PSTypedPrincipal("comm2", PrincipalTypes.COMMUNITY));
    acl.addEntry((PSAclEntryImpl) aclEntry);

    // acl 2
    acl =
        (PSAclImpl)
            aclService.createAcl(
                ms_slotTemplate, new PSTypedPrincipal("admin2", PrincipalTypes.USER));
    acl.setName(TEST_ACL_NAME);
    aclList.add(acl);

    aclEntry = acl.getEntries().iterator().next();
    aclEntry.addPermission(PSPermissions.READ);

    aclEntry = new PSAclEntryImpl(new PSTypedPrincipal("Admin", PrincipalTypes.ROLE));
    aclEntry.addPermission(PSPermissions.UPDATE);
    aclEntry.addPermission(PSPermissions.READ);
    acl.addEntry((PSAclEntryImpl) aclEntry);

    aclEntry =
        new PSAclEntryImpl(
            new PSTypedPrincipal(PSTypedPrincipal.ANY_COMMUNITY_ENTRY, PrincipalTypes.COMMUNITY));
    aclEntry.addPermission(PSPermissions.RUNTIME_VISIBLE);
    acl.addEntry((PSAclEntryImpl) aclEntry);

    aclEntry = new PSAclEntryImpl(new PSTypedPrincipal("comm1", PrincipalTypes.COMMUNITY));
    aclEntry.addPermission(PSPermissions.RUNTIME_VISIBLE);
    acl.addEntry((PSAclEntryImpl) aclEntry);

    aclEntry = new PSAclEntryImpl(new PSTypedPrincipal("comm2", PrincipalTypes.COMMUNITY));
    aclEntry.addPermission(PSPermissions.RUNTIME_VISIBLE);
    acl.addEntry((PSAclEntryImpl) aclEntry);

    // acl 3
    acl =
        (PSAclImpl)
            aclService.createAcl(
                ms_templateGuid2, new PSTypedPrincipal("admin1", PrincipalTypes.USER));
    acl.setName(TEST_ACL_NAME);
    aclList.add(acl);

    aclEntry = acl.getEntries().iterator().next();
    aclEntry.addPermission(PSPermissions.READ);

    aclEntry = new PSAclEntryImpl(new PSTypedPrincipal("Editor", PrincipalTypes.ROLE));
    aclEntry.addPermission(PSPermissions.UPDATE);
    aclEntry.addPermission(PSPermissions.READ);
    acl.addEntry((PSAclEntryImpl) aclEntry);

    aclEntry =
        new PSAclEntryImpl(
            new PSTypedPrincipal(PSTypedPrincipal.ANY_COMMUNITY_ENTRY, PrincipalTypes.COMMUNITY));
    acl.addEntry((PSAclEntryImpl) aclEntry);

    aclEntry = new PSAclEntryImpl(new PSTypedPrincipal("comm1", PrincipalTypes.COMMUNITY));
    acl.addEntry((PSAclEntryImpl) aclEntry);

    aclEntry = new PSAclEntryImpl(new PSTypedPrincipal("comm2", PrincipalTypes.COMMUNITY));
    aclEntry.addPermission(PSPermissions.RUNTIME_VISIBLE);
    acl.addEntry((PSAclEntryImpl) aclEntry);

    aclService.saveAcls(aclList);

    return aclList;
  }

  /**
   * Test loading the acls
   *
   * @param aclList The list of acls to expect, assumed not <code>null</code>.
   * @return The loaded acls, never <code>null</code>. These are modifiable and may be saved.
   * @throws Exception if the test fails.
   */
  private List<IPSAcl> testLoadMethods(List<IPSAcl> aclList) throws Exception {
    List<IPSGuid> aclGuids = new ArrayList<>();
    List<IPSGuid> objectGuids = new ArrayList<>();
    for (IPSAcl acl : aclList) {
      PSAclImpl aclImpl = (PSAclImpl) acl;
      IPSGuid guid = aclImpl.getGUID();
      IPSGuid objGuid =
          new PSGuid(PSTypeEnum.valueOf(aclImpl.getObjectType()), aclImpl.getObjectId());
      IPSAcl idtest = aclService.loadAcls(Collections.singletonList(guid)).get(0);
      IPSAcl objtest = aclService.loadAclForObject(objGuid);
      assertTrue(idtest.equals(objtest));

      aclGuids.add(guid);
      objectGuids.add(objGuid);
    }
    List<IPSAcl> loadList = aclService.loadAclsModifiable(aclGuids);
    assertEquals(aclList, loadList);
    for (IPSAcl acl : loadList) {
      PSAclImpl aclImpl = (PSAclImpl) acl;
      assertEquals(
          acl, aclService.loadAcls(Collections.singletonList(aclImpl.getGUID())).get(0));
    }

    assertEquals(loadList.size(), aclService.loadAclsForObjects(objectGuids).size());

    return loadList;
  }
}
