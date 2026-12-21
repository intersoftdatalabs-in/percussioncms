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

/**
 * Back-compat re-export (#8730): the shared catalog table now lives in
 * `components/CatalogTable.tsx` so Content Explorer can use it without
 * depending on `developer/`. Existing Developer imports stay unchanged.
 */
export {
  CatalogHint,
  CatalogStatus,
  SimpleCatalogTable,
  type SimpleCatalogCell,
  type SimpleCatalogCellSpec,
  type SimpleCatalogColumn,
  type SimpleCatalogHeaderRow,
  type SimpleCatalogRow,
} from "../components/CatalogTable";
