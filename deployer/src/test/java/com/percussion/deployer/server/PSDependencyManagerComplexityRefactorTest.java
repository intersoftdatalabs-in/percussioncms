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
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyInt;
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
import com.percussion.deployer.client.IPSDeployConstants;
import com.percussion.deployer.objectstore.PSApplicationIDTypes;
import com.percussion.deployer.objectstore.PSAppPolicySettings;
import com.percussion.deployer.objectstore.PSDbmsInfo;
import com.percussion.deployer.objectstore.PSDependency;
import com.percussion.deployer.objectstore.PSDependencyContext;
import com.percussion.deployer.objectstore.PSDependencyTreeContext;
import com.percussion.deployer.objectstore.PSDeployableElement;
import com.percussion.deployer.objectstore.PSDeployableObject;
import com.percussion.deployer.objectstore.PSIdMap;
import com.percussion.deployer.objectstore.PSIdMapping;
import com.percussion.deployer.objectstore.PSTransactionSummary;
import com.percussion.deployer.objectstore.PSUserDependency;
import com.percussion.deployer.server.dependencies.PSAclDefDependencyHandler;
import com.percussion.deployer.server.dependencies.PSDependencyHandler;
import com.percussion.error.PSDeployException;
import com.percussion.security.PSSecurityToken;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.pkginfo.IPSPkgInfoService;
import com.percussion.services.pkginfo.PSPkgInfoServiceLocator;
import com.percussion.services.pkginfo.data.PSPkgElement;
import com.percussion.services.pkginfo.utils.PSIdNameHelper;
import com.percussion.utils.guid.IPSGuid;
import java.lang.reflect.Field;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import org.mockito.Answers;
import org.mockito.ArgumentCaptor;
import org.mockito.MockedStatic;

/**
 * Characterization coverage for the complexity decomposition of {@link
 * PSDependencyManager#installDependency} and {@link PSDependencyManager#addMissingDependencies}
 * (#8599): install skip/already-installed paths, id-type loading and mapping, package-element
 * save guard, user dependency save, missing tree context, cancellation, auto-dependency loading
 * and local-only recursion.
 */
class PSDependencyManagerComplexityRefactorTest {

  @Test
  void installDependency_skipsWhenAlreadyInstalledForPackage() throws Exception {
    PSDependencyManager mgr = partialManager();
    stubInstallBasics(mgr);
    PSDependency dep = newDependency("101", "WorkflowDef", PSDependency.TYPE_SHARED);
    PSDependencyHandler depHandler = mock(PSDependencyHandler.class);
    PSArchiveHandler archiveHandler = mock(PSArchiveHandler.class);
    PSImportCtx ctx = newImportCtx();
    PSDeployableElement root = newPkg("pkg1");
    ctx.addInstalledDependency(dep, root);
    IPSJobHandle jobHandle = mock(IPSJobHandle.class);

    invokeInstallDependency(
        mgr, mock(PSSecurityToken.class), dep, depHandler, archiveHandler, ctx, jobHandle, root);

    verify(mgr).updateJobStatus(dep, jobHandle);
    verify(depHandler, never()).addTransactionLogEntry(any(), any(), any(), any(), anyInt());
    verify(depHandler, never()).installDependencyFiles(any(), any(), any(), any());
    assertNull(ctx.getCurrentDependency());
  }

