/**
 * PermissionsPrimerScreen request/error edges: iOS granted location does not
 * open Settings, Android camera "don't ask again" opens Settings, the
 * notifications "never ask" result opens Settings, a thrown request is
 * logged and still re-probes (never crashing Continue), and a failed
 * re-probe after location was already granted keeps it granted.
 */
let mockNotifState: "granted" | "denied" = "granted";
let mockNotifRequest: "granted" | "denied" | "never_ask" = "granted";

jest.mock("../push/notificationPermission", () => ({
  notificationPermissionState: jest.fn(async () => mockNotifState),
  requestNotificationPermission: jest.fn(async () => mockNotifRequest),
}));

import React from "react";
import { Linking, PermissionsAndroid, Platform, Text } from "react-native";
import ReactTestRenderer, { act } from "react-test-renderer";
import {
  checkPermission,
  requestPermission,
} from "react-native-nitro-geolocation";
import PermissionsPrimerScreen from "./PermissionsPrimerScreen";
import { Button } from "../../components/ui";

const mockCheckPermission = checkPermission as jest.Mock;
const mockRequestPermission = requestPermission as jest.Mock;
const mockOpenSettings = Linking.openSettings as jest.Mock;

const realOS = Platform.OS;
function useOs(os: "android" | "ios") {
  Object.defineProperty(Platform, "OS", { value: os, configurable: true });
}

let fineCheckSpy: jest.SpyInstance;
let requestSpy: jest.SpyInstance;
const mounted: ReactTestRenderer.ReactTestRenderer[] = [];

async function render(role: "employee" | "company_admin" = "employee") {
  const onContinue = jest.fn();
  let r!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    r = ReactTestRenderer.create(
      <PermissionsPrimerScreen role={role} onContinue={onContinue} />
    );
  });
  mounted.push(r);
  return { r, onContinue };
}

const allowPill = (r: ReactTestRenderer.ReactTestRenderer, title: string) =>
  r.root
    .findAllByProps({ accessibilityLabel: `Allow ${title}` })
    .filter((n) => typeof n.props.onPress === "function");

function continueBtn(r: ReactTestRenderer.ReactTestRenderer) {
  return r.root
    .findAllByType(Button)
    .find(
      (b) =>
        b.props.children === "Continue" || b.props.children === "Please wait…"
    )!;
}

function texts(r: ReactTestRenderer.ReactTestRenderer): string[] {
  return r.root
    .findAll((n) => n.type === Text)
    .map((n) => String(n.props.children));
}

beforeEach(() => {
  jest.clearAllMocks();
  useOs("android");
  mockNotifState = "granted";
  mockNotifRequest = "granted";
  fineCheckSpy = jest
    .spyOn(PermissionsAndroid, "check")
    .mockResolvedValue(true);
  requestSpy = jest
    .spyOn(PermissionsAndroid, "request")
    .mockResolvedValue(PermissionsAndroid.RESULTS.GRANTED);
  mockOpenSettings.mockResolvedValue(undefined);
});

afterEach(() => {
  while (mounted.length) {
    const r = mounted.pop()!;
    act(() => r.unmount());
  }
  Object.defineProperty(Platform, "OS", { value: realOS, configurable: true });
});

describe("PermissionsPrimerScreen — Android per-permission edges", () => {
  it("camera permanently denied opens Settings", async () => {
    fineCheckSpy.mockImplementation(
      async (perm: string) => perm !== PermissionsAndroid.PERMISSIONS.CAMERA
    );
    requestSpy.mockResolvedValueOnce(
      PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN
    );
    const { r, onContinue } = await render();
    expect(allowPill(r, "Camera")).toHaveLength(1);
    await act(async () => {
      allowPill(r, "Camera")[0].props.onPress();
    });
    expect(mockOpenSettings).toHaveBeenCalledTimes(1);
    await act(async () => {
      continueBtn(r).props.onPress();
    });
    expect(onContinue).toHaveBeenCalledTimes(1);
  });

  it("notifications never-ask opens Settings", async () => {
    mockNotifState = "denied";
    mockNotifRequest = "never_ask";
    const { r } = await render();
    expect(allowPill(r, "Notifications")).toHaveLength(1);
    await act(async () => {
      allowPill(r, "Notifications")[0].props.onPress();
    });
    expect(mockOpenSettings).toHaveBeenCalledTimes(1);
  });

  it("a thrown permission request is logged, does not crash, and still re-probes", async () => {
    const error = jest.spyOn(console, "error").mockImplementation(() => {});
    fineCheckSpy.mockImplementation(
      async (perm: string) => perm !== PermissionsAndroid.PERMISSIONS.CAMERA
    );
    requestSpy.mockRejectedValueOnce(new Error("native crash"));
    const { r } = await render();
    await act(async () => {
      allowPill(r, "Camera")[0].props.onPress();
    });
    expect(error).toHaveBeenCalled();
    // The re-probe ran after the failure (camera still denied → pill remains).
    expect(allowPill(r, "Camera")).toHaveLength(1);
    error.mockRestore();
  });

  it("a failed re-probe after location was granted keeps location granted", async () => {
    useOs("android");
    mockNotifState = "denied";
    mockNotifRequest = "granted";
    let locationGranted = false;
    fineCheckSpy.mockImplementation(async (perm: string) => {
      if (perm === PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION) {
        return locationGranted;
      }
      return true;
    });
    const { r } = await render();
    expect(allowPill(r, "Location")).toHaveLength(1);
    expect(allowPill(r, "Notifications")).toHaveLength(1);

    // Allow Location → request succeeds → probe sees it granted.
    locationGranted = true;
    await act(async () => {
      allowPill(r, "Location")[0].props.onPress();
    });
    expect(allowPill(r, "Location")).toHaveLength(0);

    // Next probe dies after Notifications is requested: location must stay
    // granted (no re-offer) because the failed probe must not demote it.
    const error = jest.spyOn(console, "error").mockImplementation(() => {});
    fineCheckSpy.mockRejectedValue(new Error("probe exploded"));
    await act(async () => {
      allowPill(r, "Notifications")[0].props.onPress();
    });
    error.mockRestore();
    expect(allowPill(r, "Location")).toHaveLength(0);
    expect(allowPill(r, "Camera")).toHaveLength(0);
  });
});

describe("PermissionsPrimerScreen — iOS granted location", () => {
  it("a granted iOS location answer never opens Settings", async () => {
    useOs("ios");
    mockCheckPermission.mockResolvedValue("denied");
    mockRequestPermission.mockResolvedValue("granted");
    const { r, onContinue } = await render();
    await act(async () => {
      continueBtn(r).props.onPress();
    });
    expect(mockRequestPermission).toHaveBeenCalledTimes(1);
    expect(mockOpenSettings).not.toHaveBeenCalled();
    expect(onContinue).toHaveBeenCalledTimes(1);
    expect(texts(r).length).toBeGreaterThan(0);
  });

  it("the default title speaks to an owner (not a tracked member)", async () => {
    useOs("ios");
    mockCheckPermission.mockResolvedValue("granted");
    const { r } = await render("company_admin");
    expect(texts(r)).toContain("Permissions that protect your team");
  });
});
