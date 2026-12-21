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
package com.percussion.deployer.server;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.mockito.Mockito.withSettings;

import com.intsof.percussioncms.auditlog.codes.DeploymentErrorCodes;
import com.percussion.deployer.objectstore.PSAppPolicySettings;
import com.percussion.deployer.objectstore.PSApplicationIDTypes;
import com.percussion.deployer.objectstore.PSDatasourceMap;
import com.percussion.deployer.objectstore.PSDbmsInfo;
import com.percussion.deployer.objectstore.PSDependency;
import com.percussion.deployer.objectstore.PSDeployableElement;
import com.percussion.deployer.objectstore.PSDeployableObject;
import com.percussion.deployer.objectstore.PSUserDependency;
import com.percussion.deployer.objectstore.PSValidationResult;
import com.percussion.deployer.objectstore.PSValidationResults;
import com.percussion.deployer.server.dependencies.PSDependencyHandler;
import com.percussion.error.PSDeployException;
import com.percussion.security.PSSecurityToken;
import java.lang.reflect.Constructor;
import java.lang.reflect.Field;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import org.mockito.Answers;
import org.mockito.MockedStatic;

/**
 * Characterization coverage for the remaining {@code complexity.cognitive} rows of {@link
 * PSDependencyManager} (#8797): {@code addToArchive}, {@code restoreDependencyFromArchive}, {@code
 * getDependencies(String)}, {@code getPossibleIdTypes} and {@code checkModifiedDependencies}. These
 * tests pin the pre-refactor observable behavior so the decomposition is behavior-preserving.
 */
class PSDependencyManagerRemainingComplexityTest {

  // ---- addToArchive ----

  @Test
  void addToArchive_includedAddsFilesIdTypesDbmsAndRecursesNonDeployableOnly() throws Exception {
    PSDependencyManager mgr = partialManager();
    doNothing().when(mgr).updateJobStatus(any(PSDependency.class), any(IPSJobHandle.class));
    PSDependencyDef def = mock(PSDependencyDef.class);
    doReturn(def).when(mgr).getDependencyDef(anyString());
    PSDependencyHandler handler = mock(PSDependencyHandler.class);
    attachHandler(mgr, def, handler);

    PSDependency dep =
        newDependency("101", "WorkflowDef", PSDependency.TYPE_SHARED, true, false, false);
    dep.setIsIncluded(true);
    PSDependency child = newDependency("201", "ChildDef", PSDependency.TYPE_SHARED);
    child.setDependencies(List.<PSDependency>of().iterator());
    PSDeployableElement deployableChild = newPkg("301");
    deployableChild.setIsIncluded(true);
    dep.setDependencies(List.of(child, deployableChild).iterator());

    PSSecurityToken tok = mock(PSSecurityToken.class);
    PSArchiveHandler archiveHandler = mock(PSArchiveHandler.class);
    IPSJobHandle jobHandle = mock(IPSJobHandle.class);
    var file = mock(com.percussion.deployer.objectstore.PSDependencyFile.class);
    Iterator<com.percussion.deployer.objectstore.PSDependencyFile> files = List.of(file).iterator();
    when(handler.getDependencyFiles(tok, dep)).thenReturn(files);
    when(handler.getDependencyFiles(tok, child))
        .thenReturn(List.<com.percussion.deployer.objectstore.PSDependencyFile>of().iterator());
    List<PSDatasourceMap> dbmsInfo = List.of(new PSDatasourceMap("src", "tgt"));
    when(handler.getExternalDbmsInfoList(tok, dep)).thenReturn(dbmsInfo);
    when(handler.getExternalDbmsInfoList(tok, child)).thenReturn(null);
    PSApplicationIDTypes idTypes = new PSApplicationIDTypes(dep);

    try (MockedStatic<PSIdTypeManager> idTypeManager = mockStatic(PSIdTypeManager.class)) {
      idTypeManager.when(() -> PSIdTypeManager.loadIdTypes(dep.getKey())).thenReturn(idTypes);
      mgr.addToArchive(tok, dep, archiveHandler, jobHandle);
    }

    verify(handler).getDependencyFiles(tok, dep);
    verify(archiveHandler).addFiles(dep, files);
    verify(archiveHandler).addIdTypes(dep, idTypes);
    verify(archiveHandler).addDbmsInfoList(dep, dbmsInfo);
    // Non-deployable child recursed (not included, so no files/id-types/dbms work for it);
    // deployable-element child is not recursed.
    verify(mgr).addToArchive(tok, child, archiveHandler, jobHandle);
    verify(mgr, never()).addToArchive(tok, deployableChild, archiveHandler, jobHandle);
    verify(handler, never()).getDependencyFiles(tok, deployableChild);
  }

