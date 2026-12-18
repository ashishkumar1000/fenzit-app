/**
 * MapPinPickerScreen — behaviour beyond the customer-pin and services-off
 * suites:
 *  - the map-failed deadline swaps to the fallback and Retry restarts it;
 *    a successful load cancels the deadline;
 *  - header back and search-open wiring;
 *  - Android-only silent initial fix: granted → applies the fix (placed +
 *    gpsVerified); denied/failed → stays unplaced and Confirm asks to place;
 *    skipped on iOS and when an initial pin is supplied;
 *  - a user gesture moving the pin clears gpsVerified, while a pinch about
 *    the fix keeps it; Confirm during a pan returns the live pin;
 *  - a plus-code-only reverse address is treated as no address.
 */
jest.mock("react-native-maps", () => ({
  __esModule: true,
  default: () => null,
  Circle: () => null,
}));

jest.mock("../../../services", () => ({
  placesService: {
    reverse: jest.fn(),
  },
}));

jest.mock("../../addressPicker/AddressPickerSheet", () => {
  const ReactLib = require("react");
  const { View } = require("react-native");
  return {
    __esModule: true,
    default: (props: Record<string, unknown>) =>
      ReactLib.createElement(View, {
        testID: "address-picker-sheet",
        ...props,
      }),
  };
});

jest.mock("../../technicianApp/geolocation", () => ({
  requestLocationPermission: jest.fn(),
  getCurrentPosition: jest.fn(),
}));

jest.mock("react-native-nitro-geolocation", () => ({
  __esModule: true,
  requestPermission: jest.fn(async () => "granted"),
  getCurrentPosition: jest.fn(),
  checkPermission: jest.fn(async () => "granted"),
  hasServicesEnabled: jest.fn(async () => true),
  requestLocationSettings: jest.fn(async () => ({
    locationServicesEnabled: true,
  })),
}));

import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { PermissionsAndroid, Platform, Text } from "react-native";
import { getCurrentPosition } from "../../technicianApp/geolocation";
import { placesService } from "../../../services";
import { Button } from "../../../components/ui";
import PickerMapArea from "./PickerMapArea";
import MapPinPickerScreen, { MAP_LOAD_DEADLINE_MS } from "./MapPinPickerScreen";

const reverseMock = placesService.reverse as jest.Mock;
const fixMock = getCurrentPosition as jest.Mock;

const mounted: ReactTestRenderer.ReactTestRenderer[] = [];

function renderPicker(params?: Record<string, unknown>) {
  const navigation = { goBack: jest.fn(), popTo: jest.fn() };
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(
      <MapPinPickerScreen
        navigation={navigation as never}
        route={{ params } as never}
      />
    );
  });
  mounted.push(renderer);
  return { root: renderer.root, navigation, renderer };
}

async function flush(times = 6) {
  await act(async () => {
    for (let i = 0; i < times; i++) await Promise.resolve();
  });
}

function mapProps(root: ReactTestRenderer.ReactTestInstance) {
  return root.findByType(PickerMapArea).props as Record<string, jest.Mock>;
}

function confirmLocation(root: ReactTestRenderer.ReactTestInstance) {
  const button = root
    .findAllByType(Button)
    .find((b) => b.props.children === "Confirm location");
  if (!button) throw new Error("Confirm button not found");
  act(() => {
    button.props.onPress?.();
  });
}

function hasText(root: ReactTestRenderer.ReactTestInstance, part: string) {
  return root.findAllByType(Text).some((t) => {
    const c = t.props.children;
    const flat = Array.isArray(c) ? c.map(String).join("") : String(c ?? "");
    return flat.includes(part);
  });
}

const realOs = Platform.OS;
function useOs(os: "android" | "ios") {
  Object.defineProperty(Platform, "OS", { value: os, configurable: true });
}

let checkSpy: jest.SpyInstance;

beforeEach(() => {
  jest.clearAllMocks();
  useOs("ios");
  checkSpy = jest
    .spyOn(PermissionsAndroid, "check")
    .mockResolvedValue(true as never);
  reverseMock.mockResolvedValue({ formattedAddress: "Baner Road, Pune" });
  fixMock.mockResolvedValue({ latitude: 18.52, longitude: 73.85 });
});

afterEach(() => {
  act(() => mounted.forEach((r) => r.unmount()));
  mounted.length = 0;
  checkSpy.mockRestore();
  Object.defineProperty(Platform, "OS", { value: realOs, configurable: true });
  jest.useRealTimers();
});

