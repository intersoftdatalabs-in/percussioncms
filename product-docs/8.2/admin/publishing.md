---
id: admin-publishing
title: Publishing
description: Publishing content and delivery targets in Percussion CMS 8.2
version: "8.2"
order: 43
tags: [admin, publishing]
---

# Publishing

Publishing is how Percussion turns assembled content into deliverables for websites and other
channels (static files, FTP, database, custom locations).

## Concepts

| Term | Meaning |
|------|---------|
| **Publish** | Run assembly for selected content and write results to configured destinations |
| **Edition / pub job** | Configured unit of work (what, where, when) |
| **Delivery location** | Filesystem path, FTP, or other target for assembled output |
| **Delivery Tier Service (DTS)** | Optional dynamic services (forms, comments, membership, metadata, polls, …) used by published sites |

## Operator workflow

1. Ensure content is in an **approved** (or otherwise publishable) workflow state.
2. Select the Site and publish scope (incremental vs full, as configured).
3. Run the publish job from the admin UI or scheduled task.
4. Verify logs for assembly errors and missing resources.
5. Spot-check delivered files or the live site.

Directory / Faculty Directory pages list people by **query** (organization and department on `percPerson`), not by unlinking members from the Directory asset. After a person is correctly non-matching, use full site publish or an explicit page publish, then purge CDN if disk HTML is clean but HTTP is stale. Procedure: [Faculty Directory membership and publish](id:admin-faculty-directory).

### Diagnose a failed or cancelled publish (Publishing shell)

From **Publish** (`spa.jsp?entry=publish`), **Status** lists active jobs plus recent failed or interrupted jobs with a **Failed** / **Cancelled** state and the failure reason. A failed job row keeps its **Retry** action when the site and publish server are known, and opening its job detail (**View logs**) jumps to **Logs** with that job's details open. **Logs** loads the recent publish log window automatically when the section opens, shows a **Reason** column for failed or cancelled rows, and includes cancelled jobs in the **Failed** status filter. Jobs that were interrupted before writing a completion state appear as **Failed** with an interruption reason instead of a blank row.

When an edition task fails during a publish — for example, the built-in Ant copy step cannot write to a missing or unreachable file-server folder — the job ends as **Completed with failures** and the failing task's message is stored as the job's reason, so **Status**, **Logs**, and publish history name the failed task and underlying copy error instead of reporting **Completed** with no reason. An explicit cancel or abort message still takes precedence over the task reason, and the same reason is not recorded twice.

If you start a full or incremental publish while the same edition is still running, the shell shows a plain-language message that a publish job is already running; stop the running job from **Status** (or **Runtime**) or wait for it to finish, then retry. Cancelled or error-aborted jobs no longer stay stuck as the current job, and a failed queue/cancel signal still ends the job in a terminal failed state so a new publish is not blocked.

### Operate the Publishing shell by keyboard (Publishing shell)

From **Publish** (`spa.jsp?entry=publish`), the section nav (**Sites**, **Status**, **Logs**,
**Design**, **Runtime**) is a single tab stop: **Tab** lands on the open section, then
**ArrowRight** / **ArrowLeft** move across the sections (wrapping at the ends) and open the
newly focused section, while **Home** / **End** jump to **Sites** / **Runtime**. Pointer
clicks keep working unchanged; the arrow keys are the keyboard equivalent of clicking a
section. When a panel has unsaved changes, the shell asks to confirm before the section
switches, and focus stays on the current section when the switch is cancelled. The
header subtitle (**Sites & servers first — Design and Runtime available when needed.**)
resolves through the session-locale TMX catalog (`PUBLISH_SUBTITLE` key, English default
shipped; other locales fall back to the English text until translated).

### Create a site (Publishing shell)

From **Publish** (`spa.jsp?entry=publish`), the **Sites** toolbar **Create site** button (and the
same action on the empty sites state) opens a name panel. **Create** posts `POST /services/sites`
with a `Site` body whose **name** is required. A successful create opens that site's workspace
so servers can be configured. **Cancel**, a blank name, and a name already on the list do not
call the server and do not open a workspace. HTTP **400** (invalid name), **403** (not Admin),
and **409** (name already exists) stay on the sites list with an error and do not open a
workspace. Copy of an existing site is a separate action.

### Rename the open site (Publishing shell)

From **Publish** (`spa.jsp?entry=publish`), open a site card, then **Rename site**.
**Rename** posts `POST /services/sites/{name}/rename` with a `RenameSiteRequest` body.
On success the workspace title shows the new name, and **Back** lists that name on the
sites cards. A site that does not yet have a site folder still renames the site record.
A site that already has a folder also updates that folder and navigation name. **Cancel**, a blank or unchanged name, and a name already used by another
site do not call the server and leave the title unchanged. HTTP **400** (invalid name),
**403** (not Admin), and **409** (name already exists) stay on the workspace with an
error. The title does not change. Create is a separate action.

### Copy the open site (Publishing shell)

From **Publish** (`spa.jsp?entry=publish`), open a site card, then **Copy site**.
**Copy** posts `POST /services/sitemanage/site/copy` with a `SiteCopyRequest` body
(`srcSite` is the open site, `copySite` is the new name). On success the workspace
title stays the source name. **Back** lists both the source and the new site.
**Cancel**, a blank or illegal name, the source name itself, and a name already on
the sites list do not call the server and do not add a card. HTTP **400** (invalid
name), **403** (not allowed), and **409** (name already exists or a copy is in
progress) stay on the workspace with an error. The source title does not change.
Copy of one delivery server, rename, and delete are separate actions.

### Edit the open site description (Publishing shell)

From **Publish** (`spa.jsp?entry=publish`), open a site card. The workspace shows the
site **Description** loaded from `GET /services/sites/{nameOrId}`. **Edit description**
opens a form. **Save** sends `PUT /services/sites/{nameOrId}` with the site name and
the trimmed description only (base URL and other fields are not sent). The workspace
shows the saved text. **Cancel**, and **Save** when the text is unchanged (including
a blank description that was already blank), do not call PUT. HTTP **400**, **403**,
and **409** stay on the form with an error and do not show a saved notice. Rename,
copy, delete, and base URL edits are separate actions.

### Edit the open site protocol (Publishing shell)

From **Publish** (`spa.jsp?entry=publish`), open a site card. The workspace shows the
site **Protocol** (`http` or `https`) loaded from `GET /services/sites/{nameOrId}`.
**Edit protocol** opens a form. **Save** sends `PUT /services/sites/{nameOrId}` with
the site name and `siteProtocol` only (description, base URL, and other fields are
not sent). The workspace shows the saved protocol, including after you leave and
reopen the site. **Cancel**, **Save** when the protocol is unchanged, and any value
other than `http` or `https` do not call PUT and do not show a saved notice. HTTP
**400**, **403**, and **409** stay on the form with an error and do not show a saved
notice. Description, base URL, rename, copy, and delete are separate actions.

### Edit the open site base URL (Publishing shell)

From **Publish** (`spa.jsp?entry=publish`), open a site card. The workspace shows the
site **Base URL** loaded from `GET /services/sites/{nameOrId}`. **Edit base URL**
opens a form. **Save** sends `PUT /services/sites/{nameOrId}` with the site name and
the trimmed base URL only (description and other fields are not sent). The value must
be an absolute `http` or `https` URL. The workspace shows the saved URL, including
after you leave and reopen the site. **Cancel**, **Save** when the URL is unchanged,
and an empty or invalid URL do not call PUT and do not show a saved notice. HTTP
**400**, **403**, and **409** stay on the form with an error and do not show a saved
notice. Description, rename, copy, and delete are separate actions.

### Edit the open site default document (Publishing shell)

From **Publish** (`spa.jsp?entry=publish`), open a site card. The workspace shows the
site **Default document** loaded from `GET /services/sites/{nameOrId}`. **Edit default
document** opens a form. **Save** sends `PUT /services/sites/{nameOrId}` with the site
name and the trimmed default document only (description, base URL, and other fields
are not sent). The workspace shows the saved value, including after you leave and
reopen the site. **Cancel**, **Save** when the value is unchanged, and an empty value
do not call PUT and do not show a saved notice. The site update contract ignores a
blank default document (it does not clear the stored value and does not return
**400** for blank). HTTP **400**, **403**, and **409** stay on the form with an error
and do not show a saved notice. Protocol, description, base
URL, rename, copy, and delete are separate actions.

### Edit the open site default file extension (Publishing shell)

From **Publish** (`spa.jsp?entry=publish`), open a site card. The workspace shows the
site **Default file extension** loaded from `GET /services/sites/{nameOrId}` (the wire
field is `defaultFileExtention`). **Edit default file extension** opens a form.
**Save** sends `PUT /services/sites/{nameOrId}` with the site name and the normalized
extension only (description, base URL, default document, and other fields are not
sent). A leading dot is dropped; the value must be 1–16 letters or digits (for
example `html`). The workspace shows the saved extension, including after you leave
and reopen the site. **Cancel**, **Save** when the extension is unchanged, and an
empty or invalid extension do not call PUT and do not show a saved notice. The site
update contract ignores a blank extension (it does not clear the stored value and
does not return **400** for blank). HTTP **400**, **403**, and **409** stay on the
form with an error and do not show a saved notice. Protocol, default document,
description, base URL, rename, copy, and delete are separate actions.

### Edit the open site folder root (Publishing shell)

From **Publish** (`spa.jsp?entry=publish`), open a site card. The workspace shows the
site **Folder root** loaded from `GET /services/sites/{nameOrId}`. **Edit folder root**
opens a form. **Save** sends `PUT /services/sites/{nameOrId}` with the site name and
`folderRoot` only (description, base URL, and other fields are not sent). Backslashes
are stored as `/`. The path must start with `/` (a leading `//` is kept, as in
`//Sites/Name`), must include at least one folder name, and must not contain empty,
`.` , or `..` segments. The workspace shows the saved path, including after you leave
and reopen the site. This updates the path stored on the site record. It does not
create the folder and it does not move items. **Cancel**, **Save** when the path is
unchanged, and an empty or invalid path do not call PUT and do not show a saved
notice. A blank or unsafe path sent to the server is HTTP **400** and does not change
the stored path. A path already used by another site is HTTP **409**. HTTP **400**,
**403**, and **409** stay on the form with an error and do not show a saved notice.
Protocol, file extension, description, base URL, rename, copy, and delete are
separate actions.

### Set the open site default workflow (Publishing shell)

From **Publish** (`spa.jsp?entry=publish`), open a site card. The workspace shows
the site **Default workflow** loaded from `GET /services/sites/{nameOrId}` (the
wire field is `workflowName`). **Edit default workflow** opens a list filled from
`GET /services/workflowmanagement/workflows/metadata`. **Save** sends
`PUT /services/sites/{nameOrId}` with the site name and that catalog
`workflowName` only (description, folder root, and other fields are not sent).
The workspace shows the saved workflow name, including after you leave and
reopen the site. The saved notice appears only after that PUT succeeds.
**Cancel**, **Save** when the name is unchanged, and an empty choice do not call
PUT and do not show a saved notice. A name that is not in the catalog is not
sent. An unknown workflow name on the server is HTTP **400** and does not change
the folder workflow. HTTP **400**, **403**, and **409** stay on the form with an
error and do not show a saved notice. The site must already have a site folder;
this action sets the folder workflow. It does not edit workflow transitions.
Folder root, the page-based flag, and site delete are separate actions.

### Edit the open site canonical distribution (Publishing shell)

From **Publish** (`spa.jsp?entry=publish`), open a site card. The workspace shows the
site **Canonical distribution** (`pages` or `sections`) loaded from
`GET /services/sites/{nameOrId}` (the wire field is `canonicalDist`). **Edit canonical
distribution** opens a form. **Save** sends `PUT /services/sites/{nameOrId}` with the
site name and `canonicalDist` only (description, base URL, protocol, and other fields
are not sent). The value must be `pages` or `sections`. The workspace shows the saved
value, including after you leave and reopen the site. **Cancel**, **Save** when the
value is unchanged, and a blank or unsupported value do not call PUT and do not show a
saved notice. When `canonicalDist` is present on update, a blank or unsupported value
is **400** and does not change the stored value. Omitting the field leaves the stored
value unchanged (the wire default of `pages` is not an implicit write). HTTP **400**,
**403**, and **409** stay on the form with an error and do not show a saved notice.
Protocol, default document, default file extension, description, base URL, rename,
copy, and delete are separate actions. The canonical replace flag is a separate
setting.

### Toggle canonical URL replace (Publishing shell)

From **Publish** (`spa.jsp?entry=publish`), open a site card. The workspace shows
whether canonical URLs replace the rendered location (**yes** or **no**), loaded from
`GET /services/sites/{nameOrId}` (the wire field is `canonicalReplace`). **Edit canonical
URL replace** opens a checkbox. **Save** sends `PUT /services/sites/{nameOrId}` with the
site name and `canonicalReplace` only (description, base URL, `canonicalDist`, and other
fields are not sent). The workspace shows **yes** or **no** for the saved boolean,
including after you leave and reopen the site. The saved notice appears only after that
PUT succeeds. **Cancel** restores the previous value and does not call PUT. **Save** when
the checkbox matches the loaded value does not call PUT and does not show a saved notice.
Omitting `canonicalReplace` on update leaves the stored boolean unchanged (the wire
default of `true` is not an implicit write). HTTP **400**, **403**, and **409** stay on
the form with an error and do not show a saved notice. Canonical distribution, protocol,
default document, description, base URL, rename, copy, and delete are separate actions.

### Toggle canonical tag rendering (Developer → Sites)

Canonical tag rendering is controlled by the site-level boolean flag loaded from
`GET /services/sites/{nameOrId}` (the wire field is `canonical`, the REST name for the
legacy `isCanonical` property) and saved with `PUT /services/sites/{nameOrId}`. On
**Developer → Sites**, open a site, click **Edit** on the **General** tab, toggle
**Canonical**, and **Save**. The saved state appears in the site catalog **Flags**
column as **Canonical** (plus **Page-based** when the site is page-based) and survives a
reload. **Cancel** restores the previously loaded value without writing. Omitting
`canonical` on update preserves the stored flag, so unrelated partial site saves never
reset it; a create request that omits the flag uses the wire default `true`. Canonical
distribution (`canonicalDist`, `pages` or `sections`) and canonical URL replace
(`canonicalReplace`) are separate settings and are also editable from
**Developer → Sites** alongside this flag; **Page-based** stays read-only there
because the Publishing toggle above owns the site type.

### Set the open site page-based flag (Publishing shell)

From **Publish** (`spa.jsp?entry=publish`), open a site card. The workspace shows
whether the site is page-based (**yes** or **no**), loaded from
`GET /services/sites/{nameOrId}` (the wire field is `pageBasedSite`). **Edit
page-based** opens a checkbox. **Save** sends `PUT /services/sites/{nameOrId}` with
the site name and `pageBasedSite` only (description, base URL, canonical settings,
and other fields are not sent). The workspace shows **yes** or **no** for the saved
boolean, including after you leave and reopen the site. The saved notice appears
only after that PUT succeeds. **Cancel** restores the previous value and does not
call PUT. **Save** when the checkbox matches the loaded value does not call PUT and
does not show a saved notice. Omitting `pageBasedSite` on update leaves the stored
boolean unchanged (the wire default of `false` is not an implicit write). HTTP
**400**, **403**, and **409** stay on the form with an error and do not show a saved
notice. Folder root, default workflow, site create, and site delete are separate
actions.

### Edit additional head content (Publishing shell)

From **Publish** (`spa.jsp?entry=publish`), open a site card. The workspace shows
**Additional head content** loaded from `GET /services/sites/{nameOrId}` as plain
text. The shell does not insert or run that markup. **Edit additional head content**
opens a form. **Save** sends `PUT /services/sites/{nameOrId}` with the site name and
`siteAdditionalHeadContent` only (description, base URL, canonical settings, and
other fields are not sent). A blank value clears the stored content. The workspace
shows the saved text, including after you leave and reopen the site. **Cancel**, and
**Save** when the text is unchanged (including content that was already blank), do
not call PUT. HTTP **400**, **403**, and **409** stay on the form with an error and
do not show a saved notice. Before-body and after-body snippets are not edited here.

### Delete the open site (Publishing shell)

From **Publish** (`spa.jsp?entry=publish`), open a site card, then **Delete site**.
**Delete** sends `DELETE /services/sites/{nameOrId}` only after you confirm.
On success the shell leaves the site workspace and refreshes the sites list so
the deleted site is gone. **Cancel** closes the confirm panel and does not call
DELETE. HTTP **403** (not Admin), **404** (site already gone), and **409**
(the site is still in use) stay on the workspace with an error and do not
claim the site was deleted. Rename, copy, and delivery-server delete are
separate actions.

### Search the Sites list (Publishing shell)

From **Publish** (`spa.jsp?entry=publish`), the **Sites** section lists sites as cards (or a list).
Use **Filter Sites** to narrow the list by **name** or **id** (case-insensitive substring). Clearing
the box restores the full list. A search with no matches shows an empty state; it does not hide the
filter. Open a remaining card to configure servers and run Incremental / Full publish. Logs search
is a separate **Logs** filter (not this Sites box).

### Save a site delivery server (Sites)

From **Publish** (`spa.jsp?entry=publish`), open a **site** card, then **Add** (or **Edit Server**).
Enter a **server name** (required), production vs staging, File vs Database, driver fields, then
**Save**. A folder typed for a File driver (including FTP) is stored with that server. Unsaved
field edits mark the form dirty; leaving the editor prompts to discard. The shell
posts `POST …/publishmanagement/servers/{siteId}/{serverName}` (create) or
`PUT …/publishmanagement/servers/{siteId}/{serverId}` (update).

HTTP **403** (not Admin or Designer) and **409** (publish server name already exists on the site)
are shown in the server editor error region — not as a successful save. Incremental / Full publish
and Design delivery-type save are separate actions.

### Set the FTP delivery-server host (Sites)

From **Publish** (`spa.jsp?entry=publish`), open a site card and select a delivery server whose
driver is **FTP**. **Set host** edits only the server host. **Save host** sends
`PUT …/publishmanagement/servers/{siteId}/{serverId}` with only the `serverip` property. Port,
user, folder, and password stay as they were. The password is not shown and is not sent again.

A blank host is refused on the form (**FTP host is required**) and is not written. A host longer
than 255 characters is refused the same way. **Cancel** does not call the server and keeps the
previous host. HTTP **400**, **403**, and **409** stay on the form and keep the previous host.

**FTPS**, **SFTP**, Amazon S3, and a **Local** driver do not use this save. Choosing **Set host**
on a Local server does not change that server's folder. Full server edit remains **Edit Server**.
A site with no default delivery server can still save an FTP host; that save does not assign the
default.

### Set the SFTP delivery-server host (Sites)

From **Publish** (`spa.jsp?entry=publish`), open a site card and select a delivery server whose
driver is **SFTP**. **Set host** edits only the server host. **Save host** sends
`PUT …/publishmanagement/servers/{siteId}/{serverId}` with only the `serverip` property. Port,
user id, and folder stay as they were. The passphrase and private key are not shown and are not
sent again.

A blank host is refused on the form (**SFTP host is required**) and is not written. A host longer
than 255 characters is refused the same way. **Cancel** does not call the server and keeps the
previous host. HTTP **400**, **403**, and **409** stay on the form and keep the previous host.
The new host is shown only after a successful save.

**FTP**, **FTPS**, Amazon S3, database drivers, and a **Local** driver do not use this save.
Choosing **Set host** on a Local or FTP server does not change that server's folder or FTP host.
Full server edit remains **Edit Server**.

### Set the FTPS delivery-server host (Sites)

From **Publish** (`spa.jsp?entry=publish`), open a site card and select a delivery server whose
driver is **FTPS**. **Set host** edits only the server host. **Save host** sends
`PUT …/publishmanagement/servers/{siteId}/{serverId}` with only the `serverip` property. Port,
user id, and folder stay as they were. The passphrase and private key are not shown and are not
sent again.

A blank host is refused on the form (**FTPS host is required**) and is not written. A host longer
than 255 characters is refused the same way. **Cancel** does not call the server and keeps the
previous host. HTTP **400**, **403**, and **409** stay on the form and keep the previous host.
The new host is shown only after a successful save.

**FTP**, **SFTP**, Amazon S3, database drivers, and a **Local** driver do not use this save.
Choosing **Set host** on a Local, FTP, or SFTP server does not change that server's folder,
FTP host, or SFTP host. Full server edit remains **Edit Server**.

### Set the SFTP delivery-server port (Sites)

From **Publish** (`spa.jsp?entry=publish`), open a site card and select a delivery server whose
driver is **SFTP**. **Set port** edits only the server port. **Save port** sends
`PUT …/publishmanagement/servers/{siteId}/{serverId}` with only the `port` property. Host, user
id, and folder stay as they were. The passphrase and private key are not shown and are not sent
again.

A blank port is refused on the form (**SFTP port is required**) and is not written. A port that
is not only digits is refused (**SFTP port must contain only digits**) and is not written.
**Cancel** does not call the server and keeps the previous port. HTTP **400**, **403**, and
**409** stay on the form and keep the previous port. The new port is shown only after a
successful save.

**FTP**, **FTPS**, Amazon S3, database drivers, and a **Local** driver do not use this save.
Choosing **Set port** on a Local or FTP server does not change that server's folder or FTP port.
Host-only save and full server edit (**Edit Server**) stay separate.

### Set the FTPS delivery-server port (Sites)

From **Publish** (`spa.jsp?entry=publish`), open a site card and select a delivery server whose
driver is **FTPS**. **Set port** edits only the server port. **Save port** sends
`PUT …/publishmanagement/servers/{siteId}/{serverId}` with only the `port` property. Host, user
id, and folder stay as they were. The passphrase and private key are not shown and are not sent
again.

A blank port is refused on the form (**FTPS port is required**) and is not written. A port that
is not only digits is refused (**FTPS port must contain only digits**) and is not written.
**Cancel** does not call the server and keeps the previous port. HTTP **400**, **403**, and
**409** stay on the form and keep the previous port. The new port is shown only after a
successful save.

**FTP**, **SFTP**, Amazon S3, database drivers, and a **Local** driver do not use this save.
Choosing **Set port** on an FTP or SFTP server does not change that server's folder, FTP port,
or SFTP port. Host-only save and full server edit (**Edit Server**) stay separate.

### Set the FTPS delivery-server user id (Sites)

From **Publish** (`spa.jsp?entry=publish`), open a site card and select a delivery server whose
driver is **FTPS**. **Set user id** edits only the server user id. **Save user id** sends
`PUT …/publishmanagement/servers/{siteId}/{serverId}` with only the `userid` property. Host,
port, and folder stay as they were. The passphrase and private key are not shown and are not
sent again.

A blank user id is refused on the form (**FTPS user id is required**) and is not written. A
user id longer than 255 characters is refused the same way. **Cancel** does not call the
server and keeps the previous user id. HTTP **400**, **403**, and **409** stay on the form
and keep the previous user id. The new user id is shown only after a successful save.

