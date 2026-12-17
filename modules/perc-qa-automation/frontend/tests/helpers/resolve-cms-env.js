/**
 * Pure CMS URL / credential resolution for Playwright QA + dev modes.
 *
 * Extracted from auth.js so unit tests can cover precedence without a live CMS
 * or filesystem install. See #2064 / #1928 slice A.
 *
 * Precedence for base URL (highest first):
 *   1. TEST_CMS_URL (QA mode primary; also documented aliases)
 *   2. Constructed from QA_CMS_HOST_PORT / CMS_HOST_PORT (freeport harness)
 *   3. DEV_PERCUSSION_URL (explicit dev override)
 *   4. installUrl option (caller already discovered from DEV_PERCUSSION_INSTALL)
 *   5. Documented fallback (dev default port — not the only freeport pin)
 *
 * Do not hardcode host port 9993 as the sole QA URL: multi-worktree freeport
 * may allocate another port; prefer TEST_CMS_URL from `perc-devctl qa-up`.
 * Freeport contract: #2005 / #2014; docs in workbench-rest-and-qa-modes.md.
 */

"use strict";

/** Env keys checked for an explicit CMS base URL (QA-first). */
const CMS_URL_ENV_KEYS = Object.freeze([
  "TEST_CMS_URL",
  "CMS_BASE_URL",
  "QA_CMS_URL",
]);

/** Host-port env keys used when TEST_CMS_URL is unset (freeport / matrix). */
const CMS_HOST_PORT_ENV_KEYS = Object.freeze([
  "QA_CMS_HOST_PORT",
  "CMS_HOST_PORT",
]);

/** Dev-mode explicit URL. */
const DEV_URL_ENV_KEYS = Object.freeze(["DEV_PERCUSSION_URL"]);

/** Preferred single-worktree baseline when free (not the only option). */
const QA_PREFERRED_FALLBACK_URL = "http://localhost:9993";

/** Legacy fixed QA CMS cell container (no --cell-suffix shard). */
const QA_CMS_DEFAULT_CONTAINER = "perc-matrix-cms-h2";

/** Env key carrying the qa-up --cell-suffix shard (see perc_host_ports.py). */
const QA_CELL_SUFFIX_ENV = "PERC_QA_CELL_SUFFIX";

/** Max docker-name-fragment length for a cell suffix (mirrors python). */
const MAX_CELL_SUFFIX_LEN = 24;

/** Human dev-mode default when nothing else is set. */
const DEV_FALLBACK_URL = "http://localhost:9992";

/**
 * @param {string | undefined | null} value
 * @returns {string | null}
 */
function trimNonEmpty(value) {
  if (value == null) {
    return null;
  }
  const s = String(value).trim();
  return s.length > 0 ? s : null;
}

/**
 * @param {string} url
 * @returns {string}
 */
function stripTrailingSlash(url) {
  return url.replace(/\/+$/, "");
}

/**
 * @param {NodeJS.ProcessEnv | Record<string, string | undefined>} env
 * @param {readonly string[]} keys
 * @returns {string | null}
 */
function firstEnv(env, keys) {
  for (const key of keys) {
    const v = trimNonEmpty(env[key]);
    if (v) {
      return v;
    }
  }
  return null;
}

/**
 * @param {NodeJS.ProcessEnv | Record<string, string | undefined>} env
 * @returns {string | null} host port digits only, or null
 */
function firstHostPort(env) {
  const raw = firstEnv(env, CMS_HOST_PORT_ENV_KEYS);
  if (!raw) {
    return null;
  }
  // Accept plain digits (2–5 chars); reject garbage and ports outside 1–65535.
  if (!/^\d{2,5}$/.test(raw)) {
    return null;
  }
  const port = Number.parseInt(raw, 10);
  if (!Number.isFinite(port) || port < 1 || port > 65535) {
    return null;
  }
  return String(port);
}

/**
 * Resolve the CMS base URL used by Playwright auth helpers and specs.
 *
 * @param {NodeJS.ProcessEnv | Record<string, string | undefined>} [env]
 * @param {{ installUrl?: string | null, fallbackUrl?: string | null }} [options]
 * @returns {{ url: string, source: string }}
 */
function resolveCmsBaseUrl(env = process.env, options = {}) {
  const installUrl = trimNonEmpty(options.installUrl);
  const fallbackUrl = trimNonEmpty(options.fallbackUrl) || DEV_FALLBACK_URL;

  const fromTest = firstEnv(env, CMS_URL_ENV_KEYS);
  if (fromTest) {
    return { url: stripTrailingSlash(fromTest), source: "TEST_CMS_URL" };
  }

  const hostPort = firstHostPort(env);
  if (hostPort) {
    return {
      url: `http://127.0.0.1:${hostPort}`,
      source: "CMS_HOST_PORT",
    };
  }

  const fromDev = firstEnv(env, DEV_URL_ENV_KEYS);
  if (fromDev) {
    return { url: stripTrailingSlash(fromDev), source: "DEV_PERCUSSION_URL" };
  }

  if (installUrl) {
    return { url: stripTrailingSlash(installUrl), source: "install" };
  }

  return { url: stripTrailingSlash(fallbackUrl), source: "fallback" };
}

