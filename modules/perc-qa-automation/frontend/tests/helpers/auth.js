const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const {
  resolveCmsBaseUrl,
  resolveRolePassword,
  resolveQaCmsContainer,
  isExplicitQaCmsContainer,
  parseGeneratedPasswordsText,
  hasQaModeUrlEnv,
  qaCmsContainerForCmsUrl,
  DEV_FALLBACK_URL,
} = require("./resolve-cms-env");
const {
  classifyLoginSurface,
  isOffLoginPath,
  resolveLoginAttempts,
  loginRetryDelayMs,
  summarizeLoginFailure,
} = require("./login-surface");
const { pickSpanishLocaleTag } = require("./pick-locale-tag");

const envPath = path.resolve(__dirname, "../../../.env");
require("dotenv").config({ path: envPath });

const INSTALL_PATH = process.env.DEV_PERCUSSION_INSTALL;
const DTS_INSTALL_PATH = process.env.DEV_PERCUSSION_DTS_INSTALL;
const ADMIN_USERNAME = process.env.ADMIN_USERNAME || "Admin";
const USERNAME_EDITOR = process.env.EDITOR_USERNAME || "Editor";
const USERNAME_CONTRIBUTOR = process.env.CONTRIBUTOR_USERNAME || "Contributor";

const users = ["Admin", "Editor", "Contributor"];

/**
 * Portable join under an install root. Uses path.join so Windows/Unix separators
 * are correct; prop paths under the install use OS-native segments.
 *
 * @param {string} installPath
 * @param {...string} segments
 * @returns {string}
 */
function installFile(installPath, ...segments) {
  return path.join(installPath, ...segments);
}

function getUrlFromInstall(installPath, propsFile, portKey) {
  const filePath = installFile(installPath, ...propsFile.split("/"));

  if (!fs.existsSync(filePath)) {
    throw new Error(`${propsFile} not found at: ${filePath}`);
  }

  const content = fs.readFileSync(filePath, "utf-8");
  const portMatch = content.match(new RegExp(`${portKey}=(\\d+)`));

  if (!portMatch) {
    throw new Error(`${portKey} not found in ${propsFile}`);
  }

  const port = portMatch[1];
  return `http://localhost:${port}`;
}

function getPasswordsFromInstall(installPath) {
  const passwordFile = installFile(
    installPath,
    "var",
    "config",
    "generated",
    "passwords",
  );

  if (!fs.existsSync(passwordFile)) {
    throw new Error(`Password file not found at: ${passwordFile}`);
  }

  const content = fs.readFileSync(passwordFile, "utf-8");
  const passwords = {};

  users.forEach((user) => {
    const match = content.match(new RegExp(`${user}=([^\\n]+)`));
    if (match) {
      passwords[user] = match[1].trim();
    }
  });

  if (Object.keys(passwords).length === 0) {
    throw new Error("No passwords found in passwords file");
  }

  return passwords;
}

function updateEnvFile(key, value) {
  // First-run setup: copy .env.example -> .env so dotenv has a file to
  // load. Subsequent calls update the .env file in place. We do this
  // lazily so a first-time user (who set DEV_PERCUSSION_INSTALL but
  // forgot to copy .env.example) does not crash with ENOENT.
  // QA mode (TEST_CMS_URL only) never requires this file.
  if (!fs.existsSync(envPath)) {
    const examplePath = path.resolve(__dirname, "../../../.env.example");
    if (fs.existsSync(examplePath)) {
      fs.copyFileSync(examplePath, envPath);
      console.log(`Created ${envPath} from .env.example`);
    } else {
      // No template; create an empty .env with the key we're about to
      // write so subsequent reads can find it.
      fs.writeFileSync(envPath, "");
    }
  }

  let envContent = fs.readFileSync(envPath, "utf-8");

  const regex = new RegExp(`^${key}=.*$`, "m");
  if (regex.test(envContent)) {
    // Use a replacer function to avoid `$&`, `$'`, etc. in `value` being
    // interpreted as regex replacement special sequences (which would
    // corrupt the .env file for passwords containing those characters).
    envContent = envContent.replace(regex, () => `${key}=${value}`);
  } else {
    envContent += `\n${key}=${value}`;
  }

  fs.writeFileSync(envPath, envContent);
  console.log(`Updated .env file with ${key}`);
}

