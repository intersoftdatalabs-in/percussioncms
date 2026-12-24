---
id: admin-users-roles
title: Users, roles & security
description: Accounts, roles, and access control for Percussion CMS 8.2
version: "8.2"
order: 42
tags: [admin, security]
---

# Users, roles & security

Percussion CMS enforces editorial and administrative access through users, roles, communities, and
ACL-style permissions on content and design objects.

## Accounts

- Create administrative and editorial accounts through the product security / user management UI
  (or directory integration when configured).
- Use **unique accounts** for operators; avoid shared passwords for auditability.
- Disable or remove accounts that leave the organization.

## Roles and least privilege

Assign the minimum role set needed for each job function:

| Audience | Typical needs |
|----------|----------------|
| Content authors | Edit assigned folders/pages; workflow submit |
| Approvers | Transition workflow; limited publish rights |
| Site admins | Site properties, folder ACL, publish jobs |
| System admins | Server config, extensions, security admin |

Revisit role membership when Sites or departments reorganize.

### Admin → Roles (membership)

Open **Admin → Roles** (or deep link `spa.jsp?entry=admin&tab=roles`) to create or
edit a role. The editor uses two lists:

| List | What it shows |
|------|----------------|
| **Assigned Users** | Current members of this role (empty until you add someone). |
| **Available Users** | Every active user who is **not** already a member. |

Use **Add** next to any available user to move them to Assigned Users. You can add
**more than one** member before you save — the available list keeps the remaining
users after each Add. **Remove** returns that user to Available Users so you can
re-assign them. Changes apply only when you **Submit**; **Cancel** discards the
in-progress membership edits.

The editor also has a **Default homepage** list. It is the same remaining top-nav
apps as **My profile → Preferences** and **Admin → Users**: **Home**, **Explorer**,
**Navigation**, **Developer**, **Publish**, and **Admin**. Members of the role land
there after sign-in unless they set a personal override. **Editor** and **Design**
are not new choices (they leave top nav); if the role already stored one of those
values (or **Dashboard**), it still appears once so you can change it.

### Admin → Users (default landing)

Open **Admin → Users** (or deep link `spa.jsp?entry=admin&tab=users`) and edit a
user. **Default landing page** lists the same remaining apps as profile Preferences
(Explorer in; Editor/Design not offered as new choices). **Use role default**
clears the user override so the role homepage applies. A stale stored Editor or
Design value still appears once so you can clear it.

### Admin → Users — Import from Directory (LDAP)

Open **Admin → Users** and choose **Import from Directory** to import existing
directory (LDAP) accounts into the CMS user list without creating local
password accounts for them.

1. The dialog first checks directory status
   (`GET /services/user/user/external/status`). If the directory service is
   not configured or disabled, the dialog shows **Directory Service is not
   configured or disabled.** and offers no search — configure the directory
   integration on the server first, then reopen the dialog.
2. Type a query in **Search directory users...** and choose **Search**
   (`GET /services/user/user/external/find/{query}`; a blank query sends no
   request). Matching directory users are listed by name; an empty result
   shows **No users found**.
3. Check one or more users. The **Import (n)** button stays disabled until at
   least one user is checked, and its count tracks the current selection.
4. Choose **Import (n)** to import the selected users
   (`POST /services/user/user/import` with
   `ImportUsers.externalUsers[].name`). On success the dialog shows
   **Imported successfully.**, clears the search and selection, and — when you
   close the dialog — reloads the **Admin → Users** list so the imported
   accounts appear there. A failed search or import stays in the dialog as an
   error and imports nothing.

Importing creates the CMS user records for the selected directory accounts;
the dialog has no role picker. Assign roles afterwards from the user editor
in **Admin → Users**, as with any other account. See
[Workflow Admin](id:admin-workflow-admin) for how Users, Roles, Workflow, and
Categories fit together in the Admin shell.

## Workflow

Workflow states gate who can edit and publish. Common patterns:

