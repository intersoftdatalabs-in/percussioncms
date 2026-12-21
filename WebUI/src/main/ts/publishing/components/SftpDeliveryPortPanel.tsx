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
  buildSftpPortBody,
  sftpPortHttpFailure,
  validateSftpPort,
  withUpdatedSftpPort,
} from "../deliveryServerSftpPort";
import { isSftpDeliveryDriver } from "../deliveryServerSftpPrivateKey";
import {
  serverDriver,
  serverProperty,
  unwrapPublishServer,
} from "../deliveryServerFtpHost";
import { isDefaultDeliveryServer, deliveryServerDisplayName } from "../deliveryServerRename";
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
    const kind = sftpPortHttpFailure(err.status);
    if (kind === "bad_request") {
      return formatApiError(err, message(MSG.PUBLISH_DELIVERY_SFTP_PORT_REQUIRED));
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
 * Set the port on an SFTP delivery server. The PUT body is only port.
 * Host, user id, and folder stay visible and are not sent. The passphrase
 * and private key are never rendered.
 */
export function SftpDeliveryPortPanel({
  siteId,
  serverId,
}: {
  siteId: string | number;
  serverId: string;
}): React.ReactElement | null {
  const [loaded, setLoaded] = useState<PublishServer | null>(null);
  const [editing, setEditing] = useState(false);
  const [notSftp, setNotSftp] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { setDirty, confirmIfDirty } = useDirtyForm();

  useEffect(() => {
    setLoaded(null);
    setEditing(false);
    setNotSftp(false);
    setDraft("");
    setError(null);
    setDirty(false);
  }, [siteId, serverId, setDirty]);

  if (!serverId) {
    return null;
  }

  const sftp = loaded != null && isSftpDeliveryDriver(serverDriver(loaded));
  const host = sftp && loaded ? serverProperty(loaded, "serverip") : "";
  const port = sftp && loaded ? serverProperty(loaded, "port") : "";
  const user = sftp && loaded ? serverProperty(loaded, "userid") : "";
  const folder = sftp && loaded ? serverProperty(loaded, "folder") : "";
  const name = sftp && loaded ? deliveryServerDisplayName(loaded) : "";
  const defaultFlag =
    sftp && loaded ? (isDefaultDeliveryServer(loaded) ? "yes" : "no") : "";

  async function open(): Promise<void> {
    if (busy) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotSftp(false);
    try {
      const raw = await getServer(siteId, serverId);
      const server = unwrapPublishServer(raw);
      if (!isSftpDeliveryDriver(serverDriver(server))) {
        setLoaded(null);
        setEditing(false);
        setNotSftp(true);
        setDirty(false);
        return;
      }
      setLoaded(server);
      setDraft(serverProperty(server, "port"));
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
    setDraft(port);
    setEditing(false);
  }

  async function save(): Promise<void> {
    if (busy || !sftp) {
      return;
    }
    const validated = validateSftpPort(draft);
    if (!validated.ok) {
      setError(validated.error);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await updateServer(siteId, serverId, buildSftpPortBody(validated.port));
      setDirty(false);
      setEditing(false);
      try {
        const refreshed = unwrapPublishServer(await getServer(siteId, serverId));
        if (isSftpDeliveryDriver(serverDriver(refreshed))) {
          setLoaded(refreshed);
          setDraft(serverProperty(refreshed, "port"));
          return;
        }
      } catch {
        // PUT succeeded. Keep the previous host, user, and folder and show the new port.
      }
      if (loaded) {
        const next = withUpdatedSftpPort(loaded, validated.port);
        setLoaded(next);
        setDraft(validated.port);
      }
    } catch (err) {
      setError(saveErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div data-testid="sftp-port-panel" style={{ marginBottom: 12 }}>
      <h3 style={{ fontSize: "1rem" }}>{message(MSG.PUBLISH_DELIVERY_TITLE_SFTP_PORT)}</h3>
      {sftp && (
        <div data-testid="sftp-port-summary">
          <p>
            {message(MSG.PUBLISH_DELIVERY_SUMMARY_NAME)}: <span data-testid="sftp-port-name">{shown(name)}</span>
          </p>
          <p>
            {message(MSG.PUBLISH_DELIVERY_SUMMARY_HOST)}: <span data-testid="sftp-port-host">{shown(host)}</span>
          </p>
          <p>
            {message(MSG.PUBLISH_DELIVERY_SUMMARY_PORT)}: <span data-testid="sftp-port-current">{shown(port)}</span>
          </p>
          <p>
            {message(MSG.PUBLISH_DELIVERY_SUMMARY_USER_ID)}: <span data-testid="sftp-port-user">{shown(user)}</span>
          </p>
          <p>
            {message(MSG.PUBLISH_FOLDER)}: <span data-testid="sftp-port-folder">{shown(folder)}</span>
          </p>
          <p>
            {message(MSG.PUBLISH_DELIVERY_SUMMARY_DEFAULT)}: <span data-testid="sftp-port-default">{shown(defaultFlag)}</span>
          </p>
        </div>
      )}
      {notSftp && (
        <p data-testid="sftp-port-not-sftp" role="status">
          {message(MSG.PUBLISH_DELIVERY_SFTP_PORT_DRIVER_ONLY)}
        </p>
      )}
      {editing && (
        <div data-testid="sftp-port-form">
          <div style={formRowStyle}>
            <label htmlFor="sftp-port-input">{message(MSG.PUBLISH_DELIVERY_LABEL_PORT)}</label>
            <input
              id="sftp-port-input"
              data-testid="sftp-port-input"
              value={draft}
              autoComplete="off"
              inputMode="numeric"
              onChange={(event) => {
                setDraft(event.target.value);
                setDirty(event.target.value.trim() !== port.trim());
              }}
            />
          </div>
        </div>
      )}
      {error && (
        <p style={errorStyle} role="alert" data-testid="sftp-port-error">
          {error}
        </p>
      )}
      <div style={toolbarStyle}>
        {!editing && (
          <button
            type="button"
            style={buttonStyle}
            data-testid="sftp-port-open"
            disabled={busy}
            onClick={() => void open()}
          >
            {message(MSG.PUBLISH_DELIVERY_ACTION_SET_PORT)}
          </button>
        )}
        {editing && (
          <>
            <button
              type="button"
              style={primaryButtonStyle}
              data-testid="sftp-port-save"
              disabled={busy}
              onClick={() => void save()}
            >
              {message(MSG.PUBLISH_DELIVERY_ACTION_SAVE_PORT)}
            </button>
            <button
              type="button"
              style={buttonStyle}
              data-testid="sftp-port-cancel"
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
