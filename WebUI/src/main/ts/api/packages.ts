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

import {
  get,
  getBinary,
  postForm,
  postMultipart,
  postText,
  postTextBinary,
} from "./client";
import { asJsonRecord } from "./jsonList";
import { PATHS } from "./paths";

export type PackageCategory = "System" | "User" | string;
export type PackageLockStatus = "Locked" | "Unlocked" | string;
export type PackageStatus = "Success" | "Error" | "Uninstall" | string;
export type ConfigStatus = "Success" | "Error" | "None" | string;

export interface PackageInfo {
  name: string;
  desc: string;
  publisher: string;
  version: string;
  installdate: string | number | null;
  installer: string;
  packageStatus: PackageStatus;
  configStatus: ConfigStatus;
  category: PackageCategory;
  lockStatus: PackageLockStatus;
}

export type PkgUiResponseType = "SUCCESS" | "FAILURE";

export interface PkgUiResponse {
  type: PkgUiResponseType;
  message: string;
}

export interface UninstallMessage {
  packageName: string;
  type: string;
  body: string;
}

export interface UninstallMessages {
  status: number;
  messages: UninstallMessage[];
}

function asString(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return "";
}

function toRecordArray(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) {
    return value
      .map((item) => asJsonRecord(item))
      .filter((item): item is Record<string, unknown> => item !== null);
  }
  const single = asJsonRecord(value);
  return single ? [single] : [];
}

function normalizePackage(rec: Record<string, unknown>): PackageInfo {
  const rawDate = rec.installdate ?? rec.installDate ?? null;
  const installdate =
    typeof rawDate === "string" || typeof rawDate === "number" ? rawDate : null;

  return {
    name: asString(rec.name),
    desc: asString(rec.desc ?? rec.description),
    publisher: asString(rec.publisher),
    version: asString(rec.version),
    installdate,
    installer: asString(rec.installer),
    packageStatus: asString(rec.packageStatus),
    configStatus: asString(rec.configStatus),
    category: asString(rec.category),
    lockStatus: asString(rec.lockStatus),
  };
}

/**
 * Parses {@code GET /services/pkgmgt/packages.json} across Jackson and
 * JAXB/Jettison root-wrapped or single-item JSON shapes.
 */
export function parsePackagesPayload(payload: unknown): PackageInfo[] {
  if (Array.isArray(payload)) {
    return toRecordArray(payload).map(normalizePackage);
  }
  const root = asJsonRecord(payload);
  if (!root) {
    return [];
  }
  const inner = asJsonRecord(root.Packages ?? root.packages);
  if (inner) {
    const rawList = inner.package ?? inner.packages ?? inner.Package;
    if (rawList !== undefined) {
      return toRecordArray(rawList).map(normalizePackage);
    }
  }
  const directList = root.Packages ?? root.packages ?? root.package;
  if (directList !== undefined) {
    return toRecordArray(directList).map(normalizePackage);
  }
  return [];
}

function normalizeResponseType(raw: unknown): PkgUiResponseType {
  if (raw === 1 || raw === "1") {
    return "SUCCESS";
  }
  if (typeof raw === "string" && raw.trim().toUpperCase() === "SUCCESS") {
    return "SUCCESS";
  }
  return "FAILURE";
}

/**
 * Parses {@code PSPkgUiResponse} payloads across root-wrapped and unwrapped shapes.
 */
export function parsePkgUiResponse(payload: unknown): PkgUiResponse {
  const root = asJsonRecord(payload);
  if (!root) {
    return { type: "FAILURE", message: asString(payload) };
  }
  const inner = asJsonRecord(root.Response ?? root.response) ?? root;
  return {
    type: normalizeResponseType(inner.type),
    message: asString(inner.message),
  };
}

function normalizeUninstallMessage(
  rec: Record<string, unknown>,
): UninstallMessage {
  return {
    packageName: asString(rec.package ?? rec.packageName),
    type: asString(rec.type),
    body: asString(rec.body),
  };
}

/**
 * Parses {@code PSUninstallMessages} payloads across Jackson and JAXB/Jettison shapes.
 */
