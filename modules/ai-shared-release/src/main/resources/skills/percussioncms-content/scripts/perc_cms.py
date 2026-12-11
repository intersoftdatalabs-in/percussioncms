#!/usr/bin/env python3
"""CLI helper for inspecting, updating, approving, and publishing Percussion CMS content via /Rhythmyx/rest."""

import argparse
import base64
import difflib
import getpass
import json
import mimetypes
import netrc
import os
import shlex
import ssl
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from pathlib import Path


DEFAULT_BACKUP_DIR = str(Path(tempfile.gettempdir()) / "perc-cms-backups")


def load_profile(profile_name):
    """Load KEY=VALUE pairs from ~/.config/percussion-cms/<profile>.env."""
    profile_path = Path.home() / ".config" / "percussion-cms" / f"{profile_name}.env"
    if not profile_path.is_file():
        raise SystemExit(f"Profile not found: {profile_path}")
    values = {}
    for raw_line in profile_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        if "=" not in line:
            continue
        key, val = line.split("=", 1)
        key = key.strip()
        val = val.strip().strip('"').strip("'")
        values[key] = val
    return values


def normalize_rest_base(url):
    """Normalize base URL so both .../Rhythmyx and .../Rhythmyx/rest work."""
    base = url.strip().rstrip("/")
    if not base.endswith("/rest"):
        base = f"{base}/rest"
    return base


def encode_rest_path(path):
    """URL-encode each segment of a CMS path while preserving '/' separators."""
    cleaned = path.strip().lstrip("/")
    return "/".join(urllib.parse.quote(seg, safe="") for seg in cleaned.split("/") if seg)


class PercClient:
    """Minimal standard-library HTTP client for Percussion CMS REST API."""

    def __init__(self, base_url, username, password, insecure=False, backup_dir=DEFAULT_BACKUP_DIR):
        self.base_url = normalize_rest_base(base_url)
        self.rhythmyx_root = self.base_url[:-5] if self.base_url.endswith("/rest") else self.base_url
        self.username = username
        self.password = password
        self.backup_dir = Path(backup_dir)
        self.ssl_ctx = None
        if insecure:
            self.ssl_ctx = ssl.create_default_context()
            self.ssl_ctx.check_hostname = False
            self.ssl_ctx.verify_mode = ssl.CERT_NONE

    def _auth_header(self):
        token = base64.b64encode(f"{self.username}:{self.password}".encode("utf-8")).decode("ascii")
        return f"Basic {token}"

    def _open_json_request(self, method, url, data=None, headers=None, expect_json=True):
        req_headers = {
            "Authorization": self._auth_header(),
            "RX_USEBASICAUTH": "true",
            "Accept": "application/json",
        }
        if headers:
            req_headers.update(headers)
        body = None
        if data is not None:
            if isinstance(data, (dict, list)):
                body = json.dumps(data).encode("utf-8")
                req_headers.setdefault("Content-Type", "application/json")
            elif isinstance(data, bytes):
                body = data
            else:
                body = str(data).encode("utf-8")
        req = urllib.request.Request(url, data=body, headers=req_headers, method=method)
        try:
            with urllib.request.urlopen(req, context=self.ssl_ctx, timeout=60) as resp:
                raw = resp.read()
                if not expect_json:
                    return raw
                if not raw:
                    return None
                return json.loads(raw.decode("utf-8"))
        except urllib.error.HTTPError as exc:
            err_body = exc.read().decode("utf-8", errors="replace")
            raise SystemExit(f"HTTP {exc.code} {exc.reason} for {method} {url}\n{err_body}") from exc
        except urllib.error.URLError as exc:
            raise SystemExit(f"Connection error for {method} {url}: {exc.reason}") from exc

    def request(self, method, endpoint, data=None, headers=None, expect_json=True):
        url = f"{self.base_url}/{endpoint.lstrip('/')}"
        return self._open_json_request(method, url, data=data, headers=headers, expect_json=expect_json)

    def service_request(self, method, service_path, data=None, headers=None, expect_json=True):
        url = f"{self.rhythmyx_root}/services/{service_path.lstrip('/')}"
        return self._open_json_request(method, url, data=data, headers=headers, expect_json=expect_json)

    def try_get(self, endpoint):
        """GET an endpoint, returning None on HTTP 404."""
        url = f"{self.base_url}/{endpoint.lstrip('/')}"
        req = urllib.request.Request(
            url,
            headers={
                "Authorization": self._auth_header(),
                "RX_USEBASICAUTH": "true",
                "Accept": "application/json",
            },
            method="GET",
        )
        try:
            with urllib.request.urlopen(req, context=self.ssl_ctx, timeout=60) as resp:
                raw = resp.read()
                return json.loads(raw.decode("utf-8")) if raw else None
        except urllib.error.HTTPError as exc:
            if exc.code == 404:
                return None
            err_body = exc.read().decode("utf-8", errors="replace")
            raise SystemExit(f"HTTP {exc.code} {exc.reason} for GET {url}\n{err_body}") from exc

    def save_backup(self, kind, item_path, payload):
        self.backup_dir.mkdir(parents=True, exist_ok=True)
        safe_name = item_path.strip("/").replace("/", "__")
        stamp = time.strftime("%Y%m%d-%H%M%S")
        backup_file = self.backup_dir / f"{stamp}_{kind}_{safe_name}.json"
        backup_file.write_text(json.dumps(payload, indent=2), encoding="utf-8")
        return backup_file


