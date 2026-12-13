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

import com.percussion.rest.databaseexplorer.DatabaseExplorerColumn;
import com.percussion.rest.databaseexplorer.DatabaseExplorerDatasource;
import com.percussion.rest.databaseexplorer.DatabaseExplorerPreview;
import com.percussion.rest.databaseexplorer.DatabaseExplorerTable;
import com.percussion.rest.databaseexplorer.IDatabaseExplorerAdaptor;
import java.util.List;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Component;

/** Spring test stub for {@link IDatabaseExplorerAdaptor} (MainTest ApplicationContext). */
@Component
@Lazy
public class TestDatabaseExplorerAdaptor implements IDatabaseExplorerAdaptor {

  @Override
  public List<DatabaseExplorerDatasource> listDatasources() {
    return List.of();
  }

  @Override
  public List<DatabaseExplorerTable> listTables(String datasourceId) {
    return List.of();
  }

  @Override
  public List<DatabaseExplorerColumn> listColumns(
      String datasourceId, String tableName, String schema) {
    return List.of();
  }

  @Override
  public DatabaseExplorerPreview previewRows(
      String datasourceId, String tableName, String schema, int limit) {
    DatabaseExplorerPreview preview = new DatabaseExplorerPreview();
    preview.setLimit(limit);
    return preview;
  }
}