1. Draft → Review → Approved → Live (names vary by package/configuration).
2. Reject paths return content to authors with comments.
3. Scheduled or manual publish after approval depending on Site configuration.

## Authentication notes

- Local authentication is available out of the box for many installs.
- Enterprise deployments often integrate external identity providers; follow the security module
  documentation for your configured authenticator.
- Protect the login endpoint behind TLS at the reverse proxy or edge.

## Developer Communities (create and delete)

**Developer → Communities** (deep link `spa.jsp?entry=developer&section=communities`)
is the SPA catalog for CMS communities. Admins can **create** a uniquely named
community and **delete** one that is not in use, without Workbench.

- **New community** requires a non-blank name (spaces allowed). Duplicate
  names are **409**. Blank names are **400**. Non-Admin is **403**.
- **Delete community** on the detail panel removes that community from the
  catalog. An in-use community (dependencies) is **409** and remains — the
  SPA does not send `ignoredependencies` and does not steal.
- Role membership on the same detail panel is unchanged (**Save roles**).
  **New-search defaults** on the same panel assigns Content Explorer searches
  offered as new search for that community.
  Session **Switch** in the header is a separate membership list; it is not
  this catalog.

See [Developer Communities](id:admin-developer-communities).

## Developer Roles (browse catalog)

**Developer → Roles** (deep link `spa.jsp?entry=developer&section=roles`) is the
Security Design catalog of system roles grouped by **Community**,
**Workflow**, or **Unassigned** (Workbench SE-03). Admins can filter groups,
inspect which communities/workflows include each role, create a role with a
name and description, copy one role's description, home page, and users to a
new name, add one existing user, remove one user after confirming,
edit one existing role's description, and delete one
non-system role after confirming. **System** and **Default** cannot be deleted
here. It does **not** replace **Admin → Roles** bulk membership editing or community
**Save roles**.

See [Developer Roles](id:admin-developer-roles).

## Session community (top nav)

After sign-in, the header user menu shows the **current community** next to **Signed in as**.
Use **Switch** to change the session community **without signing out**.

- The switch list contains **only** communities you can access through your user and role
  membership (the same list as **My profile → Account**). It is not the full community catalog
  from Developer.
- After a successful switch, the header name updates immediately. Content Explorer and other
  screens that filter by the active community then use the new community — you do not need to
  log out and back in.
- If the switch is not allowed (unknown community or you are not a member of a role in that
  community), the header shows an error and keeps the previous community.
- Setting a **default** community on the profile is a separate **My profile → Account** control
  (when available). Remembering the last community at the next login is the checkbox described
  below — not this header **Switch** control.

## My profile — Remember last community

On **My profile → Account**, enable **Remember last community on next login** so the next
sign-in automatically selects the last community you switched to.

- The option is stored as a personal preference for the signed-in user. Reloading **Account**
  shows the saved checkbox state.
- After a successful header **Switch**, the product stores that community name for the next
  login (when the option is on).
- At the next sign-in, if the option is on **and** you still have access to that community,
  the session switches to it. If the community is missing or no longer in your membership
  list, sign-in continues with your default community (profile default when set, otherwise
  the product role default). Login does not fail.
- Turn the checkbox off to stop restoring the last community. The next login then uses the
  default community only.

## My profile — Account (default community)

On **My profile → Account** (deep link `spa.jsp?entry=profile`), signed-in users can set their
**default community**. The list is the same membership list as the header switch (communities
your roles grant — not the full catalog).

| Control | What it does |
|---------|----------------|
| **Default community** | Community applied at the **next sign-in** when Remember last community is not selected. **Use role default** clears your personal override so the role attribute `sys_defaultCommunity` applies. |
| **Save default community** | Writes the value for the signed-in user only (`sys_defaultCommunity` on your user subject). Reload the page to confirm the stored value. You cannot set a community you do not belong to. |

This does **not** change the current session community. Use **Switch** in the header for that.
Directory / SSO accounts can still set a default community here (it is a CMS attribute, not a
directory field).

## My profile — Security (password)

