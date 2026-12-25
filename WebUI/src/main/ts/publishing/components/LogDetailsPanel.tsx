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

import React, { useMemo, useState } from "react";
import { message, MSG } from "../../i18n/message";
import {
  copyPublishLogItemLocation,
  extractLogItems,
  filterLogItems,
  writeClipboardText,
  type CopyLogLocationOutcome,
  type PublishLogItem,
} from "../logDetails";
import { reserveEditorWindow } from "../../editor/openEditorHost";
import {
  logItemCanOpen,
  openLogItemInEditor,
  type OpenLogItemReason,
  type OpenLogItemResult,
} from "../openLogItemInEditor";
import { SimpleCatalogTable } from "../../components/CatalogTable";
import {
  buttonStyle,
  emptyStyle,
  formRowStyle,
  toolbarStyle,
} from "../publishing.styles";

export interface LogDetailsPanelProps {
  details: unknown;
  jobSummary?: {
    jobId?: string | number;
    siteName?: string;
    serverName?: string;
    status?: string;
    errorMessage?: string;
  };
  onClose: () => void;
  /** Test seam. Production uses {@link openLogItemInEditor}. */
  openItem?: (
    contentId: string | number | null | undefined,
    reservedWindow?: Window | null,
  ) => Promise<OpenLogItemResult>;
  /** Test seam. Production uses {@link writeClipboardText}. */
  writeLocation?: (text: string) => Promise<boolean>;
}

function openFailureMessage(reason: OpenLogItemReason): string {
  if (reason === "forbidden") {
    return message(MSG.PUBLISH_LOG_ITEM_FORBIDDEN);
  }
  if (reason === "not_found") {
    return message(MSG.PUBLISH_LOG_ITEM_NOT_FOUND);
  }
  if (reason === "missing_id") {
    return message(MSG.PUBLISH_LOG_ITEM_NO_ID);
  }
  return message(MSG.PUBLISH_LOG_ITEM_OPEN_FAILED);
}

/**
 * Structured publish log details (OPS-23) — item table instead of raw JSON only.
 */
