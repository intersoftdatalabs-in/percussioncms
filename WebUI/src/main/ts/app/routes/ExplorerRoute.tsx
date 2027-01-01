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

import React, { lazy, useCallback, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import {
  BootstrapProvider,
  useSpaBootstrapOptional,
} from "../bootstrap/BootstrapContext";
import { loadSpaBootstrap } from "../bootstrap/loadBootstrap";
import { loadComponent } from "../../registry";
import { LazyRouteFrame } from "./RouteErrorBoundary";
import styles from "./ExplorerRoute.module.css";
import {
  parseExplorerUrlState,
  serializeExplorerUrlState,
  type ExplorerUrlState,
  type ExplorerUrlSync,
  type ExplorerUrlSyncMode,
} from "../../contentExplorer/explorerUrlState";

const ContentExplorerShellLazy = lazy(() =>
  loadComponent("ContentExplorerShell").then((C) => ({ default: C })),
);

/**
 * SPA Content Explorer route (PR-6 + #9849 URL deep-linking).
 * Deep-link state lives in the client search ({@code /explorer?path=/Sites/...
 * &view=…&search=…&panel=…} under basename), seeded from the server
 * {@code spa.jsp?entry=explorer&…} handoff or a path refresh. The route owns
 * the router sync: it parses the current location into an
 * {@link ExplorerUrlState}, hands it to the shell, and writes shell changes
 * back with {@code push} (navigation) or {@code replace} (typing) so Back /
 * Forward walk Explorer states without full reloads or history spam.
 */
export function ExplorerRoute(): React.ReactElement {
  const location = useLocation();
  const navigate = useNavigate();
  const fromContext = useSpaBootstrapOptional();
  const bootstrap = fromContext ?? loadSpaBootstrap();
  const urlState = useMemo(
    () => parseExplorerUrlState(location.search),
    [location.search],
  );
  const urlStateKey = useMemo(
    () => serializeExplorerUrlState(urlState),
    [urlState],
  );
  /**
   * Mount-time tree root (#9849 erlang-fix P1). The shell renders
   * {@code initialPath} as the ExplorerTree root, so it must stay the
   * deep-link path captured at mount: deriving it from the live
   * {@code urlState} re-rooted the tree at every folder click (the URL
   * sync pushes {@code ?path=} per navigation), dropping the selected
   * folder, its ancestors, and its siblings. The current folder still
   * flows to the shell via {@code urlSync.state}; leaving and re-entering
   * the route remounts and re-captures a fresh deep-link root.
   */
  const [initialPath] = useState(() => urlState.path ?? "/");
  const handleUrlStateChange = useCallback(
    (next: ExplorerUrlState, mode: ExplorerUrlSyncMode) => {
      const query = serializeExplorerUrlState(next);
      if (query === urlStateKey) {
        return;
      }
      navigate(
        { search: query ? `?${query}` : "" },
        { replace: mode === "replace" },
      );
    },
    [navigate, urlStateKey],
  );
  const urlSync = useMemo<ExplorerUrlSync>(
    () => ({ state: urlState, onChange: handleUrlStateChange }),
    [urlState, handleUrlStateChange],
  );

  return (
    <BootstrapProvider value={bootstrap}>
      <LazyRouteFrame
        label="Content Explorer"
        fallback={
          <div
            className={styles.loading}
            data-testid="explorer-route-loading"
            role="status"
          >
            Loading Content Explorer…
          </div>
        }
      >
        <ContentExplorerShellLazy initialPath={initialPath} urlSync={urlSync} />
      </LazyRouteFrame>
    </BootstrapProvider>
  );
}