  @Test
  void addToArchive_throwsWhenIdTypesMissingAndSkipsDbms() throws Exception {
    PSDependencyManager mgr = partialManager();
    doNothing().when(mgr).updateJobStatus(any(PSDependency.class), any(IPSJobHandle.class));
    PSDependencyDef def = mock(PSDependencyDef.class);
    doReturn(def).when(mgr).getDependencyDef(anyString());
    PSDependencyHandler handler = mock(PSDependencyHandler.class);
    attachHandler(mgr, def, handler);

    PSDependency dep =
        newDependency("101", "WorkflowDef", PSDependency.TYPE_SHARED, true, false, false);
    dep.setIsIncluded(true);
    dep.setDependencies(List.<PSDependency>of().iterator());
    PSSecurityToken tok = mock(PSSecurityToken.class);
    PSArchiveHandler archiveHandler = mock(PSArchiveHandler.class);
    when(handler.getDependencyFiles(tok, dep))
        .thenReturn(List.<com.percussion.deployer.objectstore.PSDependencyFile>of().iterator());

    try (MockedStatic<PSIdTypeManager> idTypeManager = mockStatic(PSIdTypeManager.class)) {
      idTypeManager.when(() -> PSIdTypeManager.loadIdTypes(dep.getKey())).thenReturn(null);
      PSDeployException ex =
          assertThrows(
              PSDeployException.class,
              () -> mgr.addToArchive(tok, dep, archiveHandler, mock(IPSJobHandle.class)));
      assertEquals(DeploymentErrorCodes.MISSING_ID_TYPES, ex.getTypedErrorCode());
    }
    verify(archiveHandler, never()).addIdTypes(any(), any());
    verify(handler, never()).getExternalDbmsInfoList(any(), any());
  }

  @Test
  void addToArchive_skipsWhenAlreadyHasFilesOrNotIncluded() throws Exception {
    PSDependencyManager mgr = partialManager();
    doNothing().when(mgr).updateJobStatus(any(PSDependency.class), any(IPSJobHandle.class));
    PSDependencyDef def = mock(PSDependencyDef.class);
    doReturn(def).when(mgr).getDependencyDef(anyString());
    PSDependencyHandler handler = mock(PSDependencyHandler.class);
    attachHandler(mgr, def, handler);

    PSSecurityToken tok = mock(PSSecurityToken.class);
    PSArchiveHandler archiveHandler = mock(PSArchiveHandler.class);
    IPSJobHandle jobHandle = mock(IPSJobHandle.class);

    PSDependency already = newDependency("101", "WorkflowDef", PSDependency.TYPE_SHARED);
    already.setIsIncluded(true);
    already.setDependencies(List.<PSDependency>of().iterator());
    when(archiveHandler.hasDependencyFiles(already)).thenReturn(true);
    mgr.addToArchive(tok, already, archiveHandler, jobHandle);
    verify(handler, never()).getDependencyFiles(any(), any());
    verify(archiveHandler, never()).addDbmsInfoList(any(), any());

    PSDependency notIncluded = newDependency("102", "WorkflowDef", PSDependency.TYPE_SHARED);
    notIncluded.setDependencies(List.<PSDependency>of().iterator());
    mgr.addToArchive(tok, notIncluded, archiveHandler, jobHandle);
    verify(mgr, never()).updateJobStatus(notIncluded, jobHandle);
    verify(archiveHandler, never()).hasDependencyFiles(notIncluded);
  }

