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

/**
 * Pure validation for the create-template-from-page name input (#9802,
 * parent #8960). The rules mirror the server-side contract in
 * {@code PSSiteTemplateService} (which mirrors {@code
 * TemplateAdaptor.validateCreateName}): trimmed, non-blank, no
 * whitespace, starts with a letter, then letters/digits/{@code .}/
 * {@code _}/{@code -}. The dialog maps each code onto the cataloged
 * design create-template messages so no new validation strings are
 * introduced.
 */

export type CreateFromPageNameError = "required" | "spaces" | "format" | null;

/** Must stay identical to the server regex {@code [A-Za-z][A-Za-z0-9._-]*} . */
const NAME_RE = /^[A-Za-z][A-Za-z0-9._-]*$/;

/**
 * Validate the operator-supplied template name; returns the trimmed name
 * on success shape {@code { ok: true, name }} via {@link
 * validateCreateFromPageName} callers that only need the error code.
 */
export function createFromPageNameError(raw: string): CreateFromPageNameError {
  const name = (raw ?? "").trim();
  if (!name) {
    return "required";
  }
  if (/\s/.test(name)) {
    return "spaces";
  }
  if (!NAME_RE.test(name)) {
    return "format";
  }
  return null;
}
