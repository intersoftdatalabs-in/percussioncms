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
package com.percussion.rx.services.deployer;

import com.percussion.deployer.client.IPSDeployConstants;
import com.percussion.deployer.objectstore.PSDependency;
import com.percussion.deployer.objectstore.PSDependencyTreeContext;
import com.percussion.deployer.objectstore.PSDeployableElement;
import com.percussion.deployer.objectstore.PSExportDescriptor;
import com.percussion.deployer.server.IPSJobHandle;
import com.percussion.deployer.server.PSDependencyDef;
import com.percussion.deployer.server.PSDependencyManager;
import com.percussion.deployer.server.PSDeploymentHandler;
import com.percussion.error.PSDeployException;
import com.percussion.security.PSSecurityToken;
import com.percussion.server.PSRequest;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.PSGuidManagerLocator;
import com.percussion.services.guidmgr.data.PSGuid;
import java.io.File;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

/**
 * Authors new {@code .ppkg} package archives from selected CMS design objects (#8549).
 *
 * <p>Lists deployable design-object types and instances through the deployment dependency manager,
 * resolves the dependency tree for a selection, and builds a {@link PSExportDescriptor} that is run
 * through the deployment export job. Dependency resolution and archive creation are injectable for
 * unit tests.
 */
public class PSPackageBuilder {

  /** Maximum number of design objects accepted in one package selection. */
  public static final int MAX_SELECTION_OBJECTS = 200;

  /** Maximum number of entries returned in a dependency preview. */
  public static final int MAX_PREVIEW_ENTRIES = 1000;

  /** Maximum nesting depth walked for a dependency preview. */
  static final int MAX_PREVIEW_DEPTH = 64;

  /** Maximum dependency node visits during one preview walk (guards shared-graph expansion). */
  static final int MAX_PREVIEW_VISITS = 5000;

  /** Maximum request JSON body size accepted by the REST endpoints (characters). */
  public static final int MAX_REQUEST_CHARS = 2 * 1024 * 1024;

  static final int MAX_NAME_LENGTH = 200;
  static final int MAX_PUBLISHER_LENGTH = 200;
  static final int MAX_VERSION_LENGTH = 50;
  static final int MAX_DESCRIPTION_LENGTH = 4000;
  static final int MAX_TYPE_LENGTH = 100;
  static final int MAX_OBJECT_ID_LENGTH = 300;

  private static final Pattern PACKAGE_NAME_PATTERN =
      Pattern.compile("[A-Za-z0-9][A-Za-z0-9._-]*");

  private static final Pattern VERSION_PATTERN =
      Pattern.compile("(\\d+(\\.\\d+){0,2})|(\\d+\\.\\d+\\.\\d+[.-][A-Za-z0-9._-]+)");

  private static final String DEFAULT_VERSION = "1.0.0";

  /** Windows reserved device basenames; unusable as archive filenames even with an extension. */
  private static final Set<String> WINDOWS_RESERVED_DEVICE_NAMES =
      Set.of(
          "CON", "PRN", "AUX", "NUL",
          "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9",
          "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9");

  private static final ObjectMapper MAPPER = JsonMapper.builder().build();

  private static final Logger log = LogManager.getLogger(PSPackageBuilder.class);

  /** Runs the deployment export job and returns the generated archive file. */
  @FunctionalInterface
  public interface ExportJobRunner {
    /**
     * Exports the supplied descriptor.
     *
     * @param descriptor the package export descriptor, never {@code null}.
     * @return the generated archive file, never {@code null}.
     * @throws Exception if the export job fails.
     */
    File run(PSExportDescriptor descriptor) throws Exception;
  }

  /** Server-side catalog seam for dependency discovery and resolution. */
  public interface Catalog {
    /**
     * Lists deployable design-object types.
     *
     * @return the types, never {@code null}.
     * @throws Exception if cataloging fails.
     */
    List<PSPackageBuilderObjectType> listTypes() throws Exception;

    /**
     * Returns whether the supplied type is a deployable design-object type.
     *
     * @param objectType the dependency object type, never blank.
     * @return {@code true} when the type can be selected in the builder.
     * @throws Exception if the definition lookup fails.
     */
    boolean isDeployableType(String objectType) throws Exception;

    /**
     * Lists existing design objects of the supplied deployable type.
     *
     * @param request the active request, may be {@code null}.
     * @param objectType the dependency object type, never blank.
     * @return the pickable objects, never {@code null}.
     * @throws Exception if cataloging fails.
     */
    List<PSPackageBuilderObject> listObjects(PSRequest request, String objectType)
        throws Exception;

