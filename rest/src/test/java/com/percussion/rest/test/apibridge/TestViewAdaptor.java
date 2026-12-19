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

import com.percussion.rest.views.IViewAdaptor;
import com.percussion.rest.views.ViewDef;
import com.percussion.rest.views.ViewExecuteRequest;
import com.percussion.rest.views.ViewExecuteResult;
import java.util.List;
import org.springframework.stereotype.Component;

/** Test adaptor for View API bridge (MainTest Spring context). */
@Component
public class TestViewAdaptor implements IViewAdaptor {

  @Override
  public List<ViewDef> listViews() {
    ViewDef viewAll = new ViewDef();
    viewAll.setName("View_All");
    viewAll.setLabel("All");
    viewAll.setType("View");
    viewAll.setSearchEngineType("internal");
    viewAll.setSearchMode("advanced");
    viewAll.setFolderPath("//Sites/Default");
    viewAll.setIncludeSubFolders(true);
    return List.of(viewAll);
  }

  @Override
  public ViewDef findViewByKey(String idOrName) {
    return null;
  }

  @Override
  public ViewExecuteResult executeView(String idOrName, ViewExecuteRequest request) {
    ViewExecuteResult empty = new ViewExecuteResult();
    empty.setChildren(List.of());
    empty.setTotalCount(0);
    empty.setStartIndex(1);
    return empty;
  }

  @Override
  public ViewDef createView(ViewDef body) {
    return body;
  }

  @Override
  public ViewDef saveView(String idOrName, ViewDef body) {
    return body;
  }

  @Override
  public ViewDef renameView(String idOrName, String newName) {
    ViewDef renamed = findViewByKey(idOrName);
    if (renamed == null) {
      renamed = new ViewDef();
    }
    renamed.setName(newName);
    return renamed;
  }

  @Override
  public ViewDef copyView(String idOrName, String newName) {
    ViewDef copied = findViewByKey(idOrName);
    if (copied == null) {
      copied = new ViewDef();
    }
    copied.setName(newName);
    return copied;
  }

  @Override
  public boolean deleteView(String idOrName) {
    return false;
  }
}
