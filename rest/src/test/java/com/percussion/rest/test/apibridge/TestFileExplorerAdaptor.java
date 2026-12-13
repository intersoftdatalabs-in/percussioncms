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

import com.percussion.rest.fileexplorer.FileExplorerContent;
import com.percussion.rest.fileexplorer.FileExplorerDownload;
import com.percussion.rest.fileexplorer.FileExplorerEntry;
import com.percussion.rest.fileexplorer.FileExplorerRoot;
import com.percussion.rest.fileexplorer.IFileExplorerAdaptor;
import java.util.List;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Component;

/** Spring test stub for {@link IFileExplorerAdaptor} (MainTest ApplicationContext). */
@Component
@Lazy
public class TestFileExplorerAdaptor implements IFileExplorerAdaptor {

  @Override
  public List<FileExplorerRoot> listRoots() {
    return List.of();
  }

  @Override
  public List<FileExplorerEntry> listChildren(String rootId, String relativePath) {
    return List.of();
  }

  @Override
  public FileExplorerContent readFile(String rootId, String relativePath) {
    return null;
  }

  @Override
  public FileExplorerDownload readFileBytes(String rootId, String relativePath) {
    return null;
  }
}