  // ---- restoreDependencyFromArchive ----

  @Test
  void restoreDependencyFromArchive_deployableElementReturnsImmediately() throws Exception {
    PSDependencyManager mgr = partialManager();
    PSDependencyMap depMap = mock(PSDependencyMap.class);
    attachDepMap(mgr, depMap);
    PSDeployableElement dep = newPkg("elem1");
    List<PSDependency> deferList = new ArrayList<>();

    invokeRestore(
        mgr,
        mock(PSSecurityToken.class),
        dep,
        newPkg("root"),
        mock(PSArchiveHandler.class),
        newImportCtx(),
        deferList,
        mock(IPSJobHandle.class));

    assertTrue(deferList.isEmpty());
    verify(depMap, never()).getDependencyHandler(any());
  }

  @Test
  void restoreDependencyFromArchive_validationSkipSuppressesSharedButChildStillDeferred()
      throws Exception {
    PSDependencyManager mgr = partialManager();
    doNothing().when(mgr).updateJobStatus(any(PSDependency.class), any(IPSJobHandle.class));
    PSDependencyDef def = mock(PSDependencyDef.class);
    doReturn(def).when(mgr).getDependencyDef(anyString());
    PSDependencyHandler handler = mock(PSDependencyHandler.class);
    when(handler.shouldDeferInstallation()).thenReturn(true);
    attachHandler(mgr, def, handler);

    PSDependency child = newDependency("c1", "ChildDef", PSDependency.TYPE_SHARED);
    child.setIsIncluded(true);
    child.setDependencies(List.<PSDependency>of().iterator());
    PSDependency dep = newDependency("101", "WorkflowDef", PSDependency.TYPE_SHARED);
    dep.setIsIncluded(true);
    dep.setDependencies(List.of(child).iterator());

    PSValidationResults results = new PSValidationResults();
    PSValidationResult skip = new PSValidationResult(dep, false, "skip me", true);
    skip.skipInstall(true);
    results.addResult(skip);
    PSImportCtx ctx = newImportCtx();
    ctx.setCurrentValidationResults(results);

    List<PSDependency> deferList = new ArrayList<>();
    invokeRestore(
        mgr,
        mock(PSSecurityToken.class),
        dep,
        mock(PSDeployableElement.class),
        mock(PSArchiveHandler.class),
        ctx,
        deferList,
        mock(IPSJobHandle.class));

    assertEquals(List.of(child), deferList);
  }

  @Test
  void restoreDependencyFromArchive_localNotIncludedByRootIsNeitherDeferredNorInstalled()
      throws Exception {
    PSDependencyManager mgr = partialManager();
    PSDependencyDef def = mock(PSDependencyDef.class);
    doReturn(def).when(mgr).getDependencyDef(anyString());
    PSDependencyHandler handler = mock(PSDependencyHandler.class);
    attachHandler(mgr, def, handler);

    // TYPE_LOCAL dependencies are included by construction (cannot be set explicitly).
    PSDependency dep = newDependency("l1", "LocalDef", PSDependency.TYPE_LOCAL);
    dep.setDependencies(List.<PSDependency>of().iterator());
    PSDeployableElement root = mock(PSDeployableElement.class);
    when(root.includesDependency(dep, true)).thenReturn(false);
    List<PSDependency> deferList = new ArrayList<>();

    invokeRestore(
        mgr,
        mock(PSSecurityToken.class),
        dep,
        root,
        mock(PSArchiveHandler.class),
        newImportCtx(),
        deferList,
        mock(IPSJobHandle.class));

    assertTrue(deferList.isEmpty());
    verify(handler, never()).installDependencyFiles(any(), any(), any(), any());
  }

