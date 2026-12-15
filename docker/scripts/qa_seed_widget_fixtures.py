#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""QA widget-fixture seeder (spec 2402-qa-dts-publish, slice 8, #6341).

Issue #6341 (parent #6237): the published RSS-feed surface's entries
assertion needs a seeded feed descriptor (``PUT /rss/descriptors`` as
``deliverymanager``) plus indexed rows behind ``generateFeed``. The
stock ``--with-dts`` cell cannot seed either path from a spec: both
seed paths are CONFIDENTIAL + deliverymanager-gated, the shipped
``tomcat-users.xml`` carries a digest nobody can present, and
plain-HTTP seed calls 302 to the unpublished HTTPS port (residuals
#6343 / #6375).

This module closes the loop **cell-side**, so the spec asserts entries
with **no credentials**: it provisions a known deliverymanager password
into the cell's ``tomcat-users.xml`` (``docker cp`` out / rewrite /
``docker cp`` in — Tomcat's editable UserDatabase picks the edit up),
then seeds over **container-local HTTPS** (``docker exec`` + ``curl
-k``, no host HTTPS publish needed) and verifies the feed serves the
fixture entries over plain HTTP from the host.

Stdlib only. All host joins use :class:`pathlib.Path` (spec 994 FR-001
cross-platform rule). Container-side paths are POSIX by construction
(Linux matrix cells) and are built with :class:`PurePosixPath`, never
host separators.

Secret handling: the deliverymanager password travels to the cell via
``curl --config -`` on stdin (``docker exec -i``); it never appears in
an argv, a log line, or a RESULT/QA_DETAIL message. Only the user name
and redacted markers are printed.
"""

from __future__ import annotations

import hashlib
import io
import json
import os
import re
import secrets
import subprocess
import tarfile
import time
import urllib.request
from dataclasses import dataclass
from pathlib import Path, PurePosixPath
from typing import Callable, Dict, List, Optional, Sequence, Tuple

#: RESULT contract token (agent-parseable, cf. perc-devctl ``_run_logged``).
STEP_QA_SEED_WIDGET_FIXTURES = "qa-seed-widget-fixtures"

#: ``tomcat-users.xml`` location relative to the DTS install root.
TOMCAT_USERS_REL = PurePosixPath("Deployment/Server/conf/tomcat-users.xml")

#: Container-side staging dir for the seed payloads (wiped best-effort).
# mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #6341) —
# container-side POSIX path by construction (Linux matrix cells); host joins use pathlib.
CONTAINER_STAGE_DIR = PurePosixPath("/tmp/qa-seed-widget-fixtures")

#: In-cell DTS HTTPS port (``https.port`` in ``perc-catalina.properties``).
DTS_HTTPS_PORT_DEFAULT = 8443

#: Shipped deliverymanager login (packaged ``tomcat-users.xml``; the legacy
#: jetty9x ``dts-realm.properties`` ships locked with no entry, #8220).
#: The *password* is provisioned per run — see :func:`resolve_delivery_password`.
DELIVERY_USER_DEFAULT = "ps_manager"

#: Name of the env var carrying an operator-chosen deliverymanager
#: password (``--delivery-password`` wins when both are given).
DELIVERY_PASSWORD_ENV = "DTS_DELIVERY_PASSWORD"

#: Feed fixture contract (mirrors ``FEED_FIXTURE`` in
#: ``modules/perc-qa-automation/frontend/tests/helpers/published-widget-surfaces.js``;
#: ``test_qa_seed_widget_fixtures.py::FeedFixtureParityTest`` fails on drift).
FEED_SITE = "qacell"
FEED_NAME = "qasurface-fixture"
FEED_TITLE = "QA surface fixture feed"
FEED_DESCRIPTION = (
    "Disposable QA-cell fixture feed for the published RSS surface (#6341)."
)
FEED_LINK = "http://localhost/qacell"
FEED_TYPE = "RSS"
FEED_QUERY_MAX_RESULTS = 25
FEED_QUERY_START_INDEX = 0
FEED_ENTRIES = (
    {
        "path": "/qacell/surface-fixture-1.html",
        "title": "QA surface fixture item 1",
        "abstract": "QA surface fixture probe item 1 (#6341).",
    },
    {
        "path": "/qacell/surface-fixture-2.html",
        "title": "QA surface fixture item 2",
        "abstract": "QA surface fixture probe item 2 (#6341).",
    },
)

#: US3 interaction-fixture contract (parent #6238, issue #7420): the
#: pinned fixtures the aggregate ``dts-interaction-matrix`` asserts
#: (``tests/dts-interaction-matrix.spec.js``). The poll, form, and
#: membership fixtures ride the services' open (widget-facing) paths —
#: no deliverymanager role — while the feed descriptor + index rows
#: reuse the CONFIDENTIAL writer pattern above.
INTERACTION_POLL_NAME = "qamatrix-poll"
INTERACTION_POLL_QUESTION = "QA matrix fixture poll: does the widget vote persist?"
INTERACTION_POLL_CHOICES = ("Yes", "No")
INTERACTION_FORM_NAME = "qamatrix-form"
INTERACTION_FORM_FIELD = "qamatrix"
INTERACTION_FORM_MARKER = "qamatrix-fixture"
INTERACTION_FEED_SITE = "EnterpriseInvestments"
INTERACTION_FEED_NAME = "qamatrix-feed"
INTERACTION_FEED_TITLE = "QA matrix interaction fixture feed"
INTERACTION_FEED_DESCRIPTION = (
    "Disposable QA-cell interaction fixture feed for the US3 aggregate matrix (#7420)."
)
INTERACTION_FEED_LINK = "http://localhost/EnterpriseInvestments"
INTERACTION_FEED_ENTRIES = (
    {
        "path": "/EnterpriseInvestments/qamatrix-1.html",
        "title": "QA matrix interaction item 1",
        "abstract": "QA matrix interaction probe item 1 (#7420).",
    },
    {
        "path": "/EnterpriseInvestments/qamatrix-2.html",
        "title": "QA matrix interaction item 2",
        "abstract": "QA matrix interaction probe item 2 (#7420).",
    },
)
#: Membership fixture account (fixed address so specs can name it via
#: ``DTS_FIXTURE_USER``; the password travels via ``--membership-password``
#: / ``DTS_MEMBERSHIP_PASSWORD`` and is never printed).
INTERACTION_MEMBER_EMAIL = "qamatrix-fixture@example.com"

#: Name of the env var carrying an operator-chosen membership fixture
#: password (``--membership-password`` wins when both are given). When
#: neither is set a fresh random value is provisioned and only the email
#: is reported — the aggregate membership case then keeps its named skip
#: (``DTS_FIXTURE_PASSWORD`` unset) instead of failing.
MEMBERSHIP_PASSWORD_ENV = "DTS_MEMBERSHIP_PASSWORD"

#: How long (seconds) to poll the descriptor PUT while the cell's
#: UserDatabase reloads the rewritten password before restarting Tomcat.
AUTH_POLL_BEFORE_RESTART_SECONDS = 60.0
#: Total budget (seconds) for the descriptor PUT to succeed.
AUTH_POLL_TOTAL_SECONDS = 240.0
#: Pause (seconds) between seed attempts.
SEED_RETRY_PAUSE_SECONDS = 5.0


@dataclass
class SeedPlan:
    """Everything the live flow needs (pure — printable for ``--dry-run``)."""

    container: str = "perc-matrix-dts-h2"
    install_root: str = "/opt/Percussion"
    https_port: int = DTS_HTTPS_PORT_DEFAULT
    delivery_user: str = DELIVERY_USER_DEFAULT
    delivery_password: Optional[str] = None
    membership_password: Optional[str] = None
    dts_http_base: str = ""
    dts_https_base: str = ""
    staging_dir: Optional[Path] = None
    auth_poll_before_restart: float = AUTH_POLL_BEFORE_RESTART_SECONDS
    auth_poll_total: float = AUTH_POLL_TOTAL_SECONDS


@dataclass
class SeedResult:
    """Outcome of :func:`run_seed_feed_flow` (no secrets — safe to print)."""

    ok: bool
    detail: str
    feed_url: str = ""
    attempts: int = 0
    restarted_tomcat: bool = False


def resolve_delivery_password(explicit: Optional[str]) -> str:
    """Password to provision into the cell realm (never committed).

    Precedence: explicit flag, then the ``DTS_DELIVERY_PASSWORD`` env
    var, then a fresh random value per seed (the driver holds it in
    memory for the run; nothing needs to recall it afterwards).
    """
    if explicit:
        return explicit
    from_env = os.environ.get(DELIVERY_PASSWORD_ENV, "")
    if from_env:
        return from_env
    return f"qacell-{secrets.token_hex(8)}"


def sha1_hex(secret: str) -> str:
    """SHA-1 hex digest (Tomcat ``MessageDigestCredentialHandler``,
    ``algorithm="SHA"``)."""
    return hashlib.sha1(secret.encode("utf-8")).hexdigest()


_USER_TAG_RE = re.compile(
    r'<user\b(?P<attrs>[^>]*?)\bname="(?P<name>[^"]+)"(?P<rest>[^>]*?)/?>',
    re.DOTALL,
)
_PASSWORD_ATTR_RE = re.compile(r'\bpassword="[^"]*"')


def tomcat_users_with_password(xml_text: str, user: str, sha_hex: str) -> str:
    """Return ``tomcat-users.xml`` with ``user``'s password set to ``sha_hex``.

    Raises :class:`ValueError` when no ``<user name="<user>" ...>`` entry
    exists (fail fast instead of seeding a cell whose realm cannot auth).
    """
    found = False

    def _replace(match: re.Match) -> str:
        nonlocal found
        if match.group("name") != user:
            return match.group(0)
        found = True
        tag = match.group(0)
        if _PASSWORD_ATTR_RE.search(tag):
            return _PASSWORD_ATTR_RE.sub(f'password="{sha_hex}"', tag, count=1)
        return tag[:-1].rstrip() + f' password="{sha_hex}">'

    rewritten = _USER_TAG_RE.sub(_replace, xml_text)
    if not found:
        raise ValueError(f"tomcat-users.xml has no <user name={user!r}> entry")
    return rewritten


def feed_query_criteria(site: str) -> List[str]:
    """Metadata query criteria limiting rows to the fixture ``site``."""
    return [f"site = '{site}'"]


def feed_descriptor_payload(
    *,
    site: str = FEED_SITE,
    name: str = FEED_NAME,
    title: str = FEED_TITLE,
    description: str = FEED_DESCRIPTION,
    link: str = FEED_LINK,
    service_url: str,
) -> Dict:
    """``PUT /rss/descriptors`` body (shape: ``PSFeedDescriptors``)."""
    return {
        "descriptors": [
            {
                "name": name,
                "site": site,
                "description": description,
                "link": link,
                "title": title,
                "query": json.dumps(
                    {
                        "criteria": feed_query_criteria(site),
                        "maxResults": FEED_QUERY_MAX_RESULTS,
                        "startIndex": FEED_QUERY_START_INDEX,
                    }
                ),
                "type": FEED_TYPE,
            }
        ],
        "serviceUrl": service_url,
        "serviceUser": "qasurface",
        "servicePass": "qasurface",
        "servicePassEncrypted": False,
        "site": site,
    }


def index_entry_payload(*, path: str, title: str, abstract: str, site: str) -> Dict:
    """``POST /indexer/entry<path>`` body (shape: ``PSMetadataEntry``).

    Property values ride on ``value`` (not ``stringvalue``): the live
    services deserialize through ``JacksonXmlBindJsonProvider``, under
    which ``PSMetadataProperty.setStringvalue`` is ``@XmlTransient`` so
    a ``stringvalue`` field is silently dropped and the row indexes with
    null properties. ``value`` binds via the ``@XmlElement(name =
    "value")`` accessors on every mapper.
    """
    name = path.rsplit("/", 1)[-1]
    # mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #6341) —
    # pagepath is a URL path (always `/`), never a host filesystem path.
    folder = path.rsplit("/", 1)[0] + "/"
    return {
        "name": name,
        "folder": folder,
        "pagepath": path,
        "linktext": title,
        "type": "page",
        "site": site,
        "properties": [
            {"name": "dcterms:title", "value": title},
            {"name": "dcterms:abstract", "value": abstract},
        ],
    }


def container_users_path(install_root: str) -> str:
    """Container-side ``tomcat-users.xml`` path (POSIX by construction)."""
    return str(PurePosixPath(install_root) / TOMCAT_USERS_REL)


def cp_from_argv(container: str, remote: str, local: Path) -> List[str]:
    """``docker cp`` the cell file out to ``local`` (no secrets in argv)."""
    return ["docker", "cp", f"{container}:{remote}", str(local)]


def cp_to_argv(local: Path, container: str, remote: str) -> List[str]:
    """``docker cp`` the host file into the cell (no secrets in argv)."""
    return ["docker", "cp", str(local), f"{container}:{remote}"]


def docker_cp_in_with_tar_fallback(
    local: Path,
    container: str,
    remote: str,
    *,
    run: RunFn,
    timeout: int = 60,
) -> Optional[str]:
    """Copy ``local`` into the cell, retrying via tar pipe on failure (#7185).

    Same pattern as the hot-deploy ``_docker_cp_with_tar_fallback``
    (#7157): ``docker cp`` fails deterministically on some QA cells whose
    writable-layer state is corrupt (daemon ``mkdirat ... file exists``)
    even though ``docker exec`` into the same cell still works. When the
    copy fails, the same single file is retried through a ``tar`` pipe
    (``docker exec -i <cell> tar -xf - -C <parent>``) fed from an
    in-memory stdlib-:mod:`tarfile` archive — no host ``tar`` binary is
    needed, so this stays cross-platform (Windows / Linux / macOS).

    The archive member is the bare host basename (never a path), so a
    hostile file name cannot escape ``<parent>`` during extraction, and
    the source mtime is preserved on the member. The secret-free
    ``run`` hook carries the tar bytes on stdin (``input=``), exactly
    like the curl credential stdin elsewhere in this module.

    Returns ``None`` on success, else a printable detail for the
    :class:`_SeedAbort` message. When both paths fail the detail names
    the ``qa-down``/``qa-up`` cell recreate (the writable layer is
    likely corrupt beyond a copy retry).
    """
    rc, _out, err = run(cp_to_argv(local, container, remote), timeout=timeout)
    if rc == 0:
        return None
    first_err = err.strip()[-300:]
    member = local.name
    if (
        not member
        or member in (".", "..")
        or "/" in member
        or "\\" in member
    ):
        return (
            f"docker cp failed ({first_err}); refusing tar fallback "
            f"for unsafe file name: {local.name!r}"
        )
    try:
        payload = local.read_bytes()
        # Preserve the source mtime on the archive member (TarInfo
        # defaults to epoch 0); a 1970 mtime can confuse cell-side
        # freshness checks after a changed copy.
        mtime = int(local.stat().st_mtime)
    except OSError as exc:
        return f"docker cp failed ({first_err}); cannot read {local} for tar fallback: {exc}"
    buf = io.BytesIO()
    try:
        with tarfile.open(fileobj=buf, mode="w") as tf:
            info = tarfile.TarInfo(name=member)
            info.size = len(payload)
            info.mtime = mtime
            tf.addfile(info, io.BytesIO(payload))
    except (tarfile.TarError, OSError) as exc:
        return f"docker cp failed ({first_err}); cannot build tar fallback archive for {local}: {exc}"
    parent = remote.rpartition("/")[0] or "/"
    rc, _out, err = run(
        exec_argv(container, "tar", "-xf", "-", "-C", parent, interactive=True),
        input=buf.getvalue(),
        timeout=timeout,
    )
    if rc != 0:
        stderr = err.strip()[-300:]
        return (
            f"docker cp AND tar-pipe fallback both failed for {local} -> "
            f"{container}:{remote} (cp: {first_err}; tar extract: {stderr or '<empty>'}). "
            "The cell writable layer is likely corrupt (daemon 'mkdirat ... file "
            "exists', #7157): recreate it with 'python docker/scripts/perc-devctl.py "
            "qa-down' then 'python docker/scripts/perc-devctl.py qa-up'."
        )
    return None


def exec_argv(container: str, *cmd: str, interactive: bool = False) -> List[str]:
    """``docker exec`` argv (callers keep secrets out — use stdin config)."""
    argv = ["docker", "exec"]
    if interactive:
        argv.append("-i")
    argv.append(container)
    argv.extend(cmd)
    return argv


def authed_curl_input(user: str, password: str) -> bytes:
    """``curl --config -`` stdin: the BASIC credential (never in argv)."""
    return f'user = "{user}:{password}"\n'.encode("utf-8")


def seed_curl_argv(
    container: str, method: str, url: str, payload_remote: Optional[str] = None,
    body_remote: Optional[str] = None,
) -> List[str]:
    """Container-local ``curl -k --config -`` argv (secret-free).

    The credential arrives on stdin via :func:`authed_curl_input`;
    ``-w`` prints the HTTP code on stdout for the poll loop and (when
    ``body_remote`` is set) the response body lands in a cell file the
    flow cats back only on failure paths.
    """
    argv = exec_argv(container, "curl", "-sk", "--config", "-", "-o",
                     body_remote or "/dev/null",
                     "-w", "%{http_code}", "-X", method, url, interactive=True)
    if payload_remote is not None:
        argv.extend(["-H", "Content-Type: application/json", "-d", f"@{payload_remote}"])
    return argv


def https_origin(port: int) -> str:
    """Container-local HTTPS origin (``curl`` runs inside the cell)."""
    return f"https://localhost:{port}"


def feeds_service_origin(https_port: int) -> str:
    """Container-local feeds service root."""
    return f"{https_origin(https_port)}/feeds/rss"


def indexer_service_origin(https_port: int) -> str:
    """Container-local metadata extractor root (context-level ``/indexer``)."""
    return f"{https_origin(https_port)}/perc-metadata-services/indexer"


def entry_url(indexer_origin: str, page_path: str) -> str:
    """Extractor entry URL for ``page_path`` (which carries its leading ``/``).

    The leading slash is significant: the DAO matches ``pagepath``
    verbatim, and the ``{pagePath:.*}`` JAX-RS parameter only preserves
    it when the URL carries a double slash (``entry//qacell/...``). A
    single-slash ``entry/qacell/...`` deletes nothing while answering
    204 — the silent-litter trap the fixture cleanup avoids.
    """
    return f"{indexer_origin}/entry/{page_path}"


def feed_url_for(dts_http_base: str, site: str = FEED_SITE,
                 name: str = FEED_NAME) -> str:
    """Host-visible feed URL the spec asserts (plain HTTP is fine — only
    the seed paths are CONFIDENTIAL)."""
    return f"{dts_http_base.rstrip('/')}/feeds/rss/{site}/{name}/localhost"


RunFn = Callable[..., Tuple[int, str, str]]
HttpGetFn = Callable[[str], Tuple[int, str]]
SleepFn = Callable[[float], None]


def _default_run(argv: Sequence[str], *, input: Optional[bytes] = None,
                 timeout: int = 120) -> Tuple[int, str, str]:
    proc = subprocess.run(
        list(argv), input=input, capture_output=True, timeout=timeout, check=False
    )
    return (
        proc.returncode,
        proc.stdout.decode("utf-8", "replace"),
        proc.stderr.decode("utf-8", "replace"),
    )


def _default_http_get(url: str, timeout: int = 30,
                      headers: Optional[Dict[str, str]] = None) -> Tuple[int, str]:
    send_headers = {"Accept": "text/xml"}
    send_headers.update(headers or {})
    req = urllib.request.Request(url, headers=send_headers)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, resp.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as err:
        try:
            body = err.read().decode("utf-8", "replace")
        except Exception:  # noqa: BLE001 — best-effort body on error pages
            body = ""
        return err.code, body


def _parse_http_code(output: str) -> int:
    try:
        return int(output.strip()[-3:])
    except (ValueError, IndexError):
        return 0


class _SeedAbort(Exception):
    """Internal control flow: abort the flow with a printable detail."""


class _SeedFlow:
    """One live seed run (injectable ``run``/``http_get``/``sleep``/``now``).

    Phases raise :class:`_SeedAbort`; :meth:`execute` converts to a
    :class:`SeedResult`. Keeps per-phase complexity reviewable and never
    logs the password.
    """

    def __init__(
        self,
        plan: SeedPlan,
        *,
        run: RunFn,
        http_get: HttpGetFn,
        sleep: SleepFn,
        now: Callable[[], float],
    ) -> None:
        self.plan = plan
        self.run = run
        self.http_get = http_get
        self.sleep = sleep
        self.now = now
        self.password = resolve_delivery_password(plan.delivery_password)
        self.curl_input = authed_curl_input(plan.delivery_user, self.password)
        self.attempts = 0
        self.restarted = False
        self.staging = plan.staging_dir or (Path.cwd() / "tmp" / "qa-seed-widget-fixtures")
        self.users_remote = container_users_path(plan.install_root)
        self.svc = feeds_service_origin(plan.https_port)
        self.indexer = indexer_service_origin(plan.https_port)
        self.put_body_remote = str(CONTAINER_STAGE_DIR / "put-body.txt")
        self.remote_payloads: Dict[str, str] = {}

    def execute(self) -> SeedResult:
        """Run every phase; always leave the cell tidy."""
        try:
            self._provision_password()
            self._stage_payloads()
            self._put_descriptor()
            self._seed_rows()
        except _SeedAbort as abort:
            self._cleanup()
            return SeedResult(
                ok=False, detail=str(abort),
                attempts=self.attempts, restarted_tomcat=self.restarted)
        self._cleanup()
        return self._verify()

    def _cleanup(self) -> None:
        # Best-effort removal of the staged payloads (keeps the cell tidy).
        self.run(
            exec_argv(self.plan.container, "rm", "-rf", str(CONTAINER_STAGE_DIR)),
            timeout=60,
        )

    def _authed(self, method: str, url: str,
                payload: Optional[str] = None,
                body_remote: Optional[str] = None) -> int:
        rc, out, _err = self.run(
            seed_curl_argv(self.plan.container, method, url, payload, body_remote),
            input=self.curl_input, timeout=120)
        if rc != 0:
            return 0
        return _parse_http_code(out)

    def _cell_file_text(self, remote: str, limit: int = 500) -> str:
        rc, out, _err = self.run(exec_argv(self.plan.container, "cat", remote), timeout=60)
        if rc != 0:
            return ""
        return out.strip().replace("\n", " ")[:limit]

    def _provision_password(self) -> None:
        # 1. Copy the realm file out, set the SHA digest, copy back.
        plan = self.plan
        staging = self.staging
        staging.mkdir(parents=True, exist_ok=True)
        local_users = staging / "tomcat-users.xml"
        rc, _out, err = self.run(
            cp_from_argv(plan.container, self.users_remote, local_users), timeout=60)
        if rc != 0:
            raise _SeedAbort(
                f"could not read cell {self.users_remote}: {err.strip()[-300:]}")
        try:
            xml_text = local_users.read_text(encoding="utf-8")
        except OSError as exc:
            raise _SeedAbort(f"could not read staged users file: {exc}") from exc
        try:
            rewritten = tomcat_users_with_password(
                xml_text, plan.delivery_user, sha1_hex(self.password))
        except ValueError as exc:
            raise _SeedAbort(str(exc)) from exc
        try:
            local_users.write_text(rewritten, encoding="utf-8")
        except OSError as exc:
            raise _SeedAbort(f"could not stage users file: {exc}") from exc
        # ``docker cp`` into the cell retries via tar pipe (#7185).
        failure = docker_cp_in_with_tar_fallback(
            local_users, plan.container, self.users_remote,
            run=self.run)
        if failure is not None:
            raise _SeedAbort(
                f"could not write cell {self.users_remote}: {failure}")

    def _stage_payloads(self) -> None:
        # 2. Write the seed JSONs locally and copy them into the cell.
        plan = self.plan
        payloads: Dict[str, Dict] = {
            "descriptor.json": feed_descriptor_payload(
                service_url=f"{https_origin(plan.https_port)}"
                            f"/perc-metadata-services/metadata/get"),
        }
        for i, row in enumerate(FEED_ENTRIES):
            payloads[f"entry-{i}.json"] = index_entry_payload(
                path=row["path"], title=row["title"],
                abstract=row["abstract"], site=FEED_SITE)
        self.run(
            exec_argv(plan.container, "mkdir", "-p", str(CONTAINER_STAGE_DIR)),
            timeout=60,
        )
        for fname, payload in payloads.items():
            local = self.staging / fname
            try:
                local.write_text(json.dumps(payload), encoding="utf-8")
            except OSError as exc:
                raise _SeedAbort(f"could not stage {fname}: {exc}") from exc
            remote = str(CONTAINER_STAGE_DIR / fname)
            # ``docker cp`` into the cell retries via tar pipe (#7185).
            failure = docker_cp_in_with_tar_fallback(
                local, plan.container, remote, run=self.run)
            if failure is not None:
                raise _SeedAbort(
                    f"could not stage {fname} in cell: {failure}")
            self.remote_payloads[fname] = remote

    def _restart_tomcat(self) -> None:
        plan = self.plan
        self.run(exec_argv(plan.container, "bash",
                           f"{plan.install_root.rstrip('/')}/TomcatShutdown.sh"),
                 timeout=180)
        self.sleep(10)
        self.run(exec_argv(plan.container, "bash",
                           f"{plan.install_root.rstrip('/')}/TomcatStartup.sh"),
                 timeout=180)
        self.restarted = True

    def _put_descriptor(self) -> None:
        # 3. PUT the descriptor (retry: the editable UserDatabase reloads
        # the rewritten file asynchronously; a Tomcat restart is the fallback).
        plan = self.plan
        deadline = self.now() + plan.auth_poll_total
        restart_at = self.now() + plan.auth_poll_before_restart
        last_code = 0
        while True:
            self.attempts += 1
            last_code = self._authed(
                "PUT", f"{self.svc}/descriptors",
                self.remote_payloads["descriptor.json"], self.put_body_remote)
            if 200 <= last_code < 300:
                return
            if last_code == 302:
                raise _SeedAbort(
                    "descriptor PUT answered 302 over container-local HTTPS — "
                    "the cell HTTPS connector is misconfigured (expected 200/401)")
            if last_code >= 500:
                # Deterministic server errors (e.g. a DTO mapping
                # regression) never heal by retrying: surface the
                # server's snippet and stop.
                snippet = self._cell_file_text(self.put_body_remote)
                if "Cannot construct instance" in snippet:
                    raise _SeedAbort(
                        f"descriptor PUT rejected by the server: {snippet} "
                        f"(DTO mapping — fix the server type, then re-seed)")
            if self.now() >= deadline:
                break
            if last_code == 401 and not self.restarted and self.now() >= restart_at:
                self._restart_tomcat()
            self.sleep(SEED_RETRY_PAUSE_SECONDS)
        hint = ("deliverymanager credential did not take on the cell"
                if last_code == 401
                else "see the cell feeds.log for the server error")
        raise _SeedAbort(
            f"descriptor PUT never succeeded (last HTTP {last_code} "
            f"after {self.attempts} attempts) — {hint}")

    def _seed_rows(self) -> None:
        # 4. Index rows: delete-then-post per fixture path. The staged
        # payloads must still be in the cell here — cleanup runs only
        # after the POSTs (an early rm makes curl post empty bodies,
        # which the services accept with 204 while persisting nothing).
        # Entry URLs keep the page path's leading slash (double slash):
        # single-slash deletes match nothing while answering 204.
        for i, row in enumerate(FEED_ENTRIES):
            self._authed("DELETE", entry_url(self.indexer, row["path"]))
            code = self._authed("POST", entry_url(self.indexer, row["path"]),
                                self.remote_payloads[f"entry-{i}.json"])
            if not 200 <= code < 300:
                raise _SeedAbort(
                    f"index seeding '{row['path']}' answered HTTP {code}")

    def _feed_titles(self) -> List[str]:
        return [FEED_TITLE, *[r["title"] for r in FEED_ENTRIES],
                *[r["abstract"] for r in FEED_ENTRIES]]

    def _verify(self) -> SeedResult:
        # 5. Host-side verify: the feed must serve the entries over HTTP.
        plan = self.plan
        if not plan.dts_http_base:
            return SeedResult(ok=False, attempts=self.attempts,
                              restarted_tomcat=self.restarted,
                              detail="seeded but no dts_http_base to verify against")
        feed_url = feed_url_for(plan.dts_http_base)
        try:
            status, body = self.http_get(feed_url)
        except Exception as exc:  # noqa: BLE001 — transport failure is a seed failure
            return SeedResult(ok=False, attempts=self.attempts,
                              restarted_tomcat=self.restarted,
                              detail=f"feed verify GET threw: {exc}")
        missing = [t for t in self._feed_titles() if t not in body]
        if status != 200 or missing:
            return SeedResult(
                ok=False, attempts=self.attempts, restarted_tomcat=self.restarted,
                feed_url=feed_url,
                detail=f"feed verify GET {feed_url} answered HTTP {status} "
                       f"missing={missing}")
        return SeedResult(ok=True, attempts=self.attempts,
                          restarted_tomcat=self.restarted,
                          feed_url=feed_url,
                          detail=f"feed serves {len(FEED_ENTRIES)} fixture entries")


def run_seed_feed_flow(
    plan: SeedPlan,
    *,
    run: RunFn = _default_run,
    http_get: HttpGetFn = _default_http_get,
    sleep: SleepFn = time.sleep,
    now: Callable[[], float] = time.monotonic,
) -> SeedResult:
    """Provision the credential, seed the fixture, verify entries (live).

    ``run``/``http_get``/``sleep``/``now`` are injectable so unit tests
    cover the whole flow without docker. Never logs the password.
    """
    return _SeedFlow(plan, run=run, http_get=http_get, sleep=sleep, now=now).execute()


def describe_plan(plan: SeedPlan) -> str:
    """One-line redacted plan summary (safe for ``--dry-run`` output)."""
    https = https_origin(plan.https_port)
    return (
        f"container={plan.container} users={container_users_path(plan.install_root)} "
        f"user={plan.delivery_user} https={https} "
        f"feed={FEED_SITE}/{FEED_NAME} entries={len(FEED_ENTRIES)}"
    )


def resolve_membership_password(explicit: Optional[str]) -> str:
    """Fixture account password (never committed, never printed).

    Precedence: explicit flag, then the ``DTS_MEMBERSHIP_PASSWORD`` env
    var, then a fresh random value per seed. A random value still seeds a
    usable account, but only the operator-chosen value can be replayed
    into the aggregate run (``DTS_FIXTURE_PASSWORD``) — without it the
    membership case keeps its named skip instead of failing. Use a
    probe-style ``Qa-<digits>!x9`` value: the service registers other
    shapes with SUCCESS but never honors them at login (#7420).
    """
    if explicit:
        return explicit
    from_env = os.environ.get(MEMBERSHIP_PASSWORD_ENV, "")
    if from_env:
        return from_env
    return f"Qa-{secrets.randbelow(10 ** 10):010d}!x9"


HttpPostFn = Callable[..., Tuple[int, str, Dict[str, str]]]
HttpsGetBasicFn = Callable[[str, str, str], Tuple[int, str]]


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    """Keep 3xx answers observable (forms collect confirms via 302)."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def _default_http_post(
    url: str,
    *,
    json_body: Optional[Dict] = None,
    form_body: Optional[Dict] = None,
    headers: Optional[Dict[str, str]] = None,
    timeout: int = 60,
) -> Tuple[int, str, Dict[str, str]]:
    """Host-side POST: JSON or form-encoded, redirects NOT followed.

    Returns ``(status, body_text, headers)``; transport errors raise
    (callers convert to :class:`_SeedAbort`). The forms collect answers
    302 to the success page, so following redirects would mask the
    confirmation signal — callers assert the 302 + Location themselves.
    """
    data: Optional[bytes] = None
    send_headers = dict(headers or {})
    if json_body is not None:
        data = json.dumps(json_body).encode("utf-8")
        send_headers.setdefault("Content-Type", "application/json")
    elif form_body is not None:
        data = urllib.parse.urlencode(form_body).encode("utf-8")
        send_headers.setdefault("Content-Type", "application/x-www-form-urlencoded")
    req = urllib.request.Request(url, data=data or b"",
                                 headers=send_headers, method="POST")
    opener = urllib.request.build_opener(_NoRedirect)
    try:
        with opener.open(req, timeout=timeout) as resp:
            return (
                resp.status,
                resp.read().decode("utf-8", "replace"),
                dict(resp.headers.items()),
            )
    except urllib.error.HTTPError as err:
        try:
            body = err.read().decode("utf-8", "replace")
        except Exception:  # noqa: BLE001 — best-effort body on error pages
            body = ""
        return err.code, body, dict(err.headers.items())


def _default_https_get_basic(url: str, user: str, password: str,
                             timeout: int = 60) -> Tuple[int, str]:
    """Host-side GET over the cell HTTPS origin with BASIC auth.

    The cell TLS identity is shipped/self-signed, so the context skips
    verification (QA cell only — same trust posture as the Playwright
    ``ignoreHTTPSErrors`` writer contexts, #6375). Transport errors
    raise; callers convert to :class:`_SeedAbort`.
    """
    ctx = __import__("ssl")._create_unverified_context()
    token = __import__("base64").b64encode(
        f"{user}:{password}".encode("utf-8")).decode("ascii")
    req = urllib.request.Request(url, headers={"Authorization": f"Basic {token}"})
    try:
        with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
            return resp.status, resp.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as err:
        try:
            body = err.read().decode("utf-8", "replace")
        except Exception:  # noqa: BLE001 — best-effort body on error pages
            body = ""
        return err.code, body


def _parse_json_object(body: str) -> Optional[Dict]:
    try:
        parsed = json.loads(body)
    except (ValueError, TypeError):
        return None
    return parsed if isinstance(parsed, dict) else None


class _InteractionSeedFlow:
    """Seed the US3 aggregate interaction fixtures (#7420).

    Runs after :class:`_SeedFlow` inside the same
    ``qa-seed-widget-fixtures`` invocation (the delivery credential it
    needs for the feed descriptor + index rows is provisioned there).
    Open widget paths (poll vote, form submit, member register) ride
    plain host-side HTTP; only the descriptor + index rows ride the
    in-cell authed curls. ``http_post``/``http_get``/``https_get_basic``
    are injectable so unit tests cover the flow without a cell. Never
    logs either password.
    """

    def __init__(
        self,
        plan: SeedPlan,
        *,
        run: RunFn,
        http_post: HttpPostFn,
        http_get: HttpGetFn,
        https_get_basic: HttpsGetBasicFn,
        sleep: SleepFn,
        now: Callable[[], float],
    ) -> None:
        self.plan = plan
        self.member_password = resolve_membership_password(plan.membership_password)
        self.delivery_password = resolve_delivery_password(plan.delivery_password)
        self.curl_input = authed_curl_input(plan.delivery_user, self.delivery_password)
        self.run = run
        self.http_post = http_post
        self.http_get = http_get
        self.https_get_basic = https_get_basic
        self.sleep = sleep
        self.now = now
        self.staging = plan.staging_dir or (Path.cwd() / "tmp" / "qa-seed-widget-fixtures")
        self.svc = feeds_service_origin(plan.https_port)
        self.indexer = indexer_service_origin(plan.https_port)
        self.membership_admin = (
            f"{https_origin(plan.https_port)}/perc-membership-services")
        # Host-visible HTTPS origin for the deliverymanager-gated forms
        # verify: the in-cell origin is only right when Docker publishes
        # the same port on the host (the default). The driver resolves the
        # real published origin into ``plan.dts_https_base`` (#7420).
        self.https_base = plan.dts_https_base or https_origin(plan.https_port)
        self.base = (plan.dts_http_base or "").rstrip("/")
        self.polls = f"{self.base}/perc-polls-services/polls"
        self.forms = f"{self.base}/perc-form-processor/forms"
        self.membership = f"{self.base}/perc-membership-services/membership"
        self.put_body_remote = str(CONTAINER_STAGE_DIR / "interaction-put-body.txt")
        self.remote_payloads: Dict[str, str] = {}

    def execute(self) -> SeedResult:
        """Run every phase; always leave the cell tidy."""
        try:
            self._seed_open_services()
            self._stage_interaction_payloads()
            self._put_interaction_descriptor()
            self._seed_interaction_rows()
        except _SeedAbort as abort:
            self._cleanup()
            return SeedResult(ok=False, detail=str(abort))
        self._cleanup()
        return self._verify_interaction()

    def _cleanup(self) -> None:
        self.run(
            exec_argv(self.plan.container, "rm", "-rf", str(CONTAINER_STAGE_DIR)),
            timeout=60,
        )

    def _post(self, url: str, **kwargs) -> Tuple[int, str, Dict[str, str]]:
        try:
            return self.http_post(url, **kwargs)
        except Exception as exc:  # noqa: BLE001 — transport failure is a seed failure
            raise _SeedAbort(f"POST {url} unreachable: {exc}") from exc

    def _seed_open_services(self) -> None:
        # 1. Polls: voting on a new question creates the poll (PSPollsService#savePoll).
        status, body, _headers = self._post(
            f"{self.polls}/save",
            json_body={
                "pollName": INTERACTION_POLL_NAME,
                "pollQuestion": INTERACTION_POLL_QUESTION,
                "pollSubmits": {INTERACTION_POLL_CHOICES[0]: True},
                "restrictBySession": False,
            },
        )
        saved = _parse_json_object(body)
        if status != 200 or not saved or saved.get("status") != "SUCCESS":
            raise _SeedAbort(
                f"polls seed vote for '{INTERACTION_POLL_NAME}' answered HTTP {status} "
                f"status={(saved or {}).get('status')}"
            )
        # 2. Forms: submitting to a new form name creates it; the service
        # confirms with a 302 to the success page (deep-matrix shape:
        # perc_formName + perc_hostUrl, not bare formName).
        status, _body, headers = self._post(
            f"{self.forms}/form/collect",
            form_body={
                "action": "submit",
                "perc_formName": INTERACTION_FORM_NAME,
                "perc_hostUrl": self.base,
                INTERACTION_FORM_FIELD: INTERACTION_FORM_MARKER,
            },
        )
        location = headers.get("Location", "") or headers.get("location", "")
        if status != 302 or not location.endswith("/success.html"):
            raise _SeedAbort(
                f"forms seed submit for '{INTERACTION_FORM_NAME}' answered HTTP {status} "
                f"location={location[:120]} (expected 302 to success.html)"
            )
        # 3. Membership: open registration creates the fixture account. A
        # re-run meets MEMBER_EXISTS — still fine, the verify login proves it.
        # Best-effort admin delete first: a previous seed with an unusable
        # password shape (the service only honors probe-style
        # ``Qa-<digits>!x9`` credentials at login) would otherwise wedge the
        # fixture address behind MEMBER_EXISTS forever. The admin path is
        # deliverymanager-gated + CONFIDENTIAL, so this rides the in-cell
        # HTTPS origin — plain HTTP only sees its 302.
        self._authed(
            "DELETE",
            f"{self.membership_admin}/membership/admin/account/{INTERACTION_MEMBER_EMAIL}")
        status, body, _headers = self._post(
            f"{self.membership}/user",
            json_body={
                "email": INTERACTION_MEMBER_EMAIL,
                "password": self.member_password,
                "confirmationRequired": False,
            },
        )
        created = _parse_json_object(body)
        created_status = (created or {}).get("status")
        if status != 200 or created_status not in ("SUCCESS", "MEMBER_EXISTS"):
            raise _SeedAbort(
                f"membership seed register for '{INTERACTION_MEMBER_EMAIL}' answered "
                f"HTTP {status} status={created_status}"
            )

    def _stage_interaction_payloads(self) -> None:
        # 4. Write the interaction descriptor + index rows and copy them in.
        plan = self.plan
        payloads: Dict[str, Dict] = {
            "interaction-descriptor.json": feed_descriptor_payload(
                site=INTERACTION_FEED_SITE,
                name=INTERACTION_FEED_NAME,
                title=INTERACTION_FEED_TITLE,
                description=INTERACTION_FEED_DESCRIPTION,
                link=INTERACTION_FEED_LINK,
                service_url=f"{https_origin(plan.https_port)}"
                            f"/perc-metadata-services/metadata/get",
            ),
        }
        for i, row in enumerate(INTERACTION_FEED_ENTRIES):
            payloads[f"interaction-entry-{i}.json"] = index_entry_payload(
                path=row["path"], title=row["title"],
                abstract=row["abstract"], site=INTERACTION_FEED_SITE)
        self.run(
            exec_argv(plan.container, "mkdir", "-p", str(CONTAINER_STAGE_DIR)),
            timeout=60,
        )
        for fname, payload in payloads.items():
            local = self.staging / fname
            try:
                self.staging.mkdir(parents=True, exist_ok=True)
                local.write_text(json.dumps(payload), encoding="utf-8")
            except OSError as exc:
                raise _SeedAbort(f"could not stage {fname}: {exc}") from exc
            remote = str(CONTAINER_STAGE_DIR / fname)
            failure = docker_cp_in_with_tar_fallback(
                local, plan.container, remote, run=self.run)
            if failure is not None:
                raise _SeedAbort(f"could not stage {fname} in cell: {failure}")
            self.remote_payloads[fname] = remote

    def _authed(self, method: str, url: str,
                payload: Optional[str] = None) -> int:
        rc, out, _err = self.run(
            seed_curl_argv(self.plan.container, method, url, payload,
                           self.put_body_remote),
            input=self.curl_input, timeout=120)
        if rc != 0:
            return 0
        return _parse_http_code(out)

    def _put_interaction_descriptor(self) -> None:
        # 5. PUT the interaction descriptor (merge — never wipes siblings).
        last_code = 0
        for _attempt in range(3):
            last_code = self._authed(
                "PUT", f"{self.svc}/descriptors",
                self.remote_payloads["interaction-descriptor.json"])
            if 200 <= last_code < 300:
                return
            self.sleep(SEED_RETRY_PAUSE_SECONDS)
        raise _SeedAbort(
            f"interaction descriptor PUT never succeeded (last HTTP {last_code}) — "
            "see the cell feeds.log for the server error")

    def _seed_interaction_rows(self) -> None:
        # 6. Index rows: delete-then-post per fixture path (double-slash
        # entry URLs — the single-slash form deletes nothing, #6557).
        for i, row in enumerate(INTERACTION_FEED_ENTRIES):
            self._authed("DELETE", entry_url(self.indexer, row["path"]))
            code = self._authed(
                "POST", entry_url(self.indexer, row["path"]),
                self.remote_payloads[f"interaction-entry-{i}.json"])
            if not 200 <= code < 300:
                raise _SeedAbort(
                    f"interaction index seeding '{row['path']}' answered HTTP {code}")

    def _verify_interaction(self) -> SeedResult:
        # 7. Host-side verify mirroring the aggregate assertions.
        if not self.base:
            return SeedResult(ok=False, detail="seeded but no dts_http_base to verify against")
        for check in (
            self._verify_interaction_poll,
            self._verify_interaction_feed,
            self._verify_interaction_metadata,
            self._verify_interaction_forms,
            self._verify_interaction_membership,
        ):
            detail = check()
            if detail is not None:
                return SeedResult(ok=False, detail=detail)
        return SeedResult(
            ok=True,
            feed_url=feed_url_for(self.base, site=INTERACTION_FEED_SITE,
                                  name=INTERACTION_FEED_NAME),
            detail=f"interaction fixtures green: poll+form+feed+metadata+member "
                   f"({INTERACTION_MEMBER_EMAIL})")

    def _verify_interaction_poll(self) -> Optional[str]:
        try:
            status, body = self.http_get(
                f"{self.polls}/{INTERACTION_POLL_NAME}",
                headers={"Accept": "application/json"})
        except Exception as exc:  # noqa: BLE001 — transport failure is a seed failure
            return f"interaction poll verify GET threw: {exc}"
        poll = _parse_json_object(body)
        if status != 200 or not poll or poll.get("status") != "SUCCESS":
            return (f"interaction poll '{INTERACTION_POLL_NAME}' verify answered "
                    f"HTTP {status} status={(poll or {}).get('status')}")
        return None

    def _verify_interaction_feed(self) -> Optional[str]:
        feed_url = feed_url_for(self.base, site=INTERACTION_FEED_SITE,
                                name=INTERACTION_FEED_NAME)
        try:
            status, body = self.http_get(feed_url)
        except Exception as exc:  # noqa: BLE001 — transport failure is a seed failure
            return f"interaction feed verify GET threw: {exc}"
        if status != 200 or "<item" not in body:
            return (f"interaction feed {feed_url} verify answered HTTP {status} "
                    "without entries")
        return None

    def _verify_interaction_metadata(self) -> Optional[str]:
        try:
            status, body, _headers = self._post(
                f"{self.base}/perc-metadata-services/metadata/get",
                json_body={"criteria": [f"site = '{INTERACTION_FEED_SITE}'"],
                           "maxResults": 5, "startIndex": 0},
            )
        except _SeedAbort as abort:
            return f"interaction metadata verify: {abort}"
        indexed = _parse_json_object(body)
        rows = (indexed or {}).get("results") or []
        if status != 200 or not rows:
            return (f"interaction metadata query verify answered HTTP {status} "
                    f"rows={len(rows)}")
        return None

    def _verify_interaction_forms(self) -> Optional[str]:
        try:
            code, summaries = self.https_get_basic(
                f"{self.https_base}/perc-form-processor/forms/form/cms/{INTERACTION_FORM_NAME}",
                self.plan.delivery_user, self.delivery_password)
        except Exception as exc:  # noqa: BLE001 — transport failure is a seed failure
            return f"interaction forms verify GET threw: {exc}"
        if not 200 <= code < 300 or INTERACTION_FORM_NAME not in summaries:
            return (f"interaction form '{INTERACTION_FORM_NAME}' summaries verify answered "
                    f"HTTP {code} (error pages can echo the name — status gates first)")
        return None

    def _verify_interaction_membership(self) -> Optional[str]:
        try:
            status, body, _headers = self._post(
                f"{self.membership}/login",
                json_body={"email": INTERACTION_MEMBER_EMAIL,
                           "password": self.member_password})
        except _SeedAbort as abort:
            return f"interaction membership login: {abort}"
        logged = _parse_json_object(body)
        session = (logged or {}).get("sessionId") or ""
        if status != 200 or not logged or logged.get("status") != "SUCCESS" or not session:
            return (f"interaction membership login verify answered HTTP {status} "
                    f"status={(logged or {}).get('status')}")
        try:
            status, body, _headers = self._post(
                f"{self.membership}/session", json_body={"sessionId": session})
        except _SeedAbort as abort:
            return f"interaction membership session: {abort}"
        if status != 200 or INTERACTION_MEMBER_EMAIL not in body:
            return ("interaction membership session lookup did not resolve "
                    f"the fixture account (HTTP {status})")
        try:
            self._post(f"{self.membership}/logout", json_body={"sessionId": session})
        except _SeedAbort:
            pass
        return None


def run_seed_interaction_flow(
    plan: SeedPlan,
    *,
    run: RunFn = _default_run,
    http_post: HttpPostFn = _default_http_post,
    http_get: HttpGetFn = _default_http_get,
    https_get_basic: HttpsGetBasicFn = _default_https_get_basic,
    sleep: SleepFn = time.sleep,
    now: Callable[[], float] = time.monotonic,
) -> SeedResult:
    """Seed the US3 aggregate interaction fixtures + verify (live).

    ``run``/``http_post``/``http_get``/``https_get_basic``/``sleep``/``now``
    are injectable so unit tests cover the whole flow without docker or a
    cell. Never logs either password.
    """
    return _InteractionSeedFlow(
        plan, run=run, http_post=http_post, http_get=http_get,
        https_get_basic=https_get_basic, sleep=sleep, now=now).execute()


def describe_interaction_plan(plan: SeedPlan) -> str:
    """One-line redacted interaction plan (safe for ``--dry-run`` output)."""
    return (
        f"interaction poll={INTERACTION_POLL_NAME} form={INTERACTION_FORM_NAME} "
        f"feed={INTERACTION_FEED_SITE}/{INTERACTION_FEED_NAME} "
        f"entries={len(INTERACTION_FEED_ENTRIES)} member={INTERACTION_MEMBER_EMAIL}"
    )