  @Test
  void installDependency_logsSkipWhenInstalledForAnotherPackage() throws Exception {
    PSDependencyManager mgr = partialManager();
    stubInstallBasics(mgr);
    PSDependency dep = newDependency("101", "WorkflowDef", PSDependency.TYPE_SHARED);
    PSDependencyHandler depHandler = mock(PSDependencyHandler.class);
    PSArchiveHandler archiveHandler = mock(PSArchiveHandler.class);
    PSImportCtx ctx = newImportCtx();
    ctx.addInstalledDependency(dep, newPkg("other"));
    PSDeployableElement root = newPkg("pkg1");

    invokeInstallDependency(
        mgr,
        mock(PSSecurityToken.class),
        dep,
        depHandler,
        archiveHandler,
        ctx,
        mock(IPSJobHandle.class),
        root);

    verify(depHandler)
        .addTransactionLogEntry(
            dep,
            ctx,
            PSTransactionSummary.TYPE_SKIPPED,
            PSTransactionSummary.TYPE_SKIPPED,
            PSTransactionSummary.ACTION_SKIPPED_ALREADY_INSTALLED);
    verify(depHandler, never()).installDependencyFiles(any(), any(), any(), any());
    assertNull(ctx.getCurrentDependency());
    assertTrue(ctx.isDependencyInstalled(dep, root));
  }

  @Test
  void installDependency_throwsWhenIdTypesMissing() throws Exception {
    PSDependencyManager mgr = partialManager();
    stubInstallBasics(mgr);
    PSDependency dep =
        newDependency("101", "WorkflowDef", PSDependency.TYPE_SHARED, true, false, true);
    PSDependencyHandler depHandler = mock(PSDependencyHandler.class);
    PSArchiveHandler archiveHandler = mock(PSArchiveHandler.class);
    when(archiveHandler.getIdTypes(dep)).thenReturn(null);
    PSImportCtx ctx = newImportCtx();
    ctx.setPkgGuid(mock(IPSGuid.class));
    PSDeployableElement root = newPkg("pkg1");

    PSDeployException ex =
        assertThrows(
            PSDeployException.class,
            () ->
                invokeInstallDependency(
                    mgr,
                    mock(PSSecurityToken.class),
                    dep,
                    depHandler,
                    archiveHandler,
                    ctx,
                    mock(IPSJobHandle.class),
                    root));

    assertEquals(DeploymentErrorCodes.MISSING_ID_TYPES, ex.getTypedErrorCode());
    verify(depHandler, never()).installDependencyFiles(any(), any(), any(), any());
    assertFalse(ctx.isDependencyInstalled(dep, root));
    assertSame(dep, ctx.getCurrentDependency());
  }

  @Test
  void installDependency_throwsWhenPkgGuidMissing() throws Exception {
    PSDependencyManager mgr = partialManager();
    stubInstallBasics(mgr);
    PSDependency dep =
        newDependency("101", "WorkflowDef", PSDependency.TYPE_SHARED, false, false, true);
    PSDependencyHandler depHandler = mock(PSDependencyHandler.class);
    PSArchiveHandler archiveHandler = mock(PSArchiveHandler.class);
    PSImportCtx ctx = newImportCtx();
    PSDeployableElement root = newPkg("pkg1");

    PSDeployException ex =
        assertThrows(
            PSDeployException.class,
            () ->
                invokeInstallDependency(
                    mgr,
                    mock(PSSecurityToken.class),
                    dep,
                    depHandler,
                    archiveHandler,
                    ctx,
                    mock(IPSJobHandle.class),
                    root));

    assertEquals(DeploymentErrorCodes.MISSING_PKG_GUID, ex.getTypedErrorCode());
    verify(depHandler).installDependencyFiles(any(), any(), any(), any());
    assertFalse(ctx.isDependencyInstalled(dep, root));
  }