**FTP**, **SFTP**, Amazon S3, database drivers, and a **Local** driver do not use this save.
Choosing **Set user id** on an FTP or SFTP server does not change that server's folder, FTP
user id, or SFTP username. Host-only save, port-only save, and full server edit (**Edit
Server**) stay separate.

### Set the FTPS delivery-server folder (Sites)

From **Publish** (`spa.jsp?entry=publish`), open a site card and select a delivery server whose
driver is **FTPS**. **Set folder** edits only the remote folder. **Save folder** sends
`PUT …/publishmanagement/servers/{siteId}/{serverId}` with only the `folder` property. Host,
port, and user id stay as they were. The passphrase and private key are not shown and are not
sent again.

The folder is optional. A blank folder clears the stored folder. A folder longer than 255
characters is refused on the form (**FTPS folder must be 255 characters or fewer**) and is not
written. **Cancel** does not call the server and keeps the previous folder. HTTP **400**,
**403**, and **409** stay on the form and keep the previous folder. The new folder is shown
only after a successful save.

**FTP**, **SFTP**, Amazon S3, database drivers, and a **Local** driver do not use this save.
Choosing **Set folder** on an FTP or SFTP server does not change that server's FTP folder or
SFTP folder. Host-only save, port-only save, user-id-only save, and full server edit (**Edit
Server**) stay separate.

### Set the SFTP delivery-server username (Sites)

From **Publish** (`spa.jsp?entry=publish`), open a site card and select a delivery server whose
driver is **SFTP**. **Set username** edits only the server user id. **Save username** sends
`PUT …/publishmanagement/servers/{siteId}/{serverId}` with only the `userid` property. Host,
port, and folder stay as they were. The passphrase and private key are not shown and are not
sent again.

A blank username is refused on the form (**SFTP username is required**) and is not written. A
username longer than 255 characters is refused the same way. **Cancel** does not call the server
and keeps the previous username. HTTP **400**, **403**, and **409** stay on the form and keep
the previous username. The new username is shown only after a successful save.

**FTP**, **FTPS**, Amazon S3, database drivers, and a **Local** driver do not use this save.
Choosing **Set username** on a Local or FTP server does not change that server's folder or FTP
user id. The FTP username panel and other sibling panels stay separate, as does full server
edit (**Edit Server**).

### Set the SFTP delivery-server folder (Sites)

From **Publish** (`spa.jsp?entry=publish`), open a site card and select a delivery server whose
driver is **SFTP**. **Set folder** edits only the remote folder. **Save folder** sends
`PUT …/publishmanagement/servers/{siteId}/{serverId}` with only the `folder` property. Host,
port, and user id stay as they were. The passphrase and private key are not shown and are not
sent again.

The folder is optional. A blank folder clears the stored folder. A folder longer than 255
characters is refused on the form (**SFTP folder must be 255 characters or fewer**) and is not
written. **Cancel** does not call the server and keeps the previous folder. HTTP **400**,
**403**, and **409** stay on the form and keep the previous folder. The new folder is shown
only after a successful save.

**FTP**, **FTPS**, Amazon S3, database drivers, and a **Local** driver do not use this save.
Choosing **Set folder** on a Local or FTP server does not change that server's folder. Use
**Local folder** on the same Sites workspace for a Local driver and **FTP folder** for an FTP
driver. Host-only save, port-only save, user-id-only save, and full server edit (**Edit
Server**) stay separate.

### Set a database delivery-server host (Sites)

From **Publish** (`spa.jsp?entry=publish`), open a site card and select a delivery server whose
driver is **MYSQL**, **MSSQL**, or **Oracle**. **Set host** edits only the database host. **Save
host** sends `PUT …/publishmanagement/servers/{siteId}/{serverId}` with only the `server`
property. Port, user id, database name (or Oracle SID), server name, driver, and default flag
stay as they were. The password is not shown and is not sent again.

A blank host is refused on the form (**Database host is required**) and is not written. A host
longer than 255 characters is refused the same way. **Cancel** does not call the server and
keeps the previous host. HTTP **400**, **403**, and **409** stay on the form and keep the
previous host. The new host is shown only after a successful save.

**FTP**, **FTPS**, **SFTP**, Amazon S3, and a **Local** driver do not use this save. Choosing
**Set host** on a Local or FTP server does not change that server's folder or FTP host. Database
port and user-id saves and full server edit (**Edit Server**) stay separate.

### Set a database delivery-server port (Sites)

From **Publish** (`spa.jsp?entry=publish`), open a site card and select a delivery server whose
driver is **MYSQL**, **MSSQL**, or **Oracle**. **Set port** edits only the database port. **Save
port** sends `PUT …/publishmanagement/servers/{siteId}/{serverId}` with only the `port`
property. Host, user id, database name (or Oracle SID), server name, driver, and default flag
stay as they were. The password is not shown and is not sent again.

A blank port is refused on the form (**Database port is required**) and is not written. A port
that is not only digits is refused (**Database port must contain only digits**) and is not
written. **Cancel** does not call the server and keeps the previous port. HTTP **400**,
**403**, and **409** stay on the form and keep the previous port. The new port is shown only
after a successful save.

**FTP**, **FTPS**, **SFTP**, Amazon S3, and a **Local** driver do not use this save. Choosing
**Set port** on a Local or FTP server does not change that server's folder or FTP port. Database
host and user-id saves and full server edit (**Edit Server**) stay separate.

### Set a database delivery-server user id (Sites)

From **Publish** (`spa.jsp?entry=publish`), open a site card and select a delivery server whose
driver is **MYSQL**, **MSSQL**, or **Oracle**. **Set user id** edits only the database user id.
**Save user id** sends `PUT …/publishmanagement/servers/{siteId}/{serverId}` with only the
`userid` property. Host, port, database name (or Oracle SID), server name, driver, and default
flag stay as they were. The password is not shown and is not sent again.

A blank user id is refused on the form (**Database user id is required**) and is not written. A
user id longer than 255 characters is refused the same way. **Cancel** does not call the server
and keeps the previous user id. HTTP **400**, **403**, and **409** stay on the form and keep the
previous user id. The new user id is shown only after a successful save.

**FTP**, **FTPS**, **SFTP**, Amazon S3, and a **Local** driver do not use this save. Choosing
**Set user id** on a Local or FTP server does not change that server's folder or FTP user id.
Database host and port saves and full server edit (**Edit Server**) stay separate.

### Set a database delivery-server database name (Sites)

From **Publish** (`spa.jsp?entry=publish`), open a site card and select a delivery server whose
driver is **MYSQL** or **MSSQL**. **Set database name** edits only the database name. **Save
database name** sends `PUT …/publishmanagement/servers/{siteId}/{serverId}` with only the
`database` property. Host, port, user id, server name, driver, and default flag stay as they
were. The password is not shown and is not sent again.

A blank database name is refused on the form (**Database name is required**) and is not written.
A name longer than 255 characters is refused the same way. **Cancel** does not call the server
and keeps the previous database name. HTTP **400**, **403**, and **409** stay on the form and
keep the previous database name. The new database name is shown only after a successful save.

**Oracle** (SID), **FTP**, **FTPS**, **SFTP**, Amazon S3, and a **Local** driver do not use this
save. Choosing **Set database name** on an Oracle, Local, or FTP server does not change that
server's SID, folder, or FTP host. Oracle SID and MSSQL owner saves and full server edit
(**Edit Server**) stay separate.

### Set an Oracle delivery-server SID (Sites)

From **Publish** (`spa.jsp?entry=publish`), open a site card and select a delivery server whose
driver is **Oracle**. **Set Oracle SID** edits only the SID. **Save Oracle SID** sends
`PUT …/publishmanagement/servers/{siteId}/{serverId}` with only the `sid` property. Host, port,
user id, server name, driver, and default flag stay as they were. The password is not shown and
is not sent again.

A blank SID is refused on the form (**Oracle SID is required**) and is not written. A SID longer
than 255 characters is refused the same way. **Cancel** does not call the server and keeps the
previous SID. HTTP **400**, **403**, and **409** stay on the form and keep the previous SID. The
new SID is shown only after a successful save.

**MYSQL**, **MSSQL**, **FTP**, **FTPS**, **SFTP**, Amazon S3, and a **Local** driver do not use
this save. Choosing **Set Oracle SID** on a MySQL, Local, or FTP server does not change that
server's database name, folder, or FTP host. Database name, Oracle schema, and MSSQL owner saves
and full server edit (**Edit Server**) stay separate.

### Set an Oracle delivery-server schema (Sites)

From **Publish** (`spa.jsp?entry=publish`), open a site card and select a delivery server whose
driver is **Oracle**. **Set Oracle schema** edits only the schema. **Save Oracle schema** sends
`PUT …/publishmanagement/servers/{siteId}/{serverId}` with only the `schema` property. Host, port,
user id, SID, server name, driver, and default flag stay as they were. The password is not shown
and is not sent again.

A blank schema is refused on the form (**Oracle schema is required**) and is not written. A schema
longer than 255 characters is refused the same way. **Cancel** does not call the server and keeps
the previous schema. HTTP **400**, **403**, and **409** stay on the form and keep the previous
schema. The new schema is shown only after a successful save.

**MYSQL**, **MSSQL**, **FTP**, **FTPS**, **SFTP**, Amazon S3, and a **Local** driver do not use
this save. Choosing **Set Oracle schema** on a MySQL, Local, or FTP server does not change that
server's database name, folder, or FTP host. Database name, Oracle SID, and MSSQL owner saves and
full server edit (**Edit Server**) stay separate.

### Set an MSSQL delivery-server owner (Sites)

From **Publish** (`spa.jsp?entry=publish`), open a site card and select a delivery server whose
driver is **MSSQL**. **Set MSSQL owner** edits only the owner. **Save MSSQL owner** sends
`PUT …/publishmanagement/servers/{siteId}/{serverId}` with only the `owner` property. Host, port,
user id, database name, server name, driver, and default flag stay as they were. The password is
not shown and is not sent again.

A blank owner is refused on the form (**MSSQL owner is required**) and is not written. An owner
longer than 255 characters is refused the same way. **Cancel** does not call the server and
keeps the previous owner. HTTP **400**, **403**, and **409** stay on the form and keep the
previous owner. The new owner is shown only after a successful save.

**MYSQL**, **Oracle**, **FTP**, **FTPS**, **SFTP**, Amazon S3, and a **Local** driver do not use
this save. Choosing **Set MSSQL owner** on a MySQL, Oracle, Local, or FTP server does not change
that server's database name, SID, schema, folder, or FTP host. Database name, Oracle SID,
Oracle schema, and full server edit (**Edit Server**) stay separate.

### Set a database delivery-server password (Sites)

From **Publish** (`spa.jsp?entry=publish`), open a site card and select a delivery server whose
driver is **MYSQL**, **MYSQL8**, **MSSQL**, or **Oracle**. **Set password** edits only the server
password. **Save password** sends `PUT …/publishmanagement/servers/{siteId}/{serverId}` with only
the `password` property (base64-encoded in flight). Host, port, user id, database/SID, server
name, driver, and default flag stay as they were.

The stored password is never shown: the secret field always opens empty, the summary shows
only **Stored password is never shown**, and server responses carry a masked placeholder that
is never persisted as the secret.

An empty password is refused on the form (**Database password is required**) and is not written. A
password longer than 255 characters is refused the same way. **Cancel** does not call the server
and clears the typed secret. HTTP **400**, **403**, and **409** stay on the form and keep the
previous password.

**FTP**, **FTPS**, **SFTP**, Amazon S3, and a **Local** driver do not use this save. Choosing **Set
password** on a non-database server does not change that server. Host-only save, port-only save,
user-id-only save, database-name-only save, Oracle SID/schema saves, MSSQL owner save, and full
server edit (**Edit Server**) stay separate.

### Set a database delivery-server connection (Sites)

From **Publish** (`spa.jsp?entry=publish`), open a site card and select a delivery server whose
driver is **MYSQL**, **MYSQL8**, **MSSQL**, or **Oracle**. **Set connection** edits the database
host, user id, and password together. **Save connection** sends
`PUT …/publishmanagement/servers/{siteId}/{serverId}` with only the `server`, `userid`, and
`password` properties (the password base64-encoded in flight). Port, database/SID, server name,
driver, and default flag stay as they were.

The stored password is never shown: the secret field always opens empty, the summary shows
only **Stored password is never shown**, and server responses carry a masked placeholder that
is never persisted as the secret.

A blank host (**Database host is required**), a blank user id (**Database user id is required**),
or a blank password (**Database password is required**) is refused on the form and does not
write. Values longer than 255 characters are refused the same way. **Cancel** does not call the
server and clears the typed secret. HTTP **400**, **403**, and **409** stay on the form and keep
the previous host, user id, and password.

**FTP**, **FTPS**, **SFTP**, Amazon S3, and a **Local** driver do not use this save. Choosing
**Set connection** on a non-database server does not change that server. Single-field saves
(host-only, port-only, user-id-only, password-only, database name, Oracle SID/schema, MSSQL
owner) and full server edit (**Edit Server**) stay separate.

### Set an S3 delivery-server bucket (Sites)

From **Publish** (`spa.jsp?entry=publish`), open a site card and select a delivery server whose
driver is **AMAZONS3** (or **S3**). **Set S3 bucket** edits only the bucket. **Save S3 bucket**
sends `PUT …/publishmanagement/servers/{siteId}/{serverId}` with only the `bucketlocation`
property. Region, server name, driver, and default flag stay as they were. Access key and secret
key are not shown and are not sent again.

A blank bucket is refused on the form (**S3 bucket is required**) and is not written. A bucket
longer than 255 characters is refused the same way. **Cancel** does not call the server and keeps
the previous bucket. HTTP **400**, **403**, and **409** stay on the form and keep the previous
bucket. The new bucket is shown only after a successful save.

**MYSQL**, **MSSQL**, **Oracle**, **FTP**, **FTPS**, **SFTP**, and a **Local** driver do not use
this save. Choosing **Set S3 bucket** on a Local, Oracle, or FTP server does not change that
server's folder, schema, or FTP host. Region, access key, and secret key saves and full server
edit (**Edit Server**) stay separate.

### Set an S3 delivery-server region (Sites)

From **Publish** (`spa.jsp?entry=publish`), open a site card and select a delivery server whose
driver is **AMAZONS3** (or **S3**). **Set S3 region** edits only the region. **Save S3 region**
sends `PUT …/publishmanagement/servers/{siteId}/{serverId}` with only the `region` property.
Bucket, server name, driver, and default flag stay as they were. Access key and secret key are
not shown and are not sent again.

A blank region is refused on the form (**S3 region is required**) and is not written. A region
longer than 255 characters is refused the same way. **Cancel** does not call the server and
keeps the previous region. HTTP **400**, **403**, and **409** stay on the form and keep the
previous region. The new region is shown only after a successful save.

**MYSQL**, **MSSQL**, **Oracle**, **FTP**, **FTPS**, **SFTP**, and a **Local** driver do not use
this save. Choosing **Set S3 region** on a Local, Oracle, or FTP server does not change that
server's folder, schema, or FTP host. Bucket, access key, and secret key saves and full server
edit (**Edit Server**) stay separate.

### Set an S3 delivery-server access key (Sites)

From **Publish** (`spa.jsp?entry=publish`), open a site card and select a delivery server whose
driver is **AMAZONS3** (or **S3**). **Set S3 access key** edits only the access key.
**Save S3 access key** sends `PUT …/publishmanagement/servers/{siteId}/{serverId}` with only the
`accesskey` property (base64-encoded on the wire). Bucket, region, server name, driver, and
default flag stay as they were. The secret key is not sent again. The stored access key is never
shown: the form always opens empty, shows only **Stored access key is never shown.**, and clears
the typed key after a successful save. The server stores the new key encrypted.

A blank access key is refused on the form (**S3 access key is required**) and is not written. A
key longer than 255 characters is refused the same way. **Cancel** does not call the server and
keeps the previous key. HTTP **400**, **403**, and **409** stay on the form and keep the previous
key. The typed key is cleared — never displayed — after a successful save.

**MYSQL**, **MSSQL**, **Oracle**, **FTP**, **FTPS**, **SFTP**, and a **Local** driver do not use
this save. Choosing **Set S3 access key** on a Local, Oracle, or FTP server does not change that
server's folder, schema, or FTP host. Bucket, region, and secret key saves and full server edit
(**Edit Server**) stay separate.

### Set an S3 delivery-server secret key (Sites)

From **Publish** (`spa.jsp?entry=publish`), open a site card and select a delivery server whose
driver is **AMAZONS3** (or **S3**). **Set S3 secret key** edits only the secret key.
**Save S3 secret key** sends `PUT …/publishmanagement/servers/{siteId}/{serverId}` with only the
`securitykey` property (base64-encoded on the wire). Bucket, region, server name, driver, and
default flag stay as they were. The access key is not sent again. The stored secret key is never
shown: the form always opens empty, shows only **Stored secret key is never shown.**, and clears
the typed key after a successful save. The server stores the new key encrypted.

A blank secret key is refused on the form (**S3 secret key is required**) and is not written. A
key longer than 255 characters is refused the same way. **Cancel** does not call the server and
keeps the previous key. HTTP **400**, **403**, and **409** stay on the form and keep the previous
key. The typed key is cleared — never displayed — after a successful save.

**MYSQL**, **MSSQL**, **Oracle**, **FTP**, **FTPS**, **SFTP**, and a **Local** driver do not use
this save. Choosing **Set S3 secret key** on a Local, Oracle, or FTP server does not change that
server's folder, schema, or FTP host. Bucket, region, and access key saves and full server edit
(**Edit Server**) stay separate.

### Set an SFTP delivery-server private key (Sites)

From **Publish** (`spa.jsp?entry=publish`), open a site card and select a delivery server whose
driver is **SFTP**. **Set SFTP private key** edits only the private key. **Save SFTP private
key** sends `PUT …/publishmanagement/servers/{siteId}/{serverId}` with only the `privateKey`
property (base64-encoded on the wire). Host, port, user id, name, driver, and default flag stay
as they were. The passphrase is not sent again and is left unchanged.

The stored private key is never shown: the form always opens empty, shows only **Stored private
key is never shown.**, and clears the typed key after a successful save. The stored passphrase
is never shown by this save either. The server stores the new key as-is (the same storage as a
full server edit).

A blank private key is refused on the form (**SFTP private key is required**) and is not
written. A key longer than 255 characters is refused the same way. **Cancel** does not call the
server and keeps the previous key. HTTP **400**, **403**, and **409** stay on the form and keep
the previous key. The typed key is cleared — never displayed — after a successful save.

**MYSQL**, **MSSQL**, **Oracle**, **FTP**, **FTPS**, Amazon S3, and a **Local** driver do not use
this save. Choosing **Set SFTP private key** on a Local, Oracle, or FTP server does not change
that server's folder, schema, or FTP host. Folder, passphrase, and full server edit (**Edit
Server**) stay separate.

### Set an SFTP delivery-server passphrase (Sites)

From **Publish** (`spa.jsp?entry=publish`), open a site card and select a delivery server whose
driver is **SFTP**. **Set SFTP passphrase** edits only the key passphrase. **Save SFTP
passphrase** sends `PUT …/publishmanagement/servers/{siteId}/{serverId}` with only the
`password` property (base64-encoded on the wire; the stored driver selects the SFTP passphrase
save). Host, port, user id, folder, name, driver, and default flag stay as they were. The
private key is not sent again and is left unchanged.

The stored passphrase is never shown: the form always opens empty, shows only **Stored
passphrase is never shown.**, and clears the typed passphrase after a successful save. The
stored private key is never shown by this save either. The server stores the new passphrase
trimmed (the same storage as a full server edit).

A blank passphrase is refused on the form (**SFTP passphrase is required**) and is not
written. A passphrase longer than 255 characters is refused the same way. **Cancel** does not
call the server and keeps the previous passphrase. HTTP **400**, **403**, and **409** stay on
the form and keep the previous passphrase. The typed passphrase is cleared — never displayed —
after a successful save.

**MYSQL**, **MSSQL**, **Oracle**, **FTP**, **FTPS**, Amazon S3, and a **Local** driver do not use
this save. Choosing **Set SFTP passphrase** on a Local, Oracle, or FTP server does not change
that server's folder, schema, or FTP host. Folder, private key, and full server edit (**Edit
Server**) stay separate.

### Set the FTP delivery-server port (Sites)

From **Publish** (`spa.jsp?entry=publish`), open a site card and select a delivery server whose
driver is **FTP**. **Set port** edits only the server port. **Save port** sends
`PUT …/publishmanagement/servers/{siteId}/{serverId}` with only the `port` property. Host, user,
folder, and password stay as they were. The password is not shown and is not sent again.

A blank port is refused on the form (**FTP port is required**) and is not written. A port that is
not only digits is refused (**FTP port must contain only digits**) and is not written. **Cancel**
does not call the server and keeps the previous port. HTTP **400**, **403**, and **409** stay on
the form and keep the previous port.

**FTPS**, **SFTP**, Amazon S3, and a **Local** driver do not use this save. Choosing **Set port**
on a Local server does not change that server's folder. Host-only save and full server edit
(**Edit Server**) stay separate.

### Set the FTP delivery-server user id (Sites)

From **Publish** (`spa.jsp?entry=publish`), open a site card and select a delivery server whose
driver is **FTP**. **Set user id** edits only the server user id. **Save user id** sends
`PUT …/publishmanagement/servers/{siteId}/{serverId}` with only the `userid` property. Host, port,
folder, and password stay as they were. The password is not shown and is not sent again.

A blank user id is refused on the form (**FTP user id is required**) and is not written. A user
id longer than 255 characters is refused the same way. **Cancel** does not call the server and
keeps the previous user id. HTTP **400**, **403**, and **409** stay on the form and keep the
previous user id.

**FTPS**, **SFTP**, Amazon S3, and a **Local** driver do not use this save. Choosing **Set user
id** on a Local server does not change that server's folder. Host-only save, port-only save, and
full server edit (**Edit Server**) stay separate. The password field is not changed by this save.

### Set the FTP delivery-server folder (Sites)

From **Publish** (`spa.jsp?entry=publish`), open a site card and select a delivery server whose
driver is **FTP**. **Set folder** edits only the remote folder. **Save folder** sends
`PUT …/publishmanagement/servers/{siteId}/{serverId}` with only the `folder` property. Host, port,
user, and password stay as they were. The password is not shown and is not sent again.

The folder is optional. A blank folder clears the stored folder. A folder longer than 255
characters is refused on the form (**FTP folder must be 255 characters or fewer**) and is not
written. **Cancel** does not call the server and keeps the previous folder. HTTP **400**, **403**,
and **409** stay on the form and keep the previous folder.

**FTPS**, **SFTP**, Amazon S3, and a **Local** driver do not use this save. Choosing **Set
folder** on a Local server does not change that server's folder. Use **Local folder** on the
same Sites workspace for a Local driver. Host-only save, port-only save, user-id-only save, and
full server edit stay separate.

### Set the FTP delivery-server password (Sites)

From **Publish** (`spa.jsp?entry=publish`), open a site card and select a delivery server whose
driver is **FTP**. **Set password** edits only the server password. **Save password** sends
`PUT …/publishmanagement/servers/{siteId}/{serverId}` with only the `password` property
(base64-encoded in flight). Host, port, user id, and folder stay as they were.

