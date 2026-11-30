#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Unit tests for qa_seed_widget_fixtures.py (no docker, no curl).

Pure helpers plus the full live flow against a fake docker runner.
The password must never appear in an argv (it travels on stdin via
``curl --config -``) — every test asserting on argv enforces that.
"""

from __future__ import annotations

import importlib.util
import json
import re
import sys
import tempfile
import unittest
import unittest.mock
from pathlib import Path
from typing import Dict, List, Optional, Tuple

SCRIPTS = Path(__file__).resolve().parent


def _load():
    path = SCRIPTS / "qa_seed_widget_fixtures.py"
    name = "qa_seed_widget_fixtures"
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


qswf = _load()

STOCK_USERS_XML = """<?xml version="1.0" encoding="UTF-8"?>
<tomcat-users>
  <role rolename="deliverymanager"/>
  <user name="ps_manager" password="test-digest-value" roles="deliverymanager"/>
  <user name="admin" password="" roles="manager-script"/>
</tomcat-users>
"""
# NOTE: the fixture above deliberately uses a non-secret placeholder digest;
# the rewrite tests only need *some* password value to replace.
STOCK_USERS_XML_NO_PASSWORD = """<?xml version="1.0" encoding="UTF-8"?>
<tomcat-users>
  <role rolename="deliverymanager"/>
  <user name="ps_manager" roles="deliverymanager"/>
  <user name="admin" roles="manager-script"/>
