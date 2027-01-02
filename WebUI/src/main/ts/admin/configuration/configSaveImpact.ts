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

import {
  CONFIG_CATALOG_MASKED_VALUE,
  type ConfigurationCatalogEntry,
} from "../../api/configcatalog";
import { message } from "../../i18n/message";
import { ADMIN_MSG } from "../messages";
import { displayValue, initialEditValue } from "./configurationCatalogShared";

/**
 * Pre-save confirmation with a masked diff for high-impact catalog edits (#9821).
 *
 * <p>Pure helpers shared by the detail panel's Revert-draft control and the section's
 * save-confirmation flow. Only three edit classes gate Save behind the confirmation
 * dialog; every other edit stays a single click so operators never hit confirmation
 * fatigue:</p>
 *
 * <ul>
 *   <li>{@code restart} — the catalog entry is marked {@code restartRequired}: the
 *       change only takes effect after a CMS restart.</li>
 *   <li>{@code secret} — the entry is a write-only secret and the draft carries a new
 *       value (rotate). The masked diff never contains the raw draft.</li>
 *   <li>{@code paired-constraint} — the draft would produce a documented cross-key
 *       validation failure: the CORS {@code allowCredentials=true} + {@code allowedOrigins}
 *       wildcard pair (#9268), or the cache {@code maxMemory}/{@code maxDiskSpace}
 *       both-zero pair (#9175/#9268). The server rejects the pair; the confirmation
 *       warns before a doomed write.</li>
 * </ul>
 */

export type SaveImpactClass = "restart" | "secret" | "paired-constraint";

export interface SaveImpact {
  /** True when the draft is a real change AND at least one high-impact class applies. */
  highImpact: boolean;
  /** High-impact classes that apply to this draft (empty when not high impact). */
  classes: SaveImpactClass[];
  /** Masked value currently saved (secrets render the mask or "Not set"). */
  before: string;
  /** Masked value that would be saved (secret rotations never show the raw draft). */
  after: string;
  /** Localized paired-constraint explanation, or {@code null} when it does not apply. */
  pairedConstraintMessage: string | null;
}

const CORS_ORIGINS_KEY = "allowedorigins";
const CORS_CREDENTIALS_KEY = "allowcredentials";
const CACHE_MAX_MEMORY_KEY = "psxservercachesettings.maxmemory";
const CACHE_MAX_DISK_KEY = "psxservercachesettings.maxdiskspace";

/** Canonical sibling key (server spelling) each paired-constraint key is validated against. */
const PAIRED_SIBLING_KEYS: Record<string, string> = {
  [CORS_ORIGINS_KEY]: "allowCredentials",
  [CORS_CREDENTIALS_KEY]: "allowedOrigins",
  [CACHE_MAX_MEMORY_KEY]: "psxServerCacheSettings.maxDiskSpace",
  [CACHE_MAX_DISK_KEY]: "psxServerCacheSettings.maxMemory",
};

function normalizedKey(entry: ConfigurationCatalogEntry): string {
  return (entry.key ?? "").toLowerCase();
}

/**
 * The sibling key whose effective value decides the paired-constraint classification, or
 * {@code null} when the entry does not participate in a paired constraint. Callers use this
 * to fetch the sibling individually when the active (server-side) browse filter excluded it
 * from the loaded catalog list, so the classification never guesses from an omitted row.
 */
export function pairedConstraintSiblingKey(
  entry: ConfigurationCatalogEntry,
): string | null {
  return PAIRED_SIBLING_KEYS[normalizedKey(entry)] ?? null;
}

function findByKey(
  entries: ConfigurationCatalogEntry[],
  keyLower: string,
): ConfigurationCatalogEntry | undefined {
  return entries.find((candidate) => (candidate.key ?? "").toLowerCase() === keyLower);
}

/** Saved value with the catalog-default fallback the server applies when a key is absent. */
function effectiveValue(entry: ConfigurationCatalogEntry | undefined): string | undefined {
  if (!entry) {
    return undefined;
  }
  return entry.currentValue ?? entry.defaultValue;
}

/**
 * True when the draft would actually change what is stored. Secrets only change when a
 * new (non-blank, non-mask) value is typed — a blank or {@code ********} save keeps the
 * stored secret, so it is not a rotation and never prompts.
 */
export function draftDiffersFromSaved(
  entry: ConfigurationCatalogEntry,
  draft: string,
): boolean {
  if (entry.secret) {
    return isSecretRotationDraft(draft);
  }
  return draft !== initialEditValue(entry);
}

