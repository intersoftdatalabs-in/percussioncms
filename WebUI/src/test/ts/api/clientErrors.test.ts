/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { describe, expect, it } from "vitest";
import {
  extractRestErrorMessage,
  formatApiError,
  SessionRedirectError,
  type ApiError,
} from "../../../main/ts/api/client";

describe("extractRestErrorMessage", () => {
  it("returns plain string bodies", () => {
    expect(extractRestErrorMessage("No file sent")).toBe("No file sent");
    expect(extractRestErrorMessage("  ")).toBeUndefined();
  });

  it("reads RestError message / detailMessage", () => {
    expect(
      extractRestErrorMessage({
        errorCode: 99,
        errorType: "WebApplicationException",
        message: "Control not found",
        detailMessage: "ignored when message present",
      }),
    ).toBe("Control not found");
    expect(
      extractRestErrorMessage({
        errorCode: 99,
        detailMessage: "only detail",
      }),
    ).toBe("only detail");
  });

  it("unwraps Jackson Error root", () => {
    expect(
      extractRestErrorMessage({
        Error: {
          errorCode: 99,
          message: "adaptor boom",
          detailMessage: "IllegalStateException: adaptor boom",
        },
      }),
    ).toBe("adaptor boom");
  });

  it("unwraps legacy pkgmgt Response error envelope", () => {
    expect(
      extractRestErrorMessage({
        Response: { type: "FAILURE", message: "Package name is required." },
      }),
    ).toBe("Package name is required.");
    expect(
      extractRestErrorMessage({
        response: { type: "FAILURE", message: "Fields invalid" },
      }),
    ).toBe("Fields invalid");
  });

  // Characterization tests (#8600): pin every current branch of
  // extractRestErrorMessage before the behavior-preserving complexity
  // extraction, so the refactor cannot silently change precedence,
  // trimming, or fallthrough semantics.

  it("trims plain string bodies and rejects empty / non-object bodies", () => {
    expect(extractRestErrorMessage("  boom  ")).toBe("boom");
    expect(extractRestErrorMessage("")).toBeUndefined();
    expect(extractRestErrorMessage(null)).toBeUndefined();
    expect(extractRestErrorMessage(undefined)).toBeUndefined();
    expect(extractRestErrorMessage(42)).toBeUndefined();
    expect(extractRestErrorMessage(true)).toBeUndefined();
    expect(extractRestErrorMessage(["boom"])).toBeUndefined();
    expect(extractRestErrorMessage({})).toBeUndefined();
  });

  it("prefers direct message > detailMessage > detail, skipping blanks/non-strings", () => {
    expect(
      extractRestErrorMessage({
        message: "  ",
        detailMessage: "  detail  ",
        detail: "detail alias ignored",
      }),
    ).toBe("detail");
    expect(
      extractRestErrorMessage({ message: 42, detail: "fallback-detail" }),
    ).toBe("fallback-detail");
    expect(extractRestErrorMessage({ detail: "only detail alias" })).toBe(
      "only detail alias",
    );
    expect(
      extractRestErrorMessage({
        message: "direct",
        Error: { message: "wrap ignored" },
      }),
    ).toBe("direct");
  });

  it("checks wrap keys in Error/error/RestError/restError/Response/response order", () => {
    const wraps = [
      ["Error", "e1"],
      ["error", "e2"],
      ["RestError", "e3"],
      ["restError", "e4"],
      ["Response", "e5"],
      ["response", "e6"],
    ] as const;
    for (const [key, msg] of wraps) {
      expect(extractRestErrorMessage({ [key]: { message: msg } })).toBe(msg);
      expect(
        extractRestErrorMessage({ [key]: { detailMessage: `${msg}-detail` } }),
      ).toBe(`${msg}-detail`);
      expect(extractRestErrorMessage({ [key]: { detail: `${msg}-alias` } })).toBe(
        `${msg}-alias`,
      );
    }
    // Earlier wrap key wins over a later one.
    expect(
      extractRestErrorMessage({
        Response: { message: "resp" },
        Error: { message: "err" },
      }),
    ).toBe("err");
    // Blank nested message falls through to a later wrap key.
    expect(
      extractRestErrorMessage({
        Error: { message: "  " },
        RestError: { detail: "later" },
      }),
    ).toBe("later");
    // A non-record wrap value is skipped, not treated as a string body.
    expect(
      extractRestErrorMessage({
        Error: "boom",
        RestError: { message: "later" },
      }),
    ).toBe("later");
    // A record wrap with no message keys falls through.
    expect(
      extractRestErrorMessage({
        Error: { code: 1 },
        response: { message: "resp-later" },
      }),
    ).toBe("resp-later");
    // Wrapped message wins over the Errors envelope.
    expect(
      extractRestErrorMessage({
        Error: { message: "wrap" },
        Errors: { globalError: { defaultMessage: "errors" } },
      }),
    ).toBe("wrap");
  });

  it("reads Errors root keys without globalError and lowercase errors", () => {
    expect(
      extractRestErrorMessage({
        Errors: { message: "root message", defaultMessage: "ignored" },
      }),
    ).toBe("root message");
    expect(
      extractRestErrorMessage({
        Errors: { defaultMessage: "root default", detail: "ignored" },
      }),
    ).toBe("root default");
    expect(extractRestErrorMessage({ Errors: { detail: "root detail" } })).toBe(
      "root detail",
    );
    expect(
      extractRestErrorMessage({
        errors: { globalError: { message: "lower global" } },
      }),
    ).toBe("lower global");
    // Capital Errors record wins the ?? slot even when it yields nothing.
    expect(
      extractRestErrorMessage({
        Errors: { globalError: {} },
        errors: { globalError: { message: "lower ignored" } },
      }),
    ).toBeUndefined();
    // Non-record globalError falls back to Errors root keys.
    expect(
      extractRestErrorMessage({
        Errors: { globalError: "nope", message: "root wins" },
      }),
    ).toBe("root wins");
  });

  it("reads globalError keys in defaultMessage > message > detailMessage > detail order", () => {
    expect(
      extractRestErrorMessage({
        Errors: {
          globalError: {
            defaultMessage: "dm",
            message: "m",
            detailMessage: "detailmsg",
            detail: "d",
          },
        },
      }),
    ).toBe("dm");
    expect(
      extractRestErrorMessage({
        Errors: { globalError: { message: "m2", detailMessage: "ignored" } },
      }),
    ).toBe("m2");
    expect(
      extractRestErrorMessage({
        Errors: { globalError: { detailMessage: "dm3", detail: "ignored" } },
      }),
    ).toBe("dm3");
    expect(
      extractRestErrorMessage({ Errors: { globalError: { detail: "d4" } } }),
    ).toBe("d4");
    expect(
      extractRestErrorMessage({
        Errors: { globalError: { defaultMessage: "  ", message: "  msg " } },
      }),
    ).toBe("msg");
  });

  it("does not fall back to Errors root keys when globalError is present but empty", () => {
    expect(
      extractRestErrorMessage({
        Errors: { globalError: {}, message: "root ignored" },
      }),
    ).toBeUndefined();
  });

  it("reads globalError.cause and nested errorCause messages", () => {
    expect(
      extractRestErrorMessage({
        Errors: { globalError: { cause: { message: "cause msg" } } },
      }),
    ).toBe("cause msg");
    expect(
      extractRestErrorMessage({
        Errors: { globalError: { cause: { localizedMessage: "cause loc" } } },
      }),
    ).toBe("cause loc");
    // Nested errorCause wins over cause.message.
    expect(
      extractRestErrorMessage({
        Errors: {
          globalError: {
            cause: { message: "cause", errorCause: { message: "nested" } },
          },
        },
      }),
    ).toBe("nested");
    expect(
      extractRestErrorMessage({
        Errors: {
          globalError: {
            cause: {
              message: "cause",
              errorCause: { localizedMessage: "nested loc" },
            },
          },
        },
      }),
    ).toBe("nested loc");
    // Blank nested message falls back to cause.message.
    expect(
      extractRestErrorMessage({
        Errors: {
          globalError: {
            cause: { message: "cause fallback", errorCause: { message: "  " } },
          },
        },
      }),
    ).toBe("cause fallback");
    expect(
      extractRestErrorMessage({
        Errors: { globalError: { cause: "nope" } },
      }),
    ).toBeUndefined();
    expect(
      extractRestErrorMessage({
        Errors: {
          globalError: { cause: { message: "cause only", errorCause: "nope" } },
        },
      }),
    ).toBe("cause only");
    expect(
      extractRestErrorMessage({
        Errors: { globalError: { cause: { code: 1 } } },
      }),
    ).toBeUndefined();
  });

  it("reads only PathItem[0] Errors envelope, capital then lowercase", () => {
    expect(
      extractRestErrorMessage({
        PathItem: [{ errors: { globalError: { message: "path lower" } } }],
      }),
    ).toBe("path lower");
    // Capital Errors inside PathItem[0] wins the ?? slot even if empty.
    expect(
      extractRestErrorMessage({
        PathItem: [
          {
            Errors: { globalError: {} },
            errors: { globalError: { message: "lower ignored" } },
          },
        ],
      }),
    ).toBeUndefined();
    expect(extractRestErrorMessage({ PathItem: [] })).toBeUndefined();
    expect(extractRestErrorMessage({ PathItem: "nope" })).toBeUndefined();
    expect(
      extractRestErrorMessage({
        PathItem: ["nope", { Errors: { globalError: { message: "second" } } }],
      }),
    ).toBeUndefined();
    expect(
      extractRestErrorMessage({
        PathItem: [
          { Errors: { globalError: {} } },
          { Errors: { globalError: { message: "second ignored" } } },
        ],
      }),
    ).toBeUndefined();
    // Errors root yielding nothing falls through to PathItem.
    expect(
      extractRestErrorMessage({
        Errors: { globalError: {} },
        PathItem: [
          { Errors: { globalError: { defaultMessage: "path fallback" } } },
        ],
      }),
    ).toBe("path fallback");
    // Errors root yielding a message wins over PathItem.
    expect(
      extractRestErrorMessage({
        Errors: { globalError: { defaultMessage: "root wins" } },
        PathItem: [
          { Errors: { globalError: { defaultMessage: "path loses" } } },
        ],
      }),
    ).toBe("root wins");
  });

  it("unwraps sitemanage PSErrors / PathItem error envelope (#3196)", () => {
    expect(
      extractRestErrorMessage({
        Errors: {
          globalError: {
            defaultMessage: "1 counts of IllegalAnnotationExceptions",
            code: "jakarta.ws.rs.InternalServerErrorException",
          },
        },
      }),
    ).toBe("1 counts of IllegalAnnotationExceptions");
    expect(
      extractRestErrorMessage({
        PathItem: [
          {
            Errors: {
              globalError: {
                cause: {
                  message: "HTTP 500 Internal Server Error",
                  errorCause: {
                    message: "1 counts of IllegalAnnotationExceptions",
                  },
                },
              },
            },
          },
        ],
      }),
    ).toBe("1 counts of IllegalAnnotationExceptions");
  });
});

