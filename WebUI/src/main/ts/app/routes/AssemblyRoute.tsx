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

import React from "react";
import { useSearchParams } from "react-router";
import { AssemblyCompareHost } from "../../assembly/AssemblyCompareHost";
import { AssemblyHost } from "../../assembly/AssemblyHost";

/**
 * Chrome-less Active Assembly window (spec 996 preview-first slice).
 * Mounted outside {@code AppLayout} so BrandBar / TopNav do not wrap the
 * assembled preview. {@code mode=compare} renders the Assembly Compare view
 * (T012 / FR-008) instead of the edit overlay; the legacy compare.jsp window
 * redirects here.
 */
export function AssemblyRoute(): React.ReactElement {
  const [params] = useSearchParams();
  const mode = (params.get("mode") ?? "").trim().toLowerCase();
  return mode === "compare" ? <AssemblyCompareHost /> : <AssemblyHost />;
}
