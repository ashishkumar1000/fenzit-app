/**
 * Sentry privacy contract (app CLAUDE.md): crash reporting must never carry
 * default PII, session replay, screenshots, view hierarchy, logs or traces,
 * and must be disabled in development. Unexpected-error text is redacted
 * (emails and phone-like numbers) before it leaves the device, and breadcrumbs
 * that can carry typed text or on-screen labels (console, touch, ui.click) are
 * dropped while URLs lose their query string / fragment.
 *
 * The SDK itself is stubbed — `services/sentry.ts` executes `init()` at import
 * time, so the stubbed init captures the exact options the app ships.
 */
jest.mock("@sentry/react-native", () => {
  const init = jest.fn();
  return { __esModule: true, init, __initMock: init };
});
jest.mock("../config", () => ({
  SENTRY_DSN: "https://public@o1.ingest.sentry.io/42",
}));

import * as Sentry from "@sentry/react-native";
import "./sentry";

const initMock = (Sentry as unknown as { __initMock: jest.Mock }).__initMock;

interface SentryInitOptions {
  dsn: string;
  enabled: boolean;
  sendDefaultPii: boolean;
  enableLogs: boolean;
  tracesSampleRate: number;
  replaysSessionSampleRate: number;
  replaysOnErrorSampleRate: number;
  attachScreenshot: boolean;
  attachViewHierarchy: boolean;
  beforeSend: (event: Record<string, unknown>) => Record<string, unknown>;
  beforeBreadcrumb: (
    breadcrumb: Record<string, unknown>
  ) => Record<string, unknown> | null;
}

const options = initMock.mock.calls[0]?.[0] as SentryInitOptions;

describe("sentry.init privacy settings", () => {
  it("initializes exactly once with the configured DSN", () => {
    expect(initMock).toHaveBeenCalledTimes(1);
    expect(options.dsn).toBe("https://public@o1.ingest.sentry.io/42");
  });

  it("disables telemetry in development", () => {
    // Jest runs with __DEV__ = true — dev crashes must never reach the
    // production project.
    expect(__DEV__).toBe(true);
    expect(options.enabled).toBe(false);
  });

  it("turns off default PII, logs, traces, replay, screenshots and view hierarchy", () => {
    expect(options.sendDefaultPii).toBe(false);
    expect(options.enableLogs).toBe(false);
    expect(options.tracesSampleRate).toBe(0);
    expect(options.replaysSessionSampleRate).toBe(0);
    expect(options.replaysOnErrorSampleRate).toBe(0);
    expect(options.attachScreenshot).toBe(false);
    expect(options.attachViewHierarchy).toBe(false);
  });
});

describe("beforeSend redaction", () => {
  it("redacts emails and phone-like numbers from the event message", () => {
    const event = options.beforeSend({
      message: "Owner priya@example.com could not verify +91 9876543210",
    });

    expect(event.message).toBe("Owner [email] could not verify [phone]");
  });

  it("redacts every exception value that carries text", () => {
    const event = options.beforeSend({
      message: "crash",
      exception: {
        values: [
          { value: "login failed for ravi@example.com" },
          { value: "call 9876543210 failed" },
          { value: "" },
          { type: "TypeError" },
        ],
      },
    });

    const values = (
      event.exception as { values: Array<{ value?: string }> }
    ).values.map((entry) => entry.value);
    expect(values).toEqual([
      "login failed for [email]",
      "call [phone] failed",
      "",
      undefined,
    ]);
  });

  it("leaves events without a message or exception block intact", () => {
    const bare = { event_id: "1" };
    expect(options.beforeSend(bare)).toEqual({ event_id: "1" });

    const noValues = { message: "plain", exception: {} };
    expect(options.beforeSend(noValues)).toEqual({
      message: "plain",
      exception: {},
    });
  });
});

describe("beforeBreadcrumb filtering", () => {
  it.each(["console", "touch", "ui.click"])(
    "drops %s breadcrumbs (they can carry typed text or on-screen labels)",
    (category) => {
      expect(
        options.beforeBreadcrumb({ category, message: "secret text" })
      ).toBeNull();
    }
  );

  it("drops a breadcrumb missing its category only for the dropped categories", () => {
    const kept = options.beforeBreadcrumb({
      category: "navigation",
      data: { from: "Home" },
    });

    expect(kept).toEqual({ category: "navigation", data: { from: "Home" } });
  });

  it("keeps a breadcrumb with no category (not in the dropped set)", () => {
    expect(options.beforeBreadcrumb({ message: "app started" })).toEqual({
      message: "app started",
    });
  });

  it("strips query strings and fragments from a breadcrumb URL only", () => {
    const kept = options.beforeBreadcrumb({
      category: "http",
      data: {
        url: "https://api.fenzit.com/api/v1/jobs?token=abc#frag",
        method: "GET",
      },
    });

    expect(kept).toEqual({
      category: "http",
      data: { url: "https://api.fenzit.com/api/v1/jobs", method: "GET" },
    });
  });

  it("leaves non-string URL data untouched", () => {
    const data = { url: 42, method: "GET" };
    expect(options.beforeBreadcrumb({ category: "http", data })).toEqual({
      category: "http",
      data: { url: 42, method: "GET" },
    });
  });
});