export function parseUninstallMessages(payload: unknown): UninstallMessages {
  const root = asJsonRecord(payload);
  if (!root) {
    return { status: 0, messages: [] };
  }
  const inner = asJsonRecord(root.Messages ?? root.messages) ?? root;
  const rawStatus = inner.status;
  const status = typeof rawStatus === "number" ? rawStatus : Number(rawStatus) || 0;
  const rawMsgs = inner.Message ?? inner.messages ?? inner.message;
  const messages = toRecordArray(rawMsgs).map(normalizeUninstallMessage);
  return { status, messages };
}

export async function fetchPackages(): Promise<PackageInfo[]> {
  const payload = await get<unknown>(PATHS.PKGMGT_PACKAGES);
  return parsePackagesPayload(payload);
}

export async function getPackageValidationResults(
  packageName: string,
): Promise<PkgUiResponse> {
  const url = `${PATHS.PKGMGT_VALIDATION_RESULTS}?packageName=${encodeURIComponent(packageName)}`;
  const payload = await get<unknown>(url);
  return parsePkgUiResponse(payload);
}

export async function reapplyPackageConfig(
  packageNames: string[],
): Promise<PkgUiResponse> {
  const joined = packageNames.join(",");
  const url = `${PATHS.PKGMGT_REAPPLY_CONFIGS}?packageNames=${encodeURIComponent(joined)}`;
  const payload = await get<unknown>(url);
  return parsePkgUiResponse(payload);
}

export async function reapplyPackageVisibility(
  packageNames: string[],
): Promise<PkgUiResponse> {
  const joined = packageNames.join(",");
  const url = `${PATHS.PKGMGT_REAPPLY_VISIBILITY}?packageNames=${encodeURIComponent(joined)}`;
  const payload = await get<unknown>(url);
  return parsePkgUiResponse(payload);
}

export async function checkPackageDependencies(
  packageName: string,
): Promise<UninstallMessages> {
  const url = `${PATHS.PKGMGT_CHECK_DEPENDENCIES}?packageName=${encodeURIComponent(packageName)}`;
  const payload = await postForm<unknown>(url);
  return parseUninstallMessages(payload);
}

export async function uninstallPackage(
  packageName: string,
): Promise<UninstallMessages> {
  const url = `${PATHS.PKGMGT_UNINSTALL}?packageName=${encodeURIComponent(packageName)}`;
  const payload = await postForm<unknown>(url);
  return parseUninstallMessages(payload);
}

export async function convertPackageToSource(
  packageName: string,
): Promise<PkgUiResponse> {
  const url = `${PATHS.PKGMGT_CONVERT_TO_SOURCE}?packageName=${encodeURIComponent(packageName)}`;
  const payload = await postForm<unknown>(url);
  return parsePkgUiResponse(payload);
}

export interface PackageElement {
  objectType: number;
  typeName: string;
  objectGuid: string;
  version: number;
}

export interface PackageElements {
  packageName: string;
  elements: PackageElement[];
}

function asNumber(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  const parsed = Number(asString(value));
  return Number.isFinite(parsed) ? parsed : 0;
}

function normalizePackageElement(
  rec: Record<string, unknown>,
): PackageElement {
  return {
    objectType: asNumber(rec.objectType ?? rec.type),
    typeName: asString(rec.typeName ?? rec.objectTypeName ?? rec.type),
    objectGuid: asString(rec.objectGuid ?? rec.guid ?? rec.objectId ?? rec.id),
    version: asNumber(rec.version),
  };
}

/**
 * Parses {@code GET /services/pkgmgt/packageElements.json} across wrapped and
 * direct JSON shapes (PackageElements root or array).
 */
export function parsePackageElementsPayload(payload: unknown): PackageElements {
  if (Array.isArray(payload)) {
    return {
      packageName: "",
      elements: toRecordArray(payload).map(normalizePackageElement),
    };
  }
  const root = asJsonRecord(payload);
  if (!root) {
    return { packageName: "", elements: [] };
  }
  const wrapped = asJsonRecord(root.PackageElements ?? root.packageElements);
  const inner = wrapped ?? root;
  const packageName = asString(inner.packageName ?? inner.name);
  const rawList =
    inner.element ?? inner.elements ?? inner.Element ?? inner.ElementList;
  return {
    packageName,
    elements: toRecordArray(rawList).map(normalizePackageElement),
  };
}

