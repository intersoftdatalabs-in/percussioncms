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

import type React from "react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { DeveloperSection } from "../app/deepLinks/allowlists";
import type { DeveloperObjectTarget } from "./developerObjectTarget";

export interface DeveloperShellContextValue {
  detailOpen: boolean;
  setDetailOpen: (open: boolean) => void;
  /**
   * Pending cross-panel object hand-off (#8179). Set by Problems "Open
   * source" / Community Visibility "Open"; consumed once by the peer panel
   * for {@code target.section}, then cleared.
   */
  objectTarget: DeveloperObjectTarget | null;
  /** Hand a targeted (section, objectId) selection to the peer panel. */
  navigateToObject: (section: DeveloperSection, objectId: string) => void;
  /** Consume the pending hand-off after the peer panel applied it. */
  consumeObjectTarget: () => void;
  /** Drop a pending hand-off (e.g. manual domain-tree navigation). */
  clearObjectTarget: () => void;
}

const DeveloperShellContext = createContext<DeveloperShellContextValue | null>(
  null,
);

/**
 * Provides shell-level coordination (such as collapsing the right context rail
 * when an object detail editor is open) across Developer sections.
 */
export function DeveloperShellProvider({
  children,
  initialObjectTarget,
}: {
  children: React.ReactNode;
  /**
   * Deep-link hand-off present at shell mount (e.g. `?object=` from the
   * Developer route). Consumed once by the matching peer panel.
   */
  initialObjectTarget?: { section: DeveloperSection; objectId: string } | null;
}): React.ReactElement {
  const [detailOpen, setDetailOpenState] = useState(false);
  const [objectTarget, setObjectTarget] =
    useState<DeveloperObjectTarget | null>(() => {
      if (!initialObjectTarget) return null;
      const objectId = initialObjectTarget.objectId.trim();
      if (!objectId) return null;
      return {
        section: initialObjectTarget.section,
        objectId,
        nonce: 0,
      };
    });
  const nonceRef = useRef(1);

  const setDetailOpen = useCallback((open: boolean) => {
    setDetailOpenState(open);
  }, []);

  const navigateToObject = useCallback(
    (section: DeveloperSection, objectId: string) => {
      const trimmed = objectId.trim();
      if (!trimmed) return;
      setObjectTarget({ section, objectId: trimmed, nonce: nonceRef.current++ });
    },
    [],
  );

  const consumeObjectTarget = useCallback(() => {
    setObjectTarget(null);
  }, []);

  const clearObjectTarget = useCallback(() => {
    setObjectTarget(null);
  }, []);

  const value = useMemo(
    () => ({
      detailOpen,
      setDetailOpen,
      objectTarget,
      navigateToObject,
      consumeObjectTarget,
      clearObjectTarget,
    }),
    [
      detailOpen,
      setDetailOpen,
      objectTarget,
      navigateToObject,
      consumeObjectTarget,
      clearObjectTarget,
    ],
  );

  return (
    <DeveloperShellContext.Provider value={value}>
      {children}
    </DeveloperShellContext.Provider>
  );
}

/**
 * Reads the DeveloperShell context if rendered inside a {@link DeveloperShellProvider}.
 */
export function useDeveloperShellContext(): DeveloperShellContextValue | null {
  return useContext(DeveloperShellContext);
}

/**
 * Notifies {@link DeveloperShell} that an object detail editor is mounted so the
 * right context rail can auto-collapse and free horizontal space. Safe no-op
 * when a detail panel is rendered standalone in tests.
 */
export function useDeveloperDetailActive(active: boolean): void {
  const ctx = useContext(DeveloperShellContext);
  const setDetailOpen = ctx?.setDetailOpen;

  useEffect(() => {
    if (!setDetailOpen) return;
    setDetailOpen(active);
    return () => {
      setDetailOpen(false);
    };
  }, [active, setDetailOpen]);
}