def unwrap_root(obj, key):
    """Unwrap Jackson root-wrapped DTOs (e.g. {'Page': {...}}) when present."""
    if isinstance(obj, dict) and key in obj and isinstance(obj[key], dict):
        return obj[key], True
    return obj, False


def wrap_root(inner, key, was_wrapped):
    """Re-wrap DTO in its root key if the server response used root wrapping."""
    return {key: inner} if was_wrapped else inner


def warn_if_checked_out(item, current_user):
    wf = item.get("workflow") or {}
    if wf.get("checkedOut"):
        owner = wf.get("checkedOutUser") or "unknown"
        if owner != current_user:
            print(
                f"WARNING: Item is currently checked out by '{owner}' (current user: '{current_user}').",
                file=sys.stderr,
            )


def print_text_diff(label, old_text, new_text):
    old_lines = (old_text or "").splitlines(keepends=True)
    new_lines = (new_text or "").splitlines(keepends=True)
    diff = list(
        difflib.unified_diff(
            old_lines,
            new_lines,
            fromfile=f"{label} (before)",
            tofile=f"{label} (after)",
        )
    )
    if not diff:
        print(f"No changes in {label}.")
        return False
    sys.stdout.writelines(diff)
    if not diff[-1].endswith("\n"):
        print()
    return True


def print_json_diff(label, old_obj, new_obj):
    old_str = json.dumps(old_obj, indent=2, sort_keys=True)
    new_str = json.dumps(new_obj, indent=2, sort_keys=True)
    return print_text_diff(label, old_str, new_str)


def cmd_sites(client, _args):
    res = client.request("GET", "sites/")
    print(json.dumps(res, indent=2))


def cmd_folder_get(client, args):
    res = client.request("GET", f"folders/by-path/{encode_rest_path(args.path)}")
    print(json.dumps(res, indent=2))


def cmd_page_get(client, args):
    page = client.request("GET", f"pages/by-path/{encode_rest_path(args.path)}")
    rendered = json.dumps(page, indent=2)
    if args.out:
        Path(args.out).write_text(rendered + "\n", encoding="utf-8")
        print(f"Saved page JSON to {args.out}")
    else:
        print(rendered)


