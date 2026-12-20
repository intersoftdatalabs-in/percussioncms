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

/**
 * Typed fetch wrapper for Percussion CMS REST APIs.
 *
 * <p>Every request automatically includes the OWASP CSRFGuard token (if
 * available) and sends/receives JSON by default. Endpoints that return
 * {@code text/plain} (e.g. widgetbuilder /active) are parsed as text.</p>
 */

import { redirectToLoginOnUnauthorized } from "../app/auth/sessionHandlers";
import { getCsrfToken } from "./csrf";

export interface ApiError {
  status: number;
  statusText: string;
  body: unknown;
}

/**
 * Thrown after a mid-session 401 has already started navigation to React Login.
 * Callers should not surface this as a normal API failure (toasts / form errors).
 */
export class SessionRedirectError extends Error {
  readonly status = 401;
  constructor(message = "Session expired; redirecting to login") {
    super(message);
    this.name = "SessionRedirectError";
  }
}

/** True when the error is a terminal session redirect (page is navigating away). */
export function isSessionRedirectError(err: unknown): boolean {
  return err instanceof SessionRedirectError;
}

/** True when {@code err} is a thrown {@link ApiError} (plain object, not Error). */
export function isApiError(err: unknown): err is ApiError {
  return (
    !!err &&
    typeof err === "object" &&
    typeof (err as ApiError).status === "number"
  );
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value != null && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function firstNonBlankString(
  o: Record<string, unknown>,
  ...keys: string[]
): string | undefined {
  for (const key of keys) {
    const v = o[key];
    if (typeof v === "string" && v.trim()) {
      return v.trim();
    }
  }
  return undefined;
}

/**
 * Extract a client-visible message from a REST error body.
 *
 * <p>Recognizes the {@code RestError} shape from rest {@code ExceptionMapper}s
 * ({@code message} / {@code detailMessage}), optional Jackson root wrap
 * ({@code Error} / {@code RestError}), sitemanage {@code Errors.globalError}
 * (including {@code PathItem:[{Errors:...}]} #3196), plain string bodies, and
 * a loose {@code detail} alias. Returns {@code undefined} when no usable text
 * is found so callers can fall back to status chrome.</p>
 */
function extractPsErrorsMessage(errors: Record<string, unknown>): string | undefined {
  const global = asRecord(errors.globalError);
  if (!global) {
    return firstNonBlankString(errors, "message", "defaultMessage", "detail");
  }
  const fromGlobal = firstNonBlankString(
    global,
    "defaultMessage",
    "message",
    "detailMessage",
    "detail",
  );
  if (fromGlobal) {
    return fromGlobal;
  }
  const cause = asRecord(global.cause);
  if (cause) {
    const nestedCause = asRecord(cause.errorCause);
    if (nestedCause) {
      const fromNested = firstNonBlankString(
        nestedCause,
        "message",
        "localizedMessage",
      );
      if (fromNested) {
        return fromNested;
      }
    }
    return firstNonBlankString(cause, "message", "localizedMessage");
  }
  return undefined;
}

/** First non-blank `message` / `detailMessage` / `detail` on a record. */
function firstRestErrorMessage(
  record: Record<string, unknown>,
): string | undefined {
  return firstNonBlankString(record, "message", "detailMessage", "detail");
}

/** Jackson / legacy pkgmgt root-wrap keys, in precedence order. */
const REST_ERROR_WRAP_KEYS = [
  "Error",
  "error",
  "RestError",
  "restError",
  "Response",
  "response",
] as const;

function extractFromWrappedRecords(
  root: Record<string, unknown>,
): string | undefined {
  for (const wrapKey of REST_ERROR_WRAP_KEYS) {
    const nested = asRecord(root[wrapKey]);
    if (nested) {
      const nestedMessage = firstRestErrorMessage(nested);
      if (nestedMessage) {
        return nestedMessage;
      }
    }
  }
  return undefined;
}

function extractFromErrorsRecord(
  record: Record<string, unknown>,
): string | undefined {
  const errorsRoot = asRecord(record.Errors) ?? asRecord(record.errors);
  if (!errorsRoot) {
    return undefined;
  }
  return extractPsErrorsMessage(errorsRoot);
}

function extractFromPathItem(
  root: Record<string, unknown>,
): string | undefined {
  const pathItem = root.PathItem;
  if (!Array.isArray(pathItem) || pathItem.length === 0) {
    return undefined;
  }
  const first = asRecord(pathItem[0]);
  if (!first) {
    return undefined;
  }
  return extractFromErrorsRecord(first);
}

export function extractRestErrorMessage(body: unknown): string | undefined {
  if (typeof body === "string" && body.trim()) {
    return body.trim();
  }
  const root = asRecord(body);
  if (!root) {
    return undefined;
  }
  const direct = firstRestErrorMessage(root);
  if (direct) {
    return direct;
  }
  return (
    extractFromWrappedRecords(root) ??
    extractFromErrorsRecord(root) ??
    extractFromPathItem(root)
  );
}

/**
 * Human-readable message for SPA error chrome.
 *
 * <p>{@link handleResponse} throws a plain {@link ApiError} object (not an
 * {@code Error}). {@code String(err)} therefore becomes {@code "[object Object]"}
 * — always use this helper (or equivalent) before displaying API failures.</p>
 *
 * <p>When {@link ApiError.body} is RestError-shaped (REST-ERR-01), surfaces
 * {@code message} / {@code detailMessage} instead of only HTTP status text.</p>
 */
export function formatApiError(err: unknown, fallback = "Request failed"): string {
  if (isSessionRedirectError(err)) {
    return fallback;
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  if (isApiError(err)) {
    const fromBody = extractRestErrorMessage(err.body);
    if (fromBody) {
      return fromBody;
    }
    const st = err.statusText ? ` ${err.statusText}` : "";
    return `${fallback} (HTTP ${err.status}${st})`.trim();
  }
  return fallback;
}

function buildHeaders(extra: HeadersInit = {}, preferJson = true): Headers {
  const headers = new Headers(extra);
  if (!headers.has("Content-Type") && preferJson) {
    headers.set("Content-Type", "application/json");
  }
  // Accept both — some endpoints are TEXT_PLAIN (boolean flags)
  if (!headers.has("Accept")) {
    headers.set("Accept", "application/json, text/plain, */*");
  }

  const csrf = getCsrfToken();
  if (csrf) {
    headers.set(csrf.headerName, csrf.token);
  }
  return headers;
}

async function parseBody(response: Response): Promise<unknown> {
  const contentType = (response.headers.get("Content-Type") || "").toLowerCase();
  const text = await response.text();
  if (text == null || text.length === 0) {
    return undefined;
  }
  if (
    contentType.includes("application/json") ||
    contentType.includes("+json") ||
    text.trimStart().startsWith("{") ||
    text.trimStart().startsWith("[")
  ) {
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  }
  return text;
}

/**
 * Container form-auth answers expired-session API calls with 302 → /login
 * (fetch follows to 200 login HTML), not 401 — see #6085 T057. Detect the
 * followed login redirect so the SPA routes to React Login instead of
 * parsing login HTML as endpoint data.
 */
function isLoginRedirect(response: Response): boolean {
  if (!response.redirected) {
    return false;
  }
  try {
    const path = new URL(response.url, "http://localhost").pathname
      .toLowerCase();
    return /(^|\/)login$/.test(path) || path.endsWith("/rxlogin.jsp");
  } catch {
    return false;
  }
}

/**
 * Mid-session expiry / auth loss → React Login (query return URL).
 * Do not parse the body or throw a normal ApiError — callers would race
 * setState/toasts while the document navigates away (#1526 review).
 */
function throwIfSessionLost(response: Response): void {
  if (response.status === 401 || isLoginRedirect(response)) {
    redirectToLoginOnUnauthorized({
      reason: response.status === 401 ? "api-401" : "api-login-redirect",
    });
    throw new SessionRedirectError();
  }
}

async function handleResponse<T>(response: Response): Promise<T> {
  throwIfSessionLost(response);
  if (!response.ok) {
    let body: unknown;
    try {
      body = await parseBody(response);
    } catch {
      body = undefined;
    }
    const error: ApiError = {
      status: response.status,
      statusText: response.statusText,
      body,
    };
    throw error;
  }

  if (response.status === 204) {
    return undefined as T;
  }
  return (await parseBody(response)) as T;
}

/** Sends a GET request and returns the parsed body (JSON object/array or plain text). */
export async function get<T>(
  url: string,
  headers?: HeadersInit,
): Promise<T> {
  const response = await fetch(url, {
    method: "GET",
    headers: buildHeaders(headers),
    credentials: "same-origin",
  });
  return handleResponse<T>(response);
}

/** Sends a POST request with a JSON body. */
export async function post<T>(
  url: string,
  body?: unknown,
  headers?: HeadersInit,
): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: buildHeaders(headers),
    credentials: "same-origin",
    body: body != null ? JSON.stringify(body) : undefined,
  });
  return handleResponse<T>(response);
}