The stored password is never shown: the secret field always opens empty, the summary shows
only **Stored password is never shown**, and server responses carry a masked placeholder that
is never persisted as the secret.

An empty password is refused on the form (**FTP password is required**) and is not written. A
password longer than 255 characters is refused the same way. **Cancel** does not call the
server and clears the typed secret. HTTP **400**, **403**, and **409** stay on the form and
keep the previous password.

**FTPS**, **SFTP**, Amazon S3, and a **Local** driver do not use this save. Choosing **Set
password** on a non-FTP server does not change that server. Host-only save, port-only save,
user-id-only save, folder-only save, and full server edit (**Edit Server**) stay separate.

### Set the local delivery-server folder (Sites)

From **Publish** (`spa.jsp?entry=publish`), open a site card and select a delivery server whose
driver is **Local**. **Set folder** edits only the local file folder. **Save folder** sends
`PUT …/publishmanagement/servers/{siteId}/{serverId}` with only the `folder` property. The
server name and driver stay as they were. Host-style FTP properties (host, port, user, password)
are not shown on this control and are not sent.

The folder is optional. A blank folder clears the stored folder. A folder longer than 255
characters is refused on the form (**Local folder must be 255 characters or fewer**) and is not
written. **Cancel** does not call the server and keeps the previous folder. HTTP **400**,
**403**, and **409** stay on the form and keep the previous folder. The saved folder is shown
only after a successful save (or after the server is loaded).

**FTP**, **FTPS**, **SFTP**, and Amazon S3 do not use this save. Choosing **Set folder** on an
FTP server does not change that server's remote folder — use **FTP folder** instead. The Local
folder field on **Edit Server** remains a full-server editor.

### Rename a site delivery server (Sites)

From **Publish** (`spa.jsp?entry=publish`), open a site card and select a delivery server.
**Rename** edits only the server name. **Save name** sends
`PUT …/publishmanagement/servers/{siteId}/{serverId}` with only `serverName`. Driver, folder,
type, default flag, and other properties stay as they were. The password is not shown and is
not sent.

A blank or whitespace name is refused on the form (**Name is a required field.**) and is not
written. A name longer than 50 characters, a name with characters other than letters, digits,
`.`, `_`, and `-`, or a name already used on this site is refused the same way. **Cancel** does
not call the server and keeps the previous name. HTTP **400**, **403**, and **409** stay on the
form and keep the previous name. The new name is shown on the site list only after a successful
save.

FTP host/port/user/folder, Local folder, database host, marking a server as default, and full
server edit remain separate actions.

### Mark a site delivery server as default (Sites)

From **Publish** (`spa.jsp?entry=publish`), open a site card and select a delivery server.
**Mark as default** sets only the site default flag. **Save default** sends
`PUT …/publishmanagement/servers/{siteId}/{serverId}` with only `isDefault: true`. Name, driver,
type, folder, and other properties stay as they were. The password is not shown and is not sent.

A server that is already the site default is not a write. **Cancel** does not call the server
and keeps the previous default. HTTP **400**, **403**, and **409** stay on the form and keep the
previous default. Other servers on the site lose the default badge only after a successful save.

Rename, FTP host/port/user/folder, Local folder, database host, and full server edit remain
separate actions.

### Copy a site delivery server (Sites)

From **Publish** (`spa.jsp?entry=publish`), open a site card, select a publish server, then
**Copy Server**. Enter a **new server name** for that same site. Confirm copies the source
driver and non-secret connection settings (`POST …/publishmanagement/servers/{siteId}/{serverName}`,
the same create used by **Add**). The new server appears in the site list and is not marked as
the publish-now default. Cancel the name prompt does not call the server.

A blank name is refused in the workspace (**Server name is required**) and is not a successful
copy. A name already used on the site is HTTP **409** and stays in the workspace error region;
the list does not gain a second server. Passwords and other secret driver properties are not
copied and are not shown in this help: after a copy, re-enter secrets with the per-field
secret actions (**Set a database delivery-server password**, **Set an S3 delivery-server
secret key**, **Set the FTP delivery-server password**). Cross-site copy and delete are
separate actions.

### Delete a site delivery server (Sites)

From **Publish** (`spa.jsp?entry=publish`), open a site card, select a publish server, then
**Edit Server**. **Delete Server** asks for confirmation (**Confirm Delete Server**). Confirm calls
`DELETE …/publishmanagement/servers/{siteId}/{serverId}`. On success the editor closes and that
server is gone from the site list. Cancel does not call the server and leaves the list unchanged.

The server cannot be deleted when it is the site default or when a publish job is using it. Those
cases, and HTTP **403** (not Admin or Designer) or **404**, stay in the server editor error region.
The list is not refreshed as a successful delete. Edition delete is a separate Design action.

### Test a site delivery-server connection (Sites)

From **Publish** (`spa.jsp?entry=publish`), open a site card and select a publish server. **Test
connection** calls `POST …/publishmanagement/servers/testConnection/{siteId}/{serverId}` with an
empty body. The call tests the stored server and saves nothing: no server field is written, and
the notice only says **Connection test succeeded.** or **Connection test failed. Check the
server settings and try again.** Passwords, private keys, and passphrases are never sent by the
test and never appear in the notice. The test works for every driver (File, FTP, FTPS, SFTP,
database, Amazon S3, Local).

HTTP **400**, **403**, and **409** stay in the panel error region with the usual save-error
message and change nothing stored. An unknown site or server is HTTP **404**. A failed delivery
check is a normal result (HTTP **200** with `connected: false`), not an error.

### Retry a failed status job (Publishing shell)

From **Publish** (`spa.jsp?entry=publish`), open **Status**. A job whose status is **Failed** or **Completed with failures**, and that names both a site and a delivery server, shows **Retry**. Running, completed, and failed rows that omit the site or server do not. **Retry** asks for confirmation (**Retry this failed publish for the same site and server?**). Confirm starts a new publish for that site and server: incremental when the status payload's publish kind or edition name says incremental (`GET …/sitemanage/publish/incremental/publish/{site}/{server}`), otherwise a full site publish (`GET …/sitemanage/publish/{site}/{server}`). Status reloads after a job starts. Cancel does not call publish. Application-level `FORBIDDEN` and `BADCONFIG` (including HTTP 200 bodies) stay in the Status error region and are not treated as a started job. Stop remains a separate action for a running job.

### Incremental site publish (Publishing shell)

From **Publish** (`spa.jsp?entry=publish`), open a site card, select a publish server, then choose **Incremental**. Confirm the dialog (**Confirm Incremental Publish**). The shell calls the incremental site publish API (`GET …/sitemanage/publish/incremental/publish/{site}/{server}`), optionally with related-item approval after **Incremental preview**. Success shows **Publish Job Started** plus the job id and refreshes the site **Status** list (active jobs). Dismissing confirm does not start a job. Application-level `FORBIDDEN` / `BADCONFIG` responses are failures in the workspace error region, not success. Full site publish remains a separate **Full** action.

**Incremental preview** loads the queued items for the selected site and server (`GET …/sitemanage/publish/incremental/content/{site}/{server}`). Each queued item is a row with its **content id**, **title or name**, and **Status** (**Approved** when the row carries approval, otherwise **Pending**). A filter above the table narrows the already-loaded rows to **All items**, **Approved only**, or **Pending only** without new requests; a filter with no matches shows an empty-filter message instead of rows, and choosing **All items** restores the full list. A second **preset** control narrows the same already-loaded rows to **My items** (rows owned by you), **Failed only** (rows carrying a failure marker), or **Scheduled only** (rows with a scheduled publish date); both controls combine, and a **Showing {shown} of {total} queued items** count reports the result. Your preset choice is remembered on that browser and restored the next time the queue opens; if your sign-in name cannot be read, **My items** shows an explanatory note instead of rows. An empty queue shows the empty-queue message and no rows. If the list request fails, the workspace shows the error and does not invent rows.

**Approve** on a row asks for confirmation (**Approve this queued item for incremental publish?**), then calls `POST …/sitemanage/publish/incremental/content/{site}/{server}/{contentId}/approve`. Confirm runs the approve workflow transition for that content id. The item stays on the incremental queue. The list reloads and the row shows **Approved**. Cancel does not call the server. HTTP **400** (the id is not a content id, or the workflow transition was rejected), **403** (publish not allowed), and **404** (the id is not queued, or the site or server was not found) stay on the workspace as errors and do not mark the row approved. This is not incremental publish, not remove-one-row, and not clear-queue.

**Unapprove** appears on a row that is already **Approved**. It asks for confirmation (**Remove approval from this queued item?**), then calls `POST …/sitemanage/publish/incremental/content/{site}/{server}/{contentId}/unapprove`. Confirm runs the Reject workflow transition for that content id only. The item stays on the incremental queue. The list reloads and that row no longer shows **Approved**. Other approved rows stay approved. Cancel does not call the server. HTTP **400** (the id is not a content id, or the workflow transition was rejected), **403** (publish not allowed, or the transition is forbidden), and **404** (the id is not queued, or the site or server was not found) stay on the workspace as errors and leave the **Approved** mark in place. This is not incremental publish, not approve, not remove-one-row, and not clear-queue.

**Remove from queue** on a row asks for confirmation, then calls `DELETE …/sitemanage/publish/incremental/content/{site}/{server}/{contentId}`. Confirm removes that content id from the site incremental queue for the selected server (live or staging) and the row disappears. Cancel leaves the queue unchanged. HTTP **403** (publish not allowed) and **404** (the id is not queued, or the site or server was not found) stay on the workspace as errors; the row is not removed. Job-status detail is a separate action.

**Clear queue** (shown when the preview has at least one row) asks for confirmation, then calls `DELETE …/sitemanage/publish/incremental/content/{site}/{server}` with no content id. Confirm deletes the incremental queue for that site and server (live or staging) and reloads the list. An empty reload shows the empty-queue message. If the server still returns rows, those rows stay and the workspace says some items are still queued. Cancel does not call the server. HTTP **403** and **404** (site or server not found) stay on the workspace as errors; this is not incremental publish and not remove-one-row.

The preview chrome itself — the **Incremental preview** button, the **Incremental (with approval)** confirm label when related items exist, the **Publish Related Items for approval** heading, and the **Selected for approval: {selected} of {total}** count — resolves through the session-locale TMX catalog (`PUBLISH_INCREMENTAL_PREVIEW`, `PUBLISH_INCREMENTAL_WITH_APPROVAL`, `PUBLISH_RELATED_ITEMS_FOR_APPROVAL`, `PUBLISH_RELATED_APPROVAL_COUNT` with `{0}`=selected `{1}`=total so translated templates may reorder the placeholders; English defaults shipped, other locales fall back to the English text until translated). The related table headings (**Item**, **Id**) and the row/select-all screen-reader names likewise resolve through keys, so localized sessions hear the translated names.

### Set one context variable (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then **Sites**.
Choose a **site** and a **context**. The list shows that site's context variables (site
properties) for the context. Enter a new **name** and **value**, then **Save property**.
The shell calls `PUT …/sitemanage/publishingdesign/sites/{siteId}/properties`. The JSON
document root is `siteProperty` with `name`, `contextId`, and `value`. The new row appears in the list only after
the save succeeds. Other variables on the same context stay, including their values. If
the list refresh fails after a successful save, the previous variables stay and the new
one is still shown.

A blank name, a blank value, a name longer than 50 characters
(`RXASSEMBLERPROPERTIES.PROPERTYNAME`), or a value longer than 255 characters
(`RXASSEMBLERPROPERTIES.PROPERTYVALUE`) is rejected in the form and does not call the
server. A name that is already listed does not call the server and does not change that
variable's value. A blank value does not remove a stored variable.

HTTP **400** (name or value missing or longer than its column), **403** (not Admin or
Designer), and **409** (that name already exists on the context) stay in the form error
region. Those responses do not add a row and do not change the other variables. Changing
the value of a variable that is already listed is described under **Change one context
variable value**. Renaming a variable is described under **Rename one context variable**.
Deleting a variable is described under **Delete one context variable**.
Delivery-server properties are not these context variables.

### Change one context variable value (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then **Sites**.
Choose a **site** and a **context**. On a variable that is already listed, choose **Change
value**. The name is shown and is not edited. Enter a new **value**, then **Save value**.

The shell calls `PUT …/sitemanage/publishingdesign/sites/{siteId}/properties`. The JSON
document root is `siteProperty` with the same `name`, `contextId`, `value`, and
`updateValue` true. The list shows the new value and the same name only after the save
succeeds. Another variable on that context stays, including its value. If the list refresh
fails after a successful save, the previous variables stay and this variable still shows
the new value.

**Cancel** does not call the server and leaves the previous value. A blank value, or a
value longer than 255 characters (`RXASSEMBLERPROPERTIES.PROPERTYVALUE`), is rejected in
the form and does not call the server. A blank value does not remove the stored variable.
A name that is not listed does not call the server and does not create one.

HTTP **400** (value missing or longer than its column), **403** (not Admin or Designer),
and **409** (that name is not listed on the context) stay in the value form error region.
Those responses do not change the displayed value and do not change the other variables.
A blank value in this form does not clear the stored value. Clearing a stored value while
keeping the name is described under **Clear one context variable value**. Adding a new name
is described under **Set one context variable**. Renaming a variable is
described under **Rename one context variable**. Deleting a variable is
described under **Delete one context variable**.

### Clear one context variable value (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then **Sites**.
Choose a **site** and a **context**. On a variable that is already listed, choose **Clear
value**. The name and the current value are shown. The name is not edited. Other variables
on that context are listed and are not the ones this action clears.

**Cancel** does not call the server and leaves the previous value.

**Clear value** calls `PUT …/sitemanage/publishingdesign/sites/{siteId}/properties`. The JSON
document root is `siteProperty` with the same `name`, `contextId`, and `clearValue` true.
The value is omitted. The list shows the same name and an empty value only after the server
accepts. Another variable on that context stays, including its value. If the list refresh
fails after a successful clear, the previous variables stay and this variable still shows
an empty value. The row is not deleted. **Change value** still refuses a blank value and
does not call the server for one.

HTTP **400** (the name or context is missing, the name is longer than 50 characters, or
clear is combined with a value change or a rename), **403** (not Admin or Designer), and
**409** (that name is not listed on the context) stay in the clear form error region.
Those responses keep the previous value and do not change the other variables. Adding a
name, changing a value, renaming, and deleting are separate actions.

### Delete one context variable (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then **Sites**.
Choose a **site** and a **context**. On a variable that is already listed, choose **Delete**.
The name is shown and is not edited. Other variables on that context are listed and are not
the ones this action removes.

**Cancel** does not call the server and leaves the row.

**Delete variable** calls
`DELETE …/sitemanage/publishingdesign/sites/{siteId}/properties?name={name}&contextId={contextId}`.
That name leaves the list only after the server accepts. Another variable on the same context
stays, including its value. If the list refresh fails after a successful delete, the previous
variables stay except the deleted name.

HTTP **400** (the name or context is missing, or the name is longer than 50 characters),
**403** (not Admin or Designer), and **409** (that name is not listed on the context) stay in
the delete form error region. Those responses keep the row and do not change the other
variables. Adding a name and changing a value are separate actions. Renaming a variable is
described under **Rename one context variable**.

### Rename one context variable (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then **Sites**.
Choose a **site** and a **context**. On a variable that is already listed, choose **Rename**.
The current name and value are shown. The value is not edited. Other variables on that
context are listed and are not the ones this action renames.

Enter a new **name**, then **Save name**. The shell calls
`PUT …/sitemanage/publishingdesign/sites/{siteId}/properties`. The JSON document root is
`siteProperty` with the stored `name`, `contextId`, `newName`, and `renameName` true. The
value is omitted. The list shows the new name and the same value only after the save
succeeds. The old name is gone. Another variable on that context stays, including its
value. If the list refresh fails after a successful save, the previous variables stay and
this variable still shows the new name and the same value.

**Cancel** does not call the server and leaves the previous name.

A blank new name, a new name longer than 50 characters
(`RXASSEMBLERPROPERTIES.PROPERTYNAME`), or a new name that is already listed on this
context is rejected in the form and does not call the server. The same name, after
spaces are removed, is not treated as a duplicate of itself. A blank new name does not
clear the stored name. Renaming does not change the stored value and does not rename the
publishing context.

HTTP **400** (the name or new name is missing or longer than its column), **403** (not
Admin or Designer), and **409** (the new name already exists, or the old name is not
listed) stay in the rename form error region. Those responses keep the old name and the
value and do not change the other variables. Adding a name, changing a value, and deleting
a variable are separate actions.

### Create a publish edition (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then **Editions**.
The site selector is the open site. **Add edition** starts a new edition for that site.
Enter a **name** (required, at most 100 characters) and optional comment and priority (1–5),
then **Save**. The shell posts `POST …/sitemanage/publishingdesign/editions` with the open
site id. On success the editor closes and the new edition appears in that site's edition list.

A blank name stays in the editor (**Name is required**) and is not posted. A name longer than
100 characters stays in the editor and is not posted. HTTP **400** (name or site missing, or
the name is too long), **403** (not Admin or Designer), and **409** (edition name already
exists) stay in the edition editor error region. The list does not gain a row for those
failures. Saving an edited **comment** together with other fields on an existing edition is
still that update (`PUT …/sitemanage/publishingdesign/editions/{editionId}`). Changing only the
name is described under **Rename a publish edition** and does not rewrite stored priority,
comment, or content-list order. Changing only the priority is described under **Set an edition
priority** and does not rewrite the name, comment, or content-list order. Changing only the
comment is described under **Set an edition comment** and does not rewrite the name, priority,
or content-list order. Associating a content list is described below. Copying an edition and
Runtime start/stop are separate actions.

### Find an edition (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then **Editions**.
**Search editions** narrows the site's edition list by name or comment (case-insensitive);
clearing it restores the full list. The schedule filter next to it keeps **All editions**,
only **Scheduled** editions (an embargo start or expiry end date is stored), or only
**Unscheduled** editions. Both controls filter the already-loaded list: they make no extra
server calls and never change stored editions. When editions exist but nothing matches the
search or filter, the list shows **No editions match this search or filter. Clear the
search or filter to see the full list.**

### Rename a publish edition (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then **Editions**.
Open one existing edition (not **Add edition**). Change **Name** and **Save**.

That sends `PUT …/sitemanage/publishingdesign/editions/{editionId}` with the new name, the
edition id, and the open site id. When **Comment** and **Priority** were not edited, those
fields are omitted so the stored comment and priority stay as they are. The call does not
associate, remove, or reorder content lists, so that order stays as stored. **Editions**
keeps the previous name until the save succeeds, then shows the new name. **Back** does not
call the server.

A blank name stays in the editor (**Name is required**) and is not sent. A name longer than
100 characters stays in the editor (**Edition name must be 100 characters or fewer**) and is
not sent. HTTP **400** (the name is rejected), **403** (not Admin or Designer), and **409**
(edition name already exists) stay in the edition editor error region. Those responses leave
the previous name on **Editions**. Stored priority, comment, and content-list order stay as
they were. Creating an edition, copying an edition, deleting an edition, setting only the
priority, and reordering content lists are separate actions.

### Set an edition priority (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then **Editions**.
On an edition row, **Priority** opens **Edition priority** (it does not call the server).
The form shows the current **name** and **comment** and does not let you change them.
Change **Priority** to a whole number from 1 (lowest) to 5 (highest). **Save priority** sends
`PUT …/sitemanage/publishingdesign/editions/{editionId}` with an `edition` object that contains
only `priority`. Name, comment, and site id are omitted, so the server leaves the stored name
and comment as they are. The call does not associate, remove, or reorder content lists, so that
order stays as stored.

**Editions** keeps the previous priority until that update succeeds, then shows the new priority
with the same name and comment. **Cancel** closes the form and does not call the server.
A value outside 1–5 (blank, 0, 6, or not a whole number) stays in the form (**Edition priority
must be from 1 to 5**) and does not call the server.

HTTP **400** (priority outside 1–5), **403** (not Admin or Designer), and **409** stay in the
priority form error region. Those responses do not change the priority on **Editions**. Renaming
an edition, setting only the comment, creating an edition, and reordering content lists are
separate actions.

### Reorder publish editions (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then **Editions**.
The edition list is ordered by stored priority, highest first, so the top row is the
highest-priority edition. On an edition row, **Move edition up** raises that edition's stored
priority by one and **Move edition down** lowers it by one; each move asks for confirmation
first and sends `PUT …/sitemanage/publishingdesign/editions/{editionId}` with an `edition`
object that contains only `priority`. Name, comment, schedule, and site id are omitted, so the
server leaves them as they are. The call does not associate, remove, or reorder content lists,
so that order stays as stored.

**Editions** keeps the previous order until that update succeeds, then re-sorts with the new
stored priority. Because the order is stored as priority, a fresh load shows the same order.
**Move edition up** is disabled at priority 5 and **Move edition down** is disabled at priority
1; dismissing the confirmation does not call the server.

HTTP **400** (priority rejected), **403** (not Admin or Designer), and **409** (edition in use)
stay in the **Editions** error region. Those responses keep the previous order and do not change
the priority. Setting an exact priority value, renaming an edition, and reordering content
lists are separate actions.

### Set an edition comment (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then **Editions**.
On an edition row, **Comment** opens **Edition comment** (it does not call the server).
The form shows the current **name** and **priority** and does not let you change them.
Change **Comment**, or clear it. **Save comment** sends
`PUT …/sitemanage/publishingdesign/editions/{editionId}` with an `edition` object that contains
only `comment`. Name, priority, and site id are omitted, so the server leaves the stored name
and priority as they are. The call does not associate, remove, or reorder content lists, so that
order stays as stored.

A blank comment, including spaces only, is trimmed and sent as an empty `comment`, which clears
the stored comment. **Editions** keeps the previous comment until that update succeeds, then
shows the new comment (or nothing, when it was cleared) with the same name and priority.
**Cancel** closes the form and does not call the server.

HTTP **400**, **403** (not Admin or Designer), and **409** stay in the comment form error region.
Those responses do not change the comment on **Editions**. Renaming an edition, setting only the
priority, creating an edition, and reordering content lists are separate actions.

### Set an edition schedule (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then **Editions**.
On an edition row, **Schedule** opens **Edition schedule** (it does not call the server).
The form shows the current **name**, **priority**, and **comment** and does not let you change
them. The **Embargo (publish from)** and **Expiry (until)** fields are prefilled from the stored
schedule, or blank when unscheduled. Change either date, or both. **Save schedule** sends
`PUT …/sitemanage/publishingdesign/editions/{editionId}` with an `edition` object that contains
only `startDate` and `endDate` (wall time, `MM/dd/yyyy hh:mm am/pm`). Name, priority, comment,
and site id are omitted, so the server leaves the stored name, priority, and comment as they
are. The call does not associate, remove, or reorder content lists, so that order stays as
stored. Copying an edition carries its schedule to the copy.

**Editions** keeps the previous schedule until that update succeeds, then shows the new embargo
and expiry range with the same name, priority, and comment. **Cancel** closes the form and does
not call the server. **Clear** empties both fields; saving then clears the stored schedule (an
empty date clears that side). An expiry that is not after the embargo stays in the form and does
not call the server.