export async function fetchPackageElements(
  packageName: string,
): Promise<PackageElements> {
  const url = `${PATHS.PKGMGT_PACKAGE_ELEMENTS}?packageName=${encodeURIComponent(packageName)}`;
  const payload = await get<unknown>(url);
  return parsePackageElementsPayload(payload);
}

function isStatusError(err: unknown): err is { status: number; body: unknown } {
  return (
    !!err &&
    typeof err === "object" &&
    typeof (err as { status?: unknown }).status === "number"
  );
}

/**
 * Uploads and installs a {@code .ppkg} archive (#8398). Client-side extension
 * check mirrors the server fail-closed validator; server 4xx/5xx messages are
 * surfaced verbatim through an Error.
 */
export async function uploadAndInstallPackage(
  file: File,
): Promise<PkgUiResponse> {
  if (!file || !file.name) {
    throw new Error("A .ppkg package file is required.");
  }
  if (!file.name.toLowerCase().endsWith(".ppkg")) {
    throw new Error("Only .ppkg package files can be uploaded.");
  }
  const form = new FormData();
  form.append("file", file, file.name);
  try {
    const payload = await postMultipart<unknown>(
      PATHS.PKGMGT_INSTALL_PACKAGE,
      form,
    );
    return parsePkgUiResponse(payload);
  } catch (err) {
    if (isStatusError(err)) {
      const parsed = parsePkgUiResponse(err.body);
      if (parsed.message) {
        throw new Error(parsed.message);
      }
      if (typeof err.body === "string" && err.body.trim()) {
        throw new Error(err.body.trim());
      }
    }
    throw err;
  }
}

const UNSAFE_FILENAME_CHARS = /[\u0000-\u001f\u007f"\\/:*?<>|]/g;

function sanitizePackageBasename(packageName: string): string {
  const raw = packageName == null ? "" : String(packageName).trim();
  let base = raw.replace(UNSAFE_FILENAME_CHARS, "_").trim();
  if (!base || base === "." || base === "..") {
    base = "package";
  }
  return base;
}

/**
 * Safe {@code .ppkg} download basename for a package name (mirrors the server
 * {@code PSPackageExport.exportFilename}).
 */
export function packageExportFilename(packageName: string): string {
  const base = sanitizePackageBasename(packageName);
  return base.toLowerCase().endsWith(".ppkg") ? base : `${base}.ppkg`;
}

/** Filename from {@code Content-Disposition}, preferring RFC 5987 filename*. */
export function parsePackageExportFilename(header: string): string {
  const raw = header == null ? "" : String(header);
  if (!raw.trim()) {
    return "";
  }
  const star = /filename\*\s*=\s*(?:UTF-8'')?([^;]+)/i.exec(raw);
  if (star) {
    try {
      return decodeURIComponent(star[1].trim().replace(/^"+|"+$/g, ""));
    } catch {
      return star[1].trim().replace(/^"+|"+$/g, "");
    }
  }
  const quoted = /filename\s*=\s*"([^"]+)"/i.exec(raw);
  if (quoted) {
    return quoted[1];
  }
  const unquoted = /filename\s*=\s*([^;]+)/i.exec(raw);
  return unquoted ? unquoted[1].trim() : "";
}

export interface PackageExportDownload {
  bytes: Uint8Array<ArrayBuffer>;
  filename: string;
  contentType: string;
}

export async function exportPackageArchive(
  packageName: string,
): Promise<PackageExportDownload> {
  const url = `${PATHS.PKGMGT_EXPORT_PACKAGE}?packageName=${encodeURIComponent(packageName)}`;
  const downloaded = await getBinary(url);
  const fromHeader = parsePackageExportFilename(downloaded.contentDisposition);
  return {
    bytes: downloaded.bytes,
    filename: fromHeader || packageExportFilename(packageName),
    contentType: downloaded.contentType || "application/octet-stream",
  };
}

