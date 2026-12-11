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

import { get, postForm } from "./client";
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
