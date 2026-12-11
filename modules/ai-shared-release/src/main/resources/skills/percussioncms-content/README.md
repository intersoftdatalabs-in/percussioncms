# `percussioncms-content` Skill

Agent skill and CLI helper (`scripts/perc_cms.py`) for inspecting, updating, approving, and publishing Percussion CMS content via the `/Rhythmyx/rest` REST API.

## Quick Setup

Create a `chmod 600` profile file (for example `~/.config/percussion-cms/prod.env`):

```ini
PERC_CMS_URL=https://cms.example.com:9991/Rhythmyx
PERC_CMS_USER=your-username
PERC_CMS_PASS=your-password
```

Or export `PERC_CMS_URL`, `PERC_CMS_USER`, and `PERC_CMS_PASS` in your environment.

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

Pre-write JSON backups are automatically saved to `/tmp/perc-cms-backups/`.
