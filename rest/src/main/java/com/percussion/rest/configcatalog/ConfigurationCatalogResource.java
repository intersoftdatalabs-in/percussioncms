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

package com.percussion.rest.configcatalog;

import com.percussion.system.utils.PSSiteManageBean;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.ArraySchema;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.DefaultValue;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.PUT;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Context;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.core.UriInfo;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * Centralized configuration catalog (#9029): read browser (Slice 1) plus typed writes with
 * validation, audit, backup/rollback and restart indicators (Slice 2), the redacted JSON export
 * (Slice 3, #9068), Server/JVM domain ({@code server.properties} + {@code config.xml}), and the
 * discovered read-only domains (#9122: {@code log4j2.xml} + {@code perc-datasources} entries
 * carry {@code readOnly=true}; PUT/rollback on them is 405 and import changes are INVALID). Secret
 * values are always masked by the adaptor; this
 * resource never adds raw values. Read requires Admin or Designer role; Designer-only callers
 * see only DEVELOPER-visibility entries (ADMIN entries are filtered from lists and return 404 on
 * single-key reads, #9067); writes require Admin (403 otherwise, enforced in sitemanage).
 */
@PSSiteManageBean(value = "restConfigurationCatalogResource")
@Path("/configcatalog")
@XmlRootElement
@Tag(
    name = "Configuration Catalog",
    description =
        "Typed configuration catalog (Server/JVM domain, secrets always masked; Admin-only writes)")
public class ConfigurationCatalogResource {

  private static final int AUDIT_DEFAULT_LIMIT = 50;
  private static final int AUDIT_MAX_LIMIT = 200;

  private final IConfigurationCatalogAdaptor adaptor;

  /**
   * No-arg constructor for bean-discovery edge cases. Production uses {@link
   * #ConfigurationCatalogResource(IConfigurationCatalogAdaptor)}; handlers call {@link
   * #requireAdaptor()}.
   */
  public ConfigurationCatalogResource() {
    this.adaptor = null;
  }

  @Autowired
  public ConfigurationCatalogResource(IConfigurationCatalogAdaptor adaptor) {
    this.adaptor = adaptor;
  }

  @GET
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Search the configuration catalog",
      description =
          "Lists Server/JVM catalog entries (server.properties + config.xml plus discovered"
              + " read-only domains) filtered by free text, category, and source file, plus the"
              + " server-side browse filters modifiedOnly (true = only entries differing from the"
              + " shipped default), pendingRestart (true = only pending restart, false = only not"
              + " pending), readOnly (true = only read-only discovery entries, false = only"
              + " writable entries), visibility (ADMIN or DEVELOPER, case-insensitive), and"
              + " driftedOnly (true = only server.properties entries whose live in-memory value"
              + " differs from the value currently on disk, #9838; the entry's onDiskValue is"
              + " masked like currentValue), plus the #9908 facet filters secret/restartRequired"
              + " (tri-state booleans) and type (exact data type, case-insensitive). Invalid boolean or visibility values are 400. Secret"
              + " current values are always masked (********). Admin or Designer role required;"
              + " non-Admin Designer callers only receive DEVELOPER-visibility entries regardless"
              + " of the visibility filter.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(
                    array =
                        @ArraySchema(
                            schema = @Schema(implementation = ConfigurationCatalogEntry.class)))),
        @ApiResponse(
            responseCode = "400",
            description =
                "Invalid modifiedOnly/pendingRestart/readOnly/driftedOnly/secret/restartRequired"
                    + " boolean or visibility value"),
        @ApiResponse(responseCode = "403", description = "Admin or Designer role required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public List<ConfigurationCatalogEntry> listEntries(
      @QueryParam("q") String query,
      @QueryParam("category") String category,
      @QueryParam("sourceFile") String sourceFile,
      @Parameter(
              description =
                  "true = only entries modified from the shipped default; false/absent = all")
          @QueryParam("modifiedOnly")
          String modifiedOnly,
      @Parameter(
              description =
                  "true = only pending-restart entries; false = only entries not pending restart; absent = all")
          @QueryParam("pendingRestart")
          String pendingRestart,
      @Parameter(
              description =
                  "true = only read-only discovery entries; false = only writable entries; absent = all")
          @QueryParam("readOnly")
          String readOnly,
      @Parameter(description = "Primary visibility filter: ADMIN or DEVELOPER (case-insensitive)")
          @QueryParam("visibility")
          String visibility,
      @Parameter(
              description =
                  "true = only server.properties entries whose live in-memory value differs from"
                      + " the on-disk value (#9838); false/absent = all")
          @QueryParam("driftedOnly")
          String driftedOnly,
      @Parameter(
              description =
                  "Facet filter (#9908): true = only secret entries; false = only non-secret"
                      + " entries; absent = all")
          @QueryParam("secret")
          String secret,
      @Parameter(
              description =
                  "Facet filter (#9908): true = only restart-required entries; false = only"
                      + " entries that do not require restart; absent = all")
          @QueryParam("restartRequired")
          String restartRequired,
      @Parameter(
              description =
                  "Facet filter (#9908): exact data type (case-insensitive, e.g. boolean,"
                      + " integer, long, enum, list, path, string); absent/blank = all")
          @QueryParam("type")
          String type) {
    try {
      Boolean modifiedOnlyFlag = parseOptionalBoolean(modifiedOnly, "modifiedOnly");
      Boolean pendingRestartFlag = parseOptionalBoolean(pendingRestart, "pendingRestart");
      Boolean readOnlyFlag = parseOptionalBoolean(readOnly, "readOnly");
      Boolean driftedOnlyFlag = parseOptionalBoolean(driftedOnly, "driftedOnly");
      Boolean secretFlag = parseOptionalBoolean(secret, "secret");
      Boolean restartRequiredFlag = parseOptionalBoolean(restartRequired, "restartRequired");
      List<ConfigurationCatalogEntry> entries =
          requireAdaptor()
              .listEntries(
                  query,
                  category,
                  sourceFile,
                  modifiedOnlyFlag,
                  pendingRestartFlag,
                  readOnlyFlag,
                  visibility,
                  secretFlag,
                  restartRequiredFlag,
                  type);
      if (entries == null) {
        return List.of();
      }
      // Live-vs-on-disk drift filter (#9838): the adaptor stamps inMemoryDrift on every
      // server.properties entry; an unreadable/missing file leaves the flag absent (never
      // flagged), so driftedOnly can only narrow, never invent, drift.
      if (Boolean.TRUE.equals(driftedOnlyFlag)) {
        return entries.stream()
            .filter(e -> e != null && Boolean.TRUE.equals(e.getInMemoryDrift()))
            .toList();
      }
      return entries;
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Server-driven browse facets (#9482). The literal {@code facets} segment wins over the {@code
   * {key}} template (JAX-RS literal-over-template precedence; no catalog key is named {@code
   * facets}). Read requires Admin or Designer role; the adaptor applies the same visibility
   * filtering as the list endpoint, so a Designer-only caller's facets never reflect ADMIN-only
   * entries. Categories and source files are distinct visible values sorted case-insensitively;
   * summary counts (total, modifiedCount, pendingRestartCount, readOnlyCount, writableCount)
   * summarize the full visible catalog. {@code canEdit} reports the caller's write capability
   * (true for Admin, false for read-only Designer callers, #9653).
   */
  @GET
  @Path("/facets")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "List configuration catalog browse facets",
      description =
          "Returns the server-driven browse facets for the configuration catalog: distinct"
              + " visible categories and source files plus summary counts (total, modifiedCount,"
              + " pendingRestartCount, readOnlyCount, writableCount) over the entries visible to"
              + " the caller, plus canEdit (true when the caller is Admin and may write, false for"
              + " read-only Designer callers). Read requires Admin or Designer role;"
              + " Designer-only callers never see facets derived from ADMIN-visibility entries.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(schema = @Schema(implementation = ConfigurationCatalogFacets.class))),
        @ApiResponse(responseCode = "403", description = "Admin or Designer role required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ConfigurationCatalogFacets getFacets() {
    try {
      ConfigurationCatalogFacets facets = requireAdaptor().facets();
      if (facets == null) {
        facets = new ConfigurationCatalogFacets();
      }
      if (facets.getCategories() == null) {
        facets.setCategories(List.of());
      }
      if (facets.getSourceFiles() == null) {
        facets.setSourceFiles(List.of());
      }
      if (facets.getTypes() == null) {
        facets.setTypes(List.of());
      }
      return facets;
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Pending-restart cluster inspection (#9704, child of #9029). The literal {@code pending-restart}
   * segment wins over the {@code {key}} template (JAX-RS literal-over-template precedence; no
   * catalog key is named {@code pending-restart}). Read requires Admin or Designer role; the
   * adaptor applies the same visibility filtering as the list endpoint (a Designer-only caller
   * never receives records for ADMIN-visibility keys), while Admin callers also see orphaned
   * records whose key is no longer in the catalog. Metadata only — key, owning nodeId, changedBy,
   * changedAt — never a configuration or secret value.
   */
  @GET
  @Path("/pending-restart")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "List pending-restart catalog records with cluster node ownership",
      description =
          "Returns durable pending-restart records with their owning nodeId, actor (changedBy),"
              + " and ISO-8601 changedAt instant so operators can inspect which cluster node owns"
              + " each pending key (and spot orphaned entries left by a decommissioned node)."
              + " Metadata only — never a configuration or secret value. Read requires Admin or"
              + " Designer role; Designer-only callers never receive records for ADMIN-visibility"
              + " keys. Sorted by key.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(
                    array =
                        @ArraySchema(
                            schema =
                                @Schema(
                                    implementation =
                                        ConfigurationCatalogPendingRestartEntry.class)))),
        @ApiResponse(responseCode = "403", description = "Admin or Designer role required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public List<ConfigurationCatalogPendingRestartEntry> getPendingRestarts() {
    try {
      List<ConfigurationCatalogPendingRestartEntry> entries =
          requireAdaptor().pendingRestarts();
      return entries != null ? entries : List.of();
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Clear pending-restart records (#9704, child of #9029). Admin only: the adaptor runs the
   * fail-closed Admin check before the payload is inspected, so Designer callers always receive
   * 403. The request must supply exactly one selector — explicit {@code keys} or a {@code nodeId}
   * (clears every pending record owned by that node) — otherwise 400 with nothing cleared. Each
   * actually cleared record is audit-logged with action {@code CLEAR} (metadata only; no
   * configuration value is touched or audited).
   */
  @POST
  @Path("/pending-restart/clear")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Clear pending-restart records by explicit keys or owning nodeId",
      description =
          "Admin only. Clears durable pending-restart records selected by exactly one of: an"
              + " explicit list of catalog keys (keys) or an owning nodeId (all records recorded"
              + " by that node, e.g. orphaned entries from a decommissioned cluster node)."
              + " Supplying both or neither is 400 and clears nothing; blank/invalid keys or a"
              + " blank nodeId are 400. Clearing keys with no pending record is an idempotent"
              + " no-op. The sidecar is rewritten atomically and each actually cleared record is"
              + " audit-logged with action CLEAR (actor, key, source file, timestamp — metadata"
              + " only, never a configuration value). Non-Admin callers receive 403 before the"
              + " payload is inspected.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(
                    schema =
                        @Schema(
                            implementation =
                                ConfigurationCatalogPendingRestartClearResult.class))),
        @ApiResponse(
            responseCode = "400",
            description = "Invalid request (both/neither selector, blank key, or invalid key)"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Clear failed")
      })
  public ConfigurationCatalogPendingRestartClearResult clearPendingRestarts(
      ConfigurationCatalogPendingRestartClearRequest request) {
    try {
      ConfigurationCatalogPendingRestartClearResult result =
          requireAdaptor().clearPendingRestarts(request);
      if (result == null) {
        throw new WebApplicationException(
            "Configuration pending-restart clear returned no result",
            Response.Status.INTERNAL_SERVER_ERROR);
      }
      if (result.getClearedKeys() == null) {
        result.setClearedKeys(List.of());
      }
      if (result.getClearedEntries() == null) {
        result.setClearedEntries(List.of());
      }
      return result;
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /** Strict optional boolean query-param parser (#9482): blank/null = absent, else true/false. */
  private static Boolean parseOptionalBoolean(String raw, String name) {
    if (raw == null || raw.isBlank()) {
      return null;
    }
    String trimmed = raw.trim();
    if ("true".equalsIgnoreCase(trimmed)) {
      return Boolean.TRUE;
    }
    if ("false".equalsIgnoreCase(trimmed)) {
      return Boolean.FALSE;
    }
    throw new IllegalArgumentException(name + " must be true or false");
  }

  /**
   * Redacted export (#9068; browse-filter parity and multi-format rendering #9558). The literal
   * {@code export} segment wins over the {@code {key}} template (JAX-RS literal-over-template
   * precedence; no catalog key is named {@code export}). The adaptor applies exactly the same
   * filters as the list endpoint — {@code q}/{@code category}/{@code sourceFile} plus the
   * server-side browse filters {@code modifiedOnly}/{@code pendingRestart}/{@code readOnly}/
   * {@code visibility} (#9482) — together with read RBAC, visibility filtering, and secret
   * masking; this handler only renders the requested {@code format} and adds the download {@code
   * Content-Disposition} and {@code Cache-Control: no-store} headers. Following the audit-export
   * pattern, the adaptor (RBAC) runs before the format is normalized, so a non-privileged caller
   * always receives 403 rather than a 400 validation oracle; invalid booleans are parsed before
   * the adaptor call exactly as on the list endpoint.
   */
  @GET
  @Path("/export")
  @Produces({MediaType.APPLICATION_JSON, "text/csv", "text/plain"})
  @Operation(
      summary = "Export the redacted configuration catalog (JSON, CSV, or .properties)",
      description =
          "Downloads the redacted catalog for auditing / environment diffing in the requested"
              + " format (default json). format=json returns the envelope {schemaVersion,"
              + " exportedAt, entries}; format=csv returns an RFC 4180 table with"
              + " spreadsheet-formula neutralization; format=properties returns Java"
              + " .properties text (key=currentValue per line, fully escaped). Unknown formats"
              + " are 400. Honors every list filter identically — q, category, sourceFile,"
              + " modifiedOnly, pendingRestart, readOnly, visibility, and driftedOnly (#9838: only"
              + " server.properties entries whose in-memory value differs from disk) — and the same"
              + " Admin-or-Designer RBAC as the list endpoint; Designer-only callers receive only"
              + " DEVELOPER-visibility entries. Secret values are always masked (******** or null"
              + " / empty), never raw. Sets Content-Disposition: attachment with a fixed safe"
              + " filename and Cache-Control: no-store.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK (download in the requested format)",
            content = {
              @Content(
                  mediaType = MediaType.APPLICATION_JSON,
                  schema = @Schema(implementation = ConfigurationCatalogExport.class)),
              @Content(mediaType = "text/csv"),
              @Content(mediaType = "text/plain")
            }),
        @ApiResponse(
            responseCode = "400",
            description =
                "Invalid modifiedOnly/pendingRestart/readOnly/driftedOnly boolean, visibility"
                    + " value, or format"),
        @ApiResponse(responseCode = "403", description = "Admin or Designer role required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public Response exportEntries(
      @QueryParam("q") String query,
      @QueryParam("category") String category,
      @QueryParam("sourceFile") String sourceFile,
      @Parameter(
              description =
                  "true = only entries modified from the shipped default; false/absent = all")
          @QueryParam("modifiedOnly")
          String modifiedOnly,
      @Parameter(
              description =
                  "true = only pending-restart entries; false = only entries not pending restart; absent = all")
          @QueryParam("pendingRestart")
          String pendingRestart,
      @Parameter(
              description =
                  "true = only read-only discovery entries; false = only writable entries; absent = all")
          @QueryParam("readOnly")
          String readOnly,
      @Parameter(description = "Primary visibility filter: ADMIN or DEVELOPER (case-insensitive)")
          @QueryParam("visibility")
          String visibility,
      @Parameter(
              description =
                  "true = only server.properties entries whose live in-memory value differs from"
                      + " the on-disk value (#9838); false/absent = all")
          @QueryParam("driftedOnly")
          String driftedOnly,
      @Parameter(
              description =
                  "Facet filter (#9908): true = only secret entries; false = only non-secret"
                      + " entries; absent = all")
          @QueryParam("secret")
          String secret,
      @Parameter(
              description =
                  "Facet filter (#9908): true = only restart-required entries; false = only"
                      + " entries that do not require restart; absent = all")
          @QueryParam("restartRequired")
          String restartRequired,
      @Parameter(
              description =
                  "Facet filter (#9908): exact data type (case-insensitive, e.g. boolean,"
                      + " integer, long, enum, list, path, string); absent/blank = all")
          @QueryParam("type")
          String type,
      @Parameter(description = "Export format: json (default), csv, or properties")
          @QueryParam("format")
          String format) {
    try {
      Boolean modifiedOnlyFlag = parseOptionalBoolean(modifiedOnly, "modifiedOnly");
      Boolean pendingRestartFlag = parseOptionalBoolean(pendingRestart, "pendingRestart");
      Boolean readOnlyFlag = parseOptionalBoolean(readOnly, "readOnly");
      Boolean driftedOnlyFlag = parseOptionalBoolean(driftedOnly, "driftedOnly");
      Boolean secretFlag = parseOptionalBoolean(secret, "secret");
      Boolean restartRequiredFlag = parseOptionalBoolean(restartRequired, "restartRequired");
      ConfigurationCatalogExport export =
          requireAdaptor()
              .exportEntries(
                  query,
                  category,
                  sourceFile,
                  modifiedOnlyFlag,
                  pendingRestartFlag,
                  readOnlyFlag,
                  visibility,
                  secretFlag,
                  restartRequiredFlag,
                  type);
      if (export == null) {
        // Defensive: the adaptor contract is never-null, but an empty envelope beats a 500
        // for a stub/misconfigured bridge (mirrors the list endpoint's null-to-empty rule).
        export =
            new ConfigurationCatalogExport(
                ConfigurationCatalogExport.SCHEMA_VERSION,
                Instant.now().toString(),
                List.of());
      }
      if (export.getEntries() == null) {
        export.setEntries(List.of());
      }
      // Export filter parity (#9838): driftedOnly narrows the same way as on the list endpoint.
      if (Boolean.TRUE.equals(driftedOnlyFlag)) {
        export.setEntries(
            export.getEntries().stream()
                .filter(e -> e != null && Boolean.TRUE.equals(e.getInMemoryDrift()))
                .toList());
      }
      // Format validation runs after the adaptor (RBAC) call, mirroring /audit/export: a
      // non-privileged caller gets 403, never a 400 format oracle.
      String normalizedFormat = ConfigurationCatalogExportFormatter.normalizeFormat(format);
      if (ConfigurationCatalogExportFormatter.FORMAT_CSV.equals(normalizedFormat)) {
        return Response.ok(
                ConfigurationCatalogExportFormatter.toCsv(export.getEntries()), "text/csv")
            .header(
                "Content-Disposition",
                "attachment; filename=\"configuration-catalog-export.csv\"")
            .header("Cache-Control", "no-store")
            .build();
      }
      if (ConfigurationCatalogExportFormatter.FORMAT_PROPERTIES.equals(normalizedFormat)) {
        return Response.ok(
                ConfigurationCatalogExportFormatter.toProperties(export), "text/plain")
            .header(
                "Content-Disposition",
                "attachment; filename=\"configuration-catalog-export.properties\"")
            .header("Cache-Control", "no-store")
            .build();
      }
      return Response.ok(export)
          .header(
              "Content-Disposition",
              "attachment; filename=\"configuration-catalog-export.json\"")
          .header("Cache-Control", "no-store")
          .build();
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Redacted import with dry-run diff and explicit apply (#9120). The literal {@code import}
   * segment is a POST-only path and cannot collide with the {@code GET /{key}} or {@code POST
   * /{key}/rollback} templates. Admin only: the adaptor runs the fail-closed RBAC check before the
   * payload is parsed, so a non-Admin caller always receives 403. {@code dryRun} defaults to
   * {@code true} (preview only, no file writes); set {@code dryRun=false} to apply valid changes
   * after a timestamped backup. Secrets are never echoed: masked secret sentinels are skipped and
   * all row values are masked.
   */
  @POST
  @Path("/import")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Import a redacted configuration catalog JSON (dry-run diff, then apply)",
      description =
          "Admin only. Accepts a redacted export payload {schemaVersion, entries} plus dryRun"
              + " (default true) and an optional selectedKeys list (#9703). Every key is"
              + " validated against the catalog and diffed into"
              + " typed rows (key, sourceFile, currentValue, proposedValue, status,"
              + " restartRequired, validationError, selected). dryRun=true never modifies backing"
              + " files."
              + " dryRun=false rejects invalid payloads with 400 (nothing written), skips masked"
              + " secret sentinels so stored secrets are never overwritten, takes a timestamped"
              + " backup of each touched source file, applies atomically, audits masked changes,"
              + " and records restart-required keys as pending restart. With selectedKeys present"
              + " (including empty), only the selected keys are applied: unselected INVALID/"
              + " UNKNOWN_KEY rows are reported but do not block the apply, cross-key validation"
              + " runs against the combined post-import state (current values plus selected rows"
              + " only), and the result carries selectedCount/excludedCount. Absent selectedKeys"
              + " keeps the legacy all-or-nothing apply. Optimistic concurrency (#9905): dry-run"
              + " rows carry a per-key concurrencyToken; an apply may echo them as the optional"
              + " expectedTokens map to reject a stale preview with HTTP 409 (nothing written or"
              + " audit-logged), while omitting expectedTokens keeps the legacy unconditional"
              + " apply. Non-Admin callers get 403.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK (diff rows, or applied result when dryRun=false)",
            content =
                @Content(
                    schema = @Schema(implementation = ConfigurationCatalogImportResult.class))),
        @ApiResponse(responseCode = "400", description = "Invalid payload or invalid entries"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(
            responseCode = "409",
            description =
                "Stale expectedTokens on apply (#9905): a key changed since the preview; nothing"
                    + " written or audit-logged. Re-preview and retry explicitly"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Import failed")
      })
  public ConfigurationCatalogImportResult importCatalog(ConfigurationCatalogImportRequest request) {
    try {
      return normalizeImportResult(requireAdaptor().importEntries(request));
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Redacted {@code .properties} import (#9561). Same {@code /import} path and pipeline as the
   * JSON import above; the media type is the format signal — {@code Content-Type: text/plain}
   * with a raw {@code .properties} body (one {@code key=value} line per entry, as produced by a
   * {@code format=properties} export, #9558) instead of the JSON envelope. {@code dryRun} is a
   * query parameter on this mode (default {@code true}); the adaptor runs the fail-closed Admin
   * check before parsing, so non-Admin callers always receive 403 exactly as on the JSON path.
   * Malformed or oversized payloads are 400 and never modify a file.
   */
  @POST
  @Path("/import")
  @Consumes({MediaType.TEXT_PLAIN})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Import a redacted configuration catalog .properties text (dry-run, then apply)",
      description =
          "Admin only. Consumes a raw .properties payload (text/plain; key=value lines, comments"
              + " and blank lines ignored, backslash escapes per java.util.Properties) and feeds"
              + " the identical typed diff/validation pipeline as the JSON import: per-key rows"
              + " (key, sourceFile, currentValue, proposedValue, status, restartRequired,"
              + " validationError, selected), masked-secret skipping, and (only with dryRun=false)"
              + " backup,"
              + " atomic apply, masked audit, and pending-restart recording. dryRun is the"
              + " ?dryRun= query parameter and defaults to true. The optional ?selectedKeys="
              + " query parameter (#9703, repeatable; comma-separated values also accepted)"
              + " restricts a dryRun=false apply to exactly those keys — unselected INVALID/"
              + " UNKNOWN_KEY rows do not block it and cross-key validation uses the combined"
              + " post-import state (current values plus selected rows only); absent keeps the"
              + " legacy all-or-nothing apply. Optimistic concurrency (#9905) on this raw-text"
              + " mode: expectations are no longer accepted as ?expectedTokens=<key>:<token>"
              + " query parameters (removed — at bulk scale the query exceeds Jetty's 8192-byte"
              + " header limit with HTTP 431, and colon-containing keys cannot survive the"
              + " key:token split; legacy parameters are ignored and the apply is unconditional)."
              + " OCC-protected applies use the JSON-body endpoint POST /configcatalog/"
              + " import-properties, whose expectedTokens map rejects a stale preview with HTTP"
              + " 409 (nothing written or audit-logged). Duplicate keys, CR/LF/NUL in a"
              + " parsed key or value, malformed escapes, and oversized payloads are 400 with"
              + " nothing written. Non-Admin callers get 403 before parsing.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK (diff rows, or applied result when dryRun=false)",
            content =
                @Content(
                    schema = @Schema(implementation = ConfigurationCatalogImportResult.class))),
        @ApiResponse(responseCode = "400", description = "Invalid payload or invalid entries"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(
            responseCode = "409",
            description =
                "Stale expectedTokens on apply (#9905): a key changed since the preview; nothing"
                    + " written or audit-logged. Re-preview and retry explicitly"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Import failed")
      })
  public ConfigurationCatalogImportResult importCatalogProperties(
      @Parameter(
              description =
                  "true (default when absent) computes the diff without writing; false applies"
                      + " the valid changes after backup")
          @QueryParam("dryRun")
          String dryRun,
      @Parameter(
              description =
                  "Optional selective-apply keys (#9703): repeatable ?selectedKeys=key, with"
                      + " comma-separated values also accepted. Absent keeps the legacy"
                      + " all-or-nothing apply; present applies only those keys")
          @QueryParam("selectedKeys")
          List<String> selectedKeys,
      @Context UriInfo uriInfo,
      @Parameter(description = "Raw .properties payload (key=value lines)")
          String propertiesText) {
    try {
      // Strict string parsing (#9561 review): a Boolean-typed query parameter would let CXF
      // coerce garbage such as ?dryRun=tru to false via Boolean.valueOf and silently APPLY.
      // Only an explicit, valid false may enable writes; anything else malformed is 400 here,
      // before the adaptor (and any write) is reached.
      Boolean dryRunFlag = parseOptionalBoolean(dryRun, "dryRun");
      // No expectedTokens on this legacy raw-text mode (#9905 follow-up): the query-string form
      // was removed (Jetty 431 at bulk scale + colon-key misparsing). OCC-protected applies go
      // through the JSON-body endpoint below; a legacy ?expectedTokens= parameter is ignored.
      return normalizeImportResult(
          requireAdaptor()
              .importProperties(
                  propertiesText, dryRunFlag, flattenSelectedKeys(selectedKeys, uriInfo), null));
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Redacted CSV import (#9907). Same {@code /import} path and pipeline as the JSON and {@code
   * .properties} imports above; the media type is the format signal — {@code Content-Type:
   * text/csv} with a raw RFC 4180 body (header row plus one record per entry, as produced by a
   * {@code format=csv} export, #9558) instead of the JSON envelope. {@code dryRun} is a query
   * parameter on this mode (default {@code true}); the adaptor runs the fail-closed Admin check
   * before parsing, so non-Admin callers always receive 403 exactly as on the other paths.
   * Malformed or oversized payloads are 400 and never modify a file.
   */
  @POST
  @Path("/import")
  @Consumes({"text/csv"})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Import a redacted configuration catalog CSV text (dry-run, then apply)",
      description =
          "Admin only. Consumes a raw RFC 4180 CSV payload (text/csv; header row carrying key"
              + " and currentValue columns, one record per entry, as produced by a format=csv"
              + " export) and feeds the identical typed diff/validation pipeline as the JSON"
              + " import: per-key rows (key, sourceFile, currentValue, proposedValue, status,"
              + " restartRequired, validationError, selected), masked-secret skipping, and (only"
              + " with dryRun=false) backup, atomic apply, masked audit, and pending-restart"
              + " recording. dryRun is the ?dryRun= query parameter and defaults to true. The"
              + " optional ?selectedKeys= query parameter (#9703, repeatable; comma-separated"
              + " values also accepted) restricts a dryRun=false apply to exactly those keys —"
              + " unselected INVALID/UNKNOWN_KEY rows do not block it and cross-key validation"
              + " uses the combined post-import state (current values plus selected rows only);"
              + " absent keeps the legacy all-or-nothing apply. Spreadsheet formula-neutralization"
              + " markers emitted by the CSV export are reversed on import so exported values"
              + " round-trip. Duplicate keys, malformed quoting, wrong field counts, NUL,"
              + " missing header columns, and oversized payloads are 400 with nothing written;"
              + " line breaks inside quoted fields parse as ordinary CSV structure and are judged"
              + " by the same typed per-row validation as JSON. Non-Admin callers get 403 before"
              + " parsing.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK (diff rows, or applied result when dryRun=false)",
            content =
                @Content(
                    schema = @Schema(implementation = ConfigurationCatalogImportResult.class))),
        @ApiResponse(responseCode = "400", description = "Invalid payload or invalid entries"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Import failed")
      })
  public ConfigurationCatalogImportResult importCatalogCsv(
      @Parameter(
              description =
                  "true (default when absent) computes the diff without writing; false applies"
                      + " the valid changes after backup")
          @QueryParam("dryRun")
          String dryRun,
      @Parameter(
              description =
                  "Optional selective-apply keys (#9703): repeatable ?selectedKeys=key, with"
                      + " comma-separated values also accepted. Absent keeps the legacy"
                      + " all-or-nothing apply; present applies only those keys")
          @QueryParam("selectedKeys")
          List<String> selectedKeys,
      @Context UriInfo uriInfo,
      @Parameter(description = "Raw CSV payload (header row plus one record per entry)")
          String csvText) {
    try {
      // Strict string parsing (mirrors the .properties mode, #9561 review): only an explicit,
      // valid false may enable writes; anything else malformed is 400 here, before the adaptor
      // (and any write) is reached.
      Boolean dryRunFlag = parseOptionalBoolean(dryRun, "dryRun");
      // No expectedTokens on this legacy raw-text mode (#9905 follow-up): the query-string form
      // was removed for the .properties mode (Jetty 431 at bulk scale + colon-key misparsing)
      // and CSV mirrors it. OCC-protected applies go through the JSON-body endpoint below; a
      // legacy ?expectedTokens= parameter is ignored.
      return normalizeImportResult(
          requireAdaptor()
              .importCsv(csvText, dryRunFlag, flattenSelectedKeys(selectedKeys, uriInfo)));
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Redacted CSV import with the JSON-body contract (#9907, #9905 follow-up). Same CSV pipeline
   * as the raw-text {@code POST /import} mode above, but {@code csvText}, {@code dryRun},
   * {@code selectedKeys}, and {@code expectedTokens} all ride in the JSON request body:
   * optimistic-concurrency expectations in the URL query ({@code ?expectedTokens=<key>:<token>})
   * exceed Jetty's 8192-byte header limit at bulk scale (HTTP 431 before this resource is
   * reached) and misparse keys containing {@code :}, so the token map is a JSON object keyed by
   * the exact catalog key here (mirroring {@code /import-properties}). Admin only, fail-closed:
   * the adaptor runs the Admin check before the CSV text is parsed, exactly as on the raw-text
   * path (this method only extracts DTO fields — transport, never payload parsing). A null body
   * delegates a null text, which the adaptor rejects 400 after the RBAC check.
   */
  @POST
  @Path("/import-csv")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary =
          "Import a redacted configuration catalog CSV text via JSON body (dry-run, then apply)",
      description =
          "Admin only. Consumes a JSON body {csvText, dryRun, selectedKeys?, expectedTokens?}"
              + " and feeds the raw RFC 4180 CSV text through the identical typed diff/validation"
              + " pipeline as the JSON import: per-key rows (key, sourceFile, currentValue,"
              + " proposedValue, status, restartRequired, validationError, selected),"
              + " masked-secret skipping, and (only with dryRun=false) backup, atomic apply,"
              + " masked audit, and pending-restart recording. dryRun defaults to true; absent"
              + " selectedKeys keeps the legacy all-or-nothing apply. Optimistic concurrency"
              + " (#9905): the expectedTokens map (key -> preview concurrencyToken) rides in the"
              + " request BODY — never the URL — so a bulk apply of ~60 keys stays far below"
              + " Jetty's 8192-byte header limit and keys containing ':' (dynamic logger keys)"
              + " are carried verbatim; a stale expectation is HTTP 409 (nothing written or"
              + " audit-logged), while omitting the map keeps the legacy unconditional apply."
              + " Spreadsheet formula-neutralization markers emitted by the CSV export are"
              + " reversed on import so exported values round-trip. Duplicate keys, malformed"
              + " quoting, wrong field counts, NUL, missing header columns, and oversized"
              + " payloads are 400 with nothing written. Non-Admin callers get 403 before"
              + " parsing.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK (diff rows, or applied result when dryRun=false)",
            content =
                @Content(
                    schema = @Schema(implementation = ConfigurationCatalogImportResult.class))),
        @ApiResponse(responseCode = "400", description = "Invalid payload or invalid entries"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(
            responseCode = "409",
            description =
                "Stale expectedTokens on apply (#9905): a key changed since the preview; nothing"
                    + " written or audit-logged. Re-preview and retry explicitly"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Import failed")
      })
  public ConfigurationCatalogImportResult importCatalogCsvJson(
      ConfigurationCatalogCsvImportRequest request) {
    try {
      return normalizeImportResult(
          requireAdaptor()
              .importCsv(
                  request == null ? null : request.getCsvText(),
                  request == null ? null : request.getDryRun(),
                  request == null ? null : request.getSelectedKeys(),
                  request == null ? null : request.getExpectedTokens()));
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Flatten {@code ?selectedKeys=} values (#9703): repeated parameters are collected by CXF into
   * the list, and each value may itself be comma-separated ({@code ?selectedKeys=a,b}). Presence
   * is decided by {@link UriInfo#getQueryParameters()} when available, because CXF injects an
   * <em>empty list</em> (not {@code null}) for an absent {@code @QueryParam} collection — treating
   * that as an explicit empty selection would silently turn every legacy {@code .properties}
   * apply into a no-op (agy review #9703; proven live against the QA cell). Absent parameter
   * stays {@code null} (legacy all-or-nothing); present values are comma-split and trimmed here,
   * while blank/duplicate/absent-from-payload validation stays in the adaptor (400 there, after
   * the fail-closed Admin check). Direct unit-test calls pass a {@code null} {@link UriInfo} and
   * fall back to the list's own null-ness.
   *
   * <p>Explicit empty selection (#9941): repeated parameters cannot encode an empty list, so the
   * WebUI client sends `selectedKeys=[]` as one blank {@code ?selectedKeys=} occurrence. When
   * the flattened tokens are exactly that single blank token, decode it as an empty (non-null)
   * list — the adaptor's explicit selection of nothing (applies zero keys, {@code selectedCount}
   * 0) — instead of widening it to legacy all-or-nothing or rejecting it as a blank key. Any
   * other blank token (e.g. {@code ?selectedKeys=,bindPort}) stays in the list so the adaptor
   * still rejects it 400.
   */
  private static List<String> flattenSelectedKeys(List<String> selectedKeys, UriInfo uriInfo) {
    boolean present =
        uriInfo != null
            ? uriInfo.getQueryParameters().containsKey("selectedKeys")
            : selectedKeys != null;
    if (!present) {
      return null;
    }
    if (selectedKeys == null) {
      return List.of();
    }
    List<String> flattened = new java.util.ArrayList<>();
    for (String value : selectedKeys) {
      if (value == null) {
        flattened.add(null);
        continue;
      }
      for (String token : value.split(",", -1)) {
        flattened.add(token.trim());
      }
    }
    // Explicit-empty sentinel (#9941): sole blank token == ?selectedKeys= with no selection.
    if (flattened.size() == 1 && flattened.get(0) != null && flattened.get(0).isEmpty()) {
      return List.of();
    }
    return flattened;
  }

  /**
   * Redacted {@code .properties} import with the JSON-body contract (#9561, #9905 follow-up).
   * Same {@code .properties} pipeline as the raw-text {@code POST /import} mode above, but {@code
   * propertiesText}, {@code dryRun}, {@code selectedKeys}, and {@code expectedTokens} all ride in
   * the JSON request body: optimistic-concurrency expectations in the URL query ({@code
   * ?expectedTokens=<key>:<token>}) exceed Jetty's 8192-byte header limit at bulk scale (HTTP
   * 431 before this resource is reached) and misparse keys containing {@code :}, so the token map
   * is a JSON object keyed by the exact catalog key here. Admin only, fail-closed: the adaptor
   * runs the Admin check before the properties text is parsed, exactly as on the raw-text path
   * (this method only extracts DTO fields — transport, never payload parsing). A null body
   * delegates a null text, which the adaptor rejects 400 after the RBAC check.
   */
  @POST
  @Path("/import-properties")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary =
          "Import a redacted configuration catalog .properties text via JSON body (dry-run, then apply)",
      description =
          "Admin only. Consumes a JSON body {propertiesText, dryRun, selectedKeys?,"
              + " expectedTokens?} and feeds the raw .properties text through the identical typed"
              + " diff/validation pipeline as the JSON import: per-key rows (key, sourceFile,"
              + " currentValue, proposedValue, status, restartRequired, validationError,"
              + " selected), masked-secret skipping, and (only with dryRun=false) backup, atomic"
              + " apply, masked audit, and pending-restart recording. dryRun defaults to true;"
              + " absent selectedKeys keeps the legacy all-or-nothing apply. Optimistic"
              + " concurrency (#9905): the expectedTokens map (key -> preview concurrencyToken)"
              + " rides in the request BODY — never the URL — so a bulk apply of ~60 keys stays"
              + " far below Jetty's 8192-byte header limit and keys containing ':' (dynamic"
              + " logger keys) are carried verbatim; a stale expectation is HTTP 409 (nothing"
              + " written or audit-logged), while omitting the map keeps the legacy unconditional"
              + " apply. Duplicate keys, CR/LF/NUL in a parsed key or value, malformed escapes,"
              + " and oversized payloads are 400 with nothing written. Non-Admin callers get 403"
              + " before parsing.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK (diff rows, or applied result when dryRun=false)",
            content =
                @Content(
                    schema = @Schema(implementation = ConfigurationCatalogImportResult.class))),
        @ApiResponse(responseCode = "400", description = "Invalid payload or invalid entries"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(
            responseCode = "409",
            description =
                "Stale expectedTokens on apply (#9905): a key changed since the preview; nothing"
                    + " written or audit-logged. Re-preview and retry explicitly"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Import failed")
      })
  public ConfigurationCatalogImportResult importCatalogPropertiesJson(
      ConfigurationCatalogPropertiesImportRequest request) {
    try {
      return normalizeImportResult(
          requireAdaptor()
              .importProperties(
                  request == null ? null : request.getPropertiesText(),
                  request == null ? null : request.getDryRun(),
                  request == null ? null : request.getSelectedKeys(),
                  request == null ? null : request.getExpectedTokens()));
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /** Null-result guard plus null-collection normalization shared by all import modes (#9561). */
  private static ConfigurationCatalogImportResult normalizeImportResult(
      ConfigurationCatalogImportResult result) {
    if (result == null) {
      throw new WebApplicationException(
          "Configuration import returned no result", Response.Status.INTERNAL_SERVER_ERROR);
    }
    if (result.getRows() == null) {
      result.setRows(List.of());
    }
    if (result.getRestartRequiredKeys() == null) {
      result.setRestartRequiredKeys(List.of());
    }
    if (result.getBackupFileNames() == null) {
      result.setBackupFileNames(List.of());
    }
    if (result.getExcludedCount() == null) {
      result.setExcludedCount(0);
    }
    if (result.getSelectedCount() == null) {
      result.setSelectedCount(result.getRows().size());
    }
    return result;
  }

  /**
   * Persistent configuration change audit history (#9190). The literal {@code audit} segment wins
   * over the {@code {key}} template (JAX-RS literal-over-template precedence; no catalog key is
   * named {@code audit}). Admin only: the adaptor runs the fail-closed Admin check before any
   * read or date parsing, so non-Admin callers always receive 403. Filters are optional: exact
   * {@code key}, case-insensitive {@code actor}, case-insensitive {@code sourceFile}, optional
   * {@code action} ({@code UPDATE}/{@code IMPORT}/{@code ROLLBACK}/{@code RESET}; unknown values
   * are 400, #9269; RESET added #9481), and inclusive ISO-8601 instant bounds {@code since}/
   * {@code until} (invalid instants are 400).
   * Results are newest first; {@code offset}/{@code limit} paginate the filtered set with the
   * server-clamped limit reported back in the page. Old/new values are always secret-masked.
   */
  @GET
  @Path("/audit")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "List persistent configuration change audit history (masked)",
      description =
          "Admin only. Returns a page of durable configuration change audit records (key,"
              + " action UPDATE/IMPORT/ROLLBACK/RESET/CLEAR, actor, timestamp, sourceFile, masked old/new"
              + " values, restartRequired, backupFileName), newest first. Supports optional"
              + " filters: key (exact), actor (case-insensitive), sourceFile (case-insensitive),"
              + " action (UPDATE, IMPORT, ROLLBACK, RESET, or CLEAR, case-insensitive; unknown values are"
              + " 400), since and until (inclusive ISO-8601 instants; invalid bounds are 400), and"
              + " offset/limit pagination (non-negative offset; limit defaults to 50 and is"
              + " clamped to 200). Secret values are always masked (******** or <unset>), never"
              + " raw. Non-Admin callers receive 403 before any read; unknown keys simply match"
              + " no rows.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(
                    schema = @Schema(implementation = ConfigurationCatalogAuditPage.class))),
        @ApiResponse(
            responseCode = "400",
            description = "Invalid action, or invalid since/until ISO-8601 instant"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ConfigurationCatalogAuditPage getAudit(
      @Parameter(description = "Exact catalog key filter") @QueryParam("key") String key,
      @Parameter(description = "Actor (user name) filter, case-insensitive")
          @QueryParam("actor")
          String actor,
      @Parameter(description = "Source file filter, case-insensitive")
          @QueryParam("sourceFile")
          String sourceFile,
      @Parameter(
              description =
                  "Action filter: UPDATE, IMPORT, ROLLBACK, RESET, or CLEAR (case-insensitive; unknown values are 400)")
          @QueryParam("action")
          String action,
      @Parameter(description = "Inclusive lower bound (ISO-8601 instant)") @QueryParam("since")
          String since,
      @Parameter(description = "Inclusive upper bound (ISO-8601 instant)") @QueryParam("until")
          String until,
      @Parameter(description = "Zero-based offset") @QueryParam("offset") @DefaultValue("0")
          int offset,
      @Parameter(description = "Page size (default 50, server-clamped to max 200)")
          @QueryParam("limit")
          @DefaultValue("50")
          int limit) {
    try {
      int safeOffset = Math.max(0, offset);
      int safeLimit = limit <= 0 ? AUDIT_DEFAULT_LIMIT : Math.min(limit, AUDIT_MAX_LIMIT);
      ConfigurationCatalogAuditPage page =
          requireAdaptor()
              .auditEntries(key, actor, sourceFile, action, since, until, safeOffset, safeLimit);
      if (page == null) {
        return new ConfigurationCatalogAuditPage(List.of(), 0, safeOffset, safeLimit);
      }
      if (page.getEntries() == null) {
        page.setEntries(List.of());
      }
      if (page.getOffset() < 0) {
        page.setOffset(0);
      }
      if (page.getLimit() <= 0) {
        page.setLimit(safeLimit);
      } else if (page.getLimit() > AUDIT_MAX_LIMIT) {
        page.setLimit(AUDIT_MAX_LIMIT);
      }
      return page;
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Audit retention health snapshot (#9839). The literal {@code audit/stats} segments win over the
   * {@code {key}} template (JAX-RS literal-over-template precedence). Admin only: the adaptor runs
   * the fail-closed Admin check before any store read, so non-Admin callers always receive 403.
   * Returns counts and timestamps only (retained count, effective limits, oldest/newest retained
   * timestamps, rotated-archive count, lifetime pruned count) — never record values.
   */
  @GET
  @Path("/audit/stats")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Audit retention health snapshot (counts and timestamps only)",
      description =
          "Admin only. Returns the retention health of the durable configuration change audit"
              + " history: retained count, effective limits (maxEntries, maxAgeDays,"
              + " rotatedMaxEntries), oldest/newest retained timestamps, rotated-archive count,"
              + " lifetime pruned count, and whether pruning has occurred. Counts and timestamps"
              + " only — no audit record values are returned. Non-Admin callers receive 403"
              + " before any read.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(
                    schema = @Schema(implementation = ConfigurationCatalogAuditStats.class))),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ConfigurationCatalogAuditStats getAuditStats() {
    try {
      ConfigurationCatalogAuditStats stats = requireAdaptor().auditStats();
      return stats != null ? stats : new ConfigurationCatalogAuditStats();
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Redacted audit-history export (#9269). The literal {@code audit/export} segments win over the
   * {@code {key}} template (JAX-RS literal-over-template precedence). Admin only: the adaptor runs
   * the fail-closed Admin check (and action/date validation) before this handler formats anything,
   * so non-Admin callers always receive 403 and no export body. Exports every record matching the
   * same filters as {@link #getAudit} (no pagination), secret-masked, as a CSV download
   * ({@code format=csv}, RFC 4180 with spreadsheet-formula neutralization) or a JSON array ({@code
   * format=json}, the default). Sets {@code Content-Disposition: attachment} and {@code
   * Cache-Control: no-store}.
   */
  @GET
  @Path("/audit/export")
  @Operation(
      summary = "Export the redacted configuration change audit history (CSV or JSON)",
      description =
          "Admin only. Downloads every durable audit record matching the active filters (key,"
              + " actor, sourceFile, action UPDATE/IMPORT/ROLLBACK/RESET/CLEAR, since, until), newest first,"
              + " with secret-masked old/new values only. format=csv (RFC 4180, formula-injection"
              + " safe) or format=json (default; unknown formats are 400). Unknown actions and"
              + " invalid since/until instants are 400. Sets Content-Disposition: attachment and"
              + " Cache-Control: no-store.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK (CSV or JSON download)",
            content = {
              @Content(mediaType = MediaType.APPLICATION_JSON),
              @Content(mediaType = "text/csv")
            }),
        @ApiResponse(
            responseCode = "400",
            description = "Invalid format, action, or since/until ISO-8601 instant"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public Response exportAudit(
      @Parameter(description = "Exact catalog key filter") @QueryParam("key") String key,
      @Parameter(description = "Actor (user name) filter, case-insensitive")
          @QueryParam("actor")
          String actor,
      @Parameter(description = "Source file filter, case-insensitive")
          @QueryParam("sourceFile")
          String sourceFile,
      @Parameter(
              description =
                  "Action filter: UPDATE, IMPORT, ROLLBACK, RESET, or CLEAR (case-insensitive; unknown values are 400)")
          @QueryParam("action")
          String action,
      @Parameter(description = "Inclusive lower bound (ISO-8601 instant)") @QueryParam("since")
          String since,
      @Parameter(description = "Inclusive upper bound (ISO-8601 instant)") @QueryParam("until")
          String until,
      @Parameter(description = "Export format: csv or json (default json)")
          @QueryParam("format")
          String format) {
    try {
      // RBAC and filter validation run in the adaptor before the format is normalized, so a
      // non-Admin caller always receives 403 (fail-closed) rather than a 400 validation oracle.
      List<ConfigurationCatalogAuditEntry> entries =
          requireAdaptor().exportAuditEntries(key, actor, sourceFile, action, since, until);
      if (entries == null) {
        entries = List.of();
      }
      String normalizedFormat = ConfigurationCatalogAuditExport.normalizeFormat(format);
      if ("csv".equals(normalizedFormat)) {
        return Response.ok(
                ConfigurationCatalogAuditExport.toCsv(entries), "text/csv")
            .header(
                "Content-Disposition",
                "attachment; filename=\"configuration-catalog-audit-export.csv\"")
            .header("Cache-Control", "no-store")
            .build();
      }
      return Response.ok(
              ConfigurationCatalogAuditExport.toJson(entries), MediaType.APPLICATION_JSON)
          .header(
              "Content-Disposition",
              "attachment; filename=\"configuration-catalog-audit-export.json\"")
          .header("Cache-Control", "no-store")
          .build();
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @GET
  @Path("/{key}")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Inspect one configuration catalog entry",
      description =
          "Returns one catalog entry by exact key (e.g. bindPort or auth.mail.password)."
              + " Secret values are always masked. Unknown keys are 404; ADMIN-visibility keys"
              + " are also 404 for non-Admin Designer callers.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(schema = @Schema(implementation = ConfigurationCatalogEntry.class))),
        @ApiResponse(responseCode = "403", description = "Admin or Designer role required"),
        @ApiResponse(responseCode = "404", description = "Configuration key not in the catalog"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ConfigurationCatalogEntry getEntry(@PathParam("key") String key) {
    try {
      ConfigurationCatalogEntry entry = requireAdaptor().findEntryByKey(key);
      if (entry == null) {
        throw new WebApplicationException("Configuration key not found", 404);
      }
      return entry;
    } catch (WebApplicationException e) {
      throw e;
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  @PUT
  @Path("/{key}")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Update one configuration value (typed write)",
      description =
          "Admin only. Validates the value against the catalog data type/rules before any file"
              + " write (invalid values are 400 and nothing is persisted), backs up the prior"
              + " file, writes atomically, audits the masked diff, and flags restart-required"
              + " keys pendingRestart=true in the response. For secret keys a blank value or"
              + " ******** keeps the stored secret. Secrets are never returned raw."
              + " Optimistic concurrency (#9794): echo the entry's concurrencyToken as"
              + " expectedCurrentValue (non-secret entries also accept the exact current value)"
              + " to guard against stale read-then-write lost updates between administrators —"
              + " a stale expectation is 409 with the masked current server state in the message,"
              + " and neither the backing file nor the audit log is touched. Omitting"
              + " expectedCurrentValue keeps the legacy unconditional update.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(schema = @Schema(implementation = ConfigurationCatalogEntry.class))),
        @ApiResponse(responseCode = "400", description = "Invalid typed value (nothing written)"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Configuration key not in the catalog"),
        @ApiResponse(
            responseCode = "405",
            description = "Configuration key is read-only (log4j2.xml / perc-datasources); nothing written"),
        @ApiResponse(
            responseCode = "409",
            description =
                "Stale expectedCurrentValue (#9794): the value changed since it was read; nothing"
                    + " written or audit-logged. Reload the latest entry and retry explicitly"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Write failed (backup restored)")
      })
  public ConfigurationCatalogEntry updateEntry(
      @PathParam("key") String key, ConfigurationValueUpdate body) {
    try {
      if (body == null) {
        throw new IllegalArgumentException("body is required");
      }
      // 409 (#9794) reaches the caller unchanged: the adaptor throws it as a
      // WebApplicationException, rethrown verbatim by the catch below.
      ConfigurationCatalogEntry updated =
          requireAdaptor().updateValue(key, body.getValue(), body.getExpectedCurrentValue());
      if (updated == null) {
        throw new WebApplicationException("Configuration key not found", 404);
      }
      return updated;
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Timestamped backup history with masked key-level diffs (#9121). Admin only (stricter than the
   * Admin-or-Designer read endpoints — snapshots can reveal past non-secret values): the adaptor
   * runs the Admin check before any key lookup, so non-Admins always receive 403. Each entry
   * carries the backup's {@code backupId} and timestamp plus the masked diff relative to rolling
   * back to it ({@code currentValue} before, {@code backupValue} after).
   */
  @GET
  @Path("/{key}/history")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "List timestamped backup history (masked diffs) for a configuration key",
      description =
          "Admin only. Returns every managed backup of the source file backing the key,"
              + " newest first, each with its backupId, ISO-8601 timestamp, and the masked"
              + " key-level diff relative to rolling back to that snapshot (currentValue = live"
              + " value before, backupValue = value stored in the backup). Secret values are"
              + " always masked (******** or null), never raw. Read-only domain keys have no"
              + " managed backups and return an empty list. Unknown keys are 404.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(
                    array =
                        @ArraySchema(
                            schema =
                                @Schema(
                                    implementation = ConfigurationCatalogHistoryEntry.class)))),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Configuration key not in the catalog"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public List<ConfigurationCatalogHistoryEntry> getHistory(@PathParam("key") String key) {
    try {
      List<ConfigurationCatalogHistoryEntry> history = requireAdaptor().history(key);
      if (history == null) {
        throw new WebApplicationException("Configuration key not found", 404);
      }
      return history;
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * File-wide rollback preview (#9702). Admin only (stricter than reads — the diff reveals past
   * non-secret values of sibling keys in the same source file): the adaptor runs the fail-closed
   * Admin check before any key or backup lookup, so non-Admins always receive 403. Returns every
   * catalog key in the source file whose live value differs from the selected snapshot (the
   * requested key plus siblings a restore would revert), secret-masked, so the UI can show an
   * affected-keys confirmation before any write. Computing the diff writes nothing.
   */
  @GET
  @Path("/{key}/history/diff")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Preview the file-wide affected-keys diff of a rollback (masked)",
      description =
          "Admin only. Returns every catalog key sharing the key's source file whose live value"
              + " differs from the selected backup snapshot — the requested key and any sibling"
              + " keys a file restore would revert — with masked current/backup values, the"
              + " resolved backupId, changedCount, and siblingChangedCount. The optional"
              + " backupId query parameter selects a specific snapshot from"
              + " GET /configcatalog/{key}/history; omitted/blank previews the latest backup."
              + " Malformed backupIds (path traversal, separators, unrelated file names) are"
              + " 400; well-formed but unknown backupIds and keys with no backup are 404."
              + " Secret values are always masked (******** or null), never raw. Computing the"
              + " diff never modifies a backing file.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(
                    schema = @Schema(implementation = ConfigurationCatalogRollbackDiff.class))),
        @ApiResponse(responseCode = "400", description = "Invalid backupId"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Unknown key or no such backup"),
        @ApiResponse(
            responseCode = "405",
            description = "Configuration key is read-only (log4j2.xml / perc-datasources)"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ConfigurationCatalogRollbackDiff getRollbackDiff(
      @PathParam("key") String key, @QueryParam("backupId") String backupId) {
    try {
      ConfigurationCatalogRollbackDiff diff = requireAdaptor().rollbackDiff(key, backupId);
      if (diff == null) {
        throw new WebApplicationException("Configuration key not found", 404);
      }
      if (diff.getRows() == null) {
        diff.setRows(List.of());
      }
      if (diff.getChangedCount() == null) {
        diff.setChangedCount(diff.getRows().size());
      }
      if (diff.getSiblingChangedCount() == null) {
        diff.setSiblingChangedCount(0);
      }
      return diff;
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Backup-versus-backup comparison (#9796). Admin only (stricter than reads — the diff reveals
   * past non-secret sibling values): the adaptor runs the fail-closed Admin check before any key
   * or backup lookup, so non-Admins always receive 403. Returns every catalog key in the source
   * file whose value differs between the two named snapshots (neither side is the live value),
   * secret-masked. Computing the comparison writes nothing.
   */
  @GET
  @Path("/{key}/history/compare")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Compare two backup snapshots of a configuration key's source file (masked)",
      description =
          "Admin only. Returns every catalog key sharing the key's source file whose value"
              + " differs between the fromBackupId and toBackupId snapshots — neither snapshot is"
              + " compared against the live file — with masked from/to values, both resolved"
              + " backupIds and timestamps, and changedCount. Both backupId query parameters are"
              + " required (blank is 400) and select snapshots from GET"
              + " /configcatalog/{key}/history; comparing a snapshot against itself yields zero"
              + " rows. Malformed backupIds (path traversal, separators, unrelated file names)"
              + " are 400; well-formed but unknown backupIds are 404. Secret values are always"
              + " masked (******** or null), never raw. Computing the comparison never modifies a"
              + " backing file.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(
                    schema = @Schema(implementation = ConfigurationCatalogBackupCompare.class))),
        @ApiResponse(responseCode = "400", description = "Missing or invalid backupId"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Unknown key or no such backup"),
        @ApiResponse(
            responseCode = "405",
            description = "Configuration key is read-only (log4j2.xml / perc-datasources)"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public ConfigurationCatalogBackupCompare compareBackups(
      @PathParam("key") String key,
      @QueryParam("fromBackupId") String fromBackupId,
      @QueryParam("toBackupId") String toBackupId) {
    try {
      ConfigurationCatalogBackupCompare compare =
          requireAdaptor().compareBackups(key, fromBackupId, toBackupId);
      if (compare == null) {
        throw new WebApplicationException("Configuration key not found", 404);
      }
      if (compare.getRows() == null) {
        compare.setRows(List.of());
      }
      if (compare.getChangedCount() == null) {
        compare.setChangedCount(compare.getRows().size());
      }
      return compare;
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Redacted export of one backup snapshot (#9796). Admin only (stricter than reads — the snapshot
   * reveals past non-secret sibling values): the adaptor runs the fail-closed Admin check before
   * any key or backup lookup, so non-Admins always receive 403. This handler only renders the
   * requested {@code format} (JSON envelope by default, or the catalog-export CSV/properties text)
   * and adds the download {@code Content-Disposition} and {@code Cache-Control: no-store} headers,
   * mirroring {@link #exportEntries}; format validation runs after the adaptor (RBAC) call so a
   * non-privileged caller always receives 403 rather than a 400 validation oracle. Exporting a
   * snapshot writes nothing, so an operator can archive a redacted snapshot before retention
   * pruning drops it.
   */
  @GET
  @Path("/{key}/history/{backupId}/export")
  @Produces({MediaType.APPLICATION_JSON, "text/csv", "text/plain"})
  @Operation(
      summary = "Export one backup snapshot, redacted (JSON, CSV, or .properties)",
      description =
          "Admin only. Downloads every writable catalog key in the key's source file as stored in"
              + " the named backup snapshot (a backupId from GET /configcatalog/{key}/history),"
              + " secret-masked exactly like the live catalog export. format=json (default)"
              + " returns the snapshot envelope {schemaVersion, exportedAt, key, sourceFile,"
              + " backupId, timestamp, entries}; format=csv returns the RFC 4180 table;"
              + " format=properties returns Java .properties text (key=snapshotValue per line)."
              + " Unknown formats are 400. Malformed backupIds (path traversal, separators,"
              + " unrelated file names) are 400; well-formed but unknown backupIds are 404."
              + " Secret values are always masked (******** or null / empty), never raw. Sets"
              + " Content-Disposition: attachment with a backup-derived filename and"
              + " Cache-Control: no-store.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK (download in the requested format)",
            content = {
              @Content(
                  mediaType = MediaType.APPLICATION_JSON,
                  schema = @Schema(implementation = ConfigurationCatalogBackupExport.class)),
              @Content(mediaType = "text/csv"),
              @Content(mediaType = "text/plain")
            }),
        @ApiResponse(responseCode = "400", description = "Invalid backupId or format"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Unknown key or no such backup"),
        @ApiResponse(
            responseCode = "405",
            description = "Configuration key is read-only (log4j2.xml / perc-datasources)"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Error")
      })
  public Response exportBackup(
      @PathParam("key") String key,
      @PathParam("backupId") String backupId,
      @Parameter(description = "Export format: json (default), csv, or properties")
          @QueryParam("format")
          String format) {
    try {
      ConfigurationCatalogBackupExport export = requireAdaptor().exportBackup(key, backupId);
      if (export == null) {
        throw new WebApplicationException("Configuration key not found", 404);
      }
      if (export.getEntries() == null) {
        export.setEntries(List.of());
      }
      // Format validation runs after the adaptor (RBAC) call, mirroring /export: a
      // non-privileged caller gets 403, never a 400 format oracle.
      String normalizedFormat = ConfigurationCatalogExportFormatter.normalizeFormat(format);
      String filenameBase =
          "configuration-catalog-backup-" + sanitizeBackupFileName(export.getBackupId());
      if (ConfigurationCatalogExportFormatter.FORMAT_CSV.equals(normalizedFormat)) {
        return Response.ok(
                ConfigurationCatalogExportFormatter.toCsv(export.getEntries()), "text/csv")
            .header("Content-Disposition", "attachment; filename=\"" + filenameBase + ".csv\"")
            .header("Cache-Control", "no-store")
            .build();
      }
      if (ConfigurationCatalogExportFormatter.FORMAT_PROPERTIES.equals(normalizedFormat)) {
        ConfigurationCatalogExport view =
            new ConfigurationCatalogExport(
                export.getSchemaVersion() != null
                    ? export.getSchemaVersion()
                    : ConfigurationCatalogExport.SCHEMA_VERSION,
                export.getExportedAt(),
                export.getEntries());
        return Response.ok(ConfigurationCatalogExportFormatter.toProperties(view), "text/plain")
            .header(
                "Content-Disposition",
                "attachment; filename=\"" + filenameBase + ".properties\"")
            .header("Cache-Control", "no-store")
            .build();
      }
      return Response.ok(export)
          .header("Content-Disposition", "attachment; filename=\"" + filenameBase + ".json\"")
          .header("Cache-Control", "no-store")
          .build();
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Backup-derived download filename stem (#9796): keep only the filename-safe characters a
   * managed backupId can carry, replacing anything else — the adaptor has already validated the
   * resolved backupId strictly inside the managed backup directory, so this is defense in depth
   * for the {@code Content-Disposition} header value.
   */
  private static String sanitizeBackupFileName(String backupId) {
    if (backupId == null || backupId.isBlank()) {
      return "snapshot";
    }
    StringBuilder sb = new StringBuilder(backupId.length());
    for (int i = 0; i < backupId.length(); i++) {
      char c = backupId.charAt(i);
      boolean safe =
          (c >= 'a' && c <= 'z')
              || (c >= 'A' && c <= 'Z')
              || (c >= '0' && c <= '9')
              || c == '.'
              || c == '-'
              || c == '_';
      sb.append(safe ? c : '-');
    }
    String sanitized = sb.toString();
    return sanitized.isBlank() ? "snapshot" : sanitized;
  }

  @POST
  @Path("/{key}/rollback")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Roll back a configuration key's source file to a backup snapshot",
      description =
          "Admin only. Restores one timestamped backup of the source file backing the key"
              + " (the pre-rollback file is backed up first, so a rollback can be undone),"
              + " audits the masked diff, and returns the entry after rollback. The optional"
              + " backupId query parameter selects a specific snapshot from"
              + " GET /configcatalog/{key}/history; omitted/blank restores the latest backup"
              + " (the #9062 behavior). Malformed backupIds (path traversal, separators,"
              + " unrelated file names) are 400; well-formed but unknown backupIds and keys"
              + " with no backup are 404. Optimistic concurrency (#9905): the optional"
              + " expectedCurrentValue query parameter accepts the entry's opaque"
              + " concurrencyToken (or the exact current value for non-secret keys); a stale"
              + " expectation is HTTP 409 with the masked current state and nothing is backed"
              + " up, restored, or audit-logged. Omitting it keeps the legacy unconditional"
              + " rollback.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(schema = @Schema(implementation = ConfigurationCatalogEntry.class))),
        @ApiResponse(responseCode = "400", description = "Invalid backupId (nothing restored)"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Unknown key or no such backup"),
        @ApiResponse(
            responseCode = "405",
            description = "Configuration key is read-only (log4j2.xml / perc-datasources)"),
        @ApiResponse(
            responseCode = "409",
            description =
                "Stale expectedCurrentValue (#9905): the value changed since it was read; nothing"
                    + " backed up, restored, or audit-logged. Reload the latest entry and retry"
                    + " explicitly"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Rollback failed")
      })
  public ConfigurationCatalogEntry rollbackEntry(
      @PathParam("key") String key,
      @QueryParam("backupId") String backupId,
      @Parameter(
              description =
                  "Optional optimistic-concurrency expectation (#9905): the entry's opaque"
                      + " concurrencyToken (or the exact current value for non-secret keys);"
                      + " stale is HTTP 409 with nothing restored. Omit for legacy unconditional"
                      + " rollback")
          @QueryParam("expectedCurrentValue")
          String expectedCurrentValue) {
    try {
      ConfigurationCatalogEntry rolledBack =
          requireAdaptor().rollback(key, backupId, expectedCurrentValue);
      if (rolledBack == null) {
        throw new WebApplicationException("Configuration key not found", 404);
      }
      return rolledBack;
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Bulk reset-to-default with dry-run preview and explicit apply (#9655, child of #9029). Admin
   * only: the adaptor runs the fail-closed Admin check before the payload is inspected, so
   * non-Admin callers always receive 403. {@code dryRun} defaults to {@code true} (preview only,
   * no file writes) and returns one current-to-default diff row per requested key; {@code
   * dryRun=false} rejects any request with an unknown, read-only, or cross-key-invalid row with
   * 400 (nothing written), otherwise backs up each touched source file, writes the defaults
   * atomically, audits each reset key with action {@code RESET} and masked values, and flags
   * restart-required keys pending-restart.
   */
  @POST
  @Path("/reset-bulk")
  @Consumes({MediaType.APPLICATION_JSON})
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Bulk reset configuration keys to their shipped defaults (preview, then apply)",
      description =
          "Admin only. Accepts an explicit list of keys plus dryRun (default true). dryRun=true"
              + " returns one current-to-default diff row per key (key, sourceFile, currentValue,"
              + " defaultValue, status CHANGED/UNCHANGED/UNKNOWN_KEY/READ_ONLY/INVALID,"
              + " restartRequired, validationError) and never modifies any backing file. Unknown"
              + " keys, read-only discovery keys, and cross-key-invalid resets are reported per"
              + " row. dryRun=false rejects any payload with a blocking row with 400 (nothing"
              + " written); otherwise backs up each touched source file, writes the defaults"
              + " atomically (null defaults remove the key), audits every reset with action RESET"
              + " and masked values, and records restart-required keys pending restart. Secret"
              + " values are never returned raw. Optimistic concurrency (#9905): dry-run rows"
              + " carry a per-key concurrencyToken; an apply may echo them as the optional"
              + " expectedTokens map to reject a stale preview with HTTP 409 (nothing written or"
              + " audit-logged), while omitting expectedTokens keeps the legacy unconditional"
              + " apply. Non-Admin callers get 403 before the payload is"
              + " parsed.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK (diff rows, or applied result when dryRun=false)",
            content =
                @Content(
                    schema =
                        @Schema(implementation = ConfigurationCatalogBulkResetResult.class))),
        @ApiResponse(
            responseCode = "400",
            description = "Invalid payload, blank/duplicate key, or blocked apply"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(
            responseCode = "409",
            description =
                "Stale expectedTokens on apply (#9905): a key changed since the preview; nothing"
                    + " written or audit-logged. Re-preview and retry explicitly"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Bulk reset failed")
      })
  public ConfigurationCatalogBulkResetResult resetBulkEntries(
      ConfigurationCatalogBulkResetRequest request) {
    try {
      return normalizeBulkResetResult(requireAdaptor().resetEntries(request));
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /** Null-result guard plus null-collection normalization shared by bulk reset responses. */
  private static ConfigurationCatalogBulkResetResult normalizeBulkResetResult(
      ConfigurationCatalogBulkResetResult result) {
    if (result == null) {
      throw new WebApplicationException(
          "Configuration bulk reset returned no result",
          Response.Status.INTERNAL_SERVER_ERROR);
    }
    if (result.getRows() == null) {
      result.setRows(List.of());
    }
    if (result.getRestartRequiredKeys() == null) {
      result.setRestartRequiredKeys(List.of());
    }
    if (result.getBackupFileNames() == null) {
      result.setBackupFileNames(List.of());
    }
    return result;
  }

  /**
   * One-click reset to the shipped catalog default (#9481). Admin only: the adaptor runs the
   * fail-closed Admin check before any key lookup, so non-Admins always receive 403. The prior
   * source file is backed up first (so a reset can be undone by rolling back), the default is
   * written atomically (keys with no shipped default are removed, never written as the literal
   * {@code "null"}), the change is audit-logged with action {@code RESET} and masked values, and
   * restart-required keys are flagged pendingRestart in the response.
   */
  @POST
  @Path("/{key}/reset")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Reset a configuration key to its shipped catalog default",
      description =
          "Admin only. Backs up the prior source file first (so the reset can be undone by"
              + " rolling back), writes the shipped default atomically, audits the masked diff"
              + " with action RESET, and flags restart-required keys pendingRestart=true in the"
              + " response. Keys with no shipped default (null) are removed from the source file"
              + " so the consumer default applies — the literal \"null\" is never written."
              + " Cross-key guards reject a reset that would produce an invalid pair (400,"
              + " nothing written). Optimistic concurrency (#9905): the optional"
              + " expectedCurrentValue query parameter accepts the entry's opaque"
              + " concurrencyToken (or the exact current value for non-secret keys); a stale"
              + " expectation is HTTP 409 with the masked current state and nothing is backed"
              + " up, written, or audit-logged. Omitting it keeps the legacy unconditional reset."
              + " Secrets are never returned raw.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(schema = @Schema(implementation = ConfigurationCatalogEntry.class))),
        @ApiResponse(responseCode = "400", description = "Reset would violate a cross-key rule"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Configuration key not in the catalog"),
        @ApiResponse(
            responseCode = "405",
            description = "Configuration key is read-only (log4j2.xml / perc-datasources)"),
        @ApiResponse(
            responseCode = "409",
            description =
                "Stale expectedCurrentValue (#9905): the value changed since it was read; nothing"
                    + " backed up, written, or audit-logged. Reload the latest entry and retry"
                    + " explicitly"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Reset failed (backup restored)")
      })
  public ConfigurationCatalogEntry resetEntry(
      @PathParam("key") String key,
      @Parameter(
              description =
                  "Optional optimistic-concurrency expectation (#9905): the entry's opaque"
                      + " concurrencyToken (or the exact current value for non-secret keys);"
                      + " stale is HTTP 409 with nothing written. Omit for legacy unconditional"
                      + " reset")
          @QueryParam("expectedCurrentValue")
          String expectedCurrentValue) {
    try {
      ConfigurationCatalogEntry reset = requireAdaptor().resetToDefault(key, expectedCurrentValue);
      if (reset == null) {
        throw new WebApplicationException("Configuration key not found", 404);
      }
      return reset;
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  /**
   * Explicitly clear (unset) a stored secret (#9797). Admin only: the adaptor runs the fail-closed
   * Admin check before any key lookup, so non-Admins always receive 403. This is the only path
   * that removes a secret — blank/masked typed writes keep the stored secret. Restricted to
   * secret entries that allow an empty value: a non-secret key or a required (non-nullable)
   * secret is 400 with nothing written. The prior file is backed up first (undo via rollback),
   * the removal is audit-logged as {@code CLEAR_SECRET} with masked values, and restart-required
   * keys are flagged pendingRestart in the response. Clearing an unconfigured secret is a no-op.
   */
  @POST
  @Path("/{key}/clear-secret")
  @Produces({MediaType.APPLICATION_JSON})
  @Operation(
      summary = "Explicitly clear (unset) a stored secret configuration value",
      description =
          "Admin only. Removes the stored secret for a nullable secret key (allowEmpty=true) —"
              + " the only way to unset an optional secret, since blank or ******** typed writes"
              + " keep the stored secret. Backs up the prior source file first (so the clear can"
              + " be undone by rolling back), removes the key, audits the masked removal with"
              + " action CLEAR_SECRET (******** to <unset>), and flags restart-required keys"
              + " pendingRestart=true. Non-secret keys and required (non-nullable) secrets are"
              + " 400 with nothing written; read-only keys are 405. Clearing an unconfigured"
              + " secret is an idempotent no-op. Optimistic concurrency (#9905): the optional"
              + " expectedCurrentValue query parameter accepts the entry's opaque"
              + " concurrencyToken (the raw secret and the ******** mask never match); a stale"
              + " expectation is HTTP 409 with the masked current state and nothing is backed up,"
              + " written, or audit-logged. Omitting it keeps the legacy unconditional clear."
              + " Secrets are never returned raw.",
      responses = {
        @ApiResponse(
            responseCode = "200",
            description = "OK",
            content =
                @Content(schema = @Schema(implementation = ConfigurationCatalogEntry.class))),
        @ApiResponse(
            responseCode = "400",
            description = "Not a secret entry, or a required secret that cannot be cleared"),
        @ApiResponse(responseCode = "403", description = "Admin role required"),
        @ApiResponse(responseCode = "404", description = "Configuration key not in the catalog"),
        @ApiResponse(
            responseCode = "405",
            description = "Configuration key is read-only (log4j2.xml / perc-datasources)"),
        @ApiResponse(
            responseCode = "409",
            description =
                "Stale expectedCurrentValue (#9905): the secret changed since it was read;"
                    + " nothing backed up, written, or audit-logged. Reload the latest entry and"
                    + " retry explicitly"),
        @ApiResponse(responseCode = "503", description = "Adaptor not configured"),
        @ApiResponse(responseCode = "500", description = "Clear failed (backup restored)")
      })
  public ConfigurationCatalogEntry clearSecretEntry(
      @PathParam("key") String key,
      @Parameter(
              description =
                  "Optional optimistic-concurrency expectation (#9905): the entry's opaque"
                      + " concurrencyToken; stale is HTTP 409 with nothing written. Omit for"
                      + " legacy unconditional clear")
          @QueryParam("expectedCurrentValue")
          String expectedCurrentValue) {
    try {
      ConfigurationCatalogEntry cleared = requireAdaptor().clearSecret(key, expectedCurrentValue);
      if (cleared == null) {
        throw new WebApplicationException("Configuration key not found", 404);
      }
      return cleared;
    } catch (WebApplicationException e) {
      throw e;
    } catch (IllegalArgumentException e) {
      throw new WebApplicationException(e.getMessage(), 400);
    } catch (Exception e) {
      throw new WebApplicationException(e, 500);
    }
  }

  private IConfigurationCatalogAdaptor requireAdaptor() {
    if (adaptor == null) {
      throw new WebApplicationException(
          "Configuration catalog adaptor not configured", Response.Status.SERVICE_UNAVAILABLE);
    }
    return adaptor;
  }
}
