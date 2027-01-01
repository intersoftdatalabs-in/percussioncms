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
 * Secret-free snapshot of SSO IdP configuration storage for readiness evaluation (#9798).
 *
 * <p>The system layer cannot depend on the sitemanage IdP adaptor, so the sitemanage adaptor
 * projects its storage mode onto this input: whether provider configurations live in the shared
 * database, whether the one-time legacy JSON import has been recorded, whether a legacy registry
 * file actually exists and still needs migration, and how many providers exist ({@code -1} when
 * unknown). Provider ids, endpoints, certificates, and secrets never cross this boundary.
 *
 * @param databaseBacked true when provider configurations persist in the shared database ({@code
 *     PSX_SSO_IDP_CONFIG}); false for the legacy node-local JSON registry
 * @param legacyImportRecorded true when the one-time legacy JSON import marker is recorded
 * @param legacyMigrationRequired true when a legacy registry exists on this node but its import
 *     has not been recorded yet (fresh installations without the legacy file need no migration)
 * @param providerCount stored provider count, or {@code -1} when unknown
 */
public record PSSsoIdpConfigReadinessInput(
    boolean databaseBacked,
    boolean legacyImportRecorded,
    boolean legacyMigrationRequired,
    int providerCount) {}
