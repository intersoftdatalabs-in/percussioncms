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
 * Typed client for the Admin Variant Migration (ConvertVariant) REST API (#8176).
 *
 * <pre>
 *   GET  /services/variantmigration/variants
 *   POST /services/variantmigration/convert
 * </pre>
 *
 * <p>REST {@code JacksonContextResolver} enables {@code UNWRAP_ROOT_VALUE} on
 * requests, so the POST body is wrapped under {@code VariantConversionRequest}.
 *
 * <p>AuthZ (server): Admin role only. Unauthorized → HTTP 403.
 */

import { get, isApiError, post } from "../client";
import { PATHS } from "../paths";
import { asVariantSummaries } from "./types";
import type { VariantSelection, VariantSummary } from "./types";

/** Jackson {@code @JsonRootName} for the convert POST body. */
export const VARIANT_CONVERSION_REQUEST_ROOT = "VariantConversionRequest";

export class VariantMigrationForbiddenError extends Error {
  readonly status = 403;
  constructor(message = "Admin role is required to migrate variants") {
    super(message);
    this.name = "VariantMigrationForbiddenError";
  }
}

function rethrowIfForbidden(err: unknown): never {
  if (isApiError(err) && err.status === 403) {
    throw new VariantMigrationForbiddenError(
      typeof err.body === "string" && err.body.trim()
        ? err.body.trim()
        : "Admin role is required to migrate variants",
    );
  }
  throw err;
}

/** GET /services/variantmigration/variants */
export async function listVariants(): Promise<VariantSummary[]> {
  try {
    const payload = await get<unknown>(PATHS.VARIANT_MIGRATION_VARIANTS);
    return asVariantSummaries(payload);
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

/** POST /services/variantmigration/convert */
export async function convertVariants(
  selections: VariantSelection[],
): Promise<VariantSummary[]> {
  try {
    const payload = await post<unknown>(PATHS.VARIANT_MIGRATION_CONVERT, {
      [VARIANT_CONVERSION_REQUEST_ROOT]: { variants: selections },
    });
    return asVariantSummaries(payload);
  } catch (err) {
    rethrowIfForbidden(err);
  }
}