    /**
     * Resolves one selected design object into a deployable element.
     *
     * @param request the active request, may be {@code null}.
     * @param objectType the dependency object type, never blank.
     * @param objectId the dependency id, never blank.
     * @return the deployable element, or {@code null} when not found.
     * @throws Exception if resolution fails.
     */
    PSDeployableElement resolveDeployableElement(
        PSRequest request, String objectType, String objectId) throws Exception;

    /**
     * Populates the child dependency tree on the supplied deployable elements.
     *
     * @param request the active request, may be {@code null}.
     * @param elements the selected deployable elements, never {@code null}.
     * @throws Exception if dependency resolution fails.
     */
    void populateDependencies(PSRequest request, List<PSDeployableElement> elements)
        throws Exception;
  }

  /** Signals that a builder request failed validation (mapped to HTTP 400). */
  public static final class PSPackageBuilderValidationException extends Exception {
    private static final long serialVersionUID = 1L;

    /**
     * Creates a validation error.
     *
     * @param message the operator-readable message.
     */
    public PSPackageBuilderValidationException(String message) {
      super(message);
    }
  }

  /** Signals that a requested design-object type is unknown (mapped to HTTP 404). */
  public static final class PSPackageBuilderNotFoundException extends Exception {
    private static final long serialVersionUID = 1L;

    /**
     * Creates a not-found error.
     *
     * @param message the operator-readable message.
     */
    public PSPackageBuilderNotFoundException(String message) {
      super(message);
    }
  }

  /** Signals that dependency resolution or export failed (mapped to HTTP 500). */
  public static final class PSPackageBuilderException extends Exception {
    private static final long serialVersionUID = 1L;

    /**
     * Creates a builder failure.
     *
     * @param message the detail message.
     */
    public PSPackageBuilderException(String message) {
      super(message);
    }

    /**
     * Creates a builder failure with a cause.
     *
     * @param message the detail message.
     * @param cause the underlying cause, may be {@code null}.
     */
    public PSPackageBuilderException(String message, Throwable cause) {
      super(message, cause);
    }
  }

  /** One selected design object (type + dependency id). */
  public static final class Selection {
    private final String type;
    private final String id;

    /**
     * Creates a selection.
     *
     * @param type the dependency object type.
     * @param id the dependency id.
     */
    public Selection(String type, String id) {
      this.type = type;
      this.id = id;
    }

    /**
     * Returns the dependency object type.
     *
     * @return the type.
     */
    public String getType() {
      return type;
    }

    /**
     * Returns the dependency id.
     *
     * @return the dependency id.
     */
    public String getId() {
      return id;
    }
  }

  /** Package metadata plus selected design objects for a build request. */
  public static final class BuildSpec {
    private final String name;
    private final String publisher;
    private final String version;
    private final String description;
    private final List<Selection> objects;

    /**
     * Creates a build specification.
     *
     * @param name the package name.
     * @param publisher the publisher name, may be blank.
     * @param version the package version, may be blank to default to {@code 1.0.0}.
     * @param description the package description, may be blank.
     * @param objects the selected design objects, may be {@code null} or empty.
     */
    public BuildSpec(
        String name, String publisher, String version, String description, List<Selection> objects) {
      this.name = name;
      this.publisher = publisher;
      this.version = version;
      this.description = description;
      this.objects = objects == null ? new ArrayList<>() : new ArrayList<>(objects);
    }

    /**
     * Returns the package name.
     *
     * @return the name.
     */
    public String getName() {
      return name;
    }

    /**
     * Returns the publisher name.
     *
     * @return the publisher.
     */
    public String getPublisher() {
      return publisher;
    }

    /**
     * Returns the package version.
     *
     * @return the version.
     */
    public String getVersion() {
      return version;
    }

    /**
     * Returns the package description.
     *
     * @return the description.
     */
    public String getDescription() {
      return description;
    }

    /**
     * Returns the selected design objects.
     *
     * @return the selections, never {@code null}.
     */
    public List<Selection> getObjects() {
      return objects;
    }
  }

  private final Catalog catalog;
  private final ExportJobRunner exportJobRunner;

  /** Production builder backed by the deployment dependency manager and export job. */
  public PSPackageBuilder() {
    this(new ServerCatalog(), PSPackageExport::runExportJob);
  }

  /**
   * Creates a builder with injectable collaborators (package-private for tests).
   *
   * @param catalog the dependency catalog.
   * @param exportJobRunner the export job runner.
   */
  PSPackageBuilder(Catalog catalog, ExportJobRunner exportJobRunner) {
    if (catalog == null) {
      throw new IllegalArgumentException("catalog may not be null");
    }
    if (exportJobRunner == null) {
      throw new IllegalArgumentException("exportJobRunner may not be null");
    }
    this.catalog = catalog;
    this.exportJobRunner = exportJobRunner;
  }

