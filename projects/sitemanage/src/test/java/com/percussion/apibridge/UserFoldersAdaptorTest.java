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
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.rest.userfolders.AssignUserFolderItemRequest;
import com.percussion.rest.userfolders.CreateUserFolderRequest;
import com.percussion.rest.userfolders.RenameUserFolderRequest;
import com.percussion.rest.userfolders.UserFolderNode;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.data.PSDesignGuid;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.ui.IPSUiService;
import com.percussion.services.ui.data.PSHierarchyNode;
import com.percussion.utils.guid.IPSGuid;
import jakarta.ws.rs.WebApplicationException;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Unit tests for {@link UserFoldersAdaptor}. */
public class UserFoldersAdaptorTest {

  private IPSUiService uiService;
  private UserFoldersAdaptor adaptor;
  private IPSGuid rootGuid;
  private PSHierarchyNode rootNode;

  @BeforeEach
  void setUp() {
    uiService = mock(IPSUiService.class);
    adaptor = new UserFoldersAdaptor(uiService, () -> true);
    rootGuid = new PSDesignGuid(new PSGuid(PSTypeEnum.HIERARCHY_NODE, 100L));
    rootNode = new PSHierarchyNode("contentTypes", rootGuid, PSHierarchyNode.NodeType.FOLDER);
  }

  @Test
  void listNodesEmptyWhenDomainRootMissing() {
    when(uiService.findHierarchyNodes("contentTypes", null, PSHierarchyNode.NodeType.FOLDER))
        .thenReturn(List.of());
    assertEquals(List.of(), adaptor.listNodes("content-types"));
  }

  @Test
  void listNodesReturnsFoldersAndPlaceholdersInDomainSubtree() {
    IPSGuid folderGuid = new PSDesignGuid(new PSGuid(PSTypeEnum.HIERARCHY_NODE, 101L));
    PSHierarchyNode folder =
        new PSHierarchyNode("Editorial", folderGuid, PSHierarchyNode.NodeType.FOLDER);
    folder.setParentId(rootGuid);

    IPSGuid itemGuid = new PSDesignGuid(new PSGuid(PSTypeEnum.HIERARCHY_NODE, 102L));
    PSHierarchyNode item =
        new PSHierarchyNode("Page", itemGuid, PSHierarchyNode.NodeType.PLACEHOLDER);
    item.setParentId(folderGuid);
    item.addProperty(UserFoldersAdaptor.PROP_OBJECT_KEY, "percPage");
    item.addProperty(UserFoldersAdaptor.PROP_GUID, "0-6-311");

    IPSGuid otherGuid = new PSDesignGuid(new PSGuid(PSTypeEnum.HIERARCHY_NODE, 200L));
    PSHierarchyNode otherRoot =
        new PSHierarchyNode("Slots", otherGuid, PSHierarchyNode.NodeType.FOLDER);

    when(uiService.findHierarchyNodes("contentTypes", null, PSHierarchyNode.NodeType.FOLDER))
        .thenReturn(List.of(rootNode));
    when(uiService.getAllHierarchyNodes()).thenReturn(List.of(rootNode, folder, item, otherRoot));
    when(uiService.findHierarchyNode(itemGuid)).thenReturn(Optional.of(item));

    List<UserFolderNode> nodes = adaptor.listNodes("content-types");
    assertEquals(2, nodes.size());
    assertEquals("FOLDER", nodes.get(0).getNodeType());
    assertEquals("Editorial", nodes.get(0).getName());
    assertNull(nodes.get(0).getParentGuid());

    assertEquals("PLACEHOLDER", nodes.get(1).getNodeType());
    assertEquals("percPage", nodes.get(1).getObjectKey());
    assertEquals("0-6-311", nodes.get(1).getObjectGuid());
    assertEquals(folderGuid.toString(), nodes.get(1).getParentGuid());
  }

