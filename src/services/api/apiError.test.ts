/**
 * Tests for the ApiError detail-extraction helper: the workflow 422 carries
 * `currentStep` at the top level of the error body (verified against
 * fenzit-be's GlobalExceptionFilter + workflow.service.ts) and the helper's
 * `undefined`-vs-`null` distinction is how callers tell "not a step error"
 * apart from "step error for a fresh job".
 */
import type { AxiosError } from "axios";
import {
  DEADLINE_ABORTED,
  FALLBACK_ERROR_MESSAGE,
  toApiError,
  workflowCurrentStep,
  type ApiError,
} from "./apiError";

function apiError(overrides: Partial<ApiError>): ApiError {
  return { status: 422, code: "REQUEST_ERROR", message: "x", ...overrides };
}

describe("workflowCurrentStep", () => {
  it("reads currentStep from details on an INVALID_WORKFLOW_STEP error", () => {
    const err = apiError({
      code: "INVALID_WORKFLOW_STEP",
      details: {
        statusCode: 422,
        error_code: "INVALID_WORKFLOW_STEP",
        currentStep: "arrived",
      },
    });
    expect(workflowCurrentStep(err)).toBe("arrived");
  });

  it("returns null (not undefined) when the body carries currentStep: null", () => {
    // currentStep is null while no step has been taken — a real wire state.
    const err = apiError({
      code: "INVALID_WORKFLOW_STEP",
      details: { error_code: "INVALID_WORKFLOW_STEP", currentStep: null },
    });
    expect(workflowCurrentStep(err)).toBeNull();
  });

  it("returns undefined for any other error code (not a reconcile case)", () => {
    const err = apiError({
      code: "JOB_NOT_MODIFIABLE",
      details: { error_code: "JOB_NOT_MODIFIABLE", currentStep: "arrived" },
    });
    expect(workflowCurrentStep(err)).toBeUndefined();
  });

  it("returns undefined when details are absent", () => {
    const err = apiError({ code: "INVALID_WORKFLOW_STEP" });
    expect(workflowCurrentStep(err)).toBeUndefined();
  });
});

function responseError(
  status: number,
  data: unknown = {},
  headers?: Record<string, unknown>
): ApiError {
  return toApiError({
    isAxiosError: true,
    response: { status, data, headers },
  } as unknown as AxiosError);
}

describe("toApiError status defaults", () => {
  it.each([
    [401, "UNAUTHORIZED", "Your session has expired. Please log in again."],
    [403, "FORBIDDEN", "You don't have permission to do that."],
    [404, "NOT_FOUND", "That couldn't be found."],
    [400, "REQUEST_ERROR", FALLBACK_ERROR_MESSAGE],
    [422, "REQUEST_ERROR", FALLBACK_ERROR_MESSAGE],
  ])(
    "%i without a backend envelope falls back to %s",
    (status, code, message) => {
      const err = responseError(status);
      expect(err.status).toBe(status);
      expect(err.code).toBe(code);
      expect(err.message).toBe(message);
    }
  );

  it("5xx without a backend envelope falls back to SERVER_ERROR and the server-down copy", () => {
    const err = responseError(503);
    expect(err.code).toBe("SERVER_ERROR");
    expect(err.message).toBe(
      "Something went wrong on our end. Please try again."
    );
  });

  it("calls onUnauthorized only for a 401 response and only after the payload is mapped", () => {
    const onUnauthorized = jest.fn();
    const err = toApiError(
      {
        isAxiosError: true,
        response: {
          status: 401,
          data: { error_code: "TOKEN_EXPIRED", message: "expired" },
        },
      } as unknown as AxiosError,
      onUnauthorized
    );

    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(err.code).toBe("TOKEN_EXPIRED");
    expect(err.message).toBe("expired");
  });

  it("never calls onUnauthorized for a non-401 failure", () => {
    const onUnauthorized = jest.fn();
    toApiError(
      {
        isAxiosError: true,
        response: { status: 403, data: {} },
      } as unknown as AxiosError,
      onUnauthorized
    );
    expect(onUnauthorized).not.toHaveBeenCalled();
  });
});

describe("toApiError network failures", () => {
  it("classifies a response-less error without timeout/cancel codes as NETWORK_ERROR", () => {
    const err = toApiError({ isAxiosError: true } as unknown as AxiosError);

    expect(err).toEqual({
      status: 0,
      code: "NETWORK_ERROR",
      message:
        "Could not reach the server. Check your connection and try again.",
    });
  });

  it("classifies ECONNABORTED as TIMEOUT even when the error is also cancel-shaped", () => {
    const err = toApiError({
      isAxiosError: true,
      code: "ECONNABORTED",
      __CANCEL__: true,
    } as unknown as AxiosError);

    expect(err.code).toBe("TIMEOUT");
    expect(err.status).toBe(0);
  });

  it("classifies a deadline-stamped abort as TIMEOUT even when it arrives cancel-shaped", () => {
    const err = toApiError({
      isAxiosError: true,
      code: "ERR_CANCELED",
      config: { [DEADLINE_ABORTED]: true },
    } as unknown as AxiosError);

    expect(err.code).toBe("TIMEOUT");
    expect(err.status).toBe(0);
  });

  it("classifies a plain ERR_CANCELED as CANCELLED, not TIMEOUT", () => {
    const err = toApiError({
      isAxiosError: true,
      code: "ERR_CANCELED",
    } as unknown as AxiosError);

    expect(err.code).toBe("CANCELLED");
    expect(err.status).toBe(0);
  });
});

describe("Retry-After parsing", () => {
  it.each([
    ["integer string header", { "retry-after": "30" }, 30],
    ["numeric header", { "retry-after": 45 }, 45],
    ["whitespace-padded string", { "retry-after": "  12  " }, 12],
  ])("parses %s into whole seconds", (_label, headers, expected) => {
    expect(responseError(429, {}, headers).retryAfterSeconds).toBe(expected);
  });

  it.each([
    ["zero", { "retry-after": "0" }],
    ["negative", { "retry-after": "-5" }],
    ["fractional", { "retry-after": "1.5" }],
    ["NaN text", { "retry-after": "soon" }],
    ["HTTP-date form", { "retry-after": "Wed, 21 Oct 2026 07:28:00 GMT" }],
    ["empty string", { "retry-after": "" }],
    ["null", { "retry-after": null }],
    ["missing header", {}],
  ])("leaves %s as undefined", (_label, headers) => {
    expect(responseError(429, {}, headers).retryAfterSeconds).toBeUndefined();
  });
});

describe("ValidationPipe message array boundaries", () => {
  it("falls back to the status-copy default when the validation array is empty", () => {
    const err = responseError(422, {
      error_code: "VALIDATION_ERROR",
      message: [],
    });

    expect(err.message).toBe(FALLBACK_ERROR_MESSAGE);
  });

  it("joins an array of messages into one sentence and ignores a whitespace-only string", () => {
    const arr = responseError(422, {
      error_code: "VALIDATION_ERROR",
      message: ["Name is required", "Phone is invalid"],
    });
    expect(arr.message).toBe("Name is required. Phone is invalid");

    const blank = responseError(404, { message: "   " });
    expect(blank.message).toBe("That couldn't be found.");
  });
});
