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

import React, { lazy } from "react";
import { useParams, useSearchParams } from "react-router";
import { loadComponent } from "../../registry";
import { normalizeObjectToken } from "../deepLinks/allowlists";
import { DEV_MSG } from "../../developer/messages";
import { LazyRouteFrame } from "./RouteErrorBoundary";
import { RequireRole } from "./RequireRole";

const DeveloperShellLazy = lazy(() =>
  loadComponent("DeveloperShell").then((C) => ({ default: C })),
);

/**
 * SPA Developer module — Admin or Designer.
 *
 * Path contract is `/developer/:section`; `?object=<catalog token>` deep-links
 * into the peer catalog (auto-select + open, or a missing-object notice).
 */
export function DeveloperRoute(): React.ReactElement {
  const { section } = useParams();
  const [searchParams] = useSearchParams();

  return (
    <RequireRole gate="adminOrDesigner">
      <LazyRouteFrame
        label={DEV_MSG.TITLE}
        fallback={
          <div data-testid="route-developer-loading" style={{ padding: "1.5rem" }}>
            {DEV_MSG.SHELL_LOADING}
          </div>
        }
      >
        <DeveloperShellLazy
          embedded
          initialSection={section}
          initialObjectId={normalizeObjectToken(searchParams.get("object"))}
        />
      </LazyRouteFrame>
    </RequireRole>
  );
}
