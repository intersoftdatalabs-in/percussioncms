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

Select one installed package and select **Export .ppkg**. The server builds an export archive with the deployment export job and streams it back as an `application/octet-stream` attachment; the browser downloads it as `<package-name>.ppkg`. A success banner reports the exported filename, and export failures appear as an error banner.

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
