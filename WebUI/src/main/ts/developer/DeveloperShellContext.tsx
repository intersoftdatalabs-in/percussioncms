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

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

export interface DeveloperShellContextValue {
  detailOpen: boolean;
  setDetailOpen: (open: boolean) => void;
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
}: {
  children: React.ReactNode;
}): React.ReactElement {
  const [detailOpen, setDetailOpenState] = useState(false);

  const setDetailOpen = useCallback((open: boolean) => {
    setDetailOpenState(open);
  }, []);

  const value = useMemo(
    () => ({ detailOpen, setDetailOpen }),
    [detailOpen, setDetailOpen],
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