  @Test
  void createFolderPersistsUnderDomainRoot() throws Exception {
    IPSGuid createdGuid = new PSDesignGuid(new PSGuid(PSTypeEnum.HIERARCHY_NODE, 105L));
    PSHierarchyNode created =
        new PSHierarchyNode("Landing Pages", createdGuid, PSHierarchyNode.NodeType.FOLDER);
    created.setParentId(rootGuid);

    when(uiService.findHierarchyNodes("templates", null, PSHierarchyNode.NodeType.FOLDER))
        .thenReturn(List.of());
    PSHierarchyNode tplRoot =
        new PSHierarchyNode("templates", rootGuid, PSHierarchyNode.NodeType.FOLDER);
    when(uiService.createHierarchyNode("templates", null, PSHierarchyNode.NodeType.FOLDER))
        .thenReturn(tplRoot);
    when(uiService.findHierarchyNodes("%", rootGuid, null)).thenReturn(List.of());
    when(uiService.createHierarchyNode("Landing Pages", rootGuid, PSHierarchyNode.NodeType.FOLDER))
        .thenReturn(created);

    UserFolderNode dto =
        adaptor.createFolder("templates", new CreateUserFolderRequest("Landing Pages", null));
    assertNotNull(dto);
    assertEquals("Landing Pages", dto.getName());
    assertEquals("FOLDER", dto.getNodeType());
    assertNull(dto.getParentGuid());
    verify(uiService).saveHierarchyNode(created);
  }

  @Test
  void createFolderRejectsDuplicateSiblingWith409() {
    IPSGuid existingGuid = new PSDesignGuid(new PSGuid(PSTypeEnum.HIERARCHY_NODE, 106L));
    PSHierarchyNode existing =
        new PSHierarchyNode("Editorial", existingGuid, PSHierarchyNode.NodeType.FOLDER);
    existing.setParentId(rootGuid);

    when(uiService.findHierarchyNodes("contentTypes", null, PSHierarchyNode.NodeType.FOLDER))
        .thenReturn(List.of(rootNode));
    when(uiService.findHierarchyNodes("%", rootGuid, null)).thenReturn(List.of(existing));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () ->
                adaptor.createFolder(
                    "content-types", new CreateUserFolderRequest("Editorial", null)));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  void renameFolderUpdatesName() throws Exception {
    PSHierarchyNode slotsRoot =
        new PSHierarchyNode("slots", rootGuid, PSHierarchyNode.NodeType.FOLDER);
    IPSGuid folderGuid = new PSDesignGuid(new PSGuid(PSTypeEnum.HIERARCHY_NODE, 107L));
    PSHierarchyNode folder =
        new PSHierarchyNode("OldName", folderGuid, PSHierarchyNode.NodeType.FOLDER);
    folder.setParentId(rootGuid);

    when(uiService.findHierarchyNodes("slots", null, PSHierarchyNode.NodeType.FOLDER))
        .thenReturn(List.of(slotsRoot));
    when(uiService.findHierarchyNode(folderGuid)).thenReturn(Optional.of(folder));
    when(uiService.getAllHierarchyNodes()).thenReturn(List.of(slotsRoot, folder));
    when(uiService.findHierarchyNodes("%", rootGuid, null)).thenReturn(List.of());

    UserFolderNode updated =
        adaptor.renameFolder("slots", folderGuid.toString(), new RenameUserFolderRequest("NewName"));
    assertNotNull(updated);
    assertEquals("NewName", updated.getName());
    verify(uiService).saveHierarchyNode(folder);
  }

