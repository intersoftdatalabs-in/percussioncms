/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

export const WF_ADMIN_MSG = {
  TITLE: "perc.ui.workflowAdmin@Workflow & Administration",
  TAB_WORKFLOW: "perc.ui.workflow@Workflow",
  TAB_ROLES: "perc.ui.roles@Roles",
  TAB_USERS: "perc.ui.users@Users",
  TAB_CATEGORIES: "perc.ui.admin.workflow@Categories",
  
  // Workflows
  WORKFLOWS_TITLE: "perc.ui.workflow.view@Workflows",
  CREATE_WORKFLOW: "perc.ui.workflow.view@Add New Workflow",
  EDIT_WORKFLOW: "perc.ui.workflow@Edit Workflow Details",
  DELETE_WORKFLOW: "perc.ui.workflow.view@Delete Workflow",
  WORKFLOW_NAME: "perc.ui.workflow@Name",
  MAKE_DEFAULT: "perc.ui.workflow@Make Default",
  IS_DEFAULT: "perc.ui.workflow@Default",
  STAGING_ROLE: "perc.ui.workflow@Staging Role",
  ASSIGN_SITES_FOLDERS: "perc.ui.workflow.view@Assign to Site/Folder",
  ASSIGN_TITLE: "perc.ui.workflow.view@Assign Workflow to Site or Folder",
  SELECT_SITE_OR_FOLDER: "perc.ui.workflow.view@Select a target site or folder to assign this workflow:",
  /** Non-translatable site path syntax example for the custom path input (#8846). */
  SITE_PATH_PLACEHOLDER: "perc.ui.workflow.view@//Sites/MySite/folder",
  START_JOB: "perc.ui.workflow.view@Start Assignment",
  JOB_IN_PROGRESS: "perc.ui.workflow.view@Assignment job in progress...",
  JOB_COMPLETE: "perc.ui.workflow.view@Workflow assigned successfully!",
  JOB_FAILED: "perc.ui.workflow.view@Workflow assignment job failed.",
  NAME_REQUIRED: "perc.ui.workflow.view@Workflow name is required.",
  NO_WORKFLOWS_FOUND: "perc.ui.workflow.view@No workflows found.",
  CONFIRM_DELETE_WORKFLOW: "perc.ui.workflow.view@Are you sure you want to delete workflow \"{0}\"?",
  CANNOT_DELETE_DEFAULT: "perc.ui.workflow.view@Cannot delete the system default workflow.",
  DELETE_FAILED: "perc.ui.workflow.view@Failed to delete workflow.",
  SAVE_FAILED: "perc.ui.workflow.view@Failed to save workflow.",

  // Roles
  ROLES_TITLE: "perc.ui.roles.view@Roles",
  CREATE_ROLE: "perc.ui.role.view@Create Role",
  EDIT_ROLE: "perc.ui.role.view@Edit Role",
  ROLE_NAME: "perc.ui.role.view@Role Name",
  ROLE_MEMBERS: "perc.ui.role.view@Assigned Users",
  AVAILABLE_USERS: "perc.ui.role.view@Available Users",
  CONFIRM_DELETE_ROLE: "perc.ui.role.view@Are you sure you want to delete role \"{0}\"?",
  ROLE_NAME_REQUIRED: "perc.ui.role.view@Role name is required.",
  ROLE_HOMEPAGE: "perc.ui.roles@Default homepage",
  ROLE_HOMEPAGE_HELP:
    "perc.ui.roles@Where members of this role land after sign-in when they have not set a personal default. Same remaining apps as User Profile and Admin Users (Home, Explorer, Navigation, Developer, Publish, Admin). Editor and Design are not new choices.",

  // Steps
  SECTION_STEPS: "perc.ui.workflow.steps.view@Workflow Steps",
  ADD_STEP: "perc.ui.workflow.steps.view@Add New Step",
  ADD_STEP_TITLE: "perc.ui.workflow.steps.view@Add Step",
  EDIT_STEP_TITLE: "perc.ui.workflow.steps.view@Edit Step",
  STEP_NAME: "perc.ui.workflow.steps.view@Step Name",
  STEP_ROLES: "perc.ui.workflow.steps.view@Assigned Roles",
  // Step publishing eligibility / description / sort order parity with
  // Developer WorkflowStepsTabSection (#8401 / #8544). Labels reuse the
  // Developer TMX keys so existing translations apply.
  STEP_DESCRIPTION: "perc.ui.developer@Step description",
  STEP_CV_LABEL: "perc.ui.developer@Publishing eligibility",
  STEP_CV_PUBLIC: "perc.ui.developer@Public",
  STEP_CV_DRAFT: "perc.ui.developer@Draft",
  STEP_CV_IGNORE: "perc.ui.developer@Ignore",
  STEP_CV_UNPUBLISH: "perc.ui.developer@Unpublish",
  STEP_CV_ARCHIVE: "perc.ui.developer@Archive",
  STEP_SORT_LABEL: "perc.ui.developer@Sort order",
  STEP_SORT_INVALID:
    "perc.ui.developer@Sort order must be a whole number greater than or equal to 0.",
  COL_STEP_DESCRIPTION: "perc.ui.developer@Description",
  COL_STEP_ELIGIBILITY: "perc.ui.developer@Publishing eligibility",
  COL_STEP_SORT: "perc.ui.developer@Sort order",
  NO_STEPS_DEFINED: "perc.ui.workflow.steps.view@No steps defined. Click \"Add New Step\" to create one.",
  /** Step reorder control aria-labels (#8846); keys already cataloged in CmsUi.tmx. */
  MOVE_UP: "perc.ui.workflowadmin.steps.move_up@Move Up",
  MOVE_DOWN: "perc.ui.workflowadmin.steps.move_down@Move Down",

  // Common & Table
  EDIT: "perc.ui.workflow.steps.view@Edit",
  DELETE: "perc.ui.workflow.steps.view@Delete",
  NONE: "perc.ui.workflow@None",
  TABLE_HASH: "perc.ui.workflow@#",
  TABLE_ACTIONS: "perc.ui.workflow@Actions",
  NO_ROLES_AVAILABLE: "perc.ui.roles@No roles available",
  SAVE: "perc.ui.workflow.steps.view@Submit",
  CANCEL: "perc.ui.workflow.steps.view@Cancel",
  LOADING: "perc.ui.workflow.view@Loading...",
  ERROR_GENERIC: "perc.ui.workflow.view@An error occurred while processing your request.",

  // Users - US4
  USERS_TITLE: "perc.ui.users@Users",
  CREATE_USER: "perc.ui.users@Create User",
  EDIT_USER: "perc.ui.users@Edit User",
  USER_NAME: "perc.ui.users@Username",
  EMAIL: "perc.ui.users@Email Address",
  PASSWORD: "perc.ui.users@Password",
  CONFIRM_PASSWORD: "perc.ui.users@Confirm Password",
  USER_ROLES: "perc.ui.users@Assigned Roles",
  PROVIDER_TYPE: "perc.ui.users@Account Type",
  LDAP_IMPORT: "perc.ui.users@Import from Directory",
  LDAP_STATUS_DISABLED: "perc.ui.users@Directory Service is not configured or disabled.",
  LDAP_SEARCH_PLACEHOLDER: "perc.ui.users@Search directory users...",
  LDAP_SEARCH_BTN: "perc.ui.users@Search",
  CONFIRM_DELETE_USER: "perc.ui.users@Are you sure you want to delete user \"{0}\"?",
  PASSWORDS_DONOT_MATCH: "perc.ui.users@Passwords do not match.",
  USER_NAME_REQUIRED: "perc.ui.users@Username is required.",
  IMPORT: "perc.ui.users@Import",
  IMPORT_SUCCESS: "perc.ui.users@Imported successfully.",
  PASSWORD_PLACEHOLDER: "perc.ui.users@Leave blank to keep current",
  NO_USERS_FOUND: "perc.ui.users@No users found",
  /** User default landing (#2211 / parent #959) */
  DEFAULT_LANDING: "perc.ui.users@Default Landing Page",
  DEFAULT_LANDING_HELP:
    "perc.ui.users@When set, overrides the role Homepage for this user after login. Choose Use role default to clear the override and fall back to role Homepage (or Home when roles do not set one).",
  DEFAULT_LANDING_USE_ROLE: "perc.ui.users@Use role default",
  DEFAULT_LANDING_SAVE_FAILED: "perc.ui.users@Failed to save default landing page.",

  // Categories - US6
  CATEGORIES_TITLE: "perc.ui.categories@Categories",
  ADD_CATEGORY: "perc.ui.categories@Add Category",
  DELETE_CATEGORY: "perc.ui.categories@Delete Category",
  CONFIRM_DELETE_CATEGORY: "perc.ui.categories@Are you sure you want to delete category \"{0}\"?",
  LOCK_ACQUIRED_BY: "perc.ui.categories@Categories are locked by {0}.",
  LOCK_TAB: "perc.ui.categories@Lock Tab",
  REMOVE_LOCK: "perc.ui.categories@Remove Lock",
  SELECTABLE: "perc.ui.categories@Selectable",
  CATEGORY_TITLE: "perc.ui.categories@Title",
  CATEGORY_NAME_REQUIRED: "perc.ui.categories@Category name is required.",
  /** #8950 JSX externalization; keys already catalogued in CmsUi.tmx. */
  ROLE_DESCRIPTION: "perc.ui.workflowadmin.role.description@Description",
  ROLE_NO_USERS_ASSIGNED:
    "perc.ui.workflowadmin.role.no_users_assigned@No users assigned",
  ROLE_NO_AVAILABLE_USERS:
    "perc.ui.workflowadmin.role.no_available_users@No available users",
  SITE_ASSIGN_LABEL:
    "perc.ui.workflowadmin.workflow.siteassign.site_label@Site",
  SITE_ASSIGN_SELECT:
    "perc.ui.workflowadmin.workflow.siteassign@-- Select a Site --",
  /** Read-only system category lock indicator tooltip (#8846); key already cataloged. */
  SYSTEM_LOCK_TITLE:
    "perc.ui.workflowadmin.categories.system_lock_title@System Category (Read-Only)",
  /** #9097 JSX externalization (multi-line/expression text). */
  SITE_ASSIGN_SUBFOLDER_LABEL:
    "perc.ui.workflowadmin.workflow.siteassign@Or Subfolder Path",
  ROLE_REMOVE: "perc.ui.explorer@Remove",
  ROLE_ADD: "perc.ui.dashboard.modern@Add",
} as const;
