/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

package com.percussion.rest.actions;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.rest.Guid;
import com.percussion.rest.GuidList;
import com.percussion.rest.GuidListJsonReader;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.mockito.ArgumentCaptor;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

@Tag("UnitTest")
public class ActionMenuResourceTest {

  private IActionMenuAdaptor adaptor;
  private ActionMenuResource resource;

  @BeforeEach
  public void setUp() {
    adaptor = mock(IActionMenuAdaptor.class);
    resource = new ActionMenuResource();
    // field injection for tests
    try {
      var f = ActionMenuResource.class.getDeclaredField("adaptor");
      f.setAccessible(true);
      f.set(resource, adaptor);
    } catch (ReflectiveOperationException e) {
      throw new RuntimeException(e);
    }
  }

  @Test
  public void listActionMenusDelegates() throws Exception {
    ActionMenu m = new ActionMenu();
    m.setName("Edit");
    when(adaptor.findMenus(null, null, null, null, null)).thenReturn(List.of(m));

    List<ActionMenu> out = resource.listActionMenus();
    assertEquals(1, out.size());
    assertEquals("Edit", out.get(0).getName());
  }

  @Test
  public void listActionMenusNullSafe() throws Exception {
    when(adaptor.findMenus(null, null, null, null, null)).thenReturn(null);
    assertTrue(resource.listActionMenus().isEmpty());
  }

  @Test
  public void getActionMenuDelegates() {
    ActionMenu m = new ActionMenu();
    m.setName("Edit");
    when(adaptor.findMenuByKey(eq("Edit"))).thenReturn(m);

    assertEquals("Edit", resource.getActionMenu("Edit").getName());
    verify(adaptor).findMenuByKey("Edit");
  }