export function LogDetailsPanel({
  details,
  jobSummary,
  onClose,
  openItem = (contentId, reservedWindow) =>
    openLogItemInEditor(contentId, { reservedWindow }),
  writeLocation = writeClipboardText,
}: LogDetailsPanelProps): React.ReactElement {
  const items = useMemo(() => extractLogItems(details), [details]);
  const [filter, setFilter] = useState("");
  const [selected, setSelected] = useState<PublishLogItem | null>(null);
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState<string | null>(null);
  const [copyNotice, setCopyNotice] = useState<CopyLogLocationOutcome | null>(
    null,
  );
  const filtered = useMemo(
    () => filterLogItems(items, filter),
    [items, filter],
  );

  async function onCopyLocation(item: PublishLogItem): Promise<void> {
    const outcome = await copyPublishLogItemLocation(item, writeLocation);
    setCopyNotice(outcome);
  }

  function copyNoticeText(notice: CopyLogLocationOutcome): string {
    if (notice.kind === "copied") {
      return message(MSG.PUBLISH_LOCATION_COPIED);
    }
    if (notice.kind === "missing") {
      return message(MSG.PUBLISH_LOCATION_MISSING);
    }
    return message(MSG.PUBLISH_LOCATION_CLIPBOARD_FAILED);
  }

  return (
    <div data-testid="publish-log-details" style={{ marginTop: 16 }}>
      <div style={toolbarStyle}>
        <h3 style={{ margin: 0, fontSize: "1rem" }}>
          {message(MSG.PUBLISH.LOGS_DETAILS.HEADING)}
        </h3>
        <button type="button" style={buttonStyle} onClick={onClose}>
          {message(MSG.PUBLISH_BACK)}
        </button>
      </div>

      {jobSummary && (
        <dl style={{ fontSize: "0.9rem", marginBottom: 12 }}>
          {jobSummary.jobId != null && (
            <>
              <dt style={{ fontWeight: 600 }}>{message(MSG.PUBLISH.LOGS_DETAILS.JOB_ID)}</dt>
              <dd>{String(jobSummary.jobId)}</dd>
            </>
          )}
          {jobSummary.siteName && (
            <>
              <dt style={{ fontWeight: 600 }}>
                {message(MSG.PUBLISH_SECTION_SITES)}
              </dt>
              <dd>{jobSummary.siteName}</dd>
            </>
          )}
          {jobSummary.serverName && (
            <>
              <dt style={{ fontWeight: 600 }}>
                {message(MSG.PUBLISH_SELECT_SERVER)}
              </dt>
              <dd>{jobSummary.serverName}</dd>
            </>
          )}
          {jobSummary.status && (
            <>
              <dt style={{ fontWeight: 600 }}>
                {message(MSG.PUBLISH_SECTION_STATUS)}
              </dt>
              <dd>{jobSummary.status}</dd>
            </>
          )}
          {jobSummary.errorMessage && jobSummary.errorMessage.trim() !== "" && (
            <>
              <dt style={{ fontWeight: 600 }}>
                {message(MSG.PUBLISH_FAILURE_REASON)}
              </dt>
              <dd data-testid="publish-log-detail-error">
                {jobSummary.errorMessage}
              </dd>
            </>
          )}
        </dl>
      )}

      <p style={{ fontSize: "0.9rem" }}>
        {message(MSG.PUBLISH.LOGS_DETAILS.ITEMS_ATTEMPTED, [items.length])}
      </p>

      {items.length === 0 ? (
        <p style={emptyStyle}>{message(MSG.PUBLISH_EMPTY_LOGS)}</p>
      ) : (
        <>
          <div style={formRowStyle}>
            <label htmlFor="log-item-filter">{message(MSG.PUBLISH.LOGS_DETAILS.FILTER_ITEMS)}</label>
            <input
              id="log-item-filter"
              data-testid="publish-log-item-filter"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder={message(MSG.PUBLISH_LOG_ITEM_FILTER_PLACEHOLDER)}
            />
          </div>
          <SimpleCatalogTable
            tableTestId="publish-log-details-table"
            rowTestId="publish-log-details-row"
            columns={[
              "",
              message(MSG.PUBLISH_SECTION_STATUS),
              message(MSG.PUBLISH.LOGS_DETAILS.OPERATION),
              message(MSG.PUBLISH.LOGS_DETAILS.LOCATION),
              message(MSG.PUBLISH.LOGS_DETAILS.ELAPSED),
            ]}
            rows={filtered.map((item, idx) => {
              const key = String(
                item.itemStatusId ?? item.contentid ?? item.fileName ?? idx,
              );
              return {
                key,
                testId: null,
                cells: [
                  <button
                    type="button"
                    style={buttonStyle}
                    onClick={() => setSelected(item)}
                    aria-label={message(MSG.PUBLISH_LOG_ITEM_DETAILS_ARIA, [key])}
                  >
                    {message(MSG.PUBLISH.LOGS_DETAILS.VIEW)}
                  </button>,
                  item.status ?? "—",
                  item.operation ?? "—",
                  <>
                    {item.fileName ?? item.fileLocation ?? "—"}
                    <button
                      type="button"
                      style={{ ...buttonStyle, marginLeft: 8 }}
                      data-testid={`publish-log-copy-location-${idx}`}
                      aria-label={message(MSG.PUBLISH_COPY_LOCATION)}
                      onClick={() => void onCopyLocation(item)}
                    >
                      {message(MSG.PUBLISH_COPY_LOCATION)}
                    </button>
                  </>,
                  item.elapsedTime != null ? String(item.elapsedTime) : "—",
                ],
              };
            })}
          />
          {copyNotice && (
            <div
              role="status"
              data-testid="publish-log-copy-status"
              style={{ marginTop: 8, fontSize: "0.9rem" }}
            >
              <span>{copyNoticeText(copyNotice)}</span>
              <button
                type="button"
                style={{ ...buttonStyle, marginLeft: 8 }}
                data-testid="publish-log-copy-dismiss"
                onClick={() => setCopyNotice(null)}
              >
                {message(MSG.PUBLISH_COPY_DISMISS)}
              </button>
            </div>
          )}
        </>
      )}

      {selected && (
        <div
          data-testid="publish-log-item-detail"
          style={{
            marginTop: 12,
            padding: 12,
            border: "1px solid #ddd",
            borderRadius: 4,
            fontSize: "0.9rem",
          }}
        >
          <p>
            <strong>{message(MSG.PUBLISH.LOGS_DETAILS.CONTENT_ID)}:</strong> {String(selected.contentid ?? "—")}
          </p>
          <p>
            <strong>{message(MSG.PUBLISH.LOGS_DETAILS.REVISION)}:</strong> {String(selected.revisionid ?? "—")}
          </p>
          <p>
            <strong>{message(MSG.PUBLISH.LOGS_DETAILS.TEMPLATE)}:</strong> {String(selected.templateid ?? "—")}
          </p>
          <p>
            <strong>{message(MSG.PUBLISH.LOGS_DETAILS.FILENAME)}:</strong> {String(selected.fileName ?? "—")}
          </p>
          <p>
            <strong>{message(MSG.PUBLISH.LOGS_DETAILS.LOCATION)}:</strong> {String(selected.fileLocation ?? "—")}
          </p>
          <p>
            <strong>{message(MSG.PUBLISH.LOGS_DETAILS.OPERATION)}:</strong> {String(selected.operation ?? "—")}
          </p>
          <p>
            <strong>{message(MSG.PUBLISH.LOGS_DETAILS.STATUS)}:</strong> {String(selected.status ?? "—")}
          </p>
          {openError && (
            <p role="alert" data-testid="publish-log-item-open-error">
              {openError}
            </p>
          )}
          {logItemCanOpen(selected.contentid) && (
            <button
              type="button"
              style={buttonStyle}
              data-testid="publish-log-open-editor"
              disabled={opening}
              onClick={() => {
                const reserved = reserveEditorWindow();
                setOpening(true);
                setOpenError(null);
                void openItem(selected.contentid, reserved)
                  .then((result) => {
                    if (!result.ok) {
                      setOpenError(openFailureMessage(result.reason));
                    }
                  })
                  .catch(() => {
                    setOpenError(message(MSG.PUBLISH_LOG_ITEM_OPEN_FAILED));
                  })
                  .finally(() => setOpening(false));
              }}
            >
              {message(MSG.PUBLISH_LOG_OPEN_EDITOR)}
            </button>
          )}
          <button
            type="button"
            style={buttonStyle}
            onClick={() => {
              setSelected(null);
              setOpenError(null);
            }}
          >
            {message(MSG.PUBLISH_BACK)}
          </button>
        </div>
      )}
    </div>
  );
}