Authenticated users open **My profile** from the header user menu (or deep link
`spa.jsp?entry=profile`). The **Security** section behaves by account type:

| Account type | What the user sees |
|--------------|--------------------|
| **Internal** (local auth) | Change-password form: new password + confirm. The product calls the existing self-only `PUT /user/user/changepw` endpoint; you cannot change another user’s password from this page. |
| **Directory / SSO** | A localized explanation that credentials are managed by the identity provider or IT — **no** password form that would always fail. |

Password rules enforced by the server (`auth.password.minLength`, default **12**
characters, allowed range **8**–**150**, maximum length **150** characters, plus
any complexity / history filters) apply across create, change, and reset flows.
Internal password verification uses constant-time digest comparison
(`MessageDigest.isEqual`). After a **successful** change the Security section shows a
success confirmation (not an error); the active self-service session stays signed in
while other active sessions for that account are invalidated via `SESSION_VERSION`, and
the new password is required at the next sign-in. Failed validation (too short, too
long, mismatch, or a server-side rule) stays an error and does not change the stored
password. Success and failure messages are announced to assistive technology via a live
region.

## My profile — Two-step verification (TOTP, passkeys, and recovery codes)

In **My profile → Security**, signed-in users (both internal and directory accounts
when governed by CMS MFA policy) can configure phishing-resistant passkeys and
authenticator apps:

- **Authenticator app (TOTP):** Click **Set up authenticator app** to scan the
  inline `otpauth://` QR code (or copy the manual Base32 setup key) into an
  authenticator app and enter a 6-digit verification code to activate it.
- **Passkeys (WebAuthn / FIDO2):** Register one or more platform biometrics, synced
  passkeys, or hardware security keys with custom labels; rename them at any time.
  Each passkey row shows when it was created, when it was last used (or **Never**),
  and whether it is **Synced** to your account's passkey provider or **Not synced**
  (device-bound). Removing a passkey always asks for confirmation first. Browsers
  without WebAuthn show an "unsupported" notice instead of the add controls, while
  existing passkeys stay listed. When two-step verification is required and the
  passkey is your last factor, **Remove** is disabled until you add an authenticator
  app or another passkey.
- **One-time recovery codes:** Initial enrollment generates 10 single-use recovery
  codes (`XXXXX-XXXXX`) displayed **once** to copy or download as a `.txt` file. Store
  them securely offline; regenerating a fresh batch invalidates all unused codes from
  prior batches. Each code can be used once at `/auth/challenge` or step-up prompts.
- **Step-up verification and last-factor protection:** Sensitive changes (disabling
  TOTP, removing passkeys when required, regenerating recovery codes, or changing a
  verified email address) prompt for recent step-up verification within
  `auth.mfa.stepUpWindowMinutes` (HTTP `428`). While MFA policy requires enrollment for
  your account, Percussion prevents removing your last usable factor.

## Signing in with a passkey (`/login`)

When your browser supports WebAuthn passkeys, the sign-in page offers **Sign in with a
passkey** alongside the password form and any configured SSO buttons:

- **Discoverable passkey:** Leave **User name** empty and click **Sign in with a passkey**
  to pick an enrolled passkey from your browser/device prompt, or select a passkey from the
  **User name** field's autofill suggestions when your browser supports passkey autofill
  (`username webauthn`).
- **Username-first:** Enter your **User name** first, then click **Sign in with a passkey**
  so the browser prompt offers the passkeys registered for that account.
- **Cancellation and errors:** Cancelling the browser prompt or a rejected passkey shows a
  fixed, accessible error message and never disables password or SSO sign-in. Repeated
  failures still count toward the account lockout policy and verification rate limits.

## My profile — Verified email and self-service account recovery

In **My profile → Account** and on the sign-in screen (`/login`):

- **Email verification & staged changes:** Check your verification badge under
  **My profile → Account**. Internal accounts updating a verified email keep the
  previous address active until clicking **Confirm email address** on the emailed
  scanner-safe `/auth/verify-email` confirmation screen (and a security notice is
  sent to the previous verified address). Directory account email addresses remain
  read-only and are synced from the identity provider.
