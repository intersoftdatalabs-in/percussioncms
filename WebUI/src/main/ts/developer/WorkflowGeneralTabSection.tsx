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
import type { WorkflowDef } from "../api/developer/types";
import { catalogColors, detailSectionGroup, errorAlert } from "./catalogStyles";
import { DEV_MSG } from "./messages";
import { WorkflowContentTypesSection } from "./WorkflowContentTypesSection";
import { WorkflowDescriptionSection } from "./WorkflowDescriptionSection";
import { WorkflowMetadataSection } from "./WorkflowMetadataSection";
import { WorkflowRenameSection } from "./WorkflowRenameSection";

function WorkflowDesignGapsSection({
  designGaps,
}: {
  designGaps?: string[];
}): React.ReactElement {
  const gaps = designGaps && designGaps.length ? designGaps : [DEV_MSG.WF_GAP_GRAPH];
  return (
    <section style={{ marginTop: "16px" }} data-testid="developer-wf-gaps">
      <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.WF_GAPS}</h3>
      <ul style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
        {gaps.map((g, i) => (
          <li key={`${g}-${i}`}>{g}</li>
        ))}
      </ul>
    </section>
  );
}

export function WorkflowGeneralTabSection({
  name,
  detail,
  inflight,
  deleteBusy,
  deleteError,
  onRequestDelete,
  onDefaultUpdated,
  onDefaultChanged,
  onDescriptionUpdated,
  onRenamedSuccess,
}: {
  name: string;
  detail: WorkflowDef;
  inflight: React.MutableRefObject<boolean>;
  deleteBusy: boolean;
  deleteError: string | null;
  onRequestDelete: () => void;
  onDefaultUpdated: (workflowName: string) => void;
  onDefaultChanged?: (workflowName: string) => void;
  onDescriptionUpdated: (workflowName: string | undefined, description: string) => void;
  onRenamedSuccess: (previousName: string, newName: string) => void;
}): React.ReactElement {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
      <div style={{ ...detailSectionGroup, padding: "16px" }}>
        <WorkflowMetadataSection
          name={name}
          detail={detail}
          inflight={inflight}
          onDefaultUpdated={onDefaultUpdated}
          onDefaultChanged={onDefaultChanged}
        />

        <WorkflowDescriptionSection
          name={name}
          detailName={detail.workflowName || name}
          initialDescription={detail.workflowDescription ?? ""}
          inflight={inflight}
          onDescriptionUpdated={onDescriptionUpdated}
        />

        <WorkflowRenameSection
          name={name}
          detailName={detail.workflowName || name}
          defaultWorkflow={detail.defaultWorkflow}
          inflight={inflight}
          onRenamedSuccess={onRenamedSuccess}
        />

        {deleteError ? (
          <div
            role="alert"
            data-testid="developer-wf-delete-error"
            style={{ ...errorAlert, marginBottom: "12px" }}
          >
            {deleteError}
          </div>
        ) : null}
        <div style={{ marginBottom: "16px" }}>
          <button
            type="button"
            data-testid="developer-wf-delete"
            aria-label={DEV_MSG.WF_DETAIL_DELETE}
            disabled={deleteBusy}
            onClick={onRequestDelete}
            style={{
              padding: "8px 16px",
              background: "#c53030",
              color: "#fff",
              border: "none",
              borderRadius: "4px",
              cursor: deleteBusy ? "wait" : "pointer",
            }}
          >
            {DEV_MSG.WF_DETAIL_DELETE}
          </button>
        </div>
      </div>

      <div style={{ ...detailSectionGroup, padding: "16px" }}>
        <WorkflowContentTypesSection name={name} />
      </div>

      <div style={{ ...detailSectionGroup, padding: "16px" }}>
        <WorkflowDesignGapsSection designGaps={detail.designGaps} />
      </div>
    </div>
  );
}
