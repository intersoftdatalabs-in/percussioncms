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

import { fallbackLabelFromKey, message } from "../i18n/message";

/**
 * Login-screen TMX message wrapper.
 *
 * <p>Reads {@code window.I18N.message} fresh on every call so that a freshly
 * loaded TMX bundle (from {@link ensureTmxLoaded}) is picked up on the next
 * render without stale closures. Falls back to the English text after
 * {@code @} via {@link fallbackLabelFromKey} when the bundle is missing or
 * echoes the catalog key.</p>
 */
export function t(key: string, args?: unknown[]): string {
  return message(key, args);
}

export const LOGIN_KEYS = {
  TITLE: "perc.ui.login.modern@Sign in",
  USERNAME: "perc.ui.login.modern@User name",
  PASSWORD: "perc.ui.login.modern@Password",
  LOCALE: "perc.ui.login.modern@Locale",
  SUBMIT: "perc.ui.login.modern@Login",
  FORGOT_USERNAME: "perc.ui.login.modern@Forgot username?",
  FORGOT_PASSWORD: "perc.ui.login.modern@Forgot password?",
  SSO_SIGN_IN_WITH: "perc.ui.login.modern@Sign in with",
  PASSKEY_SIGN_IN: "perc.ui.login.modern@Sign in with a passkey",
  PASSKEY_SIGNING_IN: "perc.ui.login.modern@Waiting for passkey…",
  PASSKEY_CANCELLED:
    "perc.ui.login.modern@Passkey sign-in was cancelled or did not complete. Try again or use your password.",
  PASSKEY_UNAVAILABLE:
    "perc.ui.login.modern@Passkey sign-in is not available right now. Use your password or another sign-in method.",
  PASSKEY_FAILED:
    "perc.ui.login.modern@Passkey sign-in failed. Try again or use your password or single sign-on.",
  PASSKEY_LOCKED:
    "perc.ui.login.modern@Too many failed sign-in attempts. Your account is temporarily locked. Try again later or use your password.",
  SSO_ONLY_NOTICE:
    "perc.ui.login.modern@This system uses single sign-on. Use one of the sign-in options above.",
  BREAK_GLASS_SIGN_IN:
    "perc.ui.login.modern@Local administrator sign-in (break-glass)",
  BREAK_GLASS_HINT:
    "perc.ui.login.modern@For administrators only, when single sign-on is unavailable.",
} as const;

export type LoginKey = (typeof LOGIN_KEYS)[keyof typeof LOGIN_KEYS];

export { fallbackLabelFromKey };