  @Test
  void restoreDependencyFromArchive_cancelledJobDoesNotInstallNonDeferred() throws Exception {
    PSDependencyManager mgr = partialManager();
    doNothing().when(mgr).updateJobStatus(any(PSDependency.class), any(IPSJobHandle.class));
    PSDependencyDef def = mock(PSDependencyDef.class);
    doReturn(def).when(mgr).getDependencyDef(anyString());
    PSDependencyHandler handler = mock(PSDependencyHandler.class);
    when(handler.shouldDeferInstallation()).thenReturn(false);
    attachHandler(mgr, def, handler);

    PSDependency dep = newDependency("101", "WorkflowDef", PSDependency.TYPE_SHARED);
    dep.setIsIncluded(true);
    dep.setDependencies(List.<PSDependency>of().iterator());
    IPSJobHandle jobHandle = mock(IPSJobHandle.class);
    when(jobHandle.isCancelled()).thenReturn(true);
    List<PSDependency> deferList = new ArrayList<>();

    invokeRestore(
        mgr,
        mock(PSSecurityToken.class),
        dep,
        mock(PSDeployableElement.class),
        mock(PSArchiveHandler.class),
        newImportCtx(),
        deferList,
        jobHandle);

    assertTrue(deferList.isEmpty());
    verify(handler, never()).installDependencyFiles(any(), any(), any(), any());
  }

  // ---- getDependencies(tok, String) ----

  @Test
  void getDependencies_plainTypeDelegatesToHandler() throws Exception {
    PSDependencyManager mgr = partialManager();
    attachDepCache(mgr);
    PSDependencyDef def = mock(PSDependencyDef.class);
    doReturn(def).when(mgr).getDependencyDef("PlainType");
    PSDependencyHandler handler = mock(PSDependencyHandler.class);
    attachHandler(mgr, def, handler);
    PSDependency dep = newDependency("1", "PlainType", PSDependency.TYPE_SHARED);
    PSSecurityToken tok = mock(PSSecurityToken.class);
    when(handler.getDependencies(tok)).thenReturn(List.of(dep).iterator());

    assertEquals(Set.of(dep.getKey()), keys(mgr.getDependencies(tok, "PlainType")));
  }

  @Test
  void getDependencies_customUserTypeReturnsSingleUserDependency() throws Exception {
    PSDependencyManager mgr = partialManager();
    attachDepCache(mgr);
    PSDependencyDef customDef = mock(PSDependencyDef.class);
    doReturn(customDef).when(mgr).getDependencyDef("Custom");
    PSDependencyHandler customHandler = mock(PSDependencyHandler.class);
    attachHandler(mgr, customDef, customHandler);
    PSDependency userDep = newDependency("u1", "User", PSDependency.TYPE_SHARED);
    PSSecurityToken tok = mock(PSSecurityToken.class);
    when(customHandler.getDependency(tok, PSUserDependency.USER_DEPENDENCY_TYPE))
        .thenReturn(userDep);

    Iterator<PSDependency> result =
        mgr.getDependencies(tok, "Custom/" + PSUserDependency.USER_DEPENDENCY_TYPE);
    assertEquals(Set.of(userDep.getKey()), keys(result));
  }

  @Test
  void getDependencies_customChildTypeSkipsNullAndFailingChildren() throws Exception {
    PSDependencyManager mgr = partialManager();
    attachDepCache(mgr);
    PSDependencyDef customDef = mock(PSDependencyDef.class);
    PSDependencyDef childDef = mock(PSDependencyDef.class);
    doReturn(customDef).when(mgr).getDependencyDef("Custom");
    doReturn(childDef).when(mgr).getDependencyDef("ChildType");
    PSDependencyHandler customHandler = mock(PSDependencyHandler.class);
    PSDependencyHandler childHandler = mock(PSDependencyHandler.class);
    PSDependencyMap depMap = mock(PSDependencyMap.class);
    when(depMap.getDependencyHandler(customDef)).thenReturn(customHandler);
    when(depMap.getDependencyHandler(childDef)).thenReturn(childHandler);
    attachDepMap(mgr, depMap);

    PSSecurityToken tok = mock(PSSecurityToken.class);
    PSDependency c1 = newDependency("c1", "ChildType", PSDependency.TYPE_SHARED);
    PSDependency c2 = newDependency("c2", "ChildType", PSDependency.TYPE_SHARED);
    PSDependency c3 = newDependency("c3", "ChildType", PSDependency.TYPE_SHARED);
    when(childHandler.getDependencies(tok)).thenReturn(List.of(c1, c2, c3).iterator());
    PSDependency custom1 = newDependency("c1", "Custom", PSDependency.TYPE_SHARED);
    when(customHandler.getDependency(tok, c1.getKey())).thenReturn(custom1);
    when(customHandler.getDependency(tok, c2.getKey())).thenThrow(new PSDeployException(1, "boom"));
    when(customHandler.getDependency(tok, c3.getKey())).thenReturn(null);

    assertEquals(Set.of(custom1.getKey()), keys(mgr.getDependencies(tok, "Custom/ChildType")));
  }