/** Sends a PUT request with a JSON body. */
export async function put<T>(
  url: string,
  body?: unknown,
  headers?: HeadersInit,
): Promise<T> {
  const response = await fetch(url, {
    method: "PUT",
    headers: buildHeaders(headers),
    credentials: "same-origin",
    body: body != null ? JSON.stringify(body) : undefined,
  });
  return handleResponse<T>(response);
}

/**
 * Sends a PUT request with a raw {@code text/plain} body (not JSON-stringified).
 *
 * <p>Used by endpoints such as {@code PUT /user/user/homepage/{name}} that
 * consume plain product type strings rather than JSON objects.</p>
 */
export async function putPlainText<T>(
  url: string,
  body: string,
  headers?: HeadersInit,
): Promise<T> {
  const response = await fetch(url, {
    method: "PUT",
    // Omit charset — some JAX-RS @Consumes(TEXT_PLAIN) matchers reject
    // text/plain;charset=UTF-8 with 415 on homepage PUT (#3207).
    headers: buildHeaders(
      { "Content-Type": "text/plain", ...headers },
      false,
    ),
    credentials: "same-origin",
    body: body ?? "",
  });
  return handleResponse<T>(response);
}

/**
 * Sends a PUT request with a raw {@code application/octet-stream} byte body
 * (no JSON wrapper). Used by the application-file binary replace endpoint
 * ({@code PUT /services/applicationfiles/{app}/binary?path=}).
 *
 * <p>Unlike {@link putPlainText}, the body is passed through verbatim as typed
 * bytes and {@code Content-Type} defaults to {@code application/octet-stream}.
 */