HTTP **400** (a date is not a valid schedule date, or the expiry is not after the embargo),
**403** (not Admin or Designer), and **409** stay in the schedule form error region. Those
responses do not change the schedule on **Editions**. Renaming an edition, setting only the
comment, setting only the priority, creating an edition, and reordering content lists are
separate actions. Schedule dates are site-local: design packages do not carry them.

### Set an edition type and publish server (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then **Editions**.
Open an existing edition, or choose **Add edition**. **Edition type** offers **Normal**
(unpublish purged content, then publish the content lists) and **Automatic** (publish the
content lists). **Publish server** lists the open site's publish servers; **Site default
server** means the edition does not name a server of its own. **Save** sends the type and server
with the edition (`POST …/sitemanage/publishingdesign/editions` on create, or
`PUT …/sitemanage/publishingdesign/editions/{editionId}` on update). Leaving the publish server
as **Site default server** clears any stored server. Reopening the edition shows the stored
type and server.

Copying an edition carries its type to the copy, but not its publish server: the server belongs
to the source site, so the copy starts on the target site's default server.

HTTP **400** (an unknown edition type), **403** (not Admin or Designer), and **409** (edition
name already exists) stay in the edition editor error region and do not change the stored
edition. Renaming an edition, setting only the comment or priority, and setting the schedule
remain separate actions.

### Configure edition pre/post tasks (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then **Editions**.
Open an existing edition. Under **Pre-edition tasks** and **Post-edition tasks**, each task row
shows its extension name, its parameters, and whether it **Continue[s] on failure**. To add a
task, choose **Phase** (**Before edition** or **After edition**), enter the **Extension** name
(the field suggests catalog extensions that run as edition tasks; any other name can still be
typed), optionally tick **Continue on failure**, add **Parameters** as name/value rows, then
choose **Add task**. **Edit task** on a row refills the same form; **Save task** writes the
change. Changing a task's phase moves it to the end of the new phase. **Move up** / **Move down**
change the run order within a phase. **Remove** asks for confirmation and deletes only that
task.

Pre-edition tasks run before the edition publishes; post-edition tasks run after it. Within a
phase, tasks run in the order shown. A pre-edition task that fails stops the edition unless
**Continue on failure** is ticked; a failed post-edition task that does not continue marks the
job Completed with failures. Saving a task stores it on the server
(`POST …/sitemanage/publishingdesign/editions/{editionId}/tasks`,
`PUT …/tasks/{taskId}` to update, `DELETE …/tasks/{taskId}` to remove), so the task list is the
same after reopening the edition. Tasks are set on an edition after it exists: create the
edition first, then open it to add tasks. Copying an edition does not copy its tasks.

A blank extension name stays in the editor (**Extension name is required**) and does not call
the server. HTTP **400**, **403** (not Admin or Designer), and **409** (a publish job is running
for the edition while reordering or removing a task) stay in the edition editor error region and do not change the
stored task list.

### Associate a content list with an edition (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then **Editions**.
Open an existing edition (not **Add edition**). Under **Associated content lists**, choose
one **content list** and one **delivery context**, optionally one **assembly context**, then
**Associate**. The assembly context selection is optional; when chosen, the associated row
shows it.

The shell posts `POST …/sitemanage/publishingdesign/editions/{editionId}/contentlists` with an
`editionContentList` body (`contentListId`, `deliveryContextId`, and `assemblyContextId` when
one was chosen). The content list name
appears under **Associated content lists** only after that call succeeds. Leaving either the
content list or the delivery context blank shows **Select content list and delivery context**
and does not call the server. The associated list stays unchanged.

HTTP **400** (content list or delivery context missing), **403** (not Admin or Designer), and
**409** (that content list is already associated with this edition) stay in the edition editor
error region. Those responses do not add the content list to the associated list. A successful
associate stores the next sequence, so the new row is last among numbered associations.
Removing an association and changing that order are described below. Creating an edition and
creating a content list are separate actions.

### Remove a content list from an edition (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then **Editions**.
Open an existing edition (not **Add edition**). Under **Associated content lists**, **Remove**
on one row asks for confirmation (**Remove this content list from the edition? The content
list itself is not deleted.**).

Confirm calls
`DELETE …/sitemanage/publishingdesign/editions/{editionId}/contentlists/{contentListId}`.
That content list disappears from **Associated content lists** only after the call succeeds.
Other associated lists on the same edition stay. Cancel does not call the server and leaves
the association in place. This does not delete the content list definition.

An edition with a running publish job does not lose the association. A publish job that has
already finished does not block removal. HTTP **400** (edition or content list id missing),
**403** (not Admin or Designer), and **409** (**Edition is in use**) stay in the edition
editor error region. Those responses do not remove the row. Associating a content list,
deleting the content list definition, and deleting the edition are separate actions.

### Reorder a content list on an edition (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then **Editions**.
Open an existing edition (not **Add edition**). Under **Associated content lists**, each row
has **Move up** and **Move down**. The list is shown in association sequence (a missing
sequence sorts after numbered rows, then by content-list id).

**Move up** on the first row and **Move down** on the last row stay disabled. On any other
row the button asks for confirmation (**Move this content list up in the edition?** or
**Move this content list down in the edition?**). Confirm calls
`PUT …/sitemanage/publishingdesign/editions/{editionId}/contentlists/{contentListId}/sequence`
with an `editionContentList` body. `sequence` in that body is the 0-based target position and
must be the previous or next row. The rendered order changes only after that call succeeds.
The server then rewrites each association's stored sequence to 1, 2, 3… in the new order
(`PSEditionContentList.sequence` / `RXEDITIONCLIST.SEQUENCE`). Cancel does not call the server
and leaves the order unchanged.

An edition with a running publish job does not change order. HTTP **400** (the position is
missing or not adjacent, including moving the first row up or the last row down), **403**
(not Admin or Designer), and **409** (**Edition is in use**) stay in the edition editor error
region. Those responses keep the previous order. Associating or removing a content list,
setting an edition priority (1–5), and setting an edition comment are separate actions.

### Copy a publish edition (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then **Editions**.
Open an existing edition (not **Add edition**). Under **Copy to site**, choose the **target
site** — the site you are already viewing, or another site — and an optional **new name**.
**Copy edition** posts `POST …/sitemanage/publishingdesign/editions/copy` with a
`copyEditionRequest` body (source edition id, target site id, optional new name, and
whether content-list associations are copied).

On success the editor closes. The Design edition list for the **target** site shows the new
edition (the site selector switches when the target is not the current site). Open that row
to edit the copy. A blank new name is stored as the source name plus `_copy`.

HTTP **400** (source edition or target site missing) and **403** (not Admin or Designer) stay
in the edition editor error region. The list is not refreshed as a successful copy. HTTP
**409** (the new name already exists) stays in that same error region. Creating an edition
from scratch is a separate action. Deleting an edition is described below.

### Delete a publish edition (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then **Editions**.
Open an existing edition (not **Add edition**). **Delete** asks for confirmation
(**Delete this design object? This cannot be undone.**). Confirm calls
`DELETE …/sitemanage/publishingdesign/editions/{editionId}`. On success the editor
closes and that edition is gone from the site's edition list. Cancel does not call
the server and leaves the list unchanged.

An edition with a running publish job is not deleted. A publish job that has already
finished does not block delete, even while the server still remembers that job.
HTTP **409** (**Edition is in use**),
**403** (not Admin or Designer), and **400** (edition id missing) stay in the edition
editor error region. The list is not refreshed as a successful delete. Creating an
edition, copying an edition, and stopping a running job are separate actions.

### Save a content list (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then **Content lists**.
**Add content list** (or open an existing list). Enter a **name** (required), optional description,
and, on create, a type (modern vs legacy), plus a generator or legacy URL, an expander with
generator and expander parameters (modern lists), a processing type, and an edition type, then
**Save**.
On an existing list the **name** stays editable; **type** cannot be changed. Unsaved field edits
mark the form dirty; leaving the editor prompts to discard. When the editor closes (**Back**,
**Escape**, or a successful save), focus returns to **Add content list** (create) or to that
content list row button (edit), so keyboard users keep their place in the list. The shell posts
`POST …/sitemanage/publishingdesign/contentlists` (create) or
`PUT …/sitemanage/publishingdesign/contentlists/{contentListId}` (update).

HTTP **403** (not Admin or Designer) and **409** (content list name already exists) are shown in the
content-list editor error region — not as a successful save. Setting only the description is
described below and does not change the name, type, generator or legacy URL, or item filter.
Setting only the generator on a modern list is also described below and does not change the name,
description, type, item filter, or a legacy list URL. Setting only the legacy URL on a legacy list
is described below and does not change the name, description, type, or item filter. A modern list
has no legacy URL action.
Edition save and delivery-type save are separate Design actions.

### Rename a content list (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then **Content lists**.
Open one existing content list (not **Add content list**). Change **Name** and **Save**.
That sends `PUT …/sitemanage/publishingdesign/contentlists/{contentListId}`. **Content lists**
keeps the previous name until the save succeeds, then shows the new name. **Back** does not call
the server. The **Name** field is focused when the editor opens; **Escape** closes the editor
without saving (with unsaved edits the shell asks to discard first). When the editor closes
(**Back**, **Escape**, or a successful save), focus returns to that content list row button, so
keyboard users keep their place in the list. A blank name is rejected in the editor and does not call the server. HTTP **409**
(that name already exists) stays in the editor and leaves the previous name on **Content lists**.
Changing only the description still saves and does not rename the list. The list type is unchanged.
Copying a content list is described below.

### Copy a content list (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then **Content lists**.
**Copy** on one row opens a form with a **new name** (required, at most 100 characters,
`RXCONTENTLIST.NAME`). The field starts as the source name plus ` copy` when that still fits.
**Copy content list** sends
`POST …/sitemanage/publishingdesign/contentlists/copy` with a `copyContentListRequest` body
(`sourceContentListId` and `newName`). The server allocates a new content list id and copies the
description, generator, legacy URL, expander, item filter, edition type, content-list type, and
generator and expander parameters. The source name and id stay the same. The new name appears
under **Content lists** only after that call succeeds. **Cancel** does not call the server.
The **new name** field is focused when the form opens; **Escape** closes the form without
copying (with an edited name the shell asks to discard first). When the form closes (**Cancel**,
**Escape**, or a successful copy), focus returns to the **Copy** button on the source content
list row, so keyboard users keep their place in the list.

A blank name, or a name longer than 100 characters, is rejected in the form and does not call the
server. HTTP **400** (name missing or too long, or the source id is missing), **403** (not Admin
or Designer), **404** (source list not found), and **409** (that name already exists) stay in the
copy form. Those responses do not add a row and do not change the source list. This action does
not associate the copy with an edition. Renaming a content list, deleting one, setting its item
filter, and copying an edition (which may link existing lists) are separate actions.

### Set the item filter on a content list (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then **Content lists**.
Open one existing **modern** content list (not **Add content list**, and not a legacy list).
**Item filter** lists item filters that already exist (the same catalog as Developer item filters).
Choose one, or **No item filter** to clear it, then **Save**. That sends
`PUT …/sitemanage/publishingdesign/contentlists/{contentListId}` with `itemFilterId` set to the
filter's **name** (numeric uuids are not unique across hosts), or to an empty string when clearing.
The **Saved item filter** line and the text next
to the content list stay on the previous filter until that save succeeds and the list reloads.
**Back** does not call the server. **Escape** on the **Name** field or the **Item filter** list
closes the editor without saving (with unsaved edits the shell asks to discard first). When the
editor closes (**Back**, **Escape**, or a successful save), focus returns to that content list row
button, so keyboard users keep their place in the list.

A blank name is rejected in the editor and does not call the server. An unknown filter is
**400** (**Unknown item filter**). HTTP **400**, **403** (not Admin or Designer), and **409**
(content list name already exists) stay in the editor. Those responses do not change the filter
shown for that content list. This action does not create item filters, and it does not change the
list type, expander, edition type, or generator. Renaming a content list, copying one, and
setting only the description are separate actions. A legacy content list does not use an item
filter. A list with no generator, no expander, and no item filter is legacy, so keep a generator
on a modern list when clearing the filter.

### Set a content list description (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then **Content lists**.
On a content list row, **Description** opens **Content list description** (it does not call the
server). The form shows the current **name**, **type**, **generator** or **legacy URL**, and
**item filter**, and does not let you change them. Change **Description**. **Save description**
sends `PUT …/sitemanage/publishingdesign/contentlists/{contentListId}` with a `contentList`
object that contains only the description. Name, type, generator, legacy URL, and item filter
are omitted, so the server leaves those stored. A blank description clears the stored
description.

**Content lists** keeps the previous description until that update succeeds, then shows the new
description (or none, when cleared) with the same name, type, generator or legacy URL, and item
filter. **Cancel** closes the form and does not call the server. The **Description** field is
focused when the form opens; **Escape** closes the form without saving. When the form closes
(**Cancel**, **Escape**, or a successful save), focus returns to the **Description** button on
that content list row, so keyboard users keep their place in the list. A description longer than 255
characters (`RXCONTENTLIST.DESCRIPTION`) is rejected in the form and does not call the server.

HTTP **400** (description longer than 255 characters), **403** (not Admin or Designer), and
**409** (for example a content list name conflict on the same update) stay in the description
form error region. Those responses do not change the description on the list. Saving a content
list (which can also change the name, generator or legacy URL, and item filter), renaming a
content list, setting the item filter, and setting only the generator are separate actions.

### Set a content list generator (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then **Content lists**.
On a **modern** content list row, **Generator** opens **Content list generator** (it does not call
the server). A legacy row has no **Generator** action, so this does not change a legacy URL.
The form shows the current **name**, **description**, **type**, and **item filter**, and does not
let you change them. Change **Generator**. **Save generator** sends
`PUT …/sitemanage/publishingdesign/contentlists/{contentListId}` with a `contentList` object that
contains only the generator. Name, description, type, legacy URL, and item filter are omitted, so
the server leaves those stored.

**Content lists** keeps the previous generator until that update succeeds, then shows the new
generator with the same name, description, type, and item filter. **Cancel** closes the form and
does not call the server. The **Generator** field is focused when the form opens; **Escape**
closes the form without saving. When the form closes (**Cancel**, **Escape**, or a successful
save), focus returns to the **Generator** button on that content list row, so keyboard users keep
their place in the list. A blank generator is rejected in the form and does not call the server
(clearing the generator would make a list with no expander and no item filter look legacy). A
generator longer than 256 characters (`RXCONTENTLIST.GENERATOR`) is also rejected in the form and
does not call the server.

HTTP **400** (generator blank, longer than 256 characters, or sent for a legacy list), **403**
(not Admin or Designer), and **409** (for example a content list name conflict on the same update)
stay in the generator form error region. Those responses do not change the generator on the list.
Saving a content list (which can also change the name, description, legacy URL, and item filter),
renaming a content list, setting the item filter, setting only the description, and setting only
the legacy URL are separate actions. The content list type stays disabled after create; this
action does not switch a saved list between modern and legacy.

### Set a content list expander, parameters, type, and edition type (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then **Content lists**.
Open one content list (or **Add content list**). On a **modern** list, **Generator** and
**Expander** offer the registered content-list generator
(`IPSContentListGenerator`) and template expander (`IPSTemplateExpander`) extensions already on
the system; you can also type another extension name. Set **Generator parameters** and
**Expander parameters** as name/value rows (**Add parameter** adds a row, **Remove parameter**
deletes one); a row with a blank parameter name is not sent, and a blank parameter value clears
that entry when the list is saved. **Processing type** is **Normal** (pass every item the
generator returns) or **Incremental** (only items changed since the last publish). **Edition
type** is **Publish** or **Unpublish Then Publish**. Processing type and edition type are shown on
legacy lists too; a legacy list has no expander or parameter editors.

**Save** sends `PUT …/sitemanage/publishingdesign/contentlists/{contentListId}` with the
`expander`, `type`, `editionType`, `generatorParams`, and `expanderParams` fields (create sends
`POST …/sitemanage/publishingdesign/contentlists`). Saving replaces the stored parameter maps
with the rows shown (removing every row clears the map) and stores the selected processing and
edition types, so reopening the list shows the same values. An expander longer than 256
characters, a non-empty parameter map sent for a legacy list, or an unknown processing or
edition type is HTTP **400** and writes nothing; **403** (not Admin or Designer) and **409**
(content list name already exists) behave as on the other content-list saves. Setting only the
generator (above), only the description, only the legacy URL, or the item filter does not change
the expander, parameter maps, processing type, or edition type. Copying a content list copies
these definitions to the new list.

### Set a legacy content list URL (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then **Content lists**.
On a **legacy** content list row, **Legacy URL** opens **Legacy content list URL** (it does not
call the server). A modern row has no **Legacy URL** action, so this does not change a modern
generator or item filter. The form shows the current **name**, **description**, **type**, and
**item filter**, and does not let you change them. Change **Legacy URL**. **Save legacy URL**
sends `PUT …/sitemanage/publishingdesign/contentlists/{contentListId}` with a `contentList` object
that contains only the URL. Name, description, type, generator, and item filter are omitted. The
server leaves a missing name and description stored, so those values are not resent.

**Content lists** keeps the previous URL until that update succeeds, then shows the new URL with
the same name, description, type, and item filter. **Cancel** closes the form and does not call
the server. The **Legacy URL** field is focused when the form opens; **Escape** closes the form
without saving. When the form closes (**Cancel**, **Escape**, or a successful save), focus
returns to the **Legacy URL** button on that content list row, so keyboard users keep their place
in the list. A blank URL is rejected in the form and does not call the server (a blank URL does
not clear the stored URL). A URL longer than 2100 characters (`RXCONTENTLIST.URL`) is also
rejected in the form and does not call the server.

HTTP **400** (URL blank, longer than 2100 characters, or sent for a modern list), **403** (not
Admin or Designer), and **409** (for example a content list name conflict on the same update)
stay in the legacy URL form error region. Those responses do not change the URL on the list.
Saving a content list (which can also change the name, description, and item filter), renaming a
content list, setting the item filter, setting only the description, and setting only the
generator are separate actions. Generator edits on a modern list still leave a legacy URL
untouched. The content list type stays disabled after create; this action does not switch a saved
list between modern and legacy.

### Delete a content list (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then **Content lists**.
Open an existing content list (not **Add content list**). **Delete** asks for confirmation
(**Delete this design object? This cannot be undone.**). Confirm calls
`DELETE …/sitemanage/publishingdesign/contentlists/{contentListId}`. On success the editor
closes and that content list is gone from **Content lists**. Cancel does not call the server
and leaves the list unchanged. The browser confirmation dialog takes focus when it opens and
**Escape** (or Cancel) dismisses it without deleting. When a confirmed delete removes the row,
focus moves to **Add content list** (the invoking row is gone) instead of falling back to the
page body.

A content list that is still associated with an edition is not deleted. Remove that association
first. This action does not remove an edition association and does not delete the edition.
HTTP **409** (**Content list is in use**), **403** (not Admin or Designer), and **400** (content
list id missing) stay in the content-list editor error region. The list is not refreshed as a
successful delete. Saving a content list and removing it from an edition are separate actions.

### Save a delivery type (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then **Delivery types**.
**Add** (or open an existing type). Enter a **name** and **bean name** (required), optional
description, then **Save**. Unsaved field edits mark the form dirty; leaving the editor prompts to
discard. The shell posts `POST …/sitemanage/publishingdesign/deliverytypes` (create) or
`PUT …/sitemanage/publishingdesign/deliverytypes/{deliveryTypeId}` (update).

HTTP **403** (not Admin or Designer) and **409** (delivery type name already exists) are shown in the
delivery-type editor error region — not as a successful save. Content-list save and edition save
are separate Design actions. Renaming a delivery type is described below and does not change the
bean name or description. Setting a delivery type description is also described below and does
not change the name or bean name. Setting a delivery type bean name is also described below and
does not change the name or description. Setting whether unpublishing requires assembly is also
described below and does not change the name, description, or bean name.

### Rename a delivery type (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then **Delivery types**.
On a delivery type row, **Rename** opens **Rename delivery type** (it does not call the server).
The form shows the current **bean name** and **description** and does not let you change them.
Change **Name**. **Rename delivery type** sends
`PUT …/sitemanage/publishingdesign/deliverytypes/{deliveryTypeId}` with a `deliveryType` object
that contains only the new name. Bean name, description, and whether unpublishing requires
assembly are omitted, so the server leaves those stored.

**Delivery types** keeps the previous name until that update succeeds, then shows the new name
and the same bean name. **Cancel** closes the form and does not call the server. A blank name,
or a name longer than 50 characters (`PSX_DELIVERY_TYPE.NAME`), is rejected in the form and
does not call the server.

HTTP **400** (name invalid), **403** (not Admin or Designer), and **409** (delivery type name
already exists) stay in the rename form error region. Those responses do not change the name
on the list. Saving a delivery type (which can also change the bean name and description),
setting only the description, copying a delivery type, and renaming an edition are separate
actions.

### Set a delivery type description (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then **Delivery types**.
On a delivery type row, **Description** opens **Delivery type description** (it does not call
the server). The form shows the current **name** and **bean name** and does not let you change
them. Change **Description**. **Save description** sends
`PUT …/sitemanage/publishingdesign/deliverytypes/{deliveryTypeId}` with a `deliveryType` object
that contains only the description. Name, bean name, and whether unpublishing requires assembly
are omitted, so the server leaves those stored. A blank description clears the stored
description.

**Delivery types** keeps the previous description until that update succeeds, then shows the
new description (or none, when cleared) with the same name and bean name. **Cancel** closes
the form and does not call the server. A description longer than 255 characters
(`PSX_DELIVERY_TYPE.DESCRIPTION`) is rejected in the form and does not call the server.

HTTP **400** (description longer than 255 characters), **403** (not Admin or Designer), and
**409** (for example a delivery type name conflict on the same update) stay in the description
form error region. Those responses do not change the description on the list. Saving a delivery
type (which can also change the name and bean name), renaming a delivery type, setting only the
bean name, and copying a delivery type are separate actions.

### Set a delivery type bean name (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then **Delivery types**.
On a delivery type row, **Bean name** opens **Delivery type bean name** (it does not call the
server). The form shows the current **name** and **description** and does not let you change
them. Change **Bean name**. **Save bean name** sends
`PUT …/sitemanage/publishingdesign/deliverytypes/{deliveryTypeId}` with a `deliveryType` object
that contains only the bean name. Name, description, and whether unpublishing requires assembly
are omitted, so the server leaves those stored. A blank bean name does not clear the stored
bean name and does not call the server.

**Delivery types** keeps the previous bean name until that update succeeds, then shows the new
bean name with the same name and description. **Cancel** closes the form and does not call the
server. A bean name longer than 255 characters (`PSX_DELIVERY_TYPE.BEAN_NAME`) is rejected in
the form and does not call the server.

HTTP **400** (bean name blank or longer than 255 characters), **403** (not Admin or Designer),
and **409** (for example a delivery type name conflict on the same update) stay in the bean-name
form error region. Those responses do not change the bean name on the list. Saving a delivery
type (which can also change the name and description), renaming a delivery type, setting only
the description, and copying a delivery type are separate actions.

