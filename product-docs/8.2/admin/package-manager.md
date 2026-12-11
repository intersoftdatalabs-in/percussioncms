---
id: admin-package-manager
title: Package Manager
description: Inspecting, verifying, reapplying, converting to source, and uninstalling CMS packages in Admin
version: "8.2"
order: 44
tags: [admin, packages, operations]
---

# Package Manager

Administrators can inspect and manage installed CMS packages in the React Admin UI under **Admin → Packages** (`/cm/app/admin/packages`). Access to **Admin → Packages** requires the **Admin** role.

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
| **Verify** | Single package | Runs package validation and displays the server validation report in a modal dialog. |
| **Reapply Configuration** | One or more | Reapplies package configuration settings for all selected packages. |
| **Reapply Visibility** | One or more | Reapplies community visibility settings for all selected packages. |
| **Convert to Source** | Single package | Disabled for `Locked` packages. Prompts for confirmation and converts the deployed package back to a source package. |
| **Uninstall** | Single package | Disabled for `System` packages. Checks package dependencies first; if dependent objects exist, displays dependency warnings before confirming removal. |

## Package Visibility

Switch to the **Visibility** sub-tab under **Admin → Packages** to manage community visibility assignments for installed packages:

- **By Package**: Select a package on the left and use the dual-list transfer controls (**Add**, **Add all**, **Remove**, **Remove all**) to assign or unassign communities.
- **By Community**: Select a community on the left and assign or unassign which packages are visible to that community.
- **Save & Discard**: Pending edits display an **Unsaved changes** indicator. Click **Save Visibility** to persist the updated associations (`updatePackageCommunities.json` / `updateCommunityPackages.json`) or **Discard Changes** to revert to the last saved state.
