/**
 * The dev-client SMS skip, client side (spec-dev-client-sms-skip).
 *
 * A `debug`/`metroDebug` build sets `__DEV__`, and only those builds send
 * `X-Client-Channel: dev`. A release build must send no channel at all, because
 * an absent header is what the API reads as production.
 */
const g = globalThis as unknown as { __DEV__: boolean };
const originalDev = g.__DEV__;

function headersFor(dev: boolean): Record<string, string> {
  g.__DEV__ = dev;
  let headers: Record<string, string> = {};
  // The channel is decided once at module load, exactly as in a real build.
  jest.isolateModules(() => {
    const mod =
      require("./clientMetadata") as typeof import("./clientMetadata");
    headers = mod.clientMetadataHeaders();
  });
  return headers;
}

afterAll(() => {
  g.__DEV__ = originalDev;
});

describe("clientMetadataHeaders — dev-client channel", () => {
  it("a debug build marks its requests as a development client", () => {
    expect(headersFor(true)["X-Client-Channel"]).toBe("dev");
  });

  it("a release build sends no channel header, so the API treats it as production", () => {
    expect(headersFor(false)).not.toHaveProperty("X-Client-Channel");
  });

  it("leaves the app-identity headers in place on both builds", () => {
    for (const dev of [true, false]) {
      const headers = headersFor(dev);
      expect(headers).toMatchObject({
        "X-App-Version": expect.any(String),
        "X-App-Build": expect.any(String),
        "X-Platform": expect.any(String),
        "X-OS-Version": expect.any(String),
        "X-Device-Model": expect.any(String),
      });
    }
  });
});