### Set whether unpublishing requires assembly (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then **Delivery types**.
On a delivery type row, **Unpublish assembly** opens **Delivery type unpublish assembly** (it
does not call the server). The form shows the current **name**, **bean name**, and
**description** and does not let you change them. Check or clear **Unpublishing requires
assembly**. **Save unpublish assembly** sends
`PUT …/sitemanage/publishingdesign/deliverytypes/{deliveryTypeId}` with a `deliveryType` object
that contains only `unpublishingRequiresAssembly`. Name, description, and bean name are omitted,
so the server leaves those stored. A missing flag is off. Explicit `false` is sent when the box
is clear, so the server turns the stored flag off instead of leaving it.

**Delivery types** keeps the previous **Yes** or **No** until that update succeeds, then shows
the new value with the same name, description, and bean name. **Cancel** closes the form and
does not call the server.

HTTP **400**, **403** (not Admin or Designer), and **409** stay in the form error region. Those
responses do not change the flag on the list. Saving a delivery type, renaming it, setting only
the description or bean name, and copying a delivery type are separate actions.

### Copy a delivery type (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then **Delivery types**.
On a delivery type row, **Copy** opens **Copy delivery type** (it does not call the server).
The form shows the source **bean name** and **description** and does not let you change them.
Enter a **new name**. **Copy delivery type** posts
`POST …/sitemanage/publishingdesign/deliverytypes` with a `deliveryType` object: the new name
plus the source bean name, description, and whether unpublishing requires assembly. The source
id is not sent. There is no separate copy resource. The source row is not changed.

The new name appears in **Delivery types** only after that create succeeds.
**Cancel** closes the form and does not call the server. A blank name, or a name longer than
50 characters (`PSX_DELIVERY_TYPE.NAME`), is rejected in the form and does not call the server.

HTTP **400** (name invalid or bean missing), **403** (not Admin or Designer), and **409**
(delivery type name already exists) stay in the copy form error region. Those responses do
not add the new name to the list. Saving a delivery type, and copying an edition, a content
list, or a location scheme, are separate actions. Deleting a delivery type is described below.

### Delete a delivery type (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then **Delivery types**.
On a delivery type row, **Delete** asks **Delete this design object? This cannot be undone.**
Dismissing that confirm does not call the server, and the row stays. Confirm sends
`DELETE …/sitemanage/publishingdesign/deliverytypes/{deliveryTypeId}` (the same delete already
used by Design; there is no second delete resource). The row leaves **Delivery types** only
after the delete succeeds. If the list refresh fails after a successful delete, that delivery
type is still removed. Other delivery types stay.

A delivery type that a content list still names is not deleted. The content list URL parameter
`sys_deliverytype` must no longer equal that delivery type's name (change or delete the content
list first). This action does not change content lists, editions, or publishing contexts, and
it does not rename the type or edit its bean name. HTTP **409** (**Delivery type is in use**),
**403** (not Admin or Designer), and **400** (delivery type id missing) stay in the delivery-types
error region. Those responses do not remove the row and do not claim it was deleted. Saving,
renaming, and copying a delivery type are separate actions.

### Save a publishing context (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then
**Contexts / schemes**. **Add context** (or **Edit context** for the selected context).
Enter a **name** (required) and optional description, then **Save**. Unsaved field edits
mark the form dirty; leaving the editor prompts to discard. The shell posts
`POST …/sitemanage/publishingdesign/contexts` (create) or
`PUT …/sitemanage/publishingdesign/contexts/{contextId}` (update).

HTTP **403** (not Admin or Designer) and **409** (publishing context name already exists)
are shown in the context editor error region — not as a successful save. Create and update
post a `context` object (`name`, optional `description`). A flat JSON body without that
root is not saved. Location-scheme save, delivery-type save, and edition save are separate
Design actions. Renaming a publishing context is described below and does not change the
description or move location schemes. Setting a publishing context description is also
described below and does not change the name or move location schemes. Copying a publishing
context is also described below.

### Rename a publishing context (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then
**Contexts / schemes**. Choose a **context**. **Rename context** opens **Rename context**
(it does not call the server). The form shows the current **description** and does not
let you change it. Location schemes are not edited. Change **Name**. **Rename context**
sends `PUT …/sitemanage/publishingdesign/contexts/{contextId}` with a `context` object
that contains only the new name. Description and the default scheme are omitted, so the
server leaves those stored. The context id does not change, so location schemes that
were on the context stay on it.

The **Context** list keeps the previous name until that update succeeds, then shows the
new name. The location schemes for that context stay listed.
**Cancel** closes the form and does not call the server. A blank name, or a name longer
than 50 characters (`RXCONTEXT.CONTEXTNAME`), is rejected in the form and does not call
the server.

HTTP **400** (name invalid), **403** (not Admin or Designer), and **409** (publishing
context name already exists) stay in the rename form error region. Those responses do
not change the name on the list and do not move location schemes. Saving a publishing
context (which can also change the description), setting only the description, copying
one, and deleting one are separate actions.

### Set a publishing context description (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then
**Contexts / schemes**. Choose a **context**. **Description** opens **Context description**
(it does not call the server). The form shows the current **name** and the location scheme
names and does not let you change them. Change **Description**. **Save description** sends
`PUT …/sitemanage/publishingdesign/contexts/{contextId}` with a `context` object that
contains only the description. Name and the default scheme are omitted, so the server leaves
those stored. The context id does not change, so location schemes that were on the context
stay on it. A blank description clears the stored description.

The **Context** list keeps the previous description until that update succeeds, then shows
the new description (or none, when cleared) with the same name. The location schemes for
that context stay listed. **Cancel** closes the form and does not call the server. A
description longer than 255 characters (`RXCONTEXT.CONTEXTDESC`) is rejected in the form
and does not call the server.

HTTP **400** (description longer than 255 characters), **403** (not Admin or Designer), and
**409** (for example a publishing context name conflict on the same update) stay in the
description form error region. Those responses do not change the description on the list
and do not move location schemes. Saving a publishing context (which can also change the
name), renaming a publishing context, and copying one are separate actions.

### Copy a publishing context (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then
**Contexts / schemes**. Choose a **context**. **Copy context** opens **Copy context**
(it does not call the server). The form shows the source **description** and does not
let you change it. Location schemes are not copied. Enter a **new name**. **Copy context**
posts `POST …/sitemanage/publishingdesign/contexts` with a `context` object: the new name
plus the source description. The source id and default scheme are not sent. There is no
separate copy resource. The source context is not changed, and its location schemes stay
on that context.

The new name appears in the **Context** list only after that create succeeds.
**Cancel** closes the form and does not call the server. A blank name, or a name longer than
50 characters (`RXCONTEXT.CONTEXTNAME`), is rejected in the form and does not call the server.

HTTP **400** (name missing or too long), **403** (not Admin or Designer), and **409**
(publishing context name already exists) stay in the copy form error region. Those responses
do not add the new name to the list and do not move location schemes. Saving a publishing
context, renaming one, deleting one, and copying a location scheme are separate actions.

### Delete a publishing context (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then
**Contexts / schemes**. Choose a **context** that has no location schemes.
**Delete context** asks **Delete this design object? This cannot be undone.**
Dismissing that confirm does not call the server, and the context stays in the
list. Confirm sends `DELETE …/sitemanage/publishingdesign/contexts/{contextId}`
(the same delete already used by Design; there is no second delete resource).
The context leaves the list only after the delete succeeds. If the list refresh
fails after a successful delete, that context is still removed. Other contexts stay.

A context that still has location schemes is not deleted. Remove those schemes
first. This action does not delete the schemes. HTTP **409** (**Publishing context
has location schemes**), **403** (not Admin or Designer), and **400** (context id
missing) stay in the contexts error region. Those responses do not remove the
context and do not claim it was deleted. Saving a publishing context, and deleting
a location scheme, are separate actions.

### Save a location scheme (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then
**Contexts / schemes**. Choose a **context**, then **Add scheme** (or open an existing scheme).
Enter a **name** and **generator** (required), optional description, content type id, template id,
and parameters, then **Save**. Unsaved field edits mark the form dirty; leaving the editor prompts
to discard. The shell posts
`POST …/sitemanage/publishingdesign/contexts/{contextId}/schemes` (create) or
`PUT …/sitemanage/publishingdesign/schemes/{schemeId}` (update).

HTTP **403** (not Admin or Designer) and **409** (location scheme name already exists in that
context) are shown in the scheme editor error region — not as a successful save. Context save,
delivery-type save, and edition save are separate Design actions. Renaming a location scheme
is described below and changes the name only. Setting only the generator is also described
below and does not change the name, description, content type, template, or parameters.
Setting only the description is also described below and does not change the name, generator,
content type, template, or parameters. Setting only the content type is also described below
and does not change the name, generator, description, template, or parameters. Setting only
the template is also described below and does not change the name, generator, description,
content type, or parameters. Adding one
parameter is also described below and does not change the name, generator, description,
content type, or template.

### Rename a location scheme (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then
**Contexts / schemes**. Choose a **context**. On a location scheme row, **Rename** loads
that scheme (`GET …/sitemanage/publishingdesign/schemes/{schemeId}`) and opens
**Rename location scheme**. The form shows the current **generator**, **description**,
**content type**, **template**, and **parameters** and does not let you change them.
Change **Name**. **Rename scheme** sends
`PUT …/sitemanage/publishingdesign/schemes/{schemeId}` (the same update already used by
Design; there is no second rename resource) with a `locationScheme` object that contains
only the new name. Generator, description, content type, template, context, and
`schemeParameter` entries are omitted, so the server leaves those stored. The scheme id
does not change.

The context's location-scheme list keeps the previous name until that update succeeds,
then shows the new name. If the list refresh fails after a successful update, that row's
name is still replaced and the other fields on the row stay.
**Cancel** closes the form and does not update the scheme. A blank name, or a name longer
than 50 characters (`RXLOCATIONSCHEME.SCHEMENAME`), is rejected in the form and does not
call the update.

HTTP **400** (name invalid), **403** (not Admin or Designer), and **409** (location scheme
name already exists in that context) stay in the rename form error region. Those responses
do not change the name on the list and do not change the generator, description, content
type, template, or parameters. Saving a location scheme (which can also change those
fields), setting only the generator, setting only the description, copying one, and deleting
one are separate actions.

### Set a location scheme generator (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then
**Contexts / schemes**. Choose a **context**. On a location scheme row, **Generator** loads
that scheme (`GET …/sitemanage/publishingdesign/schemes/{schemeId}`) and opens
**Location scheme generator**. The form shows the current **name**, **description**,
**content type**, **template**, and **parameters** and does not let you change them.
Change **Generator**. **Save generator** sends
`PUT …/sitemanage/publishingdesign/schemes/{schemeId}` (the same update already used by
Design; there is no second generator resource) with a `locationScheme` object that contains
only the generator. Name, description, content type, template, context, and
`schemeParameter` entries are omitted, so the server leaves those stored. The scheme id
does not change.

The context's location-scheme list keeps the previous generator until that update succeeds,
then shows the new generator with the same name. If the list refresh fails after a successful
update, that row's generator is still replaced and the other fields on the row stay.
**Cancel** closes the form and does not update the scheme. A blank or whitespace generator,
or a generator longer than 255 characters (`RXLOCATIONSCHEME.GENERATOR`), is rejected in the
form and does not call the update.

HTTP **400** (generator blank or longer than 255 characters), **403** (not Admin or Designer),
and **409** (location scheme name already exists in that context, when a name is also sent)
stay in the generator form error region. Those responses do not change the generator on the
list and do not change the name, description, content type, template, or parameters. Saving a
location scheme (which can also change the generator together with other fields), renaming one,
setting only the description, copying one, and deleting one are separate actions. Content list
generators are a separate Design action.

### Set a location scheme description (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then
**Contexts / schemes**. Choose a **context**. On a location scheme row, **Description** loads
that scheme (`GET …/sitemanage/publishingdesign/schemes/{schemeId}`) and opens
**Location scheme description**. The form shows the current **name**, **generator**,
**content type**, **template**, and **parameters** and does not let you change them.
Change **Description**. **Save description** sends
`PUT …/sitemanage/publishingdesign/schemes/{schemeId}` (the same update already used by
Design; there is no second description resource) with a `locationScheme` object that contains
only the description. Name, generator, content type, template, context, and
`schemeParameter` entries are omitted, so the server leaves those stored. The scheme id
does not change. A blank description clears the stored description.

The context's location-scheme list keeps the previous description until that update succeeds,
then shows the new description (or none, when cleared) with the same name and generator. If
the list refresh fails after a successful update, that row's description is still replaced and
the other fields on the row stay.
**Cancel** closes the form and does not update the scheme. A description longer than 255
characters (`RXLOCATIONSCHEME.DESCRIPTION`) is rejected in the form and does not call the
update.

HTTP **400** (description longer than 255 characters), **403** (not Admin or Designer), and
**409** (location scheme name already exists in that context, when a name is also sent)
stay in the description form error region. Those responses do not change the description on
the list and do not change the name, generator, content type, template, or parameters. Saving a
location scheme (which can also change the description together with other fields), renaming
one, setting only the generator, setting only the content type, adding one parameter, copying
one, and deleting one are separate actions. Publishing context descriptions and content list
descriptions are separate Design actions.

### Set a location scheme content type (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then
**Contexts / schemes**. Choose a **context**. On a location scheme row, **Content type** loads
that scheme (`GET …/sitemanage/publishingdesign/schemes/{schemeId}`) and opens
**Location scheme content type**. The form shows the current **name**, **generator**,
**description**, **template**, and **parameters** and does not let you change them.
Change **Content type id**. **Save content type** sends
`PUT …/sitemanage/publishingdesign/schemes/{schemeId}` (the same update already used by
Design; there is no second content-type resource) with a `locationScheme` object that contains
only the content type id. Name, generator, description, template, context, and
`schemeParameter` entries are omitted, so the server leaves those stored. The scheme id
does not change. A blank content type does not clear the stored id.

The context's location-scheme list keeps the previous content type until that update succeeds,
then shows the new content type id with the same name, generator, and description. If the list
refresh fails after a successful update, that row's content type is still replaced and the
other fields on the row stay.
**Cancel** closes the form and does not update the scheme. A blank or whitespace content type,
zero, a negative value, or any value that is not a positive whole number is rejected in the
form and does not call the update.

HTTP **400** (content type is not a positive number), **403** (not Admin or Designer), and
**409** (another location scheme in that context already uses this template and content type,
or a scheme name sent with the update already exists in the context) stay in the content-type
form error region. Those responses do not change the content type on the list and do not
change the name, generator, description, template, or parameters. Saving a location scheme
(which can also change the content type together with other fields), renaming one, setting
only the generator, setting only the description, adding one parameter, copying one, and
deleting one are separate actions. Setting only the template is described below and is not
this action.

### Set a location scheme template (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then
**Contexts / schemes**. Choose a **context**. On a location scheme row, **Template** loads
that scheme (`GET …/sitemanage/publishingdesign/schemes/{schemeId}`) and opens
**Location scheme template**. The form shows the current **name**, **generator**,
**description**, **content type**, and **parameters** and does not let you change them.
Change **Template id**. **Save template** sends
`PUT …/sitemanage/publishingdesign/schemes/{schemeId}` (the same update already used by
Design; there is no second template resource) with a `locationScheme` object that contains
only the template id. Name, generator, description, content type, context, and
`schemeParameter` entries are omitted, so the server leaves those stored. The scheme id
does not change. A blank template does not clear the stored id.

The context's location-scheme list keeps the previous template until that update succeeds,
then shows the new template id with the same name, generator, description, and content type.
If the list refresh fails after a successful update, that row's template is still replaced
and the other fields on the row stay.
**Cancel** closes the form and does not update the scheme. A blank or whitespace template,
zero, a negative value, or any value that is not a positive whole number is rejected in the
form and does not call the update.

HTTP **400** (template is not a positive number), **403** (not Admin or Designer), and
**409** (another location scheme in that context already uses this template and content type,
or a scheme name sent with the update already exists in the context) stay in the template
form error region. Those responses do not change the template on the list and do not
change the name, generator, description, content type, or parameters. Saving a location scheme
(which can also change the template together with other fields), renaming one, setting
only the generator, setting only the description, setting only the content type, adding one
parameter, copying one, and deleting one are separate actions. Copying a location scheme may
store a different template id only so the copy stays unique; that is not this action.

### Add one location scheme parameter (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then
**Contexts / schemes**. Choose a **context**. On a location scheme row, **Add parameter** loads
that scheme (`GET …/sitemanage/publishingdesign/schemes/{schemeId}`) and opens
**Add location scheme parameter**. The form shows the current **name**, **generator**,
**description**, **content type**, **template**, and **parameters** and does not let you change
those fields. Enter one parameter **name**, **type** (`String` or `BackendColumn`), and
**value**. **Add parameter** sends
`PUT …/sitemanage/publishingdesign/schemes/{schemeId}` (the same update already used by
Design; there is no second parameter resource) with a `locationScheme` object that contains
`addParameter` set to true and one parameter under `parameters.schemeParameter` (name, type, and value). Name, generator,
description, content type, template, and context are omitted, so the server leaves those
stored. The scheme id does not change. Stored parameters stay; the server appends this one
and assigns the next sequence. The context scheme list includes each scheme's parameters.

The new parameter is listed on that scheme only after the update succeeds. Until then the
previous parameter list stays, including while the request is still in progress. If the list
refresh fails after a successful update, that scheme still shows the previous parameters plus
the one just added. Other schemes on the context stay.
**Cancel** closes the form and does not update the scheme. A blank name, a blank value, a name
or type longer than 50 characters (`RXLOCATIONSCHEMEPARAMS.NAME` and `TYPE`), or a name that
already exists on the scheme is rejected in the form and does not call the update. A duplicate
name does not add a second row and does not change the stored parameter.

HTTP **400** (the parameter is missing, blank, or longer than its column), **403** (not Admin
or Designer), and **409** (that parameter name already exists on the scheme, or a scheme name
sent with the add already exists in the context) stay in the add-parameter form error region.
Those responses do not change the parameter list and do not change the name, generator,
description, content type, or template. Saving a location scheme (which can replace the whole
parameter list together with other fields), renaming one, setting only the generator, setting
only the description, copying one, and deleting one are separate actions. Removing one
parameter is described below and is not this action. Changing one parameter value is
described after that and is not this action.

### Browse for a location scheme parameter path (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then
**Contexts / schemes**, choose a **context**, and open a location scheme (for example
**Add location scheme**). In the scheme editor, **Show site root / path browser** mounts the
site-root browser; **Hide site root / path browser** closes it. The browser starts at the CMS
root path `//Sites` and lists that folder's children from the pathmanagement folder API
(`GET /services/pathmanagement/path/folder<path>`) — the same folder listing the Home
**Library** section uses.

The toolbar shows the path being browsed. **Up** moves to the parent folder (at the root it
stays at `/`). Choosing a **folder** row opens that folder and copies its path into the
scheme parameter **value** field. Choosing a **file** row copies its path into the value
field only; the browser stays in the current folder. **Use this path** copies the path
currently shown in the toolbar into the value field without changing folders.

Selecting a path only fills the value field. Nothing is saved until you save the scheme
itself, and browsing creates no folders or items. Closing (**Hide**) and reopening the
browser starts again at `//Sites`.

When a folder has no children (or the path no longer exists) the browser shows **Empty
folder or path not found.** When the folder request fails, the list empties and an alert
shows the generic publish error instead of partial results. While a folder loads, a loading
message replaces the list.

The **Up**, **Use this path**, and empty-folder labels are fixed English text in the current
build; they do not follow the session locale. The folder/file icons in each row are
decorative — the row name, and whether choosing it navigates (folder) or only selects
(file), is the behavior to rely on.

### Remove one location scheme parameter (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then
**Contexts / schemes**. Choose a **context**. On a location scheme that already lists
parameters, **Remove** next to one parameter loads that scheme
(`GET …/sitemanage/publishingdesign/schemes/{schemeId}`) and opens
**Remove location scheme parameter**. The form shows the current **name**, **generator**,
**description**, **content type**, **template**, the parameter to remove, and the other
parameters. It does not let you change those fields. **Remove parameter** sends
`PUT …/sitemanage/publishingdesign/schemes/{schemeId}` (the same update already used by
Design; there is no second parameter resource) with a `locationScheme` object that contains
`removeParameter` set to true and that one parameter under `parameters.schemeParameter`
(the name; type and value may be sent and are not written onto the parameters that stay).
Name, generator, description, content type, template, and context are omitted, so the server
leaves those stored. The scheme id does not change. The server removes only that parameter
name. Other parameters stay, including their sequence and values. Removing the last
parameter leaves an empty parameter list and does not delete the scheme.

The parameter leaves that scheme's list only after the update succeeds. Until then the
previous parameter list stays, including while the request is still in progress. If the list
refresh fails after a successful update, that scheme still drops the removed parameter and
keeps the others. Other schemes on the context stay.
**Cancel** closes the form and does not update the scheme.

HTTP **400** (the remove does not name exactly one parameter, or the name is blank or longer
than 50 characters), **403** (not Admin or Designer), and **409** (that parameter name is not
on the scheme, or a scheme name sent with the update already exists in the context) stay in
the remove-parameter form error region. Those responses do not change the parameter list and
do not change the name, generator, description, content type, or template. Saving a location
scheme (which can replace the whole parameter list together with other fields), adding one
parameter, changing one parameter value, renaming one, setting only the generator, setting
only the description, setting only the content type, setting only the template, copying one,
and deleting one are separate actions.

### Change one location scheme parameter value (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then
**Contexts / schemes**. Choose a **context**. On a location scheme that already lists
parameters, **Value** next to one parameter loads that scheme
(`GET …/sitemanage/publishingdesign/schemes/{schemeId}`) and opens
**Change location scheme parameter value**. The form shows the current **name**, **generator**,
**description**, **content type**, **template**, the parameter name, type, sequence, and
current value, and the other parameters. It does not let you change the scheme identity or
that parameter's name, type, or sequence. Enter the new **value**. **Save value** sends
`PUT …/sitemanage/publishingdesign/schemes/{schemeId}` (the same update already used by
Design; there is no second parameter resource) with a `locationScheme` object that contains
`updateParameterValue` set to true and that one parameter under `parameters.schemeParameter`
(the stored name and the new value). Name, generator, description, content type, template,
and context are omitted, so the server leaves those stored. The scheme id does not change.
The server replaces only that parameter's value. Its name, type, and sequence stay. Other
parameters stay. The stored parameter set is not replaced.

The new value is listed on that scheme only after the update succeeds. Until then the
previous value stays, including while the request is still in progress. If the list refresh
fails after a successful update, that scheme still shows the new value and keeps the other
parameters and their type and sequence. Other schemes on the context stay.
**Cancel** closes the form and does not update the scheme. A blank or whitespace value is
rejected in the form and does not call the update, so it does not clear the stored value.