  @Test
  void installDependency_mapsIdTypesTargetAndRecordsInstall() throws Exception {
    PSDependencyManager mgr = partialManager();
    stubInstallBasics(mgr);
    PSDependency dep =
        newDependency("101", "WorkflowDef", PSDependency.TYPE_SHARED, true, true, true);
    PSDependencyHandler depHandler = mock(PSDependencyHandler.class);
    PSArchiveHandler archiveHandler = mock(PSArchiveHandler.class);
    PSImportCtx ctx = newImportCtx();
    ctx.setPkgGuid(mock(IPSGuid.class));
    ctx.setCurrentIdMap(new PSIdMap("src:repo"));
    PSDeployableElement root = newPkg("pkg1");
    PSSecurityToken tok = mock(PSSecurityToken.class);
    PSApplicationIDTypes idTypes = new PSApplicationIDTypes(dep);
    when(archiveHandler.getIdTypes(dep)).thenReturn(idTypes);

    PSIdMapping mapping = new PSIdMapping("101", "Workflow One", "WorkflowDef");
    mapping.setTarget("TARGET", "Target Workflow");
    when(depHandler.getIdMapping(any(), any(), any(), any(), any())).thenReturn(mapping);
    PSDependencyDef def = mock(PSDependencyDef.class);
    doReturn(def).when(mgr).getDependencyDef("WorkflowDef");
    PSDependencyMap depMap = mock(PSDependencyMap.class);
    when(depMap.getDependencyHandler(def)).thenReturn(depHandler);
    attachDepMap(mgr, depMap);

    try (MockedStatic<PSIdTypeManager> idTypeManager = mockStatic(PSIdTypeManager.class)) {
      ArgumentCaptor<PSApplicationIDTypes> captor =
          ArgumentCaptor.forClass(PSApplicationIDTypes.class);
      invokeInstallDependency(
          mgr, tok, dep, depHandler, archiveHandler, ctx, mock(IPSJobHandle.class), root);

      idTypeManager.verify(() -> PSIdTypeManager.saveIdTypes(captor.capture()));
      assertSame(idTypes, captor.getValue());
      assertEquals("TARGET", captor.getValue().getDependency().getDependencyId());
    }

    verify(depHandler).installDependencyFiles(tok, archiveHandler, dep, ctx);
    assertSame(idTypes, ctx.getIdTypes());
    assertSame(dep, ctx.getCurrentDependency());
    assertTrue(ctx.isDependencyInstalled(dep, root));
  }

  @Test
  void installDependency_savesPkgElementWhenNoExistingMapping() throws Exception {
    PSDependencyManager mgr = partialManager();
    stubInstallBasics(mgr);
    PSDependency dep =
        newDependency("101", "WorkflowDef", PSDependency.TYPE_SHARED, false, false, false);
    PSDependencyHandler depHandler = mock(PSDependencyHandler.class);
    PSArchiveHandler archiveHandler = mock(PSArchiveHandler.class);
    PSImportCtx ctx = newImportCtx();
    ctx.setPkgGuid(mock(IPSGuid.class));
    PSDeployableElement root = newPkg("pkg1");
    IPSGuid guid = mock(IPSGuid.class);
    IPSPkgInfoService pkgService = mock(IPSPkgInfoService.class);
    PSPkgElement pkgElem = mock(PSPkgElement.class);
    doReturn(PSTypeEnum.WORKFLOW).when(mgr).getGuidType("WorkflowDef");

    try (MockedStatic<PSPkgInfoServiceLocator> locator =
            mockStatic(PSPkgInfoServiceLocator.class);
        MockedStatic<PSIdNameHelper> idName = mockStatic(PSIdNameHelper.class)) {
      locator.when(PSPkgInfoServiceLocator::getPkgInfoService).thenReturn(pkgService);
      idName.when(() -> PSIdNameHelper.getGuid("101", PSTypeEnum.WORKFLOW)).thenReturn(guid);
      when(pkgService.findPkgElementByObject(guid)).thenReturn(null);
      when(pkgService.createPkgElement(ctx.getPkgGuid())).thenReturn(pkgElem);

      invokeInstallDependency(
          mgr,
          mock(PSSecurityToken.class),
          dep,
          depHandler,
          archiveHandler,
          ctx,
          mock(IPSJobHandle.class),
          root);

      verify(pkgService).createPkgElement(ctx.getPkgGuid());
      verify(pkgElem).setObjectGuid(guid);
      verify(pkgService).savePkgElement(pkgElem);
    }
  }