  /**
   * Lists deployable design-object types selectable in the Package Builder.
   *
   * @return the types, never {@code null}.
   * @throws PSPackageBuilderException if the catalog lookup fails.
   */
  public List<PSPackageBuilderObjectType> listTypes() throws PSPackageBuilderException {
    try {
      List<PSPackageBuilderObjectType> types = catalog.listTypes();
      return types == null ? new ArrayList<>() : types;
    } catch (Exception e) {
      throw new PSPackageBuilderException(
          "Failed to list design object types: "
              + StringUtils.defaultString(e.getLocalizedMessage(), e.getClass().getSimpleName()),
          e);
    }
  }

  /**
   * Lists existing design objects of the supplied deployable type.
   *
   * @param request the active request, may be {@code null} for test seams.
   * @param objectType the dependency object type, may not be blank.
   * @return the pickable objects, never {@code null}.
   * @throws PSPackageBuilderValidationException when the type is blank.
   * @throws PSPackageBuilderNotFoundException when the type is unknown or not deployable.
   * @throws PSPackageBuilderException when cataloging fails.
   */
  public List<PSPackageBuilderObject> listObjects(PSRequest request, String objectType)
      throws PSPackageBuilderValidationException,
          PSPackageBuilderNotFoundException,
          PSPackageBuilderException {
    String type = StringUtils.trimToEmpty(objectType);
    validateToken("design object type", type, MAX_TYPE_LENGTH);
    boolean deployable;
    try {
      deployable = catalog.isDeployableType(type);
    } catch (Exception e) {
      throw new PSPackageBuilderException(
          "Failed to inspect design object type "
              + type
              + ": "
              + StringUtils.defaultString(e.getLocalizedMessage(), e.getClass().getSimpleName()),
          e);
    }
    if (!deployable) {
      throw new PSPackageBuilderNotFoundException("Unknown design object type: " + type);
    }
    try {
      List<PSPackageBuilderObject> objects = catalog.listObjects(request, type);
      return objects == null ? new ArrayList<>() : objects;
    } catch (Exception e) {
      throw new PSPackageBuilderException(
          "Failed to list design objects for type "
              + type
              + ": "
              + StringUtils.defaultString(e.getLocalizedMessage(), e.getClass().getSimpleName()),
          e);
    }
  }

  /**
   * Resolves the dependency tree for the supplied selection without writing an archive.
   *
   * @param request the active request, may be {@code null} for test seams.
   * @param selections the selected design objects, may not be empty.
   * @return the dependency preview, never {@code null}.
   * @throws PSPackageBuilderValidationException when the selection is invalid.
   * @throws PSPackageBuilderException when dependency resolution fails.
   */
  public PSPackageBuilderDependencyPreview previewDependencies(
      PSRequest request, List<Selection> selections)
      throws PSPackageBuilderValidationException, PSPackageBuilderException {
    List<Selection> normalized = normalizeSelections(selections);
    List<PSPackageBuilderObject> requested = new ArrayList<>();
    List<PSPackageBuilderObject> missing = new ArrayList<>();
    List<String> warnings = new ArrayList<>();
    List<PSDeployableElement> elements = new ArrayList<>();
    for (Selection selection : normalized) {
      PSDeployableElement element = resolve(request, selection, warnings);
      if (element == null) {
        PSPackageBuilderObject miss =
            new PSPackageBuilderObject(
                selection.getType(), selection.getType(), selection.getId(), selection.getId());
        missing.add(miss);
        requested.add(miss);
        // mkd-code-review[paths.hardcoded_sep]: display label separator between type and id, not an OS path (#8549).
        addWarning(warnings, "Design object not found: " + selection.getType() + "/" + selection.getId());
      } else {
        includeSelectedElement(element);
        elements.add(element);
        requested.add(
            new PSPackageBuilderObject(
                element.getObjectType(),
                element.getObjectTypeName(),
                element.getDependencyId(),
                element.getDisplayName()));
      }
    }
    if (!elements.isEmpty()) {
      try {
        catalog.populateDependencies(request, elements);
      } catch (Exception e) {
        throw new PSPackageBuilderException(
            "Failed to resolve package dependencies: "
                + StringUtils.defaultString(e.getLocalizedMessage(), e.getClass().getSimpleName()),
            e);
      }
    }
    List<PSPackageBuilderDependency> resolved =
        flattenDependencies(elements, warnings);
    PSPackageBuilderDependencyPreview preview = new PSPackageBuilderDependencyPreview();
    preview.setRequested(requested);
    preview.setResolved(resolved);
    preview.setMissing(missing);
    preview.setWarnings(warnings);
    return preview;
  }

