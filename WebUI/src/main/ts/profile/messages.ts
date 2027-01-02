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
 *
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * User profile hub catalog keys (#2393 shell + #2395 account + #2396 preferences
 * + #2394 security — parent #2374).
 * English after {@code @} is the source fallback when TMX is not loaded.
 */
export const PROFILE_MSG = {
  MENU_MY_PROFILE: "perc.ui.profile.modern@My profile",
  TITLE: "perc.ui.profile.modern@My profile",
  INTRO:
    "perc.ui.profile.modern@View and manage your account settings. Sections below will open as they become available.",
  SECTIONS_NAV: "perc.ui.profile.modern@Profile sections",
  SECTION_ACCOUNT: "perc.ui.profile.modern@Account",
  SECTION_ACCOUNT_BODY:
    "perc.ui.profile.modern@Your login id, email, provider, and role summary for this account.",
  SECTION_SECURITY: "perc.ui.profile.modern@Security",
  SECTION_SECURITY_BODY:
    "perc.ui.profile.modern@Change your password when your account uses local authentication, or learn how directory and SSO accounts manage credentials.",
  SECTION_PREFERENCES: "perc.ui.profile.modern@Preferences",
  SECTION_PREFERENCES_BODY:
    "perc.ui.profile.modern@Choose your default CMS landing page and view preferences stored for your account.",
  SECTION_AVATAR: "perc.ui.profile.modern@Avatar",
  SECTION_AVATAR_BODY:
    "perc.ui.profile.modern@Choose the email used for your Gravatar avatar and preview how it appears in the header.",
  // Security / password section (#2394)
  SECURITY_LOADING: "perc.ui.profile.modern@Loading security settings…",
  SECURITY_LOAD_ERROR:
    "perc.ui.profile.modern@Could not load security settings.",
  SECURITY_RETRY: "perc.ui.profile.modern@Try again",
  PW_NEW_LABEL: "perc.ui.profile.modern@New password",
  PW_CONFIRM_LABEL: "perc.ui.profile.modern@Confirm new password",
  PW_LENGTH_HINT:
    "perc.ui.profile.modern@Use at least {0} characters. Server password rules still apply.",
  PW_REQUIRED: "perc.ui.profile.modern@Enter a password.",
  PW_TOO_SHORT:
    "perc.ui.profile.modern@Password must be at least {0} characters.",
  PW_TOO_LONG:
    "perc.ui.profile.modern@Password must be at most {0} characters.",
  PW_MISMATCH: "perc.ui.profile.modern@Passwords do not match.",
  PW_SUBMIT: "perc.ui.profile.modern@Change password",
  PW_SAVING: "perc.ui.profile.modern@Updating password…",
  PW_SAVE_SUCCESS: "perc.ui.profile.modern@Your password was changed.",
  PW_SAVE_ERROR:
    "perc.ui.profile.modern@Unable to change your password. Check the requirements and try again.",
  PW_EXTERNAL_TITLE:
    "perc.ui.profile.modern@Password managed outside Percussion",
  PW_EXTERNAL_BODY:
    "perc.ui.profile.modern@Your account uses directory or single sign-on authentication. Change your password with your identity provider or IT administrator — it cannot be updated from this profile.",

  // SSO account linking (#8981)
  SSO_LINKS_TITLE: "perc.ui.profile.modern@Linked identity providers",
  SSO_LINKS_BODY:
    "perc.ui.profile.modern@Connect your identity-provider account to this CMS account, or remove a connection. Linking starts from this page and requires you to sign in at the provider.",
  SSO_LINKS_LOADING: "perc.ui.profile.modern@Loading linked providers…",
  SSO_LINKS_LOAD_ERROR:
    "perc.ui.profile.modern@Could not load your linked identity providers.",
  SSO_LINKS_EMPTY:
    "perc.ui.profile.modern@No identity provider is linked to this account yet.",
  SSO_LINK_ACTION: "perc.ui.profile.modern@Link",
  SSO_UNLINK_ACTION: "perc.ui.profile.modern@Unlink",
  SSO_UNLINK_CONFIRM: "perc.ui.profile.modern@Confirm unlink",
  SSO_LINKS_ERROR:
    "perc.ui.profile.modern@Unable to update your linked identity providers. Try again.",
  SSO_LINKS_LINKED_AT: "perc.ui.profile.modern@Linked {0}",

  // Preferences section (#2396)
  PREF_LOADING: "perc.ui.profile.modern@Loading preferences…",
  PREF_LOAD_ERROR: "perc.ui.profile.modern@Could not load preferences.",
  PREF_RETRY: "perc.ui.profile.modern@Try again",
  PREF_LANDING_LABEL: "perc.ui.profile.modern@Default landing page",
  PREF_LANDING_HINT:
    "perc.ui.profile.modern@Where you land after sign-in. Leave as role default to use your role homepage.",
  PREF_STACK_NOTE:
    "perc.ui.profile.modern@Personal preferences use the product preference services already available for your account.",
  PREF_STORED_COUNT:
    "perc.ui.profile.modern@Stored preference entries: {0}",
  PREF_SAVE: "perc.ui.profile.modern@Save preferences",
  PREF_SAVING: "perc.ui.profile.modern@Saving…",
  PREF_SAVE_SUCCESS: "perc.ui.profile.modern@Preferences saved.",
  PREF_SAVE_ERROR: "perc.ui.profile.modern@Could not save preferences.",

  // Account section (#2395)
  ACCOUNT_LOADING: "perc.ui.profile.modern@Loading account information…",
  ACCOUNT_LOAD_ERROR:
    "perc.ui.profile.modern@Unable to load your account information. Try again later.",
  ACCOUNT_RETRY: "perc.ui.profile.modern@Retry",
  FIELD_LOGIN_ID: "perc.ui.profile.modern@Login ID",
  FIELD_EMAIL: "perc.ui.profile.modern@Email",
  FIELD_PROVIDER: "perc.ui.profile.modern@Account type",
  FIELD_ROLES: "perc.ui.profile.modern@Roles",
  FIELD_COMMUNITIES: "perc.ui.profile.modern@Communities",
  FIELD_CURRENT_COMMUNITY: "perc.ui.profile.modern@Current community",
  FIELD_DEFAULT_COMMUNITY: "perc.ui.profile.modern@Default community",
  DEFAULT_COMMUNITY_HINT:
    "perc.ui.profile.modern@Used at the next sign-in when Remember last community is not selected. Only communities you can access are listed.",
  DEFAULT_COMMUNITY_NONE:
    "perc.ui.profile.modern@Use role default",
  DEFAULT_COMMUNITY_UNAVAILABLE:
    "perc.ui.profile.modern@No communities are assigned to your account.",
  SAVE_DEFAULT_COMMUNITY: "perc.ui.profile.modern@Save default community",
  DEFAULT_COMMUNITY_SAVE_SUCCESS:
    "perc.ui.profile.modern@Your default community was saved.",
  DEFAULT_COMMUNITY_SAVE_ERROR:
    "perc.ui.profile.modern@Unable to save your default community. Choose a community you can access.",
  DEFAULT_COMMUNITY_INVALID:
    "perc.ui.profile.modern@Choose a community from the list.",
  REMEMBER_LAST_LABEL:
    "perc.ui.profile.modern@Remember last community on next login",
  REMEMBER_LAST_HINT:
    "perc.ui.profile.modern@When enabled, the next sign-in selects the last community you switched to if you still have access. Otherwise your default community is used.",
  REMEMBER_LAST_SAVE_SUCCESS:
    "perc.ui.profile.modern@Remember-last community preference saved.",
  REMEMBER_LAST_SAVE_ERROR:
    "perc.ui.profile.modern@Could not save the remember-last community preference.",
  PROVIDER_INTERNAL: "perc.ui.profile.modern@Internal",
  PROVIDER_DIRECTORY: "perc.ui.profile.modern@Directory",
  READONLY_HINT:
    "perc.ui.profile.modern@This field is managed by your directory and cannot be changed here.",
  LOGIN_READONLY_HINT:
    "perc.ui.profile.modern@Your login ID cannot be changed from this page.",
  ROLES_READONLY_HINT:
    "perc.ui.profile.modern@Roles are assigned by an administrator and cannot be changed here.",
  COMMUNITIES_READONLY_HINT:
    "perc.ui.profile.modern@Communities are determined by your roles and cannot be changed here.",
  EMAIL_HELP_EDITABLE:
    "perc.ui.profile.modern@This email is stored with your CMS account and used for notifications.",
  EMAIL_HELP_DIRECTORY:
    "perc.ui.profile.modern@Email for directory accounts is managed by your organization.",
  SAVE_EMAIL: "perc.ui.profile.modern@Save email",
  SAVING: "perc.ui.profile.modern@Saving…",
  SAVE_SUCCESS: "perc.ui.profile.modern@Your email was saved.",
  SAVE_ERROR:
    "perc.ui.profile.modern@Unable to save your email. Check the address and try again.",
  EMAIL_INVALID: "perc.ui.profile.modern@Enter a valid email address.",
  EMAIL_REQUIRED: "perc.ui.profile.modern@A valid email address is required.",
  EMAIL_VERIFIED_BADGE: "perc.ui.profile.modern@Verified",
  EMAIL_UNVERIFIED_BADGE: "perc.ui.profile.modern@Unverified",
  EMAIL_PENDING_NOTICE:
    "perc.ui.profile.modern@Verification pending for {0}. Your current email stays active until confirmed.",
  EMAIL_RESEND: "perc.ui.profile.modern@Resend verification email",
  EMAIL_RESENDING: "perc.ui.profile.modern@Sending verification…",
  EMAIL_RESEND_SUCCESS:
    "perc.ui.profile.modern@Verification email sent. Open the confirmation link to verify your address.",
  EMAIL_RESEND_ERROR:
    "perc.ui.profile.modern@Unable to send verification email right now.",
  EMAIL_CHANGE_SENT:
    "perc.ui.profile.modern@Verification email sent to {0}. Open the link to confirm.",
  EMPTY_VALUE: "perc.ui.profile.modern@Not set",
  NONE_LISTED: "perc.ui.profile.modern@None",

  // Avatar / Gravatar section (#2397)
  AVATAR_LOADING: "perc.ui.profile.modern@Loading avatar settings…",
  AVATAR_LOAD_ERROR: "perc.ui.profile.modern@Could not load avatar settings.",
  AVATAR_RETRY: "perc.ui.profile.modern@Try again",
  AVATAR_PREVIEW_LABEL: "perc.ui.profile.modern@Avatar preview",
  AVATAR_EMAIL_LABEL: "perc.ui.profile.modern@Gravatar email",
  AVATAR_EMAIL_HINT:
    "perc.ui.profile.modern@Used only to look up your public Gravatar image. Leave the box checked to use your primary account email.",
  AVATAR_USE_PRIMARY:
    "perc.ui.profile.modern@Use primary account email for Gravatar",
  AVATAR_PRIMARY_EMAIL: "perc.ui.profile.modern@Primary email: {0}",
  AVATAR_PRIMARY_MISSING:
    "perc.ui.profile.modern@No primary account email is stored yet. Enter a Gravatar email below or set your account email when available.",
  AVATAR_NO_EMAIL:
    "perc.ui.profile.modern@No email selected — initials will be shown.",
  AVATAR_PRIVACY_NOTE:
    "perc.ui.profile.modern@Privacy: the browser loads the avatar image from Gravatar using a one-way hash of the email. Your email is not shown to other users in the header.",
  AVATAR_EXTERNAL_DISABLED:
    "perc.ui.profile.modern@External avatar images are disabled on this server. Your initials are shown instead.",
  AVATAR_SSO_NOTE:
    "perc.ui.profile.modern@If you sign in with directory/SSO, your primary email may be managed by your identity provider. You can still set a separate Gravatar email here.",
  AVATAR_SAVE: "perc.ui.profile.modern@Save avatar settings",
  AVATAR_SAVING: "perc.ui.profile.modern@Saving…",
  AVATAR_SAVE_SUCCESS: "perc.ui.profile.modern@Avatar settings saved.",
  AVATAR_SAVE_ERROR: "perc.ui.profile.modern@Could not save avatar settings.",
  AVATAR_EMAIL_INVALID:
    "perc.ui.profile.modern@Enter a valid email address, or use your primary account email.",
  AVATAR_ARIA: "perc.ui.profile.modern@Avatar for {0}",
  AVATAR_DEFAULT_NAME: "perc.ui.profile.modern@user",

  // MFA & Step-Up security controls (Milestone 3)
  MFA_TITLE: "perc.ui.profile.modern@Two-step verification (MFA)",
  MFA_SUBTITLE:
    "perc.ui.profile.modern@Protect your account with an authenticator app and single-use recovery codes.",
  MFA_LOADING: "perc.ui.profile.modern@Loading two-step verification status…",
  MFA_UNAVAILABLE:
    "perc.ui.profile.modern@Two-step verification settings are currently unavailable.",
  MFA_RETRY: "perc.ui.profile.modern@Retry MFA check",
  MFA_TOTP_ENABLED: "perc.ui.profile.modern@Authenticator app: Active",
  MFA_TOTP_DISABLED:
    "perc.ui.profile.modern@Authenticator app: Not configured",
  MFA_PASSKEYS_COUNT: "perc.ui.profile.modern@Registered passkeys: {0}",
  MFA_CODES_REMAINING: "perc.ui.profile.modern@Unused recovery codes: {0}",
  MFA_ENROLL_START: "perc.ui.profile.modern@Set up authenticator app",
  MFA_MANUAL_KEY_LABEL: "perc.ui.profile.modern@Manual setup key",
  MFA_COPY_KEY: "perc.ui.profile.modern@Copy key",
  MFA_COPIED: "perc.ui.profile.modern@Copied",
  MFA_CODE_LABEL: "perc.ui.profile.modern@6-digit verification code",
  /** Numeric code input placeholder (#9203); language-neutral token. */
  MFA_CODE_PLACEHOLDER: "perc.ui.profile.modern@000000",
  MFA_ENROLL_CONFIRM: "perc.ui.profile.modern@Verify and enable",
  MFA_ENROLL_CANCEL: "perc.ui.profile.modern@Cancel setup",
  MFA_DISABLE: "perc.ui.profile.modern@Disable authenticator app",
  MFA_DISABLED_SUCCESS:
    "perc.ui.profile.modern@Authenticator app has been disabled.",
  MFA_ENROLLED_SUCCESS:
    "perc.ui.profile.modern@Authenticator app is now active.",
  MFA_LAST_FACTOR_HINT:
    "perc.ui.profile.modern@Two-step verification is required for your account. Add another factor before removing your authenticator app.",
  MFA_REGEN_CODES: "perc.ui.profile.modern@Regenerate recovery codes",
  MFA_RECOVERY_TITLE:
    "perc.ui.profile.modern@Save these single-use recovery codes",
  MFA_RECOVERY_BODY:
    "perc.ui.profile.modern@Each code works once if you lose access to your authenticator app.",
  MFA_COPY_CODES: "perc.ui.profile.modern@Copy recovery codes",
  MFA_DOWNLOAD_CODES: "perc.ui.profile.modern@Download (.txt)",
  MFA_DISMISS_CODES: "perc.ui.profile.modern@Done",
  STEP_UP_TITLE: "perc.ui.profile.modern@Confirm your identity to continue",
  STEP_UP_SUBTITLE_TOTP:
    "perc.ui.profile.modern@Enter a 6-digit code from your authenticator app before completing this security change.",
  STEP_UP_SUBTITLE_RECOVERY:
    "perc.ui.profile.modern@Enter one of your single-use recovery codes before completing this security change.",
  STEP_UP_CODE_REQUIRED: "perc.ui.profile.modern@Enter a verification code.",
  /** Step-up code input placeholders (#9278); language-neutral tokens. The
   *  TOTP token shares the {@code @000000} TU with {@link MFA_CODE_PLACEHOLDER}. */
  STEP_UP_CODE_PLACEHOLDER: "perc.ui.profile.modern@000000",
  STEP_UP_RECOVERY_PLACEHOLDER: "perc.ui.profile.modern@XXXXX-XXXXX",
  STEP_UP_SUBMIT: "perc.ui.profile.modern@Confirm",
  STEP_UP_USE_RECOVERY: "perc.ui.profile.modern@Use a recovery code",
  STEP_UP_USE_TOTP: "perc.ui.profile.modern@Use an authenticator code",
  STEP_UP_CANCEL: "perc.ui.profile.modern@Cancel",
  STEP_UP_ERROR:
    "perc.ui.profile.modern@Verification failed. Check your code and try again.",
  STEP_UP_USE_PASSKEY: "perc.ui.profile.modern@Verify with passkey",

  // Passkeys management (Milestone 4)
  PASSKEYS_TITLE: "perc.ui.profile.modern@Passkeys",
  PASSKEYS_SUBTITLE:
    "perc.ui.profile.modern@Sign in with a device passkey (Face ID, Touch ID, Windows Hello) or security key.",
  PASSKEYS_EMPTY: "perc.ui.profile.modern@No passkeys enrolled yet.",
  PASSKEYS_SYNCED_BADGE: "perc.ui.profile.modern@Synced",
  PASSKEYS_LABEL_PLACEHOLDER:
    "perc.ui.profile.modern@Passkey name (e.g. Work Laptop)",
  PASSKEYS_ADD: "perc.ui.profile.modern@Add passkey",
  PASSKEYS_ADDING: "perc.ui.profile.modern@Follow browser prompt…",
  PASSKEYS_RENAME: "perc.ui.profile.modern@Rename",
  PASSKEYS_SAVE_NAME: "perc.ui.profile.modern@Save",
  PASSKEYS_CANCEL: "perc.ui.profile.modern@Cancel",
  PASSKEYS_DELETE: "perc.ui.profile.modern@Remove",
  PASSKEYS_DELETE_CONFIRM:
    "perc.ui.profile.modern@Remove this passkey? This cannot be undone.",
  PASSKEYS_AAGUID_LABEL: "perc.ui.profile.modern@Authenticator ID:",
  PASSKEYS_AAGUID_UNKNOWN:
    "perc.ui.profile.modern@Authenticator ID not reported",
  PASSKEYS_BACKUP_ELIGIBLE: "perc.ui.profile.modern@Backup eligible",
  PASSKEYS_BACKUP_NOT_ELIGIBLE:
    "perc.ui.profile.modern@Not backup eligible",
  PASSKEYS_CREATED_AT: "perc.ui.profile.modern@Created {0}",
  PASSKEYS_LAST_USED_AT: "perc.ui.profile.modern@Last used {0}",
  PASSKEYS_LAST_USED_NEVER: "perc.ui.profile.modern@Last used: Never",
  PASSKEYS_NOT_SYNCED_BADGE: "perc.ui.profile.modern@Not synced",
  PASSKEYS_ADDED_SUCCESS: "perc.ui.profile.modern@Passkey registered.",
  PASSKEYS_RENAMED_SUCCESS: "perc.ui.profile.modern@Passkey renamed.",
  PASSKEYS_DELETED_SUCCESS: "perc.ui.profile.modern@Passkey removed.",
  PASSKEYS_UNSUPPORTED:
    "perc.ui.profile.modern@This browser does not support WebAuthn passkeys.",
  PASSKEYS_LAST_FACTOR_HINT:
    "perc.ui.profile.modern@Two-step verification is required for your account. Add an authenticator app or another passkey before removing your last passkey.",
  PASSKEYS_ABORTED:
    "perc.ui.profile.modern@Passkey ceremony was cancelled or failed. Try again.",

  // Trusted (remembered) devices (#9320)
  MFA_TRUSTED_DEVICES_TITLE: "perc.ui.profile.modern@Trusted devices",
  MFA_TRUSTED_DEVICES_BODY:
    "perc.ui.profile.modern@Devices that can skip two-step verification after you sign in with your password. Revoke a device to require verification on it again.",
  MFA_TRUSTED_DEVICES_EMPTY: "perc.ui.profile.modern@No trusted devices yet.",
  MFA_TRUSTED_DEVICE_CREATED: "perc.ui.profile.modern@Trusted since {0}",
  MFA_TRUSTED_DEVICE_EXPIRES: "perc.ui.profile.modern@Expires {0}",
  MFA_TRUSTED_DEVICE_REVOKE: "perc.ui.profile.modern@Revoke",
  MFA_TRUSTED_DEVICE_REVOKE_ALL: "perc.ui.profile.modern@Revoke all",
  MFA_TRUSTED_DEVICE_REVOKE_CONFIRM:
    "perc.ui.profile.modern@Revoke this trusted device? You will need two-step verification on it again.",
  MFA_TRUSTED_DEVICE_REVOKE_ALL_CONFIRM:
    "perc.ui.profile.modern@Revoke all trusted devices? You will need two-step verification on every device again.",
  MFA_TRUSTED_DEVICE_REVOKED_SUCCESS:
    "perc.ui.profile.modern@Trusted device revoked.",
  MFA_TRUSTED_DEVICES_REVOKED_ALL_SUCCESS:
    "perc.ui.profile.modern@All trusted devices revoked.",

  // Self-service active SSO sessions and sign-out everywhere (#9909)
  SSO_SESSIONS_TITLE: "perc.ui.profile.modern@Active SSO sessions",
  SSO_SESSIONS_BODY:
    "perc.ui.profile.modern@Sessions where an identity provider signed you in to this account. Sign out everywhere to end them on every device.",
  SSO_SESSIONS_LOADING: "perc.ui.profile.modern@Loading active sessions…",
  SSO_SESSIONS_LOAD_ERROR:
    "perc.ui.profile.modern@Could not load your active SSO sessions.",
  SSO_SESSIONS_EMPTY: "perc.ui.profile.modern@No active SSO sessions.",
  SSO_SESSIONS_ISSUED_AT: "perc.ui.profile.modern@Issued {0}",
  SSO_SESSIONS_SIGN_OUT_ALL: "perc.ui.profile.modern@Sign out everywhere",
  SSO_SESSIONS_CONFIRM:
    "perc.ui.profile.modern@Sign out everywhere? This ends all of your active sessions on every device, including this one.",
  SSO_SESSIONS_REVOKED_SUCCESS:
    "perc.ui.profile.modern@You were signed out everywhere. Sign in again to continue.",
  SSO_SESSIONS_ERROR:
    "perc.ui.profile.modern@Could not sign out everywhere. Try again.",

  // Self-service single-session SSO revocation (#9951)
  SSO_SESSION_REVOKE: "perc.ui.profile.modern@Revoke",
  SSO_SESSION_CONFIRM:
    "perc.ui.profile.modern@Revoke this SSO session? Other sessions stay signed in.",
  SSO_SESSION_REVOKE_CONFIRM: "perc.ui.profile.modern@Confirm revoke",
  SSO_SESSION_REVOKED_SUCCESS:
    "perc.ui.profile.modern@SSO session revoked.",
  SSO_SESSION_ERROR:
    "perc.ui.profile.modern@Could not revoke this SSO session. Try again.",
} as const;