HTTP **400** (the update does not name exactly one parameter, the name is blank or longer
than 50 characters, or the value is blank), **403** (not Admin or Designer), and **409**
(that parameter name is not on the scheme, or a scheme name sent with the update already
exists in the context) stay in the value form error region. Those responses do not change
the previous value and do not change the name, type, sequence, the other parameters, the
scheme name, generator, description, content type, or template. Saving a location scheme
(which can replace the whole parameter list together with other fields), adding one
parameter, removing one parameter, changing a parameter type, changing a parameter sequence,
renaming one, setting only the generator, setting only the description, setting only the
content type, setting only the template, copying one, and deleting one are separate actions.

### Change one location scheme parameter type (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then
**Contexts / schemes**. Choose a **context**. On a location scheme that already lists
parameters, **Type** next to one parameter loads that scheme
(`GET …/sitemanage/publishingdesign/schemes/{schemeId}`) and opens
**Change location scheme parameter type**. The form shows the current **name**, **generator**,
**description**, **content type**, **template**, the parameter name, current type, sequence,
and value, and the other parameters. It does not let you change the scheme identity or
that parameter's name, value, or sequence. Choose the new **type** (`String` or
`BackendColumn`; a type already stored that is neither of those stays in the list).
**Save type** sends
`PUT …/sitemanage/publishingdesign/schemes/{schemeId}` (the same update already used by
Design; there is no second parameter resource) with a `locationScheme` object that contains
`updateParameterType` set to true and that one parameter under `parameters.schemeParameter`
(the stored name, the new type, and the stored value). Name, generator, description,
content type, template, and context are omitted, so the server leaves those stored. The
scheme id does not change. The server replaces only that parameter's type. Its name, value,
and sequence stay. Other parameters stay. The stored parameter set is not replaced. A value
or sequence sent with the type is not applied.

The new type is listed on that scheme only after the update succeeds. Until then the
previous type stays, including while the request is still in progress. If the list refresh
fails after a successful update, that scheme still shows the new type and keeps the value,
sequence, and the other parameters. Other schemes on the context stay.
**Cancel** closes the form and does not update the scheme. A blank type is rejected in the
form and does not call the update, so it does not clear the stored type.

HTTP **400** (the update does not name exactly one parameter, the name is blank or longer
than 50 characters, the type is blank or longer than 50 characters
(`RXLOCATIONSCHEMEPARAMS.TYPE`), or the stored value is blank), **403** (not Admin or
Designer), and **409** (that parameter name is not on the scheme, or a scheme name sent
with the update already exists in the context) stay in the type form error region. Those
responses do not change the previous type and do not change the name, value, sequence, the
other parameters, the scheme name, generator, description, content type, or template.
Saving a location scheme (which can replace the whole parameter list together with other
fields), adding one parameter, removing one parameter, changing a parameter value, changing
a parameter sequence, renaming one, setting only the generator, setting only the
description, setting only the content type, setting only the template, copying one, and
deleting one are separate actions.

### Change one location scheme parameter sequence (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then
**Contexts / schemes**. Choose a **context**. On a location scheme that already lists
parameters, **Sequence** next to one parameter loads that scheme
(`GET …/sitemanage/publishingdesign/schemes/{schemeId}`) and opens
**Change location scheme parameter sequence**. The form shows the current **name**,
**generator**, **description**, **content type**, **template**, the parameter name, type,
current sequence, and value, and the other parameters with their sequences. It does not
let you change the scheme identity or that parameter's name, type, or value. Enter the
new **sequence** (`RXLOCATIONSCHEMEPARAMS.SEQUENCE`, a SQL integer). **Save sequence**
sends `PUT …/sitemanage/publishingdesign/schemes/{schemeId}` (the same update already
used by Design; there is no second parameter resource) with a `locationScheme` object
that contains `updateParameterSequence` set to true and that one parameter under
`parameters.schemeParameter` (the stored name and the new sequence). Name, generator,
description, content type, template, and context are omitted, so the server leaves those
stored. The scheme id does not change. The server replaces only that parameter's
sequence. Its name, type, and value stay. Other parameters stay, including their
sequences. The stored parameter set is not replaced. A type or value sent with the
sequence is not applied.

The new sequence is listed on that scheme only after the update succeeds. Until then the
previous sequence stays, including while the request is still in progress. If the list
refresh fails after a successful update, that scheme still shows the new sequence and
keeps the type, value, and the other parameters and their sequences. Other schemes on
the context stay.
**Cancel** closes the form and does not update the scheme. A blank sequence, or a value
that is not an integer, is rejected in the form and does not call the update, so it does
not clear the stored sequence.

HTTP **400** (the update does not name exactly one parameter, the name is blank or longer
than 50 characters, the sequence is missing, or the stored type or value is blank),
**403** (not Admin or Designer), and **409** (that parameter name is not on the scheme,
or a scheme name sent with the update already exists in the context) stay in the sequence
form error region. Those responses do not change the previous sequence and do not change
the name, type, value, the other parameters or their sequences, the scheme name,
generator, description, content type, or template. Saving a location scheme (which can
replace the whole parameter list together with other fields), adding one parameter,
removing one parameter, changing a parameter value, changing a parameter type, renaming
one, setting only the generator, setting only the description, setting only the content
type, setting only the template, copying one, and deleting one are separate actions.

### Rename one location scheme parameter (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then
**Contexts / schemes**. Choose a **context**. On a location scheme that already lists
parameters, **Name** next to one parameter loads that scheme
(`GET …/sitemanage/publishingdesign/schemes/{schemeId}`) and opens
**Rename location scheme parameter**. The form shows the current **name**, **generator**,
**description**, **content type**, **template**, the parameter name, type, sequence, and
value, and the other parameters. It does not let you change the scheme identity or that
parameter's type, value, or sequence. Enter the new **name**. **Save name** sends
`PUT …/sitemanage/publishingdesign/schemes/{schemeId}` (the same update already used by
Design; there is no second parameter resource) with a `locationScheme` object that contains
`updateParameterName` set to true and that one parameter under `parameters.schemeParameter`
(the stored `name` and the new `newName`). The scheme name, generator, description, content
type, template, and context are omitted, so the server leaves those stored. The scheme id
does not change. The server replaces only that parameter's name. Its type, value, and
sequence stay. Other parameters stay. The stored parameter set is not replaced. A type,
value, or sequence sent with the rename is not applied.

The new name is listed on that scheme only after the update succeeds. Until then the
previous name stays, including while the request is still in progress. If the list refresh
fails after a successful update, that scheme still shows the new name and keeps the type,
value, sequence, and the other parameters. Other schemes on the context stay.
**Cancel** closes the form and does not update the scheme. A blank or whitespace name, a
name longer than 50 characters (`RXLOCATIONSCHEMEPARAMS.NAME`), or a name already used by
another parameter on the scheme is rejected in the form and does not call the update, so
it does not clear or replace the stored name.

HTTP **400** (the update does not name exactly one parameter, or the stored name or the
new name is blank or longer than 50 characters), **403** (not Admin or Designer), and
**409** (that parameter name is not on the scheme, the new name is already on a different
parameter, or a scheme name sent with the update already exists in the context) stay in
the name form error region. Those responses do not change the previous name and do not
change the type, value, sequence, the other parameters, the scheme name, generator,
description, content type, or template. Saving a location scheme (which can replace the
whole parameter list together with other fields), adding one parameter, removing one
parameter, changing a parameter value, changing a parameter type, changing a parameter
sequence, renaming the scheme, setting only the generator, setting only the description,
setting only the content type, setting only the template, copying one, and deleting one
are separate actions.

### Copy a location scheme (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then
**Contexts / schemes**. Choose a **context**. On a location scheme row, **Copy** opens
**Copy location scheme** (it does not call the server). Enter a **new name**. **Copy scheme**
loads the source scheme and posts
`POST …/sitemanage/publishingdesign/contexts/{contextId}/schemes` with a `locationScheme`
object: the new name plus the source generator, description, content type, template, and
`schemeParameter` entries (the location path is one of those parameters), with `copy` set
so the server can tell this create from **Add scheme**. A flat JSON body without the
`locationScheme` root is not saved. There is no separate copy resource.

The database allows one location scheme for each context, template, and content type
(`UIX_RXLOCSCHEME`). The copy keeps the source scheme's assignment in place, so publishing
that template is unchanged. The new row is still saved on the same context: when that
assignment is already used, the copy is stored with a different template id and the same
content type, generator, and parameters. It appears in the context's location-scheme list
only after that create succeeds.
**Cancel** closes the form and does not call the server. A blank name, or a name longer than
50 characters (`RXLOCATIONSCHEME.SCHEMENAME`), is rejected in the form and does not call the
server.

HTTP **400** (name or generator invalid), **403** (not Admin or Designer), and **409** (that
name already exists in the context) stay in the copy form error region. Those responses do
not add the new name to the list. Editing a location scheme, renaming one, deleting one, and copying an
edition are separate actions.

### Delete a location scheme (Design)

From **Publish** (`spa.jsp?entry=publish&section=design`), open **Design** then
**Contexts / schemes**. Choose a **context**. On a location scheme row, **Delete** asks
**Delete this design object? This cannot be undone.** Dismissing that confirm does not
call the server, and the row stays on that context. Confirm sends
`DELETE …/sitemanage/publishingdesign/schemes/{schemeId}` (the same delete already used
by Design; there is no second delete resource). The row leaves that context's list only
after the delete succeeds. If the list refresh fails after a successful delete, that row
is still removed. Other schemes on the context stay.

HTTP **400** (scheme id missing or invalid), **403** (not allowed), and **409** (the scheme
cannot be deleted, for example it is still in use) stay in the contexts error region.
Those responses do not remove the row and do not claim the scheme was deleted. Saving,
renaming, or copying a location scheme, and deleting an edition, a content list, or a
publishing context, are separate actions.

### Start or stop a publish job (Runtime)

From **Publish** (`spa.jsp?entry=publish&section=runtime`), choose a **site** and
**publish server**. The Runtime list shows editions for that server. **Start** queues
`POST …/sitemanage/publishingdesign/runtime/editions/{editionId}/start`. When a job is
running, **Stop** posts `POST …/sitemanage/publishingdesign/runtime/jobs/{jobId}/stop`
(falls back to ops `stopPublishing` if needed). An idle edition (no running job id)
does not show **Stop**. If both stop calls fail, the Runtime error region shows the
server message (not a successful **Last result**). A running edition also shows **Open job**,
which switches to **Status** and opens the job-detail panel for that job id (the same panel
as choosing the job on Status). An idle edition (no running job id) does not show **Open job**.
**Demand publish** (same Runtime section) uses the selected edition. Enter one or
more **content ids** (comma, space, or semicolon separated) and choose **Queue demand**.
The shell posts
`POST …/sitemanage/publishingdesign/runtime/editions/{editionId}/demand` with
`{ "contentIds": ["…"] }` for the parsed ids. An empty id list does not call the
server; the section shows **Select an edition and enter at least one content id**.
That validation message stays if the publish-server list finishes loading after
**Queue demand** (the edition reload does not clear it).
HTTP errors (for example a missing folder parent) stay in the Runtime error region
and do not switch to Status. Success shows **Last result** with status `queued`,
the request id, and a job id when the publisher has already assigned one.
The **Last result** status region shows
started/cancelled (or the job state) plus job id. Listing may pass `pubServerId` so only
editions on the selected server appear. **Filter editions by name** narrows that
loaded list (case-insensitive substring). Clearing the filter shows every edition
again. No name match is an empty state, not an error; start and stop errors stay
in the alert. **Refresh** (or the list reload that runs when the publish server
finishes loading) does not clear the name filter and does not replace that empty
state with Loading while the new list is still on the way. **Start** and **Stop** still act only on the edition whose button
you use. Design edition save and Sites list filter are separate sections. Runtime chrome (site, publish server, refresh, idle, start,
demand publish, content ids, queue demand, clear site record, purge log, and the
related prompts) is loaded from the publishing message catalog. The default
**en-us** pack supplies those labels; other locales fall back to that English
until they are translated.

### Search and filter publish logs

From **Publish** (`spa.jsp?entry=publish&section=logs`), the **Logs** section lists historical
publish jobs. Choose a **site**, optional **server id**, **days** window, and **max count**, then
click **Logs** to load rows (`POST …/sitemanage/pubstatus/logs`). The **days** value
(3, 5, or 10) is the server query window: the publish-status lookup includes a start-date
bound for that many days and a max-count limit. It does not load every historical job and
drop older rows in memory. Use **Status** (All / Failed /
Success) and **Search** to filter the loaded table by site, server, job id, or status without
another round trip. **Failures only (server)** sets `showOnlyFailures` on the logs request so the
server query returns failed jobs only (aborted, canceled, completed with failures, or restart
needed), still inside the same day window. **Export** downloads a CSV of the rows currently on screen
(job, site, server, status), including after **Status** and **Search**. An empty filter still
downloads a header-only file; if the file cannot be built, the section shows
**Could not export the filtered publish logs.** Open **details** on a row for item-level log lines (those details
have their own text filter). From an item row, **view** then **Open in editor** probes
`GET …/itemmanagement/item/fields/{contentId}` and, on success, opens the React content editor
for that content id (`spa.jsp?entry=editor&contentId=…&mode=edit`). HTTP **403** (not allowed)
and **404** (item not found) stay on the log item detail as an error — they do not open a blank
editor window and the log list stays on screen. A row with no content id has no **Open in editor**
action. **Copy location** on an item row writes the published file location
(or the file name when the location is blank) to the clipboard and shows
**Location copied**. **Dismiss** clears that confirmation and does not change
the log list or close the details. A row with neither location nor file name
shows **No location to copy** and does not claim success. If the clipboard
write fails, **Could not copy location** stays on the details panel.

### Filter current jobs by site (Status)

From **Publish** → **Status** (`spa.jsp?entry=publish&section=status`), the current-jobs
table lists jobs returned by `GET …/sitemanage/pubstatus/current`. That list is running jobs
plus jobs that finished as **Completed with failures**, **Failed** (aborted), or publish-server
database reconfigure (**Failed**) during the last day — even after the publisher drops them from
its in-memory active ids. A clean **Completed** job and a user-cancelled job do not stay on this
list (use **Logs** for that history). **Filter Sites**
narrows that table by site name or site id (case-insensitive; no extra publish request).
Clear the field to restore the full list. When jobs are loaded but none match, Status shows
**No jobs match this site filter**. **Filter editions** narrows the same loaded list by
edition name (case-insensitive contains; no extra publish request). Jobs that have no edition
name stay hidden while that box is not empty. Clear **Filter editions** to restore the list
that **Filter Sites** still shows. When jobs are loaded but none match the edition text, Status
shows **No jobs match this edition filter** — that is an empty match, not an error. A later
reload that returns HTTP **403** keeps Status on screen with the error; it does not replace the
panel with a blank page. When the server returns no jobs at all, Status still shows
**No active publishing jobs**. **Stop** is unchanged and applies only to visible running jobs.

### Job detail (Status)

From **Publish** → **Status**, choose a job’s site name. A detail panel shows the job id, site, edition name when the status API includes one, and status. Optional fields that the API omits are left blank. When the job failed (including **Completed with failures**) and the API includes error text, the panel shows that text. The same panel lists that job’s content items from `POST …/sitemanage/pubstatus/details` (the log-details payload). Each row shows the content id and a name or title when the payload includes one (`title`, `name`, or the item file name). An empty item list is **No content items for this job**, not an error. **Open in editor** on a row probes `GET …/itemmanagement/item/fields/{contentId}` and, on success, opens the React content editor (`spa.jsp?entry=editor&contentId=…&mode=edit`). A row with no content id has no **Open in editor** control. HTTP **403** and **404** on the item list stay in the detail panel (the job fields remain; the list is not treated as empty success). The same 403/404 on the editor probe stay in the panel and do not open a blank editor window. A failed job stays on Status for the last day after it leaves the active id set; while the publisher still has the live job, the panel includes that publisher message. **Close** (Back) hides the panel and does **not** stop the job. **Stop** stays on the row for running jobs and still requires confirm.

### Deep links to a job or demand request

Notification emails and demand-publish redirects land on a specific job instead of the generic section:

- `spa.jsp?entry=publish&section=logs&jobId={id}` — **Logs** loads once and opens the matching job detail. This is the link behind `$sys.editionLogUrl` in scheduled-edition completion notifications.
- `spa.jsp?entry=publish&section=status&requestId={id}` — **Status** preselects the matching current job. This is where demand publish (`/publisher/demandpublishing`) redirects after queuing, so the queued request is surfaced immediately.

Only `section=status|logs` honor these params. Unsafe characters are dropped, and unknown ids show the plain section list — never an error page.

### Cancel or stop an in-flight publish job

From **Publish** → **Status**, or from a site workspace **Status** list, **Stop** is shown only for jobs whose status is running (not completed, failed, or already stopping). Confirm the dialog. The shell posts `POST …/publishmanagement/servers/stopPublishing/{jobId}`. Success refreshes the Status list. Dismissing the confirm does not call the server. Jobs that are not running have no Stop control. HTTP **403** (forbidden), **404** (unknown job), and **409** (job cannot be stopped — already finished or already stopping) are shown as errors in Status; they are **not** treated as success.

### Item Publish Now and Take Down (Content Explorer)

From **Content Explorer** (`spa.jsp?entry=explorer`), select a **page**, **asset**, or **folder**. **Publish Now** demand-publishes a page or asset. For a folder, one confirm publishes the pages and assets directly in that folder (nested folders are named and skipped). **Take Down** unpublishes a page or asset from its site (not a folder). **Schedule** sets or clears item publish and removal dates (`GET …/getitemdates/{id}`, `POST …/setitemdates`). **Clear scheduled dates** clears both dates after one confirm: one page or asset uses a dialog (HTTP **400** / **403** / **409** stay on that dialog); two or more checked pages or assets use one confirm, skip and name folders, and do not treat a per-item **400** / **403** / **409** as full success. Cancel does not write. **Publishing History** shows item-level publish/takedown rows (`GET …/item/pubhistory/{id}`). Publish Now, Take Down, Stage, and Schedule confirm first. Application-level `FORBIDDEN` / `BADCONFIG` / `INVALID` responses are failures (the Server actions error region), not success. HTTP **404** / **403** on publishing history are errors in the history dialog, not empty success. See [Content Explorer](id:admin-content-explorer) for the exact URLs, linked-page confirm, schedule fields, and history dialog. Stage from Explorer is a separate action.

From the **React Content Editor** (`spa.jsp?entry=editor`) in **Edit** mode, **Publish now** demand-publishes the already-open page or asset after confirm (same sitemanage `publish/page/{id}` or `publish/resource/{id}` GETs as Explorer **Publish Now**, not the demand-publish servlet page). The confirm asks **Publish this item now?** Confirm closes the dialog and shows **Publish started.** only after the server accepts. **Cancel** closes the dialog and does not call the server. HTTP **400** (the request was rejected), **403** (publish not allowed), and **409** (the item cannot be published right now) stay on the dialog with a named error — they are not success, the dialog stays open, and no **Publish started.** is shown. HTTP 200 with application-level `FORBIDDEN` / `BADCONFIG` is likewise a failure on the editor host, not success. **View** and **Promote** stay read-only (no **Publish now**). Templates and other non-page/non-asset types stay unavailable. This is not approve, not **Stage**, and not **Schedule**.

**Schedule** on that same editor host loads and saves start/end publish dates for the already-open page or asset (`GET /services/itemmanagement/item/getitemdates/{id}`, `POST /services/itemmanagement/item/setitemdates`). Cancel does not write. Invalid ranges stay on the form. HTTP **400** / **403** and application-level `FORBIDDEN` / `INVALID` / `BADCONFIG` are not success. **View** mode has no **Schedule** control. Explorer and the Publishing site workspace keep their own schedule editors.

**Clear schedule** on that same editor host clears the start and removal dates for the already-open page or asset after one confirm. It loads `GET /services/itemmanagement/item/getitemdates/{id}`, then posts empty dates (`POST /services/itemmanagement/item/setitemdates` with empty `startDate`, `endDate`, and `comments`). Success reloads those dates and shows them empty only when the reload has neither date. **Cancel** does not call the server and does not reload. HTTP **400**, **403**, and **409**, and HTTP 200 with application-level `FORBIDDEN` / `INVALID` / `BADCONFIG`, stay on the confirm — they are not success, and the dates on that confirm stay as loaded. **View** mode has no **Clear schedule** control. Setting a non-empty schedule stays on **Schedule**. Explorer **Clear scheduled dates** is a separate action.

**Approve for incremental** on that same editor host approves the already-open page or asset onto the incremental publish queue after one confirm. Confirm posts `POST /services/sitemanage/publish/incremental/explorer/{contentId}/approve` (the same Explorer incremental-queue client, not a second queue API). **Approved onto the incremental queue** is shown only after HTTP 204. **Cancel** does not call the server. A template or other item that is not a page or asset is not queued and is not marked approved. HTTP **400**, **403**, and **409** stay on the confirm and do not claim a new approval. **View** mode has no **Approve for incremental** control. This is not remove from the queue, not **Publish now**, not **Stage**, and not **Schedule**. **Unapprove from incremental** is a separate control. Folders are not edited in this host.

**Unapprove from incremental** on that same editor host removes approval from the already-open page or asset on the incremental publish queue after one confirm. Confirm posts `POST /services/sitemanage/publish/incremental/explorer/{contentId}/unapprove` (the same Explorer incremental-queue client, not a second queue API). **Unapproved from the incremental queue** is shown, and **Approved onto the incremental queue** is cleared, only after that call succeeds. **Cancel** does not call the server. A template, folder, or other item that is not a page or asset is not sent to the server and is not marked unapproved. HTTP **400**, **403**, and **409** stay on the confirm, leave **Approved onto the incremental queue** in place, and do not claim the item was unapproved. **View** mode has no **Unapprove from incremental** control. This is not approve, not **Remove from incremental**, not **Publish now**, not **Stage**, and not **Schedule**.

**Remove from incremental** on that same editor host removes the already-open page or asset from the incremental publish queue after one confirm. Confirm posts `POST /services/sitemanage/publish/incremental/explorer/{contentId}/remove` (the same Explorer incremental-queue client, not a second queue API). **Removed from the incremental queue** is shown, and any **Approved onto the incremental queue** or **Unapproved from the incremental queue** mark is cleared, only after that call succeeds. **Cancel** does not call the server. A template, folder, or other item that is not a page or asset is not sent to the server and is not marked removed. HTTP **400**, **403**, and **409** stay on the confirm and do not claim the item was removed. **View** mode has no **Remove from incremental** control. This is not approve, not unapprove, not **Publish now**, not **Stage**, and not **Schedule**. Explorer **Remove from incremental queue** stays the Explorer action.

**Stage** on that same editor host copies the already-open page or asset to staging after confirm (`GET /services/sitemanage/publish/page/staging/{id}` or `/resource/staging/{id}`). Cancel does not call staging. **View** mode, promote mode, templates, folders, and a new unsaved item have no **Stage** control. HTTP **400** and **403**, and HTTP 200 with application-level `FORBIDDEN` / `BADCONFIG` / `INVALID`, stay on the editor host as a failure — they are not success. Stage does not publish live and does not take the item down.