  /**
   * Builds and exports a new {@code .ppkg} archive from the supplied metadata and design objects.
   *
   * @param request the active request, may be {@code null} for test seams.
   * @param spec the package metadata and selection, may not be {@code null}.
   * @return the export result with archive file and safe download filename, never {@code null}.
   * @throws PSPackageBuilderValidationException when metadata or selection is invalid.
   * @throws PSPackageBuilderException when dependency resolution or export fails.
   */
  public PSPackageExport.ExportResult buildPackage(PSRequest request, BuildSpec spec)
      throws PSPackageBuilderValidationException, PSPackageBuilderException {
    if (spec == null) {
      throw new PSPackageBuilderValidationException("A package build request is required.");
    }
    String name = validateMetadata(spec);
    List<Selection> normalized = normalizeSelections(spec.getObjects());
    List<PSDeployableElement> elements = new ArrayList<>();
    List<String> missing = new ArrayList<>();
    List<String> warnings = new ArrayList<>();
    for (Selection selection : normalized) {
      PSDeployableElement element = resolve(request, selection, warnings);
      if (element == null) {
        // mkd-code-review[paths.hardcoded_sep]: error label separator between type and id, not an OS path (#8549).
        missing.add(selection.getType() + "/" + selection.getId());
      } else {
        includeSelectedElement(element);
        elements.add(element);
      }
    }
    if (!missing.isEmpty()) {
      throw new PSPackageBuilderValidationException(
          "Selected design objects were not found: " + summarizeMissing(missing));
    }
    try {
      catalog.populateDependencies(request, elements);
    } catch (SecurityException e) {
      throw e;
    } catch (Exception e) {
      throw new PSPackageBuilderException(
          "Failed to resolve package dependencies: "
              + StringUtils.defaultString(e.getLocalizedMessage(), e.getClass().getSimpleName()),
          e);
    }
    PSExportDescriptor descriptor = createDescriptor(spec, name, elements);
    File archive;
    try {
      archive = exportJobRunner.run(descriptor);
    } catch (PSPackageBuilderException e) {
      throw e;
    } catch (Exception e) {
      throw new PSPackageBuilderException(
          "Failed to build package "
              + name
              + ": "
              + StringUtils.defaultString(e.getLocalizedMessage(), e.getClass().getSimpleName()),
          e);
    }
    if (archive == null || !archive.isFile() || archive.length() == 0) {
      throw new PSPackageBuilderException("Package export produced no archive for " + name);
    }
    return new PSPackageExport.ExportResult(PSPackageExport.exportFilename(name), archive);
  }

  /**
   * Serializes builder responses as JSON with exact string fields.
   *
   * <p>Using Jackson directly avoids the Jettison provider coercing numeric-looking dependency ids
   * (for example GUID long ids) into JSON numbers, which would exceed JavaScript's safe integer
   * range in the browser.
   *
   * @param value the response payload, never {@code null}.
   * @return the JSON text, never {@code null}.
   */
  static String toJson(Object value) {
    return MAPPER.writeValueAsString(value);
  }

  /**
   * Parses a resolve-dependencies request body ({@code {"objects":[{"type":..,"id":..}]}}).
   *
   * @param json the request body, may not be blank.
   * @return the selections, never {@code null}.
   * @throws PSPackageBuilderValidationException when the body is missing or malformed.
   */
  public static List<Selection> parseSelectionsRequest(String json)
      throws PSPackageBuilderValidationException {
    Map<String, Object> root = parseJsonObject(json);
    return parseSelectionsNode(root.get("objects"));
  }

  /**
   * Parses a build-package request body ({@code name/publisher/version/description/objects}).
   *
   * @param json the request body, may not be blank.
   * @return the build specification, never {@code null}.
   * @throws PSPackageBuilderValidationException when the body is missing or malformed.
   */
  public static BuildSpec parseBuildRequest(String json)
      throws PSPackageBuilderValidationException {
    Map<String, Object> root = parseJsonObject(json);
    String name = readString(root, "name");
    String publisher = readString(root, "publisher");
    String version = readString(root, "version");
    String description = readString(root, "description");
    List<Selection> objects = parseSelectionsNode(root.get("objects"));
    return new BuildSpec(name, publisher, version, description, objects);
  }

  private static Map<String, Object> parseJsonObject(String json)
      throws PSPackageBuilderValidationException {
    if (StringUtils.isBlank(json)) {
      throw new PSPackageBuilderValidationException("A package builder request body is required.");
    }
    Object parsed;
    try {
      parsed = MAPPER.readValue(json, Object.class);
    } catch (RuntimeException e) {
      throw new PSPackageBuilderValidationException("Package builder request is not valid JSON.");
    }
    if (!(parsed instanceof Map<?, ?> raw)) {
      throw new PSPackageBuilderValidationException(
          "Package builder request must be a JSON object.");
    }
    Map<String, Object> out = new LinkedHashMap<>();
    raw.forEach((key, value) -> out.put(String.valueOf(key), value));
    return out;
  }