  @Test
  void getDependencies_customChildHandlerFailureYieldsEmpty() throws Exception {
    PSDependencyManager mgr = partialManager();
    attachDepCache(mgr);
    PSDependencyDef customDef = mock(PSDependencyDef.class);
    PSDependencyDef childDef = mock(PSDependencyDef.class);
    doReturn(customDef).when(mgr).getDependencyDef("Custom");
    doReturn(childDef).when(mgr).getDependencyDef("ChildType");
    PSDependencyHandler customHandler = mock(PSDependencyHandler.class);
    PSDependencyHandler childHandler = mock(PSDependencyHandler.class);
    PSDependencyMap depMap = mock(PSDependencyMap.class);
    when(depMap.getDependencyHandler(customDef)).thenReturn(customHandler);
    when(depMap.getDependencyHandler(childDef)).thenReturn(childHandler);
    attachDepMap(mgr, depMap);
    PSSecurityToken tok = mock(PSSecurityToken.class);
    when(childHandler.getDependencies(tok)).thenThrow(new PSDeployException(1, "boom"));

    assertFalse(mgr.getDependencies(tok, "Custom/ChildType").hasNext());
  }

  // ---- getPossibleIdTypes ----

  @Test
  void getPossibleIdTypes_includesOnlyExistingCandidateTypes() throws Exception {
    PSDependencyManager mgr = partialManager();
    attachDepCache(mgr);
    PSSecurityToken tok = mock(PSSecurityToken.class);
    PSDependencyMap depMap = mock(PSDependencyMap.class);
    attachDepMap(mgr, depMap);

    PSDependencyDef deployableDef = candidateDef("DeployableType", true, false, false);
    PSDependencyDef noMappingDef = candidateDef("NoMappingType", false, false, false);
    PSDependencyDef plainDef = candidateDef("PlainIdType", false, true, false);
    PSDependencyDef missingDef = candidateDef("MissingIdType", false, true, false);
    PSDependencyDef parentDef = candidateDef("ParentIdType", false, true, true);
    PSDependencyDef parentMissingDef = candidateDef("ParentMissingType", false, true, true);
    PSDependencyDef nullHandlerDef = candidateDef("NullHandlerType", false, true, false);

    PSDependencyHandler plainHandler = mock(PSDependencyHandler.class);
    when(plainHandler.doesDependencyExist(tok, "id1")).thenReturn(true);
    PSDependencyHandler missingHandler = mock(PSDependencyHandler.class);
    when(missingHandler.doesDependencyExist(tok, "id1")).thenReturn(false);
    PSDependencyHandler parentHandler = mock(PSDependencyHandler.class);
    when(parentHandler.getParentType()).thenReturn("ParentType");
    when(parentHandler.doesDependencyExist(tok, "id1", "p1")).thenReturn(false);
    when(parentHandler.doesDependencyExist(tok, "id1", "p2")).thenReturn(true);
    PSDependencyHandler parentMissingHandler = mock(PSDependencyHandler.class);
    when(parentMissingHandler.getParentType()).thenReturn("ParentType");
    when(parentMissingHandler.doesDependencyExist(tok, "id1", "p1")).thenReturn(false);
    when(parentMissingHandler.doesDependencyExist(tok, "id1", "p2")).thenReturn(false);

    PSDependencyDef parentTypeDef = mock(PSDependencyDef.class);
    PSDependencyHandler parentTypeHandler = mock(PSDependencyHandler.class);
    PSDependency p1 = newDependency("p1", "ParentType", PSDependency.TYPE_SHARED);
    PSDependency p2 = newDependency("p2", "ParentType", PSDependency.TYPE_SHARED);
    when(parentTypeHandler.getDependencies(tok)).thenReturn(List.of(p1, p2).iterator());

    when(depMap.getDependencyHandler(plainDef)).thenReturn(plainHandler);
    when(depMap.getDependencyHandler(missingDef)).thenReturn(missingHandler);
    when(depMap.getDependencyHandler(parentDef)).thenReturn(parentHandler);
    when(depMap.getDependencyHandler(parentMissingDef)).thenReturn(parentMissingHandler);
    when(depMap.getDependencyHandler(nullHandlerDef)).thenReturn(null);
    when(depMap.getDependencyDef("ParentType")).thenReturn(parentTypeDef);
    when(depMap.getDependencyHandler(parentTypeDef)).thenReturn(parentTypeHandler);
    when(depMap.getDefs())
        .thenReturn(
            List.of(
                    deployableDef,
                    noMappingDef,
                    plainDef,
                    missingDef,
                    parentDef,
                    parentMissingDef,
                    nullHandlerDef)
                .iterator());

    List<String> types = new ArrayList<>();
    mgr.getPossibleIdTypes(tok, "id1").forEachRemaining(d -> types.add(d.getObjectType()));
    assertEquals(List.of("PlainIdType", "ParentIdType"), types);
  }