/** Trigger a browser download of an exported {@code .ppkg} archive. */
export function downloadPackageArchive(
  bytes: Uint8Array<ArrayBuffer>,
  filename: string,
): void {
  if (typeof document === "undefined") {
    return;
  }
  const name = packageExportFilename(filename || "package");
  let url = "";
  let objectUrl: string | null = null;
  if (typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
    const blob = new Blob([bytes], { type: "application/octet-stream" });
    objectUrl = URL.createObjectURL(blob);
    url = objectUrl;
  }
  if (!url) {
    return;
  }
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.rel = "noopener";
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  if (objectUrl && typeof URL.revokeObjectURL === "function") {
    const toRevoke = objectUrl;
    globalThis.setTimeout(() => {
      URL.revokeObjectURL(toRevoke);
    }, 1000);
  }
}

export interface PackageCommunityAssociation {
  packageName: string;
  communities: string[];
}

export interface PackageCommunitiesData {
  items: PackageCommunityAssociation[];
  allCommunities: string[];
}

export interface CommunityPackageAssociation {
  communityName: string;
  packages: string[];
}

export interface CommunityPackagesData {
  items: CommunityPackageAssociation[];
  allPackages: string[];
}

function parseCommaSeparatedList(raw: unknown): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const items = Array.isArray(raw)
    ? raw.map((item) => asString(item))
    : typeof raw === "string"
      ? raw.split(",")
      : [];
  for (const item of items) {
    const trimmed = item.trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      out.push(trimmed);
    }
  }
  return out;
}

/**
 * Parses {@code GET /services/pkgmgt/packageCommunities.json} across Jackson and
 * JAXB/Jettison root-wrapped or single-item JSON shapes.
 */
export function parsePackageCommunitiesPayload(
  payload: unknown,
): PackageCommunitiesData {
  const root = asJsonRecord(payload);
  const inner = root
    ? (asJsonRecord(root.Packages ?? root.packages) ?? root)
    : null;
  const rawItems = Array.isArray(payload)
    ? payload
    : (inner?.package ??
      inner?.packages ??
      root?.Packages ??
      root?.packages ??
      []);
  const items = toRecordArray(rawItems)
    .map((rec) => ({
      packageName: asString(
        rec.package ?? rec.pkg ?? rec.packageName ?? rec.name,
      ).trim(),
      communities: parseCommaSeparatedList(rec.communities),
    }))
    .filter((item) => item.packageName.length > 0);

  const rawAll =
    inner?.allcommunities ??
    inner?.allCommunities ??
    root?.allcommunities ??
    root?.allCommunities;
  let allCommunities = parseCommaSeparatedList(rawAll);
  if (allCommunities.length === 0) {
    const fallback = new Set<string>();
    for (const item of items) {
      for (const comm of item.communities) {
        fallback.add(comm);
      }
    }
    allCommunities = Array.from(fallback).sort((a, b) => a.localeCompare(b));
  }

  return { items, allCommunities };
}

/**
 * Parses {@code GET /services/pkgmgt/communityPackages.json} across Jackson and
 * JAXB/Jettison root-wrapped or single-item JSON shapes.
 */
export function parseCommunityPackagesPayload(
  payload: unknown,
): CommunityPackagesData {
  const root = asJsonRecord(payload);
  const inner = root
    ? (asJsonRecord(root.Communities ?? root.communities) ?? root)
    : null;
  const rawItems = Array.isArray(payload)
    ? payload
    : (inner?.community ??
      inner?.communities ??
      inner?.packages ??
      root?.Communities ??
      root?.communities ??
      []);
  const items = toRecordArray(rawItems)
    .map((rec) => ({
      communityName: asString(
        rec.community ?? rec.communityName ?? rec.name,
      ).trim(),
      packages: parseCommaSeparatedList(rec.packages),
    }))
    .filter((item) => item.communityName.length > 0);

  const rawAll =
    inner?.allpackages ??
    inner?.allPackages ??
    root?.allpackages ??
    root?.allPackages;
  let allPackages = parseCommaSeparatedList(rawAll);
  if (allPackages.length === 0) {
    const fallback = new Set<string>();
    for (const item of items) {
      for (const pkg of item.packages) {
        fallback.add(pkg);
      }
    }
    allPackages = Array.from(fallback).sort((a, b) => a.localeCompare(b));
  }

  return { items, allPackages };
}

