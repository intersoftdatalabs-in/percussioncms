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
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import jakarta.ws.rs.core.Response;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/** SCIM Groups resource: bearer delegation and SCIM error/status contracts (#9124). */
@Tag("UnitTest")
public class ScimGroupsResourceTest {

  private IScimProvisioningAdaptor adaptor;
  private ScimGroupsResource resource;

  @BeforeEach
  public void setUp() {
    adaptor = mock(IScimProvisioningAdaptor.class);
    resource = new ScimGroupsResource(adaptor);
  }

  private static ScimGroup group(String name) {
    ScimGroup group = new ScimGroup();
    group.setId(name);
    group.setDisplayName(name);
    return group;
  }

  @Test
  public void unauthenticatedReturnsScim401() {
    doThrow(ScimException.unauthenticated()).when(adaptor).authenticate("Bearer bad");

    Response response = resource.getGroup("Bearer bad", "Editors");

    assertEquals(401, response.getStatus());
    assertTrue(response.getEntity() instanceof ScimError);
  }

  @Test
  public void createGroupReturns201AndDelete204() {
    when(adaptor.createGroup(org.mockito.ArgumentMatchers.any(ScimGroup.class)))
        .thenReturn(group("Editors"));

    assertEquals(201, resource.createGroup("Bearer tok", group("Editors")).getStatus());
    assertEquals(204, resource.deleteGroup("Bearer tok", "Editors").getStatus());

    verify(adaptor).createGroup(org.mockito.ArgumentMatchers.any(ScimGroup.class));
    verify(adaptor).deleteGroup("Editors");
  }

  @Test
  public void listAndPatchDelegate() {
    ScimGroupListResponse expected = new ScimGroupListResponse();
    expected.setResources(List.of(group("Editors")));
    when(adaptor.listGroups(null, 1, 100)).thenReturn(expected);
    ScimPatchOp op = new ScimPatchOp();
    op.setOp("add");
    op.setPath("members");
    when(adaptor.patchGroup("Editors", List.of(op))).thenReturn(group("Editors"));

    assertEquals(200, resource.listGroups("Bearer tok", null, 1, 100).getStatus());
    ScimPatchRequest patchBody = new ScimPatchRequest();
    patchBody.setOperations(List.of(op));
    assertEquals(200, resource.patchGroup("Bearer tok", "Editors", patchBody).getStatus());
    verify(adaptor).listGroups(null, 1, 100);
    verify(adaptor).patchGroup("Editors", List.of(op));
  }

  @Test
  public void systemGroupDeleteReturns400() {
    doThrow(ScimException.invalidValue("System groups cannot be deleted: System"))
        .when(adaptor)
        .deleteGroup("System");

    Response response = resource.deleteGroup("Bearer tok", "System");

    assertEquals(400, response.getStatus());
    assertEquals("invalidValue", ((ScimError) response.getEntity()).getScimType());
  }
}
