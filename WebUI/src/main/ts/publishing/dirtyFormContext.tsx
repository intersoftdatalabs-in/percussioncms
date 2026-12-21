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

import React, { createContext, useCallback, useContext, useState } from "react";
import { message, MSG } from "../i18n/message";
import { usePublishingDialogs } from "./publishingDialogs";

interface DirtyFormContextValue {
  dirty: boolean;
  setDirty: (dirty: boolean) => void;
  /**
   * Ask before abandoning unsaved edits (#8766, parent #4530). Resolves
   * true immediately when nothing is dirty; otherwise resolves from the
   * provider-rendered in-app confirm dialog (OK discards, Cancel /
   * Escape keeps the edits and resolves false). Callers must await it
   * before navigating or resetting their forms. Without a provider the
   * form can never be dirty, so this resolves true.
   */
  confirmIfDirty: () => Promise<boolean>;
}

const DirtyFormContext = createContext<DirtyFormContextValue>({
  dirty: false,
  setDirty: () => undefined,
  confirmIfDirty: () => Promise.resolve(true),
});

export function DirtyFormProvider({
  children,
}: {
  children: React.ReactNode;
}): React.ReactElement {
  const [dirty, setDirty] = useState(false);
  const { confirm, element } = usePublishingDialogs(
    "publishing-dirty-confirm",
  );

  const confirmIfDirty = useCallback(async () => {
    if (!dirty) {
      return true;
    }
    const ok = await confirm(message(MSG.PUBLISH_DISCARD_CHANGES));
    if (ok) {
      setDirty(false);
    }
    return ok;
  }, [dirty, confirm]);

  return (
    <DirtyFormContext.Provider value={{ dirty, setDirty, confirmIfDirty }}>
      {children}
      {element}
    </DirtyFormContext.Provider>
  );
}

export function useDirtyForm(): DirtyFormContextValue {
  return useContext(DirtyFormContext);
}
