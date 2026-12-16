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

import React, { useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router";
import { BrandBar, BrandFooter } from "../../ui-themes/components";
import { restoreLastCommunityIfNeeded } from "./restoreLastCommunity";
import { SESSION_COMMUNITY_CHANGED_EVENT } from "./sessionCommunity";
import { TopNav } from "./TopNav";
import styles from "./AppLayout.module.css";

function isChromeLessPath(pathname: string): boolean {
  const segments = pathname.split("/").filter(Boolean);
  return (
    segments.length === 1 &&
    (segments[0] === "assembly" || segments[0] === "editor" || segments[0] === "actionpage")
  );
}

/**
 * Authenticated SPA chrome: brand bar, TopNav, feature outlet, footer.
 * Feature shells should use {@code embedded} (PR-3+) to avoid duplicate chrome.
 * Active Assembly is chrome-less so the assembled preview is the canvas.
 */
export function AppLayout(): React.ReactElement {
  const { pathname } = useLocation();
  const [sessionCommunityEpoch, setSessionCommunityEpoch] = useState(0);

  useEffect(() => {
    const onChanged = (): void => {
      setSessionCommunityEpoch((n) => n + 1);
    };
    window.addEventListener(SESSION_COMMUNITY_CHANGED_EVENT, onChanged);
    return () => {
      window.removeEventListener(SESSION_COMMUNITY_CHANGED_EVENT, onChanged);
    };
  }, []);

  useEffect(() => {
    void restoreLastCommunityIfNeeded();
  }, []);

  if (isChromeLessPath(pathname)) {
    return <Outlet />;
  }
  return (
    <div className={styles.shell} data-testid="perc-spa-app">
      <BrandBar />
      <TopNav />
      <main
        className={styles.main}
        data-testid="perc-spa-outlet"
        data-session-community-epoch={sessionCommunityEpoch}
      >
        <div key={sessionCommunityEpoch} className={styles.mainInner}>
          <Outlet />
        </div>
      </main>
      <BrandFooter />
    </div>
  );
}
