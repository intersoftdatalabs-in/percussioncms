# `percussioncms-content` Skill

Agent skill and CLI helper (`scripts/perc_cms.py`) for inspecting, updating, approving, and publishing Percussion CMS content via the `/Rhythmyx/rest` REST API.

## Quick Setup

Create a `chmod 600` profile file (for example `~/.config/percussion-cms/prod.env`) using `PERC_CMS_PASS_CMD` so plaintext passwords are never stored on disk or exported in shell environments:

```ini
# Linux / macOS (pass, mkd-secrets, op, etc.)
PERC_CMS_URL=https://cms.example.com:9991/Rhythmyx
PERC_CMS_USER=your-username
PERC_CMS_PASS_CMD=pass show percussion/cms

# Windows (PowerShell SecretManagement or DPAPI Import-Clixml)
# PERC_CMS_PASS_CMD=pwsh -NoProfile -Command "Get-Secret -Name percussion-cms -AsPlainText"
# PERC_CMS_PASS_CMD=powershell -NoProfile -Command "(Import-Clixml $env:USERPROFILE\.config\percussion-cms\prod.cred.xml).GetNetworkCredential().Password"
```

Alternatively, `perc_cms.py` also supports `~/.netrc` (`~/_netrc` on Windows) and interactive `getpass` prompts in a TTY (`PERC_CMS_PASS` env var is a last-resort CI/headless fallback).

> **Important:** Percussion CMS requires the `RX_USEBASICAUTH: true` header for HTTP Basic Auth on `/Rhythmyx/rest/*` endpoints (`scripts/perc_cms.py` sends this automatically).

## Common Commands

```bash
# List sites
./scripts/perc_cms.py --profile prod sites

# Inspect a page (regions, widgets, SEO, Additional Code, workflow)
./scripts/perc_cms.py --profile prod page inspect MySite/Folder/page.html

# Preview a widget HTML update (--dry-run first)
./scripts/perc_cms.py --profile prod page set-widget MySite/Folder/page.html \
  --region right-content --widget main-body-html --field html \
  --value-file /tmp/content.html --dry-run

# Update SEO metadata & Additional Head Code
./scripts/perc_cms.py --profile prod page set-meta MySite/Folder/page.html --meta-description "..."
./scripts/perc_cms.py --profile prod page set-code MySite/Folder/page.html --head-file /tmp/head.html

# Publish a single page
./scripts/perc_cms.py --profile prod page publish MySite/Folder/page.html
```

Pre-write JSON backups are automatically saved to `perc-cms-backups` under the OS temp directory.
