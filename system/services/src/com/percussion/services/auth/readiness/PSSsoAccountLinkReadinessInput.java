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
package com.percussion.services.auth.readiness;

/**
 * Secret-free snapshot of SSO account-link storage for readiness evaluation (#9706).
 *
 * <p>The system layer cannot depend on the sitemanage account-link service, so the sitemanage
 * adaptor projects its storage mode onto this input: whether links live in the shared database,
 * whether the one-time legacy JSON import has been recorded, and how many links exist ({@code -1}
 * when unknown). Provider ids, subjects, and user names never cross this boundary.
 *
 * @param databaseBacked true when links persist in the shared database ({@code
 *     PSX_SSO_ACCOUNT_LINK}); false for the legacy node-local JSON registry
 * @param legacyImportRecorded true when the one-time legacy JSON import marker is recorded
 * @param linkCount stored link count, or {@code -1} when unknown
 */
public record PSSsoAccountLinkReadinessInput(
    boolean databaseBacked, boolean legacyImportRecorded, int linkCount) {}