/**
 * Normalize a QA cell name suffix to a safe docker-name fragment.
 *
 * Mirrors {@code sanitize_cell_suffix} in {@code docker/scripts/perc_host_ports.py}:
 * lowercase, drop anything outside {@code [a-z0-9-]}, strip leading/trailing
 * dashes, truncate to {@link MAX_CELL_SUFFIX_LEN}. Empty / blank input maps
 * to {@code ""} (legacy fixed cell names).
 *
 * @param {string | undefined | null} raw
 * @returns {string}
 */
function sanitizeCellSuffix(raw) {
  if (raw == null) {
    return "";
  }
  let text = String(raw).trim().toLowerCase();
  if (!text) {
    return "";
  }
  text = text.replace(/[^a-z0-9-]+/g, "").replace(/^-+/, "").replace(/-+$/, "");
  // Strip trailing dashes again after truncation: python's
  // suffixed_cell_container_name() re-sanitizes the truncated suffix, so a
  // dash landing on the 24-char boundary must not survive here (#7665).
  return text.slice(0, MAX_CELL_SUFFIX_LEN).replace(/-+$/, "");
}

/**
 * Resolve the QA CMS cell container name for password / fixture reads.
 *
 * Precedence (highest first):
 *   1. Explicit container env: {@code QA_CMS_CONTAINER}, {@code QA_CONTAINER},
 *      {@code PERC_QA_CMS_CONTAINER} (e.g. re-exported from the qa-up banner).
 *   2. Cell suffix env ({@code PERC_QA_CELL_SUFFIX}, set alongside
 *      {@code qa-up --cell-suffix}): {@code perc-matrix-cms-h2-<suffix>}.
 *   3. Legacy fixed default {@code perc-matrix-cms-h2}.
 *
 * @param {NodeJS.ProcessEnv | Record<string, string | undefined>} [env]
 * @returns {{ container: string, source: string }}
 */
function resolveQaCmsContainer(env = process.env) {
  const explicit =
    trimNonEmpty(env.QA_CMS_CONTAINER) ||
    trimNonEmpty(env.QA_CONTAINER) ||
    trimNonEmpty(env.PERC_QA_CMS_CONTAINER);
  if (explicit) {
    return { container: explicit, source: "explicit" };
  }
  const suffix = sanitizeCellSuffix(env[QA_CELL_SUFFIX_ENV]);
  if (suffix) {
    return {
      container: `${QA_CMS_DEFAULT_CONTAINER}-${suffix}`,
      source: QA_CELL_SUFFIX_ENV,
    };
  }
  return { container: QA_CMS_DEFAULT_CONTAINER, source: "default" };
}

/**
 * Whether the QA CMS container name was explicitly requested (container env
 * or cell suffix) rather than the legacy fixed default. Callers use this to
 * fail loudly on a missing container instead of silently falling back to
 * env passwords that may belong to a foreign active cell (#7665).
 *
 * @param {{ container: string, source: string }} resolved
 * @returns {boolean}
 */
function isExplicitQaCmsContainer(resolved) {
  return resolved != null && resolved.source !== "default";
}

/**
 * Parse installer {@code var/config/generated/passwords} text (Java Properties
 * shape: {@code User=value} lines). Does not log values.
 *
 * @param {string | undefined | null} text
 * @returns {Record<string, string>}
 */
function parseGeneratedPasswordsText(text) {
  const map = {};
  if (text == null) {
    return map;
  }
  const lines = String(text).split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith("#")) {
      continue;
    }
    const eq = line.indexOf("=");
    if (eq <= 0) {
      continue;
    }
    const key = line.slice(0, eq).trim();
    const value = line.slice(eq + 1).trim();
    if (key && value) {
      map[key] = value;
    }
  }
  return map;
}

/**
 * Resolve a role password.
 *
 * Precedence:
 *   1. QA H2 cell map (generated passwords) when {@code hasQaModeUrlEnv} —
 *      the in-cell file is authoritative (#6610): banner snapshots and
 *      {@code *_PASSWORD} env values may lag first-boot rotation of the
 *      legacy demo passwords, so a live cell read wins for every role
 *      (extends the #4585 Editor/Contributor rule to Admin). Override a
 *      hand-changed cell password with {@code QA_GENERATED_PASSWORDS_TEXT}.
 *   2. Explicit {@code ROLE_PASSWORD} env.
 *   3. Host-install map.
 *   4. Missing.
 *
 * Never commit secrets. Dev mode may still discover from install passwords file.
 *
 * @param {string} roleUserName e.g. "Admin"
 * @param {NodeJS.ProcessEnv | Record<string, string | undefined>} [env]
 * @param {Record<string, string>} [installPasswords] map of user → password
 * @param {Record<string, string>} [qaCellPasswords] map from generated passwords
 * @returns {{ password: string | null, source: string }}
 */
