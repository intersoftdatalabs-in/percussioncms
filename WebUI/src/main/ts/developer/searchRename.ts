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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import {
  SEARCH_NAME_MAX,
  isPackagedSearchName,
  isValidSearchName,
} from "../api/developer/searchesApi";

/**
 * Rename is offered only for a custom search. Packaged / system searches
 * ({@code Default_Search}, {@code RC_Search}) must not call the rename API.
 */
export function canOfferSearchRename(name: string | undefined | null): boolean {
  return !isPackagedSearchName(name);
}

/**
 * Confirm is enabled when the next name is a legal search name
 * ({@code SearchAdaptor.requireValidName}), is not itself a packaged search
 * name, and differs from the current name (a case-only change still
 * counts).
 */
export function isSearchRenameReady(
  currentName: string | undefined | null,
  nextName: string | undefined | null,
): boolean {
  const current = (currentName ?? "").trim();
  const next = (nextName ?? "").trim();
  if (!next || next.length > SEARCH_NAME_MAX) {
    return false;
  }
  if (!isValidSearchName(next)) {
    return false;
  }
  if (isPackagedSearchName(next)) {
    return false;
  }
  return next !== current;
}