def cmd_page_inspect(client, args):
    raw_page = client.request("GET", f"pages/by-path/{encode_rest_path(args.path)}")
    page, _ = unwrap_root(raw_page, "Page")
    wf = page.get("workflow") or {}
    seo = page.get("seo") or {}
    code = page.get("code") or {}
    print(f"ID:           {page.get('id')}")
    print(f"Site / Path:  {page.get('siteName')} / {page.get('folderPath')} / {page.get('name')}")
    print(f"Display Name: {page.get('displayName')}")
    print(f"Template:     {page.get('templateName')}")
    print(
        f"Workflow:     {wf.get('name')} | state={wf.get('state')} "
        f"| checkedOut={wf.get('checkedOut')} | user={wf.get('checkedOutUser')}"
    )
    print(
        f"SEO:          browserTitle={seo.get('browserTitle')!r} "
        f"| hideSearch={seo.get('hideSearch')} "
        f"| metaDescription={seo.get('metaDescription')!r}"
    )
    print(
        f"Code lengths: head={len(code.get('head') or '')} "
        f"afterStart={len(code.get('afterStart') or '')} "
        f"beforeClose={len(code.get('beforeClose') or '')}"
    )
    print("Regions & Widgets:")
    for region in page.get("body") or []:
        r_name = region.get("name")
        r_type = region.get("type")
        r_edit = region.get("editable")
        print(f"  - Region: {r_name} (type={r_type}, editable={r_edit})")
        for widget in region.get("widgets") or []:
            w_id = widget.get("id")
            w_name = widget.get("name")
            w_type = widget.get("type")
            w_scope = widget.get("scope")
            w_edit = widget.get("editable")
            print(f"      * Widget: id={w_id} name={w_name!r} type={w_type} scope={w_scope} editable={w_edit}")
            asset = widget.get("asset") or {}
            for field in asset.get("fields") or []:
                f_name = field.get("name")
                f_val = str(field.get("value") or "")
                preview = f_val.replace("\n", " ")[:90]
                if len(f_val) > 90:
                    preview += "..."
                print(f"          field[{f_name}] = {preview!r}")


def cmd_page_set_meta(client, args):
    path_enc = encode_rest_path(args.path)
    raw_original = client.request("GET", f"pages/by-path/{path_enc}")
    original, was_wrapped = unwrap_root(raw_original, "Page")
    warn_if_checked_out(original, client.username)
    updated = json.loads(json.dumps(original))

    if args.display_name is not None:
        updated["displayName"] = args.display_name
    if args.summary is not None:
        updated["summary"] = args.summary

    seo = updated.setdefault("seo", {})
    if args.browser_title is not None:
        seo["browserTitle"] = args.browser_title
    if args.meta_description is not None:
        seo["metaDescription"] = args.meta_description
    if args.hide_search is not None:
        seo["hideSearch"] = args.hide_search == "true"

    changed = print_json_diff(args.path, original, updated)
    if args.dry_run or not changed:
        if args.dry_run:
            print("Dry-run: no changes sent to server.")
        return

    backup = client.save_backup("page", args.path, raw_original)
    print(f"Backup saved: {backup}")
    raw_res = client.request("PUT", f"pages/by-path/{path_enc}", data=wrap_root(updated, "Page", was_wrapped))
    res, _ = unwrap_root(raw_res, "Page")
    print(f"Updated page id={res.get('id')} ({res.get('siteName')}/{res.get('folderPath')}/{res.get('name')})")


def cmd_page_set_code(client, args):
    path_enc = encode_rest_path(args.path)
    raw_original = client.request("GET", f"pages/by-path/{path_enc}")
    original, was_wrapped = unwrap_root(raw_original, "Page")
    warn_if_checked_out(original, client.username)
    updated = json.loads(json.dumps(original))
    code = updated.setdefault("code", {})

    if args.head_file:
        code["head"] = Path(args.head_file).read_text(encoding="utf-8")
    if args.after_start_file:
        code["afterStart"] = Path(args.after_start_file).read_text(encoding="utf-8")
    if args.before_close_file:
        code["beforeClose"] = Path(args.before_close_file).read_text(encoding="utf-8")

    changed = False
    for key in ("head", "afterStart", "beforeClose"):
        if (original.get("code") or {}).get(key, "") != code.get(key, ""):
            if print_text_diff(f"{args.path} code.{key}", (original.get("code") or {}).get(key, ""), code.get(key, "")):
                changed = True

    if args.dry_run or not changed:
        if args.dry_run:
            print("Dry-run: no changes sent to server.")
        elif not changed:
            print("No changes in code fields.")
        return

    backup = client.save_backup("page", args.path, raw_original)
    print(f"Backup saved: {backup}")
    raw_res = client.request("PUT", f"pages/by-path/{path_enc}", data=wrap_root(updated, "Page", was_wrapped))
    res, _ = unwrap_root(raw_res, "Page")
    print(f"Updated page code for id={res.get('id')}")


