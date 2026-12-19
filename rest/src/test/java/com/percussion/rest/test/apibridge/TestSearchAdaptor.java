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

import com.percussion.rest.searches.ISearchAdaptor;
import com.percussion.rest.searches.SearchDef;
import com.percussion.rest.searches.SearchExecuteRequest;
import com.percussion.rest.searches.SearchExecuteResult;
import java.util.List;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Component;

/**
 * Spring test stub for {@link ISearchAdaptor}. Required for ApplicationContext load.
 *
 * <p>Must implement the exact adaptor type {@code SearchResource} injects — a supertype stub
 * fails {@code MainTest} / {@code RolesTest} with {@code No qualifying bean of type
 * ISearchAdaptor}. Write methods are trivial; durable create/list/delete is covered by
 * {@code SearchResourcePersistContractTest} and production {@code SearchAdaptor} (PR #4088).
 */
@Component
@Lazy
public class TestSearchAdaptor implements ISearchAdaptor {

  @Override
  public List<SearchDef> listSearches() {
    return listSearches(false);
  }

  @Override
  public List<SearchDef> listSearches(boolean includeViews) {
    if (!includeViews) {
      return List.of();
    }
    SearchDef viewAll = new SearchDef();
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
  public SearchDef findSearchByKey(String idOrName) {
    return null;
  }

  @Override
  public SearchExecuteResult executeSearch(String idOrName, SearchExecuteRequest request) {
    SearchExecuteResult empty = new SearchExecuteResult();
    empty.setChildren(List.of());
    empty.setTotalCount(0);
    empty.setStartIndex(1);
    return empty;
  }

  @Override
  public SearchDef createSearch(SearchDef body) {
    return body;
  }

  @Override
  public SearchDef saveSearch(String idOrName, SearchDef body) {
    return body;
  }

  @Override
  public SearchDef renameSearch(String idOrName, String newName) {
    SearchDef renamed = findSearchByKey(idOrName);
    if (renamed == null) {
      renamed = new SearchDef();
    }
    renamed.setName(newName);
    return renamed;
  }

  @Override
  public SearchDef copySearch(String idOrName, String newName) {
    SearchDef copied = findSearchByKey(idOrName);
    if (copied == null) {
      copied = new SearchDef();
    }
    copied.setName(newName);
    return copied;
  }

  @Override
  public boolean deleteSearch(String idOrName) {
    return false;
  }
}
