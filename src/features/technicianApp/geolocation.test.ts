/**
 * geolocation tests — the rethrow contract (location-services-off feature,
 * 2026-10-17): errors reach consumers as plain Errors with the SAME stable
 * messages as before the feature (byte-identical — useLocateMe and the
 * capture screens branch on that text), while the ORIGINAL native numeric
 * `.code` now rides along additively so deviceLocation.classifyCaptureFailure
 * can classify without string matching. Pins, per code:
 *
 *   1 → 'Location permission denied' + code 1
 *   2/4/5 → 'Location services unavailable' + the ORIGINAL code preserved
 *           (2/4/5 must stay distinct for the downstream services re-probe)
 *   3 → 'Location request timed out' + code 3
 *   codeless → 'Failed to get location: <message>' and NO code property
 *
 * Plus the capture ladder contract: only a TIMEOUT earns the second,
 * never-cached high-accuracy attempt (codes 1/2/4/5 fail fast after one
 * native call).
 */
jest.mock("react-native-nitro-geolocation", () => ({
  __esModule: true,
  requestPermission: jest.fn(async () => "granted"),
  getCurrentPosition: jest.fn(),
}));

import { getCurrentPosition as nativeGetCurrentPosition } from "react-native-nitro-geolocation";
import { requestPermission as nativeRequestPermission } from "react-native-nitro-geolocation";
import { PermissionsAndroid, Platform } from "react-native";
import {
  getCurrentPosition,
  LOCATION_PERMISSION_MESSAGE,
  requestLocationPermission,
} from "./geolocation";

const nativeMock = nativeGetCurrentPosition as jest.Mock;
const requestPermissionMock = nativeRequestPermission as jest.Mock;

function withCode(code: number, message: string): Error {
  return Object.assign(new Error(message), { code });
}

/** A well-formed fix for the success path. */
const FIX = {
  coords: { latitude: 12.9716, longitude: 77.5946, accuracy: 12 },
  provider: "fused",
};

beforeEach(() => {
  jest.resetAllMocks();
});

describe("the rethrow contract: stable messages + the native .code attached", () => {
  it('code 2 → "Location services unavailable" AND .code 2 preserved; fails fast (ONE native call)', async () => {
    nativeMock.mockRejectedValueOnce(withCode(2, "position unavailable"));

    await expect(getCurrentPosition()).rejects.toMatchObject({
      message: "Location services unavailable",
      code: 2,
    });
    expect(nativeMock).toHaveBeenCalledTimes(1);
  });

  it.each([4, 5])(
    "code %i keeps its OWN identity (same message, code NOT collapsed to 2)",
    async (code) => {
      nativeMock.mockRejectedValueOnce(withCode(code, "device-level"));

      await expect(getCurrentPosition()).rejects.toMatchObject({
        message: "Location services unavailable",
        code,
      });
      expect(nativeMock).toHaveBeenCalledTimes(1);
    }
  );

  it('code 1 → "Location permission denied" AND .code 1; fails fast', async () => {
    nativeMock.mockRejectedValueOnce(withCode(1, "permission denied"));

    await expect(getCurrentPosition()).rejects.toMatchObject({
      message: "Location permission denied",
      code: 1,
    });
    expect(nativeMock).toHaveBeenCalledTimes(1);
  });

  it('code 3 on BOTH attempts → "Location request timed out" AND .code 3 (the timeout is rethrown from the fallback)', async () => {
    nativeMock.mockRejectedValueOnce(withCode(3, "balanced timed out"));
    nativeMock.mockRejectedValueOnce(withCode(3, "high timed out"));

    await expect(getCurrentPosition()).rejects.toMatchObject({
      message: "Location request timed out",
      code: 3,
    });
    expect(nativeMock).toHaveBeenCalledTimes(2);
  });

  it('a CODELESS error → "Failed to get location: <message>" with NO code property', async () => {
    nativeMock.mockRejectedValueOnce(new Error("gps exploded"));

    const err = await getCurrentPosition().catch((e) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err.message).toBe("Failed to get location: gps exploded");
    expect(err.code).toBeUndefined();
  });
});

describe("the capture ladder (unchanged behavior, now code-aware)", () => {
  it("a timeout on attempt 1 earns the strict fallback; its success resolves the fix", async () => {
    nativeMock
      .mockRejectedValueOnce(withCode(3, "balanced timed out"))
      .mockResolvedValueOnce(FIX);

    await expect(getCurrentPosition()).resolves.toEqual({
      latitude: 12.9716,
      longitude: 77.5946,
      accuracy: 12,
    });

    const [fallbackOptions] = nativeMock.mock.calls[1] as [
      Record<string, unknown>,
    ];
    // The fallback is the never-cached high-accuracy strict request.
    expect(fallbackOptions).toMatchObject({
      accuracy: { android: "high" },
      maximumAge: 0,
    });
  });

  it("a healthy first attempt never attempts the fallback", async () => {
    nativeMock.mockResolvedValueOnce(FIX);

    await expect(getCurrentPosition()).resolves.toEqual({
      latitude: 12.9716,
      longitude: 77.5946,
      accuracy: 12,
    });
    expect(nativeMock).toHaveBeenCalledTimes(1);
  });

  it("missing coordinates in a resolved fix still throws (the guard, unchanged)", async () => {
    nativeMock.mockResolvedValueOnce({
      coords: { latitude: undefined, longitude: 77.5946, accuracy: 12 },
    });

    await expect(getCurrentPosition()).rejects.toThrow(
      "Invalid location data: missing coordinates"
    );
  });

  it("a resolved fix without a provider still resolves (provider is informational only)", async () => {
    const logSpy = jest.spyOn(console, "log").mockImplementation(() => {});
    nativeMock.mockResolvedValueOnce({
      coords: { latitude: 1, longitude: 2, accuracy: 3 },
    });
    await expect(getCurrentPosition()).resolves.toEqual({
      latitude: 1,
      longitude: 2,
      accuracy: 3,
    });
    logSpy.mockRestore();
  });

  it("a fallback error other than timeout maps to that error's own contract", async () => {
    nativeMock
      .mockRejectedValueOnce(withCode(3, "balanced timed out"))
      .mockRejectedValueOnce(withCode(1, "permission denied on retry"));
    await expect(getCurrentPosition()).rejects.toMatchObject({
      message: "Location permission denied",
      code: 1,
    });
    expect(nativeMock).toHaveBeenCalledTimes(2);
  });

  it("a codeless non-Error rejection falls back to String() in the message", async () => {
    nativeMock.mockRejectedValueOnce({});
    const err = await getCurrentPosition().catch((e) => e);
    expect(err.message).toBe("Failed to get location: [object Object]");
    expect(err.code).toBeUndefined();
  });

  it("a non-numeric native code is not treated as a numeric code", async () => {
    nativeMock.mockRejectedValueOnce(
      Object.assign(new Error("weird"), { code: "1" })
    );
    const err = await getCurrentPosition().catch((e) => e);
    expect(err.message).toBe("Failed to get location: weird");
    expect(err.code).toBeUndefined();
  });
});