def cmd_page_set_widget(client, args):
    path_enc = encode_rest_path(args.path)
    raw_original = client.request("GET", f"pages/by-path/{path_enc}")
    original, was_wrapped = unwrap_root(raw_original, "Page")
    warn_if_checked_out(original, client.username)
    updated = json.loads(json.dumps(original))

    target_regions = [r for r in (updated.get("body") or []) if r.get("name") == args.region]
    if not target_regions:
        available = [r.get("name") for r in (updated.get("body") or [])]
        raise SystemExit(f"Region '{args.region}' not found. Available regions: {available}")

    matches = []
    for region in target_regions:
        for widget in region.get("widgets") or []:
            if args.widget and str(widget.get("id")) != args.widget and widget.get("name") != args.widget:
                continue
            if args.widget_type and widget.get("type") != args.widget_type:
                continue
            matches.append(widget)

    if len(matches) != 1:
        raise SystemExit(
            f"Expected exactly 1 matching widget in region '{args.region}', found {len(matches)}. "
            "Run 'page inspect' and specify --widget (id or name) and/or --widget-type."
        )

    widget = matches[0]
    asset = widget.setdefault("asset", {})
    fields = asset.setdefault("fields", [])
    new_val = Path(args.value_file).read_text(encoding="utf-8")

    old_val = ""
    found_field = None
    for f in fields:
        if f.get("name") == args.field:
            found_field = f
            old_val = str(f.get("value") or "")
            break

    if found_field is not None:
        found_field["value"] = new_val
    else:
        fields.append({"name": args.field, "value": new_val})

    changed = print_text_diff(f"{args.path} [{args.region}/{widget.get('name') or widget.get('id')}:{args.field}]", old_val, new_val)
    if args.dry_run or not changed:
        if args.dry_run:
            print("Dry-run: no changes sent to server.")
        return

    backup = client.save_backup("page", args.path, raw_original)
    print(f"Backup saved: {backup}")
    raw_res = client.request("PUT", f"pages/by-path/{path_enc}", data=wrap_root(updated, "Page", was_wrapped))
    res, _ = unwrap_root(raw_res, "Page")
    print(f"Updated widget field '{args.field}' on page id={res.get('id')}")


def cmd_page_put(client, args):
    path_enc = encode_rest_path(args.path)
    raw_payload = json.loads(Path(args.json_file).read_text(encoding="utf-8"))
    payload, payload_wrapped = unwrap_root(raw_payload, "Page")
    if args.create:
        payload.pop("id", None)
    raw_existing = client.try_get(f"pages/by-path/{path_enc}")
    existing_wrapped = False
    if raw_existing is not None:
        existing, existing_wrapped = unwrap_root(raw_existing, "Page")
        warn_if_checked_out(existing, client.username)
        changed = print_json_diff(args.path, existing, payload)
        if not changed and not args.dry_run:
            return
    else:
        print(f"Creating new page at {args.path}")

    if args.dry_run:
        print("Dry-run: no changes sent to server.")
        return

    if raw_existing is not None:
        backup = client.save_backup("page", args.path, raw_existing)
        print(f"Backup saved: {backup}")

    send_wrapped = payload_wrapped or existing_wrapped
    raw_res = client.request("PUT", f"pages/by-path/{path_enc}", data=wrap_root(payload, "Page", send_wrapped))
    res, _ = unwrap_root(raw_res, "Page")
    print(f"Saved page id={res.get('id')}")


def cmd_page_approve_folder(client, args):
    res = client.request("POST", f"pages/approve-all/{encode_rest_path(args.folder_path)}")
    print(json.dumps(res, indent=2))


def cmd_page_submit_folder(client, args):
    res = client.request("POST", f"pages/submit-all/{encode_rest_path(args.folder_path)}")
    print(json.dumps(res, indent=2))