function isSecretRotationDraft(draft: string): boolean {
  const trimmed = draft.trim();
  return trimmed !== "" && trimmed !== CONFIG_CATALOG_MASKED_VALUE;
}

function isWildcardOrigins(raw: string | undefined): boolean {
  if (raw == null) {
    return false;
  }
  return raw.split(",").some((entry) => entry.trim() === "*");
}

function isEnabledBoolean(raw: string | undefined): boolean {
  if (raw == null) {
    return false;
  }
  const trimmed = raw.trim();
  return trimmed.toLowerCase() === "true" || trimmed.toLowerCase() === "yes";
}

function isZeroCacheLimit(raw: string | undefined): boolean {
  if (raw == null) {
    return false;
  }
  return /^[+-]?0+$/.test(raw.trim());
}

type PairedConstraint = "cors" | "cache" | null;

/**
 * Detect the cross-key pair violation the draft would complete. Mirrors the server-side
 * `ConfigurationCatalog.validateCorsCredentialsPair` / `validateCacheStoragePair`
 * fallbacks (absent key → catalog default: `allowedOrigins=*`, `allowCredentials=false`).
 */
function pairedConstraintFor(
  entry: ConfigurationCatalogEntry,
  draft: string,
  entries: ConfigurationCatalogEntry[],
): PairedConstraint {
  const key = normalizedKey(entry);
  if (key === CORS_ORIGINS_KEY || key === CORS_CREDENTIALS_KEY) {
    const origins =
      key === CORS_ORIGINS_KEY
        ? draft
        : (effectiveValue(findByKey(entries, CORS_ORIGINS_KEY)) ?? "*");
    const credentials =
      key === CORS_CREDENTIALS_KEY
        ? draft
        : (effectiveValue(findByKey(entries, CORS_CREDENTIALS_KEY)) ?? "false");
    return isEnabledBoolean(credentials) && isWildcardOrigins(origins) ? "cors" : null;
  }
  if (key === CACHE_MAX_MEMORY_KEY || key === CACHE_MAX_DISK_KEY) {
    if (!isZeroCacheLimit(draft)) {
      return null;
    }
    const otherKey = key === CACHE_MAX_MEMORY_KEY ? CACHE_MAX_DISK_KEY : CACHE_MAX_MEMORY_KEY;
    const other = effectiveValue(findByKey(entries, otherKey));
    return isZeroCacheLimit(other) ? "cache" : null;
  }
  return null;
}

/**
 * Classify a candidate save for the selected entry. `entries` is the loaded catalog list
 * (used to resolve the paired-constraint sibling's effective value).
 */
export function saveImpactFor(
  entry: ConfigurationCatalogEntry,
  draft: string,
  entries: ConfigurationCatalogEntry[],
): SaveImpact {
  const before = displayValue(entry, entry.currentValue);
  const rotationDraft = entry.secret === true && isSecretRotationDraft(draft);
  let after: string;
  if (entry.secret) {
    after = rotationDraft ? message(ADMIN_MSG.CONFIG_SAVE_CONFIRM_SECRET_AFTER) : before;
  } else if (draft.trim() === "" && entry.allowEmpty === true) {
    after = message(ADMIN_MSG.CONFIG_NOT_SET);
  } else {
    after = draft;
  }

  if (!draftDiffersFromSaved(entry, draft)) {
    return {
      highImpact: false,
      classes: [],
      before,
      after: before,
      pairedConstraintMessage: null,
    };
  }

  const classes: SaveImpactClass[] = [];
  if (entry.restartRequired === true) {
    classes.push("restart");
  }
  if (rotationDraft) {
    classes.push("secret");
  }
  const pair = pairedConstraintFor(entry, draft, entries);
  let pairedConstraintMessage: string | null = null;
  if (pair === "cors") {
    classes.push("paired-constraint");
    pairedConstraintMessage = message(ADMIN_MSG.CONFIG_SAVE_CONFIRM_PAIRED_CORS);
  } else if (pair === "cache") {
    classes.push("paired-constraint");
    pairedConstraintMessage = message(ADMIN_MSG.CONFIG_SAVE_CONFIRM_PAIRED_CACHE);
  }

  return {
    highImpact: classes.length > 0,
    classes,
    before,
    after,
    pairedConstraintMessage,
  };
}
