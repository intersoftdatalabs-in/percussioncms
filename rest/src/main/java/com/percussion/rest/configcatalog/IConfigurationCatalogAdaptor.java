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

package com.percussion.rest.configcatalog;

import java.util.List;

/**
 * Read-only adaptor for the centralized configuration catalog (#9029 Slice 1). Implemented in
 * sitemanage ({@code ConfigurationCatalogAdaptor}); read requires Admin or Designer role there.
 * Secret values are always masked — implementations must never return a raw secret.
 */
public interface IConfigurationCatalogAdaptor {

  /**
   * Search/list catalog entries.
   *
   * @param query free text matched against key, display name, description, category, source file;
   *     blank/null matches all
   * @param category exact category filter (case-insensitive); blank/null matches all
   * @param sourceFile exact source-file filter (case-insensitive); blank/null matches all
   * @return matching entries with masked secret values, never {@code null}
   */
  List<ConfigurationCatalogEntry> listEntries(String query, String category, String sourceFile);

  /**
   * @param key exact catalog key (case-sensitive)
   * @return the entry, or {@code null} when the key is not in the Server/JVM catalog
   */
  ConfigurationCatalogEntry findEntryByKey(String key);
}