describe("MapPinPickerScreen map-failed deadline + retry", () => {
  it("shows Map unavailable only once the deadline passes and Retry restarts the 10s deadline", () => {
    jest.useFakeTimers();
    const { root } = renderPicker({
      mode: "office",
      initialLatitude: 12.9716,
      initialLongitude: 77.5946,
    });

    expect(hasText(root, "Map unavailable")).toBe(false);
    act(() => {
      jest.advanceTimersByTime(MAP_LOAD_DEADLINE_MS - 1);
    });
    expect(hasText(root, "Map unavailable")).toBe(false);
    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(hasText(root, "Map unavailable")).toBe(true);

    // Retry clears the fallback AND re-arms the full deadline — without the
    // deadline restart the map would never be flagged again on this attempt.
    act(() => mapProps(root).onRetry());
    expect(hasText(root, "Map unavailable")).toBe(false);
    act(() => {
      jest.advanceTimersByTime(MAP_LOAD_DEADLINE_MS - 1);
    });
    expect(hasText(root, "Map unavailable")).toBe(false);
    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(hasText(root, "Map unavailable")).toBe(true);
  });

  it("a map load cancels the failure deadline", () => {
    jest.useFakeTimers();
    const { root } = renderPicker({
      mode: "office",
      initialLatitude: 12.9716,
      initialLongitude: 77.5946,
    });
    act(() => mapProps(root).onMapLoaded());
    act(() => {
      jest.advanceTimersByTime(MAP_LOAD_DEADLINE_MS * 2);
    });
    expect(hasText(root, "Map unavailable")).toBe(false);
  });

  it("the Retry button in the fallback re-mounts the map and restarts the deadline", () => {
    jest.useFakeTimers();
    const { root } = renderPicker({
      mode: "office",
      initialLatitude: 12.9716,
      initialLongitude: 77.5946,
    });
    act(() => {
      jest.advanceTimersByTime(MAP_LOAD_DEADLINE_MS);
    });
    const retry = root
      .findAllByType(Button)
      .find((b) => b.props.children === "Retry map");
    act(() => retry?.props.onPress());
    expect(mapProps(root).mapFailed).toBe(false);
    act(() => {
      jest.advanceTimersByTime(MAP_LOAD_DEADLINE_MS);
    });
    expect(hasText(root, "Map unavailable")).toBe(true);
  });
});

describe("MapPinPickerScreen navigation + search wiring", () => {
  it("header back calls goBack", () => {
    const { root, navigation } = renderPicker({
      mode: "office",
      initialLatitude: 12.9716,
      initialLongitude: 77.5946,
    });
    const back = root
      .findAll(
        (n) =>
          n.props?.label === "Go back" && typeof n.props.onPress === "function"
      )
      .at(-1)!;
    act(() => back.props.onPress());
    expect(navigation.goBack).toHaveBeenCalledTimes(1);
  });

  it("the map search control opens the address sheet", () => {
    const { root } = renderPicker({ mode: "office" });
    const sheet = () => root.findByProps({ testID: "address-picker-sheet" });
    expect(sheet().props.visible).toBe(false);
    act(() => mapProps(root).onOpenSearch());
    expect(sheet().props.visible).toBe(true);
  });

  it("missing route params default to office mode with a 100m radius and default centre", () => {
    const { root, navigation } = renderPicker(undefined);
    expect(hasText(root, "Place office pin")).toBe(true);
    // Untouched default centre must not be saveable.
    confirmLocation(root);
    expect(navigation.popTo).not.toHaveBeenCalled();
    expect(hasText(root, "place the pin")).toBe(true);
  });
});

