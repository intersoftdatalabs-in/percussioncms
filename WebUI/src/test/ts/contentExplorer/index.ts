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

/**
 * Vitest scaffold for the modern Content Explorer (feature 992-react-content-explorer).
 *
 * <p>Tasks.md T012/T012b/T015a: per-story test coverage under
 * {@code WebUI/src/test/ts/contentExplorer/} for the tree, detail list,
 * ReducedAction set, and the SC-005 perf regression guard.</p>
 *
 * <p>Add the following per-US test files (implementer):</p>
 * <ul>
 *   <li>US1: {@code pathApi.test.ts}, {@code ExplorerTree.test.tsx}, {@code DetailList.test.tsx}, {@code reducedActions.test.tsx}, {@code sc005-perf-regression.test.tsx}</li>
 *   <li>US3: {@code actionMenuApi.test.ts}, {@code actionEnablement.test.ts}, {@code ContextMenu.test.tsx}, {@code ActionToolbar.test.tsx}</li>
 *   <li>US4: {@code aclLockout.test.ts}, {@code FolderSecurityPanel.test.tsx}, {@code currentUserIdentities.test.ts} (#8075: FolderSecurityHost pilot retired with folderSecurityModern.jsp)</li>
 *   <li>US5: {@code searchApi.test.ts}, {@code SearchPanel.test.tsx}</li>
 *   <li>US7: {@code clipboard.test.ts}, {@code wizards/}, {@code views/}</li>
 * </ul>
 *
 * <p>Vitest setup is inherited from {@code WebUI/src/main/frontend/vitest.setup.ts}.</p>
 */

export {};