  // ---- checkModifiedDependencies ----

  @Test
  void checkModifiedDependencies_customDropsMissingAndRefreshesKept() throws Exception {
    PSDependencyManager mgr = partialManager();
    attachDepCache(mgr);
    PSDependencyDef def = mock(PSDependencyDef.class);
    when(def.supportsParentId()).thenReturn(false);
    doReturn(def).when(mgr).getDependencyDef(anyString());
    PSDependencyHandler handler = mock(PSDependencyHandler.class);
    when(handler.doesDependencyExist(any(), anyString())).thenReturn(true);
    doReturn(List.<PSDependency>of().iterator())
        .when(mgr)
        .getDependencies(any(PSSecurityToken.class), any(PSDependency.class));

    PSDependency kept = newDependency("c1", "ChildType", PSDependency.TYPE_SHARED);
    kept.setDependencies(List.<PSDependency>of().iterator());
    PSDependency gone = newDependency("c2", "GoneType", PSDependency.TYPE_SHARED);
    gone.setDependencies(List.<PSDependency>of().iterator());
    PSDependency localKept =
        new PSDeployableObject(
            PSDependency.TYPE_LOCAL,
            "c1",
            "ChildType",
            "Child Type",
            "Updated One",
            false,
            false,
            false);
    when(handler.getDependency(any(), anyString())).thenReturn(null);
    when(handler.getDependency(any(), org.mockito.ArgumentMatchers.eq("c1"))).thenReturn(localKept);

    PSDeployableElement pkg =
        new PSDeployableElement(
            PSDependency.TYPE_SHARED,
            "pkg-custom",
            "Custom",
            "Custom",
            "Custom Pkg",
            false,
            false,
            false);
    pkg.setDependencies(List.of(kept, gone).iterator());

    boolean modified;
    try (MockedStatic<PSDependencyHandler> handlerStatic = mockStatic(PSDependencyHandler.class)) {
      handlerStatic
          .when(() -> PSDependencyHandler.getHandlerInstance(any(), any()))
          .thenReturn(handler);
      modified = invokeCheckModified(mgr, mock(PSSecurityToken.class), pkg);
    }

    assertTrue(modified);
    assertEquals(Set.of(kept.getKey()), keys(pkg.getDependencies()));
    assertEquals("Updated One", kept.getDisplayName());
    assertEquals(PSDependency.TYPE_LOCAL, kept.getDependencyType());
  }