- **Forgot username? (`/auth/forgot-username`):** Sends a reminder only to matching
  verified email addresses using an enumeration-safe response.
- **Forgot password? (`/auth/forgot-password`):** Sends a short-lived scanner-safe
  password reset link (`/auth/reset-password`) to internal accounts with verified
  email addresses, and sends identity-provider instructions for directory/SSO
  accounts. Completing a password reset ends active CMS sessions and preserves your
  enrolled MFA factors.

For operator configuration, readiness checks, cohort rollout, and break-glass
recovery, see [Authentication, MFA, and Recovery Readiness](id:admin-authentication-mfa).

## My profile — Preferences (default landing)

On the same **My profile** hub, open **Preferences** (or deep-link
`spa.jsp?entry=profile#perc-profile-preferences`). Admins can also set a user's
landing from **Admin → Users**.

Homepage options are **permission-filtered** to the same screens top nav
shows for that user. You cannot pick a landing you cannot open.

| Role class | New landing choices |
|------------|---------------------|
| Contributor / Editor (no Designer or Admin) | **Use role default**, **Home**, **Explorer** |
| Designer | Those plus **Navigation**, **Developer**, **Publish** |
| Admin | Those plus **Admin** |

| Control | What it does |
|---------|----------------|
| **Default landing page** | Where you go after sign-in. Choose a product screen you are allowed to open — the same remaining top-nav apps as chrome and as **Admin → Users / Roles**, permission-filtered to your roles: **Home** and **Explorer** for everyone; **Navigation**, **Developer**, and **Publish** when you have Designer or Admin; **Admin** when you have Admin. **Explorer** is stored as homepage type `Explorer` and opens the Content Explorer SPA. **Navigation** is stored as homepage type `Architecture` and opens the site Navigation SPA. **Editor**, **Design**, and **Widget Builder** are not offered as new choices (they are not top-nav items); if you already stored one of those values, it still appears once so you can change or clear it. **Use role default** clears your personal override so the role homepage applies. |
| **Save preferences** | Writes the landing override for the signed-in user only. The value is reloaded from the server after save so a failed persist is not shown as success. |

### Admin → Users (default landing)

On **Admin → Users**, the user editor **Default landing** select uses the same
remaining-app list and the **same permission filter**, based on the roles
assigned to that user (not the signed-in admin). A Contributor-class account
does not list **Admin**, **Developer**, or **Publish** as new choices. A
Designer account lists Navigation / Developer / Publish but not Admin. An
Admin account lists every remaining app including Explorer. A stored landing
that is no longer allowed still appears once so it can be cleared.

The stored-preference count is informational (existing preference entries for your
account). A problem loading that list does **not** block changing the landing page.

Login without a deep-link return URL posts to `/cm/app/` so the dispatcher applies
this preference.

Language and density controls are not product-backed yet. Navigation **site**
section landing pages (Architecture tree) are a separate site-structure setting —
not this profile control. See [Architecture & site navigation](id:admin-architecture-navigation).

## Design-object ACL (Developer)

System Definition (**Developer**) shows an **Object ACL** section on securable design
objects, including **Content types**, **Templates**, **Display Formats**, **Sites**,
**Action Menus**, and **Views**.

### Content types and Templates

1. Open **Developer → Content types** or **Developer → Templates**.
2. Open a catalog row.
3. The detail header **GUID** field shows the object GUID when the server has one
   (nested `guid.stringValue`, synthesizable `hostId` / `type` / `uuid`, list-row
   fallback, or — for templates — `0-4-{templateId}` when only the numeric id is
   present).
4. **Object ACL** below the detail form:
   - Shows the ACL table when entries exist (Design access and Runtime visibility).
   - When an ACL document exists but has **no principals yet**, the table headers
     (including **Runtime visibility → Visible** for content types and templates)
     still appear; add a principal below the empty body.
   - Shows an empty create path when the object has no ACL yet.
   - Does **not** say “Object GUID not available” when the header GUID is present.