  @Test
  void installDependency_skipsPkgElementWhenObjectAlreadyMappedOrAcl() throws Exception {
    PSDependencyManager mgr = partialManager();
    stubInstallBasics(mgr);
    PSDependency dep =
        newDependency("101", "WorkflowDef", PSDependency.TYPE_SHARED, false, false, false);
    PSDependency aclDep =
        newDependency(
            "102",
            PSAclDefDependencyHandler.DEPENDENCY_TYPE,
            PSDependency.TYPE_SHARED,
            false,
            false,
            false);
    PSDependencyHandler depHandler = mock(PSDependencyHandler.class);
    PSArchiveHandler archiveHandler = mock(PSArchiveHandler.class);
    PSImportCtx ctx = newImportCtx();
    ctx.setPkgGuid(mock(IPSGuid.class));
    IPSGuid guid = mock(IPSGuid.class);
    IPSPkgInfoService pkgService = mock(IPSPkgInfoService.class);
    doReturn(PSTypeEnum.WORKFLOW).when(mgr).getGuidType("WorkflowDef");

    try (MockedStatic<PSPkgInfoServiceLocator> locator =
            mockStatic(PSPkgInfoServiceLocator.class);
        MockedStatic<PSIdNameHelper> idName = mockStatic(PSIdNameHelper.class)) {
      locator.when(PSPkgInfoServiceLocator::getPkgInfoService).thenReturn(pkgService);
      idName.when(() -> PSIdNameHelper.getGuid("101", PSTypeEnum.WORKFLOW)).thenReturn(guid);
      when(pkgService.findPkgElementByObject(guid)).thenReturn(mock(PSPkgElement.class));

      invokeInstallDependency(
          mgr,
          mock(PSSecurityToken.class),
          dep,
          depHandler,
          archiveHandler,
          ctx,
          mock(IPSJobHandle.class),
          newPkg("pkg1"));

      verify(pkgService, never()).createPkgElement(any());

      // ACL object type skips package-element lookup entirely (no service interaction).
      invokeInstallDependency(
          mgr,
          mock(PSSecurityToken.class),
          aclDep,
          depHandler,
          archiveHandler,
          ctx,
          mock(IPSJobHandle.class),
          newPkg("pkg2"));
    }
    verify(pkgService, never()).savePkgElement(any());
  }

  @Test
  void installDependency_savesUserDependencyUnlessCustomParent() throws Exception {
    PSDependencyManager mgr = partialManager();
    stubInstallBasics(mgr);
    PSDependencyHandler depHandler = mock(PSDependencyHandler.class);
    PSArchiveHandler archiveHandler = mock(PSArchiveHandler.class);
    PSImportCtx ctx = newImportCtx();
    ctx.setPkgGuid(mock(IPSGuid.class));

    PSUserDependency userDep = mock(PSUserDependency.class);
    when(userDep.supportsParentId()).thenReturn(true);
    when(userDep.getObjectType()).thenReturn("User");
    when(userDep.getDependencyId()).thenReturn("u1");
    when(userDep.getKey()).thenReturn("User-u1");
    when(userDep.getParentType()).thenReturn("Workflow");
    invokeInstallDependency(
        mgr,
        mock(PSSecurityToken.class),
        userDep,
        depHandler,
        archiveHandler,
        ctx,
        mock(IPSJobHandle.class),
        newPkg("pkg1"));
    verify(mgr).saveUserDependency(userDep);

    PSUserDependency customChild = mock(PSUserDependency.class);
    when(customChild.supportsParentId()).thenReturn(true);
    when(customChild.getObjectType()).thenReturn("User");
    when(customChild.getDependencyId()).thenReturn("u2");
    when(customChild.getKey()).thenReturn("User-u2");
    when(customChild.getParentType()).thenReturn(IPSDeployConstants.DEP_OBJECT_TYPE_CUSTOM);
    invokeInstallDependency(
        mgr,
        mock(PSSecurityToken.class),
        customChild,
        depHandler,
        archiveHandler,
        ctx,
        mock(IPSJobHandle.class),
        newPkg("pkg2"));
    verify(mgr, never()).saveUserDependency(customChild);
  }