export async function putBytes<T>(
  url: string,
  body: Uint8Array<ArrayBuffer>,
  headers?: HeadersInit,
): Promise<T> {
  const response = await fetch(url, {
    method: "PUT",
    headers: buildHeaders(
      { "Content-Type": "application/octet-stream", ...headers },
      false,
    ),
    credentials: "same-origin",
    body,
  });
  return handleResponse<T>(response);
}

/**
 * Sends a POST request with a raw byte body (no JSON wrapper). Used by the
 * pipeline bundle import endpoint ({@code POST /services/pipelines/importBundle}).
 *
 * <p>Unlike {@link postText}, the body is passed through verbatim as typed
 * bytes and {@code Content-Type} defaults to {@code application/octet-stream}
 * (callers override with {@code application/zip}).
 */
export async function postBytes<T>(
  url: string,
  body: Uint8Array<ArrayBuffer> | ArrayBuffer,
  headers?: HeadersInit,
): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: buildHeaders(
      { "Content-Type": "application/octet-stream", ...headers },
      false,
    ),
    credentials: "same-origin",
    body,
  });
  return handleResponse<T>(response);
}

/**
 * GET that also returns response headers (e.g. {@code Content-Disposition}
 * on CD-14 content-type export and AS-08 template export).
 */
export async function getWithHeaders<T>(
  url: string,
  headers?: HeadersInit,
): Promise<{ data: T; headers: Headers; status: number }> {
  const response = await fetch(url, {
    method: "GET",
    headers: buildHeaders(headers),
    credentials: "same-origin",
  });
  const data = await handleResponse<T>(response);
  return { data, headers: response.headers, status: response.status };
}