describe("MapPinPickerScreen Android silent initial fix", () => {
  it("a granted permission applies the device fix and marks it placed + GPS verified", async () => {
    useOs("android");
    const { root, navigation } = renderPicker({ mode: "office" });

    await flush();

    expect(checkSpy).toHaveBeenCalledWith(
      PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION
    );
    expect(fixMock).toHaveBeenCalledTimes(1);
    confirmLocation(root);
    expect(navigation.popTo).toHaveBeenCalledWith(
      "OfficeForm",
      expect.objectContaining({
        pickedLocation: expect.objectContaining({
          latitude: 18.52,
          longitude: 73.85,
          radiusM: 100,
          gpsVerified: true,
        }),
      }),
      { merge: true }
    );
  });

  it("a denied permission skips the fix and leaves the pin unplaced", async () => {
    useOs("android");
    checkSpy.mockResolvedValue(false as never);
    const { root, navigation } = renderPicker({ mode: "office" });

    await flush();

    expect(fixMock).not.toHaveBeenCalled();
    confirmLocation(root);
    expect(navigation.popTo).not.toHaveBeenCalled();
    expect(hasText(root, "place the pin")).toBe(true);
  });

  it("a failing initial fix is swallowed silently", async () => {
    useOs("android");
    fixMock.mockRejectedValue(new Error("no fix"));
    const { root, navigation } = renderPicker({ mode: "office" });

    await flush();

    confirmLocation(root);
    expect(navigation.popTo).not.toHaveBeenCalled();
    expect(hasText(root, "place the pin")).toBe(true);
  });

  it("iOS never probes or requests a silent fix", async () => {
    useOs("ios");
    renderPicker({ mode: "office" });
    await flush();
    expect(checkSpy).not.toHaveBeenCalled();
    expect(fixMock).not.toHaveBeenCalled();
  });

  it("an existing initial pin suppresses the silent fix", async () => {
    useOs("android");
    renderPicker({
      mode: "office",
      initialLatitude: 12.9716,
      initialLongitude: 77.5946,
    });
    await flush();
    expect(checkSpy).not.toHaveBeenCalled();
    expect(fixMock).not.toHaveBeenCalled();
  });
});

describe("MapPinPickerScreen gesture provenance + live pin", () => {
  it("a gesture moving away from the device fix clears gpsVerified", async () => {
    useOs("android");
    const { root, navigation } = renderPicker({ mode: "office" });
    await flush();

    act(() =>
      mapProps(root).onRegionChangeComplete(
        { latitude: 18.6, longitude: 73.9 },
        { isGesture: true }
      )
    );

    confirmLocation(root);
    expect(navigation.popTo).toHaveBeenCalledWith(
      "OfficeForm",
      expect.objectContaining({
        pickedLocation: expect.objectContaining({
          latitude: 18.6,
          longitude: 73.9,
          gpsVerified: false,
        }),
      }),
      { merge: true }
    );
  });

  it("a pinch about the device fix keeps gpsVerified", async () => {
    useOs("android");
    const { root, navigation } = renderPicker({ mode: "office" });
    await flush();

    act(() =>
      mapProps(root).onRegionChangeComplete(
        { latitude: 18.52, longitude: 73.85 },
        { isGesture: true }
      )
    );

    confirmLocation(root);
    expect(navigation.popTo.mock.calls[0][1].pickedLocation.gpsVerified).toBe(
      true
    );
  });

  it("a programmatic settle (no gesture) never changes provenance", async () => {
    useOs("android");
    const { root, navigation } = renderPicker({ mode: "office" });
    await flush();

    act(() =>
      mapProps(root).onRegionChangeComplete({ latitude: 18.6, longitude: 73.9 })
    );

    confirmLocation(root);
    expect(navigation.popTo.mock.calls[0][1].pickedLocation.gpsVerified).toBe(
      true
    );
  });

  it("Confirm during an in-flight pan returns the live pin, not the previous centre", async () => {
    const { root, navigation } = renderPicker({
      mode: "office",
      initialLatitude: 12.9716,
      initialLongitude: 77.5946,
    });

    act(() =>
      mapProps(root).onRegionChange({ latitude: 12.8, longitude: 77.7 })
    );
    confirmLocation(root);

    expect(navigation.popTo).toHaveBeenCalledWith(
      "OfficeForm",
      expect.objectContaining({
        pickedLocation: expect.objectContaining({
          latitude: 12.8,
          longitude: 77.7,
        }),
      }),
      { merge: true }
    );
  });

  it("a plus-code-only reverse address is dropped instead of sent as an address", async () => {
    reverseMock.mockResolvedValue({ formattedAddress: "XPJQ+3WM" });
    const { root, navigation } = renderPicker({
      mode: "office",
      initialLatitude: 12.9716,
      initialLongitude: 77.5946,
    });
    await flush();

    confirmLocation(root);
    const pickedLocation = navigation.popTo.mock.calls[0][1].pickedLocation;
    expect(pickedLocation.address).toBeUndefined();
  });

  it("a reverse lookup with no address sends no address (never undefined-string)", async () => {
    reverseMock.mockResolvedValue({ formattedAddress: "" });
    const { root, navigation } = renderPicker({
      mode: "office",
      initialLatitude: 12.9716,
      initialLongitude: 77.5946,
    });
    await flush();

    confirmLocation(root);
    expect(
      navigation.popTo.mock.calls[0][1].pickedLocation.address
    ).toBeUndefined();
  });
});
