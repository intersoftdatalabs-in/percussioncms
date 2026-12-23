---
id: admin-package-manager
title: Package Manager
description: Inspecting, verifying, reapplying, converting to source, and uninstalling CMS packages in Admin
version: "8.2"
order: 44
tags: [admin, packages, operations]
---

# Package Manager

Administrators can inspect, upload, export, and manage installed CMS packages in the React Admin UI under **Admin → Packages** (`/cm/app/admin/packages`). Access to **Admin → Packages** requires the **Admin** role.

## Permissions, Statuses, and Lock States

Every Package Manager action — listing packages, uploading, verifying, reapplying configuration or visibility, converting to source, uninstalling, building packages, and editing visibility — requires the **Admin** role (the server also requires the Admin access level to install an uploaded archive). Non-admin users cannot open the tab.

Each row carries four independent state fields:

| Field | Values | Meaning |
|---|---|---|
| **Package Status** | `Success`, `Error`, `Uninstall` | Whether the package installed cleanly, failed, or was already uninstalled. `Uninstall` rows render muted and cannot be selected. |
| **Config Status** | `Success`, `Error`, `None` | Whether the package's configuration was applied without errors. |
| **Category** | `System`, `User` | System packages ship with the product and cannot be uninstalled from this UI; user packages were installed (or built) locally. |
| **Lock Status** | `Locked`, `Unlocked` | Locked packages cannot be converted back to source (**Convert to Source** stays disabled). |

While an operation runs, the affected dialog shows a progress status (`role="status"`); failures appear inline as an error banner (`role="alert"`) in the dialog or at the top of the section, and the operation can be retried without leaving the page.

## Packages Table

The **Packages** tab lists installed packages returned by the server (`/services/pkgmgt/packages.json`), including:

- **Name** and **Description**
- **Publisher** and **Version**
- **Install Date** and **Installer**
- **Package Status** (`Success`, `Error`, `Uninstall`) and **Config Status** (`Success`, `Error`, `None`)
- **Category** (`System` or `User`) and **Lock Status** (`Locked` or `Unlocked`)

Use the **Filter** input to search by package name, description, publisher, or installer, and the **Category** dropdown to narrow by `All categories`, `User`, or `System`. Click column headers to sort ascending or descending, or click **Refresh** to reload from the server. Already-uninstalled packages (`Uninstall`) are shown muted and cannot be selected.

## Package Actions

Select one or more packages using the row checkboxes to enable toolbar actions:

| Action | Selection | Guards & Behavior |
|---|---|---|
| **Upload & Install .ppkg** | None | Opens the upload dialog and installs the selected `.ppkg` archive. Non-`.ppkg` files, path-bearing names, empty or non-archive payloads, and files over 100 MB fail closed with a clear validation error. On success the package list refreshes. |
| **View Elements** | Single package | Opens the Package Elements dialog listing the installed package's recorded design-object elements (`Element Type`, `Object GUID`, `Version`). |
| **Export .ppkg** | Single package | Exports the installed package as a downloadable `.ppkg` archive through the server export job. The browser download uses a `Content-Disposition` filename ending in `.ppkg`. |
| **Verify** | Single package | Runs package validation and displays the server validation report in a modal dialog. |
| **Reapply Configuration** | One or more | Reapplies package configuration settings for all selected packages. |
| **Reapply Visibility** | One or more | Reapplies community visibility settings for all selected packages. |
| **Convert to Source** | Single package | Disabled for `Locked` packages. Prompts for confirmation and converts the deployed package back to a source package. |
| **Uninstall** | Single package | Disabled for `System` packages. Checks package dependencies first; if dependent objects exist, displays dependency warnings before confirming removal. |

## Upload & Install a `.ppkg` Package

1. In **Admin → Packages**, select **Upload & Install .ppkg**.
2. Choose a `.ppkg` archive file from the file picker (`.ppkg` extension only).
3. Select **Upload & Install**. While the server installs the package the dialog shows a progress status.
4. Review the result message. On validation or install failure the dialog remains open with the server's error message so you can correct the file and retry.

The server validates the uploaded file name and content fail-closed before running the installer:
- only `.ppkg` files are accepted, with no `/`, `\\`, `:` or `..` path segments;
- the payload must be a non-empty ZIP-compatible package archive no larger than 100 MB;
- installation requires the **Admin** server access level;
- temporary upload files are removed after the install attempt.

## Inspect Package Elements

Select one installed package in the **Packages** table and select **View Elements**. The **Package Elements** dialog lists the design-object elements recorded for that package by type, object GUID, and version. Packages with no recorded elements show an empty-state message.

## Export a Package as `.ppkg`

Select one installed package and select **Export .ppkg**. The server builds an export archive with the deployment export job and streams it back as an `application/octet-stream` attachment; the browser downloads it as `<package-name>.ppkg`. The download name comes from the server `Content-Disposition` header when present, with unsafe filename characters replaced by `_` and a `.ppkg` suffix guaranteed. A success banner reports the exported filename, and export failures appear as an error banner.

## Uninstall a Package