  @Test
  void renameFolderAcceptsNumericDesignGuidString() throws Exception {
    PSHierarchyNode slotsRoot =
        new PSHierarchyNode("slots", rootGuid, PSHierarchyNode.NodeType.FOLDER);
    IPSGuid folderGuid = new PSDesignGuid(new PSGuid(PSTypeEnum.HIERARCHY_NODE, 111L));
    PSHierarchyNode folder =
        new PSHierarchyNode("Before", folderGuid, PSHierarchyNode.NodeType.FOLDER);
    folder.setParentId(rootGuid);

    when(uiService.findHierarchyNodes("slots", null, PSHierarchyNode.NodeType.FOLDER))
        .thenReturn(List.of(slotsRoot));
    when(uiService.findHierarchyNode(any(IPSGuid.class))).thenReturn(Optional.of(folder));
    when(uiService.getAllHierarchyNodes()).thenReturn(List.of(slotsRoot, folder));
    when(uiService.findHierarchyNodes("%", rootGuid, null)).thenReturn(List.of());

    String numericDesignGuid = String.valueOf(new PSDesignGuid(folderGuid).getValue());
    UserFolderNode updated =
        adaptor.renameFolder("slots", numericDesignGuid, new RenameUserFolderRequest("After"));
    assertNotNull(updated);
    assertEquals("After", updated.getName());
  }

  @Test
  void deleteFolderCallsServiceDelete() {
    PSHierarchyNode slotsRoot =
        new PSHierarchyNode("slots", rootGuid, PSHierarchyNode.NodeType.FOLDER);
    IPSGuid folderGuid = new PSDesignGuid(new PSGuid(PSTypeEnum.HIERARCHY_NODE, 108L));
    PSHierarchyNode folder =
        new PSHierarchyNode("Temp", folderGuid, PSHierarchyNode.NodeType.FOLDER);
    folder.setParentId(rootGuid);

    when(uiService.findHierarchyNodes("slots", null, PSHierarchyNode.NodeType.FOLDER))
        .thenReturn(List.of(slotsRoot));
    when(uiService.findHierarchyNode(folderGuid)).thenReturn(Optional.of(folder));
    when(uiService.getAllHierarchyNodes()).thenReturn(List.of(slotsRoot, folder));

    adaptor.deleteFolder("slots", folderGuid.toString());
    verify(uiService).deleteHierarchyNode(folderGuid);
  }

  @Test
  void nonAdminIsRejectedWith403() {
    UserFoldersAdaptor nonAdmin = new UserFoldersAdaptor(uiService, () -> false);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> nonAdmin.createFolder("slots", new CreateUserFolderRequest("Test", null)));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  void assignItemCreatesPlaceholderAndUnfileDeletesIt() throws Exception {
    PSHierarchyNode slotsRoot =
        new PSHierarchyNode("slots", rootGuid, PSHierarchyNode.NodeType.FOLDER);
    IPSGuid folderGuid = new PSDesignGuid(new PSGuid(PSTypeEnum.HIERARCHY_NODE, 109L));
    PSHierarchyNode folder =
        new PSHierarchyNode("MyFolder", folderGuid, PSHierarchyNode.NodeType.FOLDER);
    folder.setParentId(rootGuid);

    IPSGuid phGuid = new PSDesignGuid(new PSGuid(PSTypeEnum.HIERARCHY_NODE, 110L));
    PSHierarchyNode placeholder =
        new PSHierarchyNode("Slot A", phGuid, PSHierarchyNode.NodeType.PLACEHOLDER);
    placeholder.setParentId(folderGuid);

    when(uiService.findHierarchyNodes("slots", null, PSHierarchyNode.NodeType.FOLDER))
        .thenReturn(List.of(slotsRoot));
    when(uiService.getAllHierarchyNodes()).thenReturn(List.of(slotsRoot, folder));
    when(uiService.findHierarchyNode(folderGuid)).thenReturn(Optional.of(folder));
    when(uiService.createHierarchyNode(
            "slotA", folderGuid, PSHierarchyNode.NodeType.PLACEHOLDER))
        .thenReturn(placeholder);

    UserFolderNode assigned =
        adaptor.assignItem(
            "slots",
            new AssignUserFolderItemRequest("slotA", "0-108-501", "Slot A", folderGuid.toString()));
    assertNotNull(assigned);
    assertEquals("PLACEHOLDER", assigned.getNodeType());
    assertEquals("slotA", assigned.getObjectKey());
    verify(uiService).saveHierarchyNode(placeholder);

    // Unfile
    when(uiService.getAllHierarchyNodes()).thenReturn(List.of(slotsRoot, folder, placeholder));
    when(uiService.findHierarchyNode(phGuid)).thenReturn(Optional.of(placeholder));
    UserFolderNode unfiled =
        adaptor.assignItem(
            "slots", new AssignUserFolderItemRequest("slotA", "0-108-501", "Slot A", null));
    assertNull(unfiled);
    verify(uiService).deleteHierarchyNode(phGuid);
  }