  @Test
  void checkModifiedDependencies_nonCustomDropsStaleAndAddsMissing() throws Exception {
    PSDependencyManager mgr = partialManager();
    attachDepCache(mgr);
    PSDependencyDef def = mock(PSDependencyDef.class);
    when(def.supportsParentId()).thenReturn(false);
    doReturn(def).when(mgr).getDependencyDef(anyString());
    PSDependencyHandler handler = mock(PSDependencyHandler.class);
    when(handler.doesDependencyExist(any(), anyString())).thenReturn(true);

    PSDependency kept = newDependency("k1", "ChildType", PSDependency.TYPE_SHARED);
    kept.setDependencies(List.<PSDependency>of().iterator());
    PSDependency stale = newDependency("s1", "StaleType", PSDependency.TYPE_SHARED);
    stale.setDependencies(List.<PSDependency>of().iterator());
    PSDependency actualKept = newDependency("k1", "ChildType", PSDependency.TYPE_SHARED);
    actualKept.setDisplayName("Kept Updated");
    PSDependency actualNew = newDependency("n1", "NewType", PSDependency.TYPE_SHARED);
    actualNew.setDependencies(List.<PSDependency>of().iterator());

    // First call serves the package itself; recursion calls serve kept/new children (empty).
    doReturn(
            List.of(actualKept, actualNew).iterator(),
            List.<PSDependency>of().iterator(),
            List.<PSDependency>of().iterator(),
            List.<PSDependency>of().iterator())
        .when(mgr)
        .getDependencies(any(PSSecurityToken.class), any(PSDependency.class));

    PSDependency pkg = newDependency("pkg1", "PkgType", PSDependency.TYPE_SHARED);
    pkg.setDependencies(List.of(kept, stale).iterator());

    boolean modified;
    try (MockedStatic<PSDependencyHandler> handlerStatic = mockStatic(PSDependencyHandler.class)) {
      handlerStatic
          .when(() -> PSDependencyHandler.getHandlerInstance(any(), any()))
          .thenReturn(handler);
      modified = invokeCheckModified(mgr, mock(PSSecurityToken.class), pkg);
    }

    assertTrue(modified);
    assertEquals("Kept Updated", kept.getDisplayName());
    Set<String> resulting = keys(pkg.getDependencies());
    assertEquals(Set.of(kept.getKey(), actualNew.getKey()), resulting);
  }

  @Test
  void checkModifiedDependencies_missingPkgIsNotModified() throws Exception {
    PSDependencyManager mgr = partialManager();
    attachDepCache(mgr);
    PSDependencyDef def = mock(PSDependencyDef.class);
    when(def.supportsParentId()).thenReturn(false);
    doReturn(def).when(mgr).getDependencyDef(anyString());
    PSDependencyHandler handler = mock(PSDependencyHandler.class);
    when(handler.doesDependencyExist(any(), anyString())).thenReturn(false);

    PSDependency child = newDependency("c1", "ChildType", PSDependency.TYPE_SHARED);
    PSDependency pkg = newDependency("pkg1", "PkgType", PSDependency.TYPE_SHARED);
    pkg.setDependencies(List.of(child).iterator());

    boolean modified;
    try (MockedStatic<PSDependencyHandler> handlerStatic = mockStatic(PSDependencyHandler.class)) {
      handlerStatic
          .when(() -> PSDependencyHandler.getHandlerInstance(any(), any()))
          .thenReturn(handler);
      modified = invokeCheckModified(mgr, mock(PSSecurityToken.class), pkg);
    }

    assertFalse(modified);
    assertEquals(Set.of(child.getKey()), keys(pkg.getDependencies()));
  }

  // ---- helpers ----

  private static PSDependencyManager partialManager() {
    return mock(
        PSDependencyManager.class, withSettings().defaultAnswer(Answers.CALLS_REAL_METHODS));
  }

  private static void attachDepMap(PSDependencyManager mgr, PSDependencyMap depMap)
      throws Exception {
    Field field = PSDependencyManager.class.getDeclaredField("m_depMap");
    field.setAccessible(true);
    field.set(mgr, depMap);
  }

