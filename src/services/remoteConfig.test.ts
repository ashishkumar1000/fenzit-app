import { Platform } from "react-native";
import {
  REMOTE_CONFIG_DEFAULTS,
  compareVersions,
  currentForceUpdatePlatform,
  getForceUpdateRule,
  getRemoteConfig,
  onRemoteConfigChange,
  refreshRemoteConfig,
  resetRemoteConfigForTests,
} from "./remoteConfig";
import { storage } from "./storage";

const mockBacking = new Map<string, string>();

jest.mock("./storage", () => ({
  storage: {
    getString: (key: string) => mockBacking.get(key),
    set: (key: string, value: string) => {
      mockBacking.set(key, value);
    },
  },
}));

const fetchMock = jest.fn();
const PERSISTED_KEY = "remoteConfig.v1";

beforeEach(() => {
  mockBacking.clear();
  fetchMock.mockReset();
  (global as Record<string, unknown>).fetch = fetchMock;
  resetRemoteConfigForTests();
});

const serveConfig = (config: unknown, ok = true) => {
  fetchMock.mockResolvedValue({ ok, json: async () => ({ config }) });
};

describe("remoteConfig merge semantics", () => {
  it("boots on the shipped defaults", () => {
    expect(getRemoteConfig()).toEqual(REMOTE_CONFIG_DEFAULTS);
  });

  it("overlays the persisted last-known-good values at load", () => {
    mockBacking.set(
      PERSISTED_KEY,
      JSON.stringify({ api_timeout_ms: 45000, maintenance_banner: "stale" })
    );
    resetRemoteConfigForTests();

    expect(getRemoteConfig().api_timeout_ms).toBe(45000);
    expect(getRemoteConfig().maintenance_banner).toBe("stale");
    // Untouched keys keep their shipped defaults (CAP-2: partial state, full
    // behavior).
    expect(getRemoteConfig().min_supported_version).toBe(
      REMOTE_CONFIG_DEFAULTS.min_supported_version
    );
  });

  it("applies fetched server values and persists them", async () => {
    serveConfig({
      min_supported_version: "2.0.0",
      api_timeout_ms: 45000,
      maintenance_banner: "hello",
      brand_new_unknown_key: { nested: true },
    });

    await expect(refreshRemoteConfig(true)).resolves.toBe(true);

    expect(getRemoteConfig().min_supported_version).toBe("2.0.0");
    expect(getRemoteConfig().api_timeout_ms).toBe(45000);
    expect(getRemoteConfig().maintenance_banner).toBe("hello");
    // Unknown keys are ignored, not stored — forward compatibility.
    expect(
      Object.keys(JSON.parse(mockBacking.get(PERSISTED_KEY) ?? "{}"))
    ).not.toContain("brand_new_unknown_key");
  });

  it("ignores keys whose type does not match the contract", async () => {
    serveConfig({ api_timeout_ms: "fast", min_supported_version: 5 });

    await expect(refreshRemoteConfig(true)).resolves.toBe(false);
    expect(getRemoteConfig()).toEqual(REMOTE_CONFIG_DEFAULTS);
  });

  it("ignores a malformed body shape", async () => {
    serveConfig("not-an-object");

    await expect(refreshRemoteConfig(true)).resolves.toBe(false);
    expect(getRemoteConfig()).toEqual(REMOTE_CONFIG_DEFAULTS);
  });
});

describe("remoteConfig failure handling (fail-open)", () => {
  it("keeps current values when the fetch throws", async () => {
    serveConfig({ maintenance_banner: "before" });
    await refreshRemoteConfig(true);

    fetchMock.mockRejectedValue(new Error("airplane mode"));
    await expect(refreshRemoteConfig(true)).resolves.toBe(false);

    expect(getRemoteConfig().maintenance_banner).toBe("before");
  });

  it("keeps current values on a non-OK response", async () => {
    serveConfig({ maintenance_banner: "before" });
    await refreshRemoteConfig(true);

    serveConfig({ maintenance_banner: "after" }, false);
    await expect(refreshRemoteConfig(true)).resolves.toBe(false);

    expect(getRemoteConfig().maintenance_banner).toBe("before");
  });
});