  @Test
  void addMissingDependencies_throwsWhenTreeContextMissingDependency() throws Exception {
    PSDependencyManager mgr = partialManager();
    PSDeployableElement pkg = newPkg("pkg-missing");
    PSDependencyTreeContext treeCtx = mock(PSDependencyTreeContext.class);
    IPSJobHandle jobHandle = mock(IPSJobHandle.class);
    when(jobHandle.isCancelled()).thenReturn(false);
    when(treeCtx.getDependencyCtx(pkg)).thenReturn(null);
    doReturn(Map.of()).when(mgr).getParentTypes();

    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class,
            () -> mgr.addMissingDependencies(mock(PSSecurityToken.class), pkg, treeCtx, jobHandle));
    assertEquals("treeCtx must contain the supplied dependency", ex.getMessage());
  }

  @Test
  void addMissingDependencies_returnsWhenCancelled() throws Exception {
    PSDependencyManager mgr = partialManager();
    PSDeployableElement pkg = newPkg("pkg-cancel");
    PSDependencyTreeContext treeCtx = mock(PSDependencyTreeContext.class);
    IPSJobHandle jobHandle = mock(IPSJobHandle.class);
    when(jobHandle.isCancelled()).thenReturn(true);

    mgr.addMissingDependencies(mock(PSSecurityToken.class), pkg, treeCtx, jobHandle);

    verify(treeCtx, never()).getDependencyCtx(pkg);
    verify(mgr, never()).getParentTypes();
  }

  @Test
  void addMissingDependencies_loadsSuppressedFilteredChildrenAndRecurses() throws Exception {
    PSDependencyManager mgr = partialManager();
    PSDependency suppressed =
        newDependency("s1", "SupType", PSDependency.TYPE_SHARED);
    PSDependency autoDep =
        newDependency("c1", "ChildType", PSDependency.TYPE_SHARED);
    autoDep.setDependencies(List.<PSDependency>of().iterator());
    PSDeployableElement pkg = newPkg("pkg-load");

    PSDependencyContext pkgCtx = mock(PSDependencyContext.class);
    PSDependencyContext childCtx = mock(PSDependencyContext.class);
    PSDependencyTreeContext treeCtx = mock(PSDependencyTreeContext.class);
    when(treeCtx.getDependencyCtx(pkg)).thenReturn(pkgCtx);
    when(treeCtx.getDependencyCtx(autoDep)).thenReturn(childCtx);
    when(pkgCtx.isIncluded()).thenReturn(true);
    when(treeCtx.shouldSuppressDependency(suppressed)).thenReturn(true);
    when(treeCtx.shouldSuppressDependency(autoDep)).thenReturn(false);
    IPSJobHandle jobHandle = mock(IPSJobHandle.class);
    when(jobHandle.isCancelled()).thenReturn(false);
    PSDependencyDef def = mock(PSDependencyDef.class);
    PSDependencyHandler handler = mock(PSDependencyHandler.class);
    PSDependencyMap depMap = mock(PSDependencyMap.class);
    attachDepMap(mgr, depMap);
    doReturn(Map.of()).when(mgr).getParentTypes();
    doReturn(def).when(mgr).getDependencyDef(anyString());
    when(depMap.getDependencyHandler(def)).thenReturn(handler);
    when(handler.isRequiredChild(anyString())).thenReturn(true);
    PSSecurityToken tok = mock(PSSecurityToken.class);
    doReturn(List.of(suppressed, autoDep).iterator()).when(mgr).getDependencies(tok, pkg);

    mgr.addMissingDependencies(tok, pkg, treeCtx, jobHandle);

    assertFalse(suppressed.isAutoDependency());
    assertTrue(autoDep.isAutoDependency());
    assertEquals(Set.of(autoDep.getKey()), keys(pkg.getDependencies()));
    verify(pkgCtx).addChildDependencies(pkg);
    verify(treeCtx).getDependencyCtx(autoDep);
    verify(treeCtx, never()).removeDependency(any(), anyBoolean());
  }

  @Test
  void addMissingDependencies_removesUnincludedUnrequiredChildren() throws Exception {
    PSDependencyManager mgr = partialManager();
    PSDependency kept = newDependency("k1", "KeptType", PSDependency.TYPE_SHARED);
    kept.setIsIncluded(true);
    kept.setDependencies(List.<PSDependency>of().iterator());
    PSDependency removed = newDependency("r1", "RemovedType", PSDependency.TYPE_SHARED);
    removed.setDependencies(List.<PSDependency>of().iterator());
    PSDependency required = newDependency("q1", "ReqType", PSDependency.TYPE_SHARED);
    required.setDependencies(List.<PSDependency>of().iterator());
    PSDeployableElement pkg = newPkg("pkg-filter");
    pkg.setDependencies(List.of(kept, removed, required).iterator());

    PSDependencyContext pkgCtx = mock(PSDependencyContext.class);
    PSDependencyTreeContext treeCtx = mock(PSDependencyTreeContext.class);
    when(treeCtx.getDependencyCtx(pkg)).thenReturn(pkgCtx);
    when(treeCtx.getDependencyCtx(kept)).thenReturn(mock(PSDependencyContext.class));
    when(treeCtx.getDependencyCtx(required)).thenReturn(mock(PSDependencyContext.class));
    IPSJobHandle jobHandle = mock(IPSJobHandle.class);
    when(jobHandle.isCancelled()).thenReturn(false);
    PSDependencyDef def = mock(PSDependencyDef.class);
    PSDependencyHandler handler = mock(PSDependencyHandler.class);
    PSDependencyMap depMap = mock(PSDependencyMap.class);
    attachDepMap(mgr, depMap);
    doReturn(Map.of()).when(mgr).getParentTypes();
    doReturn(def).when(mgr).getDependencyDef(anyString());
    when(depMap.getDependencyHandler(def)).thenReturn(handler);
    when(handler.isRequiredChild(anyString())).thenReturn(true);
    when(handler.isRequiredChild("KeptType")).thenReturn(false);
    when(handler.isRequiredChild("RemovedType")).thenReturn(false);

    mgr.addMissingDependencies(mock(PSSecurityToken.class), pkg, treeCtx, jobHandle);

    assertEquals(Set.of(kept.getKey(), required.getKey()), keys(pkg.getDependencies()));
    verify(treeCtx).removeDependency(removed, false);
    verify(treeCtx, never()).removeDependency(kept, false);
    verify(treeCtx, never()).removeDependency(required, false);
    verify(treeCtx).getDependencyCtx(kept);
    verify(treeCtx).getDependencyCtx(required);
  }

  @Test
  void addMissingDependencies_recursesLocalDependenciesWithLocalOnlyFiltering() throws Exception {
    PSDependencyManager mgr = partialManager();
    PSDeployableObject localDep =
        new PSDeployableObject(
            PSDependency.TYPE_LOCAL,
            "l1",
            "LocalType",
            "Local Type",
            "Local One",
            false,
            false,
            false);
    PSDeployableObject localChild =
        new PSDeployableObject(
            PSDependency.TYPE_LOCAL,
            "l2",
            "LocalType",
            "Local Type",
            "Local Two",
            false,
            false,
            false);
    localChild.setDependencies(List.<PSDependency>of().iterator());
    PSDependency sharedChild =
        newDependency("s2", "SharedType", PSDependency.TYPE_SHARED);
    PSDeployableElement pkg = newPkg("pkg-local");

    PSDependencyContext pkgCtx = mock(PSDependencyContext.class);
    PSDependencyContext localCtx = mock(PSDependencyContext.class);
    PSDependencyTreeContext treeCtx = mock(PSDependencyTreeContext.class);
    when(treeCtx.getDependencyCtx(pkg)).thenReturn(pkgCtx);
    when(treeCtx.getDependencyCtx(localDep)).thenReturn(localCtx);
    when(treeCtx.getDependencyCtx(localChild)).thenReturn(mock(PSDependencyContext.class));
    when(pkgCtx.isIncluded()).thenReturn(true);
    IPSJobHandle jobHandle = mock(IPSJobHandle.class);
    when(jobHandle.isCancelled()).thenReturn(false);
    PSDependencyDef def = mock(PSDependencyDef.class);
    PSDependencyHandler handler = mock(PSDependencyHandler.class);
    PSDependencyMap depMap = mock(PSDependencyMap.class);
    attachDepMap(mgr, depMap);
    doReturn(Map.of()).when(mgr).getParentTypes();
    doReturn(def).when(mgr).getDependencyDef(anyString());
    when(depMap.getDependencyHandler(def)).thenReturn(handler);
    when(handler.isRequiredChild(anyString())).thenReturn(true);
    PSSecurityToken tok = mock(PSSecurityToken.class);
    doReturn(List.of(localDep).iterator()).when(mgr).getDependencies(tok, pkg);
    doReturn(List.of(sharedChild, localChild).iterator()).when(mgr).getDependencies(tok, localDep);

    mgr.addMissingDependencies(tok, pkg, treeCtx, jobHandle);

    assertTrue(localDep.isAutoDependency());
    assertTrue(localChild.isAutoDependency());
    assertTrue(sharedChild.isAutoDependency());
    assertEquals(Set.of(localChild.getKey()), keys(localDep.getDependencies()));
    verify(localCtx).addChildDependencies(localDep);
    verify(treeCtx).getDependencyCtx(localDep);
    verify(treeCtx, never()).removeDependency(any(), anyBoolean());
  }

  private static PSDependencyManager partialManager() {
    return mock(
        PSDependencyManager.class,
        withSettings().defaultAnswer(Answers.CALLS_REAL_METHODS));
  }

  private static void stubInstallBasics(PSDependencyManager mgr) throws Exception {
    doNothing().when(mgr).updateJobStatus(any(PSDependency.class), any(IPSJobHandle.class));
    doNothing().when(mgr).saveUserDependency(any(PSUserDependency.class));
  }

  private static void attachDepMap(PSDependencyManager mgr, PSDependencyMap depMap)
      throws Exception {
    Field field = PSDependencyManager.class.getDeclaredField("m_depMap");
    field.setAccessible(true);
    field.set(mgr, depMap);
  }

  private static void invokeInstallDependency(
      PSDependencyManager mgr,
      PSSecurityToken tok,
      PSDependency dependency,
      PSDependencyHandler depHandler,
      PSArchiveHandler archiveHandler,
      PSImportCtx ctx,
      IPSJobHandle jobHandle,
      PSDeployableElement root)
      throws Exception {
    Method method =
        PSDependencyManager.class.getDeclaredMethod(
            "installDependency",
            PSSecurityToken.class,
            PSDependency.class,
            PSDependencyHandler.class,
            PSArchiveHandler.class,
            PSImportCtx.class,
            IPSJobHandle.class,
            PSDeployableElement.class);
    method.setAccessible(true);
    try {
      method.invoke(mgr, tok, dependency, depHandler, archiveHandler, ctx, jobHandle, root);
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
        PSDependency.TYPE_SHARED,
        id,
        "PkgType",
        "Package",
        "Package " + id,
        false,
        false,
        false);
  }

  private static Set<String> keys(Iterator<PSDependency> deps) {
    List<PSDependency> list = new java.util.ArrayList<>();
    deps.forEachRemaining(list::add);
    return list.stream().map(PSDependency::getKey).collect(Collectors.toSet());
  }
}