  private static String readString(Map<String, Object> map, String field)
      throws PSPackageBuilderValidationException {
    Object value = map.get(field);
    if (value == null) {
      return "";
    }
    if (!(value instanceof String text)) {
      throw new PSPackageBuilderValidationException(
          "Field '" + field + "' must be a string.");
    }
    return text;
  }

  private static List<Selection> parseSelectionsNode(Object raw)
      throws PSPackageBuilderValidationException {
    if (raw == null) {
      return new ArrayList<>();
    }
    if (!(raw instanceof List<?> list)) {
      throw new PSPackageBuilderValidationException("Field 'objects' must be an array.");
    }
    List<Selection> out = new ArrayList<>();
    for (Object item : list) {
      if (!(item instanceof Map<?, ?> rawMap)) {
        throw new PSPackageBuilderValidationException(
            "Each selected design object must be an object with type and id.");
      }
      Map<String, Object> map = new LinkedHashMap<>();
      rawMap.forEach((key, value) -> map.put(String.valueOf(key), value));
      String type = readScalarString(map, "type").trim();
      String id = readScalarString(map, "id").trim();
      if (type.isEmpty() || id.isEmpty()) {
        throw new PSPackageBuilderValidationException(
            "Each selected design object requires non-blank type and id.");
      }
      out.add(new Selection(type, id));
    }
    return out;
  }

  /**
   * Reads a string field, coercing JSON numbers and booleans to strings. JSON providers can emit
   * numeric-looking dependency ids (for example {@code "6"}) as JSON numbers, so clients echo them
   * back as numbers.
   */
  private static String readScalarString(Map<String, Object> map, String field)
      throws PSPackageBuilderValidationException {
    Object value = map.get(field);
    if (value == null) {
      return "";
    }
    if (value instanceof String || value instanceof Number || value instanceof Boolean) {
      return String.valueOf(value);
    }
    throw new PSPackageBuilderValidationException(
        "Field '" + field + "' must be a string or number.");
  }

  private static List<Selection> normalizeSelections(List<Selection> selections)
      throws PSPackageBuilderValidationException {
    if (selections == null || selections.isEmpty()) {
      throw new PSPackageBuilderValidationException("Select at least one design object.");
    }
    if (selections.size() > MAX_SELECTION_OBJECTS) {
      throw new PSPackageBuilderValidationException(
          "A package may include at most " + MAX_SELECTION_OBJECTS + " design objects.");
    }
    LinkedHashMap<String, Selection> unique = new LinkedHashMap<>();
    for (Selection selection : selections) {
      if (selection == null) {
        throw new PSPackageBuilderValidationException(
            "Design object selection may not be null.");
      }
      String type = StringUtils.trimToEmpty(selection.getType());
      String id = StringUtils.trimToEmpty(selection.getId());
      validateToken("design object type", type, MAX_TYPE_LENGTH);
      validateToken("design object ID", id, MAX_OBJECT_ID_LENGTH);
      unique.putIfAbsent(type + "\u0000" + id, new Selection(type, id));
    }
    return new ArrayList<>(unique.values());
  }

  private static void validateToken(String label, String value, int maxLength)
      throws PSPackageBuilderValidationException {
    if (value == null || value.isEmpty()) {
      throw new PSPackageBuilderValidationException("A " + label + " is required.");
    }
    if (value.length() > maxLength) {
      throw new PSPackageBuilderValidationException(
          "The " + label + " may not exceed " + maxLength + " characters.");
    }
    for (int i = 0; i < value.length(); i++) {
      char ch = value.charAt(i);
      if (ch < 0x20 || ch == 0x7F) {
        throw new PSPackageBuilderValidationException(
            "The " + label + " may not contain control characters.");
      }
    }
  }