describe("remoteConfig refresh throttle", () => {
  it("skips a foreground refetch inside the interval; force fetches", async () => {
    serveConfig({ maintenance_banner: "x" });

    await expect(refreshRemoteConfig()).resolves.toBe(true);
    await expect(refreshRemoteConfig()).resolves.toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await expect(refreshRemoteConfig(true)).resolves.toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("a failed fetch does not suppress the next foreground retry", async () => {
    fetchMock.mockRejectedValueOnce(new Error("offline"));

    await expect(refreshRemoteConfig()).resolves.toBe(false);
    await expect(refreshRemoteConfig()).resolves.toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("a non-OK response does not suppress the next foreground retry", async () => {
    serveConfig({ maintenance_banner: "x" }, false);

    await expect(refreshRemoteConfig()).resolves.toBe(false);
    await expect(refreshRemoteConfig()).resolves.toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("remoteConfig change listeners", () => {
  it("notifies subscribers on an applied change and stops after unsubscribe", async () => {
    const seen: string[] = [];
    const unsubscribe = onRemoteConfigChange((values) => {
      seen.push(values.maintenance_banner);
    });

    serveConfig({ maintenance_banner: "v1" });
    await refreshRemoteConfig(true);
    unsubscribe();

    serveConfig({ maintenance_banner: "v2" });
    await refreshRemoteConfig(true);

    expect(seen).toEqual(["v1"]);
  });
});

describe("compareVersions", () => {
  it.each([
    ["1.0.0", "1.0.0", 0],
    ["1.0", "1.0.0", 0],
    ["1.0.0", "1.0", 0],
    ["2.0.0", "1.9.9", 1],
    ["1.10.0", "1.9.0", 1],
    ["1.0.1", "1.0.0", 1],
    ["1.0.1", "1.0", 1],
    ["0.9.0", "1.0.0", -1],
    ["1.0.0", "1.0.1", -1],
  ])("%s vs %s → %i", (a, b, expected) => {
    expect(compareVersions(a, b)).toBe(expected);
  });
});

describe("remoteConfig per-platform keys and legacy fallback", () => {
  it("accepts every known per-platform string value", async () => {
    serveConfig({
      min_supported_version: "9.0.0",
      min_supported_version_android: "2.0.0",
      min_supported_version_ios: "2.1.0",
      force_update_message_android: "Update Android",
      force_update_message_ios: "Update iOS",
      store_url_android:
        "https://play.google.com/store/apps/details?id=com.fenzit",
      store_url_ios: "https://apps.apple.com/app/id123",
      support_email: "help@fenzit.com",
      support_phone: "+91 90000 00000",
    });

    await expect(refreshRemoteConfig(true)).resolves.toBe(true);

    const values = getRemoteConfig();
    expect(values.min_supported_version_android).toBe("2.0.0");
    expect(values.min_supported_version_ios).toBe("2.1.0");
    expect(values.force_update_message_android).toBe("Update Android");
    expect(values.force_update_message_ios).toBe("Update iOS");
    expect(values.store_url_android).toBe(
      "https://play.google.com/store/apps/details?id=com.fenzit"
    );
    expect(values.store_url_ios).toBe("https://apps.apple.com/app/id123");
    expect(values.support_email).toBe("help@fenzit.com");
    expect(values.support_phone).toBe("+91 90000 00000");
  });

  it("ignores wrong-typed per-platform keys rather than poisoning state", async () => {
    serveConfig({
      min_supported_version_android: 42,
      min_supported_version_ios: false,
      force_update_message_android: null,
      force_update_message_ios: [],
      store_url_android: 7,
      store_url_ios: {},
      support_email: 123,
      support_phone: true,
    });

    await expect(refreshRemoteConfig(true)).resolves.toBe(false);
    expect(getRemoteConfig()).toEqual(REMOTE_CONFIG_DEFAULTS);
  });

  it("accepts force_update_message and every platform key when sent alone", async () => {
    serveConfig({
      min_supported_version_android: "1.2.0",
      min_supported_version_ios: "1.3.0",
      force_update_message: "Please update",
      force_update_message_android: "Update A",
      force_update_message_ios: "Update I",
      store_url_android: "https://a.example",
      store_url_ios: "https://i.example",
    });

    await expect(refreshRemoteConfig(true)).resolves.toBe(true);

    const values = getRemoteConfig();
    expect(values.force_update_message).toBe("Please update");
    expect(values.min_supported_version_android).toBe("1.2.0");
    expect(values.min_supported_version_ios).toBe("1.3.0");
    expect(values.force_update_message_android).toBe("Update A");
    expect(values.force_update_message_ios).toBe("Update I");
    expect(values.store_url_android).toBe("https://a.example");
    expect(values.store_url_ios).toBe("https://i.example");
  });

  it("legacy keys seed platform keys only when the platform key is absent", async () => {
    serveConfig({
      min_supported_version: "3.0.0",
      force_update_message: "Legacy update copy",
      min_supported_version_ios: "4.0.0",
    });

    await expect(refreshRemoteConfig(true)).resolves.toBe(true);

    const values = getRemoteConfig();
    // Android had no platform key, so it inherits the legacy values.
    expect(values.min_supported_version_android).toBe("3.0.0");
    expect(values.force_update_message_android).toBe("Legacy update copy");
    // iOS's explicit platform key wins over the legacy value, but its message
    // still falls back to the legacy message.
    expect(values.min_supported_version_ios).toBe("4.0.0");
    expect(values.force_update_message_ios).toBe("Legacy update copy");
  });

  it("ignores a non-finite api_timeout_ms and keeps the shipped timeout", async () => {
    serveConfig({
      api_timeout_ms: Infinity,
      maintenance_banner: "still applied",
    });

    await expect(refreshRemoteConfig(true)).resolves.toBe(true);

    expect(getRemoteConfig().api_timeout_ms).toBe(
      REMOTE_CONFIG_DEFAULTS.api_timeout_ms
    );
    expect(getRemoteConfig().maintenance_banner).toBe("still applied");
  });

  it("falls back to shipped defaults when persisted JSON is corrupt", () => {
    mockBacking.set(PERSISTED_KEY, "{not valid json");
    expect(() => resetRemoteConfigForTests()).not.toThrow();
    expect(getRemoteConfig()).toEqual(REMOTE_CONFIG_DEFAULTS);
  });

  it("still applies in-memory values and notifies when persistence throws", async () => {
    const setSpy = jest.spyOn(storage, "set").mockImplementationOnce(() => {
      throw new Error("disk full");
    });
    const seen: string[] = [];
    const unsubscribe = onRemoteConfigChange((values) => {
      seen.push(values.maintenance_banner);
    });

    serveConfig({ maintenance_banner: "live anyway" });
    try {
      await expect(refreshRemoteConfig(true)).resolves.toBe(true);
      expect(getRemoteConfig().maintenance_banner).toBe("live anyway");
      expect(seen).toEqual(["live anyway"]);
    } finally {
      unsubscribe();
      setSpy.mockRestore();
    }
  });
});

describe("getForceUpdateRule / currentForceUpdatePlatform", () => {
  const originalOs = Platform.OS;
  afterEach(() => {
    Object.defineProperty(Platform, "OS", {
      value: originalOs,
      configurable: true,
    });
  });

  it("maps the running platform to ios only when Platform.OS is ios", () => {
    Object.defineProperty(Platform, "OS", { value: "ios", configurable: true });
    expect(currentForceUpdatePlatform()).toBe("ios");
    Object.defineProperty(Platform, "OS", {
      value: "android",
      configurable: true,
    });
    expect(currentForceUpdatePlatform()).toBe("android");
  });

  it("returns the platform-specific minimum version, message and https store URL", () => {
    const config = {
      ...REMOTE_CONFIG_DEFAULTS,
      min_supported_version_android: " 2.0.0 ",
      min_supported_version_ios: " 2.1.0 ",
      force_update_message_android: " Android copy ",
      force_update_message_ios: " iOS copy ",
      store_url_android: " https://play.example/app ",
      store_url_ios: "https://apps.example/app",
    };

    expect(getForceUpdateRule("android", config)).toEqual({
      minVersion: "2.0.0",
      message: "Android copy",
      storeUrl: "https://play.example/app",
    });
    expect(getForceUpdateRule("ios", config)).toEqual({
      minVersion: "2.1.0",
      message: "iOS copy",
      storeUrl: "https://apps.example/app",
    });
  });

  it("falls back from an empty platform key to the legacy key, then to the default", () => {
    const legacyOnly = {
      ...REMOTE_CONFIG_DEFAULTS,
      min_supported_version: " 3.0.0 ",
      force_update_message: " Legacy copy ",
      min_supported_version_ios: "   ",
      force_update_message_ios: "",
      store_url_ios: "http://insecure.example/app",
    };

    expect(getForceUpdateRule("ios", legacyOnly)).toEqual({
      minVersion: "3.0.0",
      message: "Legacy copy",
      // A non-https URL is treated as not set so no bad link opens.
      storeUrl: "",
    });

    const allBlank = {
      ...REMOTE_CONFIG_DEFAULTS,
      min_supported_version: " ",
      force_update_message: " ",
      min_supported_version_android: "",
      force_update_message_android: "",
      store_url_android: "",
    };

    expect(getForceUpdateRule("android", allBlank)).toEqual({
      minVersion: REMOTE_CONFIG_DEFAULTS.min_supported_version,
      message: REMOTE_CONFIG_DEFAULTS.force_update_message,
      storeUrl: "",
    });
  });

  it("uses the current platform and live config by default", async () => {
    Object.defineProperty(Platform, "OS", {
      value: "ios",
      configurable: true,
    });
    serveConfig({
      min_supported_version_ios: "7.8.9",
      force_update_message_ios: "Server update copy",
      store_url_ios: "https://apps.example/ios",
    });
    await expect(refreshRemoteConfig(true)).resolves.toBe(true);

    expect(getForceUpdateRule()).toEqual({
      minVersion: "7.8.9",
      message: "Server update copy",
      storeUrl: "https://apps.example/ios",
    });
  });
});