export async function fetchPackageCommunities(): Promise<PackageCommunitiesData> {
  const payload = await get<unknown>(PATHS.PKGMGT_PACKAGE_COMMUNITIES);
  return parsePackageCommunitiesPayload(payload);
}

export async function fetchCommunityPackages(): Promise<CommunityPackagesData> {
  const payload = await get<unknown>(PATHS.PKGMGT_COMMUNITY_PACKAGES);
  return parseCommunityPackagesPayload(payload);
}

export async function updatePackageCommunities(
  packageName: string,
  selectedComms: string[],
): Promise<PkgUiResponse> {
  const joined = selectedComms.join(",");
  const url = `${PATHS.PKGMGT_UPDATE_PACKAGE_COMMUNITIES}?packageName=${encodeURIComponent(packageName)}&selectedComms=${encodeURIComponent(joined)}`;
  const payload = await postForm<unknown>(url);
  return parsePkgUiResponse(payload);
}

export async function updateCommunityPackages(
  communityName: string,
  selectedPkgs: string[],
): Promise<PkgUiResponse> {
  const joined = selectedPkgs.join(",");
  const url = `${PATHS.PKGMGT_UPDATE_COMMUNITY_PACKAGES}?communityName=${encodeURIComponent(communityName)}&selectedPkgs=${encodeURIComponent(joined)}`;
  const payload = await postForm<unknown>(url);
  return parsePkgUiResponse(payload);
}

export interface PackageBuilderObjectType {
  objectType: string;
  objectTypeName: string;
}

export interface PackageBuilderObject {
  objectType: string;
  objectTypeName: string;
  objectId: string;
  displayName: string;
}

export interface PackageBuilderSelection {
  type: string;
  id: string;
}

export interface PackageBuilderDependency {
  objectType: string;
  objectTypeName: string;
  dependencyId: string;
  displayName: string;
  dependencyType: string;
  included: boolean;
}

export interface PackageBuilderDependencyPreview {
  requested: PackageBuilderObject[];
  resolved: PackageBuilderDependency[];
  missing: PackageBuilderObject[];
  warnings: string[];
}

export interface PackageBuilderBuildSpec {
  name: string;
  publisher?: string;
  version?: string;
  description?: string;
  objects: PackageBuilderSelection[];
}

function asBoolean(value: unknown): boolean {
  if (typeof value === "boolean") {
    return value;
  }
  if (typeof value === "number") {
    return value !== 0;
  }
  const normalized = asString(value).trim().toLowerCase();
  return normalized === "true" || normalized === "1" || normalized === "yes";
}

function toStringArray(value: unknown): string[] {
  if (typeof value === "string") {
    return value.trim() ? [value] : [];
  }
  if (Array.isArray(value)) {
    return value
      .map((item) => asString(item).trim())
      .filter((item) => item.length > 0);
  }
  const record = asJsonRecord(value);
  if (record) {
    const text = asString(
      record.value ?? record.warning ?? record.text ?? record.message,
    ).trim();
    return text ? [text] : [];
  }
  return [];
}

function normalizeBuilderObjectType(
  rec: Record<string, unknown>,
): PackageBuilderObjectType {
  const objectType = asString(rec.objectType ?? rec.type);
  return {
    objectType,
    objectTypeName: asString(rec.objectTypeName ?? rec.displayName ?? objectType),
  };
}

function normalizeBuilderObject(
  rec: Record<string, unknown>,
): PackageBuilderObject {
  const objectId = asString(
    rec.objectId ?? rec.dependencyId ?? rec.id ?? rec.guid,
  );
  return {
    objectType: asString(rec.objectType ?? rec.type),
    objectTypeName: asString(rec.objectTypeName ?? rec.type),
    objectId,
    displayName: asString(rec.displayName ?? rec.name ?? objectId),
  };
}

function normalizeBuilderDependency(
  rec: Record<string, unknown>,
): PackageBuilderDependency {
  const dependencyId = asString(
    rec.dependencyId ?? rec.objectId ?? rec.id ?? rec.guid,
  );
  return {
    objectType: asString(rec.objectType ?? rec.type),
    objectTypeName: asString(rec.objectTypeName ?? rec.type),
    dependencyId,
    displayName: asString(rec.displayName ?? rec.name ?? dependencyId),
    dependencyType: asString(rec.dependencyType ?? rec.typeName),
    included: asBoolean(rec.included),
  };
}

