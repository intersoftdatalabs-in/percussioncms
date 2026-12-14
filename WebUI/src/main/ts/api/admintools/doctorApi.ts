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
 * Typed client for the unified Admin Doctor REST API (#8197).
 *
 * <pre>
 *   GET  /services/doctor/commands
 *   GET  /services/doctor/fixes
 *   POST /services/doctor/preview
 *   POST /services/doctor/execute
 *   POST /services/doctor/commands/{command}
 * </pre>
 *
 * <p>REST {@code JacksonContextResolver} enables {@code UNWRAP_ROOT_VALUE} on
 * requests, so POST bodies are wrapped under their {@code @JsonRootName}.
 * Supersedes the standalone RxFix client ({@code rxFixApi.ts}, retired).
 *
 * <p>AuthZ (server): Admin role only. Unauthorized → HTTP 403.
 */

import { get, isApiError, post } from "../client";
import { PATHS } from "../paths";
import {
  asDoctorCommandReport,
  asDoctorCommands,
  asDoctorFixReports,
  asDoctorFixSummaries,
} from "./types";
import type {
  DoctorCommandReport,
  DoctorCommandSummary,
  DoctorFixReport,
  DoctorFixSummary,
} from "./types";

/**
 * Jackson {@code @JsonRootName} for the repository-fix POST body. The wire
 * name is unchanged so the unified surface stays compatible with the
 * {@code RxFixRequest} DTO.
 */
export const DOCTOR_FIX_REQUEST_ROOT = "RxFixRequest";

/** Jackson {@code @JsonRootName} for the command-run POST body. */
export const DOCTOR_COMMAND_REQUEST_ROOT = "DoctorCommandRequest";

export class DoctorForbiddenError extends Error {
  readonly status = 403;
  constructor(message = "Admin role is required to run Doctor") {
    super(message);
    this.name = "DoctorForbiddenError";
  }
}

function rethrowIfForbidden(err: unknown): never {
  if (isApiError(err) && err.status === 403) {
    throw new DoctorForbiddenError(
      typeof err.body === "string" && err.body.trim()
        ? err.body.trim()
        : "Admin role is required to run Doctor",
    );
  }
  throw err;
}

/** GET /services/doctor/commands — unified catalog. */
export async function listDoctorCommands(): Promise<DoctorCommandSummary[]> {
  try {
    const payload = await get<unknown>(PATHS.DOCTOR_COMMANDS);
    return asDoctorCommands(payload);
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

/** GET /services/doctor/fixes — repository fix catalog. */
export async function listFixes(): Promise<DoctorFixSummary[]> {
  try {
    const payload = await get<unknown>(PATHS.DOCTOR_FIXES);
    return asDoctorFixSummaries(payload);
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

/** POST /services/doctor/preview (dry run). */
export async function previewFixes(fixes: string[]): Promise<DoctorFixReport[]> {
  try {
    const payload = await post<unknown>(PATHS.DOCTOR_PREVIEW, {
      [DOCTOR_FIX_REQUEST_ROOT]: { fixes },
    });
    return asDoctorFixReports(payload);
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

/** POST /services/doctor/execute. */
export async function executeFixes(fixes: string[]): Promise<DoctorFixReport[]> {
  try {
    const payload = await post<unknown>(PATHS.DOCTOR_EXECUTE, {
      [DOCTOR_FIX_REQUEST_ROOT]: { fixes },
    });
    return asDoctorFixReports(payload);
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

export interface RunDoctorCommandOptions {
  dryRun?: boolean;
  olderThan?: string;
  keepCurrent?: boolean;
}

/** POST /services/doctor/commands/{command}. Returns null when the body is empty. */
export async function runDoctorCommand(
  command: string,
  options: RunDoctorCommandOptions = {},
): Promise<DoctorCommandReport | null> {
  try {
    const payload = await post<unknown>(
      `${PATHS.DOCTOR_COMMANDS}/${encodeURIComponent(command)}`,
      {
        [DOCTOR_COMMAND_REQUEST_ROOT]: {
          dryRun: options.dryRun ?? true,
          ...(options.olderThan !== undefined ? { olderThan: options.olderThan } : {}),
          ...(options.keepCurrent !== undefined
            ? { keepCurrent: options.keepCurrent }
            : {}),
        },
      },
    );
    return asDoctorCommandReport(payload);
  } catch (err) {
    rethrowIfForbidden(err);
  }
}