describe("formatApiError RestError alignment", () => {
  it("surfaces RestError.message from ApiError body", () => {
    const err: ApiError = {
      status: 404,
      statusText: "Not Found",
      body: {
        errorCode: 99,
        errorType: "WebApplicationException",
        message: "Control not found",
        detailMessage: null,
      },
    };
    expect(formatApiError(err, "Request failed")).toBe("Control not found");
  });

  it("falls back to HTTP status chrome when body has no message", () => {
    const err: ApiError = {
      status: 503,
      statusText: "Service Unavailable",
      body: null,
    };
    expect(formatApiError(err, "Request failed")).toBe(
      "Request failed (HTTP 503 Service Unavailable)",
    );
  });

  it("returns fallback for non-Error throws and shapeless values", () => {
    expect(formatApiError(null)).toBe("Request failed");
    expect(formatApiError(undefined, "fb")).toBe("fb");
    expect(formatApiError("boom string throw", "fb")).toBe("fb");
    expect(formatApiError(42, "fb")).toBe("fb");
    expect(formatApiError({}, "fb")).toBe("fb");
    expect(formatApiError({ status: "500" }, "fb")).toBe("fb");
    expect(formatApiError(new Error(""), "fb")).toBe("fb");
  });

  it("formats ApiError chrome without statusText and with a string body", () => {
    expect(
      formatApiError({ status: 500, statusText: "", body: null }, "fb"),
    ).toBe("fb (HTTP 500)");
    expect(
      formatApiError(
        { status: 400, statusText: "Bad Request", body: "  plain body  " },
        "fb",
      ),
    ).toBe("plain body");
    // SessionRedirectError returns the fallback, not its own message.
    expect(formatApiError(new SessionRedirectError("custom"), "fb")).toBe("fb");
  });

  it("keeps SessionRedirectError and plain Error paths", () => {
    expect(formatApiError(new SessionRedirectError(), "fallback")).toBe(
      "fallback",
    );
    expect(formatApiError(new Error("network down"), "fallback")).toBe(
      "network down",
    );
  });
});
