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
import { formatApiError, isApiError } from "../../api/client";
import { getServer, updateServer } from "../../api/publishing/serversApi";
import { message, MSG } from "../../i18n/message";
import {
  isFtpDeliveryDriver,
  serverDriver,
  serverProperty,
  unwrapPublishServer,
} from "../deliveryServerFtpHost";
import {
  buildFtpPasswordBody,
  ftpPasswordHttpFailure,
  validateFtpPassword,
} from "../deliveryServerFtpPassword";
import { useDirtyForm } from "../dirtyFormContext";
import type { PublishServer } from "../types";
import {
  buttonStyle,
  errorStyle,
  formRowStyle,
  primaryButtonStyle,
  toolbarStyle,
} from "../publishing.styles";

function saveErrorMessage(err: unknown): string {
  if (isApiError(err)) {
    const kind = ftpPasswordHttpFailure(err.status);
    if (kind === "bad_request") {
      return formatApiError(err, message(MSG.PUBLISH_DELIVERY_FTP_PASSWORD_REQUIRED));
    }
    if (kind === "forbidden") {
      return formatApiError(err, message(MSG.PUBLISH_FORBIDDEN));
    }
    if (kind === "conflict") {
      return formatApiError(err, message(MSG.PUBLISH_SERVER_NAME_CONFLICT));
    }
  }
  return formatApiError(err, message(MSG.PUBLISH_ERROR));
}

function shown(value: string): string {
  const text = value.trim();
  return text ? text : "—";
}

/**
 * Set the password on an FTP delivery server. The PUT body is only the password
 * (base64-encoded). Host, port, user id, and folder stay visible and are not sent.
 * The stored secret is never rendered: the input always opens empty and is cleared
 * after a successful save, even though GET responses carry a masked placeholder.
 */
export function FtpDeliveryPasswordPanel({
  siteId,
  serverId,
}: {
  siteId: string | number;
  serverId: string;
}): React.ReactElement | null {
  const [loaded, setLoaded] = useState<PublishServer | null>(null);
  const [editing, setEditing] = useState(false);
  const [notFtp, setNotFtp] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { setDirty, confirmIfDirty } = useDirtyForm();

  useEffect(() => {
    setLoaded(null);
    setEditing(false);
    setNotFtp(false);
    setDraft("");
    setError(null);
    setDirty(false);
  }, [siteId, serverId, setDirty]);

  if (!serverId) {
    return null;
  }

  const ftp = loaded != null && isFtpDeliveryDriver(serverDriver(loaded));
  const host = ftp && loaded ? serverProperty(loaded, "serverip") : "";
  const port = ftp && loaded ? serverProperty(loaded, "port") : "";
  const user = ftp && loaded ? serverProperty(loaded, "userid") : "";
  const folder = ftp && loaded ? serverProperty(loaded, "folder") : "";

  async function open(): Promise<void> {
    if (busy) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotFtp(false);
    try {
      const raw = await getServer(siteId, serverId);
      const server = unwrapPublishServer(raw);
      if (!isFtpDeliveryDriver(serverDriver(server))) {
        setLoaded(null);
        setEditing(false);
        setNotFtp(true);
        setDirty(false);
        return;
      }
      setLoaded(server);
      setDraft("");
      setEditing(true);
      setDirty(false);
    } catch (err) {
      setError(saveErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function cancel(): Promise<void> {
    if (busy) {
      return;
    }
    if (!(await confirmIfDirty())) {
      return;
    }
    setDirty(false);
    setError(null);
    setDraft("");
    setEditing(false);
  }

  async function save(): Promise<void> {
    if (busy || !ftp) {
      return;
    }
    const validated = validateFtpPassword(draft);
    if (!validated.ok) {
      setError(validated.error);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await updateServer(siteId, serverId, buildFtpPasswordBody(validated.password));
      setDirty(false);
      setEditing(false);
      // Never write the typed secret into loaded state: the summary shows a
      // fixed status and GET responses carry only a masked placeholder.
      setDraft("");
      try {
        const refreshed = unwrapPublishServer(await getServer(siteId, serverId));
        if (isFtpDeliveryDriver(serverDriver(refreshed))) {
          setLoaded(refreshed);
        }
      } catch {
        // PUT succeeded. Host, port, user id, and folder shown stay as they were.
      }
    } catch (err) {
      setError(saveErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div data-testid="ftp-password-panel" style={{ marginBottom: 12 }}>
      <h3 style={{ fontSize: "1rem" }}>{message(MSG.PUBLISH_DELIVERY_TITLE_FTP_PASSWORD)}</h3>
      {ftp && (
        <div data-testid="ftp-password-summary">
          <p>
            {message(MSG.PUBLISH_DELIVERY_SUMMARY_HOST)}: <span data-testid="ftp-password-host">{shown(host)}</span>
          </p>
          <p>
            {message(MSG.PUBLISH_DELIVERY_SUMMARY_PORT)}: <span data-testid="ftp-password-port">{shown(port)}</span>
          </p>
          <p>
            {message(MSG.PUBLISH_DELIVERY_SUMMARY_USER_ID)}: <span data-testid="ftp-password-user">{shown(user)}</span>
          </p>
          <p>
            {message(MSG.PUBLISH_FOLDER)}: <span data-testid="ftp-password-folder">{shown(folder)}</span>
          </p>
          <p data-testid="ftp-password-status" role="status">
            {message(MSG.PUBLISH_DELIVERY_SUMMARY_PASSWORD)}: {message(MSG.PUBLISH_DELIVERY_FTP_PASSWORD_NEVER_SHOWN)}
          </p>
        </div>
      )}
      {notFtp && (
        <p data-testid="ftp-password-not-ftp" role="status">
          {message(MSG.PUBLISH_DELIVERY_FTP_PASSWORD_DRIVER_ONLY)}
        </p>
      )}
      {editing && (
        <div data-testid="ftp-password-form">
          <div style={formRowStyle}>
            <label htmlFor="ftp-password-input">{message(MSG.PUBLISH_DELIVERY_LABEL_NEW_PASSWORD)}</label>
            <input
              id="ftp-password-input"
              data-testid="ftp-password-input"
              type="password"
              autoComplete="new-password"
              value={draft}
              onChange={(event) => {
                setDraft(event.target.value);
                setDirty(event.target.value.length > 0);
              }}
            />
          </div>
        </div>
      )}
      {error && (
        <p style={errorStyle} role="alert" data-testid="ftp-password-error">
          {error}
        </p>
      )}
      <div style={toolbarStyle}>
        {!editing && (
          <button
            type="button"
            style={buttonStyle}
            data-testid="ftp-password-open"
            disabled={busy}
            onClick={() => void open()}
          >
            {message(MSG.PUBLISH_DELIVERY_ACTION_SET_PASSWORD)}
          </button>
        )}
        {editing && (
          <>
            <button
              type="button"
              style={primaryButtonStyle}
              data-testid="ftp-password-save"
              disabled={busy}
              onClick={() => void save()}
            >
              {message(MSG.PUBLISH_DELIVERY_ACTION_SAVE_PASSWORD)}
            </button>
            <button
              type="button"
              style={buttonStyle}
              data-testid="ftp-password-cancel"
              disabled={busy}
              onClick={cancel}
            >
              {message(MSG.PUBLISH_DELIVERY_ACTION_CANCEL)}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
