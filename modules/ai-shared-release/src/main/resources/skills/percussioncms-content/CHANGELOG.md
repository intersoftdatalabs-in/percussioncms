# Changelog — `percussioncms-content`

## 8.2.0 — 2026-12-10

- Added `percussioncms-content` skill (`SKILL.md`, `README.md`, `scripts/perc_cms.py`, `references/rest-api.md`) ported from v8.1.9.
- Supports HTTP Basic Auth with `RX_USEBASICAUTH: true` and Jackson root-element JSON wrapping (`{"Page": ...}`, `{"Asset": ...}`).
- Provides `sites`, `folder get`, `page get|inspect|set-meta|set-code|set-widget|put|approve-folder|submit-folder|publish`, `asset get|put|upload`, and `edition publish`, with `--dry-run` diffs and automatic pre-write JSON backups.