**Remove from staging** on that same editor host removes the already-open page or asset from staging after confirm (`GET /services/sitemanage/publish/takedown/page/staging/{id}` or `/takedown/resource/staging/{id}`). Cancel does not call the service. **View** mode, promote mode, templates, folders, and a new unsaved item have no **Remove from staging** control. HTTP **400** and **403**, and HTTP 200 with application-level `FORBIDDEN` / `BADCONFIG` / `INVALID`, stay on the editor host as a failure — they are not success. Remove from staging does not unpublish the live site and does not delete the CMS item. Explorer and the Publishing site workspace still have their own remove-from-staging actions.

**Publishing history** on that same editor host (Edit or View) lists item-level publish and takedown rows for the already-open page or asset (`GET /services/itemmanagement/item/pubhistory/{id}`). It does not publish or take down. An item that has never been published shows an empty-history message. HTTP **404** and **403** are errors in the history dialog, not empty success. Promote mode, folders, templates, and a new unsaved item have no **Publishing history** control.

**Take down** on that same editor host unpublishes the already-open page or asset (same meaning as Explorer **Take Down**). Confirm first. Linked pages (`GET /services/itemmanagement/item/findLinkedItems/{id}`) are listed on the confirm (up to ten). Confirm then calls `GET /services/sitemanage/publish/takedown/page/{id}` or `/takedown/resource/{id}`, or `PUT` of the linked-page list when that list is non-empty. Cancel does not call takedown. **View** mode, folders, templates, and a new unsaved item (no content id yet) have no **Take down** control. HTTP 200 with application-level `FORBIDDEN` / `BADCONFIG` / `INVALID` is a failure on the editor host, not success. Take down does not delete the CMS item.

## Virtual Sites and docs builds

For Git/filesystem, CSV/filesystem, SQL/database, or HTTP JSON Virtual Sites such as product documentation:

- Offline / CI builds use `scripts/build-cms-docs.bat` / `scripts/build-cms-docs.sh` to emit static HTML without a full CMS UI session. CSV trees can use `PSVirtualSiteBuildMain … csv-filesystem`. SQL trees use `PSVirtualSiteBuildMain … sql-database` (in-memory H2 only). Local object-key directories use `PSVirtualSiteBuildMain … object-storage` (no cloud credentials). Local iCalendar fixtures use `PSVirtualSiteBuildMain … icalendar` (`calendar.ics` or `_config.yaml` `icalendar.file`; no CalDAV).
- **Build** (`POST /sites/{nameOrId}/virtual/build`) writes a staging tree under
  `{install}/tmp/virtual-sites/{siteKey}` (or an optional `outputRoot`). Each build re-reads the
  current Git/filesystem, CSV tree (`csv-filesystem`), H2 `SELECT` (`sql-database`), HTTP
  JSON catalog (`http-json`: local fixture / loopback `http.url`), object-storage keys
  (`object-storage`: Markdown / HTML / JSON under a local `rootPath`), or rss-atom feeds
  (`rss-atom`: local `feed.xml` / `atom.xml` / `rss.file` or loopback `rss.url`), or
  iCalendar fixtures (`icalendar`: local `calendar.ics` / `icalendar.file`; no CalDAV). After
  `git pull`, a local Markdown edit, a CSV change, a `_config.yaml` change, a SQL
  `queryFile` / `sql.query` change, an H2 row change, a JSON catalog / `_config.yaml`
  edit, an object-storage Markdown / HTML / JSON key or `_config.yaml`
  (`objects.keys`) edit, an RSS/Atom fixture / `_config.yaml` edit, or an iCalendar
  fixture (`calendar.ics` / `icalendar.file`) / `_config.yaml` edit, run Build (or
  Publish) again — no CMS restart. File watchers are not used. `sql-database` requires `_config.yaml` with a `sql:` mapping
  (`jdbc:h2:mem:`; Oracle / MySQL / SQL Server URLs return **400**). `http-json` requires
  `_config.yaml` (versions plus `http.url` or `http.file`); `virtual.remoteUrl` is **400**.
  `object-storage` requires `_config.yaml` and a portable-safe local `rootPath`; leftover
  `virtual.remoteUrl` is **400**.
- **Publish** (`POST /sites/{nameOrId}/virtual/publish`) runs that build, then copies the
  assembled HTML/assets to the Site **filesystem publish location** (`IPSSite.root` / Site
  publishing root). Staging `_meta` files are not copied. Redirect HTML and `redirects.json`
  from optional `_redirects.yaml` are copied with the site. `sql-database` Publish is
  in-memory H2 only (`jdbc:h2:mem:`); Oracle / MySQL / SQL Server URLs return **400**.
  `http-json` Publish uses a local JSON fixture or loopback catalog (`http.url` /
  `http.file` in `_config.yaml`); leftover `virtual.remoteUrl` is **400** (no secrets on
  the envelope). `object-storage` Publish uses a portable-safe local object-key `rootPath`
  (Markdown / HTML / JSON keys; no cloud URLs, IAM, or access keys); leftover
  `virtual.remoteUrl` is **400**. `rss-atom` Publish uses a local RSS 2.0 / Atom
  fixture or loopback feed (`feed.xml` / `atom.xml` or `_config.yaml` `rss.file`); leftover
  `virtual.remoteUrl` and credential properties are **400** (no live feeds). `icalendar`
  Publish uses a local RFC 5545 fixture (`calendar.ics` or `_config.yaml` `icalendar.file`);
  leftover `virtual.remoteUrl` and credential properties are **400** (no CalDAV). REST **GET/PUT**
  can persist `virtual.sourceKind=object-storage` with that local `rootPath` (cloud URLs and
  credentials are **400**); REST **Build** runs that local bucket. REST **Preview**
  streams last-build HTML for that kind after a successful Build (`available=true`;
  missing build is `available=false` HTTP 200). REST **Preview** also streams last-build
  HTML for `rss-atom` (local RSS 2.0 / Atom fixture or loopback feed; no live remote
  feeds) and for `icalendar` (local RFC 5545 `calendar.ics` / `icalendar.file`; no CalDAV).
  REST **Publish** copies that last-build HTML to `IPSSite.root` for `rss-atom` and
  `icalendar` (`filesCopied > 0`; `_meta` skipped). Developer Sites **Preview assembled site** is
  shown for **RSS / Atom**, **iCalendar**, and **Sitemap XML** after a successful Build. Developer Sites can save **Object
  storage** (GET round-trips the kind), then **Build Virtual Site**, **Preview
  assembled site**, and **Publish Virtual Site**. Developer Sites can save **RSS / Atom**
  the same way, then **Build Virtual Site**, **Preview assembled site**, and
  **Publish Virtual Site** (local RSS/Atom fixture; leftover `virtual.remoteUrl` and
  credentials are **400**; no live feeds). Developer Sites can save **iCalendar**
  the same way, then **Build Virtual Site**, **Preview assembled site**, and
  **Publish Virtual Site** (local RFC 5545 fixture; leftover `virtual.remoteUrl` and
  credentials are **400**; no CalDAV). Developer Sites can save **Sitemap XML**
  the same way, then **Build Virtual Site**, **Preview assembled site**, and
  **Publish Virtual Site** (local `sitemap.xml` fixture; leftover `virtual.remoteUrl`
  and credentials are **400**; no live crawl). The endpoint does not accept an
  `outputRoot` body (always the default staging root).

### Publish a Virtual Site to the Site filesystem target

1. Sign in as **Admin**.
2. Configure the Site as a Git-filesystem, CSV-filesystem, SQL-database, HTTP JSON, object-storage, RSS / Atom, iCalendar, or Sitemap XML Virtual Site (see [Sites](id:admin-sites)). After you save **SQL database**, **Build Virtual Site** on Developer Sites runs the same in-memory H2 REST Build as Git/CSV. After you save **HTTP JSON**, **Build Virtual Site** then **Publish Virtual Site** copies assembled HTML to the Site filesystem root. After you save **Object storage**, **Build Virtual Site** then **Preview assembled site** and **Publish Virtual Site** run against that local object-key tree (`POST …/virtual/publish`; leftover `virtual.remoteUrl` is **400**; no cloud URLs or credentials). After you save **RSS / Atom**, **Build Virtual Site** then **Preview assembled site** and **Publish Virtual Site** run against that local RSS/Atom fixture (`POST …/virtual/publish`; leftover `virtual.remoteUrl` and credentials are **400**; no live feeds). After you save **iCalendar**, **Build Virtual Site** then **Preview assembled site** and **Publish Virtual Site** run against that local RFC 5545 fixture (`POST …/virtual/publish`; leftover `virtual.remoteUrl` and credentials are **400**; no CalDAV).
3. Set the Site **publishing filesystem root** (Site root) to a dedicated directory on the CMS
   host. Relative roots (legacy values such as `../CI_Home`) are resolved against the CMS
   install directory. Do **not** point it at `virtual.rootPath` (the Markdown or CSV source tree).
4. Confirm the source root exists on the host and that the publish directory is writable.
5. From **Developer → Sites → Site detail**, choose **Publish Virtual Site** (visible for
   **Git filesystem**, **CSV filesystem**, **SQL database**, **HTTP JSON**,
   **Object storage**, **RSS / Atom**, **iCalendar**, **Sitemap XML**, **Robots.txt**, **llms.txt**, **OpenAPI YAML**, **AsyncAPI YAML**, and **GraphQL SDL**; hidden for repository Sites). For **SQL database**, **HTTP JSON**,
   **Object storage**, **RSS / Atom**, and **iCalendar**, save the source, run **Build Virtual Site**, then
   **Publish Virtual Site**. For **Sitemap XML**, save the source, run **Build Virtual Site**, then **Publish Virtual Site**
   (builds then copies last-build local HTML; leftover `virtual.remoteUrl` and credentials
   fail closed; no live crawl). For **Robots.txt**, save the source, run **Build Virtual Site**, then **Publish Virtual Site**
   (builds then copies last-build local HTML; leftover `virtual.remoteUrl` and credentials
   fail closed; missing assemble is **400**; no live crawl). For **llms.txt**, save the source, run **Build Virtual Site**, then **Publish Virtual Site**
   (builds then copies last-build local HTML; leftover `virtual.remoteUrl` and credentials
   fail closed; missing assemble is **400**; no live HTTP fetch). For **OpenAPI YAML**, save the source, run **Build Virtual Site**, then **Publish Virtual Site**
   (builds then copies last-build local HTML; leftover `virtual.remoteUrl` and credentials
   fail closed; missing assemble is **400**; no live spec fetch). For **AsyncAPI YAML**, save the source, run **Build Virtual Site**, then **Publish Virtual Site**
   (builds then copies last-build local HTML; leftover `virtual.remoteUrl` and credentials
   fail closed; missing assemble is **400**; no live spec fetch). For **GraphQL SDL**, save the source, run **Build Virtual Site**, then **Publish Virtual Site**
   (builds then copies last-build local HTML; leftover `virtual.remoteUrl`, credentials, and `graphql.url`
   fail closed; missing assemble is **400**; no live GraphQL HTTP). For **JSON Schema**, save the source, run **Build Virtual Site**, then **Publish Virtual Site**
   (builds then copies last-build local HTML; leftover `virtual.remoteUrl`, credentials, `jsonschema.url`, and remote `$ref`/`$id` HTTP
   fail closed; missing assemble is **400**; no live HTTP schema fetch). The panel reports files copied and the destination path, or a
   clear error. Integrators can call `POST /services/sites/{nameOrId}/virtual/publish`
   instead (Git, CSV, SQL, HTTP JSON, object-storage, rss-atom, icalendar, sitemap-xml, robots-txt, llms-txt, openapi-yaml, asyncapi-yaml, graphql-sdl, and json-schema).
   `sitemap-xml` REST Publish copies assembled HTML from a local `sitemap.xml` fixture (leftover
   `virtual.remoteUrl`, credentials, and cloud URL `rootPath` are **400**; no live crawl).
   `robots-txt` REST Publish copies assembled HTML from a local `robots.txt` fixture (leftover
   `virtual.remoteUrl`, credentials, and cloud URL `rootPath` are **400**; no live crawl).
   `llms-txt` REST Publish copies assembled HTML from a local `llms.txt` fixture (leftover
   `virtual.remoteUrl`, credentials, and cloud URL `rootPath` are **400**; no live HTTP fetch).
   `openapi-yaml` REST Publish copies assembled HTML from a local `openapi.yaml` fixture (leftover
   `virtual.remoteUrl`, credentials, and cloud URL `rootPath` are **400**; no live spec fetch).
   `asyncapi-yaml` REST Publish copies assembled HTML from a local `asyncapi.yaml` fixture (leftover
   `virtual.remoteUrl`, credentials, and cloud URL `rootPath` are **400**; no live spec fetch).
   `graphql-sdl` REST Publish copies assembled HTML from a local `schema.graphql` fixture (leftover
   `virtual.remoteUrl`, credentials, cloud URL `rootPath`, and `graphql.url` are **400**; no live GraphQL HTTP).
   `json-schema` REST Publish copies assembled HTML from a local `schema.json` fixture (leftover
   `virtual.remoteUrl`, credentials, cloud URL `rootPath`, `jsonschema.url`, and remote `$ref`/`$id` HTTP are **400**; no live HTTP schema fetch).
   Developer Sites **Publish Virtual Site** is shown for **Sitemap XML**, **Robots.txt**, **llms.txt**, **OpenAPI YAML**, **AsyncAPI YAML**, **GraphQL SDL**, and **JSON Schema**. Run **Build Virtual Site** first
   if you only want staging output.
6. On success, the result includes `publishPath`, `filesCopied`, `pagesWritten`, and any
   link problems (`hasLinkProblems` can be true with HTTP 200).
7. Spot-check `index.html` (and version folders such as `8.2/`) under the Site root. If the
   source tree includes `_redirects.yaml`, also spot-check a redirect HTML path and
   `redirects.json`.

**Clear operator errors (HTTP 400, not a silent no-op):**

- Site is not Virtual (`virtual.sourceKind` blank or `repository`)
- Site filesystem publish root is not configured
- Publish root is unsafe (`..` after normalize) or is a file rather than a directory
- Publish root overlaps `virtual.rootPath` or the build staging tree
- Caller is not Admin (403)