  @Test
  void mutationsInvokeHierarchyCacheRefresherIncludingMove() throws Exception {
    AtomicInteger refreshCount = new AtomicInteger(0);
    UserFoldersAdaptor refreshingAdaptor =
        new UserFoldersAdaptor(uiService, () -> true, refreshCount::incrementAndGet);

    PSHierarchyNode slotsRoot =
        new PSHierarchyNode("slots", rootGuid, PSHierarchyNode.NodeType.FOLDER);
    IPSGuid folderAGuid = new PSDesignGuid(new PSGuid(PSTypeEnum.HIERARCHY_NODE, 120L));
    PSHierarchyNode folderA =
        new PSHierarchyNode("FolderA", folderAGuid, PSHierarchyNode.NodeType.FOLDER);
    folderA.setParentId(rootGuid);

    IPSGuid folderBGuid = new PSDesignGuid(new PSGuid(PSTypeEnum.HIERARCHY_NODE, 121L));
    PSHierarchyNode folderB =
        new PSHierarchyNode("FolderB", folderBGuid, PSHierarchyNode.NodeType.FOLDER);
    folderB.setParentId(rootGuid);

    IPSGuid phGuid = new PSDesignGuid(new PSGuid(PSTypeEnum.HIERARCHY_NODE, 122L));
    PSHierarchyNode placeholder =
        new PSHierarchyNode("slotA", phGuid, PSHierarchyNode.NodeType.PLACEHOLDER);
    placeholder.setParentId(folderAGuid);
    placeholder.addProperty(UserFoldersAdaptor.PROP_OBJECT_KEY, "slotA");

    when(uiService.findHierarchyNodes("slots", null, PSHierarchyNode.NodeType.FOLDER))
        .thenReturn(List.of(slotsRoot));
    when(uiService.findHierarchyNodes("%", rootGuid, null)).thenReturn(List.of());
    when(uiService.createHierarchyNode("FolderA", rootGuid, PSHierarchyNode.NodeType.FOLDER))
        .thenReturn(folderA);

    refreshingAdaptor.createFolder("slots", new CreateUserFolderRequest("FolderA", null));
    assertEquals(1, refreshCount.get());

    when(uiService.findHierarchyNode(folderAGuid)).thenReturn(Optional.of(folderA));
    when(uiService.getAllHierarchyNodes()).thenReturn(List.of(slotsRoot, folderA, folderB));
    refreshingAdaptor.renameFolder(
        "slots", folderAGuid.toString(), new RenameUserFolderRequest("FolderARenamed"));
    assertEquals(2, refreshCount.get());

    when(uiService.findHierarchyNode(folderBGuid)).thenReturn(Optional.of(folderB));
    when(uiService.getAllHierarchyNodes())
        .thenReturn(List.of(slotsRoot, folderA, folderB, placeholder));
    when(uiService.findHierarchyNode(phGuid)).thenReturn(Optional.of(placeholder));
    UserFolderNode moved =
        refreshingAdaptor.assignItem(
            "slots", new AssignUserFolderItemRequest("slotA", null, "Slot A", folderBGuid.toString()));
    assertEquals(folderBGuid.toString(), moved.getParentGuid());
    verify(uiService).moveChildren(folderAGuid, folderBGuid, List.of(phGuid));
    assertEquals(3, refreshCount.get());

    refreshingAdaptor.assignItem(
        "slots", new AssignUserFolderItemRequest("slotA", null, "Slot A", null));
    assertEquals(4, refreshCount.get());

    refreshingAdaptor.deleteFolder("slots", folderAGuid.toString());
    assertEquals(5, refreshCount.get());
  }
}