  private static String validateMetadata(BuildSpec spec)
      throws PSPackageBuilderValidationException {
    String name = StringUtils.trimToEmpty(spec.getName());
    if (name.isEmpty()) {
      throw new PSPackageBuilderValidationException("Package name is required.");
    }
    if (name.length() > MAX_NAME_LENGTH) {
      throw new PSPackageBuilderValidationException(
          "Package name may not exceed " + MAX_NAME_LENGTH + " characters.");
    }
    if (name.contains("..")
        || name.endsWith(".")
        || name.endsWith("-")
        || !PACKAGE_NAME_PATTERN.matcher(name).matches()) {
      throw new PSPackageBuilderValidationException(
          "Package name may contain only letters, digits, dots, underscores, and hyphens, may not"
              + " contain '..', and may not end with a dot or hyphen.");
    }
    String deviceBasename =
        name.contains(".") ? name.substring(0, name.indexOf('.')) : name;
    if (WINDOWS_RESERVED_DEVICE_NAMES.contains(deviceBasename.toUpperCase(Locale.ROOT))) {
      throw new PSPackageBuilderValidationException(
          "Package name may not use a Windows reserved device name.");
    }
    String publisher = StringUtils.trimToEmpty(spec.getPublisher());
    if (publisher.length() > MAX_PUBLISHER_LENGTH) {
      throw new PSPackageBuilderValidationException(
          "Publisher may not exceed " + MAX_PUBLISHER_LENGTH + " characters.");
    }
    validatePrintable("Publisher", publisher, true);
    String description = StringUtils.trimToEmpty(spec.getDescription());
    if (description.length() > MAX_DESCRIPTION_LENGTH) {
      throw new PSPackageBuilderValidationException(
          "Description may not exceed " + MAX_DESCRIPTION_LENGTH + " characters.");
    }
    validatePrintable("Description", description, false);
    String version = StringUtils.trimToEmpty(spec.getVersion());
    if (version.isEmpty()) {
      version = DEFAULT_VERSION;
    }
    if (version.length() > MAX_VERSION_LENGTH
        || !VERSION_PATTERN.matcher(version).matches()) {
      throw new PSPackageBuilderValidationException(
          "Version must be one to three dot-separated numbers with an optional suffix, for example"
              + " 1.2.0.");
    }
    return name;
  }

  private static void validatePrintable(String label, String value, boolean singleLine)
      throws PSPackageBuilderValidationException {
    for (int i = 0; i < value.length(); i++) {
      char ch = value.charAt(i);
      boolean allowedWhitespace = ch == '\n' || ch == '\r' || ch == '\t';
      if (ch < 0x20 && !(!singleLine && allowedWhitespace)) {
        throw new PSPackageBuilderValidationException(
            label + " may not contain control characters.");
      }
      if (ch == 0x7F) {
        throw new PSPackageBuilderValidationException(
            label + " may not contain control characters.");
      }
    }
  }

  private PSExportDescriptor createDescriptor(
      BuildSpec spec, String name, List<PSDeployableElement> elements)
      throws PSPackageBuilderValidationException {
    String version = StringUtils.trimToEmpty(spec.getVersion());
    if (version.isEmpty()) {
      version = DEFAULT_VERSION;
    }
    PSExportDescriptor descriptor;
    try {
      descriptor = new PSExportDescriptor(name);
      descriptor.setId(nextDescriptorId());
      descriptor.setVersion(version);
    } catch (RuntimeException e) {
      throw new PSPackageBuilderValidationException(
          "Invalid package metadata: "
              + StringUtils.defaultString(e.getLocalizedMessage(), e.getClass().getSimpleName()));
    }
    descriptor.setDescription(StringUtils.trimToEmpty(spec.getDescription()));
    descriptor.setPublisherName(StringUtils.trimToEmpty(spec.getPublisher()));
    descriptor.setPublisherUrl("");
    descriptor.setPackages(elements.iterator());
    return descriptor;
  }

  /**
   * Generates a numeric GUID id for a newly authored export descriptor. {@code PSImportJob} parses
   * the descriptor id with {@code Long.valueOf} and {@code PSGuid(long)}, so an empty id breaks
   * re-import of the exported archive (#8549).
   *
   * @return a packed GUID long as a string, never {@code null} or blank.
   */
  private static String nextDescriptorId() {
    try {
      var guidMgr = PSGuidManagerLocator.getGuidMgr();
      if (guidMgr != null) {
        return String.valueOf(guidMgr.createGuid(PSTypeEnum.INTERNAL).longValue());
      }
    } catch (RuntimeException e) {
      log.debug("GUID manager unavailable, using fallback descriptor id: {}", e.getMessage());
    }
    long uuid = Math.max(1L, Math.abs(System.nanoTime()));
    return String.valueOf(new PSGuid(1L, PSTypeEnum.INTERNAL, uuid).longValue());
  }