See [Virtual Sites](id:developer-virtual-sites) and [Build product docs](id:developer-build-source#product-docs-build).

## Item publishing history

From **Publish** (`spa.jsp?entry=publish`), open **Status** or **Logs**. The **Item publishing history** panel looks up a page or asset by item id using the existing item-management API (`GET /services/itemmanagement/item/pubhistory/{id}`). It replaces the classic jQuery publishing-history dialog for this shell. **Content Explorer** uses the same API and panel: select a page or asset and choose **Publishing History**.

1. Sign in as an operator who can open Publish.
2. Open **Publish → Status** or **Publish → Logs**.
3. Enter the item id (content GUID such as `16777215-101-9`) and choose **View History**.
4. Rows show server, location, revision, date, operation, and status (newest first). A **FAILURE** row names the failure reason inline under the status (and keeps the server error on the status cell title).

**Empty and error states:** If the item has never been published, the panel says there is no publishing history. A failed lookup is an error, not empty history and not success:

- HTTP **400** — the item id is blank or not a content id
- HTTP **403** — the caller is not allowed to read that item
- HTTP **404** — the item id is unknown
- Any other HTTP error keeps the server message

**Deep links** (same panel on Status or Logs):

- `spa.jsp?entry=publish&section=status&itemId={id}`
- `spa.jsp?entry=publish&section=logs&itemId={id}`
- Path form: `/cm/app/publish/status?itemId={id}` and `/cm/app/publish/logs?itemId={id}`

Use **Open Logs** / **Open Status** in the panel to switch those sections without leaving the lookup. Site-level job status and publish logs stay on the same tabs. The lookup form is keyboard-operable, the loading state is announced as a live status, and the results table names each column header for assistive technology. The **Schedule** panel below sits on the same Status / Logs tabs; site-workspace takedown is a separate Publishing step.

The same read-only panel also sits on the **site workspace** (Sites, then a site), below **Remove From Site**, so an operator can read back the editions and runs for the selected item without leaving the site context. It shares the workspace item id — typing an id in any item panel updates the history lookup — and uses the same `GET /services/itemmanagement/item/pubhistory/{id}` route with the same empty and error states. It never publishes, takes down, stages, or edits.

## Schedule publish dates (Publishing)

From **Publish** (`spa.jsp?entry=publish`), open **Status**, **Logs**, or a **site workspace** (Sites, then a site). The **Schedule** panel gets, sets, and clears item publish and removal dates using the existing item-management APIs (`GET /services/itemmanagement/item/getitemdates/{id}`, `POST /services/itemmanagement/item/setitemdates`). It replaces the classic jQuery `PercScheduleDialog` for this shell. Explorer still has its own Schedule action for a selected page or asset, including one dialog for every checked page or asset (folders skipped; a partial save is an error).

1. Sign in as an operator who can open Publish.
2. Open **Publish → Status** or **Publish → Logs** (or **Publish → Sites** and select a site, or deep-link `section=status|logs|sites` with `itemId`).
3. Enter the item id (content GUID such as `16777215-101-9`) and choose **Load dates**.
4. Set or clear **Publish date** and **Removal date** (optional comments, 500 characters). Removal must be after publish when both are set. **Save dates** posts the `ItemDates` envelope.
5. To remove the schedule from the selected item, choose **Clear scheduled dates** and confirm **Clear the start and end publish dates on this item?** The panel posts empty dates through the same `setitemdates` route. Cancel writes nothing.

**Empty and error states:** Blank item id is not a lookup. Invalid dates return **HTTP 400** (the panel shows the server validation message — past dates, unparseable values, or removal before publish). Forbidden updates return **HTTP 403** (reader or no assignment, or an application-level `FORBIDDEN` body). If another user has the item checked out, save returns **HTTP 409** and the panel shows that conflict. None of those responses are treated as success. A failed clear (**400** / **403** / **409**, or an application-level `FORBIDDEN` / `INVALID` / `BADCONFIG` body) stays on the clear confirm as an error — it is not success and the dates stay as loaded. After a successful save the panel reloads the stored publish and removal dates. The reloaded dates are compared with the sent dates: when the stored schedule no longer carries them (the server silently kept the old dates), the panel reports **Invalid schedule dates** with **Retry failed** instead of success — the same persistence check the clear path applies. After a successful clear the panel reloads and shows both dates empty. The optional comment is the workflow note sent with the save; it is not returned by the dates lookup, so it stays in the form until the next lookup. Clearing both dates and saving removes the schedule.

**Several items at once:** enter two or more item ids in the lookup box, separated by commas or spaces (for example `16777215-101-9, 16777215-101-10`). **Load dates** reads each one and fills the form from the first id that loads; ids that fail to load are named in a per-item report, a full run reports **Schedule dates loaded for all N items**, and a partial load shows **Retry failed**. **Save dates** writes the same publish date, removal date, and comments to every listed id and then reloads each one (round-trip), keeping the row only when the reload still carries the sent dates — a silently dropped save is a per-item **Invalid schedule dates** failure, not success — continuing past a per-item failure so a later id can still save. A full run reports **Schedule dates saved for all N items**; a partial run is an error of the form **Saved M of N**, with each failed id named alongside its reason (for example `16777215-101-10 (User demo is editing this page.)`), plus a per-item list under the form. **Clear scheduled dates** confirms once for the whole list (**Clear the start and end publish dates on these N items?**) and clears each id the same way, reporting **Scheduled dates cleared for all N items** or a per-item partial failure. **Retry failed** re-saves, re-clears, or reloads only the failed ids (reloads need no form dates); each retried row flips to **saved** when the server accepts it (a clear batch flips retried rows to **cleared** so authors can tell which operation ran), and the retry button clears when nothing is left to retry. A successful run for a single id uses the singular form (**Schedule dates saved for 1 item**, **Scheduled dates cleared for 1 item**, **Schedule dates loaded for 1 item**) instead of **for all N items**. A failed single-item save or clear also offers **Retry failed** for that item. Cancel writes nothing and never reloads.

**Keyboard and focus:** **Clear scheduled dates** opens an inline confirm (`alertdialog`) instead of acting at once. Initial focus lands on **Cancel** so an accidental Enter never clears the schedule; **Tab** / **Shift+Tab** cycle inside the confirm, and **Escape** cancels without writing and returns focus to the **Clear scheduled dates** button that opened it. The loading and saved/cleared notices are announced as live status regions; failures stay on the form (or on the open confirm) as alerts, never as success.

**Deep links** (same panel on Status, Logs, or the site workspace):

- `spa.jsp?entry=publish&section=status&itemId={id}`
- `spa.jsp?entry=publish&section=logs&itemId={id}`
- `spa.jsp?entry=publish&section=sites&siteId={siteId}&itemId={id}`
- Path form: `/cm/app/publish/sites?siteId={siteId}&itemId={id}`

The Status / Logs schedule panel shares the shell item id — typing an id in the schedule lookup (or in the history panel) updates both panels. Item publishing history is on Status / Logs and on the site workspace below. Site-workspace **Publish now** and takedown are below.

## Publish now from the Publishing site workspace

From **Publish** (`spa.jsp?entry=publish`), open a **site workspace** (Sites, then a site). The **Publish Now** panel demand-publishes a selected **page** or **asset** using the same sitemanage paths as Content Explorer and the React editor (`GET /services/sitemanage/publish/page/{id}` or `/resource/{id}`). It replaces the classic jQuery `PercItemPublisherService.publishItem` action for this shell. Explorer still has its own **Publish Now** action for a Finder row.

1. Sign in as an **Admin** (or an operator who can demand-publish).
2. Open **Publish → Sites** and select a site (or deep-link `section=sites` with `siteId`).
3. Enter the item id (content GUID such as `16777215-101-9`), choose **Page** or **Asset**, and choose **Review publish now**.
4. Confirm **Publish this item now?** then **Publish Now**. The site workspace job list refreshes after a successful start.

**Empty and error states:** Blank or invalid item id is not a publish. HTTP **403** (non-Admin or locked/forbidden item) and HTTP **400** (validation) are shown in the panel — they are **not** treated as success. HTTP **404** (unknown id) shows **Item not found**. HTTP **409** (someone else is editing the item) shows the mapped conflict message and is **not** success. HTTP 200 with application-level `FORBIDDEN` or `BADCONFIG` is also a failure (same as Explorer). Stage / unstage have their own panels; the **Available publishing actions** menu above them jumps to each panel for the same item.

**Several items at once with retry:** enter two or more item ids in the lookup box, separated by commas or spaces (for example `16777215-101-9, 16777215-101-10`). **Review publish now** shows one confirm listing every id; review alone does not publish. **Publish Now** demand-publishes every listed id through the same page/asset routes and continues past a per-item failure so a later id can still publish. A full run reports **Publish now started for all N items**; a partial run is an error of the form **Published M of N**, with each failed id named alongside its reason (for example `16777215-101-10 (User demo is editing this page.)`), plus a per-item list under the form. **Retry failed** republishes only the failed ids; each retried row flips to **publish started** when the server accepts it, and the retry button clears when nothing is left to retry. A retry that succeeds for the single remaining id reports the singular **Publish now started for 1 item**. A failed single-item publish also offers **Retry failed** for that item. A multi-id lookup does not reselect the shared workspace item — the list stays in the publish-now box.

**Screen-reader announcements:** while a run is in progress the panel shows a **Loading** status that assistive technology announces as a polite live update, and the panel reports itself busy until the run finishes. When the run completes, keyboard focus moves to the success or error message so keyboard and screen-reader users land on the outcome. The loading indicator is plain text with no animation.

**Deep links:**

- `spa.jsp?entry=publish&section=sites&siteId={siteId}&itemId={id}`
- Path form: `/cm/app/publish/sites?siteId={siteId}&itemId={id}`

## Publish history audit for a site (Publishing site workspace)

From **Publish** (`spa.jsp?entry=publish`), open a **site workspace** (Sites, then a site). Below the current-job list, the **Publish history** audit view shows recent publish jobs for that site (`POST /services/sitemanage/pubstatus/logs` with the workspace site id). The scope is pinned to the open site — there is no site picker on this panel.

1. Sign in as an operator who can open Publish.
2. Open **Publish → Sites** and select a site (or deep-link `section=sites` with `siteId`).
3. Scroll to **Publish history**. The panel loads the recent jobs for the site automatically.
4. Narrow the loaded rows with **Days** (3 / 5 / 10), **Show** (20 / 30 / 50), **Status** (**All** / **Failed** / **Success**), the **Search** box (server, job, status), or **Failures only (server)**. **Reload history** re-reads the site logs with the current Days / Show / failures-only settings.
5. Choose **Export** to download the visible rows as `publish-history-<site>.csv` (same Job / Site / Server / Status columns as the Logs export, formula-injection neutralized).

**Empty and error states:** A site with no recent jobs shows **No publish history for this site yet** with a hint to run a publish and a **Reload history** button that re-reads the site logs — not a table. When jobs are loaded but the **Status** / **Search** filters hide every row, the panel instead says **No history rows match the current filters** with a hint to adjust the filters. A failed logs request shows **Could not load publish history for this site** and no rows. Choosing **Export** with no visible rows shows **No visible history rows to export for this site** instead of downloading an empty file; a failed download shows **Could not export the site publish history**. The **Showing {visible} of {total} history rows** count reports the filter result. All panel labels — filter names, status options, the search placeholder, the failures-only label, the table headers, and the Showing-count line (`PUBLISH_SITE_HISTORY_COUNT`, `{0}`=visible `{1}`=total, so translated templates may reorder the placeholders) — resolve through the session-locale TMX catalog (`PUBLISH_SITE_HISTORY_*` keys, English defaults shipped; other locales fall back to the English text until translated). This view is read-only: purge and job retry stay on **Logs** / **Status**.

**Deep links:**

- `spa.jsp?entry=publish&section=sites&siteId={siteId}`
- Path form: `/cm/app/publish/sites?siteId={siteId}`

## Take down from the Publishing site workspace

From **Publish** (`spa.jsp?entry=publish`), open a **site workspace** (Sites, then a site). The **Remove From Site** panel takes down (unpublishes) a page or asset using the same sitemanage paths as Content Explorer and classic Finder (`GET /services/sitemanage/publish/takedown/page/{id}` or `/resource/{id}`; `PUT` of the linked-page list when that list is non-empty). Take down does **not** delete the CMS content item. Linked pages come from `GET /services/itemmanagement/item/findLinkedItems/{id}` and are listed on confirm (up to ten). A failed linked-item lookup still proceeds with the confirm (classic Finder).

1. Sign in as an operator who can open Publish.
2. Open **Publish → Sites** and select a site (or deep-link `section=sites` with `siteId`).
3. Enter the item id (content GUID such as `16777215-101-9`), choose **Page** or **Asset**, and choose **Review take down**.
4. Confirm lists linked page paths when present. Choose **Take down** to unpublish.

**Empty and error states:** Blank item id is not a takedown. HTTP 200 with application-level `FORBIDDEN`, `BADCONFIG`, `NOSTAGING_SERVERS`, or `INVALID` is a failure — the panel shows the server warning and does **not** treat the item as unpublished. HTTP **400** (validation), **403** (forbidden), **404** (item not found), and **409** (someone else is editing the item) are shown in the panel and are **not** success. The content item remains in the CMS. Content Explorer Take Down remains the selection-based action for a Finder row. The panel shares the workspace item id — typing an id in any item panel updates the takedown lookup — and reuses the same linked-page confirm copy as Content Explorer.

**Several items at once:** enter two or more item ids in the lookup box, separated by commas or spaces (for example `16777215-101-9, 16777215-101-10`). **Review take down** reads linked pages for every listed id and shows one confirm with the linked pages grouped per item; an id whose linked-page lookup fails is still confirmed with no linked pages and is named in the review report. If a linked-page lookup fails, **Retry failed** re-reads only the failed ids and merges the results into the same confirm; the button clears once every id has been reviewed. **Take down** unpublishes every listed id through the same page/asset routes and continues past a per-item failure so a later id can still be taken down. A full run reports **Take down started for all N items**; a partial run is an error of the form **Taken down M of N**, with each failed id named alongside its reason (for example `16777215-101-10 (User demo is editing this page.)`), plus a per-item list under the form. **Retry failed** takes down only the failed ids through the same routes (reusing the reviewed linked-page list, so no second confirm); each retried row flips to **taken down** when the server accepts it, and the retry button clears when nothing is left to retry. A retry that succeeds for the single remaining id reports the singular **Take down started for 1 item**. A failed single-item takedown also offers **Retry failed** for that item. A multi-id lookup does not reselect the shared workspace item — the list stays in the takedown box.

**Screen-reader announcements:** while the linked-page lookup or a take-down run is in progress the panel shows a **Loading** status that assistive technology announces as a polite live update, and the panel reports itself busy until the work finishes. When a run completes, keyboard focus moves to the success or error message so keyboard and screen-reader users land on the outcome. The loading indicator is plain text with no animation.

**Deep links:**

- `spa.jsp?entry=publish&section=sites&siteId={siteId}&itemId={id}`
- Path form: `/cm/app/publish/sites?siteId={siteId}&itemId={id}`

Item publishing history and schedule dates are on Status / Logs and on the site workspace below.

## Stage and Remove from Staging (Publishing site workspace)

From **Publish** (`spa.jsp?entry=publish`), open a **site workspace** (Sites, then a site). The **Stage / Remove From Staging** panel stages or removes-from-staging a selected **page** or **asset** using the same sitemanage paths as Content Explorer and classic Finder (`GET /services/sitemanage/publish/page/staging/{id}` or `/resource/staging/{id}` to stage; `GET /services/sitemanage/publish/takedown/page/staging/{id}` or `/takedown/resource/staging/{id}` to remove from staging). It replaces the classic jQuery `PercItemPublisherService.stageItem` / `removeItemFromStaging` actions for this shell. Explorer still has its own **Stage** and **Remove from Staging** actions for a Finder row.

1. Sign in as an **Admin** (or an operator who can stage).
2. Open **Publish → Sites** and select a site (or deep-link `section=sites` with `siteId`).
3. Enter the item id (content GUID such as `16777215-101-9`), choose **Page** or **Asset**, choose **Stage** or **Remove from staging**, and choose **Review stage**.
4. Confirm then submit. The site workspace job list refreshes after a successful stage / unstage.

**Empty and error states:** Blank or invalid item id is not a stage. HTTP **403** (non-Admin or locked item) and HTTP **400** (validation) are shown in the panel — they are **not** treated as success. HTTP **404** (unknown id) shows **Item not found**. HTTP 200 with application-level `FORBIDDEN`, `BADCONFIG`, `NOSTAGING_SERVERS`, or `INVALID` is also a failure (same as Explorer and classic Finder). Take down and publish-now are separate panels on the same workspace.

**Deep links:**

- `spa.jsp?entry=publish&section=sites&siteId={siteId}&itemId={id}&action={stage|unstage}`
- Path form: `/cm/app/publish/sites?siteId={siteId}&itemId={id}&action={stage|unstage}`

## Staged item status and log readback (Publishing site workspace)

From **Publish** (`spa.jsp?entry=publish`), open a **site workspace** (Sites, then a site). The **Staged item status** panel reads back the publish status and log lines for one staged item: a **Latest status** summary (status, operation, server, location, log-line count, failure count) plus a **Log lines** table (server, location, revision, date, operation, status). It is read-only — looking up status never stages, unstages, publishes, or edits the item. It reuses the existing item history endpoint (`GET /services/itemmanagement/item/pubhistory/{id}`), so no new REST surface was added. Use it right below **Stage / Remove From Staging** to verify what a staged item last did before the next publish.

1. Sign in as an **Admin** (or an operator who can read publish history).
2. Open **Publish → Sites** and select a site (or deep-link `section=sites` with `siteId` and `itemId`).
3. Enter the item id (content GUID such as `16777215-101-9`) and choose **View status**.
4. Use the **Severity** filter above the **Log lines** table to narrow the loaded lines to **Failures** or **Successes**; choose **All severities** to restore the full list. The filter is client-side — narrowing or clearing it issues no new request and never writes.

**Empty and error states:** Blank or invalid item id is not a lookup. An item with no publish or takedown rows shows **No publish status for this item**, not an error. When the severity filter matches nothing, the table is replaced by **No log lines match this severity filter** (clear the filter to see every log line). HTTP **400** (invalid id), **403** (forbidden), **404** (unknown item), and **409** (status conflict) show the mapped error. A failed fetch keeps the previous view on screen — the earlier status summary and log lines stay visible under the error instead of being cleared. HTTP **500** keeps the server message.

## Available publishing actions menu (Publishing site workspace)

From **Publish** (`spa.jsp?entry=publish`), open a **site workspace** (Sites, then a site). The **Available publishing actions** menu calls the existing sitemanage endpoint (`GET /services/sitemanage/publish/publishingActions/{id}`) and renders one button per server row — **Publish**, **Schedule...**, **Remove from Site**, **Stage**, **Remove from Staging**. It replaces the classic jQuery `PercItemPublisherService` get-publishing-actions menu for this shell; it adds no new REST and reuses the publish-now, schedule, takedown, and stage panels below it.

1. Sign in as an **Admin** (or an operator with publish rights on the item).
2. Open **Publish → Sites** and select a site (or deep-link `section=sites` with `siteId` and `itemId`).
3. Enter the item id (or follow the deep-linked one) and choose **Load actions**.
4. Rows the server marks unavailable render **disabled** — they cannot be clicked. Unknown action names are skipped.
5. Choose an enabled action to jump to its panel (publish now, schedule, takedown, stage) for the same item.

**Empty and error states:** Blank or invalid item id is not a lookup. HTTP **403** (non-Admin / no publish rights) shows **Publish Forbidden** — it is **not** treated as success. HTTP **404** (unknown id) shows **Item not found**. An item with no applicable actions shows **No publishing actions for this item**.

## Retired legacy publishing pages

The legacy JSF publishing deep pages are retired. Only the entry redirects ship:

- `ui/publishing/index.jsp` → 301 redirect to **Publish → Design**
  (`/cm/app/?view=publish&section=design`)
- `ui/pubruntime/index.jsp` → 301 redirect to **Publish → Runtime**
  (`/cm/app/?view=publish&section=runtime`)

Bookmarks to the old per-editor deep pages (for example `SiteEditor`,
`EditionList`, `JobPubLog`, or other `ui/publishing/*.jsp` /
`ui/pubruntime/*.jsp` URLs) no longer resolve — open the matching section of
the **Publish** shell instead. Upgrades automatically remove the stale
`publishing-faces-config.xml` left under `WEB-INF/` by older installs; no
operator step is needed.

## Forms submissions: confirm and retrieve (DTS)

When a published site uses the form widget, submissions flow to the DTS
forms service (`perc-form-processor`), not to the CMS content store:

1. A visitor submits the form. The service accepts the entry and answers
   the success redirect (`/success.html` under the forms service path) —
   a submit that does not land on the success page was rejected (spam
   filter, missing form name, or service error) and nothing was stored.
2. An operator retrieves submissions through the admin surface, which
   requires the `deliverymanager` role:
   - `GET /forms/form/cms/{formName}` — per-form summaries (`totalForms`
     and `exportedForms` counts). The count increments by one per accepted
     submit, so comparing the count before and after a test submit confirms
     the entry landed.
   - `GET /forms/form/cms/list` — summaries for every collected form.
   - `GET /forms/form/cms/{formName}/{file}.csv` — CSV export of the
     submitted entries (exporting marks the entries exported).
3. A `401`/`403` on the retrieval URLs means the caller failed the
   `deliverymanager` check — use the DTS credentials provisioned for the
   install (`ps_manager` plus the credential you seeded), not the CMS
   Admin login, and confirm the caller presents the right secret for
   that user. The retrieval surface is `CONFIDENTIAL`-gated, so always
   call it over the DTS HTTPS endpoint: over plain HTTP the service
   answers a redirect to its HTTPS port first, which a
   container-local-only HTTPS port cannot satisfy. No default
   `deliverymanager` password ships in the distribution: the shipped
   `tomcat-users.xml` stores either the SHA-1 hex digest configured at
   build time through `DTS_DELIVERY_PASSWORD_DIGEST` (or
   `-Ddts.deliverymanager.password.digest=<sha1-hex>`) or an empty
   locked slot, because the DTS realm hashes presented credentials with
   SHA. A hand-provisioned password must likewise be written as its
   SHA-1 hex digest, not plaintext — or the next retrieval call answers
   `401`. Seed a known credential with
   `qa-seed-widget-fixtures --delivery-password <secret>` (it digests
   the password for you) and export the same secret for the caller, then
   read summaries and CSV over HTTPS. The legacy Jetty realm used by the
   `jetty9x` packaging profile (`dts-realm.properties`) ships locked with
   no `ps_manager` entry at all: supply your own realm file to enable
   Jetty BASIC auth, and never reuse a password that was ever committed.

The visitor-facing confirmation pages keep stable hooks for automation:
the success page carries `data-testid="forms-confirmation-success"`
(announced as a polite status) and the error page carries
`data-testid="forms-confirmation-error"` (announced as an alert), both
with the long-standing user-visible wording. Both pages are served at
the deployment-context root (`GET /perc-form-processor/success.html`,
`GET /perc-form-processor/error.html`, no role required), so a plain
read of each page proves the render leg with no fixture. A submit that
omits the form name exercises the validation round-trip: the service
answers the error redirect (`302` to
`/perc-form-processor/error.html`), and following it lands on the error
page — nothing is stored. Custom `perc_successUrl` /
`perc_errorUrl` redirects bypass these pages; the default redirect
targets the service's own success page under its deployment context.
The default targets are served by the service itself (`GET
/perc-form-processor/success.html` and `GET
/perc-form-processor/error.html` answer HTTP 200 with the packaged
pages), so the landing page after a submit always resolves — including
the container error pages, which forward to the same error target.

## Membership registration and login (DTS)

When a published site uses the login widget, visitor accounts live in
the DTS membership service (`perc-membership-services`), not in the CMS
users/roles store:

1. A visitor registers through `POST /membership/user` with an email,
   a password, and `confirmationRequired: false`. A successful
   registration answers `PSMembershipResult` status `SUCCESS` and issues
   a session id for the new account. An account that already exists
   answers `MEMBER_EXISTS`; a cell with open registration disabled
   answers `AUTH_FAILED`.
2. A returning visitor logs in through `POST /membership/login` with
   the same email and password. A successful login answers status
   `SUCCESS` with a session id. The session resolves the account
   through `POST /membership/session` (`{ "sessionId": "..." }`) —
   the lookup answer names the logged-in account.
3. Logging out through `POST /membership/logout` destroys the session:
   a later session lookup for the same session id no longer resolves
   the account. A lookup that still names the account after logout
   means the session was not closed.
4. A login that fails right after a successful registration usually
   means the cell forces account confirmation before first login even
   when the register call asked for none — confirm the account (or
   relax the confirmation policy on the cell) and retry.
5. A liveness check runs first: `HEAD /membership/csrf` must answer on
   the membership deployment context. When the service is unreachable
   the checks skip (the cell serves no membership service) instead of
   failing.

## Comments moderation: approve/reject round-trip (DTS)

When a published site uses the comments widget, visitor comments live
in the DTS comments service (`perc-comments-services`), not in the CMS
content store. New comments are held for moderation until a moderator
approves them:

1. A visitor submits through `POST /comment/addcomment` (form fields
   `action`, `username`, `site`, `pagepath`, `email`, `text`, `title`).
   The open surface accepts the submit and queues the comment — it
   answers HTTP success even when the comment stays hidden from the
   public list. A submit that is immediately publicly visible means the
   site auto-approves; otherwise the comment waits in the moderation
   queue.
2. A moderator lists the queue through
   `POST /comment/moderation/asmoderator` with a criteria body
   (`{ "site": "...", "pagepath": "...", "maxResults": 25,
   "startIndex": 0 }`). The queue answers the queued entries with
   their ids — this and every `/comment/moderation/*` path requires
   HTTP BASIC credentials in the `deliverymanager` role (the DTS
   credentials provisioned for the install, not the CMS Admin login).
3. Approving through `PUT /comment/moderation/approve` with
   `{ "comments": ["<id>", ...] }` publishes the entries: a later
   `POST /comment/list` with the same site/page criteria names the
   approved comment. An approved comment that stays unlisted means the
   approve did not land — re-check the ids against the queue.
4. Rejecting through `PUT /comment/moderation/reject` with the same
   id body hides the entries again: the public list no longer names
   them. A rejected comment that stays listed means the reject did
   not land.
5. A `401`/`403` on any `/comment/moderation/*` path means the caller
   lacks the `deliverymanager` role. Over plain HTTP the service
   redirects to its HTTPS port first, so the DTS HTTPS endpoint must
   be reachable before the gated surface can be read or written.

## Poll voting and results (DTS)

When a published site uses the poll widget, votes live in the DTS
polls service (`perc-polls-services`), not in the CMS content store.
Voting on a question that has never been asked creates the poll, so
no fixture is needed:

1. A visitor votes through `POST /polls/save` with the poll name, the
   poll question, and `pollSubmits` mapping the chosen answer to
   `true` (with `restrictBySession: false`). A successful vote answers
   `PSPollsResponse` status `SUCCESS` with the updated poll, including
   `totalVotes` and `pollResults` (answer text to vote count).
2. Voting again for the same question increments the stored counts: a
   re-read through `GET /polls/{pollName}` shows `totalVotes`
   increased by exactly one and the voted choice present in
   `pollResults`. A re-read that does not move means the vote was not
   persisted.
3. The question read through `GET /polls/question/{pollQuestion}`
   reports the same `totalVotes` and the same voted choice as the
   named read. A question read that disagrees with the named read
   means the results index is stale.
4. A liveness check runs first: `HEAD /polls/csrf` must answer on the
   polls deployment context. When the service is unreachable the
   checks skip (the cell serves no polls service); when a save answers
   status `ERROR` the checks skip (the cell's polls store is not
   provisioned) instead of failing.

## Feeds entries: descriptor to generated feed (DTS)

When a published site uses the feed widget, the generated feed is
rendered by the DTS feeds service (`feeds`), not from the CMS content
store. A feed descriptor selects its entries with a metadata query, so
both the descriptor and the indexed rows must exist:

1. An operator creates the descriptor through
   `PUT /rss/descriptors` with the feed name, site, title, and a
   JSON-encoded metadata query (for example,
   `{"criteria": ["site = 'example'"], ...}`). The write requires
   HTTP BASIC credentials in the `deliverymanager` role (the DTS
   credentials provisioned for the install, not the CMS Admin login).
2. Each entry is an indexed row under the same site, written through
   the metadata extractor
   (`POST /indexer/entry<page-path>` on `perc-metadata-services`,
   also `deliverymanager`-gated) — see
   "Metadata index search (DTS)" below.
3. The generated feed reads through
   `GET /rss/{site}/{feed}/localhost` and answers `200` `text/xml`
   carrying the descriptor title plus the seeded entry titles and
   abstracts. A feed that renders without the seeded entries means
   the index rows never landed (or landed under a different site).
4. A feed name that was never seeded redirects to the feeds error
   page (`/feeds/error.html`) — that redirect is the documented
   outcome for an unknown feed, not a failure.
5. A liveness check runs first: `HEAD /rss/csrf` must answer on the
   feeds deployment context. When the service is unreachable the
   checks skip (the cell serves no feeds service); when the
   descriptor or index writes answer `401`/`403` the checks skip
   (no provisioned `deliverymanager` credentials) instead of
   failing. The writer surface is CONFIDENTIAL, so the checks seed
   over the published DTS HTTPS origin (`DTS_HTTPS_URL`) — when the
   cell publishes no HTTPS origin the seeding cases skip instead of
   failing, and plain-HTTP writes only redirect to the HTTPS port.

## Metadata index search (DTS)

When a published site needs its published content searchable, rows
are indexed through the DTS metadata service
(`perc-metadata-services`) extractor and read back through its query
surface:

1. An operator seeds a row through
   `POST /indexer/entry<page-path>` (context-level `/indexer` root,
   not under the `/metadata` query root) with the page path, site,
   and `dcterms:title` / `dcterms:abstract` properties. The write
   requires HTTP BASIC credentials in the `deliverymanager` role.
2. A query through `POST /metadata/get` with an explicit quoted
   criterion (`{"criteria": ["site = 'example'"], ...}`) answers
   `200` with a result list; the seeded row appears in the
   re-queried results. A query that stays empty after a seed means
   the row never landed (or the criterion names a different site).
3. Removing through `DELETE /indexer/entry<page-path>` takes the row
   back out: a re-query no longer names the removed entry. A row
   that survives its delete means the delete missed the stored page
   path (the path keeps its leading slash).
4. A liveness check runs first: `HEAD /metadata/csrf` must answer on
   the metadata deployment context. When the service is unreachable
   the checks skip (the cell serves no metadata service); when the
   seed answers `401`/`403` the checks skip (no provisioned
   `deliverymanager` credentials) instead of failing. The extractor
   is CONFIDENTIAL, so the checks seed over the published DTS HTTPS
   origin (`DTS_HTTPS_URL`) — when the cell publishes no HTTPS
   origin the seeding cases skip instead of failing, and plain-HTTP
   seeds only redirect to the HTTPS port.

## Failure modes to watch

- Missing template/variant or broken relationship links
- File permission errors on delivery paths
- Partial publish after mid-job failure (re-run after fixing root cause)
- DTS connectivity issues that surface as broken dynamic widgets on an otherwise static site
- Form submits that never reach the success page, or retrieval URLs that
  answer `401`/`403` — see "Forms submissions: confirm and retrieve (DTS)" above
- Membership logins that fail right after a successful registration, or
  session lookups that still resolve an account after logout — see
  "Membership registration and login (DTS)" above
- Approved comments that stay unlisted, or rejected comments that stay
  listed — see "Comments moderation: approve/reject round-trip (DTS)" above
- Poll votes that do not move `totalVotes` on re-read, or question
  reads that disagree with the named read — see
  "Poll voting and results (DTS)" above
- Generated feeds that render without their seeded entries, or unknown
  feed names that do not redirect to the feeds error page — see
  "Feeds entries: descriptor to generated feed (DTS)" above
- Index queries that stay empty after a seed, or removed rows that keep
  appearing in re-queries — see "Metadata index search (DTS)" above

## Related

- [Sites & content structure](id:admin-sites)
- [Server operations](id:admin-server-ops)