/**
 * Parses {@code GET /services/pkgmgt/builderTypes.json} across wrapped and
 * direct JSON shapes.
 */
export function parseBuilderTypesPayload(
  payload: unknown,
): PackageBuilderObjectType[] {
  if (Array.isArray(payload)) {
    return toRecordArray(payload).map(normalizeBuilderObjectType);
  }
  const root = asJsonRecord(payload);
  if (!root) {
    return [];
  }
  const wrapped =
    asJsonRecord(root.PackageBuilderTypes ?? root.packageBuilderTypes) ?? root;
  const rawList =
    wrapped.type ??
    wrapped.types ??
    root.type ??
    root.types ??
    root.PackageBuilderTypes;
  return toRecordArray(rawList).map(normalizeBuilderObjectType);
}

/**
 * Parses {@code GET /services/pkgmgt/builderObjects.json} across wrapped and
 * direct JSON shapes.
 */
export function parseBuilderObjectsPayload(
  payload: unknown,
): PackageBuilderObject[] {
  if (Array.isArray(payload)) {
    return toRecordArray(payload).map(normalizeBuilderObject);
  }
  const root = asJsonRecord(payload);
  if (!root) {
    return [];
  }
  const wrapped =
    asJsonRecord(root.PackageBuilderObjects ?? root.packageBuilderObjects) ??
    root;
  const rawList =
    wrapped.object ??
    wrapped.objects ??
    wrapped.obj ??
    root.object ??
    root.objects;
  return toRecordArray(rawList).map(normalizeBuilderObject);
}

/**
 * Parses {@code POST /services/pkgmgt/resolveBuilderDependencies.json} across
 * wrapped and direct JSON shapes.
 */
export function parseBuilderDependencyPreview(
  payload: unknown,
): PackageBuilderDependencyPreview {
  const root = asJsonRecord(payload) ?? {};
  const wrapped =
    asJsonRecord(
      root.PackageBuilderDependencyPreview ??
        root.packageBuilderDependencyPreview,
    ) ?? root;
  return {
    requested: toRecordArray(
      wrapped.requested ?? wrapped.request ?? wrapped.Requested,
    ).map(normalizeBuilderObject),
    resolved: toRecordArray(
      wrapped.resolved ?? wrapped.dependency ?? wrapped.Resolved,
    ).map(normalizeBuilderDependency),
    missing: toRecordArray(
      wrapped.missing ?? wrapped.Missing,
    ).map(normalizeBuilderObject),
    warnings: toStringArray(
      wrapped.warning ?? wrapped.warnings ?? wrapped.Warnings,
    ),
  };
}

export async function fetchBuilderObjectTypes(): Promise<
  PackageBuilderObjectType[]
> {
  const payload = await get<unknown>(PATHS.PKGMGT_BUILDER_TYPES);
  return parseBuilderTypesPayload(payload);
}

export async function fetchBuilderObjects(
  objectType: string,
): Promise<PackageBuilderObject[]> {
  const url = `${PATHS.PKGMGT_BUILDER_OBJECTS}?type=${encodeURIComponent(objectType)}`;
  const payload = await get<unknown>(url);
  return parseBuilderObjectsPayload(payload);
}

export async function resolveBuilderDependencies(
  objects: PackageBuilderSelection[],
): Promise<PackageBuilderDependencyPreview> {
  const payload = await postText<unknown>(
    PATHS.PKGMGT_RESOLVE_BUILDER_DEPENDENCIES,
    JSON.stringify({ objects }),
  );
  return parseBuilderDependencyPreview(payload);
}

export async function buildPackageArchive(
  spec: PackageBuilderBuildSpec,
): Promise<PackageExportDownload> {
  const downloaded = await postTextBinary(
    PATHS.PKGMGT_BUILD_PACKAGE,
    JSON.stringify(spec),
  );
  const fromHeader = parsePackageExportFilename(downloaded.contentDisposition);
  return {
    bytes: downloaded.bytes,
    filename: fromHeader || packageExportFilename(spec.name),
    contentType: downloaded.contentType || "application/octet-stream",
  };
}
