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
 *   POST /services/doctor/commands/{command}
 *   GET  /services/doctor/fixes
 *   POST /services/doctor/fixes/preview
 *   POST /services/doctor/fixes/execute
 * </pre>
 *
 * <p>REST {@code JacksonContextResolver} enables {@code UNWRAP_ROOT_VALUE} on
 * requests, so POST bodies are wrapped under {@code DoctorCommandRequest} /
 * {@code DoctorFixRequest}.
 *
 * <p>AuthZ (server): Admin role only. Unauthorized → HTTP 403.
 */

import { get, isApiError, post } from "../client";
import { PATHS } from "../paths";
import {
  asDoctorCommandReport,
  asDoctorCommands,
  asDoctorFixes,
  asDoctorFixReports,
} from "./types";
import type {
  DoctorCommandReport,
  DoctorCommandSummary,
  DoctorFixReport,
  DoctorFixSummary,
} from "./types";

/** Jackson {@code @JsonRootName} for the doctor POST bodies. */
export const DOCTOR_COMMAND_REQUEST_ROOT = "DoctorCommandRequest";
export const DOCTOR_FIX_REQUEST_ROOT = "DoctorFixRequest";

export class DoctorForbiddenError extends Error {
  readonly status = 403;
  constructor(message = "Admin role is required to use Doctor") {
    super(message);
    this.name = "DoctorForbiddenError";
  }
}

function rethrowIfForbidden(err: unknown): never {
  if (isApiError(err) && err.status === 403) {
    throw new DoctorForbiddenError(
      typeof err.body === "string" && err.body.trim()
        ? err.body.trim()
        : "Admin role is required to use Doctor",
    );
  }
  throw err;
}

export interface DoctorCommandOptions {
  dryRun: boolean;
  olderThan?: string;
  keepCurrent?: boolean;
}

/** GET /services/doctor/commands */
export async function listDoctorCommands(): Promise<DoctorCommandSummary[]> {
  try {
    const payload = await get<unknown>(PATHS.DOCTOR_COMMANDS);
    return asDoctorCommands(payload);
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

/** POST /services/doctor/commands/{command} */
export async function runDoctorCommand(
  command: string,
  options: DoctorCommandOptions,
): Promise<DoctorCommandReport> {
  const body: Record<string, unknown> = { dryRun: options.dryRun };
  if (options.olderThan) {
    body.olderThan = options.olderThan;
  }
  if (options.keepCurrent !== undefined) {
    body.keepCurrent = options.keepCurrent;
  }
  try {
    const payload = await post<unknown>(PATHS.DOCTOR_COMMAND(command), {
      [DOCTOR_COMMAND_REQUEST_ROOT]: body,
    });
    return asDoctorCommandReport(payload);
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

/** GET /services/doctor/fixes */
export async function listDoctorFixes(): Promise<DoctorFixSummary[]> {
  try {
    const payload = await get<unknown>(PATHS.DOCTOR_FIXES);
    return asDoctorFixes(payload);
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

/** POST /services/doctor/fixes/preview (dry run). */
export async function previewDoctorFixes(
  fixes: string[],
): Promise<DoctorFixReport[]> {
  try {
    const payload = await post<unknown>(PATHS.DOCTOR_FIXES_PREVIEW, {
      [DOCTOR_FIX_REQUEST_ROOT]: { fixes },
    });
    return asDoctorFixReports(payload);
  } catch (err) {
    rethrowIfForbidden(err);
  }
}

/** POST /services/doctor/fixes/execute. */
export async function executeDoctorFixes(
  fixes: string[],
): Promise<DoctorFixReport[]> {
  try {
    const payload = await post<unknown>(PATHS.DOCTOR_FIXES_EXECUTE, {
      [DOCTOR_FIX_REQUEST_ROOT]: { fixes },
    });
    return asDoctorFixReports(payload);
  } catch (err) {
    rethrowIfForbidden(err);
  }
}