function updateEnvFileWithPasswords(passwords) {
  users.forEach((user) => {
    const key = `${user.toUpperCase()}_PASSWORD`;
    if (!process.env[key] && passwords[user]) {
      updateEnvFile(key, passwords[user]);
    }
  });
}

/**
 * Optional install-based URL discovery for human dev mode only.
 * Skipped when QA env already supplies a base URL (TEST_CMS_URL / host port).
 *
 * @returns {string | null}
 */
function discoverInstallUrl() {
  if (!INSTALL_PATH) {
    return null;
  }
  if (hasQaModeUrlEnv(process.env) || process.env.DEV_PERCUSSION_URL) {
    // Explicit URL already wins; avoid rewriting .env during QA runs.
    return null;
  }
  console.log(
    "DEV_PERCUSSION_URL not found in .env, calculating from installation...",
  );
  const discovered = getUrlFromInstall(
    INSTALL_PATH,
    "jetty/base/etc/installation.properties",
    "jetty.http.port",
  );
  // Explicit first-run side effect for human dev mode: persist discovered URL
  // so subsequent requires do not re-read install properties. Opt out with
  // PERC_QA_SKIP_ENV_WRITE=1 (unit/inspection loads). QA mode never reaches
  // here (hasQaModeUrlEnv / DEV_PERCUSSION_URL short-circuit above).
  if (process.env.PERC_QA_SKIP_ENV_WRITE === "1") {
    console.log(
      "Skipping .env write for discovered DEV_PERCUSSION_URL (PERC_QA_SKIP_ENV_WRITE=1)",
    );
  } else {
    console.log(
      `Persisting discovered DEV_PERCUSSION_URL to .env for next run: ${discovered}`,
    );
    updateEnvFile("DEV_PERCUSSION_URL", discovered);
  }
  return discovered;
}

const installUrl = discoverInstallUrl();
const resolved = resolveCmsBaseUrl(process.env, {
  installUrl,
  fallbackUrl: DEV_FALLBACK_URL,
});
const PERCUSSION_URL = resolved.url;

if (resolved.source === "TEST_CMS_URL" || resolved.source === "CMS_HOST_PORT") {
  console.log(`CMS base URL from ${resolved.source}: ${PERCUSSION_URL}`);
} else if (resolved.source === "DEV_PERCUSSION_URL") {
  console.log(`CMS base URL from DEV_PERCUSSION_URL: ${PERCUSSION_URL}`);
} else if (resolved.source === "install") {
  console.log(
    `CMS base URL from install discovery (DEV_PERCUSSION_INSTALL): ${PERCUSSION_URL}`,
  );
} else if (resolved.source === "fallback") {
  console.log(
    `CMS base URL fallback (set TEST_CMS_URL for QA mode or DEV_PERCUSSION_URL / DEV_PERCUSSION_INSTALL for dev): ${PERCUSSION_URL}`,
  );
}

let DTS_URL = process.env.DEV_PERCUSSION_DTS_URL;

if (!DTS_URL && DTS_INSTALL_PATH) {
  console.log(
    "DEV_PERCUSSION_DTS_URL not found in .env, calculating from DTS installation...",
  );
  try {
    DTS_URL = getUrlFromInstall(
      DTS_INSTALL_PATH,
      "Deployment/Server/conf/perc/perc-catalina.properties",
      "http.port",
    );
    updateEnvFile("DEV_PERCUSSION_DTS_URL", DTS_URL);
  } catch (e) {
    console.log("DTS not configured, skipping...");
    DTS_URL = null;
  }
}

let passwords = {};
let qaCellPasswords = {};

/**
 * Load H2 QA cell {@code var/config/generated/passwords} (Editor/Contributor
 * are distinct from Admin). Prefers {@code QA_GENERATED_PASSWORDS_TEXT} (tests)
 * then {@code docker exec} into the resolved QA CMS cell container.
 *
 * The container honors an explicit {@code QA_CMS_CONTAINER} /
 * {@code QA_CONTAINER} / {@code PERC_QA_CMS_CONTAINER} first, then the
 * {@code qa-up --cell-suffix} shard via {@code PERC_QA_CELL_SUFFIX}
 * ({@code perc-matrix-cms-h2-<suffix>}), else the legacy fixed default
 * {@code perc-matrix-cms-h2} (#7665). Never logs secret values.
 *
 * When the container was explicitly requested (container env or cell suffix)
 * but does not exist, this throws instead of silently falling back to env
 * passwords that may belong to a foreign active cell. The legacy default
 * keeps the old soft fallback (log + {}) so non-docker QA flows keep working.
 *
 * @returns {Record<string, string>}
 */