  @Test
  public void getActionMenuNotFoundIsGeneric404() {
    when(adaptor.findMenuByKey(eq("missing"))).thenReturn(null);

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getActionMenu("missing"));
    assertEquals(404, ex.getResponse().getStatus());
    assertEquals("Action menu not found", ex.getMessage());
  }

  @Test
  public void getActionMenuWrapsUnexpectedAs500() {
    IllegalStateException boom = new IllegalStateException("down");
    when(adaptor.findMenuByKey(eq("Edit"))).thenThrow(boom);

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getActionMenu("Edit"));
    assertEquals(500, ex.getResponse().getStatus());
    assertSame(boom, ex.getCause());
  }

  @Test
  public void withoutInjectionFailsWithDiagnostic() {
    ActionMenuResource bare = new ActionMenuResource();
    WebApplicationException listEx =
        assertThrows(WebApplicationException.class, bare::listActionMenus);
    assertEquals(500, listEx.getResponse().getStatus());
    assertInstanceOf(IllegalStateException.class, listEx.getCause());

    WebApplicationException getEx =
        assertThrows(WebApplicationException.class, () -> bare.getActionMenu("x"));
    assertEquals(500, getEx.getResponse().getStatus());
    assertInstanceOf(IllegalStateException.class, getEx.getCause());

    IllegalStateException typesEx =
        assertThrows(IllegalStateException.class, () -> bare.getAllowedContentTypeMenus(null));
    assertTrue(typesEx.getMessage().contains("not configured"));

    IllegalStateException templatesEx =
        assertThrows(IllegalStateException.class, () -> bare.getAllowedTemplateMenus(551, false));
    assertTrue(templatesEx.getMessage().contains("not configured"));

    IllegalStateException transitionsEx =
        assertThrows(
            IllegalStateException.class,
            () -> bare.getAllowedTransitions(new AllowedWorkflowTransitionsRequest()));
    assertTrue(transitionsEx.getMessage().contains("not configured"));
  }

  @Test
  public void getAllowedContentTypeMenusPassesContentIdsArray() {
    ActionMenu menu = new ActionMenu();
    menu.setName("New");
    when(adaptor.findAllowedContentTypes(any())).thenReturn(List.of(menu));

    AllowedContentTypeMenusRequest request = new AllowedContentTypeMenusRequest();
    request.setContentIds(new int[] {101, 102});
    ActionMenuList out = resource.getAllowedContentTypeMenus(request);

    assertEquals(1, out.size());
    assertEquals("New", out.get(0).getName());
    ArgumentCaptor<Integer[]> captor = ArgumentCaptor.forClass(Integer[].class);
    verify(adaptor).findAllowedContentTypes(captor.capture());
    assertArrayEquals(new Integer[] {101, 102}, captor.getValue());
  }

  @Test
  public void getAllowedContentTypeMenusTreatsNullContentIdsAsEmpty() {
    when(adaptor.findAllowedContentTypes(any())).thenReturn(List.of());

    AllowedContentTypeMenusRequest request = new AllowedContentTypeMenusRequest();
    ActionMenuList out = resource.getAllowedContentTypeMenus(request);

    assertTrue(out.isEmpty());
    ArgumentCaptor<Integer[]> captor = ArgumentCaptor.forClass(Integer[].class);
    verify(adaptor).findAllowedContentTypes(captor.capture());
    assertArrayEquals(new Integer[0], captor.getValue());
  }

  @Test
  public void getAllowedContentTypeMenusNullRequestIsEmptyNot500() {
    when(adaptor.findAllowedContentTypes(any())).thenReturn(List.of());
    ActionMenuList out = resource.getAllowedContentTypeMenus(null);
    assertTrue(out.isEmpty());
  }

  @Test
  public void getAllowedContentTypeMenusAdaptorFailureIsEmptyNot500() {
    when(adaptor.findAllowedContentTypes(any())).thenThrow(new IllegalStateException("down"));
    AllowedContentTypeMenusRequest request = new AllowedContentTypeMenusRequest();
    request.setContentIds(new int[] {551});
    ActionMenuList out = resource.getAllowedContentTypeMenus(request);
    assertTrue(out.isEmpty());
  }

  @Test
  public void getAllowedContentTypeMenusDistinctScopesReturnDistinctSubsets() {
    // Scope honoring lives in the adaptor (#8645); the resource must forward each
    // folder/item scope verbatim and return the scoped subset it computes.
    ActionMenu page = new ActionMenu();
    page.setName("percPage");
    ActionMenu image = new ActionMenu();
    image.setName("rffImage");
    when(adaptor.findAllowedContentTypes(any()))
        .thenAnswer(
            inv -> {
              Integer[] ids = inv.getArgument(0);
              return ids != null && ids.length == 1 && ids[0] == 501
                  ? List.of(page)
                  : List.of(image);
            });

    AllowedContentTypeMenusRequest folderA = new AllowedContentTypeMenusRequest();
    folderA.setContentIds(new int[] {501});
    AllowedContentTypeMenusRequest folderB = new AllowedContentTypeMenusRequest();
    folderB.setContentIds(new int[] {601});

    assertEquals("percPage", resource.getAllowedContentTypeMenus(folderA).get(0).getName());
    assertEquals("rffImage", resource.getAllowedContentTypeMenus(folderB).get(0).getName());
  }

  @Test
  public void getAllowedContentTypeMenusPassesZeroIdThroughForAdaptorNormalization() {
    // The JSON reader coerces unparsable ids to 0; the adaptor treats 0 as "no scope".
    when(adaptor.findAllowedContentTypes(any())).thenReturn(List.of());

    AllowedContentTypeMenusRequest request = new AllowedContentTypeMenusRequest();
    request.setContentIds(new int[] {0});
    resource.getAllowedContentTypeMenus(request);

    ArgumentCaptor<Integer[]> captor = ArgumentCaptor.forClass(Integer[].class);
    verify(adaptor).findAllowedContentTypes(captor.capture());
    assertArrayEquals(new Integer[] {0}, captor.getValue());
  }

  @Test
  public void getAllowedTemplateMenusDelegates() {
    ActionMenu menu = new ActionMenu();
    menu.setName("rffHome");
    when(adaptor.findAllowedTemplates(eq(551), eq(false))).thenReturn(List.of(menu));
    ActionMenuList out = resource.getAllowedTemplateMenus(551, false);
    assertEquals(1, out.size());
    assertEquals("rffHome", out.get(0).getName());
  }

  @Test
  public void getAllowedTemplateMenusNullAdaptorResultIsEmpty() {
    when(adaptor.findAllowedTemplates(eq(551), eq(true))).thenReturn(null);
    ActionMenuList out = resource.getAllowedTemplateMenus(551, true);
    assertTrue(out.isEmpty());
  }

  @Test
  public void getAllowedTemplateMenusAdaptorFailureIsEmptyNot500() {
    when(adaptor.findAllowedTemplates(eq(551), eq(false)))
        .thenThrow(new IllegalArgumentException("Request can't be null"));
    ActionMenuList out = resource.getAllowedTemplateMenus(551, false);
    assertTrue(out.isEmpty());
  }

  @Test
  public void createActionMenuClearsIdAndDelegates() {
    ActionMenu body = new ActionMenu();
    body.setName("MyMenu");
    body.setId(9);
    ActionMenu created = new ActionMenu();
    created.setName("MyMenu");
    created.setId(42);
    when(adaptor.createActionMenu(any())).thenReturn(created);

    ActionMenu out = resource.createActionMenu(body);

    assertEquals("MyMenu", out.getName());
    assertEquals(-1, body.getId());
    assertEquals(null, body.getGuid());
    verify(adaptor).createActionMenu(body);
  }

  @Test
  public void createActionMenuBlankNameIs400() {
    when(adaptor.createActionMenu(any())).thenThrow(new IllegalArgumentException("name is required"));
    ActionMenu body = new ActionMenu();
    body.setName("  ");
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.createActionMenu(body));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void createActionMenuDuplicateIs409() {
    when(adaptor.createActionMenu(any()))
        .thenThrow(new WebApplicationException("Action menu already exists: MyMenu", 409));
    ActionMenu body = new ActionMenu();
    body.setName("MyMenu");
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.createActionMenu(body));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  public void createActionMenuNonAdminIs403() {
    when(adaptor.createActionMenu(any()))
        .thenThrow(new WebApplicationException("Admin role required", Response.Status.FORBIDDEN));
    ActionMenu body = new ActionMenu();
    body.setName("MyMenu");
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.createActionMenu(body));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void updateActionMenuDelegates() {
    ActionMenu body = new ActionMenu();
    body.setLabel("Updated");
    body.setDescription("desc");
    body.setMenuType("MENU");
    body.setUrl("/run");
    ActionMenu updated = new ActionMenu();
    updated.setName("MyMenu");
    updated.setLabel("Updated");
    updated.setDescription("desc");
    updated.setMenuType("MENU");
    updated.setUrl("/run");
    when(adaptor.saveActionMenu(eq("MyMenu"), eq(body))).thenReturn(updated);

    ActionMenu out = resource.updateActionMenu("MyMenu", body);

    assertEquals("Updated", out.getLabel());
    assertEquals("desc", out.getDescription());
    assertEquals("MENU", out.getMenuType());
    assertEquals("/run", out.getUrl());
    verify(adaptor).saveActionMenu("MyMenu", body);
  }

  @Test
  public void updateActionMenuUsageCommandDelegates() {
    ActionMenu body = new ActionMenu();
    body.setHandler("CLIENT");
    body.setUrl("/sys_cxSupport/foo.xml");
    ActionMenuParameter param = new ActionMenuParameter();
    param.setName("sys_contentid");
    param.setValue("PSX_CONTENTID");
    body.setParameters(new ActionMenuParameter[] {param});
    ActionMenuProperty accel = new ActionMenuProperty();
    accel.setName("AcceleratorKey");
    accel.setValue("ctrl S");
    body.setProperties(new ActionMenuProperty[] {accel});
    ActionMenu updated = new ActionMenu();
    updated.setName("MyMenu");
    updated.setHandler("CLIENT");
    updated.setUrl("/sys_cxSupport/foo.xml");
    updated.setParameters(body.getParameters());
    updated.setProperties(body.getProperties());
    when(adaptor.saveActionMenu(eq("MyMenu"), eq(body))).thenReturn(updated);

    ActionMenu out = resource.updateActionMenu("MyMenu", body);

    assertEquals("CLIENT", out.getHandler());
    assertEquals("/sys_cxSupport/foo.xml", out.getUrl());
    assertEquals("sys_contentid", out.getParameters()[0].getName());
    assertEquals("ctrl S", out.getProperties()[0].getValue());
    verify(adaptor).saveActionMenu("MyMenu", body);
  }

  @Test
  public void updateActionMenuVisibilityDelegates() {
    ActionMenu body = new ActionMenu();
    ActionMenuVisibilityContext vis = new ActionMenuVisibilityContext();
    vis.setName("community");
    vis.setValue("100");
    body.setVisibilityContexts(new ActionMenuVisibilityContext[] {vis});
    ActionMenuModeUIContext ui = new ActionMenuModeUIContext();
    ui.setModeId("1");
    ui.setContextId("2");
    body.setUiContexts(new ActionMenuModeUIContext[] {ui});
    ActionMenu updated = new ActionMenu();
    updated.setName("MyMenu");
    updated.setVisibilityContexts(body.getVisibilityContexts());
    updated.setUiContexts(body.getUiContexts());
    when(adaptor.saveActionMenu(eq("MyMenu"), eq(body))).thenReturn(updated);

    ActionMenu out = resource.updateActionMenu("MyMenu", body);

    assertEquals("community", out.getVisibilityContexts()[0].getName());
    assertEquals("100", out.getVisibilityContexts()[0].getValue());
    assertEquals("1", out.getUiContexts()[0].getModeId());
    verify(adaptor).saveActionMenu("MyMenu", body);
  }

  @Test
  public void updateActionMenuInvalidVisibilityIs400() {
    when(adaptor.saveActionMenu(eq("MyMenu"), any()))
        .thenThrow(new IllegalArgumentException("Invalid visibility context: nope"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.updateActionMenu("MyMenu", new ActionMenu()));
    assertEquals(400, ex.getResponse().getStatus());
    assertTrue(ex.getMessage().toLowerCase().contains("visibility"));
  }

  @Test
  public void updateActionMenuNonAdminIs403() {
    when(adaptor.saveActionMenu(eq("MyMenu"), any()))
        .thenThrow(new WebApplicationException("Admin role required", Response.Status.FORBIDDEN));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.updateActionMenu("MyMenu", new ActionMenu()));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void updateActionMenuUnknownIs404() {
    when(adaptor.saveActionMenu(eq("missing"), any())).thenReturn(null);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.updateActionMenu("missing", new ActionMenu()));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void updateActionMenuNullBodyIs400() {
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.updateActionMenu("MyMenu", null));
    assertEquals(400, ex.getResponse().getStatus());
    verify(adaptor, never()).saveActionMenu(any(), any());
  }

  @Test
  public void updateActionMenuChildrenDelegates() {
    ActionMenuList children = new ActionMenuList();
    ActionMenu child = new ActionMenu();
    child.setName("ChildA");
    children.add(child);
    ActionMenu updated = new ActionMenu();
    updated.setName("MyMenu");
    updated.setChildren(children);
    when(adaptor.saveActionMenuChildren(eq("MyMenu"), eq(children))).thenReturn(updated);

    ActionMenu out = resource.updateActionMenuChildren("MyMenu", children);

    assertEquals("MyMenu", out.getName());
    assertEquals(1, out.getChildren().size());
    assertEquals("ChildA", out.getChildren().get(0).getName());
    verify(adaptor).saveActionMenuChildren("MyMenu", children);
  }

  @Test
  public void updateActionMenuChildrenNullBodyClears() {
    ActionMenu updated = new ActionMenu();
    updated.setName("MyMenu");
    updated.setChildren(new ActionMenuList());
    when(adaptor.saveActionMenuChildren(eq("MyMenu"), any())).thenReturn(updated);

    ActionMenu out = resource.updateActionMenuChildren("MyMenu", null);

    assertEquals("MyMenu", out.getName());
    assertTrue(out.getChildren().isEmpty());
    ArgumentCaptor<ActionMenuList> captor = ArgumentCaptor.forClass(ActionMenuList.class);
    verify(adaptor).saveActionMenuChildren(eq("MyMenu"), captor.capture());
    assertTrue(captor.getValue().isEmpty());
  }

  @Test
  public void updateActionMenuChildrenUnknownParentIs404() {
    when(adaptor.saveActionMenuChildren(eq("missing"), any())).thenReturn(null);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.updateActionMenuChildren("missing", new ActionMenuList()));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void updateActionMenuChildrenUnknownChildIs400() {
    when(adaptor.saveActionMenuChildren(eq("MyMenu"), any()))
        .thenThrow(new IllegalArgumentException("unknown child action menu"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.updateActionMenuChildren("MyMenu", new ActionMenuList()));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void updateActionMenuChildrenDuplicateIs400() {
    when(adaptor.saveActionMenuChildren(eq("MyMenu"), any()))
        .thenThrow(new IllegalArgumentException("duplicate child in payload"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.updateActionMenuChildren("MyMenu", new ActionMenuList()));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void updateActionMenuChildrenCycleIs400() {
    when(adaptor.saveActionMenuChildren(eq("MyMenu"), any()))
        .thenThrow(new IllegalArgumentException("cascading menu cycle"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.updateActionMenuChildren("MyMenu", new ActionMenuList()));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void updateActionMenuChildrenNonAdminIs403() {
    when(adaptor.saveActionMenuChildren(eq("MyMenu"), any()))
        .thenThrow(new WebApplicationException("Admin role required", Response.Status.FORBIDDEN));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.updateActionMenuChildren("MyMenu", new ActionMenuList()));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void updateActionMenuChildrenSystemIs409() {
    when(adaptor.saveActionMenuChildren(eq("Edit"), any()))
        .thenThrow(
            new WebApplicationException(
                "System action menus cannot be updated or deleted via this API", 409));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.updateActionMenuChildren("Edit", new ActionMenuList()));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  public void updateActionMenuSystemIs409() {
    when(adaptor.saveActionMenu(eq("Edit"), any()))
        .thenThrow(
            new WebApplicationException(
                "System action menus cannot be updated or deleted via this API", 409));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.updateActionMenu("Edit", new ActionMenu()));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  public void deleteActionMenuNoContent() {
    when(adaptor.deleteActionMenu(eq("MyMenu"))).thenReturn(true);

    Response r = resource.deleteActionMenu("MyMenu");

    assertEquals(204, r.getStatus());
    verify(adaptor).deleteActionMenu("MyMenu");
  }

  @Test
  public void deleteActionMenuUnknownIs404() {
    when(adaptor.deleteActionMenu(eq("missing"))).thenReturn(false);
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.deleteActionMenu("missing"));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void deleteActionMenuNonAdminIs403() {
    when(adaptor.deleteActionMenu(eq("MyMenu")))
        .thenThrow(new WebApplicationException("Admin role required", Response.Status.FORBIDDEN));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.deleteActionMenu("MyMenu"));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void deleteActionMenuSystemIs409() {
    when(adaptor.deleteActionMenu(eq("Edit")))
        .thenThrow(
            new WebApplicationException(
                "System action menus cannot be updated or deleted via this API", 409));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.deleteActionMenu("Edit"));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  public void missingAdaptorReturns500OnCreate() {
    ActionMenuResource bare = new ActionMenuResource();
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> bare.createActionMenu(new ActionMenu()));
    assertEquals(500, ex.getResponse().getStatus());
  }

  @Test
  public void mapWriteFailurePreservesAdaptorWebApplicationException() {
    WebApplicationException lock = new WebApplicationException("locked", 409);
    assertSame(lock, ActionMenuResource.mapWriteFailure(lock));
  }

  @Test
  public void copyActionMenuDelegatesAndReturnsCreatedCopy() {
    ActionMenu copied = new ActionMenu();
    copied.setName("EditCopy");
    copied.setLabel("Edit Item");
    when(adaptor.copyActionMenu(eq("Edit"), eq("EditCopy"))).thenReturn(copied);

    ActionMenu out = resource.copyActionMenu("Edit", new ActionMenuCopy("EditCopy"));

    assertEquals("EditCopy", out.getName());
    assertEquals("Edit Item", out.getLabel());
    verify(adaptor).copyActionMenu("Edit", "EditCopy");
  }

  @Test
  public void copyActionMenuBlankNameIs400() {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.copyActionMenu("Edit", new ActionMenuCopy("  ")));
    assertEquals(400, ex.getResponse().getStatus());
    verify(adaptor, never()).copyActionMenu(any(), any());
    WebApplicationException nullBody =
        assertThrows(
            WebApplicationException.class, () -> resource.copyActionMenu("Edit", null));
    assertEquals(400, nullBody.getResponse().getStatus());
  }

  @Test
  public void copyActionMenuMissingSourceIs404() {
    when(adaptor.copyActionMenu(eq("Missing"), eq("EditCopy"))).thenReturn(null);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.copyActionMenu("Missing", new ActionMenuCopy("EditCopy")));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void copyActionMenuDuplicateIs409() {
    when(adaptor.copyActionMenu(eq("Edit"), eq("EditCopy")))
        .thenThrow(new WebApplicationException("Action menu already exists: EditCopy", 409));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.copyActionMenu("Edit", new ActionMenuCopy("EditCopy")));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  public void copyActionMenuInvalidNameIs400() {
    when(adaptor.copyActionMenu(eq("Edit"), eq("has space")))
        .thenThrow(new IllegalArgumentException("name cannot contain whitespace"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.copyActionMenu("Edit", new ActionMenuCopy("has space")));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void copyActionMenuNonAdminIs403() {
    when(adaptor.copyActionMenu(eq("Edit"), eq("EditCopy")))
        .thenThrow(new WebApplicationException("Admin role required", Response.Status.FORBIDDEN));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.copyActionMenu("Edit", new ActionMenuCopy("EditCopy")));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void mapWriteFailureIllegalArgumentIs400() {
    WebApplicationException mapped =
        ActionMenuResource.mapWriteFailure(new IllegalArgumentException("name is required"));
    assertEquals(400, mapped.getResponse().getStatus());
  }

  private static ActionMenu transitionMenu(String trigger) {
    ActionMenu menu = new ActionMenu();
    menu.setId(-1);
    menu.setName(trigger);
    menu.setLabel(trigger);
    menu.setMenuType("MENUITEM");
    menu.setHandler("CLIENT");
    return menu;
  }

  @Test
  public void getAllowedTransitionsDelegatesWithIds() {
    when(adaptor.findAllowedTransitions(any(), any()))
        .thenReturn(List.of(transitionMenu("Approve"), transitionMenu("Reject")));

    AllowedWorkflowTransitionsRequest request = new AllowedWorkflowTransitionsRequest();
    request.setContentIds(new int[] {101, 102});
    request.setAssignmentTypeIds(new int[] {3});
    ActionMenuList out = resource.getAllowedTransitions(request);

    assertEquals(2, out.size());
    assertEquals("Approve", out.get(0).getName());
    assertEquals("Reject", out.get(1).getName());
    ArgumentCaptor<Integer[]> contentIdsCaptor = ArgumentCaptor.forClass(Integer[].class);
    ArgumentCaptor<Integer[]> assignmentTypeIdsCaptor = ArgumentCaptor.forClass(Integer[].class);
    verify(adaptor).findAllowedTransitions(contentIdsCaptor.capture(), assignmentTypeIdsCaptor.capture());
    assertArrayEquals(new Integer[] {101, 102}, contentIdsCaptor.getValue());
    assertArrayEquals(new Integer[] {3}, assignmentTypeIdsCaptor.getValue());
  }

  @Test
  public void getAllowedTransitionsNullAdaptorResultIsEmpty() {
    when(adaptor.findAllowedTransitions(any(), any())).thenReturn(null);

    AllowedWorkflowTransitionsRequest request = new AllowedWorkflowTransitionsRequest();
    request.setContentIds(new int[] {101});
    ActionMenuList out = resource.getAllowedTransitions(request);

    assertTrue(out.isEmpty());
  }

  @Test
  public void getAllowedTransitionsNullRequestIs400() {
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getAllowedTransitions(null));
    assertEquals(400, ex.getResponse().getStatus());
    verify(adaptor, never()).findAllowedTransitions(any(), any());
  }

  @Test
  public void getAllowedTransitionsMissingContentIdsIs400() {
    assertEquals(
        400,
        assertThrows(
                WebApplicationException.class,
                () -> resource.getAllowedTransitions(new AllowedWorkflowTransitionsRequest()))
            .getResponse()
            .getStatus());

    AllowedWorkflowTransitionsRequest empty = new AllowedWorkflowTransitionsRequest();
    empty.setContentIds(new int[0]);
    assertEquals(
        400,
        assertThrows(WebApplicationException.class, () -> resource.getAllowedTransitions(empty))
            .getResponse()
            .getStatus());
    verify(adaptor, never()).findAllowedTransitions(any(), any());
  }

  @Test
  public void getAllowedTransitionsNonPositiveContentIdIs400() {
    AllowedWorkflowTransitionsRequest request = new AllowedWorkflowTransitionsRequest();
    request.setContentIds(new int[] {101, 0});
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getAllowedTransitions(request));
    assertEquals(400, ex.getResponse().getStatus());
    verify(adaptor, never()).findAllowedTransitions(any(), any());
  }

  @Test
  public void getAllowedTransitionsInvalidAssignmentTypeIs400() {
    AllowedWorkflowTransitionsRequest request = new AllowedWorkflowTransitionsRequest();
    request.setContentIds(new int[] {101});
    request.setAssignmentTypeIds(new int[] {5});
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getAllowedTransitions(request));
    assertEquals(400, ex.getResponse().getStatus());
    verify(adaptor, never()).findAllowedTransitions(any(), any());
  }

  @Test
  public void getAllowedTransitionsAdaptorForbiddenPropagates() {
    when(adaptor.findAllowedTransitions(any(), any()))
        .thenThrow(new WebApplicationException("no user session", Response.Status.FORBIDDEN));

    AllowedWorkflowTransitionsRequest request = new AllowedWorkflowTransitionsRequest();
    request.setContentIds(new int[] {101});
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getAllowedTransitions(request));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void getAllowedTransitionsAdaptorNotFoundPropagates() {
    when(adaptor.findAllowedTransitions(any(), any()))
        .thenThrow(new WebApplicationException("Content item not found", 404));

    AllowedWorkflowTransitionsRequest request = new AllowedWorkflowTransitionsRequest();
    request.setContentIds(new int[] {999});
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getAllowedTransitions(request));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void getAllowedTransitionsAdaptorIllegalArgumentIs400() {
    when(adaptor.findAllowedTransitions(any(), any()))
        .thenThrow(new IllegalArgumentException("contentIds must be positive"));

    AllowedWorkflowTransitionsRequest request = new AllowedWorkflowTransitionsRequest();
    request.setContentIds(new int[] {101});
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getAllowedTransitions(request));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void getAllowedTransitionsAdaptorFailureIs500() {
    when(adaptor.findAllowedTransitions(any(), any()))
        .thenThrow(new IllegalStateException("workflow down"));

    AllowedWorkflowTransitionsRequest request = new AllowedWorkflowTransitionsRequest();
    request.setContentIds(new int[] {101});
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getAllowedTransitions(request));
    assertEquals(500, ex.getResponse().getStatus());
  }

  @Test
  public void actionMenuCopyJsonRootUnwraps() throws Exception {
    var mapper = new com.percussion.rest.JacksonContextResolver().getContext(ActionMenuCopy.class);
    ActionMenuCopy copy =
        mapper.readValue("{\"ActionMenuCopy\":{\"name\":\"EditCopy\"}}", ActionMenuCopy.class);
    assertEquals("EditCopy", copy.getName());
  }

  @Test
  public void findActionsBlankUiModeKeepsAll() throws Exception {
    ActionMenu m = new ActionMenu();
    m.setName("Edit");
    when(adaptor.findMenus(null, null, null, null, null)).thenReturn(List.of(m));

    List<ActionMenu> out = resource.findActions(null, null, null, null, null, null);
    assertEquals(1, out.size());
    assertEquals("Edit", out.get(0).getName());
  }

  @Test
  public void findActionsUiModeHidesForeignMenus() throws Exception {
    ActionMenu foreign = new ActionMenu();
    foreign.setName("Publish");
    ActionMenuModeUIContext ui = new ActionMenuModeUIContext();
    ui.setModeId("7");
    ui.setModeName("Publishing");
    ui.setContextId("1");
    foreign.setUiContexts(new ActionMenuModeUIContext[] {ui});
    ActionMenu claimed = new ActionMenu();
    claimed.setName("Edit");
    ActionMenuModeUIContext mine = new ActionMenuModeUIContext();
    mine.setModeId("4");
    mine.setModeName("CXMAIN");
    mine.setContextId("1");
    claimed.setUiContexts(new ActionMenuModeUIContext[] {mine});
    when(adaptor.findMenus(null, null, null, null, null))
        .thenReturn(List.of(foreign, claimed));

    List<ActionMenu> out =
        resource.findActions(null, null, null, null, null, "CXMAIN");
    assertEquals(1, out.size());
    assertEquals("Edit", out.get(0).getName());
  }

  @Test
  public void findActionsUiModeFailureIsEmptyNot500() throws Exception {
    when(adaptor.findMenus(null, null, null, null, null))
        .thenThrow(new RuntimeException("boom"));

    List<ActionMenu> out =
        resource.findActions(null, null, null, null, null, "CXMAIN");
    assertTrue(out.isEmpty());
  }

  private static Guid guidOf(String stringValue) {
    Guid guid = new Guid();
    guid.setStringValue(stringValue);
    return guid;
  }

  private static ActionMenu menuNamed(String name) {
    ActionMenu menu = new ActionMenu();
    menu.setName(name);
    return menu;
  }

  @Test
  public void loadActionsReturnsRealPayloadsInRequestOrder() {
    List<Guid> guids = List.of(guidOf("0-107-42"), guidOf("0-107-43"));
    when(adaptor.loadActions(any())).thenReturn(List.of(menuNamed("Edit"), menuNamed("Copy")));

    ActionMenu[] out = resource.loadActions(guids);

    assertEquals(2, out.length);
    assertEquals("Edit", out[0].getName());
    assertEquals("Copy", out[1].getName());
    verify(adaptor).loadActions(guids);
  }

  @Test
  public void loadActionsNullAndEmptyAreEmptyWithoutDesignCall() {
    assertEquals(0, resource.loadActions(null).length);
    assertEquals(0, resource.loadActions(List.of()).length);
    verify(adaptor, never()).loadActions(any());
  }

  @Test
  public void loadActionsNullAdaptorResultIsEmptyArray() {
    when(adaptor.loadActions(any())).thenReturn(null);
    assertEquals(0, resource.loadActions(List.of(guidOf("0-107-42"))).length);
  }

  @Test
  public void loadActionsMissingGuidIs404() {
    when(adaptor.loadActions(any()))
        .thenThrow(new WebApplicationException("Action menu not found", 404));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.loadActions(List.of(guidOf("0-107-999"))));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void loadActionsInvalidGuidIs400() {
    when(adaptor.loadActions(any()))
        .thenThrow(new IllegalArgumentException("guids must be action menu GUIDs"));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.loadActions(List.of(guidOf("not-a-guid"))));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void loadActionsUnauthorizedIs403() {
    when(adaptor.loadActions(any()))
        .thenThrow(
            new WebApplicationException(
                "Request session/user required to load action menus",
                Response.Status.FORBIDDEN));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.loadActions(List.of(guidOf("0-107-42"))));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void loadActionsAdaptorFailureIs500() {
    IllegalStateException boom = new IllegalStateException("design down");
    when(adaptor.loadActions(any())).thenThrow(boom);

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.loadActions(List.of(guidOf("0-107-42"))));
    assertEquals(500, ex.getResponse().getStatus());
    assertSame(boom, ex.getCause());
  }

  @Test
  public void loadActionsWithoutInjectionFailsLoudlyEvenWhenEmpty() {
    ActionMenuResource bare = new ActionMenuResource();
    IllegalStateException nonEmpty =
        assertThrows(
            IllegalStateException.class,
            () -> bare.loadActions(List.of(guidOf("0-107-42"))));
    assertTrue(nonEmpty.getMessage().contains("not configured"));
    IllegalStateException empty =
        assertThrows(IllegalStateException.class, () -> bare.loadActions(List.of()));
    assertTrue(empty.getMessage().contains("not configured"));
  }

  @Test
  public void loadActionMenusHttpOverloadDelegatesGuidList() {
    GuidList guids = new GuidList();
    guids.add(guidOf("0-107-42"));
    when(adaptor.loadActions(any())).thenReturn(List.of(menuNamed("Edit")));

    ActionMenu[] out = resource.loadActionMenus(guids);

    assertEquals(1, out.length);
    assertEquals("Edit", out[0].getName());
    verify(adaptor).loadActions(guids);
  }

  @Test
  public void loadActionsWireBodyShapesBindViaGuidListReader() {
    // Same body shapes GuidListJsonReader binds for ACL/community bulk calls: wrapped
    // {"GuidList":[...]} and a bare JSON array of Guid objects.
    when(adaptor.loadActions(any())).thenReturn(List.of(menuNamed("Edit")));

    GuidList wrapped =
        GuidListJsonReader.parse("{\"GuidList\":[{\"stringValue\":\"0-107-42\"}]}");
    assertEquals("Edit", resource.loadActions(wrapped)[0].getName());

    GuidList bare = GuidListJsonReader.parse("[{\"stringValue\":\"0-107-42\"}]");
    assertEquals("Edit", resource.loadActions(bare)[0].getName());
  }
}
