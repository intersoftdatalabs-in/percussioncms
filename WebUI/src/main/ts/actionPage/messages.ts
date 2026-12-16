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

/** Action Page copy. Keys resolve through the i18n message catalog. */
export const ACTION_PAGE_MSG = {
  TITLE: "Action Page",
  MISSING_ITEM: "The Action Page URL is missing a content item id.",
  LOAD_FAILED: "The item could not be loaded for the Action Page.",
  NO_ACCESS: "You do not have access to this item in its community.",
  CHOOSE_LOCATION: "Choose item location",
  CHOOSE_SITE: "Site",
  NO_SITE: "No site",
  OPEN_EDITOR: "Open in Editor",
  ACTIVE_ASSEMBLY: "Active Assembly",
  PREVIEW: "Preview",
  WORKFLOW: "Workflow",
  NO_TEMPLATES: "No Active Assembly templates are available for this item.",
  NO_TRANSITIONS: "No workflow transitions are available.",
  ACTION_FAILED: "The action could not be completed.",
  RETRY: "Retry",
} as const;
