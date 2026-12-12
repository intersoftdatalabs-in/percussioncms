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

package com.percussion.rest.test.apibridge;

import com.percussion.rest.userfolders.AssignUserFolderItemRequest;
import com.percussion.rest.userfolders.CreateUserFolderRequest;
import com.percussion.rest.userfolders.IUserFoldersAdaptor;
import com.percussion.rest.userfolders.RenameUserFolderRequest;
import com.percussion.rest.userfolders.UserFolderNode;
import java.util.List;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Component;

/**
 * Spring test stub for {@link IUserFoldersAdaptor}. Required for ApplicationContext load after
 * constructor injection on {@code UserFoldersResource}.
 */
@Component
@Lazy
public class TestUserFoldersAdaptor implements IUserFoldersAdaptor {

  @Override
  public List<UserFolderNode> listNodes(String domain) {
    return List.of();
  }

  @Override
  public UserFolderNode createFolder(String domain, CreateUserFolderRequest request) {
    return new UserFolderNode();
  }

  @Override
  public UserFolderNode renameFolder(
      String domain, String folderGuid, RenameUserFolderRequest request) {
    return new UserFolderNode();
  }

  @Override
  public void deleteFolder(String domain, String folderGuid) {
    // no-op test stub
  }

  @Override
  public UserFolderNode assignItem(String domain, AssignUserFolderItemRequest request) {
    return null;
  }
}