/**
 * POST a raw string body (not JSON-stringified). Used by XML import
 * ({@code POST /contenttypes/import}, {@code POST /templates/import})
 * and similar text payloads.
 */
export async function postText<T>(
  url: string,
  body: string,
  headers?: HeadersInit,
): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: buildHeaders(headers, false),
    credentials: "same-origin",
    body: body ?? "",
  });
  return handleResponse<T>(response);
}

/**
 * POST with {@code application/x-www-form-urlencoded} content type.
 * Used by legacy CXF JAX-RS endpoints such as {@code /services/pkgmgt/*.json}
 * that declare {@code @Consumes("application/x-www-form-urlencoded")}.
 */
export async function postForm<T>(
  url: string,
  body = "",
  headers?: HeadersInit,
): Promise<T> {
  return postText<T>(url, body, {
    "Content-Type": "application/x-www-form-urlencoded",
    ...headers,
  });
}

/**
 * POST a {@link FormData} multipart body. The browser owns the
 * {@code Content-Type} boundary header, so it is never set here; CSRF and
 * Accept headers still flow through {@link buildHeaders}.
 */
export async function postMultipart<T>(
  url: string,
  form: FormData,
  headers?: HeadersInit,
): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: buildHeaders(headers, false),
    credentials: "same-origin",
    body: form,
  });
  return handleResponse<T>(response);
}

async function toBinaryResponse(response: Response): Promise<{
  bytes: Uint8Array<ArrayBuffer>;
  contentType: string;
  contentDisposition: string;
  status: number;
}> {
  throwIfSessionLost(response);
  if (!response.ok) {
    let body: unknown;
    try {
      body = await parseBody(response);
    } catch {
      body = undefined;
    }
    const error: ApiError = {
      status: response.status,
      statusText: response.statusText,
      body,
    };
    throw error;
  }
  const buf = await response.arrayBuffer();
  return {
    bytes: new Uint8Array(buf),
    contentType: response.headers.get("Content-Type") || "application/octet-stream",
    contentDisposition:
      response.headers.get("Content-Disposition") ||
      response.headers.get("content-disposition") ||
      "",
    status: response.status,
  };
}

/**
 * GET raw bytes (pipeline binary retrieve, similar octet-stream downloads).
 * Does not JSON-parse the body. Failures still use {@link ApiError}.
 */
export async function getBinary(
  url: string,
  headers?: HeadersInit,
): Promise<{
  bytes: Uint8Array<ArrayBuffer>;
  contentType: string;
  contentDisposition: string;
  status: number;
}> {
  const response = await fetch(url, {
    method: "GET",
    headers: buildHeaders({ Accept: "*/*", ...headers }, false),
    credentials: "same-origin",
  });
  return toBinaryResponse(response);
}

/**
 * POST a {@code text/plain} JSON payload and return raw response bytes. Used by
 * binary-returning endpoints such as the Package Builder archive download
 * ({@code POST /services/pkgmgt/buildPackage}). Failures use {@link ApiError}.
 */
export async function postTextBinary(
  url: string,
  body: string,
  headers?: HeadersInit,
): Promise<{
  bytes: Uint8Array<ArrayBuffer>;
  contentType: string;
  contentDisposition: string;
  status: number;
}> {
  const response = await fetch(url, {
    method: "POST",
    headers: buildHeaders(
      { "Content-Type": "text/plain", Accept: "*/*", ...headers },
      false,
    ),
    credentials: "same-origin",
    body: body ?? "",
  });
  return toBinaryResponse(response);
}

/** Sends a DELETE request. Optional JSON body for bulk delete endpoints. */
export async function del<T>(
  url: string,
  headers?: HeadersInit,
  body?: unknown,
): Promise<T> {
  const response = await fetch(url, {
    method: "DELETE",
    headers: buildHeaders(headers),
    credentials: "same-origin",
    body: body != null ? JSON.stringify(body) : undefined,
  });
  return handleResponse<T>(response);
}
