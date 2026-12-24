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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * Real OpenLDAP integration verification (issue #9026).
 *
 * <p>Exercises the QA OpenLDAP sidecar (seeded from
 * {@code docker/openldap/seed.ldif}) with real simple-bind,
 * search, and user-auth operations — no route stubs. Complements the
 * mocked Admin LDAP Import dialog contract in
 * {@code admin-ldap-import.spec.js} (#8679).</p>
 *
 * <p>Tags: {@code @ldap} {@code @openldap} {@code @ldap-integration}</p>
 *
 * <p>Prereq: start the sidecar with
 * {@code python docker/scripts/perc-devctl.py qa-up --with-openldap}
 * (or compose profile {@code openldap}) and export its banner env:</p>
 *
 * <pre>
 * QA_LDAP_HOST_PORT=1389 QA_LDAP_CONTAINER=perc-matrix-openldap-h2 \
 *   npm run test:surface -- --path tests/ldap-openldap-integration.spec.js
 * </pre>
 *
 * <p>Skips cleanly by name when no LDAP endpoint env is present or the
 * sidecar container is not running, so default CMS-only QA cells and
 * non-LDAP suites are unaffected. Test-only fixture credentials are
 * documented in {@code modules/perc-qa-automation/README.md}.</p>
 */

const { spawnSync } = require("child_process");
const net = require("net");
const { test, expect } = require("@playwright/test");

const LDAP_IMAGE = "osixia/openldap:1.5.0";

const LDAP_BASE_DN = "dc=percussion,dc=local";
const LDAP_ADMIN_DN = "cn=admin,dc=percussion,dc=local";
const LDAP_ADMIN_PASSWORD =
  process.env.LDAP_ADMIN_PASSWORD ||
  process.env.QA_LDAP_ADMIN_PASSWORD ||
  "qa-ldap-admin-pass";

const LDAP_TEST_USER_UID = "qa.ldap.user";
const LDAP_TEST_USER_DN =
  "uid=qa.ldap.user,ou=users,dc=percussion,dc=local";
const LDAP_TEST_EDITOR_DN =
  "uid=qa.ldap.editor,ou=users,dc=percussion,dc=local";
const LDAP_TEST_USER_PASSWORD =
  process.env.LDAP_TEST_USER_PASSWORD || "qa-ldap-user-pass";
const LDAP_TEST_GROUP = "qa-ldap-users";
const LDAP_TEST_GROUP_DN =
  "cn=qa-ldap-users,ou=groups,dc=percussion,dc=local";

const SKIP_NO_LDAP =
  "needs QA_LDAP_HOST_PORT / LDAP_URL / QA_LDAP_CONTAINER from " +
  "perc-devctl qa-up --with-openldap (or compose profile openldap, #9026)";

/**
 * Mirror of sanitize_cell_suffix in docker/scripts/perc_host_ports.py.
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
  text = text.replace(/[^a-z0-9-]+/g, "").replace(/^-+|-+$/g, "");
  return text.slice(0, 24);
}

/**
 * @param {NodeJS.ProcessEnv | Record<string, string | undefined>} [env]
 * @returns {string}
 */
function resolveLdapContainer(env = process.env) {
  const explicit = String(
    env.QA_LDAP_CONTAINER || env.LDAP_CONTAINER || "",
  ).trim();
  if (explicit) {
    return explicit;
  }
  const suffix = sanitizeCellSuffix(env.PERC_QA_CELL_SUFFIX || "");
  return suffix
    ? `perc-matrix-openldap-h2-${suffix}`
    : "perc-matrix-openldap-h2";
}

/**
 * @param {NodeJS.ProcessEnv | Record<string, string | undefined>} [env]
 * @returns {boolean}
 */
function ldapConfigured(env = process.env) {
  return Boolean(
    String(env.QA_LDAP_HOST_PORT || "").trim() ||
      String(env.LDAP_URL || "").trim() ||
      String(env.QA_LDAP_CONTAINER || "").trim() ||
      String(env.LDAP_CONTAINER || "").trim(),
  );
}

/**
 * @param {string[]} args
 * @param {{ timeoutMs?: number }} [options]
 */
function runDocker(args, options = {}) {
  return spawnSync("docker", args, {
    encoding: "utf8",
    timeout: options.timeoutMs || 60_000,
    windowsHide: true,
  });
}

/**
 * @param {NodeJS.ProcessEnv | Record<string, string | undefined>} [env]
 * @returns {boolean}
 */
function ldapSidecarReady(env = process.env) {
  if (!ldapConfigured(env)) {
    return false;
  }
  const version = runDocker(["version", "--format", "{{.Server.Version}}"]);
  if (version.status !== 0) {
    return false;
  }
  const state = runDocker([
    "inspect",
    "-f",
    "{{.State.Running}}",
    resolveLdapContainer(env),
  ]);
  return state.status === 0 && String(state.stdout || "").trim() === "true";
}

/**
 * @param {string} container
 * @param {string[]} args
 */
function execLdap(container, args) {
  return runDocker(["exec", container, ...args]);
}

/**
 * @param {string} url
 * @returns {number | null}
 */
function hostPortFromLdapUrl(url) {
  const match = String(url || "").match(/^ldaps?:\/\/[^/:]+:(\d+)/);
  if (!match) {
    return null;
  }
  const port = Number.parseInt(match[1], 10);
  return Number.isFinite(port) && port > 0 ? port : null;
}

/**
 * @param {number} port
 * @returns {Promise<boolean>}
 */
function tcpReachable(port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: "127.0.0.1", port });
    const done = (ok) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(5_000, () => done(false));
    socket.once("connect", () => done(true));
    socket.once("error", () => done(false));
  });
}