Select one **User** package (the **Uninstall** action is disabled for `System` packages) and select **Uninstall**. Before removing anything, the UI checks the package dependencies on the server:

1. If other objects depend on the package, a dependency-warning step lists each server message (package name, type, and body) and asks you to confirm before proceeding.
2. If nothing depends on the package, the uninstall runs immediately.
3. On completion the package list refreshes and the package shows with status `Uninstall` (muted, unselectable) until it is purged from the registry by other means.

**Convert to Source** follows the same single-package pattern: select one `Unlocked` package, confirm the prompt, and the deployed package is converted back to a source package on the server; the list refreshes on success.

## REST Endpoints

The Package Manager UI drives the `PSPackageService` JAX-RS endpoints under `/services/pkgmgt/`:

| Endpoint | Used by |
|---|---|
| `GET /services/pkgmgt/packages.json` | Packages table |
| `GET /services/pkgmgt/packageElements.json?packageName=…` | **View Elements** dialog |
| `GET /services/pkgmgt/validationResults.json?packageName=…` | **Verify** report |
| `POST /services/pkgmgt/installPackage.json` (multipart) | **Upload & Install .ppkg** |
| `GET /services/pkgmgt/exportPackage?packageName=…` | **Export .ppkg** download |
| `GET /services/pkgmgt/reapplyConfigs.json?packageNames=…` | **Reapply Configuration** |
| `GET /services/pkgmgt/reapplyVisibility.json?packageNames=…` | **Reapply Visibility** |
| `POST /services/pkgmgt/checkPackageDependencies.json?packageName=…` | Uninstall dependency check |
| `POST /services/pkgmgt/uninstallPackage.json?packageName=…` | **Uninstall** |
| `POST /services/pkgmgt/convertPackage.json?packageName=…` | **Convert to Source** |
| `GET /services/pkgmgt/builderTypes.json`, `GET /services/pkgmgt/builderObjects.json?type=…` | Package Builder pickers |
| `POST /services/pkgmgt/resolveBuilderDependencies.json` | **Preview Dependencies** |
| `POST /services/pkgmgt/buildPackage` | **Build & Download .ppkg** |
| `GET /services/pkgmgt/packageCommunities.json`, `GET /services/pkgmgt/communityPackages.json` | Visibility tab lists |
| `POST /services/pkgmgt/updatePackageCommunities.json`, `POST /services/pkgmgt/updateCommunityPackages.json` | **Save Visibility** |

## Troubleshooting

- **Upload rejected before install:** the dialog stays open and shows the server's validation message verbatim. Check the `.ppkg` extension, that the file name carries no path segments, that the payload is a non-empty ZIP-compatible archive, and that it is no larger than 100 MB.
- **Verify reports failures:** open **Verify** on the package and read the server validation report; fix the reported design objects, then re-verify or reapply.
- **Uninstall blocked by dependencies:** the dependency-warning step names the dependent messages returned by the server — remove or repoint those dependents first, then uninstall.
- **Empty table or missing package:** confirm the **Category** filter is not hiding it, then **Refresh**; a package with status `Uninstall` stays listed (muted) and cannot be re-selected.

## Create a Package with Package Builder

Switch to the **Package Builder** sub-tab under **Admin → Packages** to author a new `.ppkg` archive directly from existing CMS design objects. Creating a package requires the **Admin** role.

1. Enter the package **Package Name** (letters, digits, dots, underscores, and hyphens; for example `acme.my.package`), **Publisher**, **Version** (defaults to `1.0.0`), and **Description**.
2. Under **Design Objects**, choose a **Design Object Type** (such as Content Type, Template, Slot, Workflow, Content List, Display Format, Filter, Site, Folder, or Component) and select one or more objects from the picker. Use the filter box to narrow by name or ID.
3. Select **Preview Dependencies** to resolve the dependency tree before exporting. The **Dependency Preview** table lists every resolved design object, its dependency relationship (`Shared`, `Local`, `System`), and whether it is included. Missing objects and preview truncation warnings appear above the table.
4. Select **Build & Download .ppkg**. The server builds a `PSExportDescriptor` from the selected design objects and metadata, runs the deployment export job, and streams back a downloadable `<package-name>.ppkg` archive. A success banner reports the exported filename.
5. Upload the downloaded archive with **Upload & Install .ppkg** to install it on this or another server (see **Upload & Install a `.ppkg` Package**).

Changing the selected design objects clears any stale dependency preview so it always reflects the current selection. Package Builder requires the **Admin** server access level; validation failures (invalid name or version, empty selection, or missing design objects) are reported as inline errors without producing an archive.

## Package Visibility

Switch to the **Visibility** sub-tab under **Admin → Packages** to manage community visibility assignments for installed packages:

- **By Package**: Select a package on the left and use the dual-list transfer controls (**Add**, **Add all**, **Remove**, **Remove all**) to assign or unassign communities.
- **By Community**: Select a community on the left and assign or unassign which packages are visible to that community.
- **Save & Discard**: Pending edits display an **Unsaved changes** indicator. Click **Save Visibility** to persist the updated associations (`updatePackageCommunities.json` / `updateCommunityPackages.json`) or **Discard Changes** to revert to the last saved state.
