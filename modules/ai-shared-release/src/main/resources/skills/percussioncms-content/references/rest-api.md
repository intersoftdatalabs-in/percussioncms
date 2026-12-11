# Percussion CMS `/Rhythmyx/rest` API Reference

Verified against `rest/src/main/java/com/percussion/rest/`.

## Base URL & Authentication

- **Base URL:** `https://<host>:<port>/Rhythmyx/rest` (HTTP Basic Auth with a CMS user that has Edit/Approve/Publish permissions as needed).
- **Required Basic Auth Header:** Include `RX_USEBASICAUTH: true` on every HTTP Basic Auth request (`IPSHtmlParameters.SYS_USE_BASIC_AUTH` / `PSBasicAuthenticator.java`); otherwise Percussion CMS may redirect to form-based login instead of authenticating via Basic Auth.
- **Root-Element JSON Wrapping:** Percussion CMS uses Jackson root wrapping on REST responses and `PUT` payloads—for example `{"Page": {...}}`, `{"Asset": {...}}`, `{"Folder": {...}}`, and `{"SiteList": [...]}`.
- **Path normalization:** For `/pages/*` endpoints, leading `/` and `Sites/` prefixes are stripped automatically by `PagesResource.normalizePath`, so `MySite/Folder/page.html` is the canonical format.

---

## Endpoints

### Sites & Editions
| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/sites/` | List all sites (`SiteList`). |
| `POST` | `/editions/{id}/publish` | Trigger publish for Edition `id`; returns `PublishResponse`. |

### Folders
| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/folders/{guid}` | Get folder by GUID. |
| `GET` | `/folders/by-path/{folderpath}` | Get folder by site path (`MySite/FolderA`) or asset path (`Assets/uploads`). |
| `PUT` | `/folders/by-path/{folderpath}` | Create or update a folder (omit `id` when creating). |
| `DELETE` | `/folders/by-path/{folderpath}` | Delete a folder. |
| `DELETE` | `/folders/item/{itempath}` | Delete a folder item. |

### Pages
| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/pages/{id}` | Get `Page` JSON by ID. |
| `GET` | `/pages/by-path/{pagepath}` | Get `Page` JSON by `siteName/folderPath/pageName`. |
| `PUT` | `/pages/by-path/{pagepath}` | Create or update a `Page` from JSON. |
| `POST` | `/pages/rename/{pagepath}/{name}` | Rename a page. |
| `POST` | `/pages/change-template` | Change a page's template (posts a `Page` JSON). |
| `DELETE` | `/pages/by-path/{pagepath}` | Delete a page. |
| `POST` | `/pages/approve-all/{folderPath}` | Approve all non-archived pages under `folderPath`. |
| `POST` | `/pages/submit-all/{folderPath}` | Submit all pages under `folderPath` to Review. |
| `POST` | `/pages/archive-all/{folderPath}` | Archive all pages under `folderPath`. |
| `GET` | `/pages/reports/all-pages/{siteFolderPath}` | Download CSV report of all pages. |
| `GET` | `/Rhythmyx/services/sitemanage/publish/page/{id}` | Publish a single page now (or `/page/staging/{id}` for staging). |

### Shared Assets
| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/assets/by-path/{assetpath}` | Get shared `Asset` JSON (e.g. `Assets/uploads/file.jpg`). |
| `PUT` | `/assets/by-path/{assetpath}` | Create or update shared `Asset` metadata/fields from JSON. |
| `DELETE` | `/assets/by-path/{assetpath}` | Delete shared asset by path. |
| `GET` | `/assets/binary/{assetpath}` | Download binary content for a file/image/flash asset. |
| `POST` | `/assets/binary/{assetpath}/{forceCheckOut}` | Upload binary (`multipart/form-data`, optional `?assetType=file\|image\|flash`). |

---

## Key JSON DTO Shapes

### `Page`
```json
{
  "id": "16777215-101-1234",
  "name": "my-page.html",
  "siteName": "MySite",
  "folderPath": "releases/8.1.8",
  "displayName": "My Page",
  "templateName": "MyTemplate",
  "summary": "...",
  "workflow": {
    "name": "Default Workflow",
    "state": "Quick Edit",
    "checkedOut": false,
    "checkedOutUser": null
  },
  "seo": {
    "browserTitle": "My Page Title",
    "metaDescription": "Page description",
    "hideSearch": false,
    "tags": [],
    "categories": []
  },
  "code": {
    "head": "",
    "afterStart": "",
    "beforeClose": ""
  },
  "body": [
    {
      "name": "perc-content",
      "type": "TEMPLATE",
      "editable": true,
      "widgets": [
        {
          "id": "12345",
          "name": "RichTextWidget",
          "type": "percRichText",
          "scope": "local",
          "editable": true,
          "asset": {
            "fields": [
              { "name": "html", "value": "<p>Content</p>" }
            ]
          }
        }
      ]
    }
  ]
}
```

### `Asset`
- `fields` is an array of `{ "name": "<fieldName>", "value": "<value>" }` objects (`AssetFieldList`).
- `id`, `name`, `type`, `folderPath`, `workflow`, `lastModifiedDate`, `createdDate`, `links`, `image`, `thumbnail`, `file`, `flash`.

---

## Important API Caveats

1. **`LocationMismatchException` on `PUT /pages/by-path/{pagepath}`:** `page.siteName`, `page.folderPath`, and `page.name` in the JSON body must match the URL path (or be `null`).
2. **Creating new pages/folders:** Omit `id` from the JSON payload when creating a new page or folder.
3. **`templateName` is read-only on `PUT /pages/by-path/...`:** Use `POST /pages/change-template` to change a page's template.
4. **Binary assets:** `PUT /assets/by-path/{assetpath}` cannot upload binary data; upload the binary first via `POST /assets/binary/{assetpath}/{forceCheckOut}`, then update metadata fields via `PUT` if needed.
