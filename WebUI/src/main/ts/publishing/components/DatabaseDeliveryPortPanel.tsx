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
  databaseNameOrSid,
  isDatabaseDeliveryDriver,
} from "../deliveryServerDatabaseHost";
import {
  buildDatabasePortBody,
  databasePortHttpFailure,
  validateDatabasePort,
  withUpdatedDatabasePort,
} from "../deliveryServerDatabasePort";
import {
  isDefaultDeliveryServer,
  deliveryServerDisplayName,
} from "../deliveryServerRename";
import {
  serverDriver,
  serverProperty,
  unwrapPublishServer,
} from "../deliveryServerFtpHost";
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
    const kind = databasePortHttpFailure(err.status);
    if (kind === "bad_request") {
      return formatApiError(err, message(MSG.PUBLISH_DELIVERY_DATABASE_PORT_REQUIRED));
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
 * Set the port on a database delivery server. The PUT body is only port.
 * Host, user, database/sid, name, driver, and default flag stay visible and
 * are not sent. Password is never rendered.
 */
export function DatabaseDeliveryPortPanel({
  siteId,
  serverId,
}: {
  siteId: string | number;
  serverId: string;
}): React.ReactElement | null {
  const [loaded, setLoaded] = useState<PublishServer | null>(null);
  const [editing, setEditing] = useState(false);
  const [notDatabase, setNotDatabase] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { setDirty, confirmIfDirty } = useDirtyForm();

  useEffect(() => {
    setLoaded(null);
    setEditing(false);
    setNotDatabase(false);
    setDraft("");
    setError(null);
    setDirty(false);
  }, [siteId, serverId, setDirty]);

  if (!serverId) {
    return null;
  }

  const database =
    loaded != null && isDatabaseDeliveryDriver(serverDriver(loaded));
  const driver = database && loaded ? serverDriver(loaded) : "";
  const host = database && loaded ? serverProperty(loaded, "server") : "";
  const port = database && loaded ? serverProperty(loaded, "port") : "";
  const user = database && loaded ? serverProperty(loaded, "userid") : "";
  const databaseOrSid =
    database && loaded ? databaseNameOrSid(loaded, driver) : "";
  const name = database && loaded ? deliveryServerDisplayName(loaded) : "";
  const defaultFlag =
    database && loaded ? (isDefaultDeliveryServer(loaded) ? "yes" : "no") : "";

  async function open(): Promise<void> {
    if (busy) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotDatabase(false);
    try {
      const raw = await getServer(siteId, serverId);
      const server = unwrapPublishServer(raw);
      if (!isDatabaseDeliveryDriver(serverDriver(server))) {
        setLoaded(null);
        setEditing(false);
        setNotDatabase(true);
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
    if (busy || !database) {
      return;
    }
    const validated = validateDatabasePort(draft);
    if (!validated.ok) {
      setError(validated.error);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await updateServer(siteId, serverId, buildDatabasePortBody(validated.port));
      setDirty(false);
      setEditing(false);
      try {
        const refreshed = unwrapPublishServer(await getServer(siteId, serverId));
        if (isDatabaseDeliveryDriver(serverDriver(refreshed))) {
          setLoaded(refreshed);
          setDraft(serverProperty(refreshed, "port"));
          return;
        }
      } catch {
        // PUT succeeded. Keep the previous host, user, and database/sid and show the new port.
      }
      if (loaded) {
        const next = withUpdatedDatabasePort(loaded, validated.port);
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
    <div data-testid="db-port-panel" style={{ marginBottom: 12 }}>
      <h3 style={{ fontSize: "1rem" }}>{message(MSG.PUBLISH_DELIVERY_TITLE_DB_PORT)}</h3>
      {database && (
        <div data-testid="db-port-summary">
          <p>
            {message(MSG.PUBLISH_DELIVERY_SUMMARY_NAME)}: <span data-testid="db-port-name">{shown(name)}</span>
          </p>
          <p>
            {message(MSG.PUBLISH_DRIVER)}: <span data-testid="db-port-driver">{shown(driver)}</span>
          </p>
          <p>
            {message(MSG.PUBLISH_DELIVERY_SUMMARY_HOST)}: <span data-testid="db-port-host">{shown(host)}</span>
          </p>
          <p>
            {message(MSG.PUBLISH_DELIVERY_SUMMARY_PORT)}: <span data-testid="db-port-current">{shown(port)}</span>
          </p>
          <p>
            {message(MSG.PUBLISH_DELIVERY_SUMMARY_USER_ID)}: <span data-testid="db-port-user">{shown(user)}</span>
          </p>
          <p>
            {message(MSG.PUBLISH_DELIVERY_SUMMARY_DATABASE_SID)}:{" "}
            <span data-testid="db-port-database">{shown(databaseOrSid)}</span>
          </p>
          <p>
            {message(MSG.PUBLISH_DELIVERY_SUMMARY_DEFAULT)}: <span data-testid="db-port-default">{shown(defaultFlag)}</span>
          </p>
        </div>
      )}
      {notDatabase && (
        <p data-testid="db-port-not-database" role="status">
          {message(MSG.PUBLISH_DELIVERY_DATABASE_PORT_DRIVER_ONLY)}
        </p>
      )}
      {editing && (
        <div data-testid="db-port-form">
          <div style={formRowStyle}>
            <label htmlFor="db-port-input">{message(MSG.PUBLISH_DELIVERY_LABEL_PORT)}</label>
            <input
              id="db-port-input"
              data-testid="db-port-input"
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
        <p style={errorStyle} role="alert" data-testid="db-port-error">
          {error}
        </p>
      )}
      <div style={toolbarStyle}>
        {!editing && (
          <button
            type="button"
            style={buttonStyle}
            data-testid="db-port-open"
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
              data-testid="db-port-save"
              disabled={busy}
              onClick={() => void save()}
            >
              {message(MSG.PUBLISH_DELIVERY_ACTION_SAVE_PORT)}
            </button>
            <button
              type="button"
              style={buttonStyle}
              data-testid="db-port-cancel"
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