  private static void attachHandler(
      PSDependencyManager mgr, PSDependencyDef def, PSDependencyHandler handler) throws Exception {
    PSDependencyMap depMap = mock(PSDependencyMap.class);
    when(depMap.getDependencyHandler(def)).thenReturn(handler);
    attachDepMap(mgr, depMap);
  }

  private static void attachDepCache(PSDependencyManager mgr) throws Exception {
    Class<?> cacheClass =
        Class.forName("com.percussion.deployer.server.PSDependencyManager$PSDependencyCache");
    Constructor<?> ctor = cacheClass.getDeclaredConstructor();
    ctor.setAccessible(true);
    Field field = PSDependencyManager.class.getDeclaredField("m_depCache");
    field.setAccessible(true);
    field.set(mgr, ctor.newInstance());
  }

  private static PSDependencyDef candidateDef(
      String objectType, boolean deployable, boolean supportsIdMapping, boolean supportsParentId) {
    PSDependencyDef def = mock(PSDependencyDef.class);
    when(def.getObjectType()).thenReturn(objectType);
    when(def.isDeployableElement()).thenReturn(deployable);
    when(def.supportsIdMapping()).thenReturn(supportsIdMapping);
    when(def.supportsParentId()).thenReturn(supportsParentId);
    return def;
  }

  private static void invokeRestore(
      PSDependencyManager mgr,
      PSSecurityToken tok,
      PSDependency dependency,
      PSDeployableElement root,
      PSArchiveHandler archiveHandler,
      PSImportCtx ctx,
      List<PSDependency> deferList,
      IPSJobHandle jobHandle)
      throws Exception {
    Method method =
        PSDependencyManager.class.getDeclaredMethod(
            "restoreDependencyFromArchive",
            PSSecurityToken.class,
            PSDependency.class,
            PSDeployableElement.class,
            PSArchiveHandler.class,
            PSImportCtx.class,
            List.class,
            IPSJobHandle.class);
    method.setAccessible(true);
    try {
      method.invoke(mgr, tok, dependency, root, archiveHandler, ctx, deferList, jobHandle);
    } catch (InvocationTargetException e) {
      Throwable cause = e.getCause();
      if (cause instanceof Error) throw (Error) cause;
      throw (Exception) cause;
    }
  }

  private static boolean invokeCheckModified(
      PSDependencyManager mgr, PSSecurityToken tok, PSDependency pkg) throws Exception {
    Method method =
        PSDependencyManager.class.getDeclaredMethod(
            "checkModifiedDependencies", PSSecurityToken.class, PSDependency.class);
    method.setAccessible(true);
    try {
      return (Boolean) method.invoke(mgr, tok, pkg);
    } catch (InvocationTargetException e) {
      Throwable cause = e.getCause();
      if (cause instanceof Error) throw (Error) cause;
      throw (Exception) cause;
    }
  }

  private static PSImportCtx newImportCtx() {
    return new PSImportCtx(
        "tester",
        new PSDbmsInfo("drv", "server", "db", "origin", "uid", "pwd", false),
        null,
        mock(PSIdMapManager.class),
        mock(PSLogHandler.class),
        new PSAppPolicySettings());
  }

  private static PSDependency newDependency(String id, String objectType, int dependencyType) {
    return newDependency(id, objectType, dependencyType, false, false, false);
  }

  private static PSDependency newDependency(
      String id,
      String objectType,
      int dependencyType,
      boolean supportsIdTypes,
      boolean supportsIdMapping,
      boolean supportsParentId) {
    return new PSDeployableObject(
        dependencyType,
        id,
        objectType,
        objectType,
        objectType + " " + id,
        supportsIdTypes,
        supportsIdMapping,
        false,
        supportsParentId);
  }

  private static PSDeployableElement newPkg(String id) {
    return new PSDeployableElement(
        PSDependency.TYPE_SHARED, id, "PkgType", "Package", "Package " + id, false, false, false);
  }

  private static Set<String> keys(Iterator<PSDependency> deps) {
    List<PSDependency> list = new ArrayList<>();
    deps.forEachRemaining(list::add);
    return list.stream().map(PSDependency::getKey).collect(Collectors.toSet());
  }
}
