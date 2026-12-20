#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Copyright (c) 2026 Intersoft Data Labs, Inc.

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.

See the License for the specific language governing permissions and
limitations under the License.

Sanitize mkd-code-review (Erlang) markdown before it is committed to
``docs/ai-generated/code-reviews/`` or pasted into a GitHub PR body.

Raw ``mkd-code-review analyze --format markdown`` stdout embeds
operator-machine details that must not ship in the repo or on the forge:

- absolute home-directory paths (``Persona source:
  /home/<user>/.local/share/mkd/agents/erlang``, ``--models
  /home/<user>/workspaces/.../models.<profile>.toml``, worktree paths),
- the LLM provider key env var name (``OPENROUTER_API_KEY``),
- provider route/model ids (``openrouter-free``, ``openrouter/free``),
- stray ``residual model=...`` debug lines emitted above the report.

## Behavioral Notes

- Stdin/stdout filter by default; ``--in`` / ``--out`` select files,
  ``--check`` exits 1 when the input still contains a leak (CI gate use).
- Local ``file://`` worktree links (``[x](file://~/.../worktrees/<ws>/<wt>/<repo-path>#L10)``,
  ``file:///home/<u>/...``, ``file:///C:/Users/<u>/...``) are rewritten to
  repo-relative paths (``<repo-path>#L10``) before home-collapse would turn
  them into ``file://~/...`` links that only resolve on the authoring
  machine. Only URLs whose repo suffix validates against the detected repo
  root (worktree anchor + known top-level entry, repo-dirname anchor, or an
  existing path under the repo root) are rewritten; illustrative/elided
  prose examples (``file:///C:/...``, ``file://localhost/...``,
  ``file://~/.opencode/...``) are left untouched.
- ``--fix-file-urls <dir>`` rewrites only ``file://`` links in the checked-in
  backlog, leaving every other byte unchanged (no unrelated churn).
- Worktree anchors are ranked by layout confidence before validation:
  ``/.opencode/worktrees/<ws>/<wt>/`` then ``~/.worktrees/<ws>/<wt>/`` then a
  bare ``worktrees/<wt>/`` segment, in both repo-root and structural-fallback
  modes. A username equal to ``worktrees``/``.worktrees`` (even when the
  target file does not exist in this checkout) or a ``worktrees`` segment
  inside a repo path therefore cannot shadow the real anchor.
- ``pathlib.Path`` everywhere; no hardcoded filesystem separators; stdlib only.
- Home-directory collapse (Unix, macOS, and Windows home prefixes) is
  deliberately generic: it redacts ANY username, not just the current
  operator's.
- Provider token collapse is exact-match (``openrouter-free`` incl. bare
  prose mentions and profile filenames, ``openrouter/free``,
  ``OPENROUTER_API_KEY``); generic ``llm.error`` / ``llm warn`` text is
  preserved.
"""
from __future__ import annotations

import argparse
import logging
import re
import sys
from collections.abc import Callable
from pathlib import Path

log = logging.getLogger(__name__)

# mkd-code-review[paths.hardcoded_sep]: docstring documents redaction of foreign
# text paths (URLs/report content), not a filesystem join; all I/O here uses pathlib.
# (Lines below with regex literals and test fixtures carry the same justification.)
RESIDUAL_LINE = re.compile(r"^[ \t]*residual model=.*$")
# mkd-code-review[paths.hardcoded_sep]: regex matches foreign markdown text paths
# for redaction, not a filesystem join; all I/O in this file uses pathlib.
HOME_UNIX = re.compile(r"/home/[A-Za-z0-9_.\-]+")
HOME_MAC = re.compile(r"/Users/[A-Za-z0-9_.\-]+")
HOME_WIN = re.compile(r"[A-Za-z]:[\\/]Users[\\/][A-Za-z0-9_.\-]+")
WORKTREE_PATH = re.compile(
    r"~/(?:projects|workspaces)/[^\s`\"']*?worktrees?/[^\s`\"']*"
)
MODELS_PATH = re.compile(r"(?:[\w.~][\w.~/#\\-]*/)?models\.([\w][\w.\-]*)\.toml")
OPENROUTER_KEY = "OPENROUTER_API_KEY"
OPENROUTER_ROUTE = "openrouter/free"
OPENROUTER_ID = "openrouter-free"
BARE_PROVIDER_ID = re.compile(r"\bopenrouter-free\b")

LEAK_PATTERNS = (
    # mkd-code-review[paths.hardcoded_sep]: regex matches foreign markdown text
    # paths for leak detection, not a filesystem join; all I/O here uses pathlib.
    re.compile(r"/home/[A-Za-z0-9_.\-]+"),
    re.compile(r"/Users/[A-Za-z0-9_.\-]+"),
    re.compile(r"[A-Za-z]:[\\/]Users[\\/][A-Za-z0-9_.\-]+"),
    re.compile(r"OPENROUTER_API_KEY"),
    re.compile(r"openrouter/free"),
    re.compile(r"openrouter-free"),
    re.compile(r"^[ \t]*residual model=", re.MULTILINE),
)

# mkd-code-review[paths.hardcoded_sep]: regexes match foreign markdown link
# targets (URLs, always '/'-separated), not filesystem joins; all I/O here
# uses pathlib. Segments of a rewritten URL are likewise joined with '/'
# because the result is a URL/relative link target, not an OS path.
FILE_LINK_URL = re.compile(r"\]\((file://[^\s)]+)\)")
FILE_URL = re.compile(r"file://[^\s)\]>\"'`]+")
_WORKTREE_SEGMENTS = ("worktrees", ".worktrees")


def _detect_repo_root(start: Path | None = None) -> Path | None:
    """Walk up from *start* (default cwd) to the first dir holding ``.git``."""
    cur = (Path.cwd() if start is None else start).resolve()
    for cand in (cur, *cur.parents):
        if (cand / ".git").exists():
            return cand
    return None


def _top_level_entries(repo_root: Path | None) -> set[str]:
    if repo_root is None:
        return set()
    try:
        return {entry.name for entry in repo_root.iterdir()}
    except OSError:
        return set()


def _suffix_accepted(
    suffix: list[str],
    repo_root: Path | None,
    entries: set[str],
    *,
    strong: bool = False,
) -> bool:
    """True when *suffix* plausibly is a repo-relative path under *repo_root*."""
    if not suffix or "..." in suffix or ".." in suffix:
        return False
    if repo_root is None:
        return False
    if repo_root.joinpath(*suffix).exists():
        return True
    return bool(not strong and suffix[0] in entries)


def _validated_worktree_suffix(
    after: list[str],
    repo_root: Path,
    entries: set[str],
    *,
    strong: bool = False,
) -> list[str] | None:
    """First suffix after dropping 2/1/0 leading segments that validates."""
    for drop in (2, 1, 0):
        suffix = after[drop:]
        if _suffix_accepted(suffix, repo_root, entries, strong=strong):
            return suffix
    return None


def _worktree_anchor_groups(
    segments: list[str],
) -> list[tuple[int, list[list[str]]]]:
    """Anchor tails grouped by layout confidence, most definitive first.

    ``/.opencode/worktrees/<ws>/<wt>/...`` (OpenCode host layout) ranks
    ahead of ``~/.worktrees/<ws>/<wt>/...`` (Kilo layout), which ranks
    ahead of a bare ``worktrees/<wt>/...`` segment. A username segment
    equal to ``worktrees``/``.worktrees`` therefore cannot shadow the real
    layout anchor even when the linked target is absent from the checkout,
    and a later ``worktrees`` segment inside a repo path cannot steal a
    strong match from the real anchor's weak candidate.

    Each entry pairs the leading segments to drop (layout depth) with the
    anchor tails in that group.
    """
    opencode: list[list[str]] = []
    kilo: list[list[str]] = []
    bare: list[list[str]] = []
    for idx, seg in enumerate(segments):
        if seg not in _WORKTREE_SEGMENTS:
            continue
        after = segments[idx + 1:]
        if seg == "worktrees" and idx > 0 and segments[idx - 1] == ".opencode":
            opencode.append(after)
        elif seg == ".worktrees":
            kilo.append(after)
        else:
            bare.append(after)
    return [(2, opencode), (2, kilo), (1, bare)]


def _strong_first_worktree_suffix(
    anchors: list[list[str]], repo_root: Path, entries: set[str]
) -> list[str] | None:
    """First suffix validating strongly (existing path), else weakly.

    Strong validation across ALL anchors/drops in the group must win before
    any weak top-level-entry acceptance. Otherwise a spurious anchor whose
    drop-0 suffix weakly validates (e.g. ``.opencode`` is a tracked
    top-level entry) would mangle the link before a later real anchor in
    the same group is reached.
    """
    for strong in (True, False):
        for after in anchors:
            suffix = _validated_worktree_suffix(
                after, repo_root, entries, strong=strong
            )
            if suffix is not None:
                return suffix
    return None


def _structural_drop_suffix(
    anchors: list[list[str]], drop: int
) -> list[str] | None:
    """First anchor tail after dropping *drop* leading layout segments."""
    for after in anchors:
        if len(after) > drop:
            return after[drop:]
    return None


def _worktree_anchor_suffix(
    segments: list[str], repo_root: Path | None, entries: set[str]
) -> list[str] | None:
    """Suffix after a ``worktrees``/``.worktrees`` segment.

    Validated against the real repo when known (``<ws>/<wt>/<repo-path>``
    host/Kilo layouts or ``<wt>/<repo-path>``); structural layout only as
    fallback when the repo root could not be detected. Layout-specific
    anchors are tried before generic ``worktrees`` segments in both modes.
    """
    for drop, anchors in _worktree_anchor_groups(segments):
        if repo_root is not None:
            suffix = _strong_first_worktree_suffix(anchors, repo_root, entries)
        else:
            suffix = _structural_drop_suffix(anchors, drop)
        if suffix is not None:
            return suffix
    return None


def _named_segment_suffix(
    segments: list[str], name: str, repo_root: Path, entries: set[str]
) -> list[str] | None:
    """Suffix after the first ``/<name>/`` segment that validates."""
    for idx, seg in enumerate(segments):
        if seg != name:
            continue
        suffix = segments[idx + 1:]
        if _suffix_accepted(suffix, repo_root, entries):
            return suffix
    return None


def _existing_suffix(
    segments: list[str], repo_root: Path
) -> list[str] | None:
    """Longest suffix of *segments* that exists under *repo_root*."""
    for start in range(len(segments)):
        suffix = segments[start:]
        if repo_root.joinpath(*suffix).exists():
            return suffix
    return None


def _join_url_suffix(suffix: list[str], sep: str, frag: str) -> str:
    # mkd-code-review[paths.hardcoded_sep]: joining URL path segments with
    # '/' builds a repo-relative link target (#8628), not an OS path.
    out = "/".join(suffix)
    return f"{out}#{frag}" if sep and frag else out


def _repo_relative_from_file_url(
    url: str, repo_root: Path | None = None
) -> str | None:
    """Map a concrete local-worktree ``file://`` URL to a repo-relative path.

    Returns ``None`` when no confident repo suffix can be derived (foreign
    paths, illustrative/elided examples such as ``file:///C:/...``), so the
    caller leaves the original text untouched.
    """
    path_part, sep, frag = url.partition("#")
    if path_part.startswith("file://"):
        rest = path_part[len("file://"):]
    elif path_part.startswith("file:"):
        rest = path_part[len("file:"):]
    else:
        return None
    # mkd-code-review[paths.hardcoded_sep]: URL paths use '/'; normalize any
    # embedded Windows '\' separators for segment parsing only (output is a
    # repo-relative link target, all filesystem I/O stays pathlib).
    rest = rest.replace("\\", "/")
    segments = [seg for seg in rest.split("/") if seg not in ("", ".")]
    if not segments or "..." in segments or ".." in segments:
        return None
    entries = _top_level_entries(repo_root)
    suffix = _worktree_anchor_suffix(segments, repo_root, entries)
    if suffix is None and repo_root is None:
        return None
    if suffix is None:
        assert repo_root is not None
        # Primary checkout anchor (.../percussioncms/<repo-path>), then the
        # longest suffix that actually exists under the repo root.
        suffix = _named_segment_suffix(
            segments, repo_root.name, repo_root, entries
        ) or _existing_suffix(segments, repo_root)
    return _join_url_suffix(suffix, sep, frag) if suffix is not None else None


def _peel_trailing_punct(raw: str) -> tuple[str, str]:
    """Split trailing sentence punctuation off a bare URL match.

    An ellipsis (``...``) is never peeled: it marks an illustrative/elided
    example URL, which must stay untouched rather than become concrete.
    """
    trail = ""
    while raw and raw[-1] in ".,;:!?" and not raw.endswith("..."):
        trail = raw[-1] + trail
        raw = raw[:-1]
    return raw, trail


def rewrite_file_urls(text: str, repo_root: Path | None = None) -> str:
    """Rewrite concrete local-worktree ``file://`` URLs to repo-relative paths.

    Covers markdown link targets (``[text](file://...)``) and bare URLs in
    prose. URLs with no confident repo suffix are returned unchanged.
    """
    root = repo_root if repo_root is not None else _detect_repo_root()

    def _link_repl(match: re.Match[str]) -> str:
        rel = _repo_relative_from_file_url(match.group(1), root)
        return f"]({rel})" if rel is not None else match.group(0)

    text = FILE_LINK_URL.sub(_link_repl, text)

    def _bare_repl(match: re.Match[str]) -> str:
        raw, trail = _peel_trailing_punct(match.group(0))
        rel = _repo_relative_from_file_url(raw, root)
        return f"{rel}{trail}" if rel is not None else match.group(0)

    return FILE_URL.sub(_bare_repl, text)


def sanitize_text(text: str, repo_root: Path | None = None) -> str:
    """Return *text* with operator-machine details redacted."""
    lines = [ln for ln in text.splitlines() if not RESIDUAL_LINE.match(ln)]
    text = "\n".join(lines)
    # Must run before home-collapse, which would turn file:///home/<u>/...
    # into a file://~/... link instead of a portable repo-relative path.
    text = rewrite_file_urls(text, repo_root)
    text = HOME_UNIX.sub("~", text)
    text = HOME_MAC.sub("~", text)
    text = HOME_WIN.sub("~", text)
    text = WORKTREE_PATH.sub("<worktree>", text)
    text = MODELS_PATH.sub(r"models.\1.toml", text)
    text = text.replace(OPENROUTER_KEY, "<llm-provider-key-env>")
    text = text.replace(OPENROUTER_ROUTE, "<llm-model>")
    text = re.sub(r"\bllm\." + re.escape(OPENROUTER_ID) + r"\b", "llm", text)
    text = BARE_PROVIDER_ID.sub("<llm-model>", text)
    if text and not text.endswith("\n"):
        text += "\n"
    return text


def find_leaks(text: str, repo_root: Path | None = None) -> list[str]:
    """Return human-readable descriptions of leaks still present."""
    hits: list[str] = []
    for pat in LEAK_PATTERNS:
        for match in pat.finditer(text):
            line_no = text.count("\n", 0, match.start()) + 1
            hits.append(f"line {line_no}: {match.group(0).strip()[:80]}")
    root = repo_root if repo_root is not None else _detect_repo_root()
    for match in FILE_URL.finditer(text):
        rel = _repo_relative_from_file_url(
            _peel_trailing_punct(match.group(0))[0], root
        )
        if rel is not None:
            line_no = text.count("\n", 0, match.start()) + 1
            hits.append(f"line {line_no}: {match.group(0).strip()[:80]}")
    return hits


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Redact operator-machine details from Erlang review markdown."
    )
    parser.add_argument("--in", dest="in_path", default=None,
                        help="Input markdown file (default: stdin).")
    parser.add_argument("--out", dest="out_path", default=None,
                        help="Output markdown file (default: stdout).")
    parser.add_argument("--check", action="store_true",
                        help="Exit 1 if the input still contains a leak; emit no output.")
    parser.add_argument("--fix-tree", dest="fix_tree", default=None,
                        help="Sanitize every *.md file under this directory in place.")
    parser.add_argument("--fix-file-urls", dest="fix_file_urls", default=None,
                        help="Rewrite only local file:// links to repo-relative "
                             "paths in every *.md file under this directory.")
    return parser


def _apply_to_tree(
    root: Path,
    transform: Callable[[str, Path | None], str],
    summary: str,
) -> int:
    """Apply *transform* in place to every ``*.md`` file under *root*."""
    repo_root = _detect_repo_root(root) or _detect_repo_root()
    changed = 0
    for path in sorted(root.rglob("*.md")):
        original = path.read_text(encoding="utf-8")
        cleaned = transform(original, repo_root)
        if cleaned != original:
            path.write_text(cleaned, encoding="utf-8")
            changed += 1
    log.info(summary, changed, root)
    return 0


def _read_input(
    args: argparse.Namespace, parser: argparse.ArgumentParser
) -> str:
    if args.in_path is not None:
        return Path(args.in_path).read_text(encoding="utf-8")
    if sys.stdin.isatty():
        parser.error("no input: pass --in <file> or pipe markdown on stdin")
    return sys.stdin.read()


def _write_output(cleaned: str, out_path: str | None) -> None:
    if out_path is not None:
        Path(out_path).write_text(cleaned, encoding="utf-8")
    else:
        sys.stdout.write(cleaned)


def main(argv: list[str] | None = None) -> int:
    parser = _build_parser()
    args = parser.parse_args(argv)

    logging.basicConfig(level=logging.INFO,
                        format="%(asctime)s %(levelname)s %(message)s")

    if args.fix_tree is not None:
        return _apply_to_tree(
            Path(args.fix_tree), sanitize_text,
            "sanitized %d file(s) under %s",
        )
    if args.fix_file_urls is not None:
        return _apply_to_tree(
            Path(args.fix_file_urls), rewrite_file_urls,
            "rewrote file:// links in %d file(s) under %s",
        )

    text = _read_input(args, parser)
    if args.check:
        hits = find_leaks(text, _detect_repo_root())
        for hit in hits:
            log.warning("leak %s", hit)
        return 1 if hits else 0

    cleaned = sanitize_text(text, _detect_repo_root())
    _write_output(cleaned, args.out_path)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
