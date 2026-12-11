---
name: percussioncms-content
version: 8.2.0
description: >-
  Use this skill whenever the user asks to read, inspect, create, update, edit,
  approve, or publish pages, page metadata/SEO/head code, widget content,
  shared assets, or folders in a Percussion CMS instance via its /Rhythmyx/rest
  REST API.
---

# Percussion CMS Content Management

Safely inspect, update, approve, and publish content in a Percussion CMS instance using the `/Rhythmyx/rest` REST API via [perc_cms.py](./scripts/perc_cms.py).

For full endpoint paths, JSON DTO schemas, and API caveats, see [rest-api.md](./references/rest-api.md).

## Authentication & Profiles

[perc_cms.py](./scripts/perc_cms.py) reads connection settings from either:

1. **Named profile (`--profile <name>`):** `~/.config/percussion-cms/<name>.env` (`chmod 600`), with `KEY=VALUE` lines:
   ```ini
   PERC_CMS_URL=https://percussioncms.example.com:8443/Rhythmyx
   PERC_CMS_USER=admin1
   PERC_CMS_PASS=your-password
   # Optional for dev/self-signed certs only:
   # PERC_CMS_INSECURE=true
   ```
2. **Environment variables:** `PERC_CMS_URL`, `PERC_CMS_USER`, and `PERC_CMS_PASS` (plus optional `--url` and `--user` CLI flags; password is never passed on the command line).

**Rules:**
- Never print, echo, log, or commit `PERC_CMS_PASS` or `.env` profile contents.
- If credentials are not configured, ask the user to export `PERC_CMS_URL`/`PERC_CMS_USER`/`PERC_CMS_PASS` or create `~/.config/percussion-cms/<name>.env` with `chmod 600`.

## Safety Guardrails (Mandatory)

1. **Inspect before editing:** Always `GET` the existing page or asset first (`page inspect` / `page get` / `asset get`) and check `workflow.checkedOut` and `workflow.checkedOutUser`. Do not overwrite an item checked out by another user without explicit confirmation.
2. **Dry-run first:** Always run `page set-meta`, `page set-code`, `page set-widget`, `page put`, or `asset put` with `--dry-run` first and review the unified diff before writing.
3. **Automatic backups:** Every non-dry-run `PUT` automatically saves a pre-write JSON backup to `/tmp/perc-cms-backups/` (override with `--backup-dir`).
4. **Confirm bulk or publishing actions:** Require explicit user confirmation before running bulk workflow transitions (`page approve-folder`, `page submit-folder`), `DELETE` operations, or `edition publish`.

## Common Workflows

All commands below accept `--profile <name>` (or use env vars):

### 1. Discover Sites & Folders
```bash
./scripts/perc_cms.py --profile prod sites
./scripts/perc_cms.py --profile prod folder get MySite/releases/8.1.8
```

### 2. Inspect a Page (Regions, Widgets, SEO, Code, Workflow)
```bash
./scripts/perc_cms.py --profile prod page inspect MySite/releases/8.1.8/my-page.html
./scripts/perc_cms.py --profile prod page get MySite/releases/8.1.8/my-page.html --out /tmp/page.json
```

### 3. Update Page Metadata / SEO
```bash
# Preview diff first:
./scripts/perc_cms.py --profile prod page set-meta MySite/releases/8.1.8/my-page.html \
  --browser-title "New Title" \
  --meta-description "Summary for search engines." \
  --dry-run

# Apply update:
./scripts/perc_cms.py --profile prod page set-meta MySite/releases/8.1.8/my-page.html \
  --browser-title "New Title" \
  --meta-description "Summary for search engines."
```

### 4. Update Page Additional Code (`head`, `afterStart`, `beforeClose`)
```bash
./scripts/perc_cms.py --profile prod page set-code MySite/releases/8.1.8/my-page.html \
  --head-file /tmp/head-snippet.html --dry-run
```

### 5. Update a Widget's Content Field on a Page
First run `page inspect` to see exact region names, widget IDs/names/types, and `asset.fields` names (for example, `html` on a Rich Text or HTML widget).
```bash
# Preview diff first:
./scripts/perc_cms.py --profile prod page set-widget MySite/releases/8.1.8/my-page.html \
  --region perc-content \
  --widget percRichText \
  --field html \
  --value-file /tmp/content.html \
  --dry-run

# Apply update:
./scripts/perc_cms.py --profile prod page set-widget MySite/releases/8.1.8/my-page.html \
  --region perc-content \
  --widget percRichText \
  --field html \
  --value-file /tmp/content.html
```

### 6. Create or Replace a Page from JSON
```bash
./scripts/perc_cms.py --profile prod page put MySite/releases/8.1.8/new-page.html \
  --json-file /tmp/new-page.json --create --dry-run
```

### 7. Shared Assets (Metadata & Binary Upload)
```bash
./scripts/perc_cms.py --profile prod asset get Assets/uploads/guide.pdf --out /tmp/asset.json
./scripts/perc_cms.py --profile prod asset upload Assets/uploads/guide.pdf --file ./guide.pdf --force-checkout
./scripts/perc_cms.py --profile prod asset put Assets/uploads/guide.pdf --json-file /tmp/asset.json --dry-run
```

### 8. Workflow & Publishing (Confirm with User First)
```bash
./scripts/perc_cms.py --profile prod page submit-folder MySite/releases/8.1.8
./scripts/perc_cms.py --profile prod page approve-folder MySite/releases/8.1.8
./scripts/perc_cms.py --profile prod page publish MySite/releases/8.1.8/my-page.html
./scripts/perc_cms.py --profile prod edition publish 301
```

## Verification

1. After any `PUT` or `POST`, re-run `page inspect <path>` (or `asset get <path>`) to confirm the updated fields and workflow state persisted on the server.
2. After running `edition publish`, verify the live published URL with `curl` (HTTP 200 and expected content).