### Display Formats

1. Open **Developer → Display Formats**.
2. Open a format such as **By_Author** (or any other listed format).
3. The detail header **GUID** field shows the object GUID when the server has one
   (never a silent dash when a GUID exists).
4. **Object ACL** below the column list:
   - Shows the ACL table when entries exist (Design access and Runtime visibility).
   - Shows an empty create path when the object has no ACL yet.
   - Shows an explicit load error if the ACL service fails.
   - Does **not** say “Object GUID not available” when the header GUID is present.
   - If the object truly has no GUID, the section still mounts with kind-aware copy
     (display format) and does not crash the detail page.
5. **Save** persists **Default**, **AnyCommunity**, and added USER/ROLE principals
   onto the existing object ACL (the server updates that row; it does not insert
   a second empty ACL). After Back and reopen, those three rows must still be
   present (not HTTP 400/500 and not an empty table). If the format has no ACL
   yet, use **Create** with an owner, then add specials and **Save**.

Use this section to inspect and edit design-time and runtime visibility permissions
for that display format.

### Sites

1. Open **Developer → Sites**.
2. Open a Site row (catalog from `GET /services/sites`).
3. The detail header **GUID** field shows the site object GUID when the list payload
   includes `guid.stringValue` or synthesizable `hostId` / `type` / `uuid` parts.
4. **Object ACL** on Site detail:
   - Loads and is readable/editable when a GUID is present (same Design / Runtime
     columns as other runtime-relevant objects).
   - If the catalog row has no GUID parts, the section still mounts with site-specific
     empty copy and does not crash Site detail.

See also [Sites & content structure](id:admin-sites).

### Action Menus and Views

1. Open **Developer → Action Menus** or **Developer → Views**.
2. Open a catalog row.
3. The detail header **GUID** field shows the object GUID when the server or
   catalog has one (nested `guid.stringValue`, plain `guidString`, list-row
   fallback, or — for menus — `0-107-{actionId}` / for views — `0-18-{viewId}`
   when only the numeric id is present).
4. **Object ACL** below the detail form:
   - Shows the ACL table when entries exist (Design access and Runtime visibility).
   - Shows an empty create path when the object has no ACL yet (404 empty is OK).
   - Does **not** say “Object GUID not available” when the header GUID is present.
   - If the object truly has no GUID, the section still mounts with kind-aware copy
     and does not crash the detail page.

Object ACL on Action Menu and View requires a GUID. The catalog and detail
responses must expose one (or a synthesizable id) before ACL can load.

## Object ACL (design objects)

Developer catalog objects use a layered **Object ACL** (Design access vs Runtime
visibility). Operators set a **default ACL template** under
**Developer → Preferences → Security**. After **Save default ACL template**,
**Runtime visibility → Visible** must still match after a page reload.

See [Object ACL & default template](id:admin-object-acl).

## Folder ACL (Content Explorer)

Site admins edit **folder** access lists from Content Explorer:

1. Open **Explorer** (`spa.jsp?entry=explorer`).
2. Select the folder in the tree or list.
3. Choose **Security** on the view-tools toolbar, or **View → Folder Security**.

The panel shows Admin / Write / Read / View principals. Saving with yourself
removed from every grant prompts a self-lockout confirmation. See
[Content Explorer](id:admin-content-explorer).

## Hardening checklist

- [ ] Change default/install admin passwords immediately.
- [ ] Restrict admin UI exposure (VPN, IP allow lists, SSO).
- [ ] Keep the 8.2 / 8.1.x line patched for security fixes.
- [ ] Review extension JARs and third-party libraries periodically.
- [ ] Ensure backups of security configuration and role maps.

## Related

- [Server operations](id:admin-server-ops)
- [Sites & content structure](id:admin-sites)
- [Architecture & navigation](id:admin-architecture-navigation) (site section landing pages)
