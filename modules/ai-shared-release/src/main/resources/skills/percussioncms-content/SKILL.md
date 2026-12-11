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

[perc_cms.py](./scripts/perc_cms.py) reads connection settings from a named profile (`--profile <name>` at `~/.config/percussion-cms/<name>.env`, `chmod 600`) or environment variables (`PERC_CMS_URL`, `PERC_CMS_USER`, plus optional `--url` / `--user` CLI flags).

Password resolution order (in-memory only; never passed on CLI or logged):
1. **`PERC_CMS_PASS_CMD`** *(recommended)* — runs a secret-store command and reads the first line:
   - **Linux / macOS (`pass`, `mkd-secrets`, `op`):**
     ```ini
     PERC_CMS_URL=https://percussioncms.example.com:9991/Rhythmyx
     PERC_CMS_USER=admin1
     PERC_CMS_PASS_CMD=pass show percussion/cms
     ```
   - **Windows (PowerShell `SecretManagement` or DPAPI `Import-Clixml`):**
     ```ini
     PERC_CMS_PASS_CMD=pwsh -NoProfile -Command "Get-Secret -Name percussion-cms -AsPlainText"
     # Or built-in DPAPI (one-time: Get-Credential | Export-Clixml "$env:USERPROFILE\.config\percussion-cms\prod.cred.xml"):
     # PERC_CMS_PASS_CMD=powershell -NoProfile -Command "(Import-Clixml $env:USERPROFILE\.config\percussion-cms\prod.cred.xml).GetNetworkCredential().Password"
     ```
2. **`~/.netrc` / `~/_netrc`** (`chmod 600`, matched by CMS hostname).
3. **Interactive `getpass` prompt** when running in a TTY.
4. **`PERC_CMS_PASS`** env var (last-resort CI/headless fallback only).

**Rules:**
- Prefer `PERC_CMS_PASS_CMD`, `~/.netrc`, or `getpass`—do **not** store plaintext passwords in `.env` files or export `PERC_CMS_PASS` in interactive shells.
- Never print, echo, log, or commit secrets or `.env` profile contents.
- If credentials are not configured, ask the user to set up `~/.config/percussion-cms/<name>.env` (`chmod 600`) with `PERC_CMS_PASS_CMD` or `~/.netrc`.

## Safety Guardrails (Mandatory)

1. **Inspect before editing:** Always `GET` the existing page or asset first (`page inspect` / `page get` / `asset get`) and check `workflow.checkedOut` and `workflow.checkedOutUser`. Do not overwrite an item checked out by another user without explicit confirmation.
2. **Dry-run first:** Always run `page set-meta`, `page set-code`, `page set-widget`, `page put`, or `asset put` with `--dry-run` first and review the unified diff before writing.
3. **Automatic backups:** Every non-dry-run `PUT` automatically saves a pre-write JSON backup to `perc-cms-backups` under the OS temp directory (`tempfile.gettempdir()`, override with `--backup-dir`).
4. **Check active theme CSS for `<code>` and custom classes:** Some Percussion themes (e.g. `modern.css`) style `code` as `display: block; overflow: hidden; padding: 1rem;`, which clips inline `<code>` tags, and custom classes (`.perc-ver`, `.perc-callout`) render unstyled unless defined. When injecting HTML into `percRawHtml` widgets, inspect the live page's stylesheets and add scoped overrides in `code.head` if needed.
5. **Confirm bulk or publishing actions:** Require explicit user confirmation before running bulk workflow transitions (`page approve-folder`, `page submit-folder`), `DELETE` operations, or `edition publish`.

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