def cmd_page_publish(client, args):
    raw_page = client.request("GET", f"pages/by-path/{encode_rest_path(args.path)}")
    page, _ = unwrap_root(raw_page, "Page")
    page_id = page.get("id")
    if not page_id:
        raise SystemExit(f"Could not resolve page id for {args.path}")
    prefix = "sitemanage/publish/page/staging" if args.staging else "sitemanage/publish/page"
    res = client.service_request("GET", f"{prefix}/{urllib.parse.quote(str(page_id), safe='')}")
    print(json.dumps(res, indent=2))


def cmd_asset_get(client, args):
    asset = client.request("GET", f"assets/by-path/{encode_rest_path(args.path)}")
    rendered = json.dumps(asset, indent=2)
    if args.out:
        Path(args.out).write_text(rendered + "\n", encoding="utf-8")
        print(f"Saved asset JSON to {args.out}")
    else:
        print(rendered)


def cmd_asset_put(client, args):
    path_enc = encode_rest_path(args.path)
    raw_payload = json.loads(Path(args.json_file).read_text(encoding="utf-8"))
    payload, payload_wrapped = unwrap_root(raw_payload, "Asset")
    raw_existing = client.try_get(f"assets/by-path/{path_enc}")
    existing_wrapped = False
    if raw_existing is not None:
        existing, existing_wrapped = unwrap_root(raw_existing, "Asset")
        warn_if_checked_out(existing, client.username)
        changed = print_json_diff(args.path, existing, payload)
        if not changed and not args.dry_run:
            return
    if args.dry_run:
        print("Dry-run: no changes sent to server.")
        return
    if raw_existing is not None:
        backup = client.save_backup("asset", args.path, raw_existing)
        print(f"Backup saved: {backup}")
    send_wrapped = payload_wrapped or existing_wrapped
    res = client.request("PUT", f"assets/by-path/{path_enc}", data=wrap_root(payload, "Asset", send_wrapped))
    print(json.dumps(res, indent=2))


def cmd_asset_upload(client, args):
    local_file = Path(args.file)
    if not local_file.is_file():
        raise SystemExit(f"File not found: {local_file}")
    boundary = f"----PercCmsBoundary{uuid.uuid4().hex}"
    mime_type = mimetypes.guess_type(local_file.name)[0] or "application/octet-stream"
    file_bytes = local_file.read_bytes()
    body = (
        f"--{boundary}\r\n"
        f'Content-Disposition: form-data; name="file"; filename="{local_file.name}"\r\n'
        f"Content-Type: {mime_type}\r\n\r\n"
    ).encode("utf-8") + file_bytes + f"\r\n--{boundary}--\r\n".encode("utf-8")

    force = "true" if args.force_checkout else "false"
    endpoint = f"assets/binary/{encode_rest_path(args.path)}/{force}"
    if args.asset_type:
        endpoint += f"?assetType={urllib.parse.quote(args.asset_type)}"
    res = client.request(
        "POST",
        endpoint,
        data=body,
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
    )
    print(json.dumps(res, indent=2))


def cmd_edition_publish(client, args):
    res = client.request("POST", f"editions/{urllib.parse.quote(args.edition_id)}/publish", data={})
    print(json.dumps(res, indent=2))


