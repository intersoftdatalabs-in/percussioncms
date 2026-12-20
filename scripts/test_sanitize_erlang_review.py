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

Unit tests for scripts/sanitize-erlang-review.py (stdlib unittest).
"""
from __future__ import annotations

import importlib.util
import unittest
from pathlib import Path
from unittest import mock

SCRIPT_DIR = Path(__file__).resolve().parent


def _load():
    path = SCRIPT_DIR / "sanitize-erlang-review.py"
    spec = importlib.util.spec_from_file_location("sanitize_erlang_review", path)
    mod = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(mod)
    return mod


sanitize_erlang_review = _load()


class SanitizeTests(unittest.TestCase):
    def test_persona_source_home_redacted(self) -> None:
        out = sanitize_erlang_review.sanitize_text(
            # mkd-code-review[paths.hardcoded_sep]: redactor fixture data;
            # foreign text path, not a filesystem join.
            "- Persona source: /home/nate/.local/share/mkd/agents/erlang\n"
        )
        # mkd-code-review[paths.hardcoded_sep]: fixture data for the redactor;
        # foreign text path, not a filesystem join.
        self.assertNotIn("/home/nate", out)
        self.assertIn("~/.local/share/mkd/agents/erlang", out)

    def test_models_absolute_path_collapsed(self) -> None:
        out = sanitize_erlang_review.sanitize_text(
            # mkd-code-review[paths.hardcoded_sep]: redactor fixture data;
            # foreign text path, not a filesystem join.
            "--models /home/nate/workspaces/mkd-workspace/mkd-code-review/"
            "config/models.openrouter-free.toml\n"
        )
        # mkd-code-review[paths.hardcoded_sep]: redactor fixture data (#8628);
        # foreign text path, not a filesystem join.
        self.assertNotIn("/home/nate", out)
        self.assertIn("models.<llm-model>.toml", out)

    def test_env_var_name_redacted(self) -> None:
        out = sanitize_erlang_review.sanitize_text(
            "require a nonempty OPENROUTER_API_KEY in the environment\n"
        )
        self.assertNotIn("OPENROUTER_API_KEY", out)

    def test_provider_ids_redacted_rule_kept_generic(self) -> None:
        # mkd-code-review[paths.hardcoded_sep]: redactor fixture data;
        # foreign text path, not a filesystem join.
        out = sanitize_erlang_review.sanitize_text(
            "- Rule: `llm.openrouter-free`\n"
            "- Description: model `openrouter-free` failed\n"
            "(LLM, openrouter-free) via models.openrouter-free.toml\n"
            "residual model=openrouter/free id=openrouter-free outcome=started\n"
        )
        self.assertNotIn("openrouter-free", out)
        self.assertNotIn("openrouter/free", out)
        self.assertNotIn("residual model=", out)
        self.assertIn("- Rule: `llm`", out)
        self.assertIn("models.<llm-model>.toml", out)

    def test_windows_home_redacted(self) -> None:
        out = sanitize_erlang_review.sanitize_text(
            # mkd-code-review[paths.hardcoded_sep]: redactor fixture data;
            # foreign text path, not a filesystem join.
            "worktree C:\\Users\\nate\\projects\\x\n"
        )
        # mkd-code-review[paths.hardcoded_sep]: redactor fixture data;
        # foreign text path, not a filesystem join.
        self.assertNotIn("C:\\Users\\nate", out)

    # mkd-code-review[paths.hardcoded_sep]: fixtures are foreign file:// URLs
    # under test; the sanitizer parses them as URL segments (output joins '/').
    _REPO_ROOT = SCRIPT_DIR.parent

    def test_file_link_opencode_worktree_rewritten(self) -> None:
        out = sanitize_erlang_review.sanitize_text(
            # mkd-code-review[paths.hardcoded_sep]: redactor fixture URL.
            "- [Foo.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/"
            "night-lane-a/projects/sitemanage/src/main/java/com/example/Foo.java#L10-L20)\n",
            self._REPO_ROOT,
        )
        self.assertNotIn("file://", out)
        self.assertIn(
            # mkd-code-review[paths.hardcoded_sep]: expected repo-relative URL.
            "](projects/sitemanage/src/main/java/com/example/Foo.java#L10-L20)",
            out,
        )

    def test_file_link_kilo_worktrees_rewritten(self) -> None:
        out = sanitize_erlang_review.sanitize_text(
            # mkd-code-review[paths.hardcoded_sep]: redactor fixture URL.
            "- [Bar.tsx](file://~/.worktrees/intersoft-workspace-percussioncms/"
            "night-20261215-b/WebUI/src/main/ts/example/Bar.tsx)\n",
            self._REPO_ROOT,
        )
        self.assertNotIn("file://", out)
        # mkd-code-review[paths.hardcoded_sep]: expected repo-relative URL.
        self.assertIn("](WebUI/src/main/ts/example/Bar.tsx)", out)

    def test_file_link_absolute_home_worktree_rewritten(self) -> None:
        out = sanitize_erlang_review.sanitize_text(
            # mkd-code-review[paths.hardcoded_sep]: redactor fixture URL.
            "- [Baz.md](file:///home/nate/.opencode/worktrees/"
            "intersoft-workspace-percussioncms/night-lane-b/docs/ai-generated/"
            "code-reviews/issue-1-erlang.md#L3)\n",
            self._REPO_ROOT,
        )
        self.assertNotIn("file://", out)
        # mkd-code-review[paths.hardcoded_sep]: redactor fixture data (#8628);
        # foreign text path, not a filesystem join.
        self.assertNotIn("/home/nate", out)
        # mkd-code-review[paths.hardcoded_sep]: expected repo-relative URL.
        self.assertIn("](docs/ai-generated/code-reviews/issue-1-erlang.md#L3)", out)

    def test_file_link_windows_worktree_rewritten(self) -> None:
        out = sanitize_erlang_review.sanitize_text(
            # mkd-code-review[paths.hardcoded_sep]: redactor fixture URL.
            "- [Qux.java](file:///C:/Users/nate/.opencode/worktrees/"
            "intersoft-workspace-percussioncms/night-lane-a/rest/src/main/java/"
            "com/example/Qux.java)\n",
            self._REPO_ROOT,
        )
        self.assertNotIn("file://", out)
        # mkd-code-review[paths.hardcoded_sep]: expected repo-relative URL.
        self.assertIn("](rest/src/main/java/com/example/Qux.java)", out)

    def test_file_link_primary_checkout_rewritten(self) -> None:
        # mkd-code-review[paths.hardcoded_sep]: fixture built from the real
        # repo dirname segment; the sanitizer parses URL segments.
        url = (
            "file:///home/nate/projects/"
            f"{self._REPO_ROOT.name}/WebUI/src/main/ts/example/Bar.tsx#L7"
        )
        out = sanitize_erlang_review.sanitize_text(
            f"- [Bar.tsx]({url})\n", self._REPO_ROOT
        )
        self.assertNotIn("file://", out)
        # mkd-code-review[paths.hardcoded_sep]: expected repo-relative URL.
        self.assertIn("](WebUI/src/main/ts/example/Bar.tsx#L7)", out)

    def test_file_link_username_worktrees_segment_rewritten(self) -> None:
        # Username segment equal to a worktree anchor must not win weak
        # drop-0 acceptance (.opencode is a top-level entry); the real
        # later .opencode/worktrees anchor must prevail via strong
        # existing-path validation (scripts/README.md exists).
        out = sanitize_erlang_review.sanitize_text(
            # mkd-code-review[paths.hardcoded_sep]: redactor fixture URL.
            "- [README.md](file:///home/worktrees/.opencode/worktrees/ws/wt/"
            "scripts/README.md)\n",
            self._REPO_ROOT,
        )
        self.assertNotIn("file://", out)
        self.assertIn(
            # mkd-code-review[paths.hardcoded_sep]: expected repo-relative URL.
            "](scripts/README.md)",
            out,
        )

    def test_file_link_username_dot_worktrees_segment_rewritten(self) -> None:
        out = sanitize_erlang_review.sanitize_text(
            # mkd-code-review[paths.hardcoded_sep]: redactor fixture URL.
            "- [README.md](file:///home/.worktrees/.opencode/worktrees/ws/wt/"
            "scripts/README.md)\n",
            self._REPO_ROOT,
        )
        self.assertNotIn("file://", out)
        self.assertIn(
            # mkd-code-review[paths.hardcoded_sep]: expected repo-relative URL.
            "](scripts/README.md)",
            out,
        )

    def test_file_link_partial_prefix_usernames_rewritten(self) -> None:
        # Usernames merely containing/prefixing an anchor name are not
        # anchors themselves and must keep rewriting to the repo path.
        for user in ("nat", "worktree", "nate-worktrees", "percussion"):
            with self.subTest(user=user):
                # mkd-code-review[paths.hardcoded_sep]: fixture URL built
                # from segments; sanitizer parses URL segments.
                url = (
                    f"file:///home/{user}/.opencode/worktrees/ws/wt/"
                    "scripts/README.md"
                )
                out = sanitize_erlang_review.sanitize_text(
                    f"- [README.md]({url})\n", self._REPO_ROOT
                )
                self.assertNotIn("file://", out)
                self.assertIn(
                    # mkd-code-review[paths.hardcoded_sep]: expected URL.
                    "](scripts/README.md)",
                    out,
                )

    def test_file_link_username_worktrees_nonexistent_target_rewritten(self) -> None:
        # No strong candidate exists (target absent from this checkout), yet
        # the real .opencode/worktrees layout anchor must beat the username
        # segment equal to ``worktrees``.
        out = sanitize_erlang_review.sanitize_text(
            # mkd-code-review[paths.hardcoded_sep]: redactor fixture URL (#8634; precedent #8628).
            "- [Deleted.md](file:///home/worktrees/.opencode/worktrees/ws/wt/"
            "scripts/DeletedFile.md)\n",
            self._REPO_ROOT,
        )
        self.assertNotIn("file://", out)
        self.assertIn(
            # mkd-code-review[paths.hardcoded_sep]: expected repo-relative URL (#8634).
            "](scripts/DeletedFile.md)",
            out,
        )

    def test_file_link_username_dot_worktrees_nonexistent_target_rewritten(
        self,
    ) -> None:
        out = sanitize_erlang_review.sanitize_text(
            # mkd-code-review[paths.hardcoded_sep]: redactor fixture URL (#8634; precedent #8628).
            "- [Deleted.md](file:///home/.worktrees/.opencode/worktrees/ws/wt/"
            "scripts/DeletedFile.md)\n",
            self._REPO_ROOT,
        )
        self.assertNotIn("file://", out)
        self.assertIn(
            # mkd-code-review[paths.hardcoded_sep]: expected repo-relative URL (#8634).
            "](scripts/DeletedFile.md)",
            out,
        )

    def test_file_link_no_repo_root_structural_collision_usernames_rewritten(
        self,
    ) -> None:
        # Outside a checkout (structural fallback) the definitive
        # .opencode/worktrees layout must still beat username collision
        # segments equal to ``worktrees``/``.worktrees``.
        urls = (
            # mkd-code-review[paths.hardcoded_sep]: redactor fixture URL (#8634; precedent #8628).
            "/home/worktrees/.opencode/worktrees/ws/wt/scripts/README.md",
            # mkd-code-review[paths.hardcoded_sep]: redactor fixture URL (#8634; precedent #8628).
            "/home/.worktrees/.opencode/worktrees/ws/wt/scripts/README.md",
            # mkd-code-review[paths.hardcoded_sep]: redactor fixture URL (#8634; precedent #8628).
            "/home/nat/.opencode/worktrees/ws/wt/scripts/README.md",
            # mkd-code-review[paths.hardcoded_sep]: redactor fixture URL (#8634; precedent #8628).
            "/home/nat/.worktrees/ws/wt/scripts/README.md",
        )
        with mock.patch.object(
            sanitize_erlang_review, "_detect_repo_root", return_value=None
        ):
            for url in urls:
                with self.subTest(url=url):
                    out = sanitize_erlang_review.sanitize_text(
                        f"- [README.md](file://{url})\n"
                    )
                    self.assertNotIn("file://", out)
                    self.assertIn(
                        # mkd-code-review[paths.hardcoded_sep]: expected URL (#8634).
                        "](scripts/README.md)",
                        out,
                    )

    def test_file_link_nested_worktrees_segment_does_not_win_strong_match(
        self,
    ) -> None:
        # A repo path containing a ``worktrees/<a>/<b>/`` segment whose tail
        # is an existing root file must not strong-match ahead of the real
        # .opencode/worktrees anchor's weak top-level candidate.
        out = sanitize_erlang_review.sanitize_text(
            # mkd-code-review[paths.hardcoded_sep]: redactor fixture URL (#8634; precedent #8628).
            "- [README.md](file:///home/nat/.opencode/worktrees/ws/wt/scripts/"
            "worktrees/a/b/README.md)\n",
            self._REPO_ROOT,
        )
        self.assertNotIn("file://", out)
        self.assertIn(
            # mkd-code-review[paths.hardcoded_sep]: expected repo-relative URL (#8634).
            "](scripts/worktrees/a/b/README.md)",
            out,
        )

    def test_bare_file_url_rewritten(self) -> None:
        out = sanitize_erlang_review.sanitize_text(
            # mkd-code-review[paths.hardcoded_sep]: redactor fixture URL.
            "see file://~/.opencode/worktrees/intersoft-workspace-percussioncms/"
            "night-lane-a/scripts/sanitize-erlang-review.py for details\n",
            self._REPO_ROOT,
        )
        self.assertNotIn("file://", out)
        # mkd-code-review[paths.hardcoded_sep]: expected repo-relative path.
        self.assertIn("see scripts/sanitize-erlang-review.py for details", out)

    def test_illustrative_and_elided_file_urls_untouched(self) -> None:
        # mkd-code-review[paths.hardcoded_sep]: illustrative/elided examples
        # from real reports; they carry no concrete repo suffix.
        text = (
            "drive letter (`file:///C:/...`); hostless `file:///...` and "
            "`file://localhost/...`; `file://host/share/content.dtd`; and "
            "machine-specific `file://~/.opencode/...` worktree paths\n"
        )
        out = sanitize_erlang_review.sanitize_text(text, self._REPO_ROOT)
        self.assertEqual(text, out.rstrip("\n") + ("\n" if text.endswith("\n") else ""))

    def test_foreign_worktree_path_untouched_with_repo_root(self) -> None:
        out = sanitize_erlang_review.sanitize_text(
            # mkd-code-review[paths.hardcoded_sep]: foreign fixture URL whose
            # suffix is not a known top-level entry of this repo.
            "- [X.java](file://~/.opencode/worktrees/somews/somewt/"
            "not-this-repo/X.java)\n",
            self._REPO_ROOT,
        )
        self.assertIn("file://~/", out)

    def test_find_leaks_flags_concrete_file_link_only(self) -> None:
        # mkd-code-review[paths.hardcoded_sep]: redactor fixture URLs.
        raw = (
            "- [Foo.java](file://~/.opencode/worktrees/"
            "intersoft-workspace-percussioncms/night-lane-a/projects/Foo.java)\n"
        )
        self.assertTrue(
            sanitize_erlang_review.find_leaks(raw, self._REPO_ROOT)
        )
        self.assertFalse(
            sanitize_erlang_review.find_leaks(
                sanitize_erlang_review.sanitize_text(raw, self._REPO_ROOT),
                self._REPO_ROOT,
            )
        )
        illustrative = "allows `file://localhost/...` and `file:///C:/...`\n"
        self.assertFalse(
            sanitize_erlang_review.find_leaks(illustrative, self._REPO_ROOT)
        )

    def test_sanitize_file_link_idempotent(self) -> None:
        raw = sanitize_erlang_review.sanitize_text(
            # mkd-code-review[paths.hardcoded_sep]: redactor fixture URL.
            "- [Foo.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/"
            "night-lane-a/projects/Foo.java#L1)\n",
            self._REPO_ROOT,
        )
        again = sanitize_erlang_review.sanitize_text(raw, self._REPO_ROOT)
        self.assertEqual(raw, again)

    def test_fix_file_urls_mode_only_rewrites_urls(self) -> None:
        import tempfile

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "reviews"
            root.mkdir()
            target = root / "issue-1-erlang.md"
            # mkd-code-review[paths.hardcoded_sep]: fixture markdown mixing a
            # concrete file link with a non-URL home path (must stay untouched).
            target.write_text(
                "- [Foo.java](file://~/.opencode/worktrees/"
                "intersoft-workspace-percussioncms/night-lane-a/projects/Foo.java)\n"
                "- Persona source: /home/nate/.local/share/mkd/agents/erlang\n",
                encoding="utf-8",
            )
            rc = sanitize_erlang_review.main(
                ["--fix-file-urls", str(root)]
            )
            self.assertEqual(0, rc)
            cleaned = target.read_text(encoding="utf-8")
            self.assertNotIn("file://", cleaned)
            # mkd-code-review[paths.hardcoded_sep]: expected repo-relative URL.
            self.assertIn("](projects/Foo.java)", cleaned)
            # Non-URL content is outside this mode's scope and stays as-is.
            # mkd-code-review[paths.hardcoded_sep]: redactor fixture data (#8628);
            # foreign text path, not a filesystem join.
            self.assertIn("/home/nate/.local/share/mkd/agents/erlang", cleaned)

    def test_find_leaks_detects_raw_report(self) -> None:
        raw = (
            "residual model=openrouter/free id=openrouter-free outcome=started\n"
            "- Persona source: /home/nate/.local/share/mkd/agents/erlang\n"
            "need OPENROUTER_API_KEY set\n"
        )
        self.assertTrue(sanitize_erlang_review.find_leaks(raw))
        self.assertFalse(
            sanitize_erlang_review.find_leaks(
                sanitize_erlang_review.sanitize_text(raw)
            )
        )

    def test_fix_tree_mode_sanitizes_markdown_files(self) -> None:
        import tempfile

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "reviews"
            nested = root / "nested"
            nested.mkdir(parents=True)
            target = nested / "issue-2-erlang.md"
            # mkd-code-review[paths.hardcoded_sep]: redactor fixture data;
            # foreign text path, not a filesystem join.
            target.write_text(
                "- Persona source: /home/nate/.local/share/mkd/agents/erlang\n"
                "need OPENROUTER_API_KEY set\n",
                encoding="utf-8",
            )
            untouched = nested / "notes.txt"
            untouched.write_text("OPENROUTER_API_KEY\n", encoding="utf-8")
            rc = sanitize_erlang_review.main(["--fix-tree", str(root)])
            self.assertEqual(0, rc)
            cleaned = target.read_text(encoding="utf-8")
            # mkd-code-review[paths.hardcoded_sep]: redactor fixture data;
            # foreign text path, not a filesystem join.
            self.assertNotIn("/home/nate", cleaned)
            self.assertNotIn("OPENROUTER_API_KEY", cleaned)
            self.assertIn("~/.local/share/mkd/agents/erlang", cleaned)
            self.assertEqual(
                "OPENROUTER_API_KEY\n", untouched.read_text(encoding="utf-8")
            )

    def test_check_mode_exit_codes(self) -> None:
        import tempfile

        with tempfile.TemporaryDirectory() as tmp:
            dirty = Path(tmp) / "dirty.md"
            dirty_text = (
                "need OPENROUTER_API_KEY set\n"
            )
            dirty.write_text(dirty_text, encoding="utf-8")
            clean = Path(tmp) / "clean.md"
            clean.write_text("- nothing to redact\n", encoding="utf-8")
            self.assertEqual(
                1, sanitize_erlang_review.main(["--in", str(dirty), "--check"])
            )
            self.assertEqual(
                0, sanitize_erlang_review.main(["--in", str(clean), "--check"])
            )

    def test_in_out_mode_sanitizes_file_to_file(self) -> None:
        import tempfile

        with tempfile.TemporaryDirectory() as tmp:
            src = Path(tmp) / "raw.md"
            dst = Path(tmp) / "clean.md"
            raw_text = (
                "need OPENROUTER_API_KEY set\n"
            )
            src.write_text(raw_text, encoding="utf-8")
            rc = sanitize_erlang_review.main(
                ["--in", str(src), "--out", str(dst)]
            )
            self.assertEqual(0, rc)
            self.assertEqual(
                "need <llm-provider-key-env> set\n",
                dst.read_text(encoding="utf-8"),
            )

    def test_stdin_stdout_mode_sanitizes(self) -> None:
        from io import StringIO
        from unittest import mock

        class _Pipe:
            def isatty(self) -> bool:
                return False

            def read(self) -> str:
                return "need OPENROUTER_API_KEY set\n"

        out = StringIO()
        with mock.patch.object(sanitize_erlang_review.sys, "stdin", _Pipe()), \
                mock.patch.object(sanitize_erlang_review.sys, "stdout", out):
            rc = sanitize_erlang_review.main([])
        self.assertEqual(0, rc)
        self.assertEqual("need <llm-provider-key-env> set\n", out.getvalue())

    def test_tty_stdin_without_input_errors(self) -> None:
        from unittest import mock

        class _TtyStdin:
            def isatty(self) -> bool:
                return True

        with mock.patch.object(
            sanitize_erlang_review.sys, "stdin", _TtyStdin()
        ):
            with self.assertRaises(SystemExit) as ctx:
                sanitize_erlang_review.main([])
        self.assertEqual(2, ctx.exception.code)


if __name__ == "__main__":
    unittest.main()
