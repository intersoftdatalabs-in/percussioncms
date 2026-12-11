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
import type { WorkflowDef } from "../api/developer/types";
import { setDefaultWorkflow } from "../api/developer/workflowsApi";
import { catalogColors, errorAlert, metaGrid, monoCell } from "./catalogStyles";
import { panelErrMsg } from "./errors";
import { DEV_MSG } from "./messages";

export function WorkflowMetadataSection({
  name,
  detail,
  inflight,
  onDefaultUpdated,
  onDefaultChanged,
}: {
  name: string;
  detail: WorkflowDef;
  inflight: React.MutableRefObject<boolean>;
  onDefaultUpdated: (workflowName: string) => void;
  onDefaultChanged?: (workflowName: string) => void;
}): React.ReactElement {
  const [defaultBusy, setDefaultBusy] = useState(false);
  const [defaultError, setDefaultError] = useState<string | null>(null);
  const [defaultNotice, setDefaultNotice] = useState<string | null>(null);

  useEffect(() => {
    setDefaultError(null);
    setDefaultNotice(null);
  }, [name]);

  async function handleSetDefault(): Promise<void> {
    if (defaultBusy || detail.defaultWorkflow || inflight.current) {
      return;
    }
    const targetName = (detail.workflowName || name).trim();
    if (!targetName) {
      return;
    }
    inflight.current = true;
    setDefaultBusy(true);
    setDefaultError(null);
    setDefaultNotice(null);
    try {
      const updated = await setDefaultWorkflow(targetName);
      const resolvedName = updated.workflowName || targetName;
      onDefaultUpdated(resolvedName);
      setDefaultNotice(DEV_MSG.WF_DETAIL_SET_DEFAULT_SAVED);
      onDefaultChanged?.(resolvedName);
    } catch (err: unknown) {
      setDefaultError(panelErrMsg(err, DEV_MSG.WF_DETAIL_SET_DEFAULT_ERROR));
    } finally {
      inflight.current = false;
      setDefaultBusy(false);
    }
  }

  return (
    <header style={{ marginBottom: "16px" }}>
      <dl style={metaGrid}>
        <dt>{DEV_MSG.WF_COL_NAME}</dt>
        <dd style={{ margin: 0, ...monoCell }}>{detail.workflowName || "—"}</dd>
        <dt>{DEV_MSG.WF_COL_DESC}</dt>
        <dd style={{ margin: 0 }}>{detail.workflowDescription || "—"}</dd>
        <dt>{DEV_MSG.WF_COL_DEFAULT}</dt>
        <dd style={{ margin: 0 }} data-testid="developer-wf-default-flag">
          {detail.defaultWorkflow ? DEV_MSG.WF_YES : DEV_MSG.WF_NO}
          {detail.defaultWorkflow ? (
            <span
              data-testid="developer-wf-default-current"
              style={{ marginLeft: "8px", color: catalogColors.muted }}
            >
              {DEV_MSG.WF_DETAIL_SET_DEFAULT_DONE}
            </span>
          ) : (
            <button
              type="button"
              data-testid="developer-wf-set-default"
              onClick={() => void handleSetDefault()}
              disabled={defaultBusy}
              style={{ marginLeft: "8px" }}
            >
              {defaultBusy
                ? DEV_MSG.WF_DETAIL_SET_DEFAULT_BUSY
                : DEV_MSG.WF_DETAIL_SET_DEFAULT}
            </button>
          )}
          {defaultError ? (
            <div
              role="alert"
              data-testid="developer-wf-default-error"
              style={{ ...errorAlert, marginTop: "8px" }}
            >
              {defaultError}
            </div>
          ) : null}
          {defaultNotice ? (
            <div
              role="status"
              data-testid="developer-wf-default-notice"
              style={{ color: catalogColors.accent, marginTop: "8px" }}
            >
              {defaultNotice}
            </div>
          ) : null}
        </dd>
        <dt>{DEV_MSG.WF_COL_STAGING}</dt>
        <dd style={{ margin: 0 }}>{detail.stagingRoleNames || "—"}</dd>
      </dl>
    </header>
  );
}