def build_parser():
    parser = argparse.ArgumentParser(description="Percussion CMS REST API helper")
    parser.add_argument("--profile", help="Profile name in ~/.config/percussion-cms/<name>.env")
    parser.add_argument("--url", help="Base CMS URL (e.g. https://host:8443/Rhythmyx)")
    parser.add_argument("--user", help="CMS username (password read from PERC_CMS_PASS)")
    parser.add_argument("--insecure", action="store_true", help="Skip TLS verification (dev only)")
    parser.add_argument("--backup-dir", default=DEFAULT_BACKUP_DIR, help="Directory for pre-write JSON backups")

    sub = parser.add_subparsers(dest="resource", required=True)

    p_sites = sub.add_parser("sites", help="List all sites")
    p_sites.set_defaults(func=cmd_sites)

    p_folder = sub.add_parser("folder", help="Folder operations")
    folder_sub = p_folder.add_subparsers(dest="action", required=True)
    p_fget = folder_sub.add_parser("get", help="Get folder metadata by path")
    p_fget.add_argument("path", help="Folder path, e.g. MySite/FolderA")
    p_fget.set_defaults(func=cmd_folder_get)

    p_page = sub.add_parser("page", help="Page operations")
    page_sub = p_page.add_subparsers(dest="action", required=True)

    p_pget = page_sub.add_parser("get", help="Get full page JSON")
    p_pget.add_argument("path", help="Page path, e.g. MySite/Folder/page.html")
    p_pget.add_argument("--out", help="Write JSON to file")
    p_pget.set_defaults(func=cmd_page_get)

    p_pinsp = page_sub.add_parser("inspect", help="Inspect page summary, regions, widgets, and fields")
    p_pinsp.add_argument("path", help="Page path, e.g. MySite/Folder/page.html")
    p_pinsp.set_defaults(func=cmd_page_inspect)

    p_pmeta = page_sub.add_parser("set-meta", help="Update page metadata / SEO fields")
    p_pmeta.add_argument("path")
    p_pmeta.add_argument("--display-name")
    p_pmeta.add_argument("--summary")
    p_pmeta.add_argument("--browser-title")
    p_pmeta.add_argument("--meta-description")
    p_pmeta.add_argument("--hide-search", choices=["true", "false"])
    p_pmeta.add_argument("--dry-run", action="store_true")
    p_pmeta.set_defaults(func=cmd_page_set_meta)

    p_pcode = page_sub.add_parser("set-code", help="Update page Additional Code fields")
    p_pcode.add_argument("path")
    p_pcode.add_argument("--head-file")
    p_pcode.add_argument("--after-start-file")
    p_pcode.add_argument("--before-close-file")
    p_pcode.add_argument("--dry-run", action="store_true")
    p_pcode.set_defaults(func=cmd_page_set_code)

    p_pwid = page_sub.add_parser("set-widget", help="Update a widget asset field on a page")
    p_pwid.add_argument("path")
    p_pwid.add_argument("--region", required=True, help="Target region name")
    p_pwid.add_argument("--widget", help="Widget id or name")
    p_pwid.add_argument("--widget-type", help="Widget type filter (e.g. percRichText)")
    p_pwid.add_argument("--field", required=True, help="Asset field name (e.g. html)")
    p_pwid.add_argument("--value-file", required=True, help="File containing the new field value")
    p_pwid.add_argument("--dry-run", action="store_true")
    p_pwid.set_defaults(func=cmd_page_set_widget)

    p_pput = page_sub.add_parser("put", help="Create or update page from a JSON file")
    p_pput.add_argument("path")
    p_pput.add_argument("--json-file", required=True)
    p_pput.add_argument("--create", action="store_true", help="Strip 'id' for new page creation")
    p_pput.add_argument("--dry-run", action="store_true")
    p_pput.set_defaults(func=cmd_page_put)

    p_papp = page_sub.add_parser("approve-folder", help="Approve all pages in a folder")
    p_papp.add_argument("folder_path")
    p_papp.set_defaults(func=cmd_page_approve_folder)

    p_psub = page_sub.add_parser("submit-folder", help="Submit all pages in a folder to Review")
    p_psub.add_argument("folder_path")
    p_psub.set_defaults(func=cmd_page_submit_folder)

    p_ppub = page_sub.add_parser("publish", help="Publish a single page now (live or staging)")
    p_ppub.add_argument("path", help="Page path, e.g. MySite/Folder/page.html")
    p_ppub.add_argument("--staging", action="store_true", help="Publish to staging server instead of production")
    p_ppub.set_defaults(func=cmd_page_publish)

    p_asset = sub.add_parser("asset", help="Shared asset operations")
    asset_sub = p_asset.add_subparsers(dest="action", required=True)

    p_aget = asset_sub.add_parser("get", help="Get shared asset JSON")
    p_aget.add_argument("path", help="Asset path, e.g. Assets/uploads/file.pdf")
    p_aget.add_argument("--out")
    p_aget.set_defaults(func=cmd_asset_get)

    p_aput = asset_sub.add_parser("put", help="Create or update shared asset from JSON")
    p_aput.add_argument("path")
    p_aput.add_argument("--json-file", required=True)
    p_aput.add_argument("--dry-run", action="store_true")
    p_aput.set_defaults(func=cmd_asset_put)

    p_aupl = asset_sub.add_parser("upload", help="Upload binary file to shared asset")
    p_aupl.add_argument("path", help="Asset path, e.g. Assets/uploads/file.pdf")
    p_aupl.add_argument("--file", required=True)
    p_aupl.add_argument("--asset-type", choices=["file", "image", "flash"])
    p_aupl.add_argument("--force-checkout", action="store_true")
    p_aupl.set_defaults(func=cmd_asset_upload)

    p_ed = sub.add_parser("edition", help="Publishing edition operations")
    ed_sub = p_ed.add_subparsers(dest="action", required=True)
    p_epub = ed_sub.add_parser("publish", help="Trigger an Edition publish")
    p_epub.add_argument("edition_id")
    p_epub.set_defaults(func=cmd_edition_publish)

    return parser


