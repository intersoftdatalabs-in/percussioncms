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

import { get } from "./client";
import { PATHS } from "./paths";
import {
  normalizeCategoryTree,
  type CategoryTree,
} from "../workflowAdmin/category/CategoriesSection";

/**
 * Taxonomy tree for the Content Editor checkbox-tree control (#8341).
 *
 * <p>Reads the same category-management REST surface the Admin categories
 * editor uses ({@code GET /services/categorymanagement/category/all}), so the
 * editor and the maintenance screen cannot drift. An optional site name
 * scopes the tree exactly like the legacy {@code sys_CheckBoxTree} extension
 * ({@code /all/{sitename}}).</p>
 */
export async function fetchCategoryTree(siteName?: string): Promise<CategoryTree> {
  const site = (siteName ?? "").trim();
  const path = site
    ? `${PATHS.CATEGORY_ALL}/${encodeURIComponent(site)}`
    : PATHS.CATEGORY_ALL;
  return normalizeCategoryTree(await get<unknown>(path));
}