  private PSDeployableElement resolve(PSRequest request, Selection selection, List<String> warnings)
      throws PSPackageBuilderException {
    try {
      return catalog.resolveDeployableElement(request, selection.getType(), selection.getId());
    } catch (SecurityException e) {
      throw e;
    } catch (Exception e) {
      log.warn(
          "Failed to resolve design object {}/{}: {}",
          selection.getType(),
          selection.getId(),
          e.getLocalizedMessage());
      addWarning(
          warnings,
          "Unable to resolve design object "
              + selection.getType()
              // mkd-code-review[paths.hardcoded_sep]: display label separator between type and id, not an OS path (#8549).
              + "/"
              + selection.getId()
              + ": "
              + StringUtils.defaultString(e.getLocalizedMessage(), e.getClass().getSimpleName()));
      return null;
    }
  }

  /**
   * Marks an explicitly selected design object as included before dependency resolution so the
   * preview and export tree agree with {@link PSExportDescriptor#setPackages(java.util.Iterator)}.
   *
   * @param element the selected deployable element, may be {@code null}.
   */
  private static void includeSelectedElement(PSDeployableElement element) {
    if (element == null) {
      return;
    }
    if (!element.isIncluded() && element.canBeIncludedExcluded()) {
      element.setIsIncluded(true);
    }
  }

  private static List<PSPackageBuilderDependency> flattenDependencies(
      List<PSDeployableElement> elements, List<String> warnings) {
    PreviewCollector collector = new PreviewCollector(warnings);
    for (PSDeployableElement element : elements) {
      collector.visit(element, 0);
    }
    return collector.results;
  }

  /**
   * Walks dependency occurrences for preview output. Display rows are deduplicated by dependency
   * key, while subtree traversal is protected by the current ancestor path and a visit cap so a
   * duplicate occurrence with different children still contributes its subtree.
   */
  private static final class PreviewCollector {
    private final List<PSPackageBuilderDependency> results = new ArrayList<>();
    private final Map<String, PSPackageBuilderDependency> rowsByKey = new HashMap<>();
    private final Set<String> ancestors = new HashSet<>();
    private final List<String> warnings;
    private int visits;

    private PreviewCollector(List<String> warnings) {
      this.warnings = warnings;
    }

    private void visit(PSDependency dep, int depth) {
      if (dep == null) {
        return;
      }
      if (results.size() >= MAX_PREVIEW_ENTRIES) {
        addWarning(
            warnings, "Dependency preview truncated at " + MAX_PREVIEW_ENTRIES + " entries.");
        return;
      }
      if (++visits > MAX_PREVIEW_VISITS) {
        addWarning(
            warnings, "Dependency preview traversal truncated at " + MAX_PREVIEW_VISITS + " visits.");
        return;
      }
      String key = dep.getObjectType() + "\u0000" + dep.getDependencyId();
      PSPackageBuilderDependency row = rowsByKey.get(key);
      if (row == null) {
        row =
            new PSPackageBuilderDependency(
                dep.getObjectType(),
                dep.getObjectTypeName(),
                dep.getDependencyId(),
                dep.getDisplayName(),
                dep.getDependencyTypeName(),
                dep.isIncluded());
        rowsByKey.put(key, row);
        results.add(row);
      } else if (dep.isIncluded() && !row.isIncluded()) {
        // A later included occurrence (for example an explicitly selected root) wins.
        row.setIncluded(true);
      }
      if (depth >= MAX_PREVIEW_DEPTH) {
        addWarning(warnings, "Dependency preview truncated at depth " + MAX_PREVIEW_DEPTH + ".");
        return;
      }
      if (!ancestors.add(key)) {
        return;
      }
      try {
        Iterator<PSDependency> children = dep.getDependencies();
        if (children == null) {
          return;
        }
        while (children.hasNext()
            && results.size() < MAX_PREVIEW_ENTRIES
            && visits <= MAX_PREVIEW_VISITS) {
          visit(children.next(), depth + 1);
        }
      } finally {
        ancestors.remove(key);
      }
    }
  }

  private static void addWarning(List<String> warnings, String warning) {
    if (warnings != null && warning != null && !warnings.contains(warning)) {
      warnings.add(warning);
    }
  }

  private static String summarizeMissing(List<String> missing) {
    int limit = Math.min(missing.size(), 20);
    String joined = String.join(", ", missing.subList(0, limit));
    if (missing.size() > limit) {
      joined += " (+" + (missing.size() - limit) + " more)";
    }
    return joined;
  }

  /** Production catalog backed by {@link PSDependencyManager}. */
  private static final class ServerCatalog implements Catalog {

    private static final IPSJobHandle NOOP_JOB_HANDLE =
        new IPSJobHandle() {
          @Override
          public void updateStatus(String message) {
            // Preview only; no job UI status to update.
          }

          @Override
          public boolean isCancelled() {
            return false;
          }
        };

