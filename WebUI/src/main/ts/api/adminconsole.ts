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

import { isApiError, post } from "./client";
import { PATHS } from "./paths";

export type ServerConsoleResult = {
  command?: string;
  resultCode?: string;
  resultText?: string;
  success?: boolean;
};

/** Jackson / JAXB root for ServerConsoleRequest (UNWRAP_ROOT_VALUE on POST). */
export const SERVER_CONSOLE_REQUEST_ROOT = "ServerConsoleRequest";

/** Jackson / JAXB root for ServerConsoleResult (WRAP_ROOT_VALUE on responses). */
export const SERVER_CONSOLE_RESULT_ROOT = "ServerConsoleResult";

/** Wire envelope required by CXF UNWRAP_ROOT_VALUE — bare `{ command }` is HTTP 400. */
export function wrapServerConsoleCommandForWire(command: string): {
  ServerConsoleRequest: { command: string };
} {
  return { [SERVER_CONSOLE_REQUEST_ROOT]: { command } };
}

/** Thrown when the caller lacks the Admin role (HTTP 403). */
export class ServerConsoleForbiddenError extends Error {
  readonly status = 403;
  constructor(message = "Not allowed to run server console commands") {
    super(message);
    this.name = "ServerConsoleForbiddenError";
  }
}

/** Thrown for blank or unparseable command text (HTTP 400). */
export class ServerConsoleCommandError extends Error {
  readonly status = 400;
  constructor(message = "Enter a server console command.") {
    super(message);
    this.name = "ServerConsoleCommandError";
  }
}

function rethrowMapped(err: unknown): never {
  if (isApiError(err) && err.status === 403) {
    throw new ServerConsoleForbiddenError(
      typeof err.body === "string" && err.body.trim()
        ? err.body.trim()
        : "Not allowed to run server console commands",
    );
  }
  if (isApiError(err) && err.status === 400) {
    throw new ServerConsoleCommandError(
      typeof err.body === "string" && err.body.trim()
        ? err.body.trim()
        : "Enter a valid server console command.",
    );
  }
  throw err;
}

/**
 * Execute one Rhythmyx server console command (Admin only).
 * {@code POST <services>/admin/console/execute} with
 * {@code {"ServerConsoleRequest": {"command": "..."}}} (CXF UNWRAP_ROOT_VALUE —
 * a bare {@code {"command": ...}} body is HTTP 400).
 */
export async function executeServerConsoleCommand(
  command: string,
): Promise<ServerConsoleResult> {
  const trimmed = (command ?? "").trim();
  if (!trimmed) {
    throw new ServerConsoleCommandError();
  }
  try {
    const payload = await post<unknown>(
      PATHS.ADMIN_SERVER_CONSOLE_EXECUTE,
      wrapServerConsoleCommandForWire(trimmed),
    );
    return asServerConsoleResult(payload);
  } catch (err) {
    rethrowMapped(err);
  }
}

/** Coerce the wire payload to a ServerConsoleResult (never a React-child hazard). */
export function asServerConsoleResult(value: unknown): ServerConsoleResult {
  const body = unwrapResultRoot(value);
  if (body == null || typeof body !== "object" || Array.isArray(body)) {
    return {};
  }
  const rec = body as Record<string, unknown>;
  return {
    command: textField(rec.command),
    resultCode: textField(rec.resultCode),
    resultText: textField(rec.resultText),
    success: rec.success === true || String(rec.resultCode ?? "") === "0",
  };
}

/**
 * Unwrap Jackson WRAP_ROOT_VALUE {@code {"ServerConsoleResult":{…}}} so the
 * panel binds the same as a flat result. Bare (unwrapped) payloads pass through.
 */
export function unwrapResultRoot(value: unknown): unknown {
  if (value == null || typeof value !== "object" || Array.isArray(value)) {
    return value;
  }
  const rec = value as Record<string, unknown>;
  const nested = rec[SERVER_CONSOLE_RESULT_ROOT];
  if (nested != null && typeof nested === "object" && !Array.isArray(nested)) {
    return nested;
  }
  return value;
}

function textField(value: unknown): string | undefined {
  if (value == null) {
    return undefined;
  }
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return undefined;
}