function resolveRolePassword(
  roleUserName,
  env = process.env,
  installPasswords = {},
  qaCellPasswords = {},
) {
  const role = String(roleUserName);
  const envKey = `${role.toUpperCase()}_PASSWORD`;
  const fromEnv = trimNonEmpty(env[envKey]);
  const fromCell = trimNonEmpty(qaCellPasswords[role]);
  const qaMode = hasQaModeUrlEnv(env);
  const cellQa = qaMode && fromCell;

  if (cellQa) {
    return { password: fromCell, source: "qa-cell" };
  }
  if (fromEnv) {
    return { password: fromEnv, source: envKey };
  }
  if (fromCell) {
    return { password: fromCell, source: "qa-cell" };
  }
  const fromInstall = trimNonEmpty(installPasswords[role]);
  if (fromInstall) {
    return { password: fromInstall, source: "install" };
  }
  return { password: null, source: "missing" };
}

/**
 * Whether QA-oriented env is present so callers can skip host install discovery.
 *
 * @param {NodeJS.ProcessEnv | Record<string, string | undefined>} [env]
 * @returns {boolean}
 */
function hasQaModeUrlEnv(env = process.env) {
  if (firstEnv(env, CMS_URL_ENV_KEYS)) {
    return true;
  }
  return firstHostPort(env) != null;
}

/**
 * Extract the host port from a CMS base URL (default 80/443 when omitted).
 *
 * @param {string | undefined | null} url
 * @returns {string | null}
 */
function portFromCmsUrl(url) {
  const text = trimNonEmpty(url);
  if (!text) {
    return null;
  }
  let parsed;
  try {
    parsed = new URL(text);
  } catch {
    return null;
  }
  if (parsed.port) {
    return parsed.port;
  }
  if (parsed.protocol === "https:") {
    return "443";
  }
  if (parsed.protocol === "http:") {
    return "80";
  }
  return null;
}

/**
 * Resolve the QA CMS cell container that publishes the CMS base URL port from
 * {@code docker ps --format '{{.Names}}\t{{.Ports}}'} output (#8413).
 *
 * A {@code qa-up --cell-suffix <shard>} cell is named
 * {@code perc-matrix-cms-h2-<suffix>} and publishes the host port from the
 * qa-up banner; when a runner exports {@code TEST_CMS_URL} but not
 * {@code PERC_QA_CELL_SUFFIX}/{@code QA_CMS_CONTAINER}, matching the published
 * port lets the auth helper find the right cell instead of probing the
 * unsuffixed default.
 *
 * @param {string | undefined | null} psOutput docker ps rows "name\tports"
 * @param {string | undefined | null} cmsUrl base URL (e.g. TEST_CMS_URL)
 * @returns {string | null} container name or null when not resolvable
 */
function qaCmsContainerForCmsUrl(psOutput, cmsUrl) {
  const port = portFromCmsUrl(cmsUrl);
  if (!port || !psOutput) {
    return null;
  }
  const matches = [];
  for (const rawLine of String(psOutput).split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) {
      continue;
    }
    const tab = line.indexOf("\t");
    const name = (tab >= 0 ? line.slice(0, tab) : line.split(/\s+/)[0]).trim();
    const ports = tab >= 0 ? line.slice(tab + 1) : line;
    if (
      name !== QA_CMS_DEFAULT_CONTAINER &&
      !name.startsWith(`${QA_CMS_DEFAULT_CONTAINER}-`)
    ) {
      continue;
    }
    for (const mapping of ports.split(",")) {
      const m = /:(\d+)->/.exec(mapping);
      if (m && m[1] === port) {
        matches.push(name);
        break;
      }
    }
  }
  if (matches.length === 0) {
    return null;
  }
  if (matches.includes(QA_CMS_DEFAULT_CONTAINER)) {
    return QA_CMS_DEFAULT_CONTAINER;
  }
  return matches[0];
}

module.exports = {
  CMS_URL_ENV_KEYS,
  CMS_HOST_PORT_ENV_KEYS,
  DEV_URL_ENV_KEYS,
  QA_PREFERRED_FALLBACK_URL,
  DEV_FALLBACK_URL,
  QA_CMS_DEFAULT_CONTAINER,
  QA_CELL_SUFFIX_ENV,
  MAX_CELL_SUFFIX_LEN,
  sanitizeCellSuffix,
  resolveQaCmsContainer,
  isExplicitQaCmsContainer,
  portFromCmsUrl,
  qaCmsContainerForCmsUrl,
  resolveCmsBaseUrl,
  resolveRolePassword,
  parseGeneratedPasswordsText,
  hasQaModeUrlEnv,
  stripTrailingSlash,
  firstEnv,
};