def resolve_password(base_url, username, cfg):
    """Resolve CMS password without requiring plaintext env vars or .env storage."""
    pass_cmd = cfg.get("PERC_CMS_PASS_CMD") or os.environ.get("PERC_CMS_PASS_CMD")
    if pass_cmd:
        argv = shlex.split(pass_cmd, posix=(os.name != "nt"))
        if os.name == "nt":
            argv = [
                tok[1:-1] if len(tok) >= 2 and tok[0] == tok[-1] and tok[0] in ("'", '"') else tok
                for tok in argv
            ]
        try:
            proc = subprocess.run(argv, capture_output=True, text=True, check=True)
        except (OSError, subprocess.CalledProcessError) as exc:
            raise SystemExit(f"Failed to execute PERC_CMS_PASS_CMD: {exc}") from exc
        secret = proc.stdout.splitlines()[0].strip() if proc.stdout else ""
        if secret:
            return secret

    host = urllib.parse.urlparse(base_url).hostname
    if host:
        for netrc_name in (".netrc", "_netrc"):
            netrc_path = Path.home() / netrc_name
            if netrc_path.is_file():
                try:
                    auth = netrc.netrc(str(netrc_path)).authenticators(host)
                except (OSError, netrc.NetrcParseError):
                    auth = None
                if auth and auth[2]:
                    return auth[2]

    env_pass = cfg.get("PERC_CMS_PASS") or os.environ.get("PERC_CMS_PASS")
    if env_pass:
        return env_pass

    if sys.stdin.isatty():
        return getpass.getpass(f"Password for {username}@{host or base_url}: ")
    return None


def main():
    parser = build_parser()
    args = parser.parse_args()

    cfg = {}
    if args.profile:
        cfg = load_profile(args.profile)

    base_url = args.url or cfg.get("PERC_CMS_URL") or os.environ.get("PERC_CMS_URL")
    username = args.user or cfg.get("PERC_CMS_USER") or os.environ.get("PERC_CMS_USER")
    insecure = args.insecure or (cfg.get("PERC_CMS_INSECURE", "").lower() == "true")

    missing = [k for k, v in [("PERC_CMS_URL", base_url), ("PERC_CMS_USER", username)] if not v]
    if missing:
        raise SystemExit(
            f"Missing required settings ({', '.join(missing)}). "
            "Set environment variables or pass --profile <name>."
        )

    password = resolve_password(base_url, username, cfg)
    if not password:
        raise SystemExit(
            "Missing CMS password. Configure PERC_CMS_PASS_CMD in your profile, "
            "add an entry to ~/.netrc (or ~/_netrc), run in an interactive TTY, "
            "or set PERC_CMS_PASS in CI."
        )

    client = PercClient(base_url, username, password, insecure=insecure, backup_dir=args.backup_dir)
    args.func(client, args)


if __name__ == "__main__":
    main()
