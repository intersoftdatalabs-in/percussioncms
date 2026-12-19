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

import {
  DISPLAY_FORMAT_NAME_MAX,
  isValidDisplayFormatName,
  normalizeDisplayFormatName,
} from "../api/developer/displayFormatsApi";
import { isPackagedDisplayFormat } from "./displayFormatColumns";

/**
 * Confirm is enabled when the next name is a legal display format name
 * ({@code DisplayFormatAdaptor.requireValidName}), is not a packaged/system
 * name, and differs from the current name (a case-only change still counts).
 */
export function isDisplayFormatRenameReady(
  currentName: string | undefined | null,
  nextName: string | undefined | null,
): boolean {
  const current = normalizeDisplayFormatName(currentName);
  const next = normalizeDisplayFormatName(nextName);
  if (!next || next.length > DISPLAY_FORMAT_NAME_MAX) {
    return false;
  }
  if (!isValidDisplayFormatName(next)) {
    return false;
  }
  if (isPackagedDisplayFormat(next)) {
    return false;
  }
  return next !== current;
}
