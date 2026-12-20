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
 * Unit tests for deterministic Explorer QA fixtures (#8650).
 *
 * Run from modules/perc-qa-automation/frontend:
 *   npm run test:unit
 */

"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  ITEM_CREATE_PATH,
  FOLDERS_ITEM_PATH,
  FOLDERS_RECYCLE_PATH,
  INBOX_FIXTURE_CONTENT_TYPE,
  INBOX_FIXTURE_FOLDER_PATH,
  INBOX_FIXTURE_NAME_PREFIX,
  isH2QaEnv,
  uniqueInboxFixtureName,
  wrapInboxFixtureCreateRequest,
  unwrapInboxFixtureCreateResult,
  inboxFixtureCreateOk,
  inboxViewExecuteChildren,
  inboxViewContainsFixture,
  inboxFixtureCreateUrl,
  inboxFixtureRecycleUrl,
  inboxFixturePurgeUrl,
} = require("../helpers/explorer-qa-fixtures");

describe("explorer-qa-fixtures helpers (#8650)", () => {
  it("isH2QaEnv detects explicit h2 and QA-mode URL env", () => {
    assert.equal(isH2QaEnv({ TEST_DB_TYPE: "h2" }), true);
    assert.equal(isH2QaEnv({ TEST_DATABASE: "H2" }), true);
    assert.equal(isH2QaEnv({ TEST_CMS_URL: "http://127.0.0.1:9993" }), true);
    assert.equal(isH2QaEnv({ QA_CMS_URL: "http://127.0.0.1:9993" }), true);
    assert.equal(isH2QaEnv({ TEST_DB_TYPE: "mysql" }), false);
    assert.equal(
      isH2QaEnv({
        TEST_DB_TYPE: "postgresql",
        TEST_CMS_URL: "http://127.0.0.1:9993",
      }),
      false,
    );
    assert.equal(isH2QaEnv({}), false);
  });

  it("uniqueInboxFixtureName is ASCII-safe and timestamped", () => {
    assert.equal(uniqueInboxFixtureName("qa8650", 1234), "qa8650_1234");
    assert.equal(uniqueInboxFixtureName(undefined, 42), `${INBOX_FIXTURE_NAME_PREFIX}_42`);
    assert.equal(uniqueInboxFixtureName("bad name!", 7), "badname_7");
    assert.match(uniqueInboxFixtureName(), /^qa8650inbox_\d+$/);
  });

  it("wrapInboxFixtureCreateRequest uses a safe asset type and Assets repo path", () => {
    assert.equal(INBOX_FIXTURE_CONTENT_TYPE, "percSimpleTextAsset");
    assert.equal(INBOX_FIXTURE_FOLDER_PATH, "//Folders/$System$/Assets");
    assert.deepEqual(wrapInboxFixtureCreateRequest(" qa_1 "), {
      ItemCreateRequest: {
        contentType: "percSimpleTextAsset",
        folderPath: "//Folders/$System$/Assets",
        name: "qa_1",
      },
    });
    assert.deepEqual(
      wrapInboxFixtureCreateRequest("n", "rffFile", "//Folders/$System$/Assets"),
      {
        ItemCreateRequest: {
          contentType: "rffFile",
          folderPath: "//Folders/$System$/Assets",
          name: "n",
        },
      },
    );
  });

  it("unwrapInboxFixtureCreateResult handles root-wrapped and flat results", () => {
    assert.deepEqual(
      unwrapInboxFixtureCreateResult({
        ItemCreateResult: {
          contentType: "percSimpleTextAsset",
          folderPath: "//Folders/$System$/Assets",
          itemId: "16777215-101-10001",
          name: "qa8650inbox_1",
        },
      }),
      {
        itemId: "16777215-101-10001",
        name: "qa8650inbox_1",
        contentType: "percSimpleTextAsset",
        folderPath: "//Folders/$System$/Assets",
      },
    );
    assert.deepEqual(
      unwrapInboxFixtureCreateResult({
        ItemId: "16777215-101-2",
        Name: "flat",
      }),
      {
        itemId: "16777215-101-2",
        name: "flat",
        contentType: "",
        folderPath: "",
      },
    );
    assert.deepEqual(unwrapInboxFixtureCreateResult(null), {
      itemId: "",
      name: "",
      contentType: "",
      folderPath: "",
    });
  });

  it("inboxFixtureCreateOk accepts only HTTP 200", () => {
    assert.equal(inboxFixtureCreateOk(200), true);
    assert.equal(inboxFixtureCreateOk(201), false);
    assert.equal(inboxFixtureCreateOk(500), false);
  });

  it("inboxViewExecuteChildren unwraps single object and array children", () => {
    assert.deepEqual(
      inboxViewExecuteChildren({
        ViewExecuteResult: {
          children: { id: "1", name: "one" },
          totalCount: 1,
        },
      }),
      [{ id: "1", name: "one" }],
    );
    assert.deepEqual(
      inboxViewExecuteChildren({
        ViewExecuteResult: {
          children: [
            { id: "1", name: "one" },
            { id: "2", name: "two" },
          ],
        },
      }),
      [
        { id: "1", name: "one" },
        { id: "2", name: "two" },
      ],
    );
    assert.deepEqual(
      inboxViewExecuteChildren({ ViewExecuteResult: { totalCount: 0 } }),
      [],
    );
    assert.deepEqual(inboxViewExecuteChildren(null), []);
  });

  it("inboxViewContainsFixture matches by item id or unique name", () => {
    const body = {
      ViewExecuteResult: {
        children: { id: "16777215-101-10001", name: "qa8650inbox_9" },
        totalCount: 1,
      },
    };
    assert.equal(
      inboxViewContainsFixture(body, { itemId: "16777215-101-10001" }),
      true,
    );
    assert.equal(
      inboxViewContainsFixture(body, { name: "qa8650inbox_9" }),
      true,
    );
    assert.equal(
      inboxViewContainsFixture(body, { itemId: "16777215-101-9", name: "other" }),
      false,
    );
    assert.equal(inboxViewContainsFixture(body, null), false);
    assert.equal(
      inboxViewContainsFixture({ ViewExecuteResult: { totalCount: 0 } }, {
        itemId: "1",
      }),
      false,
    );
  });

  it("fixture URLs encode recycle name and purge id", () => {
    assert.equal(
      inboxFixtureCreateUrl("http://127.0.0.1:9993/"),
      `http://127.0.0.1:9993${ITEM_CREATE_PATH}`,
    );
    assert.equal(
      inboxFixtureRecycleUrl("http://127.0.0.1:9993", "qa 1/x"),
      `http://127.0.0.1:9993${FOLDERS_ITEM_PATH}/Assets/qa%201%2Fx`,
    );
    assert.equal(
      inboxFixturePurgeUrl("http://127.0.0.1:9993/", "16777215-101-10001"),
      `http://127.0.0.1:9993${FOLDERS_RECYCLE_PATH}/16777215-101-10001`,
    );
  });
});