function loadQaCellPasswords() {
  const fromEnv = parseGeneratedPasswordsText(
    process.env.QA_GENERATED_PASSWORDS_TEXT,
  );
  if (Object.keys(fromEnv).length > 0) {
    return fromEnv;
  }
  const resolved = resolveQaCmsContainer(process.env);
  const explicit = isExplicitQaCmsContainer(resolved);
  // A qa-up --cell-suffix shard publishes its own host port. When no
  // container/suffix env was exported, match the TEST_CMS_URL port against
  // running cells instead of probing the unsuffixed default (#8413).
  let container = resolved.container;
  if (!explicit) {
    const detected = detectQaCmsCellForCurrentUrl();
    if (detected) {
      container = detected;
    }
  }
  const pwdPath =
    process.env.QA_GENERATED_PASSWORDS_PATH ||
    "/opt/Percussion/var/config/generated/passwords";
  const readCellPasswords = (cell) =>
    execFileSync("docker", ["exec", cell, "cat", pwdPath], {
      encoding: "utf8",
      timeout: 15_000,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
  try {
    return parseGeneratedPasswordsText(readCellPasswords(container));
  } catch (e) {
    if (explicit && isQaCellContainerMissing(container)) {
      throw new Error(
        `QA CMS cell container "${container}" (from ${resolved.source}) does not exist. ` +
          `Refusing to fall back to env passwords that may belong to a foreign active cell (#7665). ` +
          `Start the shard (python docker/scripts/perc-devctl.py qa-up --cell-suffix <shard>) and ` +
          `export QA_CMS_CONTAINER="${container}" (or PERC_QA_CELL_SUFFIX=<shard>), ` +
          `or unset the shard env to use the legacy default cell.`,
      );
    }
    console.log(
      `QA cell generated passwords not loaded (${e.message || e}); set EDITOR_PASSWORD / CONTRIBUTOR_PASSWORD or QA_GENERATED_PASSWORDS_TEXT.`,
    );
    return {};
  }
}

/**
 * Find the running QA CMS cell that publishes the current CMS base URL port.
 * Returns null when docker is unavailable or no cell matches.
 *
 * @returns {string | null}
 */
function detectQaCmsCellForCurrentUrl() {
  try {
    const ps = execFileSync(
      "docker",
      ["ps", "--format", "{{.Names}}\t{{.Ports}}"],
      {
        encoding: "utf8",
        timeout: 15_000,
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    return qaCmsContainerForCmsUrl(ps, PERCUSSION_URL);
  } catch {
    return null;
  }
}

/**
 * True when {@code docker inspect} proves the QA cell container is absent
 * ("No such object / container"). Any other docker failure (CLI missing,
 * daemon down, container stopped) returns false so the caller keeps the
 * soft env-password fallback — absence unproven is not absence.
 *
 * Never logs secret values; the container name itself is not a secret.
 *
 * @param {string} container
 * @returns {boolean}
 */
function isQaCellContainerMissing(container) {
  try {
    execFileSync("docker", ["inspect", container], {
      encoding: "utf8",
      timeout: 15_000,
      windowsHide: true,
      stdio: ["ignore", "ignore", "pipe"],
    });
    return false;
  } catch (e) {
    const detail = String(
      (e && e.stderr) || (e && e.message) || e || "",
    );
    return /no such (object|container)/i.test(detail);
  }
}

if (hasQaModeUrlEnv(process.env)) {
  qaCellPasswords = loadQaCellPasswords();
}

// Host-install password discovery is opt-in for human dev mode only.
// QA mode supplies ADMIN_PASSWORD via env from qa-up; Editor/Contributor
// come from the cell generated-passwords file when docker is available (#4585).
if (INSTALL_PATH) {
  const missingPasswords = users.some(
    (user) => !process.env[`${user.toUpperCase()}_PASSWORD`],
  );
  if (missingPasswords) {
    try {
      console.log("Some passwords missing, reading from installation...");
      passwords = getPasswordsFromInstall(INSTALL_PATH);
      updateEnvFileWithPasswords(passwords);
      // Refresh process.env so resolveRolePassword sees newly written keys
      // when dotenv already ran; updateEnvFile writes disk only.
      users.forEach((user) => {
        const key = `${user.toUpperCase()}_PASSWORD`;
        if (!process.env[key] && passwords[user]) {
          process.env[key] = passwords[user];
        }
      });
    } catch (e) {
      // QA mode may point INSTALL_PATH at a non-local path by accident; do not
      // hard-fail if passwords are already in env for some roles.
      console.log(`Install password discovery skipped: ${e.message || e}`);
    }
  }
}

const adminResolved = resolveRolePassword(
  "Admin",
  process.env,
  passwords,
  qaCellPasswords,
);
const editorResolved = resolveRolePassword(
  "Editor",
  process.env,
  passwords,
  qaCellPasswords,
);
const contributorResolved = resolveRolePassword(
  "Contributor",
  process.env,
  passwords,
  qaCellPasswords,
);

const ADMIN_PASSWORD = adminResolved.password;
const EDITOR_PASSWORD = editorResolved.password;
const CONTRIBUTOR_PASSWORD = contributorResolved.password;

function missingPasswordMessage(username) {
  return (
    `Password for ${username} not set. For QA mode set ${username.toUpperCase()}_PASSWORD ` +
    `(Admin default username ADMIN_USERNAME=Admin; password from perc-devctl qa-up output, ` +
    `env, or docker exec — never commit secrets). For dev mode set DEV_PERCUSSION_INSTALL ` +
    `so passwords can be read from var/config/generated/passwords, or set the env key directly.`
  );
}

/**
 * Options for login form fill / login helpers.
 * @typedef {object} LoginOptions
 * @property {string} [locale] login j_locale tag (e.g. {@code de-de}, {@code hi-in}).
 *   When omitted, existing tests keep English ({@code en-us}).
 */

/**
 * Select a locale on the modern LocaleSelect combobox (hidden j_locale).
 *
 * @param {import("@playwright/test").Page} page
 * @param {string} locale
 */
async function selectModernLoginLocale(page, locale) {
  const target = String(locale || "").trim();
  if (!target) {
    return;
  }
  const hiddenLocale = page.locator(
    'input[type="hidden"][name="j_locale"], input[name="j_locale"]',
  );
  // Avoid Playwright auto-wait on empty locator (would burn the default timeout).
  if ((await hiddenLocale.count()) > 0) {
    const current = await hiddenLocale.first().inputValue().catch(() => "");
    if (current === target) {
      return;
    }
  }

  await page.locator('[data-testid="perc-login-locale"]').click();
  const byTestId = page.locator(
    `[data-testid="perc-login-locale-option-${target}"]`,
  );
  if ((await byTestId.count()) > 0) {
    await byTestId.first().click();
  } else {
    // Fallback: option label often looks like "de-de - Deutsch"
    const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    await page
      .locator('[role="option"]')
      .filter({ hasText: new RegExp(escaped, "i") })
      .first()
      .click();
  }

  if ((await hiddenLocale.count()) > 0) {
    await page
      .waitForFunction(
        (loc) => {
          const el = document.querySelector(
            'input[name="j_locale"], input[type="hidden"][name="j_locale"]',
          );
          return el && el.value === loc;
        },
        target,
        { timeout: 10_000 },
      )
      .catch(() => {
        /* best-effort; form still POSTs whatever is in the hidden field */
      });
  }
}

/**
 * Read available modern LocaleSelect option tags (opens the listbox briefly).
 *
 * @param {import("@playwright/test").Page} page
 * @returns {Promise<string[]>}
 */
async function listModernLoginLocales(page) {
  const trigger = page.locator('[data-testid="perc-login-locale"]');
  if ((await trigger.count()) === 0) {
    return [];
  }
  await trigger.click();
  const tags = await page
    .locator('[data-testid^="perc-login-locale-option-"]')
    .evaluateAll((els) =>
      els
        .map((el) => {
          const id = el.getAttribute("data-testid") || "";
          return id.replace(/^perc-login-locale-option-/, "");
        })
        .filter(Boolean),
    );
  // Close listbox (Escape or re-click) so it does not obscure submit.
  // Best-effort only: the listbox may already be closed (option click
  // dismisses it), so a rejected Escape press is expected, not an error.
  // mkd-code-review[patterns.hard_gate]: adjudicated intentional tests.empty-catch (issue #5946) — best-effort listbox dismiss; rejection means already closed.
  await page.keyboard.press("Escape").catch(() => {});
  return tags;
}

/**
 * Open the login page and pick a Spanish login locale tag.
 *
 * <p>Mirrors the resolve-then-login pattern of the locale specs
 * (bug-1876 / profile-shell): navigate to {@code /Rhythmyx/login}, wait for
 * a real login form, enumerate the modern LocaleSelect options (legacy
 * native {@code select[name="j_locale"]} fallback), and pick Spanish by
 * {@link pickSpanishLocaleTag} preference (es-es / es / es-mx, then any
 * {@code es*} tag). The caller passes the returned tag to
 * {@code loginAsAdmin(page, { locale })}; this helper only resolves the
 * tag, it does not submit the form (#8428 — bug-2094 spec expects this
 * export).</p>
 *
 * @param {import("@playwright/test").Page} page
 * @returns {Promise<string|null>} Spanish j_locale tag, or null when the
 *   install exposes no Spanish login locale
 */
async function pickSpanishLoginLocale(page) {
  await page.goto(`${PERCUSSION_URL}/Rhythmyx/login`);
  await page.waitForLoadState("domcontentloaded");
  await waitForLoginSurface(page);

  let available = await listModernLoginLocales(page);
  if (!available || available.length === 0) {
    // Legacy select fallback (native j_locale <select> on the JSP form).
    const native = page.locator('select[name="j_locale"]');
    if ((await native.count()) > 0) {
      available = await page
        .locator('select[name="j_locale"] option')
        .evaluateAll((opts) => opts.map((o) => o.value).filter(Boolean));
    }
  }
  return pickSpanishLocaleTag(available);
}

/**
 * Snapshot visible login / authenticated chrome. Hidden perc-login-root is
 * recorded but is never treated as the login UI (#3492).
 *
 * @param {import("@playwright/test").Page} page
 * @returns {Promise<import("./login-surface").LoginSurfaceSnapshot>}
 */
async function snapshotLoginSurface(page) {
  const modernForm = page.locator('[data-testid="perc-login-form"]');
  const legacyUser = page.locator('input[name="j_username"]');
  const spaApp = page.locator('[data-testid="perc-spa-app"]');
  const assemblyHost = page.locator('[data-testid="assembly-host"]');
  const modernRoot = page.locator('[data-testid="perc-login-root"]');
  let pathname = "";
  try {
    pathname = new URL(page.url()).pathname;
  } catch {
    pathname = page.url();
  }
  return {
    url: page.url(),
    pathname,
    formVisible: await modernForm.isVisible().catch(() => false),
    legacyVisible: await legacyUser.isVisible().catch(() => false),
    spaVisible: await spaApp.isVisible().catch(() => false),
    assemblyVisible: await assemblyHost.isVisible().catch(() => false),
    rootPresent: (await modernRoot.count().catch(() => 0)) > 0,
    rootVisible: await modernRoot.isVisible().catch(() => false),
  };
}

/**
 * Wait for a real login form or authenticated chrome. Never waits on a
 * hidden perc-login-root (that 0×0 mount used to burn the 30s timeout).
 *
 * @param {import("@playwright/test").Page} page
 * @param {number} [timeout]
 * @returns {Promise<import("./login-surface").LoginSurfaceDecision>}
 */
async function waitForLoginSurface(page, timeout = 30_000) {
  let decision = classifyLoginSurface(await snapshotLoginSurface(page));
  if (decision.kind !== "pending") {
    return decision;
  }

  const modernForm = page.locator('[data-testid="perc-login-form"]');
  const legacyUser = page.locator('input[name="j_username"]');
  const spaApp = page.locator('[data-testid="perc-spa-app"]');
  const assemblyHost = page.locator('[data-testid="assembly-host"]');
  try {
    await modernForm
      .or(legacyUser)
      .or(spaApp)
      .or(assemblyHost)
      .first()
      .waitFor({ state: "visible", timeout });
  } catch {
    decision = classifyLoginSurface(await snapshotLoginSurface(page));
    if (decision.kind !== "pending") {
      return decision;
    }
    if (isOffLoginPath(page.url())) {
      return { kind: "already_authenticated", reason: "left-login-path" };
    }
    throw new Error(
      `Login UI did not become visible within ${timeout}ms ` +
        `(hidden perc-login-root is not the login form). url=${page.url()}`,
    );
  }
  return classifyLoginSurface(await snapshotLoginSurface(page));
}

/**
 * Wait out a {@code pending} surface until a real login form (or
 * authenticated chrome) appears. Never waits on a hidden perc-login-root
 * (that 0×0 mount used to burn the 30s timeout, #3492).
 *
 * Extracted from {@link fillLoginForm} (#5946) so the fill router stays
 * small; behavior is unchanged.
 *
 * @param {import("@playwright/test").Page} page
 * @param {import("@playwright/test").Locator} modernForm
 * @param {import("@playwright/test").Locator} legacyUser
 * @returns {Promise<import("./login-surface").LoginSurfaceDecision>}
 */
async function ensureLoginFormReady(page, modernForm, legacyUser) {
  const first = classifyLoginSurface(await snapshotLoginSurface(page));
  if (first.kind !== "pending") {
    return first;
  }
  // Wait for the form (or legacy username) only — never perc-login-root.
  try {
    await modernForm
      .or(legacyUser)
      .first()
      .waitFor({ state: "visible", timeout: 30_000 });
  } catch {
    const retry = classifyLoginSurface(await snapshotLoginSurface(page));
    if (retry.kind === "already_authenticated") {
      return retry;
    }
    throw new Error(
      `Login form did not become visible within 30000ms ` +
        `(hidden perc-login-root is not the login form). url=${page.url()}`,
    );
  }
  return classifyLoginSurface(await snapshotLoginSurface(page));
}

/**
 * Fill Admin/role credentials on the modern React login (data-testid).
 * Locale defaults to en-us when the modern LocaleSelect already posts a
 * hidden j_locale (#5946: extracted from {@link fillLoginForm}).
 *
 * @param {import("@playwright/test").Page} page
 * @param {string} username
 * @param {string} password
 * @param {string} desiredLocale login j_locale tag (may be "")
 * @returns {Promise<{ submit: import("@playwright/test").Locator, alreadyAuthenticated: boolean }>}
 */
async function fillModernLoginForm(page, username, password, desiredLocale) {
  await page.locator('[data-testid="perc-login-username"]').fill(username);
  await page.locator('[data-testid="perc-login-password"]').fill(password); // mkd-code-review[secrets.heuristic]: adjudicated false positive (issue #5946) — runtime credential parameter from env, never a literal secret.
  // LocaleSelect posts hidden input[name=j_locale]; default bootstrap is en-us.
  if (desiredLocale) {
    await selectModernLoginLocale(page, desiredLocale);
  } else {
    // Only open the combobox when we must force English for existing specs.
    const hiddenLocale = page.locator(
      'input[type="hidden"][name="j_locale"], input[name="j_locale"]',
    );
    if ((await hiddenLocale.count()) > 0) {
      const current = await hiddenLocale.first().inputValue().catch(() => "");
      if (current && current !== "en-us") {
        await selectModernLoginLocale(page, "en-us");
      }
    }
  }
  return {
    submit: page.locator('[data-testid="perc-login-submit"]'),
    alreadyAuthenticated: false,
  };
}

/**
 * Fill Admin/role credentials on the legacy JSP form (name= attributes,
 * native select[name=j_locale]).
 * (#5946: extracted from {@link fillLoginForm}.)
 *
 * @param {import("@playwright/test").Page} page
 * @param {string} username
 * @param {string} password
 * @param {string} desiredLocale login j_locale tag (may be "")
 * @returns {Promise<{ submit: import("@playwright/test").Locator, alreadyAuthenticated: boolean }>}
 */
async function fillLegacyLoginForm(page, username, password, desiredLocale) {
  const legacyUser = page.locator('input[name="j_username"]');
  await legacyUser.waitFor({ state: "visible", timeout: 30_000 });
  await page.fill('input[name="j_username"]', username);
  await page.fill('input[name="j_password"]', password); // mkd-code-review[secrets.heuristic]: adjudicated false positive (issue #5946) — runtime credential parameter from env, never a literal secret.
  const nativeLocale = page.locator('select[name="j_locale"]');
  if ((await nativeLocale.count()) > 0) {
    await nativeLocale.selectOption(desiredLocale || "en-us");
  }
  return {
    submit: page.locator('button[type="submit"]'),
    alreadyAuthenticated: false,
  };
}

/**
 * Fill Admin/role credentials on either the modern React login (data-testid)
 * or the legacy JSP form (name= attributes). Locale defaults to en-us when
 * the modern LocaleSelect already posts a hidden j_locale.
 *
 * Hidden perc-login-root is not the login UI. If goto /login already left
 * the login path or perc-spa-app / assembly-host is visible, skip fill.
 *
 * @param {import("@playwright/test").Page} page
 * @param {string} username
 * @param {string} password
 * @param {LoginOptions} [options]
 * @returns {Promise<{ submit: import("@playwright/test").Locator | null, alreadyAuthenticated: boolean }>}
 */
async function fillLoginForm(page, username, password, options = {}) {
  const desiredLocale =
    options && options.locale ? String(options.locale).trim() : "";
  const modernForm = page.locator('[data-testid="perc-login-form"]');
  const legacyUser = page.locator('input[name="j_username"]');

  const decision = await ensureLoginFormReady(page, modernForm, legacyUser);
  if (decision.kind === "already_authenticated") {
    return { submit: null, alreadyAuthenticated: true };
  }

  if (decision.kind === "modern_form") {
    return fillModernLoginForm(page, username, password, desiredLocale);
  }

  // Legacy native form (select[name=j_locale]).
  return fillLegacyLoginForm(page, username, password, desiredLocale);
}

/**
 * True while the browser is still on the CMS login page (native POST
 * answered 200 and re-rendered login instead of 302 away from it).
 *
 * @param {string} url
 * @returns {boolean}
 */
function isStillOnLoginPage(url) {
  return url.includes("/Rhythmyx/login") || /\/login(\?|$)/.test(url);
}

/**
 * Best-effort predicate for the native login document POST (form action
 * is server-owned: {@code /login} or {@code /Rhythmyx/login}).
 *
 * @param {import("@playwright/test").Response} resp
 * @returns {boolean}
 */
function isLoginPostResponse(resp) {
  try {
    if (resp.request().method() !== "POST") {
      return false;
    }
    const pathname = new URL(resp.url()).pathname;
    return /\/login\/?(\?|#|$)/.test(pathname);
  } catch {
    return false;
  }
}

/**
 * One login attempt: fresh login page (fresh OWASP-CSRFTOKEN bootstrap +
 * session binding), fill, native submit, then settle.
 *
 * @param {import("@playwright/test").Page} page
 * @param {string} username
 * @param {string} password
 * @param {LoginOptions} [options]
 * @returns {Promise<{done: boolean, lastPostStatus: number|null,
 *   errorBanner: string}>} {@code done} when authenticated (or the page
 *   was already authenticated); otherwise the rejection diagnostics for
 *   the caller to summarize after the retry loop.
 */
async function attemptLoginOnce(page, username, password, options = {}) {
  await page.goto(`${PERCUSSION_URL}/Rhythmyx/login`);
  // Wait for SPA mount or legacy form before filling.
  await page.waitForLoadState("domcontentloaded");
  const surface = await waitForLoginSurface(page);
  if (surface.kind === "already_authenticated") {
    return { done: true, lastPostStatus: null, errorBanner: "" };
  }
  const { submit, alreadyAuthenticated } = await fillLoginForm(
    page,
    username,
    password,
    options,
  );
  if (alreadyAuthenticated || !submit) {
    return { done: true, lastPostStatus: null, errorBanner: "" };
  }

  // The CMS uses a multipart/form-data POST with OWASP-CSRFTOKEN. Modern
  // login may land at /cm/app/spa.jsp?entry=home; legacy lands at index.jsp.
  // Capture the POST document response for diagnostics: 302 means the
  // server accepted the login (navigation follows); 200 means it
  // re-rendered the login page (server-side rejection — no navigation
  // will ever come, so skip the navigation wait).
  const postProbe = page
    .waitForResponse(isLoginPostResponse, { timeout: 30_000 })
    .catch(() => null);
  await submit.click();
  const probe = await postProbe;
  let lastPostStatus = null;
  if (probe) {
    try {
      lastPostStatus = probe.status();
    } catch {
      lastPostStatus = null;
    }
  }
  if (!(lastPostStatus === 200 && isStillOnLoginPage(page.url()))) {
    // Poll until we leave the login path, with a hard timeout.
    await page
      .waitForFunction(
        () => {
          const p = window.location.pathname;
          return !p.endsWith("/Rhythmyx/login") && !p.endsWith("/login");
        },
        null,
        { timeout: 30_000 },
      )
      .catch(async () => {
        // networkidle sometimes fires before the JS function evaluates;
        // fall back to a short poll.
        await page.waitForTimeout(1500);
      });
  }

  if (!isStillOnLoginPage(page.url())) {
    return { done: true, lastPostStatus, errorBanner: "" };
  }
  // Best-effort server banner read: never auto-wait the full action
  // timeout when the banner is absent (that burn per attempt is what
  // used to blow the spec's test budget before the retry could help).
  const banner = page.locator('[data-testid="perc-login-error"]').first();
  const errorBanner = await banner
    .waitFor({ state: "visible", timeout: 3_000 })
    .then(() => banner.innerText())
    .catch(() => "");
  return { done: false, lastPostStatus, errorBanner };
}

/**
 * @param {import("@playwright/test").Page} page
 * @param {string} username
 * @param {string} password
 * @param {LoginOptions} [options]
 */
async function login(page, username, password, options = {}) {
  if (!password) {
    throw new Error(missingPasswordMessage(username));
  }

  // Retry loop (#5937): the QA-cell login servlet intermittently answers
  // a correct native POST with HTTP 200 + server-side auth failure
  // instead of the 302 away from /login. Each attempt re-renders the
  // login page and staggers with backoff so repeated runner logins do not
  // hammer the cell auth path in lockstep. The green path is unchanged
  // (no added delay when the first attempt navigates away).
  const attempts = resolveLoginAttempts(process.env);
  let lastPostStatus = null;
  let lastErrorBanner = "";
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const result = await attemptLoginOnce(page, username, password, options);
    if (result.done) {
      return;
    }
    lastPostStatus = result.lastPostStatus;
    lastErrorBanner = result.errorBanner;
    if (attempt < attempts) {
      await page.waitForTimeout(loginRetryDelayMs(attempt - 1));
    }
  }

  throw new Error(
    summarizeLoginFailure({
      attempts,
      url: page.url(),
      errorBanner: lastErrorBanner,
      lastPostStatus,
    }),
  );
}

/**
 * @param {import("@playwright/test").Page} page
 * @param {LoginOptions} [options]
 */
async function loginAsAdmin(page, options = {}) {
  await login(page, ADMIN_USERNAME, ADMIN_PASSWORD, options);
}

/**
 * @param {import("@playwright/test").Page} page
 * @param {LoginOptions} [options]
 */
async function loginAsEditor(page, options = {}) {
  await login(page, USERNAME_EDITOR, EDITOR_PASSWORD, options);
}

/**
 * @param {import("@playwright/test").Page} page
 * @param {LoginOptions} [options]
 */
async function loginAsContributor(page, options = {}) {
  await login(page, USERNAME_CONTRIBUTOR, CONTRIBUTOR_PASSWORD, options);
}

/**
 * Headers for CMS REST calls that opt into Basic auth.
 *
 * <p>{@code RX_USEBASICAUTH: true} alone is <strong>not</strong> enough — the
 * server still expects an {@code Authorization: Basic …} header. Specs that
 * only set the RX flag get HTTP 401 against a stock 8.2 install.</p>
 *
 * @param {string} username
 * @param {string} password
 * @returns {Record<string, string>}
 */
function basicAuthHeaders(username, password) {
  if (!password) {
    throw new Error(`basicAuthHeaders: ${missingPasswordMessage(username)}`);
  }
  const token = Buffer.from(`${username}:${password}`, "utf8").toString(
    "base64",
  );
  return {
    RX_USEBASICAUTH: "true",
    Authorization: `Basic ${token}`,
  };
}

function adminBasicAuthHeaders() {
  return basicAuthHeaders(ADMIN_USERNAME, ADMIN_PASSWORD);
}

module.exports = {
  BASE_URL: PERCUSSION_URL,
  BASE_URL_SOURCE: resolved.source,
  DTS_URL,
  INSTALL_PATH,
  DTS_INSTALL_PATH,
  ADMIN_USERNAME,
  ADMIN_PASSWORD,
  EDITOR_PASSWORD,
  CONTRIBUTOR_PASSWORD,
  login,
  loginAsAdmin,
  loginAsEditor,
  loginAsContributor,
  fillLoginForm,
  fillModernLoginForm,
  fillLegacyLoginForm,
  ensureLoginFormReady,
  snapshotLoginSurface,
  waitForLoginSurface,
  classifyLoginSurface,
  isOffLoginPath,
  selectModernLoginLocale,
  listModernLoginLocales,
  pickSpanishLoginLocale,
  basicAuthHeaders,
  adminBasicAuthHeaders,
  // Re-export pure helpers for specs / tests that want the same precedence.
  resolveCmsBaseUrl,
  resolveRolePassword,
  hasQaModeUrlEnv,
  resolveLoginAttempts,
  loginRetryDelayMs,
  summarizeLoginFailure,
};
