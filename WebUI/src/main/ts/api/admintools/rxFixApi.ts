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
 * Typed client for the Admin RxFix REST API (#8176).
 *
 * <pre>
 *   GET  /services/rxfix/fixes
 *   POST /services/rxfix/preview
 *   POST /services/rxfix/execute
 * </pre>
 *
 * <p>REST {@code JacksonContextResolver} enables {@code UNWRAP_ROOT_VALUE} on
 * requests, so the POST body is wrapped under {@code RxFixRequest}.
 *
 * <p>AuthZ (server): Admin role only. Unauthorized → HTTP 403.
 */

import { get, isApiError, post } from "../client";
import { PATHS } from "../paths";
import { asRxFixReports, asRxFixSummaries } from "./types";
import type { RxFixReport, RxFixSummary } from "./types";

/** Jackson {@code @JsonRootName} for the RxFix POST body. */
export const RXFIX_REQUEST_ROOT = "RxFixRequest";

export class RxFixForbiddenError extends Error {
  readonly status = 403;
  constructor(message = "Admin role is required to run RxFix") {
    super(message);
    this.name = "RxFixForbiddenError";
  }
}

function rethrowIfForbidden(err: unknown): never {
  if (isApiError(err) && err.status === 403) {
    throw new RxFixForbiddenError(
      typeof err.body === "string" && err.body.trim()
        ? err.body.trim()
        : "Admin role is required to run RxFix",
    );
  }
  throw err;
}

/** GET /services/rxfix/fixes */
export async function listFixes(): Promise<RxFixSummary[]> {
  try {
    const payload = await get<unknown>(PATHS.RXFIX_FIXES);
    return asRxFixSummaries(payload);
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

/** POST /services/rxfix/preview (dry run). */
export async function previewFixes(fixes: string[]): Promise<RxFixReport[]> {
  try {
    const payload = await post<unknown>(PATHS.RXFIX_PREVIEW, {
      [RXFIX_REQUEST_ROOT]: { fixes },
    });
    return asRxFixReports(payload);
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

/** POST /services/rxfix/execute. */
export async function executeFixes(fixes: string[]): Promise<RxFixReport[]> {
  try {
    const payload = await post<unknown>(PATHS.RXFIX_EXECUTE, {
      [RXFIX_REQUEST_ROOT]: { fixes },
    });
    return asRxFixReports(payload);
  } catch (err) {
    rethrowIfForbidden(err);
  }
}