test.describe("OpenLDAP QA fixture integration (#9026)", () => {
  test.beforeEach(() => {
    test.skip(!ldapConfigured(), SKIP_NO_LDAP);
    test.skip(
      !ldapSidecarReady(),
      "needs Docker + running OpenLDAP sidecar container " +
        "(perc-devctl qa-up --with-openldap)",
    );
  });

  test(
    "manager bind/search returns deterministic seeded users and groups @ldap @openldap @ldap-integration",
    async () => {
      const container = resolveLdapContainer();
      const result = execLdap(container, [
        "ldapsearch",
        "-x",
        "-LLL",
        "-H",
        "ldap://127.0.0.1:389",
        "-D",
        LDAP_ADMIN_DN,
        "-w",
        LDAP_ADMIN_PASSWORD,
        "-b",
        LDAP_BASE_DN,
        "(objectClass=*)",
        "dn",
        "uid",
        "cn",
        "mail",
        "member",
      ]);
      expect(
        result.status,
        `ldapsearch failed: ${result.stderr || result.stdout}`,
      ).toBe(0);
      const out = result.stdout || "";
      expect(out).toContain(`dn: ${LDAP_TEST_USER_DN}`);
      expect(out).toContain(`uid: ${LDAP_TEST_USER_UID}`);
      expect(out).toContain("mail: qa.ldap.user@percussion.local");
      expect(out).toContain(`dn: ${LDAP_TEST_EDITOR_DN}`);
      expect(out).toContain(`dn: ${LDAP_TEST_GROUP_DN}`);
      expect(out).toContain(`member: ${LDAP_TEST_USER_DN}`);
      expect(out).toContain("dn: cn=qa-ldap-admins,ou=groups," + LDAP_BASE_DN);
    },
  );

  test(
    "seeded user simple-bind authenticates and a wrong password is rejected @ldap @openldap @ldap-integration",
    async () => {
      const container = resolveLdapContainer();
      const ok = execLdap(container, [
        "ldapwhoami",
        "-x",
        "-H",
        "ldap://127.0.0.1:389",
        "-D",
        LDAP_TEST_USER_DN,
        "-w",
        LDAP_TEST_USER_PASSWORD,
      ]);
      expect(
        ok.status,
        `user bind failed: ${ok.stderr || ok.stdout}`,
      ).toBe(0);
      expect(ok.stdout || "").toContain(
        `dn:${LDAP_TEST_USER_DN}`,
      );

      const rejected = execLdap(container, [
        "ldapwhoami",
        "-x",
        "-H",
        "ldap://127.0.0.1:389",
        "-D",
        LDAP_TEST_USER_DN,
        "-w",
        "qa-ldap-wrong-password",
      ]);
      expect(rejected.status).not.toBe(0);
      expect(`${rejected.stderr}${rejected.stdout}`).toMatch(
        /Invalid credentials|err=49/i,
      );
    },
  );

  test(
    "sidecar is reachable over its cell network and published host port @ldap @openldap @ldap-integration",
    async () => {
      const container = resolveLdapContainer();
      const port =
        Number.parseInt(process.env.QA_LDAP_HOST_PORT || "", 10) ||
        hostPortFromLdapUrl(process.env.LDAP_URL);
      test.skip(
        !port,
        "needs QA_LDAP_HOST_PORT or LDAP_URL for the published-port probe",
      );
      expect(
        await tcpReachable(port),
        `published LDAP port 127.0.0.1:${port} not reachable`,
      ).toBe(true);

      const networkInfo = runDocker([
        "inspect",
        "-f",
        "{{range $k, $v := .NetworkSettings.Networks}}{{println $k}}{{end}}",
        container,
      ]);
      const network = String(networkInfo.stdout || "")
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find(Boolean);
      test.skip(
        networkInfo.status !== 0 || !network,
        "unable to resolve sidecar Docker network",
      );
      const peer = runDocker([
        "run",
        "--rm",
        "--entrypoint",
        "ldapwhoami",
        "--network",
        network,
        LDAP_IMAGE,
        "-x",
        "-H",
        `ldap://${container}:389`,
        "-D",
        LDAP_ADMIN_DN,
        "-w",
        LDAP_ADMIN_PASSWORD,
      ]);
      expect(
        peer.status,
        `peer-network bind failed: ${peer.stderr || peer.stdout}`,
      ).toBe(0);
      expect(peer.stdout || "").toContain(`dn:${LDAP_ADMIN_DN}`);
    },
  );
});