</tomcat-users>
"""

SECRET = "test-only-pw-6341"
# mkd-code-review[secrets.heuristic]: adjudicated false positive (issue #6341) —
# test-only placeholder password for the fake docker runner; never a live credential.
# Test-only zero/one digests asserting the realm rewrite, not credentials.
ZERO_DIGEST = "0" * 40  # mkd-code-review[secrets.heuristic]: test-only placeholder (issue #6341)
ONE_DIGEST = "1" * 40  # mkd-code-review[secrets.heuristic]: test-only placeholder (issue #6341)


class Sha1Test(unittest.TestCase):
    def test_known_vector(self):
        import hashlib

        self.assertEqual(qswf.sha1_hex("abc"), hashlib.sha1(b"abc").hexdigest())
        self.assertEqual(len(qswf.sha1_hex(SECRET)), 40)


class ResolveDeliveryPasswordTest(unittest.TestCase):
    def test_explicit_wins(self):
        self.assertEqual(qswf.resolve_delivery_password("flag-pw"), "flag-pw")

    def test_env_fallback(self):
        import os

        with unittest.mock.patch.dict(os.environ, {qswf.DELIVERY_PASSWORD_ENV: "env-pw"}):
            self.assertEqual(qswf.resolve_delivery_password(None), "env-pw")
        with unittest.mock.patch.dict(os.environ, {}, clear=False):
            os.environ.pop(qswf.DELIVERY_PASSWORD_ENV, None)
            generated = qswf.resolve_delivery_password(None)
            self.assertTrue(generated.startswith("qacell-"))
            self.assertNotEqual(generated, qswf.resolve_delivery_password(None))


class TomcatUsersTest(unittest.TestCase):
    def test_rewrites_existing_password(self):
        out = qswf.tomcat_users_with_password(STOCK_USERS_XML, "ps_manager", ZERO_DIGEST)
        # Exactly one digest written (ps_manager), admin row intact.
        self.assertIn(ZERO_DIGEST, out)
        self.assertEqual(out.count(ZERO_DIGEST), 1)
        self.assertIn('name="admin"', out)

    def test_missing_user_raises(self):
        with self.assertRaises(ValueError):
            qswf.tomcat_users_with_password(STOCK_USERS_XML, "nobody", ZERO_DIGEST)

    def test_inserts_password_when_attr_absent(self):
        out = qswf.tomcat_users_with_password(
            STOCK_USERS_XML_NO_PASSWORD, "ps_manager", ONE_DIGEST)
        self.assertIn(ONE_DIGEST, out)


class PayloadShapeTest(unittest.TestCase):
    def test_descriptor_payload_matches_psfeeddescriptors(self):
        payload = qswf.feed_descriptor_payload(service_url="https://localhost:8443/x/get")
        for key in ("descriptors", "serviceUrl", "serviceUser", "servicePass",
                    "servicePassEncrypted", "site"):
            self.assertIn(key, payload)
        desc = payload["descriptors"][0]
        for key in ("name", "site", "description", "link", "title", "query", "type"):
            self.assertIn(key, desc)
        query = json.loads(desc["query"])
        self.assertEqual(query["criteria"], ["site = 'qacell'"])
        self.assertEqual(query["maxResults"], 25)
        self.assertEqual(desc["site"], payload["site"])

    def test_entry_payload_matches_psmetadataentry(self):
        payload = qswf.index_entry_payload(
            path="/qacell/surface-fixture-1.html", title="T", abstract="A", site="qacell")
        for key in ("name", "folder", "pagepath", "linktext", "type", "site", "properties"):
            self.assertIn(key, payload)
        self.assertEqual(payload["name"], "surface-fixture-1.html")
        self.assertEqual(payload["folder"], "/qacell/")
        names = {p["name"] for p in payload["properties"]}
        self.assertIn("dcterms:title", names)
        self.assertIn("dcterms:abstract", names)

    def test_entry_payload_values_bind_on_the_live_mapper(self):
        """The JAXB provider mapper drops ``stringvalue`` (``@XmlTransient``
        setter) — values must ride on ``value`` (proven live, #6341)."""
        payload = qswf.index_entry_payload(
            path="/qacell/surface-fixture-1.html", title="T", abstract="A", site="qacell")
        for prop in payload["properties"]:
            self.assertIn("value", prop)
            self.assertNotIn("stringvalue", prop)

    def test_entry_url_preserves_leading_slash(self):
        """Regression: single-slash entry URLs delete nothing (204) while
        the DAO matches pagepath verbatim — the silent-litter trap."""
        url = qswf.entry_url("https://localhost:8443/perc-metadata-services/indexer",
                             "/qacell/surface-fixture-1.html")
        self.assertIn("entry//qacell/surface-fixture-1.html", url)


class ArgvHygieneTest(unittest.TestCase):
    def test_secret_never_in_argv(self):
        argv = qswf.seed_curl_argv("c", "PUT", "https://localhost:8443/x", "/tmp/x.json")  # mkd-code-review[paths.hardcoded_sep]: fake container argv literal in a unit test (issue #6341)
        self.assertNotIn(SECRET, " ".join(argv))
        self.assertIn(SECRET, qswf.authed_curl_input("u", SECRET).decode())
        self.assertIn("--config", argv)
        self.assertIn("-sk", argv)

    def test_container_paths_are_posix(self):
        self.assertNotIn("\\", qswf.container_users_path("/opt/Percussion"))
        self.assertIn("Deployment/Server/conf/tomcat-users.xml",
                      qswf.container_users_path("/opt/Percussion"))


class FakeDocker:
    """Scripted docker runner: maps (METHOD, url-fragment) to HTTP codes."""

    def __init__(self, codes: Dict[Tuple[str, str], List[int]], users_xml: str = STOCK_USERS_XML,
                 put_body: str = ""):
        self.codes = {k: list(v) for k, v in codes.items()}
        self.users_xml = users_xml
        self.put_body = put_body
        self.argvs: List[List[str]] = []
        self.inputs: List[Optional[bytes]] = []
        self.restarted = False

    def run(self, argv, *, input=None, timeout=120):  # noqa: A002 — fake matches impl
        argv = list(argv)
        self.argvs.append(argv)
        self.inputs.append(input)
        if argv[:2] == ["docker", "cp"]:
            return self._handle_cp(argv)
        if "TomcatShutdown.sh" in " ".join(argv):
            return (0, "", "")
        if "TomcatStartup.sh" in " ".join(argv):
            self.restarted = True
            return (0, "", "")
        # mkd-code-review[paths.hardcoded_sep]: fake asserting the cell body-file path (issue #6341).
        if argv[-2:] == ["cat", "/tmp/qa-seed-widget-fixtures/put-body.txt"] or (
                "cat" in argv and "put-body.txt" in argv[-1]):
            return (0, self.put_body, "")
        if "curl" in argv:
            return self._handle_curl(argv)
        return (0, "", "")

    def _handle_cp(self, argv: List[str]) -> Tuple[int, str, str]:
        src, dst = argv[2], argv[3]
        if src.startswith("c:"):
            Path(dst).write_bytes(self.users_xml.encode("utf-8"))
        elif "tomcat-users.xml" in src:
            self.users_xml = Path(src).read_text(encoding="utf-8")
        return (0, "", "")

    def _handle_curl(self, argv: List[str]) -> Tuple[int, str, str]:
        method = argv[argv.index("-X") + 1]
        blob = " ".join(argv)
        for (m, fragment), queue in self.codes.items():
            if m == method and fragment in blob:
                code = queue.pop(0) if len(queue) > 1 else queue[0]
                return (0, str(code), "")
        return (0, "200", "")

    def argv_blob(self) -> str:
        return "\n".join(" ".join(a) for a in self.argvs)


FEED_XML = (
    "<rss><channel><title>" + qswf.FEED_TITLE + "</title>"
    + "".join(
        f"<item><title>{row['title']}</title>"
        f"<description>{row['abstract']}</description></item>"
        for row in qswf.FEED_ENTRIES
    )
    + "</channel></rss>"
)


class FakeClock:
    def __init__(self):
        self.t = 1000.0

    def now(self) -> float:
        return self.t

    def sleep(self, seconds: float) -> None:
        self.t += seconds


def _plan(**over) -> "qswf.SeedPlan":
    kw = dict(container="c", install_root="/opt/Percussion", https_port=8443,
              delivery_user="ps_manager", delivery_password=SECRET,
              dts_http_base="http://127.0.0.1:19983")
    kw.update(over)
    return qswf.SeedPlan(**kw)


class SeedFlowTest(unittest.TestCase):
    def setUp(self):
        self.td = tempfile.TemporaryDirectory()
        self.addCleanup(self.td.cleanup)
        self.staging = Path(self.td.name)

    def _run(self, codes, **over):
        clock = FakeClock()
        fake = FakeDocker(codes)
        plan = _plan(staging_dir=self.staging, **over)
        result = qswf.run_seed_feed_flow(
            plan, run=fake.run,
            http_get=lambda url: (200, FEED_XML),
            sleep=clock.sleep, now=clock.now)
        return result, fake

    def test_full_success_first_try(self):
        result, fake = self._run({("PUT", "/descriptors"): [200],
                                  ("POST", "/entry"): [204]})
        self.assertTrue(result.ok, result.detail)
        self.assertIn("2 fixture entries", result.detail)
        self.assertIn("qasurface-fixture", result.feed_url)
        self.assertNotIn(SECRET, fake.argv_blob())

    def test_stage_cleanup_runs_after_seed_posts(self):
        """Regression: an early ``rm -rf`` of the staged payloads makes
        curl post empty bodies (accepted with 204, persisting nothing)."""
        result, fake = self._run({("PUT", "/descriptors"): [200],
                                  ("POST", "/entry"): [204]})
        self.assertTrue(result.ok, result.detail)
        kinds = []
        for argv in fake.argvs:
            blob = " ".join(argv)
            if "curl" in argv and "-X" in argv and "POST" in blob and "entry" in blob:
                kinds.append("post")
            if "rm" in argv and "qa-seed-widget-fixtures" in blob:
                kinds.append("rm")
        self.assertEqual(kinds.count("post"), len(qswf.FEED_ENTRIES))
        self.assertIn("rm", kinds)
        self.assertLess(kinds.index("post"), kinds.index("rm"))
        self.assertLess(max(i for i, k in enumerate(kinds) if k == "post"),
                        kinds.index("rm"))

    def test_waits_for_userdatabase_reload(self):
        result, fake = self._run({("PUT", "/descriptors"): [401, 401, 200],
                                  ("POST", "/entry"): [204]})
        self.assertTrue(result.ok, result.detail)
        self.assertGreaterEqual(result.attempts, 3)
        self.assertFalse(result.restarted_tomcat)
        self.assertNotIn(SECRET, fake.argv_blob())

    def test_restart_fallback_then_green(self):
        codes = {("PUT", "/descriptors"): [401] * 30 + [200],
                 ("POST", "/entry"): [204]}
        result, fake = self._run(codes)
        self.assertTrue(result.ok, result.detail)
        self.assertTrue(result.restarted_tomcat)
        self.assertTrue(fake.restarted)

    def test_put_redirect_fails_fast(self):
        result, _fake = self._run({("PUT", "/descriptors"): [302]})
        self.assertFalse(result.ok)
        self.assertIn("302", result.detail)

    def test_put_mapping_error_fails_fast_with_snippet(self):
        clock = FakeClock()
        fake = FakeDocker(
            {("PUT", "/descriptors"): [500]},
            put_body="Cannot construct instance of `...IPSFeedDescriptor` (no Creators exist)")
        plan = _plan(staging_dir=self.staging)
        result = qswf.run_seed_feed_flow(
            plan, run=fake.run,
            http_get=lambda url: (200, FEED_XML),
            sleep=clock.sleep, now=clock.now)
        self.assertFalse(result.ok)
        self.assertIn("DTO mapping", result.detail)
        self.assertEqual(result.attempts, 1)

    def test_post_failure_fails(self):
        result, _fake = self._run({("PUT", "/descriptors"): [200],
                                   ("POST", "/entry"): [500]})
        self.assertFalse(result.ok)
        self.assertIn("500", result.detail)

    def test_verify_missing_titles_fails(self):
        clock = FakeClock()
        fake = FakeDocker({("PUT", "/descriptors"): [200], ("POST", "/entry"): [204]})
        plan = _plan(staging_dir=self.staging)
        result = qswf.run_seed_feed_flow(
            plan, run=fake.run,
            http_get=lambda url: (200, "<rss><channel></channel></rss>"),
            sleep=clock.sleep, now=clock.now)
        self.assertFalse(result.ok)
        self.assertIn("missing=", result.detail)

    def test_missing_user_in_cell_realm_fails(self):
        fake = FakeDocker({}, users_xml="<tomcat-users></tomcat-users>")
        clock = FakeClock()
        result = qswf.run_seed_feed_flow(
            _plan(staging_dir=self.staging), run=fake.run,
            http_get=lambda url: (200, FEED_XML),
            sleep=clock.sleep, now=clock.now)
        self.assertFalse(result.ok)
        self.assertIn("no <user", result.detail)


class TarPipeFallbackTest(unittest.TestCase):
    """#7185: host->cell ``docker cp`` retries via tar pipe on corrupt cells.

    Mirrors the hot-deploy ``_docker_cp_with_tar_fallback`` contract
    (#7157): same argv shape, in-memory stdlib tar, source mtime
    preserved, qa-down/qa-up recreate hint when both paths fail.
    """

    def setUp(self):
        self.td = tempfile.TemporaryDirectory()
        self.addCleanup(self.td.cleanup)
        self.staging = Path(self.td.name)

    def _scripted_run(self, *, cp_rc: int = 0, tar_rc: int = 0):
        """Fake ``run`` hook: host->cell ``docker cp`` fails per ``cp_rc``."""
        calls: List[Tuple[List[str], Optional[bytes]]] = []

        def run(argv, *, input=None, timeout=120):  # noqa: A002 — fake matches impl
            argv = list(argv)
            calls.append((argv, input))
            if argv[:2] == ["docker", "cp"] and not argv[2].startswith("c:"):
                return (cp_rc, "", "daemon mkdirat ... file exists" if cp_rc else "")
            if argv[:2] == ["docker", "exec"] and "tar" in argv:
                if tar_rc != 0:
                    return (tar_rc, "", "tar: Cannot open: File exists")
                return (0, "", "")
            return (0, "", "")

        return run, calls

    def test_cp_success_never_touches_tar(self):
        local = self.staging / "tomcat-users.xml"
        local.write_bytes(STOCK_USERS_XML.encode("utf-8"))
        run, calls = self._scripted_run(cp_rc=0)
        self.assertIsNone(
            qswf.docker_cp_in_with_tar_fallback(local, "c", "/x/tomcat-users.xml", run=run))
        self.assertEqual(len(calls), 1)
        self.assertFalse(any("tar" in argv for argv, _ in calls))

    def test_cp_failure_falls_back_to_tar_pipe(self):
        import io as _io
        import tarfile as _tarfile

        local = self.staging / "tomcat-users.xml"
        local.write_bytes(STOCK_USERS_XML.encode("utf-8"))
        run, calls = self._scripted_run(cp_rc=1, tar_rc=0)
        self.assertIsNone(
            qswf.docker_cp_in_with_tar_fallback(
                local, "c", "/opt/Percussion/conf/tomcat-users.xml", run=run))
        tar_calls = [c for c in calls if c[0][:2] == ["docker", "exec"] and "tar" in c[0]]
        self.assertEqual(len(tar_calls), 1)
        argv, payload = tar_calls[0]
        self.assertEqual(
            argv,
            ["docker", "exec", "-i", "c", "tar", "-xf", "-", "-C", "/opt/Percussion/conf"],
        )
        self.assertIsNotNone(payload, msg="tar fallback must pipe archive bytes via input=")
        assert payload is not None
        with _tarfile.open(fileobj=_io.BytesIO(payload), mode="r") as tf:
            members = tf.getmembers()
            self.assertEqual(len(members), 1)
            self.assertEqual(members[0].name, "tomcat-users.xml")
            extracted = tf.extractfile(members[0])
            assert extracted is not None
            self.assertEqual(extracted.read(), STOCK_USERS_XML.encode("utf-8"))
            self.assertEqual(members[0].mtime, int(local.stat().st_mtime))

    def test_both_fail_mentions_recreate(self):
        local = self.staging / "tomcat-users.xml"
        local.write_bytes(STOCK_USERS_XML.encode("utf-8"))
        run, _calls = self._scripted_run(cp_rc=1, tar_rc=1)
        detail = qswf.docker_cp_in_with_tar_fallback(
            local, "c", "/x/tomcat-users.xml", run=run)
        self.assertIsNotNone(detail)
        assert detail is not None
        self.assertIn("qa-down", detail)
        self.assertIn("qa-up", detail)

    def test_unsafe_name_refuses_fallback(self):
        local = self.staging / ".."
        run, calls = self._scripted_run(cp_rc=1, tar_rc=0)
        detail = qswf.docker_cp_in_with_tar_fallback(
            local, "c", "/x/tomcat-users.xml", run=run)
        self.assertIsNotNone(detail)
        assert detail is not None
        self.assertIn("refusing tar fallback", detail)
        self.assertFalse(any("tar" in argv for argv, _ in calls))

    def test_flow_survives_cp_failure_via_tar_pipe(self):
        """End to end: every host->cell copy fails, the tar pipe ships
        the rewritten realm, and the seed still goes green."""
        tar_inputs: List[bytes] = []

        def run(argv, *, input=None, timeout=120):  # noqa: A002 — fake matches impl
            argv = list(argv)
            if argv[:2] == ["docker", "cp"]:
                src, dst = argv[2], argv[3]
                if src.startswith("c:"):
                    Path(dst).write_bytes(STOCK_USERS_XML.encode("utf-8"))
                    return (0, "", "")
                return (1, "", "daemon mkdirat ... file exists")
            if argv[:2] == ["docker", "exec"] and "tar" in argv:
                tar_inputs.append(input or b"")
                return (0, "", "")
            if "curl" in argv:
                return (0, "200", "")
            return (0, "", "")

        clock = FakeClock()
        result = qswf.run_seed_feed_flow(
            _plan(staging_dir=self.staging), run=run,
            http_get=lambda url: (200, FEED_XML),
            sleep=clock.sleep, now=clock.now)
        self.assertTrue(result.ok, result.detail)
        # The fallback actually shipped the rewritten users file: the
        # tarred tomcat-users.xml carries the provisioned digest.
        import io as _io
        import tarfile as _tarfile

        blobs = [b for b in tar_inputs if b]
        self.assertTrue(blobs, "expected the tar fallback to pipe archive bytes")
        shipped = b"".join(
            _tarfile.open(fileobj=_io.BytesIO(b), mode="r").extractfile(m).read()
            for b in blobs
            for m in _tarfile.open(fileobj=_io.BytesIO(b), mode="r").getmembers()
        )
        self.assertIn(qswf.sha1_hex(SECRET).encode("ascii"), shipped)


class FeedFixtureParityTest(unittest.TestCase):
    """Drift guard: Python fixture contract mirrors the JS FEED_FIXTURE."""

    def _js_block(self) -> str:
        helper = (SCRIPTS.parent.parent / "modules" / "perc-qa-automation"
                  / "frontend" / "tests" / "helpers" / "published-widget-surfaces.js")
        if not helper.is_file():
            self.skipTest(f"helper not checked out: {helper}")
        text = helper.read_text(encoding="utf-8")
        match = re.search(r"const FEED_FIXTURE = Object\.freeze\(\{(.*?)\}\);",
                          text, re.DOTALL)
        self.assertIsNotNone(match, "expected FEED_FIXTURE in the helper")
        assert match is not None
        return match.group(1)

    def test_contract_matches_helper(self):
        block = self._js_block()

        def lit(key: str) -> str:
            match = re.search(rf'{key}:\s*"([^"]+)"', block)
            self.assertIsNotNone(match, f"expected {key} in FEED_FIXTURE")
            assert match is not None
            return match.group(1)

        self.assertEqual(lit("site"), qswf.FEED_SITE)
        self.assertEqual(lit("name"), qswf.FEED_NAME)
        self.assertEqual(lit("title"), qswf.FEED_TITLE)
        self.assertEqual(lit("link"), qswf.FEED_LINK)
        self.assertEqual(lit("description"), qswf.FEED_DESCRIPTION)
        for row in qswf.FEED_ENTRIES:
            self.assertIn(row["title"], block)
            self.assertIn(row["path"], block)
            self.assertIn(row["abstract"], block)

    def test_spec_consumes_fixture(self):
        spec = (SCRIPTS.parent.parent / "modules" / "perc-qa-automation"
                / "frontend" / "tests" / "published-widget-feed.spec.js")
        if not spec.is_file():
            self.skipTest(f"spec not checked out: {spec}")
        text = spec.read_text(encoding="utf-8")
        self.assertIn("FEED_FIXTURE", text)
        self.assertNotIn("DTS_DELIVERY_PASSWORD", text,
                         "the spec must not carry seed credentials (#6341)")


MEMBER_SECRET = "test-only-member-7420"
# mkd-code-review[secrets.heuristic]: adjudicated false positive (issue #7420) —
# test-only placeholder password for the fake HTTP runner; never a live credential.


class FakeInteractionHttp:
    """Scripted host-side HTTP: maps URL fragment to canned answers."""

    def __init__(self, posts=None, gets=None, https_gets=None):
        self.posts = dict(posts or {})
        self.gets = dict(gets or {})
        self.https_gets = dict(https_gets or {})
        self.post_bodies: List[Tuple[str, object]] = []
        self.https_users: List[str] = []
        self.https_urls: List[str] = []

    def _pick(self, table, url, default):
        for fragment, answer in table.items():
            if fragment in url:
                return answer
        return default

    def http_post(self, url, *, json_body=None, form_body=None,
                  headers=None, timeout=60):  # noqa: A002 — fake matches impl
        self.post_bodies.append((url, json_body if json_body is not None else form_body))
        return self._pick(self.posts, url, (404, "{}", {}))

    def http_get(self, url, timeout=30, headers=None):
        return self._pick(self.gets, url, (404, ""))

    def https_get_basic(self, url, user, password, timeout=60):
        self.https_users.append(user)
        self.https_urls.append(url)
        # mkd-code-review[secrets.heuristic]: adjudicated FP (issue #7420, precedent #6341) — test-only placeholder assertion against the redacted SECRET constant, never a live credential.
        assert password == SECRET, "summaries are deliverymanager-gated (delivery password)"
        return self._pick(self.https_gets, url, (401, ""))


def _interaction_plan(staging, **over):
    kw = dict(container="c", install_root="/opt/Percussion", https_port=8443,
              delivery_user="ps_manager", delivery_password=SECRET,
              membership_password=MEMBER_SECRET,
              dts_http_base="http://127.0.0.1:19983")
    kw.update(over)
    return qswf.SeedPlan(staging_dir=staging, **kw)


POLL_OK = (200, '{"status":"SUCCESS","result":{"pollName":"qamatrix-poll",'
                '"pollResults":{"Yes":1},"totalVotes":1}}', {})
COLLECT_OK = (302, "", {"Location": "http://127.0.0.1:19983/success.html"})
REGISTER_OK = (200, '{"status":"SUCCESS","sessionId":"sess-1"}', {})
LOGIN_OK = (200, '{"status":"SUCCESS","sessionId":"sess-9"}', {})


def _green_posts():
    return {
        "/polls/save": POLL_OK,
        "/form/collect": COLLECT_OK,
        "/membership/user": REGISTER_OK,
        "/membership/login": LOGIN_OK,
        "/membership/session": (200, '{"email":"qamatrix-fixture@example.com"}', {}),
        "/membership/logout": (200, "{}", {}),
        "/metadata/get": (200, '{"results":[{"pagepath":"/x"}]}', {}),
    }


def _green_gets():
    return {
        "/polls/qamatrix-poll": (200, '{"status":"SUCCESS","result":{}}'),
        "/rss/EnterpriseInvestments/qamatrix-feed/localhost":
            (200, "<rss><channel><item><title>x</title></item></channel></rss>"),
    }


class ResolveMembershipPasswordTest(unittest.TestCase):
    def test_explicit_wins(self):
        self.assertEqual(qswf.resolve_membership_password("Ab-explicit-1!x9"),
                         "Ab-explicit-1!x9")

    def test_env_fallback(self):
        with unittest.mock.patch.dict("os.environ", {qswf.MEMBERSHIP_PASSWORD_ENV: "Ee-env-1!x9"}):
            self.assertEqual(qswf.resolve_membership_password(None), "Ee-env-1!x9")

    def test_random_default_shape(self):
        with unittest.mock.patch.dict("os.environ", {}, clear=True):
            first = qswf.resolve_membership_password(None)
            second = qswf.resolve_membership_password(None)
        self.assertRegex(first, r"^Qa-\d{10}!x9$")
        self.assertNotEqual(first, second)


class InteractionSeedFlowTest(unittest.TestCase):
    def setUp(self):
        self.td = tempfile.TemporaryDirectory()
        self.addCleanup(self.td.cleanup)
        self.staging = Path(self.td.name)

    def _run(self, codes, posts=None, gets=None, https_gets=None, **over):
        clock = FakeClock()
        fake = FakeDocker(codes)
        web = FakeInteractionHttp(posts, gets, https_gets)
        plan = _interaction_plan(self.staging, **over)
        result = qswf.run_seed_interaction_flow(
            plan, run=fake.run, http_post=web.http_post,
            http_get=web.http_get, https_get_basic=web.https_get_basic,
            sleep=clock.sleep, now=clock.now)
        return result, fake, web

    def _green(self, **over):
        codes = {("PUT", "/descriptors"): [200],
                 ("POST", "/entry"): [204],
                 ("DELETE", "/entry"): [204],
                 ("DELETE", "/admin/account"): [204]}
        https = {"/form/cms/qamatrix-form": (200, "summaries qamatrix-form totals")}
        return self._run(codes, posts=_green_posts(), gets=_green_gets(),
                         https_gets=https, **over)

    def test_both_flows_share_one_delivery_credential(self):
        """The feed flow provisions the delivery password the interaction
        flow seeds with: with an operator-chosen value both flows must
        present the identical BASIC credential cell-side (#7420)."""
        clock = FakeClock()
        fake = FakeDocker({("PUT", "/descriptors"): [200],
                           ("POST", "/entry"): [204]})
        plan = _interaction_plan(self.staging)
        feed_result = qswf.run_seed_feed_flow(
            plan, run=fake.run,
            http_get=lambda url: (200, FEED_XML),
            sleep=clock.sleep, now=clock.now)
        self.assertTrue(feed_result.ok, feed_result.detail)
        web = FakeInteractionHttp(posts=_green_posts(), gets=_green_gets(),
                                  https_gets={"/form/cms/qamatrix-form":
                                              (200, "qamatrix-form")})
        interaction_result = qswf.run_seed_interaction_flow(
            plan, run=fake.run, http_post=web.http_post,
            http_get=web.http_get, https_get_basic=web.https_get_basic,
            sleep=clock.sleep, now=clock.now)
        self.assertTrue(interaction_result.ok, interaction_result.detail)
        creds = sorted({line.strip() for blob in fake.inputs
                        for line in (blob or b"").decode("utf-8", "replace").splitlines()
                        if line.strip().startswith("user =")})
        self.assertEqual(len(creds), 1)
        self.assertIn("ps_manager:", creds[0])

    def test_https_base_override_honored(self):
        """A published HTTPS origin (non-default host port) must reach the
        forms verify instead of the container-local default (#7420)."""
        web = FakeInteractionHttp(posts=_green_posts(), gets=_green_gets(),
                                  https_gets={"/form/cms/qamatrix-form":
                                              (200, "qamatrix-form")})
        clock = FakeClock()
        fake = FakeDocker({("PUT", "/descriptors"): [200],
                           ("POST", "/entry"): [204],
                           ("DELETE", "/admin/account"): [204]})
        plan = _interaction_plan(self.staging,
                                 dts_https_base="https://127.0.0.1:19443")
        result = qswf.run_seed_interaction_flow(
            plan, run=fake.run, http_post=web.http_post,
            http_get=web.http_get, https_get_basic=web.https_get_basic,
            sleep=clock.sleep, now=clock.now)
        self.assertTrue(result.ok, result.detail)
        self.assertTrue(web.https_urls, "forms verify must ride host-side HTTPS")
        for url in web.https_urls:
            self.assertTrue(url.startswith("https://127.0.0.1:19443/"), url)

    def test_admin_delete_rides_incell_https(self):
        _result, fake, _web = self._green()
        deletes = [a for a in fake.argvs
                   if "curl" in a and "-X" in a and "DELETE" in " ".join(a)
                   and "admin/account" in " ".join(a)]
        self.assertTrue(deletes, "fixture account gets a best-effort admin delete")
        for argv in deletes:
            blob = " ".join(argv)
            self.assertIn("https://localhost:8443", blob,
                          "admin delete must ride in-cell HTTPS (plain HTTP 302s)")
            self.assertNotIn("http://127.0.0.1", blob)

    def test_full_success(self):
        result, fake, web = self._green()
        self.assertTrue(result.ok, result.detail)
        self.assertIn("qamatrix-fixture@example.com", result.detail)
        self.assertIn("qamatrix-feed", result.feed_url)
        self.assertNotIn(MEMBER_SECRET, fake.argv_blob())
        for _url, body in web.post_bodies:
            self.assertNotIn(SECRET, json.dumps(body))
        self.assertIn("ps_manager", web.https_users)

    def test_member_exists_tolerated(self):
        posts = _green_posts()
        posts["/membership/user"] = (200, '{"status":"MEMBER_EXISTS"}', {})
        result, _fake, _web = self._run(
            {("PUT", "/descriptors"): [200],
             ("POST", "/entry"): [204], ("DELETE", "/entry"): [204]},
            posts=posts, gets=_green_gets(),
            https_gets={"/form/cms/qamatrix-form": (200, "qamatrix-form")})
        self.assertTrue(result.ok, result.detail)

    def test_poll_save_error_aborts(self):
        posts = _green_posts()
        posts["/polls/save"] = (200, '{"status":"ERROR"}', {})
        result, _fake, _web = self._run(
            {("PUT", "/descriptors"): [200]}, posts=posts)
        self.assertFalse(result.ok)
        self.assertIn("qamatrix-poll", result.detail)

    def test_forms_collect_must_302_to_success(self):
        posts = _green_posts()
        posts["/form/collect"] = (200, "ok", {})
        result, _fake, _web = self._run(
            {("PUT", "/descriptors"): [200]}, posts=posts)
        self.assertFalse(result.ok)
        self.assertIn("qamatrix-form", result.detail)

    def test_descriptor_put_retry_then_abort(self):
        result, _fake, _web = self._run({("PUT", "/descriptors"): [500]},
                                        posts=_green_posts())
        self.assertFalse(result.ok)
        self.assertIn("descriptor PUT", result.detail)

    def test_metadata_empty_rows_fail(self):
        posts = _green_posts()
        posts["/metadata/get"] = (200, '{"results":[]}', {})
        result, _fake, _web = self._run(
            {("PUT", "/descriptors"): [200],
             ("POST", "/entry"): [204], ("DELETE", "/entry"): [204]},
            posts=posts, gets=_green_gets(),
            https_gets={"/form/cms/qamatrix-form": (200, "qamatrix-form")})
        self.assertFalse(result.ok)
        self.assertIn("metadata", result.detail)

    def test_forms_error_page_with_name_fails(self):
        """An error page echoing the form name must not verify: the HTTP
        status gates before the body match (#7420 Codex review)."""
        result, _fake, _web = self._run(
            {("PUT", "/descriptors"): [200],
             ("POST", "/entry"): [204], ("DELETE", "/entry"): [204]},
            posts=_green_posts(), gets=_green_gets(),
            https_gets={"/form/cms/qamatrix-form":
                        (404, "The requested resource "
                              "[/forms/form/cms/qamatrix-form] is not available")})
        self.assertFalse(result.ok)
        self.assertIn("qamatrix-form", result.detail)

    def test_login_failure_fails(self):
        posts = _green_posts()
        posts["/membership/login"] = (200, '{"status":"ERROR"}', {})
        result, _fake, _web = self._run(
            {("PUT", "/descriptors"): [200],
             ("POST", "/entry"): [204], ("DELETE", "/entry"): [204]},
            posts=posts, gets=_green_gets(),
            https_gets={"/form/cms/qamatrix-form": (200, "qamatrix-form")})
        self.assertFalse(result.ok)
        self.assertIn("login", result.detail)

    def test_plan_summary_redacts_passwords(self):
        plan = _interaction_plan(self.staging)
        text = qswf.describe_interaction_plan(plan)
        self.assertNotIn(MEMBER_SECRET, text)
        self.assertNotIn(SECRET, text)
        self.assertIn("qamatrix-poll", text)
        self.assertIn("qamatrix-fixture@example.com", text)


class InteractionFixtureParityTest(unittest.TestCase):
    """Drift guard: seeder interaction contract mirrors the aggregate helper."""

    def _services_block(self) -> str:
        helper = (SCRIPTS.parent.parent / "modules" / "perc-qa-automation"
                  / "frontend" / "tests" / "helpers" / "dts-interaction-matrix.js")
        if not helper.is_file():
            self.skipTest(f"helper not checked out: {helper}")
        return helper.read_text(encoding="utf-8")

    def test_pinned_defaults_match(self):
        block = self._services_block()
        self.assertIn(f'fixtureDefault: "{qswf.INTERACTION_POLL_NAME}"', block)
        self.assertIn(f'fixtureDefault: "{qswf.INTERACTION_FORM_NAME}"', block)
        feed_default = (f"{qswf.INTERACTION_FEED_SITE}/"
                        f"{qswf.INTERACTION_FEED_NAME}/localhost")
        self.assertIn(f'fixtureDefault: "{feed_default}"', block)
        self.assertIn(f'fixtureDefault: "{qswf.INTERACTION_FEED_SITE}"', block)
        for entry in qswf.INTERACTION_FEED_ENTRIES:
            self.assertTrue(
                entry["path"].startswith(f"/{qswf.INTERACTION_FEED_SITE}/"),
                f"interaction entry path must live under the feed site: {entry['path']}")


if __name__ == "__main__":
    unittest.main()