    private PSDependencyManager manager() {
      PSDeploymentHandler handler = PSDeploymentHandler.getInstance();
      if (handler != null) {
        try {
          if (handler.getDependencyManager() instanceof PSDependencyManager mgr) {
            return mgr;
          }
        } catch (RuntimeException e) {
          log.warn("Deployment handler dependency manager unavailable: {}", e.getLocalizedMessage());
        }
      }
      return PSDependencyManager.getInstance();
    }

    private PSSecurityToken token(PSRequest request) {
      if (request == null) {
        throw new SecurityException("An authenticated Admin request is required.");
      }
      PSSecurityToken token = request.getSecurityToken();
      if (token == null) {
        throw new SecurityException("An authenticated Admin request is required.");
      }
      return token;
    }

    @Override
    public List<PSPackageBuilderObjectType> listTypes() throws PSDeployException {
      PSDependencyManager mgr = manager();
      List<PSPackageBuilderObjectType> types = new ArrayList<>();
      Iterator<PSDependencyDef> defs = mgr.getElementTypes();
      while (defs.hasNext()) {
        PSDependencyDef def = defs.next();
        if (IPSDeployConstants.DEP_OBJECT_TYPE_CUSTOM.equals(def.getObjectType())) {
          continue;
        }
        types.add(new PSPackageBuilderObjectType(def.getObjectType(), def.getObjectTypeName()));
      }
      types.sort(
          Comparator.comparing(
                  PSPackageBuilderObjectType::getObjectTypeName,
                  String.CASE_INSENSITIVE_ORDER)
              .thenComparing(PSPackageBuilderObjectType::getObjectType));
      return types;
    }

    @Override
    public boolean isDeployableType(String objectType) {
      try {
        PSDependencyDef def = manager().getDependencyDef(objectType);
        return def != null
            && def.isDeployableElement()
            && !IPSDeployConstants.DEP_OBJECT_TYPE_CUSTOM.equals(def.getObjectType());
      } catch (PSDeployException | IllegalArgumentException e) {
        return false;
      }
    }

    @Override
    public List<PSPackageBuilderObject> listObjects(PSRequest request, String objectType)
        throws PSDeployException, com.percussion.services.error.PSNotFoundException {
      PSDependencyManager mgr = manager();
      PSDependencyDef def = mgr.getDependencyDef(objectType);
      PSSecurityToken token = token(request);
      List<PSPackageBuilderObject> objects = new ArrayList<>();
      Iterator<PSDependency> deps = mgr.getDependencies(token, objectType);
      while (deps.hasNext()) {
        PSDependency dep = deps.next();
        objects.add(
            new PSPackageBuilderObject(
                def.getObjectType(),
                def.getObjectTypeName(),
                dep.getDependencyId(),
                dep.getDisplayName()));
      }
      objects.sort(
          Comparator.comparing(PSPackageBuilderObject::getDisplayName, String.CASE_INSENSITIVE_ORDER)
              .thenComparing(PSPackageBuilderObject::getObjectId));
      return objects;
    }

    @Override
    public PSDeployableElement resolveDeployableElement(
        PSRequest request, String objectType, String objectId)
        throws PSDeployException, com.percussion.services.error.PSNotFoundException {
      if (!isDeployableType(objectType)) {
        return null;
      }
      PSDependencyManager mgr = manager();
      PSDependency dep = mgr.findDependency(token(request), objectType, objectId);
      if (dep == null) {
        return null;
      }
      if (dep instanceof PSDeployableElement element) {
        return element;
      }
      PSDependencyDef def = mgr.getDependencyDef(objectType);
      PSDeployableElement element =
          new PSDeployableElement(
              PSDependency.TYPE_SHARED,
              dep.getDependencyId(),
              def.getObjectType(),
              def.getObjectTypeName(),
              dep.getDisplayName(),
              def.supportsIdTypes(),
              def.supportsIdMapping(),
              def.supportsUserDependencies(),
              def.supportsParentId());
      element.setShouldAutoExpand(def.shouldAutoExpand());
      return element;
    }

    @Override
    public void populateDependencies(PSRequest request, List<PSDeployableElement> elements)
        throws PSDeployException, com.percussion.services.error.PSNotFoundException {
      if (elements == null || elements.isEmpty()) {
        return;
      }
      PSSecurityToken token = token(request);
      PSDependencyManager mgr = manager();
      PSDependencyTreeContext treeCtx = new PSDependencyTreeContext();
      for (PSDeployableElement element : elements) {
        treeCtx.addPackage(element, true);
      }
      mgr.setIsDependencyCacheEnabled(true);
      try {
        for (PSDeployableElement element : elements) {
          mgr.addMissingDependencies(token, element, treeCtx, NOOP_JOB_HANDLE);
        }
      } finally {
        mgr.setIsDependencyCacheEnabled(false);
      }
    }
  }
}