describe("requestLocationPermission — Android", () => {
  const realOs = Platform.OS;
  let checkSpy: jest.SpyInstance;
  let requestSpy: jest.SpyInstance;
  let errorSpy: jest.SpyInstance;

  beforeEach(() => {
    Object.defineProperty(Platform, "OS", {
      value: "android",
      configurable: true,
      writable: true,
    });
    checkSpy = jest
      .spyOn(PermissionsAndroid, "check")
      .mockResolvedValue(false as never);
    requestSpy = jest
      .spyOn(PermissionsAndroid, "request")
      .mockResolvedValue(PermissionsAndroid.RESULTS.GRANTED as never);
    errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    Object.defineProperty(Platform, "OS", {
      value: realOs,
      configurable: true,
      writable: true,
    });
    checkSpy.mockRestore();
    requestSpy.mockRestore();
    errorSpy.mockRestore();
  });

  it("already-granted FINE location returns granted without prompting", async () => {
    checkSpy.mockResolvedValue(true as never);
    await expect(requestLocationPermission()).resolves.toEqual({
      status: "granted",
    });
    expect(PermissionsAndroid.check).toHaveBeenCalledWith(
      PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION
    );
    expect(PermissionsAndroid.request).not.toHaveBeenCalled();
  });

  it("prompts with the contractual copy and returns granted when the OS allows it", async () => {
    await expect(requestLocationPermission()).resolves.toEqual({
      status: "granted",
    });
    expect(PermissionsAndroid.request).toHaveBeenCalledWith(
      PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
      {
        title: "Location Permission",
        message: LOCATION_PERMISSION_MESSAGE,
        buttonPositive: "Allow",
        buttonNegative: "Cancel",
      }
    );
  });

  it("a denied prompt returns the Android denial copy", async () => {
    requestSpy.mockResolvedValue(PermissionsAndroid.RESULTS.DENIED as never);
    await expect(requestLocationPermission()).resolves.toEqual({
      status: "denied",
      error:
        "Location permission denied. Go to Settings to enable location access.",
    });
  });

  it("a never-ask result is still denied (only RESULTS.GRANTED grants)", async () => {
    requestSpy.mockResolvedValue(
      PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN as never
    );
    await expect(requestLocationPermission()).resolves.toMatchObject({
      status: "denied",
    });
  });

  it("a check rejection is rethrown and logged", async () => {
    checkSpy.mockRejectedValueOnce(new Error("bridge down"));
    await expect(requestLocationPermission()).rejects.toThrow("bridge down");
    expect(errorSpy).toHaveBeenCalled();
  });

  it("a request rejection is rethrown and logged", async () => {
    requestSpy.mockRejectedValueOnce(new Error("prompt crashed"));
    await expect(requestLocationPermission()).rejects.toThrow("prompt crashed");
    expect(errorSpy).toHaveBeenCalled();
  });
});

describe("requestLocationPermission — iOS", () => {
  const realOs = Platform.OS;
  let errorSpy: jest.SpyInstance;

  beforeEach(() => {
    Object.defineProperty(Platform, "OS", {
      value: "ios",
      configurable: true,
      writable: true,
    });
    errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    Object.defineProperty(Platform, "OS", {
      value: realOs,
      configurable: true,
      writable: true,
    });
    errorSpy.mockRestore();
  });

  it("granted maps straight to a clean granted outcome", async () => {
    requestPermissionMock.mockResolvedValueOnce("granted");
    await expect(requestLocationPermission()).resolves.toEqual({
      status: "granted",
    });
  });

  it("denied maps to denied with the iOS Settings copy", async () => {
    requestPermissionMock.mockResolvedValueOnce("denied");
    await expect(requestLocationPermission()).resolves.toEqual({
      status: "denied",
      error:
        'Location access was denied. Go to Settings and select "Allow While Using App".',
    });
  });

  it("undetermined is treated as denied (never silently granted)", async () => {
    requestPermissionMock.mockResolvedValueOnce("undetermined");
    await expect(requestLocationPermission()).resolves.toMatchObject({
      status: "denied",
    });
  });

  it("a native authorization rejection is rethrown and logged", async () => {
    requestPermissionMock.mockRejectedValueOnce(new Error("auth bridge down"));
    await expect(requestLocationPermission()).rejects.toThrow(
      "auth bridge down"
    );
    expect(errorSpy).toHaveBeenCalled();
  });
